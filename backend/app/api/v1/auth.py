"""Authentication endpoints: login, refresh, me, logout."""

from datetime import UTC, datetime
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from app.core.config import settings
from app.core.deps import CurrentUser, DbSession
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_password,
)
from app.models.user import User
from app.services.oidc_service import SSO_ONLY_PASSWORD, oidc_service
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    SSOCallbackRequest,
    TokenPair,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

INVALID_CREDENTIALS = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Incorrect email or password",
    headers={"WWW-Authenticate": "Bearer"},
)


def _authenticate(db, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email.lower().strip()))

    # An SSO-provisioned account has no usable password hash. The verify below
    # would fail regardless, but refusing explicitly makes the rule visible
    # rather than a side effect of the marker string.
    if user and user.hashed_password == SSO_ONLY_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account signs in through your identity provider.",
        )

    if not user or not verify_password(password, user.hashed_password):
        raise INVALID_CREDENTIALS
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated",
        )
    return user


def _issue(db, user: User) -> TokenPair:
    user.last_login_at = datetime.now(UTC)
    db.commit()
    db.refresh(user)

    return TokenPair(
        accessToken=create_access_token(
            str(user.id), email=user.email, role=user.role_name
        ),
        refreshToken=create_refresh_token(str(user.id)),
        expiresIn=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/login", response_model=TokenPair, summary="Log in with email + password")
def login(payload: LoginRequest, db: DbSession) -> TokenPair:
    user = _authenticate(db, payload.email, payload.password)
    return _issue(db, user)


@router.post("/token", response_model=TokenPair, summary="OAuth2 password flow (Swagger)")
def login_oauth2(
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: DbSession,
) -> TokenPair:
    user = _authenticate(db, form.username, form.password)
    return _issue(db, user)


@router.post("/refresh", response_model=TokenPair, summary="Exchange a refresh token")
def refresh(payload: RefreshRequest, db: DbSession) -> TokenPair:
    try:
        claims = decode_token(payload.refreshToken, expected_type="refresh")
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        ) from None

    user = db.get(User, int(claims["sub"]))
    if not user or not user.is_active:
        raise INVALID_CREDENTIALS
    return _issue(db, user)


@router.get("/me", response_model=UserOut, summary="Current authenticated user")
def me(user: CurrentUser) -> User:
    return user


@router.post("/logout", summary="Log out (client discards tokens)")
def logout(user: CurrentUser) -> dict[str, str]:
    # Stateless JWT: the client drops the tokens. A denylist lands with the
    # Redis event bus in Phase 3.
    return {"message": f"Signed out {user.email}"}


# ---------------------------------------------------------- Single sign-on
@router.get("/sso/status", summary="Whether SSO is configured")
def sso_status() -> dict:
    return oidc_service.status_report()


@router.get("/sso/login", summary="Begin an OIDC login")
def sso_login(redirect_uri: str = Query(min_length=1)) -> dict:
    """
    Returns the provider URL the browser should be sent to.

    `redirect_uri` must match one registered with the provider; it is echoed
    back in the token exchange and the provider rejects a mismatch.
    """
    return oidc_service.authorization_url(redirect_uri)


@router.post("/sso/callback", response_model=TokenPair,
             summary="Complete an OIDC login and issue platform tokens")
def sso_callback(payload: SSOCallbackRequest, db: DbSession) -> TokenPair:
    user = oidc_service.complete(db, payload.code, payload.state)
    return _issue(db, user)
