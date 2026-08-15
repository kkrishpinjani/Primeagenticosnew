"""OIDC single sign-on.

The tests concentrate on the security properties, because those are the parts
that are dangerous when wrong: PKCE, state, nonce, and the rule that an
SSO-provisioned account can never authenticate by password.
"""

import base64
import hashlib

import pytest
from app.core.errors import HTTPException

from app.services import oidc_service as oidc_module
from app.services.oidc_service import SSO_ONLY_PASSWORD, oidc_service

DISCOVERY = {
    "issuer": "https://idp.test",
    "authorization_endpoint": "https://idp.test/authorize",
    "token_endpoint": "https://idp.test/token",
    "jwks_uri": "https://idp.test/jwks",
}


@pytest.fixture(autouse=True)
def _configured(monkeypatch):
    """Point the service at a fake provider for every test in this module."""
    from app.core import config

    monkeypatch.setattr(config.settings, "OIDC_ISSUER", "https://idp.test")
    monkeypatch.setattr(config.settings, "OIDC_CLIENT_ID", "client-abc")
    monkeypatch.setattr(config.settings, "OIDC_CLIENT_SECRET", "shhh")
    monkeypatch.setattr(oidc_service, "_discover", lambda: DISCOVERY)
    oidc_module._PENDING.clear()
    yield
    oidc_module._PENDING.clear()


class TestConfiguration:
    def test_reports_enabled_without_leaking_the_secret(self):
        report = oidc_service.status_report()
        assert report["enabled"] is True
        assert "shhh" not in str(report)

    def test_disabled_without_an_issuer(self, monkeypatch):
        from app.core import config

        monkeypatch.setattr(config.settings, "OIDC_ISSUER", "")
        assert oidc_service.enabled is False


class TestAuthorizationRequest:
    def test_includes_pkce_challenge_and_state(self):
        result = oidc_service.authorization_url("https://app.test/callback")
        url = result["authorizationUrl"]

        assert url.startswith("https://idp.test/authorize?")
        assert "code_challenge=" in url
        assert "code_challenge_method=S256" in url
        assert "state=" in url
        assert "nonce=" in url

    def test_verifier_never_appears_in_the_url(self):
        """The whole point of PKCE: the verifier stays on the server."""
        result = oidc_service.authorization_url("https://app.test/callback")
        attempt = oidc_module._PENDING[result["state"]]

        assert attempt.code_verifier not in result["authorizationUrl"]

    def test_challenge_is_the_s256_hash_of_the_verifier(self):
        result = oidc_service.authorization_url("https://app.test/callback")
        attempt = oidc_module._PENDING[result["state"]]

        expected = (
            base64.urlsafe_b64encode(hashlib.sha256(attempt.code_verifier.encode()).digest())
            .decode()
            .rstrip("=")
        )
        assert f"code_challenge={expected}" in result["authorizationUrl"]

    def test_each_attempt_is_unique(self):
        first = oidc_service.authorization_url("https://app.test/callback")
        second = oidc_service.authorization_url("https://app.test/callback")
        assert first["state"] != second["state"]


class TestCallbackSecurity:
    def test_unknown_state_is_rejected(self, db):
        """This is the CSRF defence — a forged callback carries no known state."""
        with pytest.raises(HTTPException) as exc:
            oidc_service.complete(db, code="abc", state="never-issued")
        assert exc.value.status_code == 400

    def test_state_cannot_be_replayed(self, db, monkeypatch):
        started = oidc_service.authorization_url("https://app.test/callback")
        monkeypatch.setattr(
            oidc_service, "_exchange", lambda *a, **k: {"id_token": "x"}
        )
        monkeypatch.setattr(
            oidc_service, "_verify_id_token",
            lambda *a, **k: {"email": "sso@acme.test", "email_verified": True},
        )

        oidc_service.complete(db, code="abc", state=started["state"])

        # The second use of the same state must fail: it is consumed on use.
        with pytest.raises(HTTPException) as exc:
            oidc_service.complete(db, code="abc", state=started["state"])
        assert exc.value.status_code == 400

    def test_expired_attempt_is_rejected(self, db, monkeypatch):
        started = oidc_service.authorization_url("https://app.test/callback")
        oidc_module._PENDING[started["state"]].created_at -= (
            oidc_module.ATTEMPT_TTL_SECONDS + 10
        )

        with pytest.raises(HTTPException) as exc:
            oidc_service.complete(db, code="abc", state=started["state"])
        assert exc.value.status_code == 400

    def test_missing_id_token_is_rejected(self, db, monkeypatch):
        started = oidc_service.authorization_url("https://app.test/callback")
        monkeypatch.setattr(oidc_service, "_exchange", lambda *a, **k: {})

        with pytest.raises(HTTPException) as exc:
            oidc_service.complete(db, code="abc", state=started["state"])
        assert exc.value.status_code == 401


class TestProvisioning:
    def _login(self, db, monkeypatch, claims):
        started = oidc_service.authorization_url("https://app.test/callback")
        monkeypatch.setattr(oidc_service, "_exchange", lambda *a, **k: {"id_token": "x"})
        monkeypatch.setattr(oidc_service, "_verify_id_token", lambda *a, **k: claims)
        return oidc_service.complete(db, code="abc", state=started["state"])

    def test_creates_a_user_on_first_sign_in(self, db, monkeypatch):
        user = self._login(
            db, monkeypatch,
            {"email": "New.User@Acme.test", "name": "New User", "email_verified": True},
        )

        assert user.email == "new.user@acme.test"  # normalised
        assert user.full_name == "New User"

    def test_provisioned_account_cannot_use_password_login(self, db, monkeypatch):
        """An SSO identity must not have a usable password."""
        user = self._login(
            db, monkeypatch, {"email": "sso@acme.test", "email_verified": True}
        )
        assert user.hashed_password == SSO_ONLY_PASSWORD

        from core.views.auth import _authenticate

        with pytest.raises(HTTPException) as exc:
            _authenticate(db, "sso@acme.test", "anything")
        assert exc.value.status_code == 403

    def test_returning_user_is_reused_not_duplicated(self, db, monkeypatch):
        first = self._login(
            db, monkeypatch, {"email": "repeat@acme.test", "email_verified": True}
        )
        second = self._login(
            db, monkeypatch, {"email": "repeat@acme.test", "email_verified": True}
        )
        assert first.id == second.id

    def test_unverified_email_is_refused(self, db, monkeypatch):
        with pytest.raises(HTTPException) as exc:
            self._login(
                db, monkeypatch,
                {"email": "unverified@acme.test", "email_verified": False},
            )
        assert exc.value.status_code == 403

    def test_missing_email_is_refused(self, db, monkeypatch):
        with pytest.raises(HTTPException) as exc:
            self._login(db, monkeypatch, {"name": "No Email"})
        assert exc.value.status_code == 400

    def test_auto_provisioning_can_be_disabled(self, db, monkeypatch):
        from app.core import config

        monkeypatch.setattr(config.settings, "OIDC_AUTO_PROVISION", False)
        with pytest.raises(HTTPException) as exc:
            self._login(
                db, monkeypatch, {"email": "stranger@acme.test", "email_verified": True}
            )
        assert exc.value.status_code == 403

    def test_disabled_account_cannot_sign_in(self, db, monkeypatch):
        user = self._login(
            db, monkeypatch, {"email": "off@acme.test", "email_verified": True}
        )
        user.is_active = False
        db.commit()

        with pytest.raises(HTTPException) as exc:
            self._login(db, monkeypatch, {"email": "off@acme.test", "email_verified": True})
        assert exc.value.status_code == 403
