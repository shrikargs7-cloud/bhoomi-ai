# BhoomiAI — Evidence-First Land Readiness, Title Audit & Collateral Intelligence

[![Live Hosted Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-1E8255?style=for-the-badge)](https://shrikargs7-cloud.github.io/bhoomi-ai/)
[![Demo Video](https://img.shields.io/badge/Demo_Video-Full_1080p_MP4-D97706?style=for-the-badge)](https://github.com/shrikargs7-cloud/bhoomi-ai/releases/download/v1.0-demo/BhoomiAI_Demo_Video.mp4)
[![Validate CI](https://github.com/shrikargs7-cloud/bhoomi-ai/actions/workflows/validate.yml/badge.svg)](https://github.com/shrikargs7-cloud/bhoomi-ai/actions/workflows/validate.yml)
[![Deploy Pages](https://github.com/shrikargs7-cloud/bhoomi-ai/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/shrikargs7-cloud/bhoomi-ai/actions/workflows/deploy-pages.yml)

**BhoomiAI** is an evidence-first land-record screening, discrepancy auditing, and bank collateral readiness prototype built for **Problem Statement 1.2**:

> *"Help farming families and rural lenders inspect land records clearly enough to sell, inherit, or borrow against — with every finding anchored to page/bounding-box documentary evidence and human sign-off."*

> **Important Disclaimer:** Decision-support prototype only. BhoomiAI does **not** issue legal title certificates, official revenue surveys, government portal approvals, or loan sanctions. Read [Implementation Status](docs/IMPLEMENTATION_STATUS.md), [Evaluation Report](docs/EVALUATION_REPORT.md), and [Known Limitations](docs/KNOWN_LIMITATIONS.md) before testing with real records.

---

## Live Links & Demo Walkthrough

| Resource | Link |
|---|---|
| **Live Hosted Web Prototype** | https://shrikargs7-cloud.github.io/bhoomi-ai/ |
| **Problem-to-Scalability Pitch Video (1080p MP4)** | [`deliverables/BhoomiAI_Narrative_Scalability_Pitch.mp4`](deliverables/BhoomiAI_Narrative_Scalability_Pitch.mp4) |
| **Full 1080p Narrated Demo Video (`v1.0-demo` MP4)** | https://github.com/shrikargs7-cloud/bhoomi-ai/releases/download/v1.0-demo/BhoomiAI_Demo_Video.mp4 |
| **GitHub Release (`v1.0-demo`)** | https://github.com/shrikargs7-cloud/bhoomi-ai/releases/tag/v1.0-demo |
| **Pitch Deck Slides (10 High-Res PNGs)** | [`slides/`](slides/) ([Cover](slides/BhoomiAI_Slide_01_Cover.png) · [Agent](slides/BhoomiAI_Slide_04_The_Agent.png) · [Business Model](slides/BhoomiAI_Slide_08_Business_Model.png)) |
| **Full Documentation Index** | [`docs/README.md`](docs/README.md) |

[![Watch BhoomiAI Demo Video](docs/demo_video_thumbnail.png)](https://github.com/shrikargs7-cloud/bhoomi-ai/releases/download/v1.0-demo/BhoomiAI_Demo_Video.mp4)

---

## Core Architecture & Key Capabilities

```
Upload Land Documents (PDF / Image + SHA-256 & MIME checks)
  └─▶ Extraction & Bbox Evidence (PyMuPDF + OpenCV/Tesseract Kannada & English)
        └─▶ LangGraph Workflow + Ownership Lineage (NetworkX + Jaro-Winkler)
              └─▶ 16 Deterministic Checks (R1–R15 + Geometric R12G | 4 Assessment States)
                    └─▶ Evidence Fingerprints & 3-Layer Resolution Gate + Human Review
                          └─▶ Banker Stress / LTV, GIS QA, Valuation Abstention & PDF Export
```

![BhoomiAI End-to-End Architecture Flow](docs/flow.svg)

### What Is Built in This Repository
- **Lyzr Multi-Agent Orchestration Hub (`/lyzr` & `/api/lyzr/*`):** Integrates **Lyzr Agent Studio** (`Manager` + `Kisan Sahayaka` + `Karnataka Law & R1–R16` + `Banker LSR & Remedy` workers) with 1-click agent provisioning, session-only key connect, execution telemetry, and deterministic preview fallback ([Lyzr Orchestration Guide](docs/LYZR_ORCHESTRATION.md)).
- **Multi-Persona Frontend (`webapp/`):** React 19 + TypeScript + Vite + Tailwind experience spanning Farmer view (`/kisan`), Executive & Ops dashboards (`/overview`, `/dashboard`), Evidence Studio (`/evidence-studio`), Title Audit (`/title-report`), Ownership Lineage (`/ownership`), GIS Cadastral Map (`/gis`), Banker Stress / LSR & Escrow Terminal (`/finance`), Valuation (`/valuation`), Remediation Tracking (`/resolve`), Bhoomi Lab (`/lab`), and Voice Assistant (`/voice`).
- **Strict Deterministic Discrepancy Engine (`R1–R15` + `R12G`):** Runs purely deterministic rules (`passed`, `findings_detected`, `not_assessable`, `failed`) with conservative Kannada/English Column 11 charge matching (`no_charge`, `released`, `outstanding`, `ambiguous`) so ambiguous wording never falsely clears a mortgage.
- **Evidence Fingerprints & Stale-Review Protection:** Binds discrepancies to issue IDs and document/GIS content digests so any new upload invalidates stale sign-offs automatically.
- **Geospatial Topology & Valuation Abstention:** Uses Shapely to preserve polygon holes, validate MultiPolygons, reject bad coordinates/CRS without silent repair, and abstain from property valuation whenever `< 3` verified comparables are provided.
- **Security & Retention Controls:** Enforces JWT authentication, explicit owner-to-reviewer assignment on private cases, optimistic case locking (`409` conflict guard), and structured purge accounting.
- **BhoomiBench & Experimental ML (`backend/bhoomibench/`, `models/`):** Reproducible synthetic generator (`120` cases, `720` SVG document cards, `120` GIS scenarios, `600` entity pairs) plus experimental Naive Bayes document classifier and logistic entity matcher with JSON checkpoints.

---

## Repository Organization

```
bhoomi-ai/
├── README.md                  # Project overview, architecture & quick start
├── .env.example               # Environment variable template (DB, JWT, demo mode)
├── docker-compose.yml         # Full-stack containerized Postgres/Backend/Webapp setup
├── render.yaml                # Render backend deployment manifest
├── backend/                   # FastAPI app, Alembic migrations, LangGraph workflow, rules & tests
│   ├── app/                   # Core API routers, discrepancy engine, OCR, ownership, GIS, resolution
│   ├── bhoomibench/           # Synthetic dataset generator, validator & experimental trainer
│   ├── scripts/               # Demo fixture generator & synthetic evaluation runners
│   ├── tests/                 # Full pytest backend integration & rule regression suite
│   └── tests_portable/        # 40 dependency-free unit tests for policy, charges & planners
├── webapp/                    # React 19 + Vite + TypeScript multi-role frontend & static snapshot
├── datasets/                  # BhoomiBench synthetic smoke corpus & external dataset manifests
├── models/                    # Experimental trained JSON checkpoints & model registry
├── docs/                      # Organized project docs, technical reports, SVGs & validation logs
├── deliverables/              # Baseline manifest, historical patches & requirement coverage CSV
└── slides/                    # 10 pitch deck slides (PNG)
```

---

## Validation Status & Live vs. Simulated Scope

Verification is documented transparently in [Validation Round 4](docs/VALIDATION_ROUND4.md) with raw execution logs under [`docs/validation/logs/`](docs/validation/logs/):

| Check / Area | Observed Status | Details |
|---|---|---|
| **Portable Unit Tests (`backend/tests_portable`)** | **40 / 40 Passed** | Dependency-free tests for charges, coverage layers, planner & models |
| **Backend Pytest (`backend/tests`)** | **210 Passed / 1 Failed / 1 Skipped** (of 212) | 1 failed OCR scan test without `tesseract-ocr-kan`; 1 skipped without Kannada font |
| **Frontend Typecheck & Production Build** | **Passed (Exit 0)** | `tsc --noEmit` and Vite `npm run build` |
| **Database Migrations (SQLite)** | **Passed (Exit 0)** | Alembic `upgrade head` → `downgrade base` → `upgrade head` (`0006_evidence_bound_reviews`) |
| **BhoomiBench Sample Validation** | **Passed** | `120` synthetic cases / `720` document cards validated cleanly |
| **Government Portals (`Bhoomi`, `Kaveri`, `e-Courts`)** | **Simulated / Manual Only** | Uses synthetic seed cases & fixtures — no live government credentials |

---

## Documentation Hub (`docs/`)

| Category | Key Documents |
|---|---|
| **Architecture & API** | [Architecture](docs/ARCHITECTURE.md) · [Lyzr Orchestration](docs/LYZR_ORCHESTRATION.md) · [API Inventory](docs/API_DOCUMENTATION.md) · [Technical Report](docs/TECHNICAL_REPORT.md) · [Diagrams](docs/DIAGRAMS_README.md) |
| **Legal Rules & GIS** | [Extended Rules R6–R15](docs/RULES_R6_R15.md) · [Resolution Workflow](docs/RESOLUTION_WORKFLOW.md) · [Geo Overlap & Topology](docs/GEO_OVERLAP.md) |
| **ML & Benchmarking** | [Dataset Card](docs/DATASET_CARD.md) · [ML Training Guide](docs/ML_TRAINING_GUIDE.md) · [Model Cards](docs/MODEL_CARDS.md) · [Evaluation Metrics](docs/evaluation.md) |
| **Security & Status** | [Implementation Status](docs/IMPLEMENTATION_STATUS.md) · [Known Limitations](docs/KNOWN_LIMITATIONS.md) · [Security](docs/SECURITY.md) · [Validation Round 4](docs/VALIDATION_ROUND4.md) |

See [`docs/README.md`](docs/README.md) for the complete index of all 25 documents.

---

## Quick Start

### 1. Local Development (Python 3.12+ & Node 22+)

```bash
# Backend setup
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# System packages recommended: tesseract-ocr (with eng/kan) & Noto Sans Kannada

cp .env.example .env
# Edit .env with random secrets before running
set -a && source .env && set +a

cd backend && alembic upgrade head && cd ..
PYTHONPATH=backend python backend/scripts/create_demo_documents.py
PYTHONPATH=backend uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal for the frontend:

```bash
cd webapp
npm ci
npm run dev
```

- **Frontend:** http://127.0.0.1:5173
- **API Docs (OpenAPI):** http://127.0.0.1:8000/docs

### 2. Docker Compose

Configure `BHOOMI_DB_PASSWORD` and `BHOOMI_JWT_SECRET` in `.env` (see [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)), then run:

```bash
docker compose up --build
```

### 3. Reproduce Tests & BhoomiBench Experiments

```bash
# 40 dependency-free portable unit tests
PYTHONPATH=backend python3 -m unittest discover -s backend/tests_portable -v

# Generate, validate & train experimental baselines on synthetic sample
PYTHONPATH=backend python3 -m bhoomibench.generate --out datasets/smoke --cases 120 --gis 120 --pairs 600 --seed 42
PYTHONPATH=backend python3 -m bhoomibench.validate datasets/smoke
PYTHONPATH=backend python3 -m bhoomibench.train --dataset datasets/smoke --out models/experimental --epochs 300

# Full backend integration suite & frontend build
PYTHONPATH=backend python3 -m pytest backend/tests -v
cd webapp && npm run build
```
