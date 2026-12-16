import os
import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import patch

import httpx
from pydantic import ValidationError

# Existing project settings are required on import; use benign defaults in CI.
os.environ.setdefault("DB_HOST", "localhost")
os.environ.setdefault("DB_NAME", "routea")
os.environ.setdefault("DB_USER", "postgres")
os.environ.setdefault("DB_PASSWORD", "unused_in_tests")
os.environ.setdefault("PASSWORD_PEPPER", "unused_in_tests")
os.environ.setdefault("JWT_SECRET", "unused_in_tests")

from app.schemas.flight_search import FlightSearchQuery
from app.services.flight_search import (
    FlightProviderError,
    FlightSearchConfigurationError,
    duffel_search,
    mock_search,
    normalize_duffel_offer,
    search_flights,
)


DEPARTURE = date.today() + timedelta(days=30)


def query(**changes):
    body = {
        "origin": "svo",
        "destination": "led",
        "departure_date": DEPARTURE,
        "passengers": 2,
    }
    body.update(changes)
    return FlightSearchQuery.model_validate(body)


def duffel_offer():
    # Duffel fields use local airport time (no UTC offset).
    day = DEPARTURE.isoformat()
    return {
        "id": "off_test_flight_1",
        "total_amount": "180.50",
        "total_currency": "EUR",
        "slices": [{
            "segments": [{
                "origin": {"iata_code": "LHR", "time_zone": "Europe/London"},
                "destination": {"iata_code": "JFK", "time_zone": "America/New_York"},
                "departing_at": f"{day}T08:30:00",
                "arriving_at": f"{day}T12:15:00",
                "operating_carrier": {"name": "Duffel Airways", "iata_code": "ZZ"},
                "operating_carrier_flight_number": "42",
            }],
        }],
    }


class FlightSearchSchemaTests(unittest.TestCase):
    def test_normalizes_iata(self):
        item = query()
        self.assertEqual(item.origin, "SVO")
        self.assertEqual(item.destination, "LED")

    def test_rejects_bad_routes_and_past_dates(self):
        for change in (
            {"destination": "svo"},
            {"origin": "INVALID"},
            {"passengers": 0},
            {"passengers": 7},
            {"max_results": 100},
            {"departure_date": date.today() - timedelta(days=1)},
        ):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                query(**change)

    def test_mock_results_are_deterministic_without_network(self):
        first = mock_search(query())
        second = mock_search(query())
        self.assertEqual(first, second)
        self.assertEqual(len(first.offers), 3)
        self.assertEqual(first.mode, "mock")
        self.assertTrue(all(x.is_test_data and x.booking_url is None for x in first.offers))
        self.assertTrue(all(x.arrival_at > x.departure_at for x in first.offers))
        self.assertEqual(first.offers[0].passengers, 2)
        self.assertEqual(first.offers[0].total_price, Decimal("11600.00"))

    def test_mock_max_results(self):
        self.assertEqual(len(mock_search(query(max_results=1)).offers), 1)

    def test_normalize_duffel_local_timezone(self):
        offer = normalize_duffel_offer(duffel_offer(), 2)
        self.assertEqual(offer.provider, "duffel")
        self.assertEqual(offer.flight_number, "ZZ42")
        self.assertEqual(offer.operating_carriers, ["Duffel Airways"])
        self.assertEqual(offer.stops, 0)
        self.assertIsNotNone(offer.departure_at.utcoffset())
        self.assertIsNotNone(offer.arrival_at.utcoffset())
        self.assertTrue(offer.arrival_at > offer.departure_at)

    def test_missing_airport_timezone_cannot_be_faked(self):
        raw = duffel_offer()
        del raw["slices"][0]["segments"][0]["origin"]["time_zone"]
        with self.assertRaises(ValueError):
            normalize_duffel_offer(raw, 1)


class FlightSearchProviderTests(unittest.IsolatedAsyncioTestCase):
    async def test_real_sandbox_request_shape_without_network(self):
        captured = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["url"] = str(request.url)
            captured["auth"] = request.headers["authorization"]
            captured["version"] = request.headers["Duffel-Version"]
            import json
            captured["body"] = json.loads(request.content)
            return httpx.Response(200, json={"data": {"offers": [duffel_offer()]}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            result = await duffel_search(query(), token="duffel_test_dummy", client=client)
        self.assertEqual(result.mode, "duffel_sandbox")
        self.assertEqual(result.offers[0].provider_offer_id, "off_test_flight_1")
        self.assertEqual(captured["auth"], "Bearer duffel_test_dummy")
        self.assertEqual(captured["version"], "v2")
        self.assertIn("return_offers=true", captured["url"])
        self.assertEqual(len(captured["body"]["data"]["passengers"]), 2)
        self.assertEqual(captured["body"]["data"]["slices"][0]["origin"], "SVO")

    async def test_refuses_live_token_before_http_request(self):
        with self.assertRaises(FlightSearchConfigurationError):
            await duffel_search(query(), token="duffel_live_token")

    async def test_exposes_upstream_error_not_mock_results(self):
        def handler(_request):
            return httpx.Response(429, json={"errors": [{"message": "Rate limit"}]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with self.assertRaises(FlightProviderError):
                await duffel_search(query(), token="duffel_test_dummy", client=client)

    async def test_unknown_format_errors(self):
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(lambda _req: httpx.Response(200, json={"data": {}}))
        ) as client:
            with self.assertRaises(FlightProviderError):
                await duffel_search(query(), token="duffel_test_dummy", client=client)

    async def test_config_uses_mock_without_key(self):
        from app.services import flight_search
        with patch.object(flight_search.settings, "flight_search_mode", "mock"):
            result = await search_flights(query())
        self.assertEqual(result.mode, "mock")


if __name__ == "__main__":
    unittest.main()
