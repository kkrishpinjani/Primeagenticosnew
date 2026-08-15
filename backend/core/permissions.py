"""Role guards, replacing `app.core.deps.require_roles`.

The principal is the SQLAlchemy `User`, so the check reads `role_name` rather
than Django's group machinery. A superuser passes every role check, matching
the behaviour the FastAPI dependency had.
"""

from rest_framework.permissions import BasePermission


class IsAuthenticated(BasePermission):
    """DRF's own `IsAuthenticated` reads `user.is_authenticated`, a Django auth
    attribute the SQLAlchemy `User` does not carry. Authentication here is
    JWT-only and `UNAUTHENTICATED_USER` is None, so a principal being present is
    exactly what "authenticated" means.
    """

    def has_permission(self, request, view) -> bool:
        return getattr(request, "user", None) is not None


class HasRole(BasePermission):
    roles: tuple[str, ...] = ()
    message = "This action requires a different role."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None:
            return False
        if getattr(user, "is_superuser", False):
            return True
        return getattr(user, "role_name", None) in self.roles


class IsAdmin(HasRole):
    roles = ("admin",)
    message = "Administrator role required."
