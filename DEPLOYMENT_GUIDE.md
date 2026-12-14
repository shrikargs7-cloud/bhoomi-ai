# Deployment preparation — no deployment performed

This increment is not ready for a real-data production pilot until full API, migration, browser, security and professional validation pass.

Use Python 3.12 and Node 22+. Install Tesseract plus eng/kan tessdata and Noto Sans Kannada, or set BHOOMI_KANNADA_FONT. Install backend requirements and `npm ci` from the checked-in lockfile. Test with PostgreSQL using the existing SQLAlchemy URL. Before changing any existing database, create and verify a backup; apply `cd backend && alembic upgrade head`. Do not substitute create_all for an upgrade of an existing schema.

Migration 0006 adds case revision and reviewer assignment, discrepancy evidence fingerprints, issue contexts, exact resolution evidence bindings and optional model-advice payloads. Old decisions remain in audit history but cannot be reused without a current fingerprint. Fresh installations use the complete migration chain.

Set random BHOOMI_JWT_SECRET (at least 32 characters) and URL-safe BHOOMI_DB_PASSWORD. Generate each with `python -c 'import secrets; print(secrets.token_urlsafe(48))'`. Keep secrets outside git. Compose requires these values and has no shared fallback. For production set BHOOMI_ENV=production and BHOOMI_DEMO_MODE=false, restrict CORS, configure HTTPS at a trusted proxy, and use explicit administrator credentials. `.env` is consumed by Compose; plain Python does not automatically load it.

The Dockerfiles/Compose and CI files were updated but not built in this environment. PostgreSQL 16 remains the configured database; PostGIS functions, private S3 storage, encryption-at-rest key management, durable queue/broker workers, backup automation and monitoring are still outstanding. Current background processing uses FastAPI BackgroundTasks and is not restart-durable. Do not scale it to multiple workers and assume exactly-once extraction.

Health: GET /api/health is a minimal liveness endpoint. GET /api/ready checks database connectivity and the revision column and reports that jobs are in-process. It is not an exhaustive readiness check for storage, OCR or legal sources.

Schedule the existing retention CLI externally only after reviewing the policy and dry-run output. Example from a protected scheduler: `PYTHONPATH=backend python backend/scripts/run_retention.py --help` to inspect its real CLI. No scheduler was installed by this delivery. Define separate retention for backups and exported reports.

For Lab artifacts in a backend-only container, mount an artifact directory read-only and set BHOOMI_ARTIFACT_ROOT to a root containing datasets/smoke and models/experimental. No model is enabled unless path+hash are explicitly configured.

Restore instructions: stop application writes, restore the database and immutable upload volume from the same checkpoint, verify schema revision and file hashes, run tests and retention dry-run, then resume. Actual restore drills remain required.
