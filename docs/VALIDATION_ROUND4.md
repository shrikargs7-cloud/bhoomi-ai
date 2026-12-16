# Validation — round 4 (CURRENT)

Run against the final source of this archive. Everything below was executed; the
raw output is in `docs/validation/logs/` and the machine-readable summary is
`docs/validation/results.json`. Earlier reports (`VALIDATION_ROUND3.md`, the
`*.round2-historical.*` files) are kept as history and are superseded by this one.

## Environment

Linux x86_64 · Python 3.13.18 · Node 22.23.5 / npm 10.9.9 · tesseract 5.3.4 (no `kan` pack) ·
fastapi 0.165.0 · SQLAlchemy 2.1.9 · alembic 1.20.1 · pydantic 2.13.5 · pytest 9.1.1 ·
shapely 2.2.0 · langgraph 1.2.24 · reportlab 5.0.1 · scikit-learn 1.9.1. Full list: `logs/environment.txt`.
SQLite only.

## Commands (repo root)

```
PYTHONPATH=backend python backend/scripts/create_demo_documents.py      # fixtures are generated, not shipped
PYTHONPATH=backend python -m pytest backend/tests -v -rs -p no:cacheprovider --junitxml=docs/validation/logs/pytest-junit.xml
PYTHONPATH=backend python -m unittest discover -v -s backend/tests_portable
cd webapp && npm ci && npx tsc --noEmit && npm run build
cd backend && BHOOMI_DATABASE_URL=sqlite:////tmp/m.db alembic upgrade head && alembic check && alembic downgrade base && alembic upgrade head
PYTHONPATH=backend python -m backend.bhoomibench.validate datasets/smoke
```

## Results

| Check | Result | Log |
|---|---|---|
| Backend pytest | **212 collected: 210 passed, 1 failed, 1 skipped** | `pytest-backend.log`, `pytest-junit.xml` |
| Portable tests | 40 passed | `portable-tests.log` |
| `tsc --noEmit` | exit 0 | `frontend-typecheck.log` |
| `npm run build` | exit 0 | `frontend-build.log` |
| Alembic upgrade → downgrade base → upgrade | all exit 0, head `0006_evidence_bound_reviews` (SQLite) | `migrations.log` |
| BhoomiBench validate | valid, 120 cases / 720 documents (synthetic) | `bhoomibench-validate.log` |

New tests this round: 28 matcher/R8 tests (`test_charges_nil_matcher.py`) and 12
coverage-layer tests (`test_coverage_layers.py`). One existing assertion was
reworded (`"did not run"` → `"did not complete"`) because the verdict text
changed deliberately; no assertion was relaxed and no test deleted.

### The one failure

`test_degraded_scan_ocr_stress_benchmark`, scenario `clean_scan_0deg`: survey number,
document type and bounding boxes match, `total_extent` does not. The OCR text
for that scan omits the extent label line. The most likely cause is the missing
Kannada tesseract pack (OCR falls back to English), but this is **not proven**:
`tesseract-ocr-kan` could not be installed here. The test is unchanged. Re-run it
with the pack installed.

### The one skip (environmental)

`test_phase3_ocr_langgraph_verifier.py:87` — requires Noto Sans Kannada
(`BHOOMI_KANNADA_FONT`).

### Migration drift (found by `alembic check`)

Upgrade/downgrade work. `alembic check` still reports model-vs-migration drift:
`ix_*_id` index declarations, `ix_discrepancies_rule_id`,
`ix_extracted_fields_field_name`, and the `documents.superseded_by_id` FK
`ondelete`. A real one was fixed this round: `ix_resolution_steps_unique` existed
only in migration 0004, so databases built by `create_all()` lacked the
"one progress row per step" guarantee; the model now declares it.

## Not tested

