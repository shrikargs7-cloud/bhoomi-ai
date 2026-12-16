# Reproducing dataset and ML experiments

The core generator and two training baselines use only the Python standard library. Run from the project root:

```bash
PYTHONPATH=backend python3 -m bhoomibench.generate --out datasets/new --cases 120 --gis 120 --pairs 600 --seed 42
PYTHONPATH=backend python3 -m bhoomibench.validate datasets/new
PYTHONPATH=backend python3 -m bhoomibench.train --dataset datasets/new --out models/new --epochs 300
```

The larger configurable target can be generated with `--cases 1000 --gis 2000 --pairs 10000`. This creates 6000 SVG cards, not 30000 augmented raster scans. No full-size run or real-data training is claimed here.

Training produces document/entity JSON checkpoints and a registry with dataset manifest hash, checkpoint hashes, confusion matrices, per-class metrics, test counts, latency and failure examples. Entity model loss history is in its checkpoint. Entity thresholds are chosen on validation only. Document confidence threshold is a fixed experimental setting.

For optional raster augmentation, prepare a JSONL manifest with PNG/JPEG paths, case split, fields and pixel boxes. Install Pillow, then run:

```bash
PYTHONPATH=backend python3 -m bhoomibench.augment path/to/raster_manifest.jsonl datasets/augmented --seed 42
```

Augmentation was not executed here. It preserves source case/split and marks clipped rotated boxes. Pixel labels are axis-aligned enclosing boxes; text recognizability and human quality labels are not established.

To opt into document advice, set BHOOMI_DOCUMENT_MODEL to an absolute local JSON checkpoint and BHOOMI_DOCUMENT_MODEL_SHA256 to its measured digest. A hash mismatch/unsupported checkpoint abstains. This is advice attached to extraction; it does not override document types or verified values. Entity model inference remains an experimental library function and is not wired to automatic graph merges.

Before production: collect legitimately licensed/consented domain data, independently annotate labels, prevent family/template/parcel leakage, measure real-field errors and high-consequence false negatives, review calibration, obtain professional acceptance, then explicitly approve a model version.
