from datetime import datetime
from uuid import UUID
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints, field_validator, model_validator

UserName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: UserName | None = None
    email: EmailStr | None = None

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @model_validator(mode="after")
    def disallow_explicit_null(self):
        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"Field '{field}' cannot be null")
        return self


class UserBlockUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_blocked: bool

# Pydantic-модель описывающая json ответ API
# и поля в классе - это все что разрешено вернуть клиенту
class UserResponse(BaseModel):
    id: UUID
    name: str
    email: str
    role: str
    is_blocked: bool
    email_verified: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
