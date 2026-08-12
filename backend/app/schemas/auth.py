"""Auth and identity schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    rememberMe: bool = False


class RefreshRequest(BaseModel):
    refreshToken: str


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    plan: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    fullName: str = Field(validation_alias="full_name")
    jobTitle: str | None = Field(default=None, validation_alias="job_title")
    avatarUrl: str | None = Field(default=None, validation_alias="avatar_url")
    role: str = Field(validation_alias="role_name")
    isSuperuser: bool = Field(validation_alias="is_superuser")
    organization: OrganizationOut | None = None
    createdAt: datetime | None = Field(default=None, validation_alias="created_at")
    lastLoginAt: datetime | None = Field(default=None, validation_alias="last_login_at")


class TokenPair(BaseModel):
    accessToken: str
    refreshToken: str
    tokenType: str = "bearer"
    expiresIn: int
    user: UserOut


class SSOCallbackRequest(BaseModel):
    """Authorization code and state returned by the identity provider."""

    code: str = Field(min_length=1, max_length=4000)
    state: str = Field(min_length=1, max_length=500)
