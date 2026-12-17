"""BhoomiAI FastAPI Main Application Entrypoint"""

import os
from contextlib import asynccontextmanager
from pathlib import Path


def _load_local_env() -> None:
    """Populate unset environment variables from the repo-root .env file if present."""
    env_path = Path(__file__).resolve().parents[2] / ".env"
    if not env_path.is_file():
        return
    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for raw_line in lines:
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not key:
            continue
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ.setdefault(key, value)


_load_local_env()

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy.orm.exc import StaleDataError
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.core.auth import (
    assert_safe_startup_config,
    is_production,
    seed_admin_user,
    seed_demo_reviewer,
)
from app.core.security import RateLimitMiddleware
from app.db.database import Base, SessionLocal, engine
from app.db.repository import seed_demo_cases


@asynccontextmanager
async def lifespan(app: FastAPI):
    assert_safe_startup_config()
    if not is_production():
        Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_admin_user(db)
        seed_demo_reviewer(db)
        seed_demo_cases(db, force_reset=False)
    finally:
        db.close()
    yield


def _allowed_origins() -> list[str]:
    raw = os.environ.get(
        "BHOOMI_CORS_ORIGINS",
        "https://shrikargs7-cloud.github.io,http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5174,http://localhost:5174",
    )
    return [o.strip() for o in raw.split(",") if o.strip()]


app = FastAPI(
    title="BhoomiAI Land Intelligence API",
    description="Evidence-first land document intelligence, lineage reconstruction, and discrepancy detection engine.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)


@app.exception_handler(StaleDataError)
async def stale_write_handler(request, exc):
    return JSONResponse(status_code=409, content={"detail": "Case changed during this operation. Reload the current evidence and retry."})
