> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Phase 1 — production foundation (continued)

Follows the security work in `SECURITY_FIXES.md`. This covers the three
remaining engineering items from the review's section 4: OCR inside the upload
request, filename-based document overwriting, and the unimplemented 90-day
retention policy.

Requires migration `0002_jobs_versions_retention`. A local SQLite database
created before this change has the old schema and will fail with
`OperationalError: no such column`. Either run `alembic upgrade head` or delete
`backend/data/bhoomiai.db` and let it reseed.

---

## 1. OCR moved out of the upload request

Previously `POST /api/cases/{id}/documents/upload` ran text extraction, OCR,
field extraction and the whole discrepancy pipeline inline. A farmer uploading a
multi-page scan on a slow connection held the request open for all of it, with
no progress indication and nothing to resume if the connection dropped.

Now the request does only what must be synchronous — extension, size and
magic-byte validation, and writing the file — then queues a job and returns
`202`:

```json
{
  "job_id": "job-7b2c91e4aa",
  "document_id": "doc-5fa0c31b92",
  "status": "queued",
  "progress_pct": 0,
  "poll_url": "/api/jobs/job-7b2c91e4aa"
}
```

A bad file still fails immediately with `400` and no job is created, so the
client gets validation errors in the same request as before.

**New endpoints**

| Endpoint | Purpose |
|---|---|
| `GET /api/jobs/{job_id}` | `status`, `stage`, `stage_label`, `progress_pct`, `message`, `error` |
| `GET /api/cases/{case_id}/jobs` | All jobs for a case, plus `active_count` and `all_complete` |

Authorization on a job follows its case, so a job id on its own discloses
nothing.

**Stages** (`app/document_processing/jobs.py`): `queued` 0, `reading_file` 10,
`extracting_text` 30, `ocr` 55, `extracting_fields` 70, `persisting` 80,
`running_pipeline` 95, `completed` 100. Each has a human-readable label the UI
shows directly, so the farmer sees "Running OCR on scanned pages" rather than a
percentage alone.

`?wait=true` keeps the old synchronous behaviour and returns the finished case.
Scripts and the existing test suite use it; it is not meant for app clients.

**Worker.** A FastAPI background task, so there is no broker to run. It is in
`schedule_document_job` precisely so it can be swapped: for multiple
application workers, or for retries that survive a restart, replace that one
function with an enqueue onto a real queue. The job table and the stage
reporting stay as they are. Two limits of the current approach, worth knowing
before a pilot: a process restart mid-job leaves the row stuck in `running`,
and the work happens in the API process, so a large OCR batch competes with
request handling.

**Frontend.** `uploadDocument` polls with a backoff from 600ms to 3s, with a
5-minute ceiling, and exposes `uploadProgress` on the context. The upload area
in `DocumentsPage` renders a labelled progress bar with the proper
`role="progressbar"` and `aria-live` attributes. It still handles the
synchronous response shape, so the static GitHub Pages demo keeps working
unchanged.

---

## 2. Document version history

`persist_document` used to delete the existing row when a document was
re-uploaded under the same display name, and the file was written to
`data/uploads/<case>/<filename>`, so the stored file was overwritten too. A
finding issued against the first version became unexplainable.

Documents now form a version chain:

| Column | Meaning |
|---|---|
| `version` | 1 for the first upload, incremented per replacement |
| `is_current` | Only the live version is true |
| `superseded_by_id` | Points at the replacement |
| `superseded_at` | When it was replaced |

The earlier row keeps its extracted fields and its stored file. Each
supersession writes a `DOCUMENT_SUPERSEDED` audit entry.

`current_documents()` in `repository.py` is the single place that decides what
analysis sees: current versions only, so a re-upload does not generate findings
against both copies. `orm_to_documents` goes through it, which is what feeds the
pipeline.

Combined with the unique on-disk names from the earlier patch
(`<doc-id>__<name>.<ext>`), two files called `scan.pdf` are now two documents
with two files and a recorded relationship between them.

---

## 3. Retention is now implemented

The README's 90-day claim had no code behind it. `app/core/retention.py`
implements it.

**What a purge does** to a case with no activity for the retention window:

- deletes every stored document file from disk;
- clears `raw_text` and each field's `original_text` — the copies of the
  farmer's document content held in the database;
