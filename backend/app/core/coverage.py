"""Four separate questions about an analysis, never merged into one flag.

1. EXECUTION   Did the workflow run to the end, with every required worker
               output present?  completed | completed_with_errors | failed |
               running | not_run
2. COVERAGE    Did the evidence allow every required check to be assessed?
               sufficient | partial | insufficient | unknown
3. UNRESOLVED  How many findings remain open?
4. VERIFICATION Has a professional reviewed the findings?
               not_applicable | pending | complete

A successful execution with partial coverage is NOT "checks completed": a rule
reported not_assessable did not look at the case at all. A clean register is
therefore only ever described as "no findings in the checks that could be
assessed", and only an execution that succeeded can say even that.
"""
from typing import Any, Dict, Iterable, List, Optional

EXPECTED_RULES = tuple(f"R{i}" for i in range(1, 16))
ASSESSED = ("passed", "findings_detected")


def _get(row: Any, key: str):
    return row.get(key) if isinstance(row, dict) else getattr(row, key, None)


def compute_assessment(
    run_status: Optional[str],
    rule_status: Iterable[Any],
    findings: Iterable[Any] = (),
    jobs_active: bool = False,
    expected_rules: Iterable[str] = EXPECTED_RULES,
) -> Dict[str, Any]:
    rows = list(rule_status or [])
    findings = list(findings or [])
    expected = list(expected_rules)
    by_rule = {_get(r, "rule_id"): _get(r, "status") for r in rows}

    failed = sorted(r for r, s in by_rule.items() if s == "failed")
    # A rule absent from the output is a missing required worker result, not a
    # check that passed. Optional extras (R12G) are judged only when present.
    missing = [r for r in expected if r not in by_rule]
    not_assessed = [r for r in expected if by_rule.get(r) == "not_assessable"]
    assessed = [r for r in expected if by_rule.get(r) in ASSESSED]
    optional_failed = [r for r in failed if r not in expected]

    reasons: List[str] = []
    if run_status is None:
        execution = "not_run"
    elif jobs_active:
        execution = "running"
    elif failed or run_status in ("failed", "analysis_incomplete"):
        execution = "failed"
        if failed:
            reasons.append("rule(s) failed: " + ", ".join(failed))
        if run_status in ("failed", "analysis_incomplete") and not failed:
            reasons.append(f"run status {run_status}")
    elif not rows or missing:
        execution = "failed"
        reasons.append("required rule output missing: " + (", ".join(missing) if rows else "no rule results"))
    elif run_status == "completed_with_errors":
        execution = "completed_with_errors"
        reasons.append("a workflow worker exhausted its retries")
    else:
        execution = "completed"
    execution_succeeded = execution == "completed"

    if execution in ("not_run", "running"):
        coverage = "unknown"
    elif not assessed:
        coverage = "insufficient"
    elif len(assessed) == len(expected) and not failed:
        coverage = "sufficient"
    else:
        coverage = "partial"
    # Coverage can never be "sufficient" while execution is not a clean success.
    if coverage == "sufficient" and not execution_succeeded:
        coverage = "partial"

    pending = sum(1 for f in findings if _get(f, "review_status") == "pending")
    reviewed = len(findings) - pending
    if not findings:
        verification = "not_applicable"
    elif pending:
        verification = "pending"
    else:
        verification = "complete"

    if execution_succeeded and coverage == "sufficient":
        summary = "All required checks ran and were assessable."
    elif execution_succeeded:
        summary = (f"Workflow ran, but only {len(assessed)} of {len(expected)} required checks could be "
                   f"assessed from the documents provided; {len(not_assessed)} could not be assessed.")
    elif execution == "running":
        summary = "Analysis is still running."
    elif execution == "not_run":
        summary = "No analysis has run yet."
    else:
        summary = "Analysis did not complete (" + "; ".join(reasons or [execution]) + "). Do not rely on this result."

    return {
        "execution": execution,
        "execution_succeeded": execution_succeeded,
        "execution_reasons": reasons,
        "coverage": coverage,
        "coverage_sufficient": coverage == "sufficient",
        "required_rule_ids": expected,
        "assessed_rule_ids": assessed,
        "not_assessed_rule_ids": not_assessed,
        "failed_rule_ids": failed,
        "missing_rule_ids": missing,
        "unresolved_findings": len(findings),
        "verification": verification,
        "findings_pending_review": pending,
        "findings_reviewed": reviewed,
        "summary": summary,
    }
