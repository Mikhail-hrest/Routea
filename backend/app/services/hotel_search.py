"""Deterministic hotel catalogue for the free Routea learning project.

Does not contact any provider or create reservations. The only persisted
records are created later by the existing saved-hotels POST endpoint.
"""

import hashlib
from decimal import Decimal

from app.schemas.hotel_search import HotelSearchOffer, HotelSearchQuery, HotelSearchResponse


HOTELS = (
    ("Routea Demo Garden", ("Wi-Fi", "Завтрак"), 4.7),
    ("Routea Demo Central", ("Wi-Fi", "Кондиционер", "Парковка"), 4.5),
    ("Routea Demo Comfort", ("Wi-Fi", "Завтрак", "Фитнес"), 4.9),
)
PRICES = {
    "RUB": (Decimal("4500.00"), Decimal("6200.00"), Decimal("7900.00")),
    "EUR": (Decimal("52.00"), Decimal("69.00"), Decimal("88.00")),
    "USD": (Decimal("58.00"), Decimal("77.00"), Decimal("98.00")),
}


def mock_search(query: HotelSearchQuery) -> HotelSearchResponse:
    """Return reproducible mock offers; prices are for all rooms per night."""
    city = query.city.strip()
    city_key = city.casefold()
    hotel_digest = hashlib.sha256(city_key.encode("utf-8")).hexdigest()[:14]
    search_key = (
        f"{city_key}:{query.check_in}:{query.check_out}:"
        f"{query.guests}:{query.rooms}:{query.mock_currency}"
    )
    offer_digest = hashlib.sha256(search_key.encode("utf-8")).hexdigest()[:16]
    nights = (query.check_out - query.check_in).days
    offers: list[HotelSearchOffer] = []

    for index, (name, amenities, rating) in enumerate(HOTELS):
        # One nightly_price covers *all* selected rooms; no hidden FX conversion.
        nightly_price = PRICES[query.mock_currency][index] * query.rooms
        offers.append(HotelSearchOffer(
            provider="mock",
            provider_hotel_id=f"mock_hotel_{hotel_digest}_{index}",
            provider_offer_id=f"mock_stay_{offer_digest}_{index}",
            name=f"{name} — {city}",
            address=f"Вымышленный адрес, {city}",
            check_in=query.check_in,
            check_out=query.check_out,
            guests=query.guests,
            rooms=query.rooms,
            nightly_price=nightly_price,
            total_price=nightly_price * nights,
            currency=query.mock_currency,
            amenities=list(amenities),
            demo_rating=rating,
        ))

    return HotelSearchResponse(offers=offers[:query.max_results])
