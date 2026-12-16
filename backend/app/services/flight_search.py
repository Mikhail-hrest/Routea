"""Read-only flight search. Live tokens and flight purchases are intentionally unsupported."""

import hashlib
import logging
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from app.core.config import settings
from app.schemas.flight_search import FlightSearchOffer, FlightSearchQuery, FlightSearchResponse

logger = logging.getLogger(__name__)
DUFFEL_URL = "https://api.duffel.com/air/offer_requests"


class FlightProviderError(Exception):
    """The external sandbox is unavailable or returned an unusable response."""


class FlightSearchConfigurationError(Exception):
    """Test mode was requested, but the test token is missing or unsafe."""


def mock_search(query: FlightSearchQuery) -> FlightSearchResponse:
    """Deterministic local results: no network or access token required."""
    flights = (
        ("Routea Demo Air", "RD101", "07:40", 130, Decimal("5800.00")),
        ("Routea Demo Express", "RX220", "12:15", 110, Decimal("7600.00")),
        ("Routea Demo Airlines", "RA530", "18:30", 155, Decimal("9400.00")),
    )
    # Stable ID for each route/date/cabin/passenger/variant. Never a real provider offer.
    key = (f"{query.origin}:{query.destination}:{query.departure_date}:"
           f"{query.passengers}:{query.cabin_class}:{query.mock_currency}")
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
    # Independently invented amounts for each currency; not FX conversions.
    demo_prices = {
        "RUB": (Decimal("5800.00"), Decimal("7600.00"), Decimal("9400.00")),
        "EUR": (Decimal("65.00"), Decimal("82.00"), Decimal("99.00")),
        "USD": (Decimal("72.00"), Decimal("88.00"), Decimal("109.00")),
    }
    offers: list[FlightSearchOffer] = []
    for i, (airline, number, hhmm, minutes, _) in enumerate(flights):
        departure = datetime.combine(
            query.departure_date,
            time.fromisoformat(hhmm),
            tzinfo=timezone.utc,
        )
        total = demo_prices[query.mock_currency][i] * query.passengers
        offers.append(FlightSearchOffer(
            provider="mock",
            provider_offer_id=f"mock_{digest}_{i}",
            airline=airline,
            flight_number=number,
            origin=query.origin,
            destination=query.destination,
            departure_at=departure,
            arrival_at=departure + timedelta(minutes=minutes),
            passengers=query.passengers,
            total_price=total,
            currency=query.mock_currency,
            stops=0,
            operating_carriers=[airline],
        ))
    return FlightSearchResponse(mode="mock", offers=offers[:query.max_results])


def _local_time(raw: str, airport: dict) -> datetime:
    """Duffel timestamps are airport-local and can be offset-naive."""
    parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if parsed.utcoffset() is not None:
        return parsed
    zone = airport.get("time_zone")
    if not isinstance(zone, str) or not zone:
        raise ValueError("Duffel did not provide airport time zone")
    try:
        return parsed.replace(tzinfo=ZoneInfo(zone))
    except ZoneInfoNotFoundError as exc:
        raise ValueError("Unrecognized airport time zone") from exc


