"""Regression tests for transaction-safe trip resizing and linked records."""

import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from app.core.exceptions import (
    InvalidTripDatesError, InvalidFlightDateError, InvalidHotelStayError,
    TripCurrencyChangeError, TripExpensesOutsideRangeError,
    SavedFlightsOutsideTripRangeError, SavedHotelsOutsideTripRangeError,
    TripDaysOutsideRangeError,
)
from app.repositories.trip import TripRepository
from app.repositories.trip_day import TripDayRepository
from app.repositories.trip_flight import TripFlightRepository
from app.schemas.trip import TripCreate, TripUpdate
from app.schemas.trip_flight import TripFlightCreate, TripFlightUpdate
from app.services.trip import TripService, dates_inclusive
from app.services.trip_flight import TripFlightService
from app.services.trip_hotel import TripHotelService


def make_trip():
    return SimpleNamespace(
        id=uuid4(),
        start_date=date(2027, 6, 1),
        end_date=date(2027, 6, 7),
        currency='RUB',
        planned_budget=Decimal('50000'),
    )


class TripDayLimitsTests(unittest.TestCase):
    def test_calendar_generator_can_include_python_max_date(self):
        self.assertEqual(list(dates_inclusive(date(9999, 12, 31), date(9999, 12, 31))),
                         [date(9999, 12, 31)])

    def test_exactly_365_days_accepted(self):
        payload = TripCreate(title='Тест', destination='Сочи', start_date=date(2027, 1, 1),
                             end_date=date(2027, 12, 31), planned_budget=0, currency='RUB')
        self.assertEqual(len(list(dates_inclusive(payload.start_date, payload.end_date))), 365)

    def test_366_days_rejected_before_database_write(self):
        with self.assertRaises(ValidationError):
            TripCreate(title='Тест', destination='Сочи', start_date=date(2028, 1, 1),
                       end_date=date(2028, 12, 31), planned_budget=0, currency='RUB')

    def test_maximum_date_trip_valid(self):
        obj = TripCreate(title='Тест', destination='Сочи', start_date=date.max,
                         end_date=date.max, planned_budget=0, currency='RUB')
        self.assertEqual(obj.end_date, date.max)


class TripIntegrityServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.trip = make_trip()
        self.user_id = uuid4()
        self.db = SimpleNamespace(commit=AsyncMock(), refresh=AsyncMock(), flush=AsyncMock())
        self.service = TripService(self.db)
        self.service.repository = SimpleNamespace(get_for_user=AsyncMock(return_value=self.trip))
        self.service.days = SimpleNamespace(
            list_for_trip=AsyncMock(return_value=[
                SimpleNamespace(id=uuid4(), day_date=date(2027, 6, day))
                for day in range(1, 8)
            ]),
            have_places=AsyncMock(return_value=False),
            add=Mock(), delete=AsyncMock(),
        )
        self.service.hotels = SimpleNamespace(any_outside_range=AsyncMock(return_value=False))
        self.service.flights = SimpleNamespace(any_outside_range=AsyncMock(return_value=False))
        self.service.expenses = SimpleNamespace(
            any_outside_range=AsyncMock(return_value=False),
            any_for_trip=AsyncMock(return_value=False),
        )

    async def test_range_change_locks_parent_and_days_before_deletion(self):
        await self.service.update(self.user_id, self.trip.id,
                                  TripUpdate(end_date=date(2027, 6, 4)))
        self.service.repository.get_for_user.assert_awaited_once_with(
            self.trip.id, self.user_id, for_update=True)
        self.service.days.list_for_trip.assert_awaited_once_with(self.trip.id, for_update=True)
        self.service.days.have_places.assert_awaited_once()
        self.assertEqual(self.service.days.delete.await_count, 3)
        self.db.commit.assert_awaited_once()

    async def test_expense_outside_new_trip_rejected_with_no_deletions(self):
        self.service.expenses.any_outside_range.return_value = True
        with self.assertRaises(TripExpensesOutsideRangeError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(end_date=date(2027, 6, 4)))
        self.db.commit.assert_not_awaited()
        self.service.days.delete.assert_not_awaited()
        self.assertEqual(self.trip.end_date, date(2027, 6, 7))

    async def test_flight_outside_new_trip_rejected_with_no_deletions(self):
        self.service.flights.any_outside_range.return_value = True
        with self.assertRaises(SavedFlightsOutsideTripRangeError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(end_date=date(2027, 6, 4)))
        self.service.days.list_for_trip.assert_not_awaited()
        self.db.commit.assert_not_awaited()

    async def test_hotel_outside_new_trip_rejected_with_no_deletions(self):
        self.service.hotels.any_outside_range.return_value = True
        with self.assertRaises(SavedHotelsOutsideTripRangeError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(end_date=date(2027, 6, 4)))
        self.service.days.delete.assert_not_awaited()
        self.db.commit.assert_not_awaited()

    async def test_places_still_block_removal(self):
        self.service.days.have_places.return_value = True
        with self.assertRaises(TripDaysOutsideRangeError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(end_date=date(2027, 6, 4)))
        self.service.days.delete.assert_not_awaited()
        self.db.commit.assert_not_awaited()

    async def test_date_extension_no_new_places_lost(self):
        await self.service.update(self.user_id, self.trip.id,
                                  TripUpdate(end_date=date(2027, 6, 9)))
        self.service.days.delete.assert_not_awaited()
        self.assertEqual([x.args[0].day_date for x in self.service.days.add.call_args_list],
                         [date(2027, 6, 8), date(2027, 6, 9)])
        self.db.commit.assert_awaited_once()

    async def test_invalid_length_patch_rejected_without_database_writes(self):
        with self.assertRaises(InvalidTripDatesError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(end_date=date(2028, 6, 6)))
        self.service.days.list_for_trip.assert_not_awaited()
        self.db.commit.assert_not_awaited()

    async def test_currency_cannot_be_relabelled_with_existing_expenses(self):
        self.service.expenses.any_for_trip.return_value = True
        with self.assertRaises(TripCurrencyChangeError):
            await self.service.update(self.user_id, self.trip.id,
                                      TripUpdate(currency='EUR', planned_budget=100))
        self.assertEqual(self.trip.currency, 'RUB')
        self.db.commit.assert_not_awaited()

    async def test_currency_patch_must_specify_new_budget(self):
        with self.assertRaises(TripCurrencyChangeError):
            await self.service.update(self.user_id, self.trip.id, TripUpdate(currency='EUR'))
        self.db.commit.assert_not_awaited()

    async def test_currency_allowed_when_no_expenses_and_new_budget_supplied(self):
        await self.service.update(self.user_id, self.trip.id,
                                  TripUpdate(currency='EUR', planned_budget='123.00'))
        self.assertEqual(self.trip.currency, 'EUR')
        self.assertEqual(self.trip.planned_budget, Decimal('123.00'))
        self.service.days.list_for_trip.assert_not_awaited()
        self.db.commit.assert_awaited_once()


class FlightDatesTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.uid, self.tid, self.fid = uuid4(), uuid4(), uuid4()
        self.trip = make_trip()
        self.db = SimpleNamespace(commit=AsyncMock(), refresh=AsyncMock())
        self.service = TripFlightService(self.db)
        self.service.trips = SimpleNamespace(get_for_user=AsyncMock(return_value=self.trip))
        self.service.flights = SimpleNamespace(add=Mock(), get_owned=AsyncMock(), delete=AsyncMock())
        self.base = dict(
            provider='mock', airline='Routea Demo Air', origin='SVO', destination='LED',
            departure_at=datetime(2027, 6, 1, 8, tzinfo=timezone.utc),
            arrival_at=datetime(2027, 6, 1, 10, tzinfo=timezone.utc),
            total_price='1200', currency='RUB',
        )

    async def test_create_rejects_departure_outside_trip(self):
        data = TripFlightCreate(**{**self.base, 'departure_at': datetime(2027, 5, 31, 8, tzinfo=timezone.utc)})
        with self.assertRaises(InvalidFlightDateError):
            await self.service.create(self.uid, self.tid, data)
        self.service.flights.add.assert_not_called()
        self.db.commit.assert_not_awaited()

    async def test_create_accepts_departure_within_trip(self):
        await self.service.create(self.uid, self.tid, TripFlightCreate(**self.base))
        self.service.trips.get_for_user.assert_awaited_once_with(
            self.tid, self.uid, for_update=True)
        self.service.flights.add.assert_called_once()
        self.db.commit.assert_awaited_once()

    async def test_update_rejects_move_to_other_date(self):
        self.service.flights.get_owned.return_value = SimpleNamespace(
            departure_at=self.base['departure_at'], arrival_at=self.base['arrival_at'])
        with self.assertRaises(InvalidFlightDateError):
            await self.service.update(self.uid, self.tid, self.fid,
                                      TripFlightUpdate(departure_at=datetime(2027, 6, 8, 8, tzinfo=timezone.utc),
                                                       arrival_at=datetime(2027, 6, 8, 10, tzinfo=timezone.utc)))
        self.db.commit.assert_not_awaited()

    def test_utc_calendar_day_uses_instant_not_input_offset(self):
        # 00:30 +03:00 is 21:30 UTC on previous day.
        with self.assertRaises(InvalidFlightDateError):
            self.service._check_departure(self.trip, datetime(2027, 6, 1, 0, 30,
                                                                tzinfo=timezone(timedelta(hours=3))))


class SqlLockingTests(unittest.IsolatedAsyncioTestCase):
    async def test_trip_row_lock_is_real_for_update(self):
        result = Mock()
        result.scalar_one_or_none.return_value = None
        db = SimpleNamespace(execute=AsyncMock(return_value=result))
        await TripRepository(db).get_for_user(uuid4(), uuid4(), for_update=True)
        stmt = db.execute.await_args.args[0]
        sql = str(stmt.compile(dialect=postgresql.dialect()))
        self.assertIn('FOR UPDATE OF trips', sql)
        self.assertIn('trips.user_id', sql)

    async def test_day_rows_locked_before_deletion(self):
        result = Mock()
        result.scalars.return_value.all.return_value = []
        db = SimpleNamespace(execute=AsyncMock(return_value=result))
        await TripDayRepository(db).list_for_trip(uuid4(), for_update=True)
        sql = str(db.execute.await_args.args[0].compile(dialect=postgresql.dialect()))
        self.assertIn('FOR UPDATE OF trip_days', sql)

    async def test_flight_query_compares_utc_date(self):
        result = Mock()
        result.scalar_one_or_none.return_value = None
        db = SimpleNamespace(execute=AsyncMock(return_value=result))
        await TripFlightRepository(db).any_outside_range(uuid4(), date(2027, 6, 1), date(2027, 6, 7))
        sql = str(db.execute.await_args.args[0].compile(dialect=postgresql.dialect()))
        self.assertIn('timezone(', sql)
        self.assertIn('CAST(', sql)


class HotelMaxDateTests(unittest.TestCase):
    def test_validation_does_not_overflow_at_max_date(self):
        trip = SimpleNamespace(start_date=date.max, end_date=date.max)
        with self.assertRaises(InvalidHotelStayError):
            TripHotelService.validate_stay(trip, date.max, date.max)


if __name__ == '__main__':
    unittest.main()
