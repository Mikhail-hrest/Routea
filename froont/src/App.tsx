import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ChevronDown,
  Compass,
  CreditCard,
  Ellipsis,
  Heart,
  Plane,
  Building2,
  Home,
  Hotel,
  Landmark,
  LogOut,
  Map,
  MapPin,
  Plus,
  Settings,
  ShoppingBag,
  Sparkles,
  ShieldCheck,
  Ticket,
  Train,
  Utensils,
  WalletCards,
  X,
  UserRound,
} from 'lucide-react'
import { FlightsView, HotelsView, TripWorkspace, type BookingState, type Flight, type HotelOption, type NearbyPlace, defaultBooking } from './TripPlanner'
import { AdminPage, AuthPage, ProfilePage, SettingsPage, TripsPage, TripDetailsIntro } from './AccountPages'
import { ApiError, frontendApi, type SavedFlight, type SavedHotel, type FlightSearchOffer, type HotelSearchOffer, type TripDayRecord, type TripRecord, type UpdateTripPayload, type User, type ExpenseRecord, type CreateExpensePayload, type UpdateExpensePayload } from './services/frontendApi'
import { flightFromSaved, hotelFromSaved } from './offerAdapters'
import { hotelSearchOfferToSavedPayload } from './hotelSearchAdapters'
import { searchOfferToSavedPayload } from './flightSearchAdapters'
import { flattenSavedPlaces, sameCatalogPlace } from './placeAdapters'
import { applyTripExpenses } from './budgetAdapters'
import romeHotels from './assets/rome-hotels.png'
import amalfiCoast from './assets/amalfi-coast.png'

type NavKey = 'overview' | 'trips' | 'flights' | 'hotels' | 'places' | 'budget' | 'profile' | 'settings' | 'admin'

const navItems: { key: NavKey; label: string; icon: typeof Home }[] = [
  { key: 'overview', label: 'Обзор', icon: Home },
  { key: 'trips', label: 'Мои поездки', icon: Map },
  { key: 'flights', label: 'Авиабилеты', icon: Plane },
  { key: 'hotels', label: 'Отели', icon: Building2 },
  { key: 'places', label: 'Избранные места', icon: MapPin },
  { key: 'budget', label: 'Бюджет', icon: WalletCards },
]

const itinerary = [
  {
    day: 'День 1',
    date: '12 октября',
    label: 'Знакомство с городом',
    color: 'coral',
    items: [
      { time: '10:00', title: 'Колизей', address: 'Piazza del Colosseo, 1', icon: Landmark },
      { time: '13:30', title: 'Обед в Trattoria Luzzi', address: 'Via di S. Giovanni in Laterano, 88', icon: Utensils },
      { time: '16:00', title: 'Римский форум', address: 'Via della Salara Vecchia, 5/6', icon: Landmark },
    ],
  },
  {
    day: 'День 2',
    date: '13 октября',
    label: 'Вечный город',
    color: 'blue',
    items: [
      { time: '09:30', title: 'Пантеон', address: 'Piazza della Rotonda', icon: Landmark },
      { time: '12:00', title: 'Пьяцца Навона', address: 'Piazza Navona', icon: MapPin },
      { time: '18:30', title: 'Закат на холме Пинчо', address: 'Salita del Pincio', icon: Sparkles },
    ],
  },
  {
    day: 'День 3',
    date: '14 октября',
    label: 'Ватикан',
    color: 'yellow',
    items: [
      { time: '09:00', title: 'Музеи Ватикана', address: 'Viale Vaticano', icon: Ticket },
      { time: '14:00', title: 'Собор Святого Петра', address: 'Piazza San Pietro', icon: Landmark },
    ],
  },
]

const expenses = [
  { label: 'Проживание', value: 68000, color: '#ef6f51', icon: Hotel },
  { label: 'Транспорт', value: 28000, color: '#3c79a5', icon: Train },
  { label: 'Питание', value: 22000, color: '#e9ae45', icon: Utensils },
  { label: 'Развлечения', value: 12000, color: '#71956c', icon: Ticket },
]

const EMPTY_EXPENSES: ExpenseRecord[] = []

const activeFlightKey = (tripId: string) => `routea_active_flight_${tripId}`
const activeHotelKey = (tripId: string) => `routea_active_hotel_${tripId}`