def normalize_duffel_offer(raw: dict, passengers: int) -> FlightSearchOffer:
    """Convert a single one-way Duffel offer to the current saved-flight contract."""
    slices = raw["slices"]
    if len(slices) != 1:
        raise ValueError("Only one-way offers are supported")
    segments = slices[0]["segments"]
    if not segments:
        raise ValueError("No segments in Duffel offer")
    first, last = segments[0], segments[-1]
    origin = first["origin"]
    destination = last["destination"]
    departing_at = _local_time(first["departing_at"], origin)
    arriving_at = _local_time(last["arriving_at"], destination)
    names = list(dict.fromkeys(
        seg.get("operating_carrier", {}).get("name", "") for seg in segments
    ))
    names = [name for name in names if name]
    if not names:
        raise ValueError("Missing operating carrier")
    # The existing DB has a 120-char airline field. Keep the primary carrier;
    # provide every operating carrier separately in search output.
    primary = first["operating_carrier"]
    flight_num = first.get("operating_carrier_flight_number")
    number = (
        f"{primary.get('iata_code', '')}{flight_num}" if flight_num else None
    )
    if number is not None and len(number) > 24:
        number = None
    try:
        price = Decimal(str(raw["total_amount"]))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError("Invalid offer price") from exc
    return FlightSearchOffer(
        provider="duffel",
        provider_offer_id=raw["id"],
        airline=primary["name"],
        flight_number=number,
        origin=origin["iata_code"],
        destination=destination["iata_code"],
        departure_at=departing_at,
        arrival_at=arriving_at,
        passengers=passengers,
        total_price=price,
        currency=str(raw["total_currency"]).upper(),
        stops=len(segments) - 1,
        operating_carriers=names,
    )


async def duffel_search(
    query: FlightSearchQuery,
    *,
    token: str,
    client: httpx.AsyncClient | None = None,
) -> FlightSearchResponse:
    if not token.startswith("duffel_test_"):
        raise FlightSearchConfigurationError(
            "Для Routea разрешён только тестовый токен Duffel (duffel_test_...)"
        )
    data = {
        "data": {
            "cabin_class": query.cabin_class,
            "passengers": [{"type": "adult"} for _ in range(query.passengers)],
            "slices": [{
                "origin": query.origin,
                "destination": query.destination,
                "departure_date": query.departure_date.isoformat(),
            }],
            "max_connections": 1,
        }
    }
    headers = {
        "Authorization": f"Bearer {token}",
        "Duffel-Version": "v2",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Accept-Encoding": "gzip",
    }

    async def request(http: httpx.AsyncClient) -> dict:
        response = await http.post(
            DUFFEL_URL,
            params={"return_offers": "true", "view": "offers", "supplier_timeout": 8000},
            json=data,
            headers=headers,
        )
        response.raise_for_status()
        return response.json()

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=15.0) as owned:
                payload = await request(owned)
        else:
            payload = await request(client)
    except httpx.TimeoutException as exc:
        raise FlightProviderError("Duffel Sandbox не ответил вовремя") from exc
    except httpx.HTTPStatusError as exc:
        logger.warning("Duffel sandbox HTTP status %s (request id: %s)",
                       exc.response.status_code, exc.response.headers.get("x-request-id", "unknown"))
        raise FlightProviderError("Duffel Sandbox вернул ошибку") from exc
    except (httpx.RequestError, ValueError) as exc:
        raise FlightProviderError("Не удалось получить ответ Duffel Sandbox") from exc

    if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict):
        raise FlightProviderError("Неизвестный формат ответа Duffel Sandbox")
    offer_items = payload["data"].get("offers")
    if not isinstance(offer_items, list):
        raise FlightProviderError("Duffel Sandbox не вернул список предложений")
    offers: list[FlightSearchOffer] = []
    for raw in offer_items:
        try:
            item = normalize_duffel_offer(raw, query.passengers)
        except (KeyError, TypeError, ValueError) as exc:
            logger.debug("Skipping malformed Duffel offer: %s", type(exc).__name__)
            continue
        offers.append(item)
    offers.sort(key=lambda item: item.total_price)
    return FlightSearchResponse(mode="duffel_sandbox", offers=offers[:query.max_results])


async def search_flights(query: FlightSearchQuery) -> FlightSearchResponse:
    if settings.flight_search_mode == "mock":
        return mock_search(query)
    token = settings.duffel_test_token.get_secret_value() if settings.duffel_test_token else ""
    if not token:
        raise FlightSearchConfigurationError(
            "Для duffel_sandbox добавь DUFFEL_TEST_TOKEN в корневой .env"
        )
    return await duffel_search(query, token=token)
