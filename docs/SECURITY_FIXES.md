> Historical baseline note. Some behavior and metrics below are superseded. See IMPLEMENTATION_STATUS.md and EVALUATION_REPORT.md for this delivery.

# Security fixes — authorization model

These changes close five issues that were exploitable on the previous code. All
five are demonstrated as regression tests in
`backend/tests/test_api_and_security.py`; each one fails against the old code.

## What was wrong

| # | Issue | Effect |
|---|-------|--------|
| 1 | `get_optional_user` read the caller's role from the `X-Demo-Role` request header, overriding the authenticated user's real role | Any logged-in farmer became a reviewer by adding one header |
| 2 | `POST /api/auth/register` accepted `role` from the request body | Anyone could self-register as a reviewer |
| 3 | `review_discrepancy` and `resolve_person_entity` had no role check at all | A finding could be signed off anonymously, and the audit log recorded the caller's self-declared name and role |
| 4 | An unauthenticated `POST /api/cases` created the case with `is_public_demo=True`, and `get_authorized_case` returns public cases to any caller | Documents uploaded to such a case were readable by anyone with the case id |
| 5 | `BHOOMI_JWT_SECRET` fell back to a secret committed in `app/core/auth.py` | Any reader of the repository could forge a token for any user and role |

Also fixed: uploads were stored at `data/uploads/<case>/<original filename>`, so
a second upload with the same display name silently overwrote the stored
evidence file, and `persist_document` deleted the earlier database row.
`require_write=True` was accepted by `get_authorized_case` and never used.

## What changed

**`backend/app/core/auth.py`** — rewritten.
- Identity comes only from a verified Bearer JWT. No header influences the role.
- The role is read from the database on each request, not from the token, so a
  revoked or downgraded role takes effect immediately rather than at expiry.
- `BHOOMI_JWT_SECRET` has no fallback. Missing in production or with demo mode
  off is a startup error; in demo mode a random per-process secret is generated
  with a warning, so tokens die on restart instead of being forgeable.
- Roles are `farmer` < `reviewer` < `admin`, with `require_role`,
  `require_reviewer` and `require_admin` dependencies.
- `assert_safe_startup_config()` refuses to start with `BHOOMI_ENV=production`
  and demo mode on.
- `seed_default_user` (hardcoded `demo@bhoomiai.in` / `bhoomi123`) is gone. The
  demo cases now have a non-loginable fixture owner; the admin and the optional
  demo reviewer are seeded from environment variables only.
- `get_authorized_case` enforces `require_write`, and lets reviewers and admins
  reach private cases for verification work while other users cannot.

**`backend/app/api/routers/auth.py`** — registration always creates a farmer.
Added admin-only `POST /api/admin/users/{user_id}/role` and `GET /api/admin/users`.
An admin cannot remove their own admin role.

**`backend/app/api/routers/analysis.py`** — `review_discrepancy` and
`resolve_person_entity` now require `reviewer` or `admin`.

**`backend/app/api/routers/cases.py`** — a case created by a registered user is
private and never marked public. An unauthenticated case is only possible in
demo mode, and is marked `synthetic=True` and prefixed `[DEMO]`. Reviewers and
admins see all cases in the list and the triage queue; farmers see only theirs.

**`backend/app/api/routers/documents.py`** — each upload gets its own document
id and on-disk name (`<doc-id>__<name>.<ext>`), so identical display names
cannot overwrite stored evidence.

**`backend/app/main.py`** — runs the startup config check and seeds the admin
and demo reviewer.

**`webapp/src/context/BhoomiContext.tsx`** — stops sending `X-Demo-Role`.

**`.env.example`** — documents every variable, with no working secret in it.

## Running it

```bash
cp .env.example .env     # then fill in the secrets
cd backend && pip install -r requirements.txt
python scripts/create_demo_documents.py    # generates test fixtures
cd .. && PYTHONPATH=backend python -m pytest backend/tests -q
```

Tests must be run from the repository root: they open fixture paths like
`backend/data/documents/...` relative to the working directory.

## Still open

- The frontend still offers a farmer/reviewer toggle in its own UI state. It no
  longer grants any backend permission, but the reviewer screens should be shown
  based on the role returned by `/api/auth/me` rather than a local toggle.
- Field correction (`POST /api/documents/{id}/correct`) is still available to a
  case owner, not only to reviewers. If a correction is meant to carry
  verification weight, it needs a reviewer-confirmation state in the data model.

See `PHASE1_NOTES.md` for the background processing, version history and
retention work that followed.
