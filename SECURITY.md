# Security and privacy

The backend remains the authorization boundary. JWT roles are resolved from current database users. Farmers can access their cases. Reviewers need an explicit current case assignment. Administrators can administer cases. Owner/admin assignment and revocation actions are audited. Public synthetic cases reject private document and geometry uploads. Case creation now requires authentication.

Review requests carry an evidence fingerprint and rationale. Resolution approvals additionally require current, issue-bound, relevant evidence; processing jobs block reviews. Stale decisions do not automatically transfer. Optimistic case revisions reject competing database updates.

Uploads have bounded reads and type validation. Strict WGS84 geometry validation rejects malformed coordinates, unsupported CRS and oversized geometry; invalid topology is not silently repaired. Document removal honors retention holds, verifies upload-root scope and reports filesystem failures without deleting the database record.

The frontend never switches to snapshot data on a network error. Explicit `VITE_STATIC_DEMO=true` serves synthetic snapshots and is visibly labelled. UI visibility does not grant server permissions.

Retention now clears normalized/reviewer field payloads and derived case data as well as raw document text, and removes reports. Failed document/report deletions remain retryable and are not counted as successfully purged cases. Review/audit payload details are redacted; audit identity/action/timestamps remain. Copies downloaded by users, external caches and backups require separate organizational policies. Generic case deletion still needs a complete storage lifecycle audit.

A 90-day value is an application policy, not a statutory DPDP compliance claim. Qualified review is required for the actual purposes, notices, lawful processing basis, retention exceptions, rights requests, breach handling and phased legal commencement. No compliance certification is claimed.

Official sources inspected 2026-11-25:
- MeitY DPDP Rules and enforcement timeline: https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa
- Gazette rules: https://egazette.gov.in/WriteReadData/2025/267650.pdf

The current legal corpus is unreviewed; it is inspectable but excluded from authoritative answers. Form 21 automation is not implemented. No government login/CAPTCHA is bypassed. No infrastructure was deployed.

Full authorization/API/migration/security tests could not run locally. Rate limiting is inherited process-local behavior, not a distributed protection guarantee. Private object storage, encryption-at-rest management, production observability and rights-request workflows remain pilot blockers.
