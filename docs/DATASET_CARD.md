# BhoomiBench dataset card

Version: bhoomibench-0.1. Seed: 42. License: CC0-1.0 for generated fictional fixtures only. No external datasets or private land records are included.

Actual sample counts: {"cases": 120, "documents": 720, "entity_pairs": 600, "gis": 120, "raster_images": 0, "svg_pages": 720}.

Each complete case belongs to one split, with approximately 70/15/15 distribution. Owner family groups and source documents stay within that split. Heading templates differ across splits. Entity matching groups are unique per split. Source JSONL checksums are in `manifest.json`; SVG hashes and field boxes are in `documents.jsonl`. Validation checks case/family/template association, markings, page hashes, manifest hashes and box bounds.

Cards contain fictional IDs, owners, survey references and fields. They carry a visible synthetic notice. They are simple teaching cards, not realistic government forms. SVG fields have pixel boxes and page numbers. Kannada content is limited to a synthetic notice; detailed Kannada field extraction and handwriting are not benchmarked. Raster images generated: **0**.

Scenario tags rotate through all 16 checks, six case conditions and five supported goal codes. These tags represent generator intent, not complete independently verified discrepancy ground truth. R2/R8 examples are partial fixtures; the sample is not yet a defensible all-rule discrepancy benchmark. No per-rule accuracy is claimed from those scenario tags. GIS scenario expectations are analytic constructions; actual intersection accuracy was not measured because Shapely was unavailable.

Optional augmentation implements Gaussian blur, fixed-canvas rotation with transformed/clipped boxes, brightness, contrast and JPEG degradation for raster input. Perspective correction, shadow/noise/cropping pipelines, accurate glyph-level boxes, held-out fonts and real Kannada rendering still require work. SVGs must be rasterized with a proper font before using the Pillow augmentation command.

External source/license/access manifests are in `datasets/external_manifest.json`. They contain no downloaded archives, invented checksums or authorization tokens. Check publisher terms before acquisition. Real valuation labels, consented land records and lawful cadastral data are absent.