- keeps the document row, its type, page count, hash and timestamps, keeps the
  case, its findings and its full audit log;
- stamps `payload_purged_at` on each document and `purged_at` on the case;
- writes a `RETENTION_PURGE` audit entry naming the age and the policy.

The record that a document existed and what was concluded from it survives; the
content does not. Findings keep their evidence references, which will point at
purged documents — deliberately, so a report issued earlier stays explainable
and the reader can see the underlying document is no longer held.

**Never purged:** public synthetic demo cases, and any case with
`retention_hold=True`. Use a hold for a case under active dispute where
evidence must be kept past the ordinary window.

**Retention clock:** the latest of the case's `last_activity_at`, its creation,
its most recent upload, and its most recent audit entry — so a case someone is
still working on does not age out.

**Running it.** The sweep is not automatic; nothing fires it on its own.

```bash
# dry run: reports exactly what would be purged, changes nothing
python backend/scripts/run_retention.py

# execute
python backend/scripts/run_retention.py --execute

# daily at 02:30
30 2 * * * cd /srv/bhoomiai && python backend/scripts/run_retention.py --execute >> /var/log/bhoomi-retention.log 2>&1
```

Admin-only API, for the privacy screen in the admin portal:

| Endpoint | Purpose |
|---|---|
| `GET /api/admin/retention/policy` | Window and what a purge does |
| `GET /api/admin/retention/preview` | Dry run |
| `POST /api/admin/retention/run?confirm=true` | Execute; without `confirm` it previews |
| `GET /api/admin/retention/runs` | History of sweeps, dry runs included |

Every run, dry or not, is recorded in `retention_runs` with counts and the
affected case list, so the policy is auditable.

`BHOOMI_RETENTION_DAYS` sets the window; `0` disables purging.

---

## Tests

`backend/tests/test_phase1_jobs_versions_retention.py` — 16 tests:

- upload returns 202 without a document; a job reaches 100% with a document id;
  the case job listing reports completion; validation errors stay synchronous
  with no job created; a job id is not readable across cases.
- a re-upload supersedes rather than deletes, with the version chain, the
  retained file and the audit entry; analysis sees one version, not two.
- dry run changes nothing; a real sweep erases the payload and keeps the
  record and the findings; recent cases survive; a hold blocks the purge; demo
  cases are never purged; `days=0` disables; the endpoints require admin and a
  farmer gets 403.

Full suite from the repository root:

```bash
python backend/scripts/create_demo_documents.py   # once, generates fixtures
PYTHONPATH=backend python -m pytest backend/tests -q
```

51 passed. Two pre-existing failures remain, both environmental and unrelated to
this work: `test_kannada_first_extractors_and_discrepancies` hard-codes the
macOS path `/System/Library/Fonts/Supplemental/Kannada Sangam MN.ttc` and passes
on a Mac, and `test_degraded_scan_ocr_stress_benchmark` needs Kannada
`tesseract` language data installed.

Frontend: `npx tsc -b --noEmit` clean, `npm run build` succeeds.

---

## Still open from the review's section 4

- **Hosted site serves static demo data** (Critical). The backend is still not
  deployed; `render.yaml` exists but the GitHub Pages frontend falls back to
  `staticDemoApi.ts`. This is a deployment task, not a code one.
- **Legal engine's hardcoded corpus.** Untouched. Needs a versioned,
  professionally reviewed knowledge base — which needs a lawyer, not a commit.
- **Durable hosted storage and backups.** Untouched. Uploads are on local disk;
  a hosted deployment needs object storage and a backup schedule, and the
  retention sweep will need to delete from that store too.


---

## Superseded by the 2.0 increment

`VALIDATION_ROUND3.md` records two behaviour changes that make statements
above out of date:

- **Retention now deletes findings** and redacts audit details, not only the
  document payloads. A finding quotes owner names and extents, so keeping it
  past the window would retain the personal data the sweep exists to remove.
  The cost is that a readiness report issued before a purge can no longer be
  explained from the system.
- **A finding that disappears after an upload resolves nothing.** It is
  reported as `unconfirmed` and still counts against the goal until a reviewer
  verifies it against issue-linked, current evidence.
