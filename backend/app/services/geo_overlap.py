"""Supplied WGS84 polygons only. Reject invalid topology; never silently repair.
Local metric screening is limited to a 50 km envelope. No survey certification.
"""
import json
import math
import os
from typing import Any, Dict, List, Optional, Tuple
from app.models.schemas import DiscrepancyFinding, EvidenceRef
from app.core.geometry import polygon_parts, parcel_identity, validate_crs
from app.core.evidence import digest, stable_finding_id
try:
    from shapely.geometry import Polygon, MultiPolygon, mapping
    from shapely.validation import explain_validity
    SHAPELY_AVAILABLE = True
except ImportError:
    SHAPELY_AVAILABLE = False

SQ_METERS_PER_ACRE = 4046.8564224
MIN_SIGNIFICANT_OVERLAP_ACRES = float(os.environ.get("BHOOMI_OVERLAP_MIN_ACRES", "0.01"))
SLIVER_FRACTION = float(os.environ.get("BHOOMI_OVERLAP_SLIVER_FRACTION", "0.02"))
if not math.isfinite(MIN_SIGNIFICANT_OVERLAP_ACRES) or MIN_SIGNIFICANT_OVERLAP_ACRES < 0:
    raise ValueError("Invalid overlap area threshold")
if not math.isfinite(SLIVER_FRACTION) or not 0 <= SLIVER_FRACTION <= 1:
    raise ValueError("Invalid sliver threshold")


