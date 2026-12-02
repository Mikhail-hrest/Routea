from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import SavedFlightNotFoundError, TripNotFoundError, InvalidFlightTimesError
from app.models.trip_flight import TripFlight
from app.repositories.trip import TripRepository
from app.repositories.trip_flight import TripFlightRepository
from app.schemas.trip_flight import TripFlightCreate, TripFlightUpdate


class TripFlightService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.trips = TripRepository(db)
        self.flights = TripFlightRepository(db)

    async def _owned_trip(self, user_id: UUID, trip_id: UUID):
        trip = await self.trips.get_for_user(trip_id, user_id)
        if trip is None:
            raise TripNotFoundError()
        return trip

    async def create(
        self, user_id: UUID, trip_id: UUID, data: TripFlightCreate,
    ) -> TripFlight:
        await self._owned_trip(user_id, trip_id)
        flight = TripFlight(trip_id=trip_id, **data.model_dump())
        self.flights.add(flight)
        await self.db.commit()
        await self.db.refresh(flight)
        return flight

    async def list_for_trip(self, user_id: UUID, trip_id: UUID) -> list[TripFlight]:
        await self._owned_trip(user_id, trip_id)
        return await self.flights.list_for_trip(trip_id)

    async def get(
        self, user_id: UUID, trip_id: UUID, flight_id: UUID,
    ) -> TripFlight:
        flight = await self.flights.get_owned(user_id, trip_id, flight_id)
        if flight is None:
            raise SavedFlightNotFoundError()
        return flight

    async def update(
        self, user_id: UUID, trip_id: UUID, flight_id: UUID, data: TripFlightUpdate,
    ) -> TripFlight:
        flight = await self.get(user_id, trip_id, flight_id)
        changes = data.model_dump(exclude_unset=True)
        departure_at = changes.get("departure_at", flight.departure_at)
        arrival_at = changes.get("arrival_at", flight.arrival_at)
        if arrival_at <= departure_at:
            raise InvalidFlightTimesError()
        for key, value in changes.items():
            setattr(flight, key, value)
        if changes:
            await self.db.commit()
            await self.db.refresh(flight)
        return flight

    async def delete(
        self, user_id: UUID, trip_id: UUID, flight_id: UUID,
    ) -> None:
        flight = await self.get(user_id, trip_id, flight_id)
        await self.flights.delete(flight)
        await self.db.commit()
