import type { BookingState } from './TripPlanner'
import type { ExpenseRecord } from './services/frontendApi'

/** Expenses are always in the trip currency; quoted offers may not be. */
export function applyTripExpenses(booking: BookingState, records: ExpenseRecord[]): BookingState {
  const byPlace = new Map(records.filter((row) => row.place_id !== null).map((row) => [row.place_id!, row]))
  return {
    ...booking,
    otherExpenses: records.filter((row) => row.place_id === null)
      .reduce((total, row) => total + Number(row.amount), 0),
    places: booking.places.map((place) => {
      const expense = place.savedId ? byPlace.get(place.savedId) : undefined
      return {
        ...place,
        plannedCost: expense ? Number(expense.amount) : undefined,
        expenseNote: expense
          ? (expense.description.startsWith('Посещение: ') ? '' : expense.description)
          : '',
      }
    }),
  }
}

export function tripBudgetTotals(booking: BookingState) {
  const flight = booking.flight && (booking.flight.currency ?? 'RUB') === booking.currency
    ? booking.flight.price : 0
  const hotel = booking.hotel && (booking.hotel.currency ?? 'RUB') === booking.currency
    ? booking.hotel.total : 0
  const route = booking.places.reduce((sum, item) => sum + (item.plannedCost ?? 0), 0)
  const other = booking.otherExpenses
  const planned = flight + hotel + route + other
  return {
    flight, hotel, route, other, planned,
    remaining: booking.budget - planned,
    hasUnconvertedOffers: Boolean(
      (booking.flight && (booking.flight.currency ?? 'RUB') !== booking.currency) ||
      (booking.hotel && (booking.hotel.currency ?? 'RUB') !== booking.currency)
    ),
  }
}
