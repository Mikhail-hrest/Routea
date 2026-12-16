from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.trip import Trip
from app.models.trip_hotel import TripHotel


class TripHotelRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    def add(self, hotel: TripHotel) -> None:
        self.db.add(hotel)

    async def list_for_trip(self, trip_id: UUID) -> list[TripHotel]:
        result = await self.db.execute(
            select(TripHotel)
            .where(TripHotel.trip_id == trip_id)
            .order_by(TripHotel.created_at.desc(), TripHotel.id.desc())
        )
        return list(result.scalars().all())

    async def get_owned(
        self, user_id: UUID, trip_id: UUID, hotel_id: UUID,
    ) -> TripHotel | None:
        result = await self.db.execute(
            select(TripHotel)
            .join(Trip, Trip.id == TripHotel.trip_id)
            .where(
                TripHotel.id == hotel_id,
                TripHotel.trip_id == trip_id,
                Trip.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def any_outside_range(self, trip_id: UUID, start: date, end: date) -> bool:
        last_checkout = end if end == date.max else end + timedelta(days=1)
        result = await self.db.execute(
            select(TripHotel.id)
            .where(
                TripHotel.trip_id == trip_id,
                (TripHotel.check_in < start) | (TripHotel.check_out > last_checkout),
            )
            .limit(1)
        )
        return result.first() is not None

    async def delete(self, hotel: TripHotel) -> None:
        await self.db.delete(hotel)
