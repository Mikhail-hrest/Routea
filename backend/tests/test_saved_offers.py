import unittest
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

from pydantic import ValidationError

from app.core.exceptions import (
    InvalidFlightTimesError, InvalidHotelStayError,
    SavedFlightNotFoundError, TripNotFoundError,
    SavedHotelsOutsideTripRangeError,
)
from app.repositories.trip_flight import TripFlightRepository
from app.repositories.trip_hotel import TripHotelRepository
from app.schemas.trip_hotel import TripHotelCreate, TripHotelUpdate
from app.schemas.trip import TripUpdate
from app.schemas.trip_flight import TripFlightCreate, TripFlightUpdate
from app.services.trip_flight import TripFlightService
from app.services.trip_hotel import TripHotelService
from app.services.trip import TripService


FLIGHT = {
    "provider": " demo ",
    "airline": " Aeroflot ",
    "origin": "SVO",
    "destination": "FCO",
    "departure_at": "2027-06-01T10:00:00+03:00",
    "arrival_at": "2027-06-01T12:00:00+02:00",
    "passengers": 2,
    "total_price": "540.20",
    "currency": " eur ",
    "booking_url": "https://example.com/offer/1",
}
HOTEL = {
    "provider": " demo ",
    "name": " Rome Hotel ",
    "check_in": "2027-06-01",
    "check_out": "2027-06-08",
    "guests": 2,
    "rooms": 1,
    "total_price": "840.50",
    "currency": " eur ",
    "booking_url": "https://example.com/hotel/1",
}


class OfferSchemaTests(unittest.TestCase):
    def test_create_flight(self):
        item = TripFlightCreate.model_validate(FLIGHT)
        self.assertEqual(item.provider, "demo")
        self.assertEqual(item.currency, "EUR")
        self.assertEqual(item.airline, "Aeroflot")
        self.assertEqual(item.total_price, Decimal("540.20"))

    def test_flight_dates_respect_timezones(self):
        with self.assertRaises(ValidationError):
            TripFlightCreate.model_validate({**FLIGHT, "arrival_at": "2027-06-01T09:00:00+03:00"})

    def test_flight_rejects_naive_time(self):
        with self.assertRaises(ValidationError):
            TripFlightCreate.model_validate({**FLIGHT, "departure_at": "2027-06-01T10:00:00"})

    def test_unsafe_booking_url(self):
        with self.assertRaises(ValidationError):
            TripHotelCreate.model_validate({**HOTEL, "booking_url": "http://example.org/hotel"})
        with self.assertRaises(ValidationError):
            TripHotelCreate.model_validate({**HOTEL, "booking_url": "https://me:password@example.org"})

    def test_create_hotel(self):
        item = TripHotelCreate.model_validate(HOTEL)
        self.assertEqual(item.name, "Rome Hotel")
        self.assertEqual(item.check_out, date(2027, 6, 8))
        self.assertEqual(item.currency, "EUR")

    def test_zero_and_negative_prices_rejected(self):
        for schema, body in [(TripFlightCreate, FLIGHT), (TripHotelCreate, HOTEL)]:
            for value in ("0", "-3", "100.001"):
                with self.subTest(schema=schema.__name__, value=value), self.assertRaises(ValidationError):
                    schema.model_validate({**body, "total_price": value})

    def test_hotel_rejects_early_checkout(self):
        with self.assertRaises(ValidationError):
            TripHotelCreate.model_validate({**HOTEL, "check_out": "2027-06-01"})

    def test_patch_only_supplied_fields(self):
        self.assertEqual(TripHotelUpdate().model_dump(exclude_unset=True), {})
        self.assertEqual(TripHotelUpdate(total_price="100").model_dump(exclude_unset=True), {"total_price": Decimal("100")})
        self.assertEqual(TripFlightUpdate(booking_url=None).model_dump(exclude_unset=True), {"booking_url": None})

    def test_patch_disallows_null_for_required_fields(self):
        for schema, body in [(TripFlightUpdate, {"departure_at": None}),
                             (TripHotelUpdate, {"name": None})]:
            with self.assertRaises(ValidationError):
                schema.model_validate(body)

    def test_client_cannot_specify_trip_or_owner(self):
        with self.assertRaises(ValidationError):
            TripFlightCreate.model_validate({**FLIGHT, "trip_id": str(uuid4())})
        with self.assertRaises(ValidationError):
            TripHotelCreate.model_validate({**HOTEL, "user_id": str(uuid4())})


class OfferServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.user_id, self.trip_id, self.offer_id = uuid4(), uuid4(), uuid4()
        self.db = SimpleNamespace(commit=AsyncMock(), refresh=AsyncMock())
        self.trip = SimpleNamespace(
            id=self.trip_id, user_id=self.user_id,
            start_date=date(2027, 6, 1), end_date=date(2027, 6, 7),
        )
        self.flights = TripFlightService(self.db)
        self.flights.trips = SimpleNamespace(get_for_user=AsyncMock(return_value=self.trip))
        self.flights.flights = SimpleNamespace(
            add=Mock(), list_for_trip=AsyncMock(return_value=[]),
            get_owned=AsyncMock(return_value=None), delete=AsyncMock(),
        )
        self.hotels = TripHotelService(self.db)
        self.hotels.trips = SimpleNamespace(get_for_user=AsyncMock(return_value=self.trip))
        self.hotels.hotels = SimpleNamespace(
            add=Mock(), list_for_trip=AsyncMock(return_value=[]),
            get_owned=AsyncMock(return_value=None), delete=AsyncMock(),
        )

    async def test_flight_create_saves_and_commits(self):
        obj = await self.flights.create(self.user_id, self.trip_id, TripFlightCreate.model_validate(FLIGHT))
        self.assertEqual(obj.trip_id, self.trip_id)
        self.flights.trips.get_for_user.assert_awaited_once_with(self.trip_id, self.user_id, for_update=True)
        self.flights.flights.add.assert_called_once()
        self.db.commit.assert_awaited_once()

    async def test_flight_missing_trip_no_save(self):
        self.flights.trips.get_for_user.return_value = None
        with self.assertRaises(TripNotFoundError):
            await self.flights.create(self.user_id, self.trip_id, TripFlightCreate.model_validate(FLIGHT))
        self.flights.flights.add.assert_not_called()
        self.db.commit.assert_not_awaited()

    async def test_flight_get_requires_owned_record(self):
        with self.assertRaises(SavedFlightNotFoundError):
            await self.flights.get(self.user_id, self.trip_id, self.offer_id)
        self.flights.flights.get_owned.assert_awaited_once_with(self.user_id, self.trip_id, self.offer_id)

    async def test_flight_update_checks_merged_times(self):
        existing = SimpleNamespace(
            id=self.offer_id, trip_id=self.trip_id,
            departure_at=datetime(2027,6,1,7,0,tzinfo=timezone.utc),
            arrival_at=datetime(2027,6,1,10,0,tzinfo=timezone.utc),
        )
        self.flights.flights.get_owned.return_value = existing
        with self.assertRaises(InvalidFlightTimesError):
            await self.flights.update(self.user_id, self.trip_id, self.offer_id,
                                      TripFlightUpdate(arrival_at=datetime(2027,6,1,6,0,tzinfo=timezone.utc)))
        self.db.commit.assert_not_awaited()

    async def test_hotel_one_day_after_trip_end_allowed_checkout(self):
        item = await self.hotels.create(self.user_id, self.trip_id, TripHotelCreate.model_validate(HOTEL))
        self.assertEqual(item.check_out, date(2027,6,8))
        self.hotels.hotels.add.assert_called_once()
        self.db.commit.assert_awaited_once()

    async def test_hotel_too_late_rejected(self):
        payload = TripHotelCreate.model_validate({**HOTEL,"check_out":"2027-06-09"})
        with self.assertRaises(InvalidHotelStayError):
            await self.hotels.create(self.user_id, self.trip_id, payload)
        self.hotels.hotels.add.assert_not_called()
        self.db.commit.assert_not_awaited()

    async def test_hotel_patch_dates_checked_together(self):
        hotel = SimpleNamespace(
            check_in=date(2027,6,1), check_out=date(2027,6,7), total_price=Decimal('500'),
        )
        self.hotels.hotels.get_owned.return_value = hotel
        with self.assertRaises(InvalidHotelStayError):
            await self.hotels.update(self.user_id, self.trip_id, self.offer_id,
                                     TripHotelUpdate(check_in=date(2027,6,8)))
        self.db.commit.assert_not_awaited()

    async def test_hotel_patch_only_changes_price(self):
        hotel = SimpleNamespace(
            check_in=date(2027,6,1), check_out=date(2027,6,7), total_price=Decimal('500'),
        )
        self.hotels.hotels.get_owned.return_value = hotel
        await self.hotels.update(self.user_id, self.trip_id, self.offer_id,
                                 TripHotelUpdate(total_price='600.50'))
        self.assertEqual(hotel.total_price, Decimal('600.50'))
        self.assertEqual(hotel.check_in, date(2027,6,1))
        self.db.commit.assert_awaited_once()


class OfferRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_owned_repositories_filter_by_owner(self):
        for repo_class in (TripFlightRepository, TripHotelRepository):
            db = SimpleNamespace(execute=AsyncMock(return_value=Mock()))
            db.execute.return_value.scalar_one_or_none.return_value = None
            user_id, trip_id, offer_id = uuid4(), uuid4(), uuid4()
            await repo_class(db).get_owned(user_id, trip_id, offer_id)
            sql = str(db.execute.await_args.args[0])
            self.assertIn('trips.user_id =',sql)
            self.assertIn('trip_id =',sql)


class TripResizingTest(unittest.IsolatedAsyncioTestCase):
    async def test_trip_rejects_dates_that_orphan_hotel(self):
        trip_id,user_id = uuid4(),uuid4()
        service = TripService(SimpleNamespace(commit=AsyncMock(),refresh=AsyncMock()))
        trip = SimpleNamespace(id=trip_id, start_date=date(2027,6,1),end_date=date(2027,6,7), currency="EUR")
        service.repository = SimpleNamespace(get_for_user=AsyncMock(return_value=trip))
        service.hotels = SimpleNamespace(any_outside_range=AsyncMock(return_value=True))
        with self.assertRaises(SavedHotelsOutsideTripRangeError):
            await service.update(user_id, trip_id, TripUpdate(end_date=date(2027,6,3)))
        self.assertEqual(trip.end_date,date(2027,6,7))


if __name__ == '__main__':
    unittest.main()
