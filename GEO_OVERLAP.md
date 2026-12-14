> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Geometric parcel overlap (R12G)

The review's point stands: R12 compares text, not geography. This adds the
geometry, and keeps the two reported separately — a reviewer needs to know
whether a finding rests on a written description or on coordinates.

| Rule | Compares | Fires on |
|---|---|---|
| **R12** | Written boundary descriptions between sketches | Descriptions sharing under 50% of their terms |
| **R12G** | Actual polygon geometry from supplied GeoJSON | Intersecting parcels above a 0.01 acre noise floor |

New: `backend/app/services/geo_overlap.py`. No migration needed.

## Projection, and why it matters

Polygons arrive as WGS84 longitude/latitude. Computing area directly in degrees
is simply wrong — a degree of longitude is about 111 km at the equator and
shrinks with latitude, so the same parcel would measure differently in Mandya
than in Mangalore. Each parcel group is projected to a local equirectangular
plane in metres, centred on its own centroid, with the longitude axis scaled by
cos(latitude).

At the scale of an agricultural holding the distortion is far below any
tolerance used here. A test guards it: two parcels of identical metric size at
8.5°N and 30°N must compute to the same area, which fails if degrees are used
raw.

It is still not a surveyed measurement, and no finding claims otherwise.

## A sliver is not an encroachment

Adjoining holdings share boundaries, and two digitisations of one boundary
never agree to the centimetre. GPS-traced edges carry several metres of error,
which at parcel scale looks like a visible overlap. Reporting every one of
those as an encroachment would bury the real findings and alarm farmers whose
land is fine.

So overlaps are classified:

- **Below 0.01 acres** — ignored entirely. Noise.
- **Sliver** — under 2% of both parcels. Reported at Medium, and the finding
  says it is the usual signature of two digitisations of one boundary.
- **Material overlap** — anything larger. Reported at High: two parcels
  claiming the same ground cannot both be registered as drawn.

Parcels that merely touch along an edge produce no finding at all.

## An uncomputed all-clear is not an all-clear

Polygon intersection uses shapely. If it isn't installed, `analyse_overlaps`
returns `status: "unavailable"` and `run_geo_rules` reports the check as
**failed**, which marks the case `analysis_incomplete`.

That distinction is the whole point. "No overlaps found" and "overlap was never
computed" look identical in a report and mean opposite things. A test asserts
the unavailable path fails rather than returning clean.

A case with no cadastral layer is different again: nothing to compare is not a
failed check, so it reports `ok` with zero findings and a note saying overlap
could not be assessed. Only a check that should have run and could not fails.

A self-intersecting ring gets the standard `buffer(0)` repair; where that fails
the parcel is named in `unreadable_parcels` and the check is reported as failed,
because a polygon that was skipped was not cleared.

## Wiring

R12G runs outside the document pipeline, in `rerun_and_persist_pipeline`, because
it works on the case's GeoJSON layers rather than its documents. Its findings
and its execution status join the rest, so a geometry check that could not run
marks the analysis incomplete exactly like a document rule.

R12G has its own remediation step (Mojini measurement, marked as needing a
professional) and is classified by every goal — blocking for a sale, a loan, a
purchase check and a subdivision; advisory for a succession, where the boundary
is not what the transaction turns on.

## Fixed along the way

Writing the end-to-end check exposed a real bug in the previous round's work:
the per-rule execution status was computed inside the pipeline's graph state and
never carried onto the workflow run summary. So `analysis_complete` on the case
read `True` even when a document rule had failed — the exact failure the status
was added to prevent. The case response now reports all sixteen checks, and two
tests cover it: one asserting every rule appears, one driving a crashing rule
end to end through to an `analysis_incomplete` verdict on the plan.

## Tests

`backend/tests/test_geo_overlap.py` — 16 tests. Area against a known
rectangle; the latitude guard above; a 50% overlap measured correctly; adjacent
parcels not flagged; separated parcels not flagged; a 1m strip along a 200m
edge classified as a sliver; a 5cm overlap ignored; a bow-tie polygon repaired
or reported; the full finding contract; no accusatory language; order-independent
issue keys; and the two availability cases.

160 of 162 pass overall. The two failures are the same environmental ones as
before, unrelated to this work.

## Not done

**Encroachment screening against satellite imagery.** The review's Geo
Intelligence item also covers land-use change and historical imagery
comparison. That needs an imagery source (Bhuvan or similar) and is a different
kind of work from polygon arithmetic — it is inference from pixels, where this
is exact arithmetic on supplied coordinates.

**Overlap against neighbouring parcels not in the case.** R12G compares the
polygons supplied. Detecting that a parcel overlaps a neighbour whose geometry
nobody uploaded requires a cadastral basemap, which is the government
integration track.

**Thresholds are first guesses.** The 0.01 acre floor and 2% sliver fraction
were chosen against synthetic rectangles. Real cadastral data will move them —
particularly the sliver fraction, which depends on how the district's sketches
were digitised.
