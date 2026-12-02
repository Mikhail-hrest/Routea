
from datetime import datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.schemas._saved_offer_common import (
    Currency,
    NonEmptyLocation,
    NonEmptyProvider,
    Price,
    SavedOfferValidators,
)


Airline = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=120,
    ),
]


class FlightFields(SavedOfferValidators, BaseModel):
    model_config = ConfigDict(extra="forbid")


class TripFlightCreate(FlightFields):
    provider: NonEmptyProvider
    provider_offer_id: str | None = Field(
        default=None,
        max_length=255,
    )

    airline: Airline
    flight_number: str | None = Field(
        default=None,
        max_length=24,
    )

    origin: NonEmptyLocation
    destination: NonEmptyLocation

    departure_at: datetime
    arrival_at: datetime

    passengers: int = Field(default=1, ge=1, le=32767)

    total_price: Price
    currency: Currency

    booking_url: str | None = None

    @model_validator(mode="after")
    def valid_route_times(self):
        if self.arrival_at <= self.departure_at:
            raise ValueError(
                "Прибытие должно быть позже вылета"
            )
        return self


class TripFlightUpdate(FlightFields):
    provider: NonEmptyProvider | None = None
    provider_offer_id: str | None = Field(
        default=None,
        max_length=255,
    )

    airline: Airline | None = None
    flight_number: str | None = Field(
        default=None,
        max_length=24,
    )

    origin: NonEmptyLocation | None = None
    destination: NonEmptyLocation | None = None

    departure_at: datetime | None = None
    arrival_at: datetime | None = None

    passengers: int | None = Field(
        default=None,
        ge=1,
        le=32767,
    )

    total_price: Price | None = None
    currency: Currency | None = None
    booking_url: str | None = None

    @model_validator(mode="after")
    def disallow_null_on_required(self):
        required = {
            "provider",
            "airline",
            "origin",
            "destination",
            "departure_at",
            "arrival_at",
            "passengers",
            "total_price",
            "currency",
        }

        for field in required & self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(
                    f"Поле '{field}' не может быть null"
                )

        return self


class TripFlightResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trip_id: UUID

    provider: str
    provider_offer_id: str | None

    airline: str
    flight_number: str | None

    origin: str
    destination: str

    departure_at: datetime
    arrival_at: datetime

    passengers: int
    total_price: Decimal
    currency: str

    booking_url: str | None

    quoted_at: datetime
    created_at: datetime
    updated_at: datetime
