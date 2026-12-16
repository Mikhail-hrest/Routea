"""Public one-way flight-search contract for MOCK and Duffel test mode."""

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

IataCode = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")]
CabinClass = Literal["economy", "premium_economy", "business", "first"]


class FlightSearchQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    origin: IataCode = Field(description="Трёхбуквенный код IATA аэропорта или города, например SVO")
    destination: IataCode = Field(description="Трёхбуквенный код IATA, например LED")
    departure_date: date
    passengers: int = Field(default=1, ge=1, le=6)
    cabin_class: CabinClass = "economy"
    max_results: int = Field(default=10, ge=1, le=20)
    mock_currency: Literal["RUB", "EUR", "USD"] = "RUB"

    @field_validator("origin", "destination", mode="before")
    @classmethod
    def normalize_iata(cls, value: object) -> object:
        return value.strip().upper() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_route(self):
        if self.origin == self.destination:
            raise ValueError("Аэропорты отправления и прибытия должны различаться")
        if self.departure_date < datetime.now(timezone.utc).date():
            raise ValueError("Дата вылета должна быть сегодня или позже")
        return self


class FlightSearchOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["mock", "duffel"]
    provider_offer_id: str = Field(min_length=1, max_length=255)
    airline: str = Field(min_length=1, max_length=120)
    flight_number: str | None = Field(default=None, max_length=24)
    origin: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    departure_at: datetime
    arrival_at: datetime
    passengers: int = Field(ge=1, le=32767)
    total_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2, allow_inf_nan=False)
    currency: IataCode
    booking_url: None = None  # Duffel offer IDs are NOT external booking links.
    stops: int = Field(ge=0)
    operating_carriers: list[str]
    is_test_data: Literal[True] = True

    @model_validator(mode="after")
    def validate_times(self):
        if self.departure_at.tzinfo is None or self.arrival_at.tzinfo is None:
            raise ValueError("Результат поиска должен содержать часовой пояс")
        if self.arrival_at <= self.departure_at:
            raise ValueError("Время прибытия должно быть позже вылета")
        return self


class FlightSearchResponse(BaseModel):
    mode: Literal["mock", "duffel_sandbox"]
    is_test_data: Literal[True] = True
    warning: str = "Демонстрационные предложения. Это не реальные билеты и не ссылки на покупку."
    offers: list[FlightSearchOffer]
