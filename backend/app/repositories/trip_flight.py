from uuid import UUID

from sqlalchemy import Date, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.trip import Trip
from app.models.trip_flight import TripFlight


class TripFlightRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    def add(self, flight: TripFlight) -> None:
        self.db.add(flight)

    async def list_for_trip(self, trip_id: UUID) -> list[TripFlight]:
        result = await self.db.execute(
            select(TripFlight)
            .where(TripFlight.trip_id == trip_id)
            .order_by(TripFlight.created_at.desc(), TripFlight.id.desc())
        )
        return list(result.scalars().all())

    async def get_owned(
        self, user_id: UUID, trip_id: UUID, flight_id: UUID,
    ) -> TripFlight | None:
        result = await self.db.execute(
            select(TripFlight)
            .join(Trip, Trip.id == TripFlight.trip_id)
            .where(
                TripFlight.id == flight_id,
                TripFlight.trip_id == trip_id,
                Trip.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def delete(self, flight: TripFlight) -> None:
        await self.db.delete(flight)

    async def any_outside_range(self, trip_id: UUID, start, end) -> bool:
        # TIMESTAMPTZ is compared by departure date in UTC, independently of
        # the PostgreSQL connection's session timezone.
        departure_utc_date = cast(func.timezone("UTC", TripFlight.departure_at), Date)
        result = await self.db.execute(
            select(TripFlight.id)
            .where(TripFlight.trip_id == trip_id)
            .where((departure_utc_date < start) | (departure_utc_date > end))
            .limit(1)
        )
        return result.scalar_one_or_none() is not None
