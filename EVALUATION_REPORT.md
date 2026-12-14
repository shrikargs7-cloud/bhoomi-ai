# Evaluation report — 25 November 2026 (CURRENT)

Current validation of this archive is in **`VALIDATION_ROUND4.md`** (raw logs in
`docs/validation/logs/`, summary in `docs/validation/results.json`):
backend pytest 212 collected — **210 passed, 1 failed, 1 skipped**; 40 portable
tests passed; `tsc --noEmit` and `npm run build` succeed; Alembic upgrade,
downgrade and re-upgrade succeed on SQLite; BhoomiBench smoke dataset validates.
The single failure is an OCR benchmark that probably needs the Kannada tesseract
pack (unproven; test unchanged). PostgreSQL, concurrency, browser/mobile/audio
workflows and real-world accuracy remain untested.

---

# HISTORICAL — original report written before the code could be run

The section below describes the *first* environment, where dependencies could not
be installed. Its "blocked / not executed" statements are **no longer true** and are
kept only as a record.


## Baseline

Baseline: exact supplied local folder `/Users/tejaslkasshyap/Downloads/bhoomi-ai`, copied into an isolated working folder. Its git snapshot is `87ad9476eff1d76a0d94aef06f2cdff808dd32d7`; file identities are in BASELINE_MANIFEST.json. The supplied cumulative patch was already represented by CHANGES.patch and was not reapplied. The source itself contained the lender/single-charge discharge shortcuts, rule-level review fallback, unrelated-upload closure and discarded polygon holes described in the brief.

Baseline commands: `python3 -m pytest backend/tests -q` failed before collection (`No module named pytest`); `npm run build --prefix webapp` failed (`tsc: command not found`). The historical claim of approximately 160 tests was **not independently established**.

Dependency installation was attempted. pip could not resolve FastAPI in the restricted environment. npm offline installation failed on uncached zustand; network installation failed with DNS ENOTFOUND. A cached Python 3.12 interpreter and package cache were also tried via uv offline; the cache did not contain FastAPI. Dependencies were not faked or replaced with stubs.

## Actual validation (HISTORICAL, round 2)

| Check | Result |
|---|---|
| Portable policy/planner/model/dataset tests | 40 executed, 40 passed, 0 failed, 0 skipped |
| Python AST syntax | 76 files parsed, no syntax errors |
| Frontend syntax transpilation | 25 TS/TSX files; 0 syntax errors using cached TypeScript 6.0.3 |
| Full frontend type check/build | Blocked; locked dependencies unavailable |
| Existing backend pytest suite | Blocked before collection; no pass/fail count available |
| New API/database/Shapely regression tests | Written, not executed |
| Alembic upgrade/downgrade, PostgreSQL, concurrency | Not executed |
| Browser/mobile/microphone/TTS workflows | Not executed |
| Dataset validation | Passed for 120 cases / 720 document cards |

Portable test names and output: `docs/validation/portable-tests.txt`. Machine-readable results: `docs/validation/results.json`. The 40 tests exercise the actual dependency-free policy/planner code; they are not equivalent to the full FastAPI application suite.

## Actual ML experiment

Document NB: 108 held-out synthetic text examples, macro F1 1.0000. Entity logistic baseline: 90 held-out synthetic pairs, macro F1 1.0000. These are easy synthetic tasks. They do not establish real land-document, Kannada OCR or identity matching performance. Complete metrics and checkpoints are included; no model was promoted.

No OCR CER/WER, quality-model accuracy, remote-sensing IoU, valuation error or complete per-rule benchmark was measured. No external dataset was downloaded. No professional/legal review, formal security audit or deployment occurred.

## Required next validation (historical; largely done in round 4 except PostgreSQL, concurrency and UI testing)

Install the documented dependencies, generate original fixtures, apply migrations to a disposable database and run the complete suite. Some legacy tests encode intentionally tightened behavior (anonymous fixture uploads, unbound review decisions and automatic evidence closure); update those fixtures/assertions to the new contract without deleting security coverage. Exercise the documented end-to-end owner→upload→reviewer assignment→goal→linked resolution→fresh review→contradictory evidence→report flow. Test concurrent uploads, approval races, retention failures and interrupted extraction under PostgreSQL. Validate the UI on desktop/mobile with denied microphone access and missing Kannada voices.
