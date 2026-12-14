"""Geometric parcel overlap (R12G).

The document rule R12 compares written boundary descriptions, which is all a
document rule can do. These tests cover the geometry: real polygon
intersection, area in acres, and the distinction between a digitisation sliver
and two parcels claiming the same ground.

Run from the repository root:
    PYTHONPATH=backend python -m pytest backend/tests -q
"""

import math

import pytest

from app.services.geo_overlap import (
    MIN_SIGNIFICANT_OVERLAP_ACRES,
    SHAPELY_AVAILABLE,
    SQ_METERS_PER_ACRE,
    analyse_overlaps,
    collect_parcels,
    run_geo_rules,
)

# Ramanagara, roughly: the demo case's district.
LAT0 = 12.72
LON0 = 77.28


def _rect(lat: float, lon: float, width_m: float, height_m: float) -> list:
    """A rectangle anchored at its south-west corner, sized in metres."""
    dlat = height_m / 111_132.0
    dlon = width_m / (111_320.0 * math.cos(math.radians(lat)))
    return [
        [lon, lat],
        [lon + dlon, lat],
        [lon + dlon, lat + dlat],
        [lon, lat + dlat],
        [lon, lat],
    ]


def _layer(*parcels, filename: str = "cadastral.geojson", layer_id: str = "layer-1") -> dict:
    return {
        "id": layer_id,
        "filename": filename,
        "geojson": {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": props,
                    "geometry": {"type": "Polygon", "coordinates": [ring]},
                }
                for ring, props in parcels
            ],
        },
    }


# ---------------------------------------------------------------------------
# Parcel reading
# ---------------------------------------------------------------------------


def test_collects_polygons_with_their_survey_numbers():
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1", "is_subject": True}),
        (_rect(LAT0, LON0 + 0.01, 100, 100), {"survey_number": "84/2"}),
    )
    parcels = collect_parcels([layer])
    assert [p["label"] for p in parcels] == ["84/1", "84/2"]
    assert parcels[0]["is_subject"] is True


def test_no_geometry_is_reported_as_such_not_as_clear():
    """An empty result must not read as a geometric all-clear."""
    report = analyse_overlaps([])
    assert report["status"] == "no_geometry"
    assert "could not be assessed" in report["detail"]
    assert report["overlaps"] == []


def test_a_bare_polygon_without_a_feature_collection_is_read():
    layer = {
        "id": "l1",
        "filename": "plain.geojson",
        "geojson": {"type": "Polygon", "coordinates": [_rect(LAT0, LON0, 100, 100)]},
    }
    assert len(collect_parcels([layer])) == 1


# ---------------------------------------------------------------------------
# Area
# ---------------------------------------------------------------------------


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_computed_area_matches_the_projected_rectangle():
    """A 100m x 100m parcel is 1 hectare, which is 2.4711 acres."""
    layer = _layer((_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}))
    report = analyse_overlaps([layer])
    acres = report["parcels"][0]["area_acres"]
    expected = 10_000 / SQ_METERS_PER_ACRE
    assert acres == pytest.approx(expected, rel=0.01), f"{acres} vs {expected}"


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_area_does_not_use_raw_degrees():
    """Guards the projection: two parcels of equal metric size at different
    latitudes must compute to the same area, which fails if degrees are used
    directly."""
    south = analyse_overlaps([_layer((_rect(8.5, LON0, 200, 200), {"survey_number": "S"}))])
    north = analyse_overlaps([_layer((_rect(30.0, LON0, 200, 200), {"survey_number": "N"}))])
    assert south["parcels"][0]["area_acres"] == pytest.approx(
        north["parcels"][0]["area_acres"], rel=0.02
    )


