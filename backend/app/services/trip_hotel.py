from datetime import date, timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    InvalidHotelStayError, SavedHotelNotFoundError, TripNotFoundError,
)
from app.models.trip_hotel import TripHotel
from app.repositories.trip import TripRepository
from app.repositories.trip_hotel import TripHotelRepository
from app.schemas.trip_hotel import TripHotelCreate, TripHotelUpdate


class TripHotelService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.trips = TripRepository(db)
        self.hotels = TripHotelRepository(db)

    async def _owned_trip(self, user_id: UUID, trip_id: UUID, *, for_update: bool = False):
        if for_update:
            trip = await self.trips.get_for_user(trip_id, user_id, for_update=True)
        else:
            trip = await self.trips.get_for_user(trip_id, user_id)
        if trip is None:
            raise TripNotFoundError()
        return trip

    @staticmethod
    def validate_stay(trip, check_in, check_out) -> None:
        if check_out <= check_in:
            raise InvalidHotelStayError()
        last_checkout = trip.end_date if trip.end_date == date.max else trip.end_date + timedelta(days=1)
        if check_in < trip.start_date or check_out > last_checkout:
            raise InvalidHotelStayError()

    async def create(
        self, user_id: UUID, trip_id: UUID, data: TripHotelCreate,
    ) -> TripHotel:
        trip = await self._owned_trip(user_id, trip_id, for_update=True)
        self.validate_stay(trip, data.check_in, data.check_out)
        hotel = TripHotel(trip_id=trip_id, **data.model_dump())
        self.hotels.add(hotel)
        await self.db.commit()
        await self.db.refresh(hotel)
        return hotel

    async def list_for_trip(self, user_id: UUID, trip_id: UUID) -> list[TripHotel]:
        await self._owned_trip(user_id, trip_id)
        return await self.hotels.list_for_trip(trip_id)

    async def get(
        self, user_id: UUID, trip_id: UUID, hotel_id: UUID,
    ) -> TripHotel:
        hotel = await self.hotels.get_owned(user_id, trip_id, hotel_id)
        if hotel is None:
            raise SavedHotelNotFoundError()
        return hotel

    async def update(
        self, user_id: UUID, trip_id: UUID, hotel_id: UUID, data: TripHotelUpdate,
    ) -> TripHotel:
        trip = await self._owned_trip(user_id, trip_id, for_update=True)
        hotel = await self.get(user_id, trip_id, hotel_id)
        changes = data.model_dump(exclude_unset=True)
        check_in = changes.get("check_in", hotel.check_in)
        check_out = changes.get("check_out", hotel.check_out)
        self.validate_stay(trip, check_in, check_out)
        for key, value in changes.items():
            setattr(hotel, key, value)
        if changes:
            await self.db.commit()
            await self.db.refresh(hotel)
        return hotel

    async def delete(
        self, user_id: UUID, trip_id: UUID, hotel_id: UUID,
    ) -> None:
        hotel = await self.get(user_id, trip_id, hotel_id)
        await self.hotels.delete(hotel)
        await self.db.commit()
