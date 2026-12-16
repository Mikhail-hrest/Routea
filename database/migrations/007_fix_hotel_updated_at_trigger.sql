-- Fix migration 005: its hotel updated_at trigger was mistakenly attached to trip_flights.
-- Run once after 006 in the Routea PostgreSQL database.
BEGIN;
DROP TRIGGER IF EXISTS trg_trip_hotels_updated_at ON trip_flights;
DROP TRIGGER IF EXISTS trg_trip_hotels_updated_at ON trip_hotels;
CREATE TRIGGER trg_trip_hotels_updated_at
BEFORE UPDATE ON trip_hotels
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
COMMIT;