# ---------------------------------------------------------------------------
# Overlap detection
# ---------------------------------------------------------------------------


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_material_overlap_is_detected_and_measured():
    """Two 100m squares offset by 50m share half their area."""
    dlon_50m = 50 / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1", "is_subject": True}),
        (_rect(LAT0, LON0 + dlon_50m, 100, 100), {"survey_number": "84/2"}),
    )
    report = analyse_overlaps([layer])
    assert len(report["overlaps"]) == 1
    ov = report["overlaps"][0]
    assert ov["classification"] == "material_overlap"
    assert ov["overlap_acres"] == pytest.approx(5_000 / SQ_METERS_PER_ACRE, rel=0.02)
    assert ov["fraction_of_a"] == pytest.approx(0.5, rel=0.05)
    assert ov["involves_subject_parcel"] is True


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_adjacent_parcels_sharing_an_edge_are_not_flagged():
    """Neighbouring holdings touch. That is not an overlap."""
    dlon_100m = 100 / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon_100m, 100, 100), {"survey_number": "84/2"}),
    )
    assert analyse_overlaps([layer])["overlaps"] == []


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_separated_parcels_are_not_flagged():
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
        (_rect(LAT0 + 0.01, LON0 + 0.01, 100, 100), {"survey_number": "91/3"}),
    )
    assert analyse_overlaps([layer])["overlaps"] == []


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_a_thin_sliver_is_classified_as_a_sliver_not_an_encroachment():
    """A 1m strip along a shared 200m edge is digitisation noise, not a dispute."""
    dlon_199m = 199 / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 200, 200), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon_199m, 200, 200), {"survey_number": "84/2"}),
    )
    report = analyse_overlaps([layer])
    assert len(report["overlaps"]) == 1
    assert report["overlaps"][0]["classification"] == "boundary_sliver"


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_overlaps_below_the_noise_threshold_are_ignored():
    """A few centimetres of overlap is GPS error, and reporting it would bury
    the real findings."""
    dlon = (200 - 0.05) / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 200, 200), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon, 200, 200), {"survey_number": "84/2"}),
    )
    report = analyse_overlaps([layer])
    assert report["overlaps"] == [], (
        f"overlap of {MIN_SIGNIFICANT_OVERLAP_ACRES} acres or less should be ignored"
    )


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_a_self_intersecting_polygon_is_repaired_or_reported():
    """A bow-tie ring cannot be intersected meaningfully. It must not be
    silently treated as having no overlaps."""
    dlat = 100 / 111_132.0
    dlon = 100 / (111_320.0 * math.cos(math.radians(LAT0)))
    bowtie = [
        [LON0, LAT0],
        [LON0 + dlon, LAT0 + dlat],
        [LON0 + dlon, LAT0],
        [LON0, LAT0 + dlat],
        [LON0, LAT0],
    ]
    layer = _layer(
        (bowtie, {"survey_number": "BOWTIE"}),
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
    )
    report = analyse_overlaps([layer])
    _findings, status = run_geo_rules([layer])
    # Either it was repaired and compared, or it is named as unreadable.
    assert report["overlaps"] or report["unreadable_parcels"] or status[0]["status"] == "failed"


# ---------------------------------------------------------------------------
# Findings
# ---------------------------------------------------------------------------


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_overlap_produces_a_finding_with_the_full_contract():
    dlon_50m = 50 / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon_50m, 100, 100), {"survey_number": "84/2"}),
    )
    findings, status = run_geo_rules([layer])
    assert len(findings) == 1
    f = findings[0]
    assert f.rule_id == "R12G"
    assert f.issue_key
    assert f.severity == "High"
    assert f.evidence_refs and all(ev.original_text for ev in f.evidence_refs)
    assert 0 < f.confidence <= 1.0
    assert f.alternative_explanations
    assert "not a certified survey finding" in f.explanation
    assert status[0]["rule_id"] == "R12G" and status[0]["status"] in ("passed", "findings_detected")


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_geometric_findings_never_claim_to_be_a_survey():
    dlon_50m = 50 / (111_320.0 * math.cos(math.radians(LAT0)))
    layer = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon_50m, 100, 100), {"survey_number": "84/2"}),
    )
    for f in run_geo_rules([layer])[0]:
        text = f"{f.explanation} {f.suggested_next_step}".lower()
        for word in ("fraud", "encroacher", "illegal", "certified survey of"):
            assert word not in text
        assert "requires verification" in text or "verification" in text


@pytest.mark.skipif(not SHAPELY_AVAILABLE, reason="shapely not installed")
def test_issue_keys_are_order_independent_and_stable():
    dlon_50m = 50 / (111_320.0 * math.cos(math.radians(LAT0)))
    a = _layer(
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
        (_rect(LAT0, LON0 + dlon_50m, 100, 100), {"survey_number": "84/2"}),
    )
    b = _layer(
        (_rect(LAT0, LON0 + dlon_50m, 100, 100), {"survey_number": "84/2"}),
        (_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}),
    )
    assert run_geo_rules([a])[0][0].issue_key == run_geo_rules([b])[0][0].issue_key


def test_missing_shapely_is_a_failed_check_not_a_clean_result(monkeypatch):
    """A geometric all-clear that was never computed is exactly the kind of
    false assurance this codebase is built to avoid."""
    import app.services.geo_overlap as geo

    monkeypatch.setattr(geo, "SHAPELY_AVAILABLE", False)
    layer = _layer((_rect(LAT0, LON0, 100, 100), {"survey_number": "84/1"}))
    report = geo.analyse_overlaps([layer])
    assert report["status"] == "unavailable"
    assert "did not run" in report["detail"].lower()

    findings, status = geo.run_geo_rules([layer])
    assert findings == []
    assert status[0]["status"] == "failed", "unavailable geometry must mark the analysis incomplete"


def test_no_geometry_is_not_a_failed_check():
    """A case with no cadastral layer has not failed a check; it simply has
    nothing to compare. It reports as not assessable, never as failed, because
    a failure marks the whole analysis incomplete."""
    _findings, status = run_geo_rules([])
    assert status[0]["status"] != "failed"
    assert status[0]["status"] in ("passed", "not_assessable")
    assert status[0]["findings"] == 0
