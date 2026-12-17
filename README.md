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
| **Lyzr Multi-Agent Hub (`/lyzr`)** | https://shrikargs7-cloud.github.io/bhoomi-ai/#/lyzr |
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
- **Lyzr Multi-Agent Orchestration (`/lyzr`, `/kisan`, `/finance`, `/voice` & `/api/lyzr/*`):** Connects **Lyzr Agent Studio** (`Manager` + `Kisan Sahayaka` + `Karnataka Land Law & Rule Auditor` + `Banker LSR & Remedy Drafter`) via server-side `.env` credentials (`agk_*` / `gpt-4o-mini` — zero keys in browser or git), providing embedded **Ask Lyzr AI** assistants, live execution traces, documentary citations, and deterministic fallback ([Lyzr Orchestration Section](#lyzr-agent-studio--multi-agent-orchestration-rules-decide-lyzr-explains) · [Full Guide](docs/LYZR_ORCHESTRATION.md)).
- **Multi-Persona Frontend (`webapp/`):** React 19 + TypeScript + Vite + Tailwind experience spanning Farmer view (`/kisan`), Executive & Ops dashboards (`/overview`, `/dashboard`), Evidence Studio (`/evidence-studio`), Title Audit (`/title-report`), Ownership Lineage (`/ownership`), GIS Cadastral Map (`/gis`), Banker Stress / LSR & Escrow Terminal (`/finance`), Valuation (`/valuation`), Remediation Tracking (`/resolve`), Bhoomi Lab (`/lab`), and Voice Assistant (`/voice`).
- **Strict Deterministic Discrepancy Engine (`R1–R15` + `R12G`):** Runs purely deterministic rules (`passed`, `findings_detected`, `not_assessable`, `failed`) with conservative Kannada/English Column 11 charge matching (`no_charge`, `released`, `outstanding`, `ambiguous`) so ambiguous wording never falsely clears a mortgage.
- **Evidence Fingerprints & Stale-Review Protection:** Binds discrepancies to issue IDs and document/GIS content digests so any new upload invalidates stale sign-offs automatically.
- **Geospatial Topology & Valuation Abstention:** Uses Shapely to preserve polygon holes, validate MultiPolygons, reject bad coordinates/CRS without silent repair, and abstain from property valuation whenever `< 3` verified comparables are provided.
- **Security & Retention Controls:** Enforces JWT authentication, explicit owner-to-reviewer assignment on private cases, optimistic case locking (`409` conflict guard), and structured purge accounting.
- **BhoomiBench & Experimental ML (`backend/bhoomibench/`, `models/`):** Reproducible synthetic generator (`120` cases, `720` SVG document cards, `120` GIS scenarios, `600` entity pairs) plus experimental Naive Bayes document classifier and logistic entity matcher with JSON checkpoints.

---

## Lyzr Agent Studio — Multi-Agent Orchestration ("Rules Decide, Lyzr Explains")

BhoomiAI uses **Lyzr Agent Studio** (`https://agent-prod.studio.lyzr.ai`, `OpenAI / gpt-4o-mini` via `lyzr_openai`) in a **Manager + 3 Specialist Workers** topology orchestrated by [`backend/app/services/lyzr_orchestrator.py`](backend/app/services/lyzr_orchestrator.py).

Deterministic legal rules (**R1–R15** + geometric **R12G**), Column 11 mortgage-release matching, and valuation abstention (`< 3` verified comparables) always execute **locally in Python first**. Lyzr agents receive only redacted (`redact_sensitive_text`), citation-anchored case context (`build_case_context_prompt`) to explain blockers, translate into Kannada/Hindi/English, and draft remediation checklists without ever altering clearance status on their own.

### How Orchestration Executes End-to-End

```mermaid
flowchart TD
    U["User Query (Farmer, Banker, or Voice AI)"] --> API["POST /api/lyzr/orchestrate (FastAPI)"]
    API --> DET["1. Deterministic Engine (R1-R16 + GIS + Citations)"]
    DET --> REDACT["2. Context Builder & PII/Key Redaction"]
    REDACT --> ROUTE["3. Deterministic Intent Router (route_orchestration_plan)"]
    ROUTE -->|Simple / Kannada / Hindi / Farmer| KISAN["Kisan Sahayaka Worker (6b23676856bc823e55ac1e7a)"]
    ROUTE -->|Statutes / KLR / HSA / TPA / Rules| LEGAL["Karnataka Land Law & Rule Auditor (6b236769fd4d67f4a823c4f0)"]
    ROUTE -->|Form 21 / Bank Loan / NOC / LSR| REMEDY["Banker LSR & Remedy Drafter (6b23676afd4d67f4a823c4f4)"]
    KISAN --> MGR["4. Manager Supervisor Synthesis (6b23676cfed9a4ee46424297)"]
    LEGAL --> MGR
    REMEDY --> MGR
    MGR --> OUT["Unified Grounded Reply + Trace Telemetry + Clickable Citations"]
```

1. **Deterministic Grounding First:** FastAPI loads the authorized case (`get_authorized_case`), formats deterministic discrepancies (`R1–R16`), encumbrance entries, and page citations into a structured prompt, and masks Aadhaar numbers (`\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b` → `[REDACTED-ID]`) and embedded keys before calling Lyzr.
2. **Intent-Based Worker Routing (`route_orchestration_plan`):**
   - **Full Briefing** (`full`, `complete`, `brief`, `end-to-end`, `4-agent`, `ಸಂಪೂರ್ಣ`, `पूरा`) → invokes **all 3 workers** (`legal` → `remedy` → `kisan`) before Manager synthesis.
   - **Legal/Rule Keywords** (`law`, `act`, `section`, `klr`, `hsa`, `tpa`, `rule`, `r1`–`r12`, `gis`, `overlap`, `deceased`, `title`) → adds `legal`.
   - **Credit/Remedy Keywords** (`form 21`, `noc`, `bank`, `loan`, `kcc`, `lsr`, `credit`, `ltv`, `mutation`, `mortgage`, `encumbrance`) → adds `remedy`.
   - **Farmer/Vernacular Keywords** (`language` in `kn`/`hi`, `persona == "farmer"`, `farmer`, `kisan`, `kannada`, `hindi`, `voice`) → adds `kisan`.
   - **Persona Defaults (when no keyword hits):** `banker` → `["legal", "remedy"]`; `auditor` → `["legal"]`; `farmer` → `["kisan", "remedy"]`.
3. **Live Worker → Manager Synthesis (`orchestrate_case_query`):** Selected workers run via `POST /v3/inference/chat/` (`x-api-key` header) on isolated per-worker sessions (`{session_id}-{worker}`), then the Manager agent (`session_id`) synthesizes all worker reports into one cohesive reply and returns per-agent latency telemetry (`trace`) + clickable documentary `grounded_citations`.

### Provisioned 4-Agent Roster in Lyzr Studio

| Key | Lyzr Studio Agent Name | Type | Provisioned Agent ID | Model / Provider | Primary Responsibility |
|---|---|---|---|---|---|
| **`manager`** | `BhoomiAI Case Orchestrator (Manager)` | Manager Agent | `6b23676cfed9a4ee46424297` | `OpenAI / gpt-4o-mini` (`lyzr_openai`) | Orchestrates workers, merges specialist reports, enforces `"Rules Decide, LLMs Explain"` |
| **`kisan`** | `BhoomiAI Kisan Sahayaka (Farmer Guide)` | Worker Agent | `6b23676856bc823e55ac1e7a` | `OpenAI / gpt-4o-mini` (`lyzr_openai`) | Warm, jargon-free guidance in Kannada (`kn`), Hindi (`hi`), and simple English |
| **`legal`** | `BhoomiAI Karnataka Land Law & Rule Auditor` | Worker Agent | `6b236769fd4d67f4a823c4f0` | `OpenAI / gpt-4o-mini` (`lyzr_openai`) | Maps `R1–R16` findings strictly to documentary pages and KLR/HSA/TPA citations |
| **`remedy`** | `BhoomiAI Banker LSR & Remedy Drafter` | Worker Agent | `6b23676afd4d67f4a823c4f4` | `OpenAI / gpt-4o-mini` (`lyzr_openai`) | Produces Form 21 checklists, Bank NOC drafts, and Banker LSR / sanction memos |

### Detailed Agent Specifications

#### 1. BhoomiAI Case Orchestrator (`manager` · `6b23676cfed9a4ee46424297`)
- **Role:** Multi-Agent Supervisor & Evidence Guardrail Coordinator.
- **Goal:** Coordinate specialist BhoomiAI workers to explain land readiness, discrepancies (`R1–R16`), ownership lineage, and next steps while strictly obeying deterministic verification facts.
- **Inputs & Outputs:** Receives the redacted case context (`survey_number`, `location`, `documents`, `encumbrance entries`, `discrepancies`, `target persona`, `language`) plus all specialist worker reports (`=== SPECIALIST WORKER REPORTS ===`); outputs the unified final response and records orchestration latency in `trace`.
- **Guardrails:** Never overrides Python rule outcomes, coverage states, or valuation abstention; never invents survey numbers, property values, or mortgage releases without a verified discharge document; explicitly includes the non-certification disclaimer.

#### 2. BhoomiAI Kisan Sahayaka (`kisan` · `6b23676856bc823e55ac1e7a`)
- **Role:** Plain-Language Rural Family & Kannada/Hindi Guide.
- **Goal:** Translate technical land record findings and Form 21 / Pauti Khata remediation steps into warm, respectful, jargon-free guidance in Kannada (`kn`), Hindi (`hi`), or simple English (`en`).
- **Inputs & Outputs:** Triggered for farmer queries, Voice AI requests, Kannada/Hindi selections, or 4-agent briefings. Outputs actionable village-level steps (Pahani/RTC, Form 21 at Nadakacheri, Vamsha Vruksha / family tree, Bank NOC letter) ready for browser speech playback (`kn-IN` / `hi-IN` / `en-IN`).
- **Guardrails:** Strictly avoids technical jargon (`DAG`, `PyMuPDF`, `pipeline`, `JSON`) and never promises loan approval or legal title certification.

#### 3. BhoomiAI Karnataka Land Law & Rule Auditor (`legal` · `6b236769fd4d67f4a823c4f0`)
- **Role:** Deterministic Rule (`R1–R16`) & Statutory Grounding Specialist.
- **Goal:** Map active rule findings (`R1–R15` and geometric `R12G`) strictly to cited documents, pages, and verified Karnataka statutory frameworks (`KLR Act 1964 Sec. 128/129`, `HSA 2005 Sec. 6`, `TPA Sec. 58/60`).
- **Inputs & Outputs:** Triggered on legal, rule, statute, GIS overlap, extent variance, deceased-owner, or auditor persona queries, plus full 4-agent briefings. Produces statutory explanations anchored to document IDs and page numbers.
- **Guardrails:** Uses neutral verification terminology (`requires verification`, `pending review`) rather than fraud accusations; explicitly reports partial coverage and never invents unverified statutory sections.

#### 4. BhoomiAI Banker LSR & Remedy Drafter (`remedy` · `6b23676afd4d67f4a823c4f4`)
- **Role:** Credit Pre-Sanction Checklist, LTV Risk & Form 21 Drafter.
- **Goal:** Prepare structured remediation checklists (Form 21 inheritance, co-heir NOC affidavits, Bank NOC requests) and concise Banker Legal Scrutiny Report (LSR) summaries respecting collateral abstention rules.
- **Inputs & Outputs:** Triggered on loan, bank, KCC, LSR, LTV, Form 21, mutation, or encumbrance/mortgage questions, as well as Banker Underwriting Assistant queries. Outputs ordered checklists, Pre-Disbursement Conditions (CPDs), and Bank NOC follow-ups.
- **Guardrails:** Mandates human officer sign-off before marking any condition cleared and refuses to emit an invented property valuation when `< 3` verified comparables exist.

### Webapp Surface, Backend Endpoints & Security Model

- **Frontend Connections (`webapp/`):**
  - **[Lyzr Agent Hub (`/#/lyzr`)](https://shrikargs7-cloud.github.io/bhoomi-ai/#/lyzr):** 4-agent topology cards (`Live ID Linked`), Persona (`farmer` / `banker` / `auditor`) & Language (`en` / `kn` / `hi`) toggles, 6 one-click playbooks, spoken reply playback, clickable citation chips, and live Agent Execution Trace (`LyzrAgentsPage.tsx`).
  - **Embedded Quick Assistants (`LyzrQuickAssistant.tsx`):** Integrated directly into **[Farmer Hub (`/#/kisan`)](https://shrikargs7-cloud.github.io/bhoomi-ai/#/kisan)**, **[Banker Desk (`/#/finance`)](https://shrikargs7-cloud.github.io/bhoomi-ai/#/finance)**, and **`Ask Lyzr Voice AI`** on **[Voice Page (`/#/voice`)](https://shrikargs7-cloud.github.io/bhoomi-ai/#/voice)**.
- **Backend Endpoints (`backend/app/api/routers/lyzr.py`):**
  - `GET /api/lyzr/status` — Returns active mode (`lyzr_live` or `local_preview`), model info, and the 4 agent blueprints (never exposes secret keys).
  - `POST /api/lyzr/provision` — Programmatically provisions all 4 agents via Lyzr Studio `POST /v3/agents/`.
  - `POST /api/lyzr/orchestrate` — Executes deterministic context extraction + Manager & Specialist Worker orchestration (CLI setup helper in `backend/scripts/setup_lyzr_agents.py`).
- **Zero-Secret Client & Automatic Fallback:** `LYZR_API_KEY` and Agent IDs live strictly in gitignored server-side `.env` (loaded automatically by `_load_local_env()` in `backend/app/main.py` or Render secrets via `render.yaml`) — **no API keys or credential forms exist in the webapp UI or git**. Static GitHub Pages builds connect via `VITE_LYZR_API_BASE` (`BhoomiContext.tsx`) and fall back seamlessly to deterministic **Grounded Preview Mode** (`_build_local_preview_response`) if the backend tunnel is offline.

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
│   └── tests_portable/        # 45 dependency-free unit tests (policies, planners & Lyzr orchestration)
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
| **Portable Unit Tests (`backend/tests_portable`)** | **45 / 45 Passed** | Dependency-free tests for charges, coverage layers, planner, models & Lyzr orchestrator |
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
# 45 dependency-free portable unit tests
PYTHONPATH=backend python3 -m unittest discover -s backend/tests_portable -v

# Generate, validate & train experimental baselines on synthetic sample
PYTHONPATH=backend python3 -m bhoomibench.generate --out datasets/smoke --cases 120 --gis 120 --pairs 600 --seed 42
PYTHONPATH=backend python3 -m bhoomibench.validate datasets/smoke
PYTHONPATH=backend python3 -m bhoomibench.train --dataset datasets/smoke --out models/experimental --epochs 300

# Full backend integration suite & frontend build
PYTHONPATH=backend python3 -m pytest backend/tests -v
cd webapp && npm run build
```
