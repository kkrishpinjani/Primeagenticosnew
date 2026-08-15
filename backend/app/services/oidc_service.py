"""OpenID Connect single sign-on.

Standard authorization-code flow with PKCE, against any compliant provider
(Entra ID, Okta, Auth0, Keycloak, Google). Built on `httpx` and `PyJWT`, which
the project already depends on.

Security decisions worth stating plainly:

* **PKCE is mandatory, not optional.** The code verifier never leaves the
  server, so an intercepted authorization code is useless on its own.
* **`state` is verified.** It is the CSRF defence for the callback; a response
  carrying an unknown state is discarded.
* **`nonce` is verified inside the ID token.** That is what binds the token to
  *this* login attempt and defeats replay.
* **Signature verification is real.** The provider's JWKS is fetched and the
  RS256 signature checked; `verify_signature=False` would make the whole flow
  decorative.

Login provisions a local user on first sign-in (JIT). The account carries no
password â€” `hashed_password` is set to an unusable marker so the password login
path can never authenticate an SSO-only identity.
"""

import base64
import hashlib
import logging
import secrets
import time
from dataclasses import dataclass, field

import httpx
import jwt
from app.core.errors import HTTPException, status
from jwt import PyJWKClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import Organization, Role, User

log = logging.getLogger(__name__)

# Pending authorization attempts, keyed by state. In-memory is adequate for a
# single instance; a multi-replica deployment should move this to Redis so a
# callback can land on a different pod than the one that started the flow.
_PENDING: dict[str, "AuthAttempt"] = {}

# An unfinished login is abandoned after this long.
ATTEMPT_TTL_SECONDS = 600

# Marks an account that must never authenticate by password.
SSO_ONLY_PASSWORD = "!sso-only"


@dataclass
class AuthAttempt:
    state: str
    nonce: str
    code_verifier: str
    redirect_uri: str
    created_at: float = field(default_factory=time.time)

    @property
    def expired(self) -> bool:
        return time.time() - self.created_at > ATTEMPT_TTL_SECONDS


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


