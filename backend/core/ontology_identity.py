"""Maps the PrimeAgenticOS JWT principal to an Advanced Ontology identity.

The ontology engine is a plain-Django app, so it does not go through DRF's
authentication classes; this resolver reads the same Bearer token and applies
the same checks (`user_from_token`). Tenant isolation follows the user's
organisation, so each organisation only ever sees its own ontologies.
"""

from rest_framework import exceptions

from core.authentication import user_from_token


def host_identity(request) -> dict:
    header = request.headers.get("Authorization", "").split()
    if len(header) != 2 or header[0].lower() != "bearer":
        return {"user": "anonymous", "role": "none", "tenant": "__anonymous__"}
    try:
        user = user_from_token(header[1])
    except exceptions.AuthenticationFailed:
        return {"user": "anonymous", "role": "none", "tenant": "__anonymous__"}

    # admin -> admin, operator -> reviewer (can approve another person's version),
    # viewer-only -> read-only, anything else -> editor.
    names = set(user.role_names)
    if "admin" in names:
        role = "admin"
    elif "operator" in names:
        role = "reviewer"
    elif names == {"viewer"}:
        role = "viewer"
    else:
        role = "editor"
    return {
        "user": user.email,
        "role": role,
        "tenant": f"org-{user.organization_id}" if user.organization_id else "org-none",
    }
