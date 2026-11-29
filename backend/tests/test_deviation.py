import numpy as np
from app.services.alignment_service import AlignmentService
from app.services.deviation_service import DeviationService
from app.services.classification_service import ClassificationService
from app.services.preprocessing_service import PreprocessingService


def test_alignment_icp():
    # Create synthetic point cloud with known translation
    np.random.seed(42)
    source = np.random.rand(50, 3) * 10
    translation = np.array([0.05, -0.05, 0.02])
    target = source + translation

    result = AlignmentService.run_full_alignment(source, target)
    assert result["fitness"] >= 0.8
    assert result["rmse"] < 0.1
    assert result["quality"] in ["good", "excellent", "acceptable"]


def test_deviation_classification():
    # 5mm deviation is correct (tolerance 10mm)
    res_correct = ClassificationService.classify(5.0, "column")
    assert res_correct["severity"] == "correct"

    # 18mm deviation is warning (10-25mm)
    res_warn = ClassificationService.classify(18.0, "column")
    assert res_warn["severity"] == "warning"

    # 52mm displacement is critical (>50mm)
    res_crit = ClassificationService.classify(52.0, "column")
    assert res_crit["severity"] == "critical"


def test_preprocessing():
    # Test point cloud voxel downsampling
    np.random.seed(42)
    points = np.random.rand(100, 3) * 10
    downsampled = PreprocessingService.voxel_downsample(points, voxel_size=1.0)
    assert len(downsampled) <= len(points)
    assert len(downsampled) > 0

    # Bounding box
    bbox = PreprocessingService.compute_bounding_box(points)
    assert bbox["max_x"] >= bbox["min_x"]
    assert bbox["max_y"] >= bbox["min_y"]
    assert bbox["max_z"] >= bbox["min_z"]
