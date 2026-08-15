"""Authentication endpoints. Ported from `app/api/v1/auth.py`."""

from datetime import UTC, datetime

import jwt
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from sqlalchemy import select

from app.core.config import settings
from app.core.errors import HTTPException
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_password,
)
from app.models.user import User
from app.schemas.auth import TokenPair, UserOut
from app.services.administration import security_monitor, session_service
from app.services.oidc_service import SSO_ONLY_PASSWORD, oidc_service
from core.api import dump
from core.db import with_db
from core.views.administration import client_ip

INVALID_CREDENTIALS = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Incorrect email or password",
    headers={"WWW-Authenticate": "Bearer"},
)


def _authenticate(db, email: str, password: str) -> User:
    from sqlalchemy import select

    user = db.scalar(select(User).where(User.email == (email or "").lower().strip()))

    # An SSO-provisioned account has no usable password hash. The verify below
    # would fail regardless, but refusing explicitly makes the rule visible.
    if user and user.hashed_password == SSO_ONLY_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account signs in through your identity provider.",
        )

    if not user or not verify_password(password or "", user.hashed_password):
        raise INVALID_CREDENTIALS
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated",
        )
    return user


def _issue(db, user: User, *, request=None, session_id: str | None = None) -> Response:
    """Mint a token pair, opening a server-side session unless reusing one.

    The session id travels in the token as `sid`; `core.authentication` rejects
    a token whose session has been terminated, which is what makes the
    administration console's "terminate" button take effect immediately rather
    than at the next expiry.
    """
    user.last_login_at = datetime.now(UTC)
    user.failed_login_count = 0
    db.commit()
    db.refresh(user)

    if session_id is None:
        record = session_service.start(
            db,
            user,
            ip=client_ip(request) if request is not None else "",
            user_agent=(request.META.get("HTTP_USER_AGENT", "") if request is not None else ""),
            # The session outlives a single access token: the refresh flow
            # renews against it, so it tracks the refresh window instead.
            ttl_minutes=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60,
        )
        session_id = record.session_id

    pair = TokenPair(
        accessToken=create_access_token(
            str(user.id), email=user.email, role=user.role_name, sid=session_id
        ),
        refreshToken=create_refresh_token(str(user.id), sid=session_id),
        expiresIn=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )
    return Response(pair.model_dump(mode="json"))


@api_view(["POST"])
@permission_classes([AllowAny])
@with_db
def login(request, db):
    email = request.data.get("email") or ""
    ip = client_ip(request)
    user_agent = request.META.get("HTTP_USER_AGENT", "")

    try:
        user = _authenticate(db, email, request.data.get("password"))
    except HTTPException as exc:
        # Every rejected attempt is recorded, including one against an address
        # that does not exist — that is precisely the pattern worth alerting on.
        existing = db.scalar(select(User).where(User.email == email.lower().strip()))
        security_monitor.record_login(
            db,
            email=email,
            success=False,
            ip=ip,
            user_agent=user_agent,
            user_id=existing.id if existing else None,
            reason=str(exc.detail)[:200],
        )
        raise

    security_monitor.record_login(
        db, email=user.email, success=True, ip=ip, user_agent=user_agent, user_id=user.id
    )
    return _issue(db, user, request=request)


@api_view(["POST"])
@permission_classes([AllowAny])
@with_db
def refresh(request, db):
    try:
        claims = decode_token(request.data.get("refreshToken") or "", expected_type="refresh")
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        ) from None

    user = db.get(User, int(claims["sub"]))
    if not user or not user.is_active:
        raise INVALID_CREDENTIALS

    # A terminated session must not be revivable through the refresh token —
    # otherwise revocation only lasts until the client next refreshes.
    session_id = claims.get("sid")
    if session_id and not session_service.is_valid(db, session_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This session has been ended. Please sign in again.",
        )
    if session_id:
        session_service.extend(db, session_id, settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60)

    return _issue(db, user, request=request, session_id=session_id)


@api_view(["GET"])
def me(request):
    return Response(dump(UserOut, request.user))


@api_view(["POST"])
@with_db
def logout(request, db):
    """Close the session behind the presented token, then drop it client-side."""
    session_id = getattr(request.user, "_session_id", None)
    if session_id:
        session_service.terminate(db, session_id, actor=request.user.full_name)
    return Response({"message": f"Signed out {request.user.email}"})


# ---------------------------------------------------------- Single sign-on
@api_view(["GET"])
@permission_classes([AllowAny])
def sso_status(request):
    return Response(oidc_service.status_report())


@api_view(["GET"])
@permission_classes([AllowAny])
def sso_login(request):
    redirect_uri = request.query_params.get("redirect_uri") or ""
    if not redirect_uri:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="redirect_uri is required",
        )
    return Response(oidc_service.authorization_url(redirect_uri))


@api_view(["POST"])
@permission_classes([AllowAny])
@with_db
def sso_callback(request, db):
    user = oidc_service.complete(db, request.data.get("code"), request.data.get("state"))
    security_monitor.record_login(
        db,
        email=user.email,
        success=True,
        ip=client_ip(request),
        user_agent=request.META.get("HTTP_USER_AGENT", ""),
        user_id=user.id,
        reason="Single sign-on",
    )
    return _issue(db, user, request=request)
