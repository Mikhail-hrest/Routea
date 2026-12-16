"""Read-only contract for free, explicitly fictional hotel offers."""

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

City = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Currency = Literal["RUB", "EUR", "USD"]


class HotelSearchQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    city: City = Field(description="Город размещения, например Казань")
    check_in: date
    check_out: date
    guests: int = Field(default=2, ge=1, le=8)
    rooms: int = Field(default=1, ge=1, le=4)
    max_results: int = Field(default=10, ge=1, le=20)
    mock_currency: Currency = "RUB"

    @model_validator(mode="after")
    def valid_stay(self):
        if self.check_in < datetime.now(timezone.utc).date():
            raise ValueError("Дата заселения должна быть сегодня или позже")
        nights = (self.check_out - self.check_in).days
        if not 1 <= nights <= 60:
            raise ValueError("Проживание должно длиться от 1 до 60 ночей")
        if self.guests > self.rooms * 4:
            raise ValueError("Не более четырёх гостей на номер")
        return self


class HotelSearchOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["mock"] = "mock"
    provider_hotel_id: str = Field(min_length=1, max_length=255)
    provider_offer_id: str = Field(min_length=1, max_length=255)
    name: str = Field(min_length=1, max_length=255)
    address: str | None = None
    check_in: date
    check_out: date
    guests: int = Field(ge=1)
    rooms: int = Field(ge=1)
    nightly_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    total_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    currency: Currency
    booking_url: None = None
    amenities: list[str] = Field(default_factory=list)
    demo_rating: float = Field(ge=0, le=5)
    is_test_data: Literal[True] = True

    @model_validator(mode="after")
    def valid_price(self):
        nights = (self.check_out - self.check_in).days
        if nights <= 0 or self.total_price != self.nightly_price * nights:
            raise ValueError("Тестовая итоговая цена должна равняться цене за ночь × ночи")
        return self


class HotelSearchResponse(BaseModel):
    mode: Literal["mock"] = "mock"
    is_test_data: Literal[True] = True
    warning: str = "Демонстрационные гостиницы и цены. Это не реальные варианты, отзывы или бронирования."
    offers: list[HotelSearchOffer]
