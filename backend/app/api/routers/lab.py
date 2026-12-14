"""Read-only administrator view of real local experiment artifacts."""
import json
import os
from pathlib import Path
from fastapi import APIRouter, Depends
from app.core.auth import require_admin

router = APIRouter()
ROOT = Path(os.environ.get("BHOOMI_ARTIFACT_ROOT", str(Path(__file__).resolve().parents[4])))


@router.get("/lab/inventory")
def inventory(actor: dict = Depends(require_admin)):
    def load(path):
        try:
            return {"status": "available", "data": json.loads(path.read_text())}
        except (OSError, ValueError):
            return {"status": "not_evaluated", "data": None}
    return {"dataset": load(ROOT/"datasets/smoke/manifest.json"),
            "validation": load(ROOT/"datasets/smoke/validation.json"),
            "registry": load(ROOT/"models/experimental/registry.json"),
            "training_control": "read_only; run training via documented CLI",
            "scope": "Synthetic development experiments only"}
