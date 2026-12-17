"""Lyzr Agent Studio Multi-Agent Orchestration Router (/api/lyzr/*)."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_authorized_case, get_optional_user
from app.db.database import get_db
from app.db.repository import add_audit_log, build_land_case_response
from app.services.lyzr_orchestrator import (
    get_lyzr_public_status,
    orchestrate_case_query,
    provision_lyzr_agents,
)

router = APIRouter()


class LyzrProvisionRequest(BaseModel):
    api_key: str = Field(..., min_length=6)
    provider_id: str = "OpenAI"
    model: str = "gpt-4o-mini"
    llm_credential_id: str = "lyzr_openai"


class LyzrOrchestrateRequest(BaseModel):
    case_id: str = "BHOOMI-DEMO-001"
    query: str = Field(..., min_length=2, max_length=2000)
    persona: str = "farmer"
    language: str = "en"
    session_id: Optional[str] = None
    api_key_override: Optional[str] = None
    manager_agent_id_override: Optional[str] = None
    worker_agent_ids_override: Optional[Dict[str, str]] = None
    case_snapshot: Optional[Dict[str, Any]] = None


@router.get("/lyzr/status")
def lyzr_status():
    return get_lyzr_public_status()


@router.post("/lyzr/provision")
def lyzr_provision(payload: LyzrProvisionRequest):
    try:
        return provision_lyzr_agents(
            api_key=payload.api_key,
            provider_id=payload.provider_id,
            model=payload.model,
            llm_credential_id=payload.llm_credential_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Lyzr provisioning failed: {exc}") from exc


@router.post("/lyzr/orchestrate")
def lyzr_orchestrate(
    payload: LyzrOrchestrateRequest,
    actor: dict = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    c_orm = get_authorized_case(payload.case_id, db, actor)
    case_obj = build_land_case_response(db, c_orm)
    case_dict = case_obj.model_dump() if hasattr(case_obj, "model_dump") else dict(case_obj)

    try:
        result = orchestrate_case_query(
            case_payload=case_dict,
            query=payload.query,
            persona=payload.persona,
            language=payload.language,
            session_id=payload.session_id,
            api_key_override=payload.api_key_override,
            manager_agent_id_override=payload.manager_agent_id_override,
            worker_agent_ids_override=payload.worker_agent_ids_override,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Lyzr orchestration call failed: {exc}") from exc

    add_audit_log(
        db,
        c_orm.id,
        actor["name"],
        actor["role"],
        "LYZR_ORCHESTRATION",
        f"Mode={result['mode']}, workers={','.join(result['routed_workers'])}, persona={payload.persona}",
    )
    db.commit()
    return result
