> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# What's in this archive

This is the BhoomiAI project with the authorization fixes and the Phase 1
production-foundation work applied, prepared by Tejas.

Two large files from the original repository are **not** included, because they
are unchanged and you already have them:

- `webapp/public/BhoomiAI_Demo_Video.mp4` (36 MB)
- `slides/BhoomiAI_Pitch_Deck.pptx` (8.7 MB)

Copy those across from your checkout, or ignore them — neither affects the
backend or the build.

## Read these first

| File | What it covers |
|---|---|
| `SECURITY_FIXES.md` | Five authorization issues that were exploitable, what each allowed, and what changed |
| `PHASE1_NOTES.md` | Background document processing, document version history, and the retention policy |
| `RULES_R6_R15.md` | Ten new discrepancy rules, with confidence and alternative explanations on every finding |
| `RESOLUTION_WORKFLOW.md` | Goals, generated remediation plans, and progress tracking that survives re-analysis |
| `CRITICAL_FIXES.md` | **Read this one.** Six bugs found in review round 2, all real, all now fixed with regression tests |
| `GEO_OVERLAP.md` | Real polygon intersection (R12G), replacing text-only boundary comparison |
| `docs/DIAGRAMS_README.md` | Why the two architecture SVGs were regenerated, and what changed |
| `CHANGES.patch` | The complete diff against the current `main`, if you'd rather review it as a patch |

## The short version

Five things in the previous code were exploitable, each verified against `main`
before anything was changed:

| Attack | Result on `main` |
|---|---|
| Register as a farmer, then send `X-Demo-Role: reviewer` | role becomes `reviewer` |
| Pass `"role": "reviewer"` to `/api/auth/register` | account is created as a reviewer |
| `POST /api/discrepancies/{id}/review` with no token at all | `200 OK` — a finding is signed off anonymously |
| Anonymous `POST /api/cases` | the case is `is_public_demo`, so documents uploaded to it are readable by anyone holding the case id |
| Read the `BHOOMI_JWT_SECRET` fallback out of `app/core/auth.py` | forge a token for any user and any role |

The fourth is the one that matters most before a pilot: a farmer uploading a
real RTC through the public flow puts their deed in a world-readable case.

The reviewer role was also never checked anywhere. `review_discrepancy` and
`resolve_person_entity` wrote a reviewer's name into the audit log with no
authorization at all.

Phase 1 work on top of that: OCR moved out of the upload request into a
background job with progress reporting; document re-uploads now supersede
rather than overwrite, keeping the evidence trail; and the 90-day retention
policy the README describes now exists in code.

Then the discrepancy engine: rules R6-R15 added in a separate module, with
every finding now carrying a confidence value and the legitimate causes a
reviewer should rule out first. `BHOOMI-DEMO-001` still yields exactly
`{R1, R2, R3, R5}` and `BHOOMI-CLEAN-002` still yields nothing, so the ten new
rules add no noise to either known case.

Finally the resolution workflow: a holder picks a goal (sell, inherit, borrow,
verify a purchase, subdivide) and gets an ordered plan naming the office, the
documents to take, the typical duration and what they receive at the end. The
goal decides which findings block and which are advisory. Progress is recorded
per step and survives re-analysis, which is the constraint the whole design is
built around. The procedural content in `backend/app/resolution/catalog.py`
needs a practitioner's review before a farmer acts on it — the offices are
right, but local practice varies most in exactly the document lists.

A second review round then found six real bugs in that work, the worst being
that a farmer could clear a blocking mortgage by tapping "Done". Status is now
three independent layers — what the farmer has done, what the documents show,
what a reviewer has confirmed — and only the latter two can clear a blocker.
A skipped check is no longer invisible, each discharge is matched to its own
mortgage, and a finding that vanishes without new evidence is reported as
unconfirmed rather than resolved. `CRITICAL_FIXES.md` has the detail.

Then the last acknowledged gap: R12 only ever compared written boundary
descriptions. R12G now does real polygon intersection on supplied cadastral
GeoJSON, measuring overlap in acres and distinguishing a material overlap from
a digitisation sliver. If the geometry library is missing, the check reports as
failed rather than returning a clean result it never computed.

The two architecture diagrams in `docs/` were regenerated. The old ones said
"Run Rules R1-R5" and showed none of the verification gating, which understated
the engine by ten rules.

## Running it

```bash
cp .env.example .env            # then fill in BHOOMI_JWT_SECRET
cd backend && pip install -r requirements.txt && cd ..
python backend/scripts/create_demo_documents.py     # generates test fixtures
PYTHONPATH=backend python -m pytest backend/tests -q
```

[HISTORICAL, round 1] 160 tests passed at that point; current counts are in VALIDATION_ROUND4.md. Two pre-existing failures are unrelated to this work and fail on
`main` too: one hard-codes a macOS font path, the other needs Kannada
`tesseract` language data.

The test suite must be run **from the repository root** — the tests open
fixture paths like `backend/data/documents/...` relative to the working
directory. Run from inside `backend/` and 11 of them fail on missing files.

Frontend:

```bash
cd webapp && npm install && npx tsc -b --noEmit && npm run build
```

## Before this goes anywhere near real data

1. **Run `alembic upgrade head`**, or delete `backend/data/bhoomiai.db`.
   Migrations `0002` through `0005` add columns and tables an existing database
   won't have, and you'll get `OperationalError: no such column` without them.
   All are verified in each direction.
2. **Set `BHOOMI_JWT_SECRET`.** There is no fallback any more, by design. The
   app refuses to start without it when `BHOOMI_DEMO_MODE=false`.
3. **Set `BHOOMI_DEMO_MODE=false`** for any deployment holding real documents.
   Demo mode permits unauthenticated access to public synthetic cases; startup
   refuses to run with it on when `BHOOMI_ENV=production`.
4. **Schedule the retention sweep.** Nothing fires it automatically. Add a cron
   entry for `backend/scripts/run_retention.py --execute`, or call
   `POST /api/admin/retention/run`. Until then the policy exists in code but
   doesn't run.
5. **Create the admin account** by setting `BHOOMI_ADMIN_EMAIL` and
   `BHOOMI_ADMIN_PASSWORD`. Reviewer accounts can only be granted by an admin
   now — self-registration always creates a farmer.

## Still open

Not addressed here, and worth knowing:

- The hosted site still serves static demo data; the backend isn't deployed.
- Uploads are still on local disk. A hosted deployment needs object storage and
  backups, and the retention sweep will need extending to delete from it.
- The legal engine's reference corpus is still hardcoded. That needs a lawyer's
  review more than it needs a commit.
- Field correction is still available to a case owner, not only to reviewers.
  If a correction is meant to carry verification weight, it needs a
  reviewer-confirmation state in the data model.
