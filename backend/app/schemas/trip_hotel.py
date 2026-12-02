
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)

from app.schemas._saved_offer_common import (
    Currency,
    NonEmptyName,
    NonEmptyProvider,
    Price,
    SavedOfferValidators,
)


class HotelFields(SavedOfferValidators, BaseModel):
    model_config = ConfigDict(extra="forbid")


class TripHotelCreate(HotelFields):
    provider: NonEmptyProvider
    provider_hotel_id: str | None = Field(
        default=None,
        max_length=255,
    )
    provider_offer_id: str | None = Field(
        default=None,
        max_length=255,
    )

    name: NonEmptyName
    address: str | None = None

    check_in: date
    check_out: date

    guests: int = Field(default=1, ge=1, le=32767)
    rooms: int = Field(default=1, ge=1, le=32767)

    nightly_price: Price | None = None
    total_price: Price
    currency: Currency

    booking_url: str | None = None

    @model_validator(mode="after")
    def stay_positive(self):
        if self.check_out <= self.check_in:
            raise ValueError(
                "Дата выезда должна быть позже даты заселения"
            )
        return self


class TripHotelUpdate(HotelFields):
    provider: NonEmptyProvider | None = None

    provider_hotel_id: str | None = Field(
        default=None,
        max_length=255,
    )
    provider_offer_id: str | None = Field(
        default=None,
        max_length=255,
    )

    name: NonEmptyName | None = None
    address: str | None = None

    check_in: date | None = None
    check_out: date | None = None

    guests: int | None = Field(
        default=None,
        ge=1,
        le=32767,
    )
    rooms: int | None = Field(
        default=None,
        ge=1,
        le=32767,
    )

    nightly_price: Price | None = None
    total_price: Price | None = None
    currency: Currency | None = None

    booking_url: str | None = None

    @model_validator(mode="after")
    def disallow_null_on_required(self):
        required = {
            "provider",
            "name",
            "check_in",
            "check_out",
            "guests",
            "rooms",
            "total_price",
            "currency",
        }

        for field in required & self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(
                    f"Поле '{field}' не может быть null"
                )

        return self


class TripHotelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trip_id: UUID

    provider: str
    provider_hotel_id: str | None
    provider_offer_id: str | None

    name: str
    address: str | None

    check_in: date
    check_out: date

    guests: int
    rooms: int

    nightly_price: Decimal | None
    total_price: Decimal
    currency: str

    booking_url: str | None

    quoted_at: datetime
    created_at: datetime
    updated_at: datetime
