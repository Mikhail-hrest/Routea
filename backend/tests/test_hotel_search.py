import os
import unittest
from importlib.util import find_spec
from types import SimpleNamespace
from uuid import uuid4
from datetime import date, timedelta
from decimal import Decimal

from pydantic import ValidationError

os.environ.setdefault("DB_HOST", "localhost")
os.environ.setdefault("DB_NAME", "routea")
os.environ.setdefault("DB_USER", "postgres")
os.environ.setdefault("DB_PASSWORD", "unused_in_tests")
os.environ.setdefault("PASSWORD_PEPPER", "unused_in_tests")
os.environ.setdefault("JWT_SECRET", "unused_in_tests")

from app.schemas.hotel_search import HotelSearchQuery
from app.services.hotel_search import mock_search


TODAY = date.today()


def query(**changes):
    payload = {
        "city": "Казань", "check_in": TODAY + timedelta(days=30),
        "check_out": TODAY + timedelta(days=35),
        "guests": 2, "rooms": 1,
    }
    payload.update(changes)
    return HotelSearchQuery.model_validate(payload)


class HotelSearchTests(unittest.TestCase):
    @unittest.skipIf(find_spec("asyncpg") is None, "asyncpg absent from this isolated test environment")
    def test_authenticated_api_get_and_validation(self):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.dependencies import get_current_user

        path = "/api/v1/search/hotels"
        route = app.openapi()["paths"][path]["get"]
        self.assertIn("200", route["responses"])
        self.assertIn("Hotel Search (Test)", route["tags"])
        client = TestClient(app)
        params = {
            "city": "Казань", "check_in": (TODAY + timedelta(days=30)).isoformat(),
            "check_out": (TODAY + timedelta(days=35)).isoformat(),
            "guests": 2, "rooms": 1,
        }
        unauthenticated = client.get(path, params=params)
        self.assertEqual(unauthenticated.status_code, 401)
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=uuid4())
        try:
            response = client.get(path, params=params)
            self.assertEqual(response.status_code, 200, response.text)
            body = response.json()
            self.assertEqual(body["mode"], "mock")
            self.assertEqual(len(body["offers"]), 3)
            self.assertEqual(body["offers"][0]["total_price"], "22500.00")
            params["check_out"] = params["check_in"]
            self.assertEqual(client.get(path, params=params).status_code, 422)
        finally:
            app.dependency_overrides.clear()

    def test_mock_search_reproducible_without_network(self):
        a, b = mock_search(query()), mock_search(query())
        self.assertEqual(a, b)
        self.assertEqual(len(a.offers), 3)
        self.assertEqual(a.mode, "mock")
        self.assertTrue(a.is_test_data)
        self.assertTrue(all(x.booking_url is None for x in a.offers))
        self.assertTrue(all("Казань" in x.name for x in a.offers))

    def test_prices_include_nights_and_rooms(self):
        result = mock_search(query(rooms=2, guests=5, mock_currency="RUB"))
        offer = result.offers[0]
        self.assertEqual(offer.nightly_price, Decimal("9000.00"))
        self.assertEqual(offer.total_price, Decimal("45000.00"))
        self.assertEqual(offer.guests, 5)
        self.assertEqual(offer.rooms, 2)

    def test_different_requests_have_different_offer_ids(self):
        first = mock_search(query()).offers[0]
        second = mock_search(query(check_out=TODAY + timedelta(days=36))).offers[0]
        self.assertEqual(first.provider_hotel_id, second.provider_hotel_id)
        self.assertNotEqual(first.provider_offer_id, second.provider_offer_id)

    def test_price_not_fx_converted(self):
        rub = mock_search(query(mock_currency="RUB")).offers[0]
        eur = mock_search(query(mock_currency="EUR")).offers[0]
        self.assertEqual(eur.currency, "EUR")
        self.assertNotEqual(rub.nightly_price, eur.nightly_price)

    def test_validations(self):
        for changes in (
            {"city": " "}, {"guests": 0}, {"rooms": 0}, {"rooms": 1, "guests": 5},
            {"max_results": 21}, {"check_in": TODAY - timedelta(days=1)},
            {"check_out": TODAY + timedelta(days=30)},
            {"check_out": TODAY + timedelta(days=100)},
        ):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                query(**changes)

    def test_limit_results(self):
        self.assertEqual(len(mock_search(query(max_results=1)).offers), 1)


if __name__ == "__main__":
    unittest.main()