def _read(layers):
    parcels, errors = [], []
    for layer in layers:
        if not isinstance(layer, dict):
            errors.append("Layer must be an object")
            continue
        try:
            gj = layer.get("geojson") or {}
            if not isinstance(gj, dict):
                raise ValueError("GeoJSON must be an object")
            validate_crs(gj)
            kind = gj.get("type")
            if kind == "FeatureCollection":
                features = gj.get("features")
            elif kind == "Feature":
                features = [gj]
            elif kind in ("Polygon", "MultiPolygon"):
                features = [{"type": "Feature", "geometry": gj, "properties": {}}]
            else:
                raise ValueError("Unsupported GeoJSON type")
            if not isinstance(features, list) or len(features) > 2000:
                raise ValueError("Features must be a list of at most 2000 parcels")
            for i, ft in enumerate(features):
                try:
                    geom = ft.get("geometry")
                    parts = polygon_parts(geom)
                    props = ft.get("properties") or {}
                    if not isinstance(props, dict):
                        raise ValueError("Properties must be an object")
                    parcels.append({"layer_id": layer.get("id"),
                                    "layer_filename": layer.get("filename", "geojson layer"),
                                    "label": str(props.get("survey_number") or props.get("name") or props.get("parcel_id") or f"parcel {i+1}"),
                                    "properties": props, "parts": parts, "ring": parts[0][0],
                                    "identity": parcel_identity(ft, geom), "geometry_hash": digest(geom),
                                    "is_subject": bool(props.get("is_subject"))})
                except (ValueError, TypeError, AttributeError) as exc:
                    errors.append(f"{layer.get('filename', 'layer')} feature {i+1}: {exc}")
        except (ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{layer.get('filename', 'layer')}: {exc}")
    return parcels, errors


def collect_parcels(layers):
    return _read(layers)[0]


def analyse_overlaps(layers):
    parcels, errors = _read(layers)
    base = {"parcels": [], "overlaps": [], "unreadable_parcels": errors,
            "duplicates": [], "projection_note": "Local equirectangular metric screening within 50 km; not a surveyed measurement."}
    if not parcels:
        return {**base, "status": "not_assessable" if errors else "no_geometry",
                "detail": "; ".join(errors) or "No parcel polygons were supplied, so geometric overlap could not be assessed."}
    if not SHAPELY_AVAILABLE:
        return {**base, "status": "unavailable", "detail": "Shapely unavailable; geometric checks did not run."}
    positions = [pt for p in parcels for poly in p["parts"] for ring in poly for pt in ring]
    lat0 = sum(p[1] for p in positions) / len(positions)
    lon0 = sum(p[0] for p in positions) / len(positions)
    sx, sy = 111320 * math.cos(math.radians(lat0)), 111132.0
    if abs(sx) < 1 or (max(p[0] for p in positions)-min(p[0] for p in positions))*abs(sx) > 50000 or (max(p[1] for p in positions)-min(p[1] for p in positions))*sy > 50000:
        return {**base, "status": "not_assessable", "detail": "Geometry exceeds local projection coverage; use a suitable projected CRS workflow."}
    def project(ring):
        return [((x-lon0)*sx, (y-lat0)*sy) for x,y in ring]
    prepared, seen = [], {}
    for p in parcels:
        try:
            parts = [Polygon(project(poly[0]), [project(r) for r in poly[1:]]) for poly in p["parts"]]
            geom = parts[0] if len(parts) == 1 else MultiPolygon(parts)
            if not geom.is_valid or geom.is_empty or geom.area <= 0:
                raise ValueError(explain_validity(geom))
            if p["identity"] in seen:
                previous = seen[p["identity"]]
                if previous["geometry"].equals(geom):
                    base["duplicates"].append(p["label"])
                else:
                    errors.append(p["label"] + ": conflicting geometry versions for one parcel; no version selected automatically")
                continue
            item = {**p, "geometry": geom, "area_acres": round(geom.area/SQ_METERS_PER_ACRE, 4)}
            prepared.append(item)
            seen[p["identity"]] = item
        except Exception as exc:
            errors.append(p["label"] + ": invalid topology: " + str(exc))
    def unproject(coords):
        if isinstance(coords[0], (int, float)):
            return [coords[0]/sx+lon0, coords[1]/sy+lat0]
        return [unproject(c) for c in coords]
    for i, a in enumerate(prepared):
        for b in prepared[i+1:]:
            try:
                inter = a["geometry"].intersection(b["geometry"])
                acres = inter.area / SQ_METERS_PER_ACRE
                if acres <= 0 or acres < MIN_SIGNIFICANT_OVERLAP_ACRES:
                    continue
                fa, fb = inter.area/a["geometry"].area, inter.area/b["geometry"].area
                # The area intersection can be a collection; retain polygonal parts.
                poly_inter = inter
                if inter.geom_type == "GeometryCollection":
                    parts = [g for g in inter.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
                    from shapely.ops import unary_union
                    poly_inter = unary_union(parts)
                mg = mapping(poly_inter)
                mg = {"type": mg["type"], "coordinates": unproject(mg["coordinates"])}
                base["overlaps"].append({"parcel_a": a["label"], "parcel_b": b["label"],
                    "parcel_a_id": a["identity"], "parcel_b_id": b["identity"],
                    "geometry_fingerprint": digest(sorted([a["geometry_hash"], b["geometry_hash"]])),
                    "layer_a": a["layer_filename"], "layer_b": b["layer_filename"],
                    "layer_a_id": a["layer_id"] or a["layer_filename"], "layer_b_id": b["layer_id"] or b["layer_filename"],
                    "overlap_acres": round(acres,4), "fraction_of_a": round(fa,4), "fraction_of_b": round(fb,4),
                    "parcel_a_acres": a["area_acres"], "parcel_b_acres": b["area_acres"],
                    "classification": "boundary_sliver" if fa <= SLIVER_FRACTION and fb <= SLIVER_FRACTION else "material_overlap",
                    "involves_subject_parcel": a["is_subject"] or b["is_subject"], "intersection_geometry": mg})
            except Exception as exc:
                errors.append("Intersection failed for " + a["label"] + "/" + b["label"] + ": " + type(exc).__name__)
    base["parcels"] = [{"label": p["label"], "parcel_id": p["identity"], "area_acres": p["area_acres"],
                        "perimeter_metres": round(p["geometry"].length, 2), "layer": p["layer_filename"],
                        "source_timestamp": p["properties"].get("timestamp")} for p in prepared]
    status = "not_assessable" if errors or len(prepared) < 2 else "ok"
    return {**base, "status": status, "detail":
            f"Compared {len(prepared)} distinct parcels; {len(base['overlaps'])} overlaps above {MIN_SIGNIFICANT_OVERLAP_ACRES} acres. " +
            ("Assessment incomplete: " + "; ".join(errors) if errors else ("Two distinct parcels are required for overlap assessment." if len(prepared)<2 else ""))}


def _issue_key(*parts: Any) -> str:
    import re

    cleaned = []
    for part in parts:
        text = str(part or "").strip().upper()
        text = re.sub(r"[^A-Z0-9ಀ-೿]+", "-", text).strip("-")
        if text:
            cleaned.append(text)
    return ":".join(["R12G", *cleaned]) if cleaned else "R12G"


def run_geo_rules(
    layers: List[Dict[str, Any]], case_id: str = ""
) -> Tuple[List[DiscrepancyFinding], List[Dict[str, Any]]]:
    """Geometric findings (rule R12G) plus the execution status of the check.

    R12G is reported separately from the document rule R12: one compares written
    boundary descriptions, the other compares geometry, and a reviewer needs to
    know which kind of evidence a finding rests on.
    """
    report = analyse_overlaps(layers)
    findings: List[DiscrepancyFinding] = []

    if report["status"] == "unavailable":
        # Reported as a failed check, so the case is flagged analysis_incomplete
        # rather than appearing geometrically clear.
        return findings, [{
            "rule_id": "R12G",
            "status": "failed",
            "findings": 0,
            "error": report["detail"],
        }]
    if report["status"] == "no_geometry":
        return findings, [{
            "rule_id": "R12G",
            "status": "not_assessable",
            "findings": 0,
            "error": None,
            "note": report["detail"],
        }]

    for idx, ov in enumerate(report["overlaps"], start=1):
        sliver = ov["classification"] == "boundary_sliver"
        pct_a = round(ov["fraction_of_a"] * 100, 1)
        pct_b = round(ov["fraction_of_b"] * 100, 1)
        findings.append(
            DiscrepancyFinding(
                id=stable_finding_id("R12G", ":".join(sorted([ov["parcel_a_id"], ov["parcel_b_id"]]))),
                issue_key="R12G:" + digest(sorted([ov["parcel_a_id"], ov["parcel_b_id"]])),
                rule_id="R12G",
                rule_name=(
                    "Boundary Sliver Between Parcels"
                    if sliver
                    else "Overlapping Parcel Boundaries"
                ),
                severity="Medium" if sliver else "High",
                severity_rationale=(
                    "Rule R12G assigns 'Medium' to a sliver — a small area along a shared edge, "
                    "which digitisation routinely produces — and 'High' to a material overlap, "
                    "where two parcels claim the same ground."
                    if sliver
                    else "Rule R12G assigns 'High' to a material overlap because two parcels "
                    "claiming the same ground cannot both be registered as drawn."
                ),
                explanation=(
                    f"Parcel '{ov['parcel_a']}' and parcel '{ov['parcel_b']}' intersect over "
                    f"{ov['overlap_acres']} acres, which is {pct_a}% of the first "
                    f"({ov['parcel_a_acres']} ac) and {pct_b}% of the second "
                    f"({ov['parcel_b_acres']} ac). "
                    + (
                        "The overlap is small relative to both parcels and runs along their shared "
                        "edge, which is the usual signature of two separate digitisations of one "
                        "boundary rather than a dispute. "
                        if sliver
                        else "An overlap of this size is not accounted for by digitisation "
                        "tolerance. "
                    )
                    + "This is a screening indicator computed from the supplied geometry, not a "
                    "certified survey finding, and requires verification on the ground."
                ),
                suggested_next_step=(
                    "Request a measurement through Mojini and have a licensed surveyor establish "
                    "the boundary on the ground against the Hissa Tippani for both parcels."
                ),
                fields_compared={
                    "geometry_fingerprint": ov["geometry_fingerprint"],
                    "intersection_geometry": ov["intersection_geometry"],
                    "parcel_a": ov["parcel_a"],
                    "parcel_b": ov["parcel_b"],
                    "overlap_acres": ov["overlap_acres"],
                    "fraction_of_parcel_a": ov["fraction_of_a"],
                    "fraction_of_parcel_b": ov["fraction_of_b"],
                    "classification": ov["classification"],
                    "involves_subject_parcel": ov["involves_subject_parcel"],
                    "projection_note": report["projection_note"],
                },
                # Geometry is exact arithmetic on the supplied coordinates; the
                # uncertainty is in the coordinates themselves, which is why a
                # geometric finding never reports full confidence.
                confidence=0.75 if sliver else 0.9,
                alternative_explanations=[
                    "Two digitisations of the same boundary rarely agree exactly; a thin overlap along a shared edge is normal.",
                    "A sketch may predate a phodi subdivision that moved the boundary.",
                    "GPS-traced boundaries carry several metres of error, which at parcel scale is a visible overlap.",
                    "One polygon may describe the parent survey number and the other a hissa within it.",
                ],
                evidence_refs=[
                    EvidenceRef(
                        document_id=ov["layer_a_id"],
                        document_name=ov["layer_a"],
                        page=1,
                        original_text=(
                            f"Parcel '{ov['parcel_a']}' geometry, computed area "
                            f"{ov['parcel_a_acres']} acres"
                        ),
                    ),
                    EvidenceRef(
                        document_id=ov["layer_b_id"],
                        document_name=ov["layer_b"],
                        page=1,
                        original_text=(
                            f"Parcel '{ov['parcel_b']}' geometry, computed area "
                            f"{ov['parcel_b_acres']} acres"
                        ),
                    ),
                ],
                review_status="pending",
            )
        )

    status = [{
        "rule_id": "R12G",
        "status": "findings_detected" if findings else "passed",
        "findings": len(findings),
        "error": None,
    }]
    if report["status"] == "not_assessable":
        status[0]["status"] = "not_assessable"
        status[0]["note"] = report["detail"]
    if report.get("unreadable_parcels"):
        # A polygon that could not be repaired was not compared, so the check
        # did not cover it. Reported rather than ignored.
        status[0]["status"] = "failed"
        status[0]["error"] = (
            "Could not read geometry for: "
            + ", ".join(report["unreadable_parcels"])
            + ". Those parcels were not compared."
        )
    return findings, status


def load_case_layers(geojson_layer_rows: List[Any]) -> List[Dict[str, Any]]:
    """Adapts stored GeoJsonLayerORM rows into the shape this module expects."""
    layers = []
    for row in geojson_layer_rows:
        try:
            parsed = json.loads(row.geojson_json or "{}")
        except Exception:
            parsed = {"type": "InvalidStoredGeoJSON"}
        layers.append({
            "id": row.id,
            "filename": row.filename,
            "geojson": parsed,
        })
    return layers
