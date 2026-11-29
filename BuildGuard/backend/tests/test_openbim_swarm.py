import io
import os
import sys
import zipfile

backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def _auth_headers():
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_openbim_bcf_ids_ledger_and_impact():
    headers = _auth_headers()

    # 1. BCF v2.1 ZIP export
    bcf_res = client.get("/api/openbim/export-bcf/1", headers=headers)
    assert bcf_res.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(bcf_res.content))
    names = zf.namelist()
    assert "bcf.version" in names
    assert "project.bcfp" in names
    assert any(n.endswith("markup.bcf") for n in names)
    assert any(n.endswith("viewpoint.bcfv") for n in names)

    # 2. Pixel-to-Pset IFC4 payload
    pset_res = client.get("/api/openbim/pixel-to-pset/1", headers=headers)
    assert pset_res.status_code == 200
    assert pset_res.json()["schema"] == "IFC4_ADD2_TC1"

    # 3. IDS Compliance Audit
    ids_res = client.get("/api/openbim/ids-audit/1", headers=headers)
    assert ids_res.status_code == 200
    assert len(ids_res.json()["rules"]) == 6
    assert "<ids" in ids_res.json()["ids_xml"]

    # 4. SHA-256 Cryptographic Audit Ledger
    led_res = client.get("/api/openbim/blockchain-ledger/1", headers=headers)
    assert led_res.status_code == 200
    assert led_res.json()["chain_integrity_verified"] is True
    assert led_res.json()["total_blocks"] >= 4

    anc_res = client.post(
        "/api/openbim/blockchain-ledger/1/anchor",
        headers=headers,
        json={"event_type": "HACKATHON_AUDIT_SIGNOFF", "summary": "Verified milestone."},
    )
    assert anc_res.status_code == 200
    assert "block_hash" in anc_res.json()

    led_res2 = client.get("/api/openbim/blockchain-ledger/1", headers=headers)
    assert led_res2.json()["chain_integrity_verified"] is True

    # 5. Rework & Sustainability Impact
    imp_res = client.get("/api/openbim/impact/1", headers=headers)
    assert imp_res.status_code == 200
    assert imp_res.json()["estimated_rework_avoided_usd"] >= 0

    # 6. Yearbook 2021: Enriched Dynamic IFC4 STEP export (VCE Pixel-to-Pset + Univ. of Rome Dynamic Twin)
    ifc_res = client.get("/api/openbim/export-ifc/1", headers=headers)
    assert ifc_res.status_code == 200
    ifc_txt = ifc_res.text
    assert "ISO-10303-21;" in ifc_txt
    assert "FILE_SCHEMA(('IFC4'));" in ifc_txt
    assert "IFCPROPERTYSET" in ifc_txt
    assert "IFCSENSOR" in ifc_txt
    assert "END-ISO-10303-21;" in ifc_txt

    # 7. Yearbook 2021: Live buildingSMART Data Dictionary (bSDD) Search
    bsdd_res = client.get("/api/openbim/bsdd/search?query=slab", headers=headers)
    assert bsdd_res.status_code == 200
    assert len(bsdd_res.json()["classes"]) >= 1
    assert any("Slab" in c.get("name", "") or "IfcSlab" in c.get("referenceCode", "") for c in bsdd_res.json()["classes"])

    # 8. Yearbook 2021: HKU OBBi Semantic Differential Transaction (SDT) + Ledger Verification
    sdt_prev = client.get("/api/openbim/sdt/1", headers=headers)
    assert sdt_prev.status_code == 200
    assert sdt_prev.json()["compression_ratio_pct"] >= 0.0
    sdt_com = client.post("/api/openbim/sdt/1/commit", headers=headers)
    assert sdt_com.status_code == 200
    assert sdt_com.json()["committed_block"] is not None
    led_after = client.get("/api/openbim/blockchain-ledger/1", headers=headers)
    assert led_after.status_code == 200
    assert led_after.json()["chain_integrity_verified"] is True

    # 9. Yearbook 2021: smartBRIDGE K1-K4 Performance Gap & SWRL SHM Ontology
    gap_res = client.get("/api/openbim/performance-gap/1", headers=headers)
    assert gap_res.status_code == 200
    assert gap_res.json()["condition_grade"] in ("K1", "K2", "K3", "K4")
    assert len(gap_res.json()["metrics"]) == 6
    assert len(gap_res.json()["swrl_ontology_rules"]) == 3

    # 10. Yearbook 2021: TFM Tagging + QTO + COBie / IFC-CSV Export
    cobie_res = client.get("/api/openbim/cobie-qto/1", headers=headers)
    assert cobie_res.status_code == 200
    assert "estimated_concrete_m3" in cobie_res.json()["qto_summary"]
    csv_res = client.get("/api/openbim/cobie-qto/1/csv", headers=headers)
    assert csv_res.status_code == 200
    assert "TFM_Tag,AssetName,IfcEntity" in csv_res.text


def test_multi_agent_swarm_and_wikipedia_knowledge():
    headers = _auth_headers()

    # 1. Knowledge API
    k_res = client.get("/api/ai/knowledge?query=Industry+Foundation+Classes", headers=headers)
    assert k_res.status_code == 200
    k_data = k_res.json()
    assert len(k_data["wikipedia_articles"]) >= 1
    assert "google_search" in k_data["web_links"]
    assert len(k_data["buildingsmart_benchmarks"]) >= 1

    # 2. 4-Agent Collaborative Swarm
    sw_res = client.post(
        "/api/ai/swarm",
        headers=headers,
        json={"query": "Inspect Floor 2 columns and concrete curing status", "project_id": 1},
    )
    assert sw_res.status_code == 200
    sw_data = sw_res.json()
    assert len(sw_data["agents"]) == 4
    assert "chief_verdict" in sw_data
    assert "knowledge" in sw_data

    print("openBIM, BCF, IDS, SHA-256 Ledger & Multi-Agent Swarm tests passed!")


if __name__ == "__main__":
    test_openbim_bcf_ids_ledger_and_impact()
    test_multi_agent_swarm_and_wikipedia_knowledge()
