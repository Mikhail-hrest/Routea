"""Read-only operations on days maintained automatically by TripService.

Adding/removing dates via this service would bypass TripService's protections;
the only public mutation mechanism is PATCH /trips/{trip_id}.
"""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import TripDayNotFoundError, TripNotFoundError
from app.repositories.trip import TripRepository
from app.repositories.trip_day import TripDayRepository


class TripDayService:
    def __init__(self, db: AsyncSession):
        self.trips = TripRepository(db)
        self.days = TripDayRepository(db)

    async def list_for_trip(self, user_id: UUID, trip_id: UUID):
        trip = await self.trips.get_for_user(trip_id, user_id)
        if trip is None:
            raise TripNotFoundError()
        return await self.days.list_for_trip(trip_id)

    async def get(self, user_id: UUID, trip_id: UUID, day_id: UUID):
        day = await self.days.get_owned(user_id, trip_id, day_id)
        if day is None:
            raise TripDayNotFoundError()
        return day