const destinationOptions = [
  { city: 'Москва', country: 'Россия' },
  { city: 'Санкт-Петербург', country: 'Россия' },
  { city: 'Казань', country: 'Россия' },
  { city: 'Сочи', country: 'Россия' },
  { city: 'Калининград', country: 'Россия' },
  { city: 'Владивосток', country: 'Россия' },
  { city: 'Рим', country: 'Италия' },
  { city: 'Милан', country: 'Италия' },
  { city: 'Венеция', country: 'Италия' },
  { city: 'Флоренция', country: 'Италия' },
  { city: 'Париж', country: 'Франция' },
  { city: 'Ницца', country: 'Франция' },
  { city: 'Барселона', country: 'Испания' },
  { city: 'Мадрид', country: 'Испания' },
  { city: 'Лиссабон', country: 'Португалия' },
  { city: 'Стамбул', country: 'Турция' },
  { city: 'Анталья', country: 'Турция' },
  { city: 'Дубай', country: 'ОАЭ' },
  { city: 'Тбилиси', country: 'Грузия' },
  { city: 'Ереван', country: 'Армения' },
  { city: 'Токио', country: 'Япония' },
  { city: 'Сеул', country: 'Южная Корея' },
  { city: 'Прага', country: 'Чехия' },
  { city: 'Берлин', country: 'Германия' },
  { city: 'Вена', country: 'Австрия' },
  { city: 'Будапешт', country: 'Венгрия' },
  { city: 'Амстердам', country: 'Нидерланды' },
  { city: 'Лондон', country: 'Великобритания' },
]

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [activeNav, setActiveNav] = useState<NavKey>('trips')
  const [modalOpen, setModalOpen] = useState(false)
  const [destinationSuggestionsOpen, setDestinationSuggestionsOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [tripName, setTripName] = useState('')
  const [booking, setBooking] = useState<BookingState>(defaultBooking)
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [selectedTrip, setSelectedTrip] = useState<TripRecord | null>(null)
  const [detailPlanning, setDetailPlanning] = useState(false)
  const [tripsRefreshKey, setTripsRefreshKey] = useState(0)
  const [tripError, setTripError] = useState('')
  const [savedFlights, setSavedFlights] = useState<SavedFlight[]>([])
  const [savedHotels, setSavedHotels] = useState<SavedHotel[]>([])
  const [offersLoading, setOffersLoading] = useState(false)
  const [offersError, setOffersError] = useState('')
  const [offerBusy, setOfferBusy] = useState(false)
  const [routeDays, setRouteDays] = useState<TripDayRecord[]>([])
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [routeBusy, setRouteBusy] = useState(false)
  const [savedExpenses, setSavedExpenses] = useState<ExpenseRecord[]>([])
  const [expensesTripId, setExpensesTripId] = useState<string | null>(null)
  const [expensesLoading, setExpensesLoading] = useState(false)
  const [expensesError, setExpensesError] = useState('')
  const [expenseBusy, setExpenseBusy] = useState(false)
  const activeTripIdRef = useRef<string | null>(null)
  useEffect(() => { activeTripIdRef.current = selectedTrip?.id ?? null }, [selectedTrip?.id])

  const spent = useMemo(() => expenses.reduce((sum, item) => sum + item.value, 0), [])
  const budget = 180000
  const matchingDestinations = useMemo(() => {
    const query = booking.destination.trim().toLocaleLowerCase('ru-RU')
    if (!query) return []
    return destinationOptions
      .filter(({ city, country }) => `${city} ${country}`.toLocaleLowerCase('ru-RU').includes(query))
      .slice(0, 6)
  }, [booking.destination])

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2600)
  }

  useEffect(() => {
    if (!frontendApi.getAccessToken()) {
      setUser(null)
      return
    }
    frontendApi.getProfile().then(setUser).catch(() => {
      frontendApi.logout()
      setUser(null)
    })
  }, [])

  useEffect(() => {
    if (!user) return
    const path = location.pathname
    if (path === '/login' || path === '/register') {
      navigate('/', { replace: true })
      return
    }
    if (path === '/admin' && user.role !== 'ADMIN') {
      navigate('/', { replace: true })
      return
    }
    if (path === '/' || path === '/overview') setActiveNav('overview')
    else if (path === '/profile') setActiveNav('profile')
    else if (path === '/settings') setActiveNav('settings')
    else if (path.startsWith('/trips')) setActiveNav('trips')
    else if (path === '/flights') setActiveNav('flights')
    else if (path === '/hotels') setActiveNav('hotels')
    else if (path === '/places') setActiveNav('places')
    else if (path === '/budget') setActiveNav('budget')
    else if (path === '/admin' && user.role === 'ADMIN') setActiveNav('admin')
    else setActiveNav('trips')

    const tripId = path.match(/^\/trips\/([^/]+)$/)?.[1]
    if (tripId && selectedTrip?.id !== tripId) {
      frontendApi.getTrip(tripId).then((trip) => {
        setSelectedTrip(trip)
        setDetailPlanning(false)
        setBooking((current) => ({ ...current, tripName: trip.name, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, budget: trip.budget, currency: trip.currency, flight: null, hotel: null, places: [], otherExpenses: 0 }))
      }).catch((caught) => {
        notify(caught instanceof Error ? caught.message : 'Не удалось открыть поездку.')
        navigate('/trips', { replace: true })
      })
    }
  }, [location.pathname, navigate, selectedTrip?.id, user])

  // Re-fetch by trip id: the choice must survive a reload and never bleed into another trip.
  useEffect(() => {
    if (!selectedTrip?.id || !user) {
      setSavedFlights([])
      setSavedHotels([])
      setOffersError('')
      setOffersLoading(false)
      return
    }

    let cancelled = false
    const tripId = selectedTrip.id
    setSavedFlights([])
    setSavedHotels([])
    setOffersError('')
    setOffersLoading(true)
    setBooking((current) => ({ ...current, flight: null, hotel: null }))

    Promise.all([frontendApi.listSavedFlights(tripId), frontendApi.listSavedHotels(tripId)])
      .then(([flights, hotels]) => {
        if (cancelled) return
        setSavedFlights(flights)
        setSavedHotels(hotels)
        const preferredFlightId = sessionStorage.getItem(activeFlightKey(tripId))
        const preferredHotelId = sessionStorage.getItem(activeHotelKey(tripId))
        const preferredFlight = flights.find((item) => item.id === preferredFlightId) ?? flights[0]
        const preferredHotel = hotels.find((item) => item.id === preferredHotelId) ?? hotels[0]
        if (preferredFlight) sessionStorage.setItem(activeFlightKey(tripId), preferredFlight.id)
        else sessionStorage.removeItem(activeFlightKey(tripId))
        if (preferredHotel) sessionStorage.setItem(activeHotelKey(tripId), preferredHotel.id)
        else sessionStorage.removeItem(activeHotelKey(tripId))
        setBooking((current) => ({
          ...current,
          flight: preferredFlight ? flightFromSaved(preferredFlight) : null,
          hotel: preferredHotel ? hotelFromSaved(preferredHotel) : null,
        }))
      })
      .catch((caught: unknown) => {
        if (!cancelled) setOffersError(caught instanceof Error ? caught.message : 'Не удалось загрузить сохранённые предложения.')
      })
      .finally(() => { if (!cancelled) setOffersLoading(false) })

    return () => { cancelled = true }
  }, [selectedTrip?.id, user?.id])

  // Route places are loaded by trip id independently of which screen is open.
  // The actual records live in PostgreSQL, never in sessionStorage.
  useEffect(() => {
    if (!selectedTrip?.id || !user) {
      setRouteDays([])
      setRouteLoading(false)
      setRouteError('')
      setBooking((current) => ({ ...current, places: [] }))
      return
    }

    const tripId = selectedTrip.id
    let cancelled = false
    setRouteLoading(true)
    setRouteError('')
    setRouteDays([])
    setBooking((current) => ({ ...current, places: [] }))

    async function loadRoute() {
      const days = [...await frontendApi.listTripDays(tripId)].sort((a, b) => a.day_date.localeCompare(b.day_date))
      const rows = await Promise.all(days.map((day) => frontendApi.listDayPlaces(tripId, day.id)))
      if (cancelled || activeTripIdRef.current !== tripId) return
      setRouteDays(days)
      setBooking((current) => ({ ...current, places: flattenSavedPlaces(days, rows) }))
    }

    void loadRoute()
      .catch((caught: unknown) => {
        if (!cancelled) setRouteError(caught instanceof Error ? caught.message : 'Не удалось загрузить маршрут.')
      })
      .finally(() => { if (!cancelled) setRouteLoading(false) })

    return () => { cancelled = true }
  }, [selectedTrip?.id, selectedTrip?.startDate, selectedTrip?.endDate, user?.id])

  // All non-offer expenses are fetched from PostgreSQL, per selected trip.
  useEffect(() => {
    if (!selectedTrip?.id || !user) {
      setExpensesTripId(null)
      setSavedExpenses([])
      setExpensesLoading(false)
      setExpensesError('')
      return
    }
    let cancelled = false
    const tripId = selectedTrip.id
    setExpensesTripId(tripId)
    setSavedExpenses([])
    setExpensesLoading(true)
    setExpensesError('')
    void frontendApi.listTripExpenses(tripId)
      .then((items) => {
        if (!cancelled && activeTripIdRef.current === tripId) setSavedExpenses(items)
      })
      .catch((error: unknown) => {
        if (!cancelled) setExpensesError(error instanceof Error ? error.message : 'Не удалось загрузить расходы.')
      })
      .finally(() => { if (!cancelled) setExpensesLoading(false) })
    return () => { cancelled = true }
  }, [selectedTrip?.id, user?.id])

  const refreshExpenses = async (tripId: string) => {
    const items = await frontendApi.listTripExpenses(tripId)
    if (activeTripIdRef.current === tripId) setSavedExpenses(items)
  }

  const onCreateExpense = async (payload: CreateExpensePayload): Promise<void> => {
    if (!selectedTrip || expenseBusy) return
    const tripId = selectedTrip.id
    setExpenseBusy(true)
    setExpensesError('')
    try {
      const created = await frontendApi.createTripExpense(tripId, payload)
      if (activeTripIdRef.current === tripId) {
        setSavedExpenses((prev) => [created, ...prev])
        notify('Расход сохранён в PostgreSQL.')
      }
    } catch (error) {
      if (activeTripIdRef.current === tripId) setExpensesError(error instanceof Error ? error.message : 'Не удалось сохранить расход.')
      throw error
    } finally { setExpenseBusy(false) }
  }

  const onUpdateExpense = async (expenseId: string, payload: UpdateExpensePayload): Promise<void> => {
    if (!selectedTrip || expenseBusy) return
    const tripId = selectedTrip.id
    setExpenseBusy(true)
    setExpensesError('')
    try {
      const saved = await frontendApi.updateTripExpense(tripId, expenseId, payload)
      if (activeTripIdRef.current === tripId) setSavedExpenses((prev) => prev.map((item) => item.id === saved.id ? saved : item))
    } catch (error) {
      if (activeTripIdRef.current === tripId) setExpensesError(error instanceof Error ? error.message : 'Не удалось изменить расход.')
      throw error
    } finally { setExpenseBusy(false) }
  }

  const onDeleteExpense = async (expenseId: string): Promise<void> => {
    if (!selectedTrip || expenseBusy) return
    const tripId = selectedTrip.id
    setExpenseBusy(true)
    setExpensesError('')
    try {
      await frontendApi.deleteTripExpense(tripId, expenseId)
      if (activeTripIdRef.current === tripId) setSavedExpenses((prev) => prev.filter((item) => item.id !== expenseId))
    } catch (error) {
      if (activeTripIdRef.current === tripId) setExpensesError(error instanceof Error ? error.message : 'Не удалось удалить расход.')
      throw error
    } finally { setExpenseBusy(false) }
  }

  const onSavePlaceExpense = async (placeId: string, amount: number, note: string): Promise<void> => {
    if (!selectedTrip || expenseBusy) return
    const tripId = selectedTrip.id
    setExpenseBusy(true)
    setExpensesError('')
    try {
      const saved = await frontendApi.savePlaceExpense(tripId, placeId, amount.toFixed(2), note)
      if (activeTripIdRef.current === tripId) setSavedExpenses((prev) => [saved, ...prev.filter((item) => item.place_id !== placeId)])
    } catch (error) {
      if (activeTripIdRef.current === tripId) setExpensesError(error instanceof Error ? error.message : 'Не удалось сохранить стоимость места.')
      throw error
    } finally { setExpenseBusy(false) }
  }

  const budgetRecords = expensesTripId === selectedTrip?.id ? savedExpenses : EMPTY_EXPENSES
  const bookingWithExpenses = useMemo<BookingState>(
    () => applyTripExpenses(booking, budgetRecords), [booking, budgetRecords]
  )

  const onTogglePlace = async (place: NearbyPlace) => {
    if (!selectedTrip || routeBusy || routeLoading) return
    const tripId = selectedTrip.id
    if (!routeDays.length) { setRouteError('Дни поездки ещё не созданы.'); return }
    const existing = booking.places.find((item) => sameCatalogPlace(item, place))
    setRouteBusy(true)
    setRouteError('')
    try {
      if (existing?.savedId && existing.dayId) {
        await frontendApi.deleteDayPlace(tripId, existing.dayId, existing.savedId)
        if (activeTripIdRef.current !== tripId) return
        setBooking((current) => ({ ...current, places: current.places.filter((item) => item.savedId !== existing.savedId) }))
        setSavedExpenses((prev) => prev.filter((item) => item.place_id !== existing.savedId))
        notify(`${existing.title} удалено из маршрута.`)
      } else {
        const day = routeDays[0]
        const created = await frontendApi.createDayPlace(tripId, day.id, {
          name: place.title,
          address: place.address ?? null,
          note: place.note ?? null,
        })
        if (activeTripIdRef.current !== tripId) return
        const saved = { ...place, savedId: created.id, dayId: created.trip_day_id, day: 1 }
        setBooking((current) => ({ ...current, places: [...current.places, saved] }))
        notify(`${place.title} сохранено в день 1.`)
      }
    } catch (caught) {
      if (activeTripIdRef.current === tripId) setRouteError(caught instanceof Error ? caught.message : 'Не удалось изменить маршрут.')
    } finally { setRouteBusy(false) }
  }

  // Existing backend API has no "move place" operation, so transfer by
  // creating it in the target day and then deleting the source. If the second
  // request fails, compensate by removing the new copy. No optimistic updates.
  const onMovePlaceToDay = async (place: NearbyPlace, targetDay: number) => {
    if (!selectedTrip || routeBusy || routeLoading || !place.savedId || !place.dayId) return
    const tripId = selectedTrip.id
    const target = routeDays[targetDay - 1]
    if (!target || target.id === place.dayId) return
    setRouteBusy(true)
    setRouteError('')
    try {
      const attachedExpense = savedExpenses.find((expense) => expense.place_id === place.savedId)
      const created = await frontendApi.moveDayPlace(
        tripId, place.dayId, target.id, place.savedId,
        { name: place.title, address: place.address ?? null, note: place.note ?? null },
        attachedExpense ? {
          amount: attachedExpense.amount,
          note: attachedExpense.description.startsWith('Посещение: ') ? '' : attachedExpense.description,
        } : undefined,
      )
      if (activeTripIdRef.current !== tripId) return
      const transferred = created
      setBooking((current) => ({
        ...current,
        places: current.places.map((item) => item.savedId === place.savedId
          ? { ...item, savedId: transferred.id, id: transferred.id, dayId: target.id, day: targetDay }
          : item),
      }))
      await refreshExpenses(tripId)
      notify(`${place.title} перенесено в день ${targetDay}.`)
    } catch (caught) {
      if (activeTripIdRef.current === tripId) setRouteError('Не удалось перенести место. Обновите страницу для сверки с PostgreSQL. ' + (caught instanceof Error ? caught.message : ''))
    } finally { setRouteBusy(false) }
  }

  const onSaveFlight = async (offer: FlightSearchOffer) => {
    if (!selectedTrip) { notify('Сначала создайте или откройте поездку.'); return }
    if (offerBusy || offersLoading) return
    const tripId = selectedTrip.id
    const existing = savedFlights.find((item) => item.provider === offer.provider && item.provider_offer_id === offer.provider_offer_id)
    if (existing) {
      sessionStorage.setItem(activeFlightKey(tripId), existing.id)
      setBooking((current) => ({ ...current, flight: flightFromSaved(existing) }))
      return
    }
    setOfferBusy(true)
    setOffersError('')
    try {
      const saved = await frontendApi.createSavedFlight(tripId, searchOfferToSavedPayload(offer))
      if (activeTripIdRef.current !== tripId) return
      setSavedFlights((current) => [saved, ...current])
      sessionStorage.setItem(activeFlightKey(tripId), saved.id)
      setBooking((current) => ({ ...current, flight: flightFromSaved(saved) }))
      notify('Тестовый авиабилет сохранён в PostgreSQL.')
    } catch (caught) {
      if (activeTripIdRef.current === tripId) setOffersError(caught instanceof Error ? caught.message : 'Не удалось сохранить авиабилет.')
    } finally { setOfferBusy(false) }
  }

  const onSaveHotel = async (hotel: HotelSearchOffer) => {
    if (!selectedTrip) { notify('Сначала создайте или откройте поездку.'); return }
    if (offerBusy || offersLoading) return
    const existing = savedHotels.find((item) => item.provider === hotel.provider && item.provider_offer_id === hotel.provider_offer_id)
    if (existing) {
      sessionStorage.setItem(activeHotelKey(selectedTrip.id), existing.id)
      setBooking((current) => ({ ...current, hotel: hotelFromSaved(existing) }))
      return
    }
    setOfferBusy(true)
    setOffersError('')
    try {
      const saved = await frontendApi.createSavedHotel(selectedTrip.id, hotelSearchOfferToSavedPayload(hotel))
      if (activeTripIdRef.current !== saved.trip_id) return
      setSavedHotels((current) => [saved, ...current])
      sessionStorage.setItem(activeHotelKey(saved.trip_id), saved.id)
      setBooking((current) => ({ ...current, hotel: hotelFromSaved(saved) }))
      notify('Тестовый отель сохранён в PostgreSQL.')
    } catch (caught) {
      if (activeTripIdRef.current === selectedTrip.id) setOffersError(caught instanceof Error ? caught.message : 'Не удалось сохранить отель.')
    } finally { setOfferBusy(false) }
  }

  const onDeleteFlight = async (flightId: string) => {
    if (!selectedTrip || offerBusy) return
    setOfferBusy(true)
    setOffersError('')
    try {
      await frontendApi.deleteSavedFlight(selectedTrip.id, flightId)
      if (activeTripIdRef.current !== selectedTrip.id) return
      const remaining = savedFlights.filter((item) => item.id !== flightId)
      if (sessionStorage.getItem(activeFlightKey(selectedTrip.id)) === flightId) {
        if (remaining[0]) sessionStorage.setItem(activeFlightKey(selectedTrip.id), remaining[0].id)
        else sessionStorage.removeItem(activeFlightKey(selectedTrip.id))
      }
      setSavedFlights(remaining)
      setBooking((current) => ({
        ...current,
        flight: current.flight?.savedId === flightId ? (remaining[0] ? flightFromSaved(remaining[0]) : null) : current.flight,
      }))
      notify('Авиабилет удалён из поездки.')
    } catch (caught) {
      if (activeTripIdRef.current === selectedTrip.id) setOffersError(caught instanceof Error ? caught.message : 'Не удалось удалить авиабилет.')
    } finally { setOfferBusy(false) }
  }

  const onDeleteHotel = async (hotelId: string) => {
    if (!selectedTrip || offerBusy) return
    setOfferBusy(true)
    setOffersError('')
    try {
      await frontendApi.deleteSavedHotel(selectedTrip.id, hotelId)
      if (activeTripIdRef.current !== selectedTrip.id) return
      const remaining = savedHotels.filter((item) => item.id !== hotelId)
      if (sessionStorage.getItem(activeHotelKey(selectedTrip.id)) === hotelId) {
        if (remaining[0]) sessionStorage.setItem(activeHotelKey(selectedTrip.id), remaining[0].id)
        else sessionStorage.removeItem(activeHotelKey(selectedTrip.id))
      }
      setSavedHotels(remaining)
      setBooking((current) => ({
        ...current,
        hotel: current.hotel?.savedId === hotelId ? (remaining[0] ? hotelFromSaved(remaining[0]) : null) : current.hotel,
      }))
      notify('Отель удалён из поездки.')
    } catch (caught) {
      if (activeTripIdRef.current === selectedTrip.id) setOffersError(caught instanceof Error ? caught.message : 'Не удалось удалить отель.')
    } finally { setOfferBusy(false) }
  }

  // /flights and /hotels have no trip id in their route. Restore the last
  // active trip after F5, then fetch its offers from PostgreSQL normally.
  useEffect(() => {
    if (!user || selectedTrip) return
    if (!['/flights', '/hotels', '/places', '/budget'].includes(location.pathname)) return
    const id = sessionStorage.getItem('routea_active_trip_id')
    if (!id) return
    let cancelled = false
    frontendApi.getTrip(id)
      .then((trip) => {
        if (cancelled) return
        setSelectedTrip(trip)
        setBooking((current) => ({
          ...current,
          tripName: trip.name,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          budget: trip.budget,
          currency: trip.currency,
          flight: null,
          hotel: null,
          places: [],
          otherExpenses: 0,
        }))
      })
      .catch(() => {
        if (!cancelled) sessionStorage.removeItem('routea_active_trip_id')
      })
    return () => { cancelled = true }
  }, [user?.id, selectedTrip?.id, location.pathname])

  useEffect(() => {
    if (selectedTrip?.id) sessionStorage.setItem('routea_active_trip_id', selectedTrip.id)
  }, [selectedTrip?.id])

  const routeForNav: Record<NavKey, string> = {
    overview: '/', trips: '/trips', flights: '/flights', hotels: '/hotels', places: '/places', budget: '/budget', profile: '/profile', settings: '/settings', admin: '/admin',
  }

  const navigateTo = (key: NavKey) => {
    setActiveNav(key)
    setDetailPlanning(false)
    navigate(routeForNav[key])
  }

  const createTrip = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTripError('')
    try {
      const trip = await frontendApi.createTrip({ name: tripName, destination: booking.destination, startDate: booking.startDate, endDate: booking.endDate, budget: booking.budget })
      setModalOpen(false)
      setSelectedTrip(trip)
      setBooking((current) => ({ ...current, tripName: trip.name, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, budget: trip.budget, currency: trip.currency, flight: null, hotel: null, places: [], otherExpenses: 0 }))
      setTripsRefreshKey((value) => value + 1)
      setTripName('')
      navigateTo('flights')
      notify(`Поездка «${trip.name}» сохранена — найдём билеты`)
    } catch (caught) {
      setTripError(caught instanceof ApiError ? caught.message : 'Не удалось сохранить поездку.')
    }
  }

  const openTrip = (trip: TripRecord) => {
    const sameTrip = selectedTrip?.id === trip.id
    setSelectedTrip(trip)
    setDetailPlanning(false)
    // Do not discard already loaded offers when reopening the same trip.
    // Changing the trip id triggers the effect which reloads its own offers.
    setBooking((current) => ({
      ...current,
      tripName: trip.name,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      budget: trip.budget,
      currency: trip.currency,
      flight: sameTrip ? current.flight : null,
      hotel: sameTrip ? current.hotel : null,
      places: sameTrip ? current.places : [],
      otherExpenses: sameTrip ? current.otherExpenses : 0,
    }))
    navigate(`/trips/${trip.id}`)
  }

  const updateTrip = async (payload: UpdateTripPayload): Promise<TripRecord> => {
    if (!selectedTrip) throw new Error('Сначала откройте поездку.')
    const updatedTrip = await frontendApi.updateTrip(selectedTrip.id, payload)
    setSelectedTrip(updatedTrip)
    setBooking((current) => ({ ...current, tripName: updatedTrip.name, destination: updatedTrip.destination, startDate: updatedTrip.startDate, endDate: updatedTrip.endDate, budget: updatedTrip.budget, currency: updatedTrip.currency }))
    setTripsRefreshKey((value) => value + 1)
    notify('Изменения поездки сохранены.')
    return updatedTrip
  }

  const logout = () => {
    frontendApi.logout()
    setUser(null)
    setSelectedTrip(null)
    navigate('/login', { replace: true })
  }

  if (user === undefined) return <div className="app-loading"><span><Compass /></span><p>Открываем Routea…</p></div>
  if (!user) return <AuthPage initialMode={location.pathname === '/register' ? 'register' : 'login'} onModeChange={(mode) => navigate(`/${mode}`)} onAuthenticated={(authenticatedUser) => { setUser(authenticatedUser); navigate('/', { replace: true }) }} />

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span>ROUTEA</span>
        </div>

        <nav className="main-nav" aria-label="Главная навигация">
          <p className="eyebrow">Меню</p>
          {[...navItems, ...(user.role === 'ADMIN' ? [{ key: 'admin' as const, label: 'Админ', icon: ShieldCheck }] : [])].map((item) => (
            <button
              key={item.key}
              className={activeNav === item.key ? 'active' : ''}
              onClick={() => navigateTo(item.key)}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.key === 'trips' && <b>3</b>}
            </button>
          ))}
        </nav>

        <button className="create-button nav-create-button" onClick={() => { setTripError(''); setModalOpen(true) }}><Plus size={18} />Новая поездка</button>

        <div className="sidebar-spacer" />
        <div className="journey-note">
          <div className="postcard-art"><span>✦</span></div>
          <strong>Путешествие начинается с идеи</strong>
          <p>Сохраняйте места и собирайте свой идеальный маршрут.</p>
        </div>
        <nav className="secondary-nav" aria-label="Дополнительные разделы">
          <button className={activeNav === 'settings' ? 'active' : ''} aria-label="Настройки" title="Настройки" onClick={() => navigateTo('settings')}><Settings size={18} /></button>
        </nav>
        <div className="profile-mini">
          <button className={`avatar ${activeNav === 'profile' ? 'profile-active' : ''}`} aria-label="Открыть профиль" title="Профиль" aria-current={activeNav === 'profile' ? 'page' : undefined} onClick={() => navigateTo('profile')}><UserRound size={18} /></button>
        </div>
      </aside>

      <main>
        <div className={`content ${activeNav !== 'overview' ? 'feature-content' : 'overview-content'}`}>
          {activeNav === 'admin' && user.role === 'ADMIN' ? (
            <AdminPage currentUserId={user.id} />
          ) : activeNav === 'overview' ? <section className="routea-overview">
            <div className="overview-intro">
              <h1>Все детали поездки -<br />в одном маршруте</h1>
              <p className="overview-lead">Routea собирает планы, билеты, отели и расходы в одном месте — чтобы вы меньше переключались между сервисами и больше думали о самом путешествии.</p>
            </div>

            <div className="overview-photo" style={{ backgroundImage: `url(${amalfiCoast})` }} role="img" aria-label="Амальфитанское побережье Италии">
              <div className="overview-photo-caption"><small>ИДЕЯ ДЛЯ ПОЕЗДКИ</small><strong>Амальфитанское побережье</strong><span>Италия · море, городки и дорога вдоль берега</span></div>
            </div>

            <section className="overview-process">
              <div><p className="eyebrow">ПРОСТО НАЧАТЬ</p><h2>От идеи до путешествия</h2></div>
              <div className="overview-process-steps"><span><i>1</i><b>Создайте поездку</b><small>Город, даты и бюджет</small></span><span><i>2</i><b>Подберите варианты</b><small>Рейс и место проживания</small></span><span><i>3</i><b>Соберите маршрут</b><small>Места и планы по дням</small></span></div>
              <button className="overview-process-cta" onClick={() => { setTripError(''); setModalOpen(true) }}>Начать планирование <ArrowRight /></button>
            </section>
          </section> : activeNav === 'settings' ? (
            <SettingsPage user={user} onUserUpdate={setUser} />
          ) : activeNav === 'profile' ? (
            <ProfilePage user={user} onLogout={logout} />
          ) : activeNav === 'trips' ? (
            location.pathname.match(/^\/trips\/[^/]+$/) && selectedTrip ? (
              detailPlanning ? <TripWorkspace booking={bookingWithExpenses} setBooking={setBooking} tripDays={routeDays} routeLoading={routeLoading} routeError={routeError} routeBusy={routeBusy} onTogglePlace={onTogglePlace} onMovePlaceToDay={onMovePlaceToDay} tripId={selectedTrip?.id} savedExpenses={budgetRecords} expensesLoading={expensesLoading} expensesError={expensesError} expenseBusy={expenseBusy} onSavePlaceExpense={onSavePlaceExpense} onCreateExpense={onCreateExpense} onUpdateExpense={onUpdateExpense} onDeleteExpense={onDeleteExpense} initialSection="trips" onFindFlights={() => navigateTo('flights')} onFindHotels={() => navigateTo('hotels')} notify={notify} /> : <TripDetailsIntro trip={selectedTrip} booking={bookingWithExpenses} offersLoading={offersLoading || routeLoading || expensesLoading} offersError={[offersError, routeError, expensesError].filter(Boolean).join(' · ')} onBack={() => navigateTo('trips')} onContinue={() => setDetailPlanning(true)} onUpdate={updateTrip} />
            ) : <TripsPage refreshKey={tripsRefreshKey} onCreate={() => { setTripError(''); setModalOpen(true) }} onOpen={openTrip} />
          ) : activeNav === 'flights' ? (
            <FlightsView booking={booking} setBooking={setBooking} onContinue={() => navigateTo('hotels')} notify={notify} tripId={selectedTrip?.id} savedFlights={savedFlights} offersLoading={offersLoading} offersError={offersError} offerBusy={offerBusy} onSaveFlight={onSaveFlight} onSelectSavedFlight={(flight) => { if (selectedTrip) sessionStorage.setItem(activeFlightKey(selectedTrip.id), flight.id); setBooking((current) => ({ ...current, flight: flightFromSaved(flight) })) }} onDeleteSavedFlight={onDeleteFlight} />
          ) : activeNav === 'hotels' ? (
            <HotelsView booking={booking} setBooking={setBooking} onBack={() => navigateTo('flights')} onContinue={() => { setDetailPlanning(true); selectedTrip ? navigate(`/trips/${selectedTrip.id}`) : navigateTo('trips') }} notify={notify} tripId={selectedTrip?.id} savedHotels={savedHotels} offersLoading={offersLoading} offersError={offersError} offerBusy={offerBusy} onSaveHotel={onSaveHotel} onSelectSavedHotel={(hotel) => { if (selectedTrip) sessionStorage.setItem(activeHotelKey(selectedTrip.id), hotel.id); setBooking((current) => ({ ...current, hotel: hotelFromSaved(hotel) })) }} onDeleteSavedHotel={onDeleteHotel} />
          ) : (
            <TripWorkspace booking={bookingWithExpenses} setBooking={setBooking} tripDays={routeDays} routeLoading={routeLoading} routeError={routeError} routeBusy={routeBusy} onTogglePlace={onTogglePlace} onMovePlaceToDay={onMovePlaceToDay} tripId={selectedTrip?.id} savedExpenses={budgetRecords} expensesLoading={expensesLoading} expensesError={expensesError} expenseBusy={expenseBusy} onSavePlaceExpense={onSavePlaceExpense} onCreateExpense={onCreateExpense} onUpdateExpense={onUpdateExpense} onDeleteExpense={onDeleteExpense} initialSection={activeNav} onFindFlights={() => navigateTo('flights')} onFindHotels={() => navigateTo('hotels')} notify={notify} />
          )}
        </div>
      </main>

      {modalOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setModalOpen(false)}>
          <form className="modal" onSubmit={createTrip} onMouseDown={(e) => e.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setModalOpen(false)}><X /></button>
            <div className="modal-icon"><ShoppingBag /></div>
            <p className="eyebrow coral-text">Новое приключение</p>
            <h3>Куда отправимся?</h3>
            <label>Название поездки<input autoFocus required value={tripName} onChange={(e) => setTripName(e.target.value)} placeholder="Например, выходные в Казани" /></label>
            <div className="destination-field">
              <label htmlFor="trip-destination">Город или страна назначения</label>
              <div className="destination-autocomplete">
                <input
                  id="trip-destination"
                  required
                  value={booking.destination}
                  onFocus={() => setDestinationSuggestionsOpen(true)}
                  onBlur={() => window.setTimeout(() => setDestinationSuggestionsOpen(false), 120)}
                  onChange={(event) => {
                    setBooking({ ...booking, destination: event.target.value })
                    setDestinationSuggestionsOpen(true)
                  }}
                  placeholder="Начните вводить город"
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={destinationSuggestionsOpen && booking.destination.trim().length > 0}
                  aria-controls="destination-suggestions"
                />
                {destinationSuggestionsOpen && booking.destination.trim() && (
                  <div className="destination-suggestions" id="destination-suggestions" role="listbox">
                    {matchingDestinations.length > 0 ? matchingDestinations.map(({ city, country }) => (
                      <button
                        type="button"
                        role="option"
                        key={`${city}-${country}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setBooking({ ...booking, destination: `${city}, ${country}` })
                          setDestinationSuggestionsOpen(false)
                        }}
                      >
                        <MapPin />
                        <span><strong>{city}</strong><small>{country}</small></span>
                      </button>
                    )) : <p>Города не найдены</p>}
                  </div>
                )}
              </div>
            </div>
            <div className="form-row"><label>Дата начала<input type="date" required value={booking.startDate} onChange={(e) => setBooking({ ...booking, startDate: e.target.value })} /></label><label>Дата окончания<input type="date" required value={booking.endDate} min={booking.startDate} onChange={(e) => setBooking({ ...booking, endDate: e.target.value })} /></label></div>
            <label>Планируемый бюджет<div className="input-suffix"><input type="number" min="0" required value={booking.budget} onChange={(e) => setBooking({ ...booking, budget: Number(e.target.value) })} /><span>₽</span></div></label>
            {tripError && <div className="form-message error" role="alert">{tripError}</div>}
            <button className="submit-trip" type="submit">Создать и найти билеты <ArrowRight /></button>
          </form>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

export default App
