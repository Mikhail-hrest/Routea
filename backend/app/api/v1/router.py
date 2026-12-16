from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.health import router as health_router
from app.api.v1.users import router as users_router
from app.api.v1.trips import router as trips_router
from app.api.v1.trip_days import router as trip_days_router
from app.api.v1.places import router as places_router
from app.api.v1.admin import router as admin_router
from app.api.v1.trip_flights import router as trip_flights_router
from app.api.v1.trip_hotels import router as trip_hotels_router
from app.api.v1.expenses import router as expenses_router
from app.api.v1.flight_search import router as flight_search_router
from app.api.v1.hotel_search import router as hotel_search_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(users_router
                          , prefix="/users"
                          , tags=["Users"])
api_router.include_router(auth_router
                          , prefix="/auth"
                          , tags=["Auth"])

api_router.include_router(trips_router, prefix="/trips", tags=["Trips"])

api_router.include_router(trip_days_router, prefix="/trips", tags=["Trip Days"])
api_router.include_router(places_router, prefix="/trips", tags=["Places"])
api_router.include_router(admin_router, prefix="/admin", tags=["Admin"])

api_router.include_router(trip_flights_router, prefix="/trips", tags=["Saved Flights"])
api_router.include_router(trip_hotels_router, prefix="/trips", tags=["Saved Hotels"])

api_router.include_router(expenses_router, prefix="/trips", tags=["Trip Expenses"])

api_router.include_router(flight_search_router, prefix="/search", tags=["Flight Search (Test)"])
api_router.include_router(hotel_search_router, prefix="/search", tags=["Hotel Search (Test)"])
