# Using the development build

1. Sign in and create a private land case. Public sample cases do not accept your private records.
2. Upload documents. Wait for extraction jobs to finish before requesting a review.
3. Read the per-check assessment table. “Not assessable” means more evidence is needed; a missing finding is not proof that a problem is solved.
4. Choose a goal and follow the draft checklist. The office/document/procedure catalogue requires Karnataka practitioner validation. Verify actual requirements and fees with the appropriate authority.
5. Record application progress independently. “I have done my part” and “Doesn't apply” never clear a blocker.
6. Upload the returned evidence through the relevant resolution step. A reviewer must inspect evidence relevant to that issue.
7. An owner/admin grants a specific reviewer access. The reviewer submits a current evidence fingerprint and rationale through the review API. Some reviewer administration and resolution verification controls remain API-only.
8. New evidence invalidates old approvals and may reopen review. History remains available; do not reuse an older report as a current assessment.
9. The map displays supplied geometry. Use /api/cases/{case_id}/gis/overlaps for intersection polygons/areas and /gis/export for GeoJSON. These are screening outputs, not legal survey certificates.
10. Voice opens documents/maps/ownership/next-action pages and reads case counts. Recognition requires explicit browser-service consent. Edit the transcript before navigating. Unsupported browsers or missing Kannada voices show a text fallback. It cannot verify issues or submit legal actions.

The administrator Lab displays actual bundled dataset/model artifacts. “Not evaluated” is shown when files are absent. Its synthetic metrics do not measure real farmer outcomes.
