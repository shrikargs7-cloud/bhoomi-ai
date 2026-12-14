"""Authentication, Role Management and Case-Level Authorization for BhoomiAI.

Security model
--------------
* Identity comes **only** from a verified Bearer JWT. No request header can
  influence the caller's role (the former ``X-Demo-Role`` override allowed any
  logged-in user to escalate to reviewer and has been removed).
* ``BHOOMI_JWT_SECRET`` must be supplied by the environment. There is no
  committed fallback secret. Outside demo mode a missing secret is fatal.
* Roles are ``farmer`` < ``reviewer`` < ``admin``. Self-registration always
  creates a ``farmer``; elevation is an admin-only action.
* Demo mode (``BHOOMI_DEMO_MODE``, default on for local development) grants an
  anonymous, read-biased ``guest`` identity that can only touch cases flagged
  as public synthetic demo data. It is refused at startup when
  ``BHOOMI_ENV=production``.
"""

import os
import secrets
import uuid
import warnings
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import UserORM, LandCaseORM

ROLE_FARMER = "farmer"
ROLE_REVIEWER = "reviewer"
ROLE_ADMIN = "admin"
ROLE_GUEST = "guest"

SELF_REGISTRABLE_ROLES = (ROLE_FARMER,)
ASSIGNABLE_ROLES = (ROLE_FARMER, ROLE_REVIEWER, ROLE_ADMIN)
VERIFICATION_ROLES = (ROLE_REVIEWER, ROLE_ADMIN)

JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.environ.get("BHOOMI_JWT_EXPIRY_HOURS", "24"))


def is_demo_mode() -> bool:
    return os.environ.get("BHOOMI_DEMO_MODE", "true").lower() == "true"


def is_production() -> bool:
    return os.environ.get("BHOOMI_ENV", "development").lower() == "production"


def _resolve_jwt_secret() -> str:
    """Reads the signing secret from the environment.

    Production/non-demo deployments must provide ``BHOOMI_JWT_SECRET``. In demo
    mode a random per-process secret is generated instead, so tokens simply stop
    working on restart rather than being forgeable by anyone reading the repo.
    """
    secret = os.environ.get("BHOOMI_JWT_SECRET", "").strip()
    if secret:
        if len(secret) < 32:
            raise RuntimeError(
                "BHOOMI_JWT_SECRET must be at least 32 characters. "
                "Generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
            )
        return secret
    if is_production() or not is_demo_mode():
        raise RuntimeError(
            "BHOOMI_JWT_SECRET is not set. Refusing to start without an "
            "environment-provided signing secret."
        )
    warnings.warn(
        "BHOOMI_JWT_SECRET is not set; using an ephemeral random secret for this "
        "process. All issued tokens become invalid when the server restarts.",
        RuntimeWarning,
        stacklevel=2,
    )
    return secrets.token_urlsafe(48)


JWT_SECRET = _resolve_jwt_secret()


def assert_safe_startup_config() -> None:
    """Fails fast on configuration that is unsafe for real landowner data."""
    if is_production() and is_demo_mode():
        raise RuntimeError(
            "BHOOMI_DEMO_MODE must be 'false' when BHOOMI_ENV=production. Demo "
            "mode allows unauthenticated access to public synthetic cases."
        )


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=JWT_EXPIRY_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("purpose") == "report_download":
            return None
        return payload
    except Exception:
        return None


