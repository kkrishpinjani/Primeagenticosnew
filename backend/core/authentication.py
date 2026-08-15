"""JWT authentication for DRF, on top of the shared security module.

Tokens are minted and validated by `app.core.security` — the same code the
FastAPI service used — so there is exactly one implementation of the claim set
and one signing path. The authenticated principal is the SQLAlchemy `User`,
because that is what every ported service expects to receive.
"""

import jwt
from rest_framework import authentication, exceptions

from app.core.security import decode_token
from app.db.session import SessionLocal
from app.models.user import User


def user_from_token(token: str) -> User:
    try:
        claims = decode_token(token, expected_type="access")
    except jwt.PyJWTError:
        raise exceptions.AuthenticationFailed("Could not validate credentials") from None

    # A short-lived session of its own: authentication runs before the view has
    # opened one, and the user object is detached so the view can use it freely.
    db = SessionLocal()
    try:
        user = db.get(User, int(claims["sub"]))
        if not user:
            raise exceptions.AuthenticationFailed("Could not validate credentials")
        if not user.is_active:
            raise exceptions.AuthenticationFailed("This account has been deactivated")

        # Server-side session check. A token minted before Sprint 6 carries no
        # `sid` and is still accepted until it expires — refusing those would
        # sign out every logged-in user the moment this deploys. Tokens that do
        # carry one must match a live session, which is what makes an
        # administrator's "terminate" take effect immediately.
        session_id = claims.get("sid")
        if session_id:
            from app.services.administration import session_service

            if not session_service.is_valid(db, session_id):
                raise exceptions.AuthenticationFailed(
                    "This session has been ended. Please sign in again."
                )
            session_service.touch(db, session_id)

        # Touch the relationships the response schemas read, before detaching.
        _ = user.role_name, user.role_names, user.organization
        db.expunge(user)
        # Carried so `logout` can close exactly the session it was issued for.
        user._session_id = session_id
        return user
    finally:
        db.close()


class PrimeJWTAuthentication(authentication.BaseAuthentication):
    """Reads `Authorization: Bearer <token>`."""

    keyword = "Bearer"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).split()
        if not header or header[0].lower() != self.keyword.lower().encode():
            return None
        if len(header) != 2:
            raise exceptions.AuthenticationFailed("Invalid Authorization header")
        return user_from_token(header[1].decode()), None

    def authenticate_header(self, request):
        # Without this DRF answers 403 instead of 401, and the frontend's Axios
        # layer only triggers its refresh-and-replay on a 401.
        return self.keyword


def user_from_api_key(secret: str):
    """Resolve an API key to the user that owns it.

    A key acts *as* its owner, so it inherits exactly their role — there is no
    second authorisation model to keep in step with the first. `verify_api_key`
    refuses a revoked or expired key and records the usage.
    """
    from app.services.platform_service import admin_service

    db = SessionLocal()
    try:
        key = admin_service.verify_api_key(db, secret)
        if key is None:
            raise exceptions.AuthenticationFailed("Invalid, revoked or expired API key")
        if key.owner_id is None:
            raise exceptions.AuthenticationFailed("This API key has no owner account")

        user = db.get(User, key.owner_id)
        if user is None or not user.is_active:
            raise exceptions.AuthenticationFailed("The owner of this key is inactive")

        _ = user.role_name, user.role_names, user.organization
        db.expunge(user)
        # No session backs a key, so `logout` has nothing to close for it.
        user._session_id = None
        return user
    finally:
        db.close()


class ApiKeyAuthentication(authentication.BaseAuthentication):
    """Machine-to-machine auth for CI pipelines and external integrations.

    Accepted as either `Authorization: Api-Key <secret>` or `X-API-Key:
    <secret>`. It is registered after the JWT scheme, so a browser session is
    always preferred and this only runs when no bearer token was presented.
    """

    keyword = "Api-Key"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).split()
        if header and header[0].lower() == self.keyword.lower().encode():
            if len(header) != 2:
                raise exceptions.AuthenticationFailed("Invalid Authorization header")
            return user_from_api_key(header[1].decode()), None

        raw = request.META.get("HTTP_X_API_KEY", "").strip()
        if raw:
            return user_from_api_key(raw), None
        return None

    def authenticate_header(self, request):
        return self.keyword
