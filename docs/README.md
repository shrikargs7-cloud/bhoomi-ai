# BhoomiAI Documentation Index

All project documentation, architecture specifications, legal rules, ML model cards, security notes, and validation reports are organized inside `docs/`.

---

## Architecture, Setup & User Guides
- **[LYZR_ORCHESTRATION.md](LYZR_ORCHESTRATION.md)** — Manager + 3 Specialist Worker multi-agent orchestration via Lyzr Agent Studio (`/lyzr`) and \$100 credit setup.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Core React/FastAPI/SQLAlchemy/LangGraph architecture, optimistic locking, evidence fingerprints, and component boundaries.
- **[TECHNICAL_REPORT.md](TECHNICAL_REPORT.md)** — Engineering report covering implemented fixes, baseline findings, and pre-pilot requirements.
- **[USER_GUIDE.md](USER_GUIDE.md)** — End-user guide for navigating BhoomiAI views.
- **[API_DOCUMENTATION.md](API_DOCUMENTATION.md)** — Inventory of REST endpoints under `/api` across cases, documents, analysis, GIS/valuation, resolution, retention, and lab modules.
- **[DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)** — Environment variables, Docker Compose setup, PostgreSQL secrets, and production readiness notes.
- **[DIAGRAMS_README.md](DIAGRAMS_README.md)** — Guide to the up-to-date architecture SVG diagrams (`flow.svg`, `specification.svg`, `ml_architecture.svg`).

## Legal Rules, Workflows & Geospatial Checks
- **[RULES_R6_R15.md](RULES_R6_R15.md)** — Specification of extended deterministic legal discrepancy checks beyond core R1–R5 (16 total checks including geometric `R12G`).
- **[RESOLUTION_WORKFLOW.md](RESOLUTION_WORKFLOW.md)** — Three-layer remediation tracking (application progress, evidence linkage, and reviewer verification gating).
- **[GEO_OVERLAP.md](GEO_OVERLAP.md)** — Geospatial boundary validation, polygon hole / MultiPolygon preservation, metric overlap screening, and rejection of invalid topology.

## Datasets, ML Baselines & Evaluation
- **[DATASET_CARD.md](DATASET_CARD.md)** — BhoomiBench synthetic corpus schema (`datasets/smoke`: 120 cases, 720 SVG cards, 120 GIS scenarios, 600 entity pairs).
- **[ML_TRAINING_GUIDE.md](ML_TRAINING_GUIDE.md)** — Reproducible commands to generate synthetic datasets, validate schemas, and train experimental classifiers (`models/experimental`).
- **[MODEL_CARDS.md](MODEL_CARDS.md)** — Model cards for the experimental Naive Bayes document classifier and logistic entity matcher.
- **[EVALUATION_REPORT.md](EVALUATION_REPORT.md)** — Summary of current Round 4 validation plus historical offline benchmark notes.
- **[FINAL_QUALITY_SCORECARD.md](FINAL_QUALITY_SCORECARD.md)** — Enterprise quality scorecard and UI module mapping.
- **[evaluation.md](evaluation.md)** — Detailed synthetic OCR/extraction precision & recall and stress benchmark metrics.

## Security, Scope & Validation Logs
- **[IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)** — Candid status matrix separating working features from partial or blocked items.
- **[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)** — Current pilot blockers, untested environments, and explicit scope boundaries.
- **[SECURITY.md](SECURITY.md)** & **[SECURITY_FIXES.md](SECURITY_FIXES.md)** — Case isolation, reviewer assignment enforcement, retention accounting, and security hardening notes.
- **[VALIDATION_ROUND4.md](VALIDATION_ROUND4.md)** — Latest reproducible clean-room validation report (raw logs in [`validation/logs/`](validation/logs/)).
- **[VALIDATION_ROUND3.md](VALIDATION_ROUND3.md)**, **[CHANGELOG.md](CHANGELOG.md)**, **[CRITICAL_FIXES.md](CRITICAL_FIXES.md)**, **[PHASE1_NOTES.md](PHASE1_NOTES.md)**, **[WHATS_CHANGED.md](WHATS_CHANGED.md)** — Historical round notes and change logs.

## Visual Diagrams
- **[flow.svg](flow.svg)** — End-to-end verification, 16-rule engine, resolution gating, and retention architecture diagram.
- **[ml_architecture.svg](ml_architecture.svg)** — Document perception, entity matching, and advisory ML inference diagram.
- **[specification.svg](specification.svg)** — Implementation status and calibration specification board.
