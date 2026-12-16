"""Trip business logic: server-managed days and consistent dated records."""

from datetime import timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    InvalidTripDatesError, TripDaysOutsideRangeError, TripNotFoundError,
    SavedHotelsOutsideTripRangeError, SavedFlightsOutsideTripRangeError,
    TripExpensesOutsideRangeError, TripCurrencyChangeError,
)
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.repositories.expense import ExpenseRepository
from app.repositories.trip import TripRepository
from app.repositories.trip_day import TripDayRepository
from app.repositories.trip_flight import TripFlightRepository
from app.repositories.trip_hotel import TripHotelRepository
from app.schemas.trip import MAX_TRIP_DAYS, TripCreate, TripUpdate


def dates_inclusive(start_date, end_date):
    """Yield the whole date range, including date.max without overflow."""
    current = start_date
    while current <= end_date:
        yield current
        if current == end_date:
            break
        current += timedelta(days=1)


class TripService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repository = TripRepository(db)
        self.days = TripDayRepository(db)
        self.hotels = TripHotelRepository(db)
        self.flights = TripFlightRepository(db)
        self.expenses = ExpenseRepository(db)

    async def create(self, user_id: UUID, data: TripCreate) -> Trip:
        trip = Trip(user_id=user_id, **data.model_dump())
        self.repository.add(trip)
        await self.db.flush()
        for day_date in dates_inclusive(trip.start_date, trip.end_date):
            self.days.add(TripDay(trip_id=trip.id, day_date=day_date))
        await self.db.commit()
        await self.db.refresh(trip)
        return trip

    async def list_for_user(self, user_id: UUID) -> list[Trip]:
        return await self.repository.list_for_user(user_id)

    async def get_for_user(self, user_id: UUID, trip_id: UUID, *, for_update: bool = False) -> Trip:
        if for_update:
            trip = await self.repository.get_for_user(trip_id, user_id, for_update=True)
        else:
            trip = await self.repository.get_for_user(trip_id, user_id)
        if trip is None:
            raise TripNotFoundError()
        return trip

    async def update(self, user_id: UUID, trip_id: UUID, data: TripUpdate) -> Trip:
        changes = data.model_dump(exclude_unset=True)
        if not changes:
            return await self.get_for_user(user_id, trip_id)

        # Lock parent first: expenses/flights/hotels also lock it before writes.
        # The lock persists until COMMIT/ROLLBACK and serializes date validation.
        trip = await self.get_for_user(user_id, trip_id, for_update=True)
        start_date = changes.get("start_date", trip.start_date)
        end_date = changes.get("end_date", trip.end_date)
        if end_date < start_date or (end_date - start_date).days + 1 > MAX_TRIP_DAYS:
            raise InvalidTripDatesError()

        new_currency = changes.get("currency", trip.currency)
        if new_currency != trip.currency:
            # Existing expenses inherit the trip currency: relabelling them would
            # silently turn e.g. 1 000 RUB into 1 000 EUR without conversion.
            if await self.expenses.any_for_trip(trip_id) or "planned_budget" not in changes:
                raise TripCurrencyChangeError()

        if start_date != trip.start_date or end_date != trip.end_date:
            if await self.hotels.any_outside_range(trip_id, start_date, end_date):
                raise SavedHotelsOutsideTripRangeError()
            if await self.flights.any_outside_range(trip_id, start_date, end_date):
                raise SavedFlightsOutsideTripRangeError()
            if await self.expenses.any_outside_range(trip_id, start_date, end_date):
                raise TripExpensesOutsideRangeError()

            # Lock day rows *before* checking for places, so a concurrent
            # PlaceService.create() cannot insert a place before day deletion.
            existing = await self.days.list_for_trip(trip_id, for_update=True)
            by_date = {day.day_date: day for day in existing}
            desired = set(dates_inclusive(start_date, end_date))
            removed = [day for day in existing if day.day_date not in desired]
            if removed and await self.days.have_places([day.id for day in removed]):
                raise TripDaysOutsideRangeError()

            for day in removed:
                await self.days.delete(day)
            for day_date in sorted(desired - by_date.keys()):
                self.days.add(TripDay(trip_id=trip_id, day_date=day_date))

        for field, value in changes.items():
            setattr(trip, field, value)
        await self.db.commit()
        await self.db.refresh(trip)
        return trip

    async def delete(self, user_id: UUID, trip_id: UUID) -> None:
        trip = await self.get_for_user(user_id, trip_id, for_update=True)
        await self.repository.delete(trip)
        await self.db.commit()
