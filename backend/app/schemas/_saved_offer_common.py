from datetime import datetime
from decimal import Decimal
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import Field, StringConstraints, field_validator

NonEmptyProvider = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
NonEmptyName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
NonEmptyLocation = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Currency = Annotated[str, Field(min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")]
Price = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]


class SavedOfferValidators:
    @field_validator("currency", mode="before", check_fields=False)
    @classmethod
    def normalize_currency(cls, value):
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("booking_url", check_fields=False)
    @classmethod
    def valid_https_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        try:
            url = urlsplit(value)
        except ValueError as exc:
            raise ValueError("Некорректная ссылка поставщика") from exc
        if url.scheme.lower() != "https" or not url.hostname or url.username or url.password:
            raise ValueError("Ссылка поставщика должна быть HTTPS без логина и пароля")
        return value

    @field_validator("departure_at", "arrival_at", check_fields=False)
    @classmethod
    def aware_datetime(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Дата и время перелёта должны содержать часовой пояс")
        return value
