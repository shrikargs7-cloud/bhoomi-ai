# BhoomiAI 2.0 — development increment

Evidence-first land-record screening for Karnataka. Decision support only: no title certificate, official survey, government verification or loan approval.

**This is an implemented development increment, not a production-ready completion of the master brief.** The current validation is 40 passing dependency-free policy/model/dataset tests; the full backend integration suite, migrations and browser workflows could not run in this offline environment. Read [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md), [EVALUATION_REPORT.md](EVALUATION_REPORT.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) before using real records.

## What changed

- Strict reference-backed mortgage release matching; lender names and lone unrelated releases cannot clear charges.
- Stable issue identities, current-evidence fingerprints, stale-review invalidation and reviewer rejection protection.
- Every application progress status keeps an unverified blocker open. Unrelated uploads and vanished findings never resolve a step automatically.
- Four rule assessment states: passed, findings_detected, not_assessable and failed. Base rules fail independently; previously detected blockers survive incomplete re-analysis.
- Polygon holes, MultiPolygons, strict coordinates/CRS, duplicate/version handling, metric screening and intersection GeoJSON. Invalid topology is rejected without silent repair.
- Explicit reviewer assignments, public-fixture upload protection, no automatic frontend demo fallback, private comparable verification and retention failure accounting.
- Reproducible BhoomiBench sample: 120 fictional cases, 720 SVG document cards, 120 GIS scenarios and 600 entity pairs.
- Trained experimental Naive Bayes document classifier and logistic entity matcher, JSON checkpoints, held-out metrics and opt-in advisory inference.
- Administrator Lab view and a browser-dependent Kannada/English voice accessibility page. These frontend additions have syntax checks only.

Existing React, FastAPI, SQLAlchemy/Alembic and LangGraph architecture is retained. There are 15 document rule categories plus geometric R12G (16 checks).

## Setup

Use Python 3.12 and Node 22+. Network/package access is required for initial dependency installation.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# Install system Tesseract with eng/kan language data and a Kannada font.
cp .env.example .env
# Fill random secrets; environment files are not automatically loaded by the Python process.
set -a
source .env
set +a
cd backend
alembic upgrade head
cd ..
PYTHONPATH=backend python backend/scripts/create_demo_documents.py
PYTHONPATH=backend uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In another terminal:

```bash
cd webapp
npm ci
npm run dev
```

Frontend: http://127.0.0.1:5173. API contract: http://127.0.0.1:8000/docs.

For an existing database, **back it up and apply migration 0006 before startup**. Old approvals without an evidence fingerprint require a fresh review. Sign in to create private cases. An owner or admin must assign a reviewer before that reviewer can access a private case.

Docker Compose requires `BHOOMI_DB_PASSWORD` and `BHOOMI_JWT_SECRET`; there is no shared secret fallback. See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

## Reproduce the portable checks and ML experiment

```bash
PYTHONPATH=backend python3 -m unittest discover -s backend/tests_portable -v
PYTHONPATH=backend python3 -m bhoomibench.generate --out datasets/smoke --cases 120 --gis 120 --pairs 600 --seed 42
PYTHONPATH=backend python3 -m bhoomibench.validate datasets/smoke
PYTHONPATH=backend python3 -m bhoomibench.train --dataset datasets/smoke --out models/experimental --epochs 300
```

With full dependencies installed, also run `PYTHONPATH=backend python -m pytest backend/tests -v` and `cd webapp && npm run build`. Passing portable tests does not establish that the full application works.

## Deliverables

The distribution contains source, dataset sample and generators, checkpoints, evaluation logs, architecture SVGs, the technical report and a feature coverage matrix. `deliverables/BhoomiAI-2.0-incremental.patch` applies to the exact supplied local source baseline documented in `BASELINE_MANIFEST.json`. The inherited `CHANGES.patch` is historical and must not be applied again.
