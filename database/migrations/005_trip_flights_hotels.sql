BEGIN;

CREATE TABLE trip_flights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    
    provider VARCHAR(32) NOT NULL,
    provider_offer_id VARCHAR(255),

    airline VARCHAR(120) NOT NULL,
    flight_number VARCHAR(24),

    origin VARCHAR(120) NOT NULL,
    destination VARCHAR(120) NOT NULL,

    departure_at TIMESTAMPTZ NOT NULL,
    arrival_at TIMESTAMPTZ NOT NULL,

    passengers SMALLINT NOT NULL DEFAULT 1,

    total_price NUMERIC(12,2) NOT NULL,
    currency CHAR(3) NOT NULL,

    booking_url TEXT,

    quoted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_trip_flights_dates CHECK (arrival_at > departure_at),
    CONSTRAINT chk_trip_flights_passengers CHECK (passengers > 0),
    CONSTRAINT chk_trip_flights_price CHECK (total_price > 0),
    CONSTRAINT chk_trip_flights_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT chk_trip_flights_airline CHECK (btrim(airline) <> ''),
    CONSTRAINT chk_trip_flights_origin CHECK (btrim(origin) <> ''),
    CONSTRAINT chk_trip_flights_destination CHECK (btrim(destination) <> '')
); 

CREATE TABLE trip_hotels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    
    provider VARCHAR(32) NOT NULL,
    provider_hotel_id VARCHAR(255),
    provider_offer_id VARCHAR(255),

    name VARCHAR(255) NOT NULL,
    address TEXT,

    check_in DATE NOT NULL,
    check_out DATE NOT NULL,

    guests SMALLINT NOT NULL DEFAULT 1,
    rooms SMALLINT NOT NULL DEFAULT 1,

    nightly_price NUMERIC(12,2),
    total_price NUMERIC(12,2) NOT NULL,
    currency CHAR(3) NOT NULL,

    booking_url TEXT,

    quoted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_trip_hotels_dates CHECK (check_out > check_in),
    CONSTRAINT chk_trip_hotels_guests CHECK (guests > 0),
    CONSTRAINT chk_trip_hotels_rooms CHECK (rooms > 0),
    CONSTRAINT chk_trip_hotels_nightly_price CHECK (nightly_price IS NULL OR nightly_price > 0),
    CONSTRAINT chk_trip_hotels_total_price CHECK (total_price > 0),
    CONSTRAINT chk_trip_hotels_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT chk_trip_hotels_provider CHECK (btrim(provider) <> ''),
    CONSTRAINT chk_trip_hotels_name CHECK (btrim(name) <> '')
);

CREATE INDEX idx_trip_flights_trip_created ON trip_flights(trip_id, created_at DESC);
CREATE INDEX idx_trip_hotels_trip_created ON trip_hotels(trip_id, created_at DESC);

CREATE TRIGGER trg_trip_flights_updated_at
BEFORE UPDATE ON trip_flights
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_trip_hotels_updated_at 
BEFORE UPDATE ON trip_flights
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

COMMIT;