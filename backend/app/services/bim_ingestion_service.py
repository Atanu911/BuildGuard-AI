"""
BuildGuard AI - Real BIM Ingestion, Classification, Geometry & Clash Detection Engine
Supports:
- IFC (.ifc) and IFCZIP (.ifczip) via IfcOpenShell
- Wavefront OBJ (.obj) and STL (.stl) via Trimesh
- Multi-category infrastructure classification without fabricating missing metadata
- Per-element node-tagged Y-Up .GLB generation for Three.js / That Open Engine inspection
- Spatial relationships, geometric clash detection, model version comparison & exports
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import tempfile
import time
import zipfile
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import trimesh
from sqlalchemy.orm import Session

try:
    import ifcopenshell
    import ifcopenshell.geom
    import ifcopenshell.util.element as ifc_element
    import ifcopenshell.util.placement as ifc_placement
    import ifcopenshell.util.unit as ifc_unit
except ImportError:
    ifcopenshell = None  # type: ignore[assignment]

from app.config import settings
from app.models.models import (
    BIMClashReport,
    BIMElement,
    BIMModel,
    BIMProcessingLog,
    BIMSpatialRelationship,
    BIMUploadJob,
)

SUPPORTED_BIM_EXTENSIONS = {"ifc", "ifczip", "obj", "stl", "glb", "gltf"}

CATEGORY_COLORS_RGBA: Dict[str, List[int]] = {
    "Structural": [100, 116, 139, 235],     # Steel Slate
    "Electrical": [245, 158, 11, 245],      # Amber Gold
    "Plumbing": [14, 165, 233, 245],        # Cyan Blue
    "HVAC": [16, 185, 129, 245],            # Emerald Green
    "Architectural": [203, 213, 225, 195],  # Translucent Silver-Ivory
    "Unclassified": [167, 139, 250, 225],   # Soft Violet
}

STRUCTURAL_TYPES = {
    "IfcWall",
    "IfcWallStandardCase",
    "IfcWallElementedCase",
    "IfcSlab",
    "IfcColumn",
    "IfcBeam",
    "IfcFooting",
    "IfcPile",
    "IfcMember",
    "IfcPlate",
    "IfcStructuralCurveMember",
    "IfcStructuralSurfaceMember",
}

ARCHITECTURAL_TYPES = {
    "IfcDoor",
    "IfcWindow",
    "IfcStair",
    "IfcStairFlight",
    "IfcRamp",
    "IfcRampFlight",
    "IfcRailing",
    "IfcRoof",
    "IfcCovering",
    "IfcCurtainWall",
    "IfcFurnishingElement",
}

ELECTRICAL_TYPES = {
    "IfcCableCarrierSegment",
    "IfcCableCarrierFitting",
    "IfcCableSegment",
    "IfcCableFitting",
    "IfcElectricDistributionBoard",
    "IfcSwitchingDevice",
    "IfcOutlet",
    "IfcLightFixture",
    "IfcElectricAppliance",
    "IfcElectricMotor",
    "IfcTransformer",
    "IfcJunctionBox",
    "IfcCommunicationsAppliance",
}

PLUMBING_TYPES = {
    "IfcPipeSegment",
    "IfcPipeFitting",
    "IfcSanitaryTerminal",
    "IfcValve",
    "IfcPump",
    "IfcTank",
    "IfcFireSuppressionTerminal",
    "IfcWasteTerminal",
    "IfcInterceptor",
}

HVAC_TYPES = {
    "IfcDuctSegment",
    "IfcDuctFitting",
    "IfcAirTerminal",
    "IfcAirTerminalBox",
    "IfcDamper",
    "IfcFan",
    "IfcChiller",
    "IfcBoiler",
    "IfcCoil",
    "IfcAirToAirHeatRecovery",
    "IfcHumidifier",
    "IfcFilter",
    "IfcUnitaryEquipment",
    "IfcSpaceHeater",
    "IfcCooledBeam",
    "IfcCoolingTower",
    "IfcEvaporator",
    "IfcCondenser",
}


def compute_file_sha256(file_path: str) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_bim_file_integrity(file_path: str, ext: str) -> Tuple[bool, Optional[str]]:
    """Verify file extension, non-empty size, and real internal format headers."""
    if not os.path.isfile(file_path):
        return False, "Uploaded file not found on storage."
    size = os.path.getsize(file_path)
    if size <= 0:
        return False, "Uploaded file is empty (0 bytes)."
    if size > settings.MAX_UPLOAD_SIZE:
        return False, f"File exceeds max upload limit ({settings.MAX_UPLOAD_SIZE} bytes)."

    ext = ext.lower().lstrip(".")
    if ext not in SUPPORTED_BIM_EXTENSIONS:
        return False, f"Unsupported BIM format '.{ext}'."

    if ext == "ifc":
        with open(file_path, "rb") as f:
            head = f.read(4096).decode("utf-8", errors="ignore")
        if "ISO-10303-21" not in head:
            return False, "Invalid IFC file: missing ISO-10303-21 STEP header."
        return True, None

    if ext == "ifczip":
        if not zipfile.is_zipfile(file_path):
            return False, "Invalid IFCZIP archive: corrupted or non-ZIP payload."
        with zipfile.ZipFile(file_path, "r") as zf:
            infos = zf.infolist()
            total_uncompressed = sum(i.file_size for i in infos)
            if total_uncompressed > 1024 * 1024 * 1024:
                return False, "IFCZIP uncompressed content exceeds 1 GB safety limit."
            ifc_entries = [
                i for i in infos
                if not i.is_dir() and i.filename.lower().endswith(".ifc")
                and ".." not in i.filename and not i.filename.startswith("/")
            ]
            if not ifc_entries:
                return False, "IFCZIP archive does not contain a valid .ifc model file."
        return True, None

    if ext == "obj":
        with open(file_path, "rb") as f:
            sample = f.read(65536).decode("utf-8", errors="ignore")
        has_v = any(line.lstrip().startswith("v ") for line in sample.splitlines())
        if not has_v:
            return False, "Invalid OBJ file: no vertex ('v ') records found."
        return True, None

    if ext == "stl":
        if size < 84:
            return False, "Invalid STL file: smaller than 84-byte binary STL header."
        with open(file_path, "rb") as f:
            head = f.read(256)
        if head.lstrip().lower().startswith(b"solid"):
            text_head = head.decode("utf-8", errors="ignore").lower()
            if "facet" not in text_head and "vertex" not in text_head and size < 200:
                return False, "Invalid ASCII STL file: missing facet/vertex geometry."
        return True, None

    return True, None


def classify_ifc_element(
    ifc_type: str,
    name: str = "",
    description: str = "",
    object_type: str = "",
    psets: Optional[Dict[str, Any]] = None,
    material: str = "",
) -> Tuple[str, str]:
    """
    Classify an IFC entity strictly using IFC class & explicit metadata.
    Ambiguous elements return ('Unclassified', ifc_type) rather than guessing.
    """
    if ifc_type in STRUCTURAL_TYPES:
        return "Structural", ifc_type.replace("Ifc", "")
    if ifc_type in ELECTRICAL_TYPES:
        return "Electrical", ifc_type.replace("Ifc", "")
    if ifc_type in PLUMBING_TYPES:
        return "Plumbing", ifc_type.replace("Ifc", "")
    if ifc_type in HVAC_TYPES:
        return "HVAC", ifc_type.replace("Ifc", "")
    if ifc_type in ARCHITECTURAL_TYPES:
        return "Architectural", ifc_type.replace("Ifc", "")

    # For generic MEP/proxy classes (IfcDistributionElement, IfcFlowSegment, IfcBuildingElementProxy),
    # inspect explicit properties/system/objectType keywords without fabricating guesses.
    meta_parts = [name or "", description or "", object_type or "", material or ""]
    if psets:
        for pset_name, pset_vals in psets.items():
            meta_parts.append(str(pset_name))
            if isinstance(pset_vals, dict):
                for k, v in pset_vals.items():
                    if k in ("System", "SystemType", "Category", "Classification", "Reference", "LoadBearing"):
                        meta_parts.append(f"{k}:{v}")
    blob = " ".join(meta_parts).lower()

    if any(kw in blob for kw in ("cable", "conduit", "electrical", "power", "lighting", "switch", "outlet", "panel", "tray", "circuit")):
        return "Electrical", ifc_type.replace("Ifc", "")
    if any(kw in blob for kw in ("pipe", "plumbing", "water", "drain", "sewer", "waste", "sanitary", "valve", "sprinkler", "hydronic")):
        return "Plumbing", ifc_type.replace("Ifc", "")
    if any(kw in blob for kw in ("duct", "hvac", "ventilation", "airflow", "exhaust", "supply air", "return air", "chiller", "ahu", "damper")):
        return "HVAC", ifc_type.replace("Ifc", "")
    if "loadbearing:true" in blob or any(kw in blob for kw in ("structural", "rebar", "girder", "truss", "foundation", "footing")):
        return "Structural", ifc_type.replace("Ifc", "")
    if any(kw in blob for kw in ("door", "window", "ceiling", "stair", "facade", "cladding", "partition")):
        return "Architectural", ifc_type.replace("Ifc", "")

    return "Unclassified", ifc_type.replace("Ifc", "") if ifc_type else "Unknown"


class BIMIngestionService:

    @staticmethod
    def _log(
        db: Session,
        bim_model_id: int,
        message: str,
        level: str = "info",
        stage: str = "pipeline",
        job_id: Optional[int] = None,
    ) -> None:
        db.add(
            BIMProcessingLog(
                job_id=job_id,
                bim_model_id=bim_model_id,
                level=level,
                stage=stage,
                message=message,
            )
        )
        db.commit()

    @staticmethod
    def _update_job(
        db: Session,
        job: Optional[BIMUploadJob],
        status: str,
        progress_pct: int,
        stage_message: str,
        error_message: Optional[str] = None,
    ) -> None:
        if not job:
            return
        job.status = status
        job.progress_pct = progress_pct
        job.stage_message = stage_message
        if error_message is not None:
            job.error_message = error_message
        if status in ("completed", "failed", "cancelled"):
            job.completed_at = datetime.now(timezone.utc)
        db.commit()

    @classmethod
    def process_bim_job(cls, db: Session, bim_model_id: int, job_id: Optional[int] = None) -> None:
        """
        Full real BIM processing pipeline:
        1. File validation & integrity verification
        2. Format-specific extraction (IfcOpenShell for IFC/IFCZIP, Trimesh for OBJ/STL/GLB)
        3. Infrastructure classification & spatial hierarchy/relationship extraction
        4. Per-element node-tagged Y-Up .GLB export
        5. Automatic cross-system clash detection
        """
        t0 = time.time()
        model = db.query(BIMModel).filter(BIMModel.id == bim_model_id).first()
        if not model:
            return
        job = db.query(BIMUploadJob).filter(BIMUploadJob.id == job_id).first() if job_id else None

        if job and job.status == "cancelled":
            model.processing_status = "cancelled"
            db.commit()
            return

        if job:
            job.started_at = datetime.now(timezone.utc)
        model.processing_status = "processing"
        db.commit()

        fmt = (model.file_format or "").lower().lstrip(".")
        filepath = model.filename
        warnings: List[str] = []

        try:
            cls._update_job(db, job, "validating", 12, "Validating file integrity & format headers...")
            ok, err = validate_bim_file_integrity(filepath, fmt)
            if not ok:
                raise ValueError(err or "BIM file failed integrity validation")

            checksum = compute_file_sha256(filepath)
            model.checksum_sha256 = checksum
            cls._log(db, model.id, f"SHA-256 verified: {checksum[:16]}...", stage="validation", job_id=job_id)

            # Clear any previous elements/clashes if re-running
            db.query(BIMClashReport).filter(BIMClashReport.bim_model_id == model.id).delete()
            db.query(BIMSpatialRelationship).filter(BIMSpatialRelationship.bim_model_id == model.id).delete()
            db.query(BIMElement).filter(BIMElement.bim_model_id == model.id).delete()
            db.commit()

            if fmt in ("ifc", "ifczip"):
                result = cls._process_ifc_or_ifczip(db, model, job, filepath, fmt, warnings)
            elif fmt in ("obj", "stl", "glb", "gltf"):
                result = cls._process_geometry_mesh(db, model, job, filepath, fmt, warnings)
            else:
                raise ValueError(f"Unsupported BIM format: {fmt}")

            if job and job.status == "cancelled":
                model.processing_status = "cancelled"
                db.commit()
                return

            # Run geometric clash detection across extracted elements
            cls._update_job(db, job, "classifying", 86, "Running cross-system geometric clash detection...")
            clashes = cls.run_clash_detection(model.id, db)

            duration = round(time.time() - t0, 2)
            stats = result["statistics"]
            stats["clashes_detected"] = len(clashes)
            stats["processing_duration_sec"] = duration

            model.num_elements = stats["total_elements"]
            model.num_structural = stats["categories"].get("Structural", 0)
            model.schema_version = result.get("schema_version")
            model.coordinate_system = json.dumps(result.get("coordinate_system") or {})
            model.bounds_json = json.dumps(result.get("bounds") or {})
            model.statistics_json = json.dumps(stats)
            model.warnings_json = json.dumps(warnings)
            model.geometry_glb_path = result.get("glb_path")
            model.processing_duration_sec = duration
            model.element_data = json.dumps({
                "schema": result.get("schema_version"),
                "categories": stats["categories"],
                "storeys": stats.get("storeys", []),
                "dimensions_m": result.get("bounds", {}).get("dimensions_m"),
                "clashes_detected": len(clashes),
                "warnings": warnings,
            })
            model.processing_status = "completed"
            model.error_message = None
            db.commit()

            cls._update_job(
                db,
                job,
                "completed",
                100,
                f"Extracted {stats['total_elements']} elements ({len(clashes)} clashes) in {duration}s",
            )
            cls._log(
                db,
                model.id,
                f"Processing completed: {stats['total_elements']} elements, {len(clashes)} clashes in {duration}s.",
                stage="completed",
                job_id=job_id,
            )

        except Exception as exc:
            duration = round(time.time() - t0, 2)
            err_msg = str(exc)
            model.processing_status = "failed"
            model.error_message = err_msg
            model.processing_duration_sec = duration
            model.warnings_json = json.dumps(warnings)
            db.commit()
            cls._update_job(db, job, "failed", 100, "BIM processing failed", error_message=err_msg)
            cls._log(db, model.id, f"Processing failed: {err_msg}", level="error", stage="error", job_id=job_id)

    @classmethod
    def _process_ifc_or_ifczip(
        cls,
        db: Session,
        model: BIMModel,
        job: Optional[BIMUploadJob],
        filepath: str,
        fmt: str,
        warnings: List[str],
    ) -> Dict[str, Any]:
        if ifcopenshell is None:
            raise RuntimeError("IfcOpenShell is not installed in the backend Python environment.")

        temp_dir = None
        ifc_path = filepath
        try:
            if fmt == "ifczip":
                temp_dir = tempfile.mkdtemp(prefix="bg_ifczip_")
                with zipfile.ZipFile(filepath, "r") as zf:
                    candidates = [
                        i for i in zf.infolist()
                        if not i.is_dir() and i.filename.lower().endswith(".ifc")
                        and ".." not in i.filename and not i.filename.startswith("/")
                    ]
                    target_info = candidates[0]
                    extracted = os.path.join(temp_dir, os.path.basename(target_info.filename))
                    with zf.open(target_info, "r") as src, open(extracted, "wb") as dst:
                        dst.write(src.read())
                    ifc_path = extracted

            cls._update_job(db, job, "extracting", 28, "Parsing IFC schema & spatial hierarchy via IfcOpenShell...")
            ifc = ifcopenshell.open(ifc_path)
            schema = getattr(ifc, "schema", "IFC")
            unit_scale = 1.0
            try:
                unit_scale = float(ifc_unit.calculate_unit_scale(ifc) or 1.0)
            except Exception:
                warnings.append("Could not resolve IFC unit scale automatically; assuming meters.")

            # Extract coordinate reference / geolocation if present
            coord_ref: Dict[str, Any] = {"unit_scale_to_m": unit_scale, "crs": "Local IFC Cartesian (Z-Up)"}
            try:
                sites = ifc.by_type("IfcSite")
                if sites:
                    site = sites[0]
                    if getattr(site, "RefLatitude", None) or getattr(site, "RefLongitude", None):
                        coord_ref["ref_latitude"] = list(site.RefLatitude) if site.RefLatitude else None
                        coord_ref["ref_longitude"] = list(site.RefLongitude) if site.RefLongitude else None
                        coord_ref["ref_elevation"] = getattr(site, "RefElevation", None)
                map_convs = ifc.by_type("IfcMapConversion") if "IFC4" in str(schema).upper() else []
                if map_convs:
                    mc = map_convs[0]
                    coord_ref["crs"] = getattr(mc.TargetCRS, "Name", None) or coord_ref["crs"]
                    coord_ref["eastings"] = getattr(mc, "Eastings", None)
                    coord_ref["northings"] = getattr(mc, "Northings", None)
            except Exception:
                pass

            # Collect storeys
            storeys = [getattr(s, "Name", None) or getattr(s, "LongName", None) or f"Storey #{s.id()}" for s in ifc.by_type("IfcBuildingStorey")]

            # Extract real building products (excluding spatial containers & openings)
            excluded_types = {
                "IfcProject",
                "IfcSite",
                "IfcBuilding",
                "IfcBuildingStorey",
                "IfcSpace",
                "IfcOpeningElement",
                "IfcFeatureElementSubtraction",
                "IfcAnnotation",
                "IfcGrid",
                "IfcVirtualElement",
            }
            products = [p for p in ifc.by_type("IfcProduct") if p.is_a() not in excluded_types]
            cls._log(db, model.id, f"Opened {schema} file with {len(products)} candidate IfcProduct entities.", stage="extraction", job_id=job.id if job else None)

            geom_settings = ifcopenshell.geom.settings()
            geom_settings.set(geom_settings.USE_WORLD_COORDS, True)

            scene = trimesh.Scene()
            category_counts: Dict[str, int] = {
                "Structural": 0,
                "Electrical": 0,
                "Plumbing": 0,
                "HVAC": 0,
                "Architectural": 0,
                "Unclassified": 0,
            }
            type_counts: Dict[str, int] = {}
            all_mins: List[np.ndarray] = []
            all_maxs: List[np.ndarray] = []

            created_elements: List[Tuple[BIMElement, Any]] = []
            guid_to_elem: Dict[str, BIMElement] = {}
            total_prod = max(len(products), 1)

            for idx, prod in enumerate(products):
                if job and idx % 25 == 0:
                    db.refresh(job)
                    if job.status == "cancelled":
                        return {"statistics": {"total_elements": 0, "categories": category_counts}}
                    pct = 30 + int((idx / total_prod) * 45)
                    cls._update_job(db, job, "extracting", pct, f"Extracting IFC entity {idx + 1}/{len(products)}...")

                ifc_type = prod.is_a()
                global_id = getattr(prod, "GlobalId", None) or f"IFC-{prod.id()}"
                name = getattr(prod, "Name", None) or f"{ifc_type}_{prod.id()}"
                description = getattr(prod, "Description", None) or ""
                object_type = getattr(prod, "ObjectType", None) or ""

                psets: Dict[str, Any] = {}
                try:
                    raw_psets = ifc_element.get_psets(prod) or {}
                    psets = json.loads(json.dumps(raw_psets, default=str))
                except Exception:
                    psets = {}

                mat_name = ""
                try:
                    mat = ifc_element.get_material(prod)
                    if mat:
                        mat_name = getattr(mat, "Name", None) or getattr(mat, "LayerSetName", None) or str(mat.is_a())
                except Exception:
                    mat_name = ""

                storey_name = None
                try:
                    container = ifc_element.get_container(prod)
                    if container:
                        storey_name = getattr(container, "Name", None) or container.is_a()
                except Exception:
                    pass

                placement_coords = [0.0, 0.0, 0.0]
                try:
                    if getattr(prod, "ObjectPlacement", None):
                        mat4 = ifc_placement.get_local_placement(prod.ObjectPlacement)
                        placement_coords = [
                            round(float(mat4[0, 3]) * unit_scale, 4),
                            round(float(mat4[1, 3]) * unit_scale, 4),
                            round(float(mat4[2, 3]) * unit_scale, 4),
                        ]
                except Exception:
                    pass

                category, sub_category = classify_ifc_element(
                    ifc_type=ifc_type,
                    name=name,
                    description=description,
                    object_type=object_type,
                    psets=psets,
                    material=mat_name,
                )
                category_counts[category] = category_counts.get(category, 0) + 1
                type_counts[ifc_type] = type_counts.get(ifc_type, 0) + 1

                # Real 3D geometry via IfcOpenShell C++ kernel
                bbox_dict: Dict[str, Any] = {}
                dims_dict: Dict[str, float] = {}
                geom_ref = None
                try:
                    shape = ifcopenshell.geom.create_shape(geom_settings, prod)
                    verts_raw = np.array(shape.geometry.verts, dtype=np.float64).reshape(-1, 3)
                    faces_raw = np.array(shape.geometry.faces, dtype=np.int32).reshape(-1, 3)
                    if len(verts_raw) > 0 and len(faces_raw) > 0:
                        # Convert CAD Z-up (x, y, z) -> WebGL Y-up (x, z, -y) for glTF Scene
                        verts_yup = np.column_stack([verts_raw[:, 0], verts_raw[:, 2], -verts_raw[:, 1]])
                        tm = trimesh.Trimesh(vertices=verts_yup, faces=faces_raw, process=False)
                        rgba = np.array(CATEGORY_COLORS_RGBA.get(category, CATEGORY_COLORS_RGBA["Unclassified"]), dtype=np.uint8)
                        tm.visual.vertex_colors = np.tile(rgba, (len(tm.vertices), 1))

                        node_name = f"{global_id}||{category}"
                        scene.add_geometry(tm, node_name=node_name, geom_name=node_name)
                        geom_ref = global_id

                        # Bounding box in CAD Z-Up meters for engineering coordinates & clash checks
                        bmin = np.min(verts_raw, axis=0)
                        bmax = np.max(verts_raw, axis=0)
                        ext = bmax - bmin
                        all_mins.append(bmin)
                        all_maxs.append(bmax)
                        bbox_dict = {
                            "min": [round(float(bmin[0]), 4), round(float(bmin[1]), 4), round(float(bmin[2]), 4)],
                            "max": [round(float(bmax[0]), 4), round(float(bmax[1]), 4), round(float(bmax[2]), 4)],
                            "center": [
                                round(float((bmin[0] + bmax[0]) * 0.5), 4),
                                round(float((bmin[1] + bmax[1]) * 0.5), 4),
                                round(float((bmin[2] + bmax[2]) * 0.5), 4),
                            ],
                        }
                        dims_dict = {
                            "width_m": round(float(ext[0]), 4),
                            "depth_m": round(float(ext[1]), 4),
                            "height_m": round(float(ext[2]), 4),
                        }
                except Exception:
                    pass

                if not bbox_dict:
                    # Element has placement without BRep geometry; record point placement accurately
                    dims_dict = {"width_m": 0.0, "depth_m": 0.0, "height_m": 0.0}
                    bbox_dict = {"min": placement_coords, "max": placement_coords, "center": placement_coords}

                elem = BIMElement(
                    bim_model_id=model.id,
                    project_id=model.project_id,
                    global_id=global_id,
                    ifc_type=ifc_type,
                    name=name[:255],
                    description=description,
                    category=category,
                    sub_category=sub_category,
                    storey_name=storey_name,
                    material_name=mat_name[:255] if mat_name else None,
                    dimensions_json=json.dumps(dims_dict),
                    placement_json=json.dumps({"x": placement_coords[0], "y": placement_coords[1], "z": placement_coords[2]}),
                    bbox_json=json.dumps(bbox_dict),
                    properties_json=json.dumps({"object_type": object_type, "psets": psets}),
                    geometry_ref=geom_ref,
                    verification_status="planned",
                )
                db.add(elem)
                created_elements.append((elem, prod))
                guid_to_elem[global_id] = elem

            db.flush()

            # Build spatial relationships (storey containment + IFC port/element connections)
            cls._update_job(db, job, "building_geometry", 78, "Building spatial relationships & 3D .GLB scene...")
            for elem, prod in created_elements:
                if elem.storey_name:
                    db.add(
                        BIMSpatialRelationship(
                            bim_model_id=model.id,
                            source_element_id=elem.id,
                            relationship_type="contained_in",
                            target_label=elem.storey_name,
                            details_json=json.dumps({"storey": elem.storey_name}),
                        )
                    )
                try:
                    for rel in getattr(prod, "ConnectedTo", []) or []:
                        related = getattr(rel, "RelatedElement", None)
                        if related and getattr(related, "GlobalId", None) in guid_to_elem:
                            target_elem = guid_to_elem[related.GlobalId]
                            db.add(
                                BIMSpatialRelationship(
                                    bim_model_id=model.id,
                                    source_element_id=elem.id,
                                    target_element_id=target_elem.id,
                                    relationship_type="connected_to",
                                    target_label=target_elem.name,
                                )
                            )
                except Exception:
                    pass
            db.commit()

            glb_path = None
            if len(scene.geometry) > 0:
                os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
                glb_path = os.path.join(settings.OUTPUT_DIR, f"bim_model_{model.id}.glb")
                glb_bytes = scene.export(file_type="glb")
                with open(glb_path, "wb") as gf:
                    gf.write(glb_bytes)
            else:
                warnings.append("IFC file contained metadata entities without 3D BRep/mesh representations.")

            if all_mins and all_maxs:
                gmin = np.min(np.vstack(all_mins), axis=0)
                gmax = np.max(np.vstack(all_maxs), axis=0)
                gext = gmax - gmin
                bounds = {
                    "min": [round(float(x), 3) for x in gmin],
                    "max": [round(float(x), 3) for x in gmax],
                    "dimensions_m": {
                        "width": round(float(gext[0]), 3),
                        "depth": round(float(gext[1]), 3),
                        "height": round(float(gext[2]), 3),
                    },
                }
            else:
                bounds = {"min": [0, 0, 0], "max": [0, 0, 0], "dimensions_m": {"width": 0, "depth": 0, "height": 0}}

            return {
                "schema_version": str(schema),
                "coordinate_system": coord_ref,
                "bounds": bounds,
                "glb_path": glb_path,
                "statistics": {
                    "total_elements": len(created_elements),
                    "categories": category_counts,
                    "ifc_types": type_counts,
                    "storeys": storeys,
                    "geometry_meshes": len(scene.geometry),
                },
            }
        finally:
            if temp_dir and os.path.isdir(temp_dir):
                import shutil
                shutil.rmtree(temp_dir, ignore_errors=True)

    @classmethod
    def _process_geometry_mesh(
        cls,
        db: Session,
        model: BIMModel,
        job: Optional[BIMUploadJob],
        filepath: str,
        fmt: str,
        warnings: List[str],
    ) -> Dict[str, Any]:
        cls._update_job(db, job, "extracting", 35, f"Loading {fmt.upper()} mesh geometry via Trimesh...")
        loaded = trimesh.load(filepath, force="scene" if fmt == "obj" else "mesh")

        geometries: List[Tuple[str, trimesh.Trimesh]] = []
        if isinstance(loaded, trimesh.Scene):
            for idx, (name, geom) in enumerate(loaded.geometry.items()):
                if hasattr(geom, "vertices") and hasattr(geom, "faces") and len(geom.faces) > 0:
                    geometries.append((name or f"MeshGroup_{idx + 1}", geom))
        elif hasattr(loaded, "vertices") and hasattr(loaded, "faces") and len(loaded.faces) > 0:
            geometries.append((os.path.splitext(model.original_filename)[0], loaded))

        if not geometries:
            raise ValueError(f"No valid triangle geometry found in {fmt.upper()} file.")

        warnings.append(
            f"{fmt.upper()} files contain raw surface geometry without IFC semantic metadata; "
            "all extracted mesh objects are labeled 'Unclassified' rather than guessed."
        )

        scene = trimesh.Scene()
        all_mins: List[np.ndarray] = []
        all_maxs: List[np.ndarray] = []
        total_vertices = 0
        total_faces = 0

        for idx, (gname, tm) in enumerate(geometries):
            verts = np.asarray(tm.vertices, dtype=np.float64)
            faces = np.asarray(tm.faces, dtype=np.int32)
            total_vertices += len(verts)
            total_faces += len(faces)

            bmin = np.min(verts, axis=0)
            bmax = np.max(verts, axis=0)
            ext = bmax - bmin
            all_mins.append(bmin)
            all_maxs.append(bmax)

            mat_desc = ""
            try:
                if getattr(tm.visual, "material", None) is not None:
                    mat_desc = getattr(tm.visual.material, "name", "") or "Mesh Material"
            except Exception:
                pass

            gid = f"{fmt.upper()}-{model.id}-{idx + 1}"
            # Convert CAD Z-up STL/OBJ to Y-up for WebGL glTF (if not already GLB/GLTF)
            tm_export = tm.copy()
            if fmt in ("stl", "obj"):
                rot = trimesh.transformations.rotation_matrix(-np.pi / 2.0, [1.0, 0.0, 0.0])
                tm_export.apply_transform(rot)
            if len(tm_export.faces) > 60000:
                try:
                    tm_export = tm_export.simplify_quadric_decimation(face_count=45000)
                except Exception:
                    pass
            rgba = np.array(CATEGORY_COLORS_RGBA["Unclassified"], dtype=np.uint8)
            if not hasattr(tm_export.visual, "vertex_colors") or len(getattr(tm_export.visual, "vertex_colors", [])) != len(tm_export.vertices):
                tm_export.visual.vertex_colors = np.tile(rgba, (len(tm_export.vertices), 1))

            node_name = f"{gid}||Unclassified"
            scene.add_geometry(tm_export, node_name=node_name, geom_name=node_name)

            elem = BIMElement(
                bim_model_id=model.id,
                project_id=model.project_id,
                global_id=gid,
                ifc_type=f"{fmt.upper()}Mesh",
                name=gname[:255],
                description=f"Geometry-only {fmt.upper()} mesh ({len(verts):,} vertices, {len(faces):,} faces)",
                category="Unclassified",
                sub_category=f"{fmt.upper()}Geometry",
                storey_name=None,
                material_name=mat_desc or None,
                dimensions_json=json.dumps({
                    "width_m": round(float(ext[0]), 4),
                    "depth_m": round(float(ext[1]), 4),
                    "height_m": round(float(ext[2]), 4),
                }),
                placement_json=json.dumps({
                    "x": round(float((bmin[0] + bmax[0]) * 0.5), 4),
                    "y": round(float((bmin[1] + bmax[1]) * 0.5), 4),
                    "z": round(float(bmin[2]), 4),
                }),
                bbox_json=json.dumps({
                    "min": [round(float(x), 4) for x in bmin],
                    "max": [round(float(x), 4) for x in bmax],
                    "center": [round(float(x), 4) for x in ((bmin + bmax) * 0.5)],
                }),
                properties_json=json.dumps({
                    "vertices": len(verts),
                    "faces": len(faces),
                    "watertight": bool(getattr(tm, "is_watertight", False)),
                    "volume": round(float(tm.volume), 4) if getattr(tm, "is_watertight", False) else None,
                }),
                geometry_ref=gid,
                verification_status="planned",
            )
            db.add(elem)

        db.commit()

        cls._update_job(db, job, "building_geometry", 76, "Generating Three.js .GLB geometry asset...")
        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        glb_path = os.path.join(settings.OUTPUT_DIR, f"bim_model_{model.id}.glb")
        with open(glb_path, "wb") as gf:
            gf.write(scene.export(file_type="glb"))

        gmin = np.min(np.vstack(all_mins), axis=0)
        gmax = np.max(np.vstack(all_maxs), axis=0)
        gext = gmax - gmin
        bounds = {
            "min": [round(float(x), 3) for x in gmin],
            "max": [round(float(x), 3) for x in gmax],
            "dimensions_m": {
                "width": round(float(gext[0]), 3),
                "depth": round(float(gext[1]), 3),
                "height": round(float(gext[2]), 3),
            },
        }
        return {
            "schema_version": f"{fmt.upper()} Geometry",
            "coordinate_system": {"crs": f"Raw {fmt.upper()} Mesh Coordinates"},
            "bounds": bounds,
            "glb_path": glb_path,
            "statistics": {
                "total_elements": len(geometries),
                "vertices": total_vertices,
                "faces": total_faces,
                "categories": {
                    "Structural": 0,
                    "Electrical": 0,
                    "Plumbing": 0,
                    "HVAC": 0,
                    "Architectural": 0,
                    "Unclassified": len(geometries),
                },
                "ifc_types": {f"{fmt.upper()}Mesh": len(geometries)},
                "storeys": [],
                "geometry_meshes": len(geometries),
            },
        }

    @classmethod
    def run_clash_detection(cls, bim_model_id: int, db: Session) -> List[BIMClashReport]:
        """
        Detect geometric AABB intersections across incompatible building systems
        (e.g., Plumbing vs Structural, HVAC vs Electrical, Pipe vs Conduit).
        Distinguishes geometric_intersection from confirmed_conflict.
        """
        model = db.query(BIMModel).filter(BIMModel.id == bim_model_id).first()
        if not model:
            return []

        db.query(BIMClashReport).filter(BIMClashReport.bim_model_id == bim_model_id).delete()
        db.commit()

        elements = db.query(BIMElement).filter(BIMElement.bim_model_id == bim_model_id).all()
        parsed_boxes: List[Tuple[BIMElement, np.ndarray, np.ndarray]] = []
        for el in elements:
            try:
                bb = json.loads(el.bbox_json or "{}")
                bmin = np.array(bb["min"], dtype=np.float64)
                bmax = np.array(bb["max"], dtype=np.float64)
                if np.any(bmax - bmin > 1e-4):
                    parsed_boxes.append((el, bmin, bmax))
            except Exception:
                continue

        # Target cross-discipline pairs
        mep_cats = {"Plumbing", "HVAC", "Electrical"}
        clashes: List[BIMClashReport] = []

        for i in range(len(parsed_boxes)):
            el_a, min_a, max_a = parsed_boxes[i]
            for j in range(i + 1, len(parsed_boxes)):
                el_b, min_b, max_b = parsed_boxes[j]
                if el_a.category == el_b.category:
                    continue
                if el_a.category not in mep_cats and el_b.category not in mep_cats:
                    continue
                # Skip doors/windows vs walls (expected openings)
                if {el_a.category, el_b.category} == {"Structural", "Architectural"}:
                    continue

                ov_min = np.maximum(min_a, min_b)
                ov_max = np.minimum(max_a, max_b)
                ov_ext = ov_max - ov_min
                if np.all(ov_ext > 0.002):  # > 2mm overlap
                    overlap_mm = round(float(np.min(ov_ext) * 1000.0), 2)
                    vol_m3 = round(float(np.prod(ov_ext)), 6)
                    center = ((ov_min + ov_max) * 0.5).tolist()

                    is_hard_conflict = overlap_mm >= 15.0 and (
                        "Structural" in (el_a.category, el_b.category)
                        or {el_a.category, el_b.category} == {"Plumbing", "Electrical"}
                    )
                    classification = "confirmed_conflict" if is_hard_conflict else "geometric_intersection"
                    severity = "critical" if is_hard_conflict else "warning"
                    pair_label = f"{el_a.category} vs {el_b.category}"

                    clash = BIMClashReport(
                        bim_model_id=bim_model_id,
                        project_id=model.project_id,
                        element_a_id=el_a.id,
                        element_b_id=el_b.id,
                        element_a_global_id=el_a.global_id,
                        element_b_global_id=el_b.global_id,
                        clash_pair_type=pair_label,
                        intersection_volume_m3=vol_m3,
                        overlap_mm=overlap_mm,
                        location_json=json.dumps({
                            "x": round(float(center[0]), 3),
                            "y": round(float(center[1]), 3),
                            "z": round(float(center[2]), 3),
                        }),
                        classification=classification,
                        severity=severity,
                        description=(
                            f"{pair_label}: {el_a.name or el_a.ifc_type} ({el_a.global_id}) intersects "
                            f"{el_b.name or el_b.ifc_type} ({el_b.global_id}) with {overlap_mm} mm min penetration."
                        ),
                    )
                    db.add(clash)
                    clashes.append(clash)

                    # Also record intersects spatial relationship
                    db.add(
                        BIMSpatialRelationship(
                            bim_model_id=bim_model_id,
                            source_element_id=el_a.id,
                            target_element_id=el_b.id,
                            relationship_type="intersects",
                            target_label=el_b.name,
                            details_json=json.dumps({"overlap_mm": overlap_mm}),
                        )
                    )

        db.commit()
        return clashes

    @classmethod
    def compare_models(cls, base_model_id: int, target_model_id: int, db: Session) -> Dict[str, Any]:
        """Compare two BIM models by GlobalId, entity type, bounding box, and properties."""
        base_model = db.query(BIMModel).filter(BIMModel.id == base_model_id).first()
        target_model = db.query(BIMModel).filter(BIMModel.id == target_model_id).first()
        if not base_model or not target_model:
            raise ValueError("One or both BIM models not found")

        base_elems = {e.global_id: e for e in db.query(BIMElement).filter(BIMElement.bim_model_id == base_model_id).all()}
        targ_elems = {e.global_id: e for e in db.query(BIMElement).filter(BIMElement.bim_model_id == target_model_id).all()}

        added: List[Dict[str, Any]] = []
        removed: List[Dict[str, Any]] = []
        modified: List[Dict[str, Any]] = []
        unchanged_count = 0

        for gid, te in targ_elems.items():
            if gid not in base_elems:
                added.append({"global_id": gid, "name": te.name, "ifc_type": te.ifc_type, "category": te.category})
            else:
                be = base_elems[gid]
                diffs: List[str] = []
                if be.bbox_json != te.bbox_json:
                    diffs.append("geometry_bounds")
                if be.properties_json != te.properties_json:
                    diffs.append("properties")
                if be.material_name != te.material_name:
                    diffs.append("material")
                if be.storey_name != te.storey_name:
                    diffs.append("storey")
                if diffs:
                    modified.append({
                        "global_id": gid,
                        "name": te.name,
                        "ifc_type": te.ifc_type,
                        "category": te.category,
                        "changed_fields": diffs,
                    })
                else:
                    unchanged_count += 1

        for gid, be in base_elems.items():
            if gid not in targ_elems:
                removed.append({"global_id": gid, "name": be.name, "ifc_type": be.ifc_type, "category": be.category})

        return {
            "base_model": {"id": base_model.id, "filename": base_model.original_filename, "elements": len(base_elems)},
            "target_model": {"id": target_model.id, "filename": target_model.original_filename, "elements": len(targ_elems)},
            "summary": {
                "added": len(added),
                "removed": len(removed),
                "modified": len(modified),
                "unchanged": unchanged_count,
            },
            "added": added[:200],
            "removed": removed[:200],
            "modified": modified[:200],
        }

    @classmethod
    def export_model_data(cls, model_id: int, export_format: str, db: Session) -> Tuple[bytes, str, str]:
        """Export model data in json, csv, report, clashes, or glb format."""
        model = db.query(BIMModel).filter(BIMModel.id == model_id).first()
        if not model:
            raise ValueError("BIM model not found")

        elements = db.query(BIMElement).filter(BIMElement.bim_model_id == model_id).all()
        clashes = db.query(BIMClashReport).filter(BIMClashReport.bim_model_id == model_id).all()
        stem = os.path.splitext(model.original_filename or f"bim_{model_id}")[0]
        fmt = export_format.lower()

        if fmt == "glb":
            if model.geometry_glb_path and os.path.isfile(model.geometry_glb_path):
                with open(model.geometry_glb_path, "rb") as f:
                    return f.read(), "model/gltf-binary", f"{stem}.glb"
            raise FileNotFoundError("No generated GLB geometry available for this BIM model.")

        if fmt == "csv":
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow([
                "GlobalId", "IFC_Type", "Category", "SubCategory", "Name",
                "Storey", "Material", "Dimensions_m", "Placement", "VerificationStatus"
            ])
            for e in elements:
                writer.writerow([
                    e.global_id, e.ifc_type, e.category, e.sub_category or "",
                    e.name or "", e.storey_name or "", e.material_name or "",
                    e.dimensions_json or "", e.placement_json or "", e.verification_status,
                ])
            return buf.getvalue().encode("utf-8"), "text/csv", f"{stem}_entities.csv"

        if fmt == "clashes":
            payload = {
                "model_id": model.id,
                "filename": model.original_filename,
                "total_clashes": len(clashes),
                "clashes": [
                    {
                        "id": c.id,
                        "pair_type": c.clash_pair_type,
                        "classification": c.classification,
                        "severity": c.severity,
                        "element_a": c.element_a_global_id,
                        "element_b": c.element_b_global_id,
                        "overlap_mm": c.overlap_mm,
                        "intersection_volume_m3": c.intersection_volume_m3,
                        "location": json.loads(c.location_json or "{}"),
                        "description": c.description,
                    }
                    for c in clashes
                ],
            }
            return json.dumps(payload, indent=2).encode("utf-8"), "application/json", f"{stem}_clashes.json"

        if fmt == "report":
            stats = json.loads(model.statistics_json or "{}")
            lines = [
                "BuildGuard AI — BIM Ingestion & Infrastructure Analysis Report",
                "=" * 64,
                f"Model ID: {model.id} | Project ID: {model.project_id}",
                f"File: {model.original_filename} ({model.file_format}, {model.file_size} bytes)",
                f"SHA-256: {model.checksum_sha256 or 'N/A'}",
                f"Schema: {model.schema_version or 'N/A'} | Status: {model.processing_status}",
                f"Processing Duration: {model.processing_duration_sec or 0}s",
                f"Total Elements Extracted: {model.num_elements}",
                "",
                "Infrastructure Breakdown:",
            ]
            for cat, cnt in (stats.get("categories") or {}).items():
                lines.append(f"  - {cat}: {cnt}")
            lines.append("")
            lines.append(f"Clash Reports Detected: {len(clashes)}")
            for c in clashes[:50]:
                lines.append(f"  [{c.classification.upper()}] {c.description}")
            return "\n".join(lines).encode("utf-8"), "text/plain", f"{stem}_report.txt"

        # Default: full JSON
        payload = {
            "model": {
                "id": model.id,
                "project_id": model.project_id,
                "original_filename": model.original_filename,
                "file_format": model.file_format,
                "file_size": model.file_size,
                "checksum_sha256": model.checksum_sha256,
                "schema_version": model.schema_version,
                "coordinate_system": json.loads(model.coordinate_system or "{}"),
                "bounds": json.loads(model.bounds_json or "{}"),
                "statistics": json.loads(model.statistics_json or "{}"),
                "warnings": json.loads(model.warnings_json or "[]"),
            },
            "elements": [
                {
                    "id": e.id,
                    "global_id": e.global_id,
                    "ifc_type": e.ifc_type,
                    "category": e.category,
                    "sub_category": e.sub_category,
                    "name": e.name,
                    "description": e.description,
                    "storey_name": e.storey_name,
                    "material_name": e.material_name,
                    "dimensions": json.loads(e.dimensions_json or "{}"),
                    "placement": json.loads(e.placement_json or "{}"),
                    "bbox": json.loads(e.bbox_json or "{}"),
                    "properties": json.loads(e.properties_json or "{}"),
                    "verification_status": e.verification_status,
                }
                for e in elements
            ],
        }
        return json.dumps(payload, indent=2).encode("utf-8"), "application/json", f"{stem}_entities.json"
