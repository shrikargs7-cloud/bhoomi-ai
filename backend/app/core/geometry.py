"""Strict RFC 7946 coordinate validation, usable without a GIS dependency."""
import math
from app.core.evidence import digest


def polygon_parts(geometry: dict) -> list:
    if not isinstance(geometry, dict):
        raise ValueError("Geometry must be an object")
    kind = geometry.get("type")
    coords = geometry.get("coordinates")
    if kind not in ("Polygon", "MultiPolygon") or not isinstance(coords, list) or not coords:
        raise ValueError("A non-empty Polygon or MultiPolygon is required")
    parts = [coords] if kind == "Polygon" else coords
    count = 0
    for polygon in parts:
        if not isinstance(polygon, list) or not polygon:
            raise ValueError("Polygon has no exterior ring")
        for ring in polygon:
            if not isinstance(ring, list) or len(ring) < 4:
                raise ValueError("Each ring needs at least four positions")
            for point in ring:
                count += 1
                if count > 100000:
                    raise ValueError("Geometry exceeds 100000 position limit")
                if not isinstance(point, (list, tuple)) or len(point) != 2:
                    raise ValueError("Positions must contain longitude and latitude only")
                if any(isinstance(n, bool) or not isinstance(n, (float, int)) or not math.isfinite(n) for n in point):
                    raise ValueError("Coordinates must be finite numbers")
                if not (-180 <= point[0] <= 180 and -90 <= point[1] <= 90):
                    raise ValueError("Coordinate outside WGS84 range")
            if ring[0] != ring[-1] or len({tuple(p) for p in ring[:-1]}) < 3:
                raise ValueError("Rings must be closed with three distinct vertices")
    return parts


def parcel_identity(feature: dict, geometry: dict) -> str:
    props = feature.get("properties") or {}
    if props.get("parcel_id") or props.get("ulpin"):
        return "parcel:" + str(props.get("parcel_id") or props["ulpin"]).strip().upper()
    survey = props.get("survey_number") or props.get("survey_no")
    if survey:
        return "survey:" + digest([str(props.get(k, "")).strip().upper() for k in
                                  ("district", "taluk", "village")] + [str(survey).strip().upper()])
    return "geometry:" + digest(geometry)


def validate_crs(geojson: dict) -> None:
    crs = geojson.get("crs")
    if crs and crs.get("properties", {}).get("name") not in (
        "urn:ogc:def:crs:OGC:1.3:CRS84", "EPSG:4326", "urn:ogc:def:crs:EPSG::4326"
    ):
        raise ValueError("Only WGS84 longitude/latitude GeoJSON is supported")
