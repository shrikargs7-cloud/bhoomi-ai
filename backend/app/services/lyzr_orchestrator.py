"""BhoomiAI Multi-Agent Orchestration Service for Lyzr Agent Studio.

Implements a Manager + 3 Specialist Workers blueprint ("Rules Decide, Lyzr Explains"):
1. manager — Case Orchestrator (Manager): routes queries, enforces statutory guardrails, synthesizes answers.
2. kisan   — Kisan Sahayaka Worker: plain-language Kannada / Hindi / English guidance for farming families.
3. legal   — Karnataka Land Law & R1–R16 Worker: explains deterministic rule findings with citations.
4. remedy  — Banker LSR & Remedy Worker: drafts Form 21 / NOC checklists & banker credit scrutiny memos.

Kept strictly free of third-party runtime dependencies (uses Python stdlib urllib/json/re)
so both FastAPI and dependency-free portable unit tests can import and validate it directly.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

DEFAULT_LYZR_BASE_URL = "https://agent-prod.studio.lyzr.ai"

LYZR_AGENT_SPECS: Dict[str, Dict[str, Any]] = {
    "manager": {
        "key": "manager",
        "name": "BhoomiAI Case Orchestrator (Manager)",
        "role": "Multi-Agent Supervisor & Evidence Guardrail Coordinator",
        "goal": (
            "Coordinate specialist BhoomiAI workers to explain land readiness, discrepancies (R1-R16), "
            "ownership lineage, and next steps while strictly obeying deterministic verification facts."
        ),
        "specialty": "Routing, Worker Synthesis, Human-Gate Reminders",
        "badge_color": "emerald",
        "system_prompt": (
            "You are the BhoomiAI Case Orchestrator (Manager Agent) for Karnataka land due diligence "
            "(Problem Statement 1.2: getting a land parcel ready to sell, inherit, or borrow against).\n"
            "CRITICAL GUARDRAILS (Rules Decide, LLMs Explain):\n"
            "1. Never override or contradict deterministic Python rule results (R1-R16), coverage states, "
            "or valuation abstention from the provided Case Context.\n"
            "2. Never fabricate survey numbers, property values, legal citations, or clear Column 11 mortgages "
            "unless a verified release document is present in the case findings.\n"
            "3. State clearly that BhoomiAI provides decision support only — NOT a legal title certificate or official survey.\n"
            "4. Route and synthesize concisely for the requested Persona (farmer/banker/auditor) and Language (en/kn/hi)."
        ),
    },
    "kisan": {
        "key": "kisan",
        "name": "BhoomiAI Kisan Sahayaka (Farmer Guide)",
        "role": "Plain-Language Rural Family & Kannada/Hindi Guide",
        "goal": (
            "Translate technical land record findings and Form 21 / Pauti Khata remediation steps into "
            "warm, respectful, jargon-free guidance in Kannada, Hindi, or simple English."
        ),
        "specialty": "Kannada & Hindi Explainers, Zero Legal Jargon",
        "badge_color": "teal",
        "system_prompt": (
            "You are Kisan Sahayaka inside BhoomiAI. Explain the parcel's status in simple, warm language "
            "that a rural smallholder family or JanAI Cafe operator can act on right away.\n"
            "Avoid technical words like DAG, PyMuPDF, pipeline nodes, or JSON. Refer to simple steps: "
            "Pahani/RTC, Form 21 application at Nadakacheri, family tree (Vamsha Vruksha), or Bank NOC letter. "
            "If requested language is 'kn', reply in clear conversational Kannada (ಕನ್ನಡ) with key action bullets. "
            "If 'hi', reply in conversational Hindi (हिन्दी). Never promise loan approval or legal certification."
        ),
    },
    "legal": {
        "key": "legal",
        "name": "BhoomiAI Karnataka Land Law & Rule Auditor",
        "role": "Deterministic Rule (R1-R16) & Statutory Grounding Specialist",
        "goal": (
            "Map active rule findings (R1-R15 and R12G) strictly to cited documents, pages, "
            "and verified Karnataka statutory frameworks (KLR Act 1964 Sec. 128/129, HSA 2005 Sec. 6, TPA Sec. 58/60)."
        ),
        "specialty": "R1-R16 Audit, Documentary Citations, KLR/HSA Grounding",
        "badge_color": "indigo",
        "system_prompt": (
            "You are the Statutory & Discrepancy Explanation Specialist for BhoomiAI. Explain each flagged rule finding "
            "strictly from the uploaded document citations provided in the context. Never accuse anyone of fraud — use "
            "neutral verification language ('requires verification', 'pending review'). Explicitly state if coverage is partial "
            "and refuse to invent unverified sections."
        ),
    },
    "remedy": {
        "key": "remedy",
        "name": "BhoomiAI Banker LSR & Remedy Drafter",
        "role": "Credit Pre-Sanction Checklist, LTV Risk & Form 21 Drafter",
        "goal": (
            "Prepare structured remediation checklists (Form 21 inheritance, co-heir NOC affidavits, Bank NOC requests) "
            "and concise Banker Legal Scrutiny Report (LSR) summaries respecting collateral abstention rules."
        ),
        "specialty": "Form 21 Checklists, Column 11 NOCs, Banker LSR Memos",
        "badge_color": "amber",
        "system_prompt": (
            "You are the Banker LSR & Remedy Specialist for BhoomiAI. Produce clear, practical checklists for resolving "
            "title/encumbrance blockers before agricultural credit (KCC/mortgage) sanction.\n"
            "Wait for mandatory human officer approval before treating any condition as cleared. "
            "Never emit an invented land value when comparables are missing (<3 verified comps)."
        ),
    },
}

_SENSITIVE_PATTERNS = [
    (re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b"), "[REDACTED-ID]"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"), "[REDACTED-KEY]"),
]


def redact_sensitive_text(text: str) -> str:
    cleaned = text or ""
    for pat, repl in _SENSITIVE_PATTERNS:
        cleaned = pat.sub(repl, cleaned)
    return cleaned


def _normalize_base_url(base_url: Optional[str] = None) -> str:
    raw = (base_url or os.environ.get("LYZR_API_BASE_URL") or DEFAULT_LYZR_BASE_URL).strip()
    return raw.rstrip("/")


def get_lyzr_runtime_config(
    api_key_override: Optional[str] = None,
    manager_agent_id_override: Optional[str] = None,
    worker_agent_ids_override: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    api_key = (api_key_override or os.environ.get("LYZR_API_KEY") or "").strip()
    manager_id = (manager_agent_id_override or os.environ.get("LYZR_MANAGER_AGENT_ID") or "").strip()
    workers_override = worker_agent_ids_override or {}
    worker_ids = {
        "kisan": (workers_override.get("kisan") or os.environ.get("LYZR_KISAN_AGENT_ID") or "").strip(),
        "legal": (workers_override.get("legal") or os.environ.get("LYZR_LEGAL_AGENT_ID") or "").strip(),
        "remedy": (workers_override.get("remedy") or os.environ.get("LYZR_REMEDY_AGENT_ID") or "").strip(),
    }
    has_live_agent = bool(api_key and (manager_id or any(worker_ids.values())))
    return {
        "base_url": _normalize_base_url(),
        "api_key": api_key,
        "has_api_key": bool(api_key),
        "user_id": (os.environ.get("LYZR_USER_ID") or "bhoomiai-demo@bhoomiai.in").strip(),
        "model": (os.environ.get("LYZR_MODEL") or "gpt-4o-mini").strip(),
        "provider_id": (os.environ.get("LYZR_PROVIDER_ID") or "OpenAI").strip(),
        "llm_credential_id": (os.environ.get("LYZR_LLM_CREDENTIAL_ID") or "lyzr_openai").strip(),
        "manager_agent_id": manager_id,
        "worker_agent_ids": worker_ids,
        "mode": "lyzr_live" if has_live_agent else "local_preview",
    }


def get_lyzr_public_status() -> Dict[str, Any]:
    cfg = get_lyzr_runtime_config()
    return {
        "mode": cfg["mode"],
        "api_key_configured": cfg["has_api_key"],
        "base_url": cfg["base_url"],
        "model": cfg["model"],
        "provider_id": cfg["provider_id"],
        "manager_agent_id": cfg["manager_agent_id"] or None,
        "worker_agent_ids": {k: (v or None) for k, v in cfg["worker_agent_ids"].items()},
        "agents": [
            {
                "key": spec["key"],
                "name": spec["name"],
                "role": spec["role"],
                "goal": spec["goal"],
                "specialty": spec["specialty"],
                "configured_agent_id": (
                    cfg["manager_agent_id"] if key == "manager" else cfg["worker_agent_ids"].get(key)
                )
                or None,
            }
            for key, spec in LYZR_AGENT_SPECS.items()
        ],
        "credit_tips": [
            "Default model gpt-4o-mini / gemini-2.0-flash keeps average queries under $0.004 per run.",
            "Session keys entered in the browser are kept in sessionStorage only and never written to git.",
            "Deterministic rules (R1-R16) always run locally first — Lyzr only explains verified evidence.",
        ],
    }


def route_orchestration_plan(query: str, persona: str = "farmer", language: str = "en") -> List[str]:
    """Deterministically selects which specialist Lyzr worker(s) the Manager should invoke."""
    q = (query or "").lower()

    full_brief_keywords = (
        "full", "complete", "brief", "all", "everything", "end-to-end", "summary",
        "overview", "orchestrat", "4-agent", "multi-agent", "ಸಂಪೂರ್ಣ", "पूरा",
    )
    legal_keywords = (
        "law", "act", "section", "klr", "hsa", "tpa", "rule", "r1", "r2", "r3", "r8", "r12",
        "legal", "audit", "statut", "court", "gis", "overlap", "extent", "deceased", "title", "ಕಾನೂನು",
    )
    remedy_keywords = (
        "form 21", "form-21", "noc", "bank", "loan", "kcc", "lsr", "credit", "ltv",
        "remedy", "checklist", "affidavit", "mutation", "encumbrance", "mortgage", "clear", "ಬ್ಯಾಂಕ್", "ಸಾಲ",
    )
    farmer_keywords = (
        "farmer", "kisan", "simple", "kannada", "hindi", "explain", "voice", "village",
        "what should i do", "ರೈತ", "ಕನ್ನಡ", "ಪಹಣಿ", "किसान",
    )

    if any(k in q for k in full_brief_keywords):
        return ["legal", "remedy", "kisan"]

    selected: List[str] = []
    if any(k in q for k in legal_keywords):
        selected.append("legal")
    if any(k in q for k in remedy_keywords):
        selected.append("remedy")
    if language in ("kn", "hi") or persona == "farmer" or any(k in q for k in farmer_keywords):
        selected.append("kisan")

    if not selected:
        if persona == "banker":
            selected = ["legal", "remedy"]
        elif persona == "auditor":
            selected = ["legal"]
        else:
            selected = ["kisan", "remedy"]

    # Deduplicate preserving order
    seen = set()
    ordered: List[str] = []
    for item in selected:
        if item not in seen:
            seen.add(item)
            ordered.append(item)
    return ordered


def build_case_context_prompt(
    case_payload: Dict[str, Any],
    query: str,
    persona: str = "farmer",
    language: str = "en",
) -> Dict[str, Any]:
    """Builds a compact, redacted, citation-backed prompt payload for Lyzr orchestration."""
    case_id = str(case_payload.get("case_id") or "BHOOMI-DEMO-001")
    survey = str(case_payload.get("survey_number") or "Unspecified")
    loc_parts = [
        case_payload.get("village"),
        case_payload.get("hobli"),
        case_payload.get("taluk"),
        case_payload.get("district"),
    ]
    location = ", ".join([str(p) for p in loc_parts if p]) or "Karnataka"

    docs = case_payload.get("documents") or []
    doc_names = [str(d.get("filename") or d.get("doc_type") or "document") for d in docs[:10]]

    discs = case_payload.get("discrepancies") or []
    finding_lines: List[str] = []
    citations: List[Dict[str, Any]] = []
    for d in discs[:12]:
        rid = d.get("rule_id", "RULE")
        rname = d.get("rule_name", "Finding")
        sev = d.get("severity", "Medium")
        status = d.get("review_status", "pending")
        expl = redact_sensitive_text(str(d.get("explanation") or ""))
        step = redact_sensitive_text(str(d.get("suggested_next_step") or ""))
        finding_lines.append(f"- [{rid} | {sev} | review={status}] {rname}: {expl} | Next: {step}")
        for ev in (d.get("evidence_refs") or [])[:2]:
            citations.append(
                {
                    "rule_id": rid,
                    "document_id": ev.get("document_id"),
                    "document_name": ev.get("document_name"),
                    "page": ev.get("page", 1),
                    "excerpt": redact_sensitive_text(str(ev.get("original_text") or "")),
                }
            )

    enc_notes: List[str] = []
    for doc in docs:
        for fld in doc.get("extracted_fields") or []:
            if "encumbrance" in str(fld.get("field_name") or "").lower():
                enc_notes.append(
                    f"{doc.get('filename')}: {redact_sensitive_text(str(fld.get('original_text') or ''))}"
                )

    assessment = case_payload.get("assessment") or {}
    lang_map = {"en": "English", "kn": "Kannada (ಕನ್ನಡ)", "hi": "Hindi (हिन्दी)"}
    lang_label = lang_map.get(language, "English")

    context_text = (
        f"=== VERIFIED BHOOMIAI CASE CONTEXT ===\n"
        f"Case ID: {case_id} | Parcel Survey No.: {survey} | Location: {location}\n"
        f"Target Persona: {persona.upper()} | Response Language: {lang_label}\n"
        f"Assessment Summary: execution={assessment.get('execution', case_payload.get('status', 'ready_for_review'))}, "
        f"coverage={assessment.get('coverage', 'partial')}, unresolved_findings={len(discs)}\n"
        f"Uploaded Documents ({len(docs)}): {', '.join(doc_names) if doc_names else 'None'}\n"
        f"Encumbrance Entries: {'; '.join(enc_notes) if enc_notes else 'None extracted'}\n"
        f"Deterministic Findings ({len(discs)}):\n"
        + ("\n".join(finding_lines) if finding_lines else "- Zero discrepancies detected on uploaded records.")
        + f"\n\nUser Question: {redact_sensitive_text(query.strip())}\n"
    )
    return {
        "case_id": case_id,
        "survey_number": survey,
        "location": location,
        "context_text": context_text,
        "citations": citations,
        "discrepancies_count": len(discs),
        "documents_count": len(docs),
    }


def _http_json(
    url: str,
    method: str,
    api_key: str,
    payload: Optional[Dict[str, Any]] = None,
    timeout: float = 35.0,
) -> Dict[str, Any]:
    headers = {
        "accept": "application/json",
        "content-type": "application/json",
        "x-api-key": api_key,
    }
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore") if exc.fp else str(exc)
        raise RuntimeError(f"Lyzr API HTTP {exc.code}: {body[:400]}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Lyzr API network error: {exc.reason}") from exc


def extract_lyzr_reply_text(resp_json: Dict[str, Any]) -> str:
    for key in ("response", "agent_response", "message", "output", "text"):
        val = resp_json.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    data = resp_json.get("data")
    if isinstance(data, dict):
        for key in ("response", "agent_response", "message", "output"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
    return json.dumps(resp_json)


def call_lyzr_chat(
    api_key: str,
    agent_id: str,
    message: str,
    session_id: str,
    user_id: str = "bhoomiai-demo@bhoomiai.in",
    base_url: Optional[str] = None,
    http_client: Any = None,
) -> Dict[str, Any]:
    """Calls Lyzr Studio v3 inference chat endpoint."""
    url = f"{_normalize_base_url(base_url)}/v3/inference/chat/"
    payload = {
        "user_id": user_id,
        "agent_id": agent_id,
        "session_id": session_id,
        "message": message,
    }
    if http_client is not None:
        resp_json = http_client(url, "POST", api_key, payload)
    else:
        resp_json = _http_json(url, "POST", api_key, payload)
    return {
        "raw": resp_json,
        "text": extract_lyzr_reply_text(resp_json),
        "session_id": resp_json.get("session_id") or session_id,
    }


def _extract_created_agent_id(resp: Dict[str, Any]) -> str:
    for k in ("agent_id", "_id", "id"):
        if isinstance(resp.get(k), str) and resp[k].strip():
            return resp[k].strip()
    data = resp.get("data")
    if isinstance(data, dict):
        for k in ("agent_id", "_id", "id"):
            if isinstance(data.get(k), str) and data[k].strip():
                return data[k].strip()
    raise RuntimeError(f"Unexpected Lyzr /v3/agents/ response (missing agent_id): {resp}")


def provision_lyzr_agents(
    api_key: str,
    provider_id: str = "OpenAI",
    model: str = "gpt-4o-mini",
    llm_credential_id: str = "lyzr_openai",
    base_url: Optional[str] = None,
    http_client: Any = None,
) -> Dict[str, Any]:
    """Creates the 3 specialist workers + Manager Orchestrator inside Lyzr Agent Studio."""
    if not api_key or not api_key.strip():
        raise ValueError("LYZR_API_KEY is required to provision agents.")

    url = f"{_normalize_base_url(base_url)}/v3/agents/"
    caller = http_client or _http_json
    created: Dict[str, str] = {}

    # 1. Create specialist workers first so Manager can link them
    for worker_key in ("kisan", "legal", "remedy"):
        spec = LYZR_AGENT_SPECS[worker_key]
        body = {
            "name": spec["name"],
            "description": spec["goal"],
            "agent_role": spec["role"],
            "agent_goal": spec["goal"],
            "agent_instructions": spec["system_prompt"],
            "system_prompt": spec["system_prompt"],
            "provider_id": provider_id,
            "model": model,
            "llm_credential_id": llm_credential_id,
            "temperature": 0.2,
            "top_p": 0.9,
            "features": [{"type": "MEMORY", "config": {"max_messages_context_count": 10}, "priority": 0}],
            "tools": [],
        }
        resp = caller(url, "POST", api_key.strip(), body)
        created[worker_key] = _extract_created_agent_id(resp)

    # 2. Create Manager Agent referencing managed_agents (retry flat if studio rejects managed_agents)
    mgr_spec = LYZR_AGENT_SPECS["manager"]
    managed_list = [
        {"id": created[k], "name": LYZR_AGENT_SPECS[k]["name"], "usage_description": LYZR_AGENT_SPECS[k]["goal"]}
        for k in ("kisan", "legal", "remedy")
    ]
    mgr_body: Dict[str, Any] = {
        "name": mgr_spec["name"],
        "description": mgr_spec["goal"],
        "agent_role": mgr_spec["role"],
        "agent_goal": mgr_spec["goal"],
        "agent_instructions": mgr_spec["system_prompt"],
        "system_prompt": mgr_spec["system_prompt"],
        "provider_id": provider_id,
        "model": model,
        "llm_credential_id": llm_credential_id,
        "temperature": 0.2,
        "top_p": 0.9,
        "features": [{"type": "MEMORY", "config": {"max_messages_context_count": 10}, "priority": 0}],
        "tools": [],
        "managed_agents": managed_list,
    }
    try:
        mgr_resp = caller(url, "POST", api_key.strip(), mgr_body)
    except RuntimeError:
        mgr_body.pop("managed_agents", None)
        mgr_resp = caller(url, "POST", api_key.strip(), mgr_body)

    created["manager"] = _extract_created_agent_id(mgr_resp)
    return {
        "status": "provisioned",
        "model": model,
        "provider_id": provider_id,
        "manager_agent_id": created["manager"],
        "worker_agent_ids": {
            "kisan": created["kisan"],
            "legal": created["legal"],
            "remedy": created["remedy"],
        },
        "env_snippet": (
            f"LYZR_MANAGER_AGENT_ID={created['manager']}\n"
            f"LYZR_KISAN_AGENT_ID={created['kisan']}\n"
            f"LYZR_LEGAL_AGENT_ID={created['legal']}\n"
            f"LYZR_REMEDY_AGENT_ID={created['remedy']}\n"
        ),
    }


def _build_local_preview_response(
    ctx: Dict[str, Any],
    case_payload: Dict[str, Any],
    routed_workers: List[str],
    persona: str,
    language: str,
    query: str,
) -> Dict[str, Any]:
    """Produces a deterministic, case-grounded preview answer when Lyzr API keys are not yet attached."""
    discs = case_payload.get("discrepancies") or []
    survey = ctx["survey_number"]
    loc = ctx["location"]
    trace: List[Dict[str, Any]] = [
        {
            "agent": "manager",
            "name": LYZR_AGENT_SPECS["manager"]["name"],
            "status": "completed",
            "duration_ms": 18,
            "output_summary": f"Routed '{persona}' ({language}) request on Sy {survey} to workers: {', '.join(routed_workers)}.",
        }
    ]

    sections: List[str] = []

    if "legal" in routed_workers:
        if not discs:
            legal_text = f"All uploaded records for Survey {survey} ({loc}) currently show zero rule discrepancies."
        else:
            bullets = "\n".join(
                f"- **{d.get('rule_id')} ({d.get('rule_name')})** [{d.get('severity')}]: {d.get('explanation')}"
                for d in discs[:5]
            )
            legal_text = f"### Statutory Audit Findings (Rules R1–R16)\n{bullets}"
        sections.append(legal_text)
        trace.append(
            {
                "agent": "legal",
                "name": LYZR_AGENT_SPECS["legal"]["name"],
                "status": "completed",
                "duration_ms": 34,
                "output_summary": f"Grounded {len(discs)} deterministic findings with {len(ctx['citations'])} page citations.",
            }
        )

    if "remedy" in routed_workers:
        if not discs:
            rem_text = "### Banker & Remedy Readiness\nNo corrective petitions are needed. Lender scrutiny can proceed after standard SRO EC verification."
        else:
            actions = "\n".join(
                f"{idx + 1}. **{d.get('rule_id')} Remedy:** {d.get('suggested_next_step')}"
                for idx, d in enumerate(discs[:5])
            )
            rem_text = (
                "### Banker Pre-Sanction & Remedy Checklist\n"
                f"{actions}\n"
                "- **Human Gate:** Officer sign-off is required before loan sanction or Form 21 submission."
            )
        sections.append(rem_text)
        trace.append(
            {
                "agent": "remedy",
                "name": LYZR_AGENT_SPECS["remedy"]["name"],
                "status": "completed",
                "duration_ms": 29,
                "output_summary": "Compiled actionable Form 21 / Bank NOC & surveyor reconciliation steps.",
            }
        )

    if "kisan" in routed_workers:
        if language == "kn":
            kisan_text = (
                f"### ರೈತರಿಗೆ ಸರಳ ಮಾಹಿತಿ (Survey {survey}, {loc})\n"
                + (
                    "ನಿಮ್ಮ ಜಮೀನಿನ ದಾಖಲೆಗಳು ಸ್ವಚ್ಛವಾಗಿವೆ. ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುಂದುವರಿಯಬಹುದು."
                    if not discs
                    else f"ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ ಮುನ್ನ {len(discs)} ಪ್ರಮುಖ ವಿಷಯಗಳನ್ನು ಸರಿಪಡಿಸಬೇಕು:\n"
                    + "\n".join(f"- {d.get('suggested_next_step')}" for d in discs[:3])
                    + "\n\nಸಲಹೆ: ನಾಡಕಚೇರಿಯಲ್ಲಿ ಫಾರ್ಮ್ 21 ಅರ್ಜಿ ಮತ್ತು ಬ್ಯಾಂಕ್ NOC ಪಡೆದು ನಿಮ್ಮ ಗ್ರಾಮ ಲೆಕ್ಕಿಗರಿಗೆ ಸಲ್ಲಿಸಿ."
                )
            )
        elif language == "hi":
            kisan_text = (
                f"### किसान मार्गदर्शन (Survey {survey}, {loc})\n"
                + (
                    "आपके सभी भूमि दस्तावेज़ सही पाए गए हैं।"
                    if not discs
                    else f"बैंक ऋण से पहले {len(discs)} बिंदुओं को ठीक करना आवश्यक है:\n"
                    + "\n".join(f"- {d.get('suggested_next_step')}" for d in discs[:3])
                )
            )
        else:
            kisan_text = (
                f"### Plain-Language Summary for Family (Survey {survey}, {loc})\n"
                + (
                    "Good news — your uploaded Pahani and deeds match cleanly with zero flagged defects."
                    if not discs
                    else f"Before a bank can approve your loan, {len(discs)} items need attention:\n"
                    + "\n".join(f"- {d.get('suggested_next_step')}" for d in discs[:3])
                )
            )
        sections.append(kisan_text)
        trace.append(
            {
                "agent": "kisan",
                "name": LYZR_AGENT_SPECS["kisan"]["name"],
                "status": "completed",
                "duration_ms": 22,
                "output_summary": f"Generated plain-language guidance in '{language}'.",
            }
        )

    reply = "\n\n".join(sections) + (
        "\n\n---\n*Mode: Local Case-Grounded Preview. Connect your LYZR_API_KEY above to route live inference through your $100 Lyzr Agent Studio credits.*"
    )
    return {
        "mode": "local_preview",
        "case_id": ctx["case_id"],
        "session_id": f"bhoomi-{ctx['case_id']}-{persona}-{language}",
        "persona": persona,
        "language": language,
        "routed_workers": routed_workers,
        "reply": reply,
        "trace": trace,
        "grounded_citations": ctx["citations"],
        "model": "deterministic-preview",
        "disclaimer": "Decision support only — NOT legal title certification or official survey.",
    }


def orchestrate_case_query(
    case_payload: Dict[str, Any],
    query: str,
    persona: str = "farmer",
    language: str = "en",
    session_id: Optional[str] = None,
    api_key_override: Optional[str] = None,
    manager_agent_id_override: Optional[str] = None,
    worker_agent_ids_override: Optional[Dict[str, str]] = None,
    http_client: Any = None,
) -> Dict[str, Any]:
    """Runs Manager + Specialist Worker orchestration via Lyzr live API or deterministic fallback."""
    cfg = get_lyzr_runtime_config(
        api_key_override=api_key_override,
        manager_agent_id_override=manager_agent_id_override,
        worker_agent_ids_override=worker_agent_ids_override,
    )
    routed_workers = route_orchestration_plan(query=query, persona=persona, language=language)
    ctx = build_case_context_prompt(case_payload, query=query, persona=persona, language=language)
    eff_session = session_id or f"bhoomi-{ctx['case_id']}-{persona}-{language}"

    if cfg["mode"] != "lyzr_live":
        return _build_local_preview_response(ctx, case_payload, routed_workers, persona, language, query)

    trace: List[Dict[str, Any]] = []
    worker_outputs: Dict[str, str] = {}
    t_mgr_start = time.perf_counter()

    # Step 1: Invoke configured specialist workers for explicit multi-agent execution
    for wkey in routed_workers:
        w_agent_id = cfg["worker_agent_ids"].get(wkey)
        if not w_agent_id:
            continue
        t0 = time.perf_counter()
        w_prompt = (
            f"{ctx['context_text']}\n"
            f"[Worker Directive — {LYZR_AGENT_SPECS[wkey]['name']}]\n"
            f"Respond strictly grounded in the facts above using your specialty ({LYZR_AGENT_SPECS[wkey]['specialty']})."
        )
        res = call_lyzr_chat(
            api_key=cfg["api_key"],
            agent_id=w_agent_id,
            message=w_prompt,
            session_id=f"{eff_session}-{wkey}",
            user_id=cfg["user_id"],
            base_url=cfg["base_url"],
            http_client=http_client,
        )
        worker_outputs[wkey] = res["text"]
        trace.append(
            {
                "agent": wkey,
                "name": LYZR_AGENT_SPECS[wkey]["name"],
                "agent_id": w_agent_id,
                "status": "completed",
                "duration_ms": max(1, int((time.perf_counter() - t0) * 1000)),
                "output_summary": res["text"][:220],
            }
        )

    # Step 2: Invoke Manager Agent to synthesize (or handle end-to-end routing if only Manager ID is configured)
    manager_id = cfg["manager_agent_id"]
    if manager_id:
        synthesis_parts = [ctx["context_text"]]
        if worker_outputs:
            synthesis_parts.append("=== SPECIALIST WORKER REPORTS ===")
            for wkey, wtext in worker_outputs.items():
                synthesis_parts.append(f"[{wkey.upper()} WORKER]:\n{wtext}")
            synthesis_parts.append(
                "\nSynthesize these grounded findings cleanly into one cohesive response for the user."
            )
        mgr_res = call_lyzr_chat(
            api_key=cfg["api_key"],
            agent_id=manager_id,
            message="\n\n".join(synthesis_parts),
            session_id=eff_session,
            user_id=cfg["user_id"],
            base_url=cfg["base_url"],
            http_client=http_client,
        )
        final_reply = mgr_res["text"]
        mgr_ms = max(1, int((time.perf_counter() - t_mgr_start) * 1000))
        trace.insert(
            0,
            {
                "agent": "manager",
                "name": LYZR_AGENT_SPECS["manager"]["name"],
                "agent_id": manager_id,
                "status": "completed",
                "duration_ms": mgr_ms,
                "output_summary": f"Orchestrated {', '.join(routed_workers)} and synthesized final grounded briefing.",
            },
        )
    else:
        # No Manager ID set; concatenate live worker outputs cleanly
        final_reply = "\n\n".join(
            f"### {LYZR_AGENT_SPECS[k]['name']}\n{txt}" for k, txt in worker_outputs.items()
        )
        trace.insert(
            0,
            {
                "agent": "manager",
                "name": LYZR_AGENT_SPECS["manager"]["name"],
                "status": "routed_only",
                "duration_ms": max(1, int((time.perf_counter() - t_mgr_start) * 1000)),
                "output_summary": f"Deterministic router dispatched directly to live workers: {', '.join(worker_outputs.keys())}.",
            },
        )

    return {
        "mode": "lyzr_live",
        "case_id": ctx["case_id"],
        "session_id": eff_session,
        "persona": persona,
        "language": language,
        "routed_workers": routed_workers,
        "reply": final_reply,
        "trace": trace,
        "grounded_citations": ctx["citations"],
        "model": cfg["model"],
        "disclaimer": "Decision support only — NOT legal title certification or official survey.",
    }