PostgreSQL; concurrent uploads and approval races; retention failures under load;
any browser, mobile, microphone or text-to-speech workflow (the frontend was only
type-checked and built); Kannada OCR accuracy; real-world accuracy of the rules
or the ML baselines (all benchmarks are synthetic and the 1.0 macro-F1 figures
measure the generator); deployment; an external security audit. This is a
screening aid, not a title certification, and is not claimed production-ready.

## What changed in this round

### 1. Nil-encumbrance matching (`app/core/charges.py`)

`is_nil_entry()` used to match "nil", "none" or "ಇಲ್ಲ" anywhere, so
"Mortgage MRT-2020-002 outstanding, none of the loans discharged" and
"ಅಡಮಾನ ಸಾಲ ಇದೆ, ಬಿಡುಗಡೆ ದಾಖಲೆ ಇಲ್ಲ" (mortgage exists, no release document) were
read as "no charge" and suppressed R8.

Now an entry is classified `no_charge | released | outstanding | ambiguous`
(`classify_entry`). Absence is accepted only when the *whole entry* is an explicit
statement of absence ("Nil encumbrances or charges recorded", "No mortgage",
"ಯಾವುದೇ ಅಡಮಾನ ಇಲ್ಲ"), and never when the entry also carries a reference number, a
release word, or positive-charge wording ("outstanding", "exists", "ಇದೆ", "ಬಾಕಿ",
"none of", "no release/discharge", "ಬಿಡುಗಡೆ ದಾಖಲೆ ಇಲ್ಲ"). Releases are also refused when
the same text says the charge remains. Entries naming two or more references are
split into clauses so "MRT-…001 discharged, MRT-…002 outstanding" releases only
the first. Ambiguous wording never suppresses a charge; a lender name alone never
discharges one (a strong reference is still mandatory). The clean synthetic case
stays free of false positives and outstanding charges are still detected (both
covered by full R8 tests).

### 2. Four separate status layers (`app/core/coverage.py`)

| Layer | Field | Values |
|---|---|---|
| Workflow execution | `assessment.execution`, `analysis_complete` | completed · completed_with_errors · failed · running · not_run |
| Evidence/check coverage | `assessment.coverage`, `coverage_sufficient`, `not_assessed_rule_ids` | sufficient · partial · insufficient · unknown |
| Findings unresolved | `assessment.unresolved_findings` | count |
| Professional verification | `assessment.verification` | not_applicable · pending · complete |

`analysis_complete` now means **execution success only**: it is false for an empty
rule list, a failed rule, a missing required rule output, `completed_with_errors`,
`analysis_incomplete`, or a job still running. `coverage_sufficient` is true only
when all of R1–R15 were actually assessed. A successful run on an RTC alone is
therefore `analysis_complete: true, coverage_sufficient: false`.

Propagated to: the case response, the resolution plan and verdict (new state
`partial_coverage`, which can never read "no open items"; `analysis_incomplete`
now keeps and states previously known blockers), TypeScript types
(`AssessmentStatus`, `describeAssessment`), the dashboard banner, the register
section, the Resolve page, the voice summary (English and Kannada) and the PDF.
No screen says "Checks completed" any more.

Known blockers survive a failed re-analysis: after a failed, errored or partial
run, every previously known finding whose rule was not freshly assessed is carried
forward (marked as unconfirmed) instead of being dropped, and the case status is
`analysis_incomplete`. A missing-GeoJSON R12G is now a coverage gap, not an
execution failure.

### Behaviour to be aware of

Because R1–R15 are all required, most real cases will show partial coverage:
a sale with no deceased holder cannot assess R1. That is intentional. The system
cannot yet tell "not applicable" from "document missing"; a reviewer must make
that call. Distinguishing the two is the obvious next step.

## Preserved (all still covered by passing tests)

Authentication and case isolation; assigned-reviewer access; evidence-fingerprint
requirements; issue-linked resolution evidence and reviewer rationale; no
automatic resolution from application progress or unrelated uploads; honest legal
abstention; synthetic-only ML labelling.
