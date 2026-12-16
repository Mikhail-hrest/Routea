class UserAlreadyExistError(Exception):
    pass

class InvalidCredentialsError(Exception):
    pass

class UserBlockedError(Exception):
    pass

class EmailNotVerifiedError(Exception):
    pass

class InvalidRefreshTokenError(Exception):
    pass
class TripNotFoundError(Exception):
    pass

class InvalidTripDatesError(Exception):
    pass


class TripDayNotFoundError(Exception):
    pass


class InvalidTripDayDateError(Exception):
    pass


class DuplicateTripDayError(Exception):
    pass


class TripDaysOutsideRangeError(Exception):
    pass


class PlaceNotFoundError(Exception):
    pass


class PlaceOrderConflictError(Exception):
    pass


class SavedFlightNotFoundError(Exception):
    pass


class SavedHotelNotFoundError(Exception):
    pass


class InvalidFlightTimesError(Exception):
    pass


class InvalidHotelStayError(Exception):
    pass


class SavedHotelsOutsideTripRangeError(Exception):
    pass


class ExpenseNotFoundError(Exception):
    pass


class InvalidExpenseDateError(Exception):
    pass


class TripExpensesOutsideRangeError(Exception):
    pass


class SavedFlightsOutsideTripRangeError(Exception):
    pass


class InvalidFlightDateError(Exception):
    pass


class TripCurrencyChangeError(Exception):
    pass
