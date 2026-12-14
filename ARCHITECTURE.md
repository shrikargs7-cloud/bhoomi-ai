# Architecture

React/TypeScript/Vite communicates with FastAPI. SQLAlchemy stores users, cases, document versions, extraction fields, decisions, workflow runs, jobs and resolution steps. Alembic is the schema authority. SQLite remains the development default; PostgreSQL is configured through the existing database URL.

Uploads are size/magic-byte checked, stored under immutable IDs and processed through the existing in-process job runner. Digital text uses PyMuPDF; scanned material uses OpenCV/Tesseract when installed. Structured fields retain page/text/bounding-box evidence. An optional hash-pinned JSON classifier returns advisory metadata without overriding extracted classification.

LangGraph coordinates deterministic extraction checks, ownership reconstruction and discrepancy evaluation. R1–R5 now execute independently. Evidence prerequisites transform raw execution results into four assessment states. GIS runs on supplied layers separately and contributes R12G. Missing geometry is not a successful overlap check.

Before persistence, canonical current document manifests and GIS layers form an evidence fingerprint. Findings receive issue-derived IDs. A review carries across runs only when the issue AND complete fingerprint match. Any evidence change invalidates a resolution approval, including for a vanished finding, with an audit entry. This intentionally over-invalidates rather than transferring an approval incorrectly.

Resolution planning retains separate application, evidence and verification layers. Upload bindings contain issue, document ID, version, file hash, field digest and analysis run. A reviewer needs a current fingerprint, rationale, content-relevant linked evidence and no queued/running extraction before clearing a step. Application progress never clears a blocker.

The case row uses SQLAlchemy optimistic versioning. Concurrent case changes produce a 409 and roll back database writes. This is partial concurrency protection: upload acceptance ordering, durable restart recovery and distributed queue idempotency remain unvalidated/unimplemented.

BhoomiBench lives outside the production database. Its JSONL/SVG sample and JSON checkpoints are static experiment artifacts. The Lab is an administrator-only, read-only inventory. Models are experimental and not automatically promoted. Voice is a browser capability aid, not an autonomous legal agent.

See `docs/flow.svg`, `docs/specification.svg` and `docs/ml_architecture.svg`. Private S3, Celery/Redis, PostGIS analytics, semantic legal retrieval and authorized government APIs are not implemented by this increment.
