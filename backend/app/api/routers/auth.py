"""Health & Authentication Router."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import (
    ASSIGNABLE_ROLES,
    ROLE_FARMER,
    create_access_token,
    get_optional_user,
    hash_password,
    new_uuid,
    require_admin,
    verify_password,
)
from app.db.database import get_db
from app.db.models import LandCaseORM, UserORM
from app.models.schemas import (
    AuthResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserRoleUpdateRequest,
)

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok", "app": "BhoomiAI", "version": "2.0.0-dev"}


@router.get("/ready")
def ready(db: Session = Depends(get_db)):
    from sqlalchemy import text
    from fastapi.responses import JSONResponse
    try:
        db.execute(text("SELECT 1"))
        db.execute(text("SELECT revision FROM land_cases LIMIT 1"))
    except Exception:
        db.rollback()
        return JSONResponse(status_code=503, content={"status": "not_ready", "detail": "Database or migrations unavailable"})
    return {"status": "ready", "background_jobs": "in_process_not_durable"}


@router.post("/auth/register", response_model=AuthResponse)
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(UserORM).filter(UserORM.email == payload.email.lower().strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")
    # Role is never taken from the request body: self-registration always
    # creates a farmer. Reviewer and admin roles are granted by an
    # administrator through POST /api/admin/users/{user_id}/role.
    user = UserORM(
        id=new_uuid("usr"),
        email=payload.email.lower().strip(),
        name=payload.name.strip() or "Bhoomi User",
        password_hash=hash_password(payload.password),
        role=ROLE_FARMER,
    )
    db.add(user)
    db.commit()
    token = create_access_token(user.id, user.email, user.role)
    return AuthResponse(
        access_token=token,
        user={"id": user.id, "email": user.email, "name": user.name, "role": user.role},
    )


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)):
    user = db.query(UserORM).filter(UserORM.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(user.id, user.email, user.role)
    return AuthResponse(
        access_token=token,
        user={"id": user.id, "email": user.email, "name": user.name, "role": user.role},
    )


@router.get("/auth/me")
def get_me(actor: dict = Depends(get_optional_user)):
    return actor


@router.post("/admin/users/{user_id}/role")
def set_user_role(
    user_id: str,
    payload: UserRoleUpdateRequest,
    actor: dict = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Administrator-only role assignment.

    Reviewer accounts exist only because an administrator created them, so a
    verification sign-off in the audit log is attributable to a vetted officer.
    """
    if payload.role not in ASSIGNABLE_ROLES:
        raise HTTPException(
            status_code=400,
            detail=f"Role must be one of: {', '.join(ASSIGNABLE_ROLES)}",
        )
    user = db.query(UserORM).filter(UserORM.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == actor["id"] and payload.role != "admin":
        raise HTTPException(
            status_code=400,
            detail="Administrators cannot remove their own admin role",
        )
    previous = user.role
    user.role = payload.role
    db.commit()
    return {
        "status": "updated",
        "user_id": user.id,
        "email": user.email,
        "previous_role": previous,
        "role": user.role,
        "changed_by": actor["email"],
    }


@router.get("/admin/users")
def list_users(actor: dict = Depends(require_admin), db: Session = Depends(get_db)):
    """Administrator-only user directory, for reviewer vetting."""
    users = db.query(UserORM).order_by(UserORM.created_at.asc()).all()
    return [
        {
            "id": u.id,
            "email": u.email,
            "name": u.name,
            "role": u.role,
            "created_at": u.created_at.strftime("%Y-%m-%d %H:%M:%S UTC"),
        }
        for u in users
    ]


@router.get("/integrations")
def integration_status():
    from app.services.integrations import provider_status
    return provider_status()