class OIDCService:
    # ------------------------------------------------------------- Discovery
    def _discover(self) -> dict:
        """Fetch the provider's OpenID configuration."""
        if not settings.OIDC_ISSUER:
            raise HTTPException(
                status_code=status.HTTP_501_NOT_IMPLEMENTED,
                detail="Single sign-on is not configured (set OIDC_ISSUER).",
            )

        url = f"{settings.OIDC_ISSUER.rstrip('/')}/.well-known/openid-configuration"
        try:
            with httpx.Client(timeout=10) as client:
                response = client.get(url)
                response.raise_for_status()
                return response.json()
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Could not reach the identity provider: {exc}",
            ) from exc

    @property
    def enabled(self) -> bool:
        return bool(
            settings.OIDC_ISSUER and settings.OIDC_CLIENT_ID and settings.OIDC_CLIENT_SECRET
        )

    def status_report(self) -> dict:
        return {
            "enabled": self.enabled,
            "issuer": settings.OIDC_ISSUER,
            "clientId": settings.OIDC_CLIENT_ID if self.enabled else "",
            # The secret is never reported, only whether it is present.
            "configured": self.enabled,
        }

    # ------------------------------------------------------------ Authorize
    def _prune(self) -> None:
        for key in [s for s, a in _PENDING.items() if a.expired]:
            _PENDING.pop(key, None)

    def authorization_url(self, redirect_uri: str) -> dict:
        """Begin a login. Returns the URL the browser should be sent to."""
        config = self._discover()
        self._prune()

        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(64)
        # S256 rather than plain: the verifier itself is never transmitted.
        challenge = _b64url(hashlib.sha256(verifier.encode()).digest())

        _PENDING[state] = AuthAttempt(
            state=state, nonce=nonce, code_verifier=verifier, redirect_uri=redirect_uri
        )

        params = {
            "response_type": "code",
            "client_id": settings.OIDC_CLIENT_ID,
            "redirect_uri": redirect_uri,
            "scope": settings.OIDC_SCOPES,
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        query = "&".join(f"{k}={httpx.QueryParams({k: v})[k]}" for k, v in params.items())
        return {
            "authorizationUrl": f"{config['authorization_endpoint']}?{query}",
            "state": state,
        }

    # ------------------------------------------------------------- Callback
    def _exchange(self, config: dict, code: str, attempt: AuthAttempt) -> dict:
        try:
            with httpx.Client(timeout=15) as client:
                response = client.post(
                    config["token_endpoint"],
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "redirect_uri": attempt.redirect_uri,
                        "client_id": settings.OIDC_CLIENT_ID,
                        "client_secret": settings.OIDC_CLIENT_SECRET,
                        "code_verifier": attempt.code_verifier,
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Token exchange failed: {exc}",
            ) from exc

        if response.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Identity provider rejected the code: {response.text[:200]}",
            )
        return response.json()

    def _verify_id_token(self, config: dict, id_token: str, nonce: str) -> dict:
        """Verify the ID token's signature and claims against the provider."""
        try:
            signing_key = PyJWKClient(config["jwks_uri"]).get_signing_key_from_jwt(id_token)
            claims = jwt.decode(
                id_token,
                signing_key.key,
                algorithms=["RS256", "RS512", "ES256"],
                audience=settings.OIDC_CLIENT_ID,
                issuer=config["issuer"],
            )
        except jwt.PyJWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid ID token: {exc}",
            ) from exc

        # Binds the token to the login attempt we started; without this a token
        # captured from another session could be replayed here.
        if claims.get("nonce") != nonce:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="ID token nonce did not match this login attempt.",
            )
        return claims

    def complete(self, db: Session, code: str, state: str) -> User:
        """Finish the flow and return the local user it maps to."""
        attempt = _PENDING.pop(state, None)
        if attempt is None:
            # Unknown state means CSRF, a replayed callback, or an expired one.
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unknown or already-used login state. Start sign-in again.",
            )
        if attempt.expired:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This login attempt expired. Start sign-in again.",
            )

        config = self._discover()
        tokens = self._exchange(config, code, attempt)

        id_token = tokens.get("id_token")
        if not id_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Identity provider returned no ID token.",
            )

        claims = self._verify_id_token(config, id_token, attempt.nonce)
        return self._provision(db, claims)

    # ---------------------------------------------------------- Provisioning
    def _provision(self, db: Session, claims: dict) -> User:
        """Find or create the local account for a verified identity."""
        email = (claims.get("email") or "").lower().strip()
        if not email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The identity provider did not return an email address.",
            )
        if settings.OIDC_REQUIRE_VERIFIED_EMAIL and claims.get("email_verified") is False:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account's email address is not verified with the provider.",
            )

        user = db.scalar(select(User).where(User.email == email))
        if user:
            if not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account is disabled.",
                )
            return user

        if not settings.OIDC_AUTO_PROVISION:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"No account exists for {email} and automatic provisioning "
                    "is disabled."
                ),
            )

        role = db.scalar(select(Role).where(Role.name == settings.OIDC_DEFAULT_ROLE))
        org = None
        if settings.OIDC_DEFAULT_ORG_SLUG:
            org = db.scalar(
                select(Organization).where(
                    Organization.slug == settings.OIDC_DEFAULT_ORG_SLUG
                )
            )

        user = User(
            email=email,
            full_name=claims.get("name") or claims.get("preferred_username") or email,
            # Unusable by design: an SSO identity must not be able to log in
            # through the password endpoint.
            hashed_password=SSO_ONLY_PASSWORD,
            is_active=True,
            role_id=role.id if role else None,
            organization_id=org.id if org else None,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        log.info("Provisioned SSO user %s", email)
        return user


oidc_service = OIDCService()