def create_download_token(
    case_id: str,
    actor_id: str,
    actor_name: str,
    actor_role: str,
    ttl_seconds: int = 300,
) -> str:
    """Issues a short-lived HS256 JWT scoped strictly to downloading one case PDF report."""
    now = datetime.now(timezone.utc)
    payload = {
        "purpose": "report_download",
        "case_id": case_id,
        "sub": actor_id,
        "actor_name": actor_name,
        "actor_role": actor_role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def verify_download_token(token: str) -> Optional[dict]:
    """Verifies a report download JWT and enforces purpose == 'report_download'."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("purpose") != "report_download" or not payload.get("case_id"):
            return None
        return payload
    except Exception:
        return None


def seed_admin_user(db: Session) -> Optional[UserORM]:
    """Creates the bootstrap administrator from the environment, if configured.

    Set ``BHOOMI_ADMIN_EMAIL`` and ``BHOOMI_ADMIN_PASSWORD``. Nothing is seeded
    when they are absent, and an existing admin is never silently re-passworded.
    """
    email = os.environ.get("BHOOMI_ADMIN_EMAIL", "").lower().strip()
    password = os.environ.get("BHOOMI_ADMIN_PASSWORD", "")
    if not email or not password:
        return None
    existing = db.query(UserORM).filter(UserORM.email == email).first()
    if existing:
        if existing.role != ROLE_ADMIN:
            existing.role = ROLE_ADMIN
            db.commit()
        return existing
    if len(password) < 12:
        raise RuntimeError("BHOOMI_ADMIN_PASSWORD must be at least 12 characters.")
    admin = UserORM(
        id=new_uuid("usr"),
        email=email,
        name=os.environ.get("BHOOMI_ADMIN_NAME", "BhoomiAI Administrator").strip(),
        password_hash=hash_password(password),
        role=ROLE_ADMIN,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


def seed_demo_case_owner(db: Session) -> UserORM:
    """Returns the nominal owner record for the built-in synthetic demo cases.

    This account exists only so the seeded demo cases have an owner row. It is
    not a login: the password hash is a random value that is never disclosed, so
    the account cannot be authenticated as.
    """
    email = "demo-fixture@bhoomiai.invalid"
    owner = db.query(UserORM).filter(UserORM.email == email).first()
    if not owner:
        owner = UserORM(
            id="user-demo-fixture",
            email=email,
            name="Synthetic Demo Fixture Owner",
            password_hash=hash_password(secrets.token_urlsafe(32)),
            role=ROLE_FARMER,
        )
        db.add(owner)
        db.commit()
        db.refresh(owner)
    return owner


def seed_demo_reviewer(db: Session) -> Optional[UserORM]:
    """Creates the demo reviewer account used by the local demo and test suite.

    Only runs in demo mode. The password comes from ``BHOOMI_DEMO_REVIEWER_PASSWORD``
    so no working credential is committed to the repository.
    """
    if not is_demo_mode() or is_production():
        return None
    email = os.environ.get("BHOOMI_DEMO_REVIEWER_EMAIL", "demo-reviewer@bhoomiai.in").lower().strip()
    password = os.environ.get("BHOOMI_DEMO_REVIEWER_PASSWORD", "")
    if not password:
        return None
    existing = db.query(UserORM).filter(UserORM.email == email).first()
    if existing:
        return existing
    reviewer = UserORM(
        id=new_uuid("usr"),
        email=email,
        name="Demo Verification Officer",
        password_hash=hash_password(password),
        role=ROLE_REVIEWER,
    )
    db.add(reviewer)
    db.commit()
    db.refresh(reviewer)
    return reviewer


def _guest_actor() -> dict:
    return {
        "id": "guest",
        "email": "",
        "name": "Unauthenticated Guest",
        "role": ROLE_GUEST,
        "is_authenticated": False,
    }


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    """Resolves the caller's identity from the Bearer token alone.

    No request header can set or change the caller's role. Without a token the
    caller is an unauthenticated guest, which is only accepted in demo mode and
    only for public synthetic demo cases (see ``get_authorized_case``).
    """
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        payload = decode_access_token(token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token",
            )
        user = db.query(UserORM).filter(UserORM.id == payload["sub"]).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authenticated user no longer exists",
            )
        # The role is read from the database, not from the token or any header,
        # so a revoked or downgraded role takes effect immediately.
        return {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": user.role,
            "is_authenticated": True,
        }

    if not is_demo_mode():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    return _guest_actor()


def require_authenticated(actor: dict = Depends(get_optional_user)) -> dict:
    if not actor["is_authenticated"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    return actor


def require_role(*roles: str):
    """Dependency factory enforcing that the caller holds one of ``roles``."""

    def _dependency(actor: dict = Depends(get_optional_user)) -> dict:
        if not actor["is_authenticated"]:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required",
            )
        if actor["role"] not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This action requires one of these roles: {', '.join(roles)}",
            )
        return actor

    return _dependency


require_reviewer = require_role(*VERIFICATION_ROLES)
require_admin = require_role(ROLE_ADMIN)


def get_authorized_case(
    case_id: str,
    db: Session,
    actor: dict,
    require_write: bool = False,
) -> LandCaseORM:
    """Enforces case-level authorization.

    * Public synthetic demo cases are readable by anyone, and writable by a
      guest only in demo mode.
    * A private case is readable and writable by its owner, and by reviewers and
      admins carrying out verification work.
    * ``require_write=True`` is enforced, not merely accepted.
    """
    case = (
        db.query(LandCaseORM)
        .filter((LandCaseORM.case_code == case_id) | (LandCaseORM.id == case_id))
        .first()
    )
    if not case:
        raise HTTPException(status_code=404, detail=f"Case '{case_id}' not found")

    if case.is_public_demo:
        if require_write and not (actor["is_authenticated"] or is_demo_mode()):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to modify this case",
            )
        return case

    if not actor["is_authenticated"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to access private cases",
        )

    is_owner = bool(case.owner_user_id) and case.owner_user_id == actor["id"]
    is_staff = actor["role"] == ROLE_ADMIN or (actor["role"] == ROLE_REVIEWER and case.assigned_reviewer_id == actor["id"])
    if not (is_owner or is_staff):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this land case",
        )

    return case


def new_uuid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def can_access_case(case, actor):
    return bool(case.is_public_demo or (actor["is_authenticated"] and (
        case.owner_user_id == actor["id"] or actor["role"] == ROLE_ADMIN or
        (actor["role"] == ROLE_REVIEWER and case.assigned_reviewer_id == actor["id"]))))
