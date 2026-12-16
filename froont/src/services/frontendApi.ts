const API_URL = import.meta.env?.VITE_API_URL ?? 'http://127.0.0.1:8000/api/v1'

// это то, какие поля приходят с API. поля немного разные но это норм, пусть будет так
type BackendUser = {
  id: string
  name: string
  email: string
  role: string
  is_blocked: boolean
  email_verified: boolean
  created_at: string
}

type BackendTokenResponse = {
  access_token: string
  token_type: string
  expires_in: number
}

type BackendRegisterResponse = {
  email: string
  verification_email_sent: boolean
}

type BackendError = {
  detail?: string | {msg?:string}[]
}

type BackendTrip = {
  id: string
  user_id: string
  title: string
  destination: string
  start_date: string
  end_date: string
  planned_budget: string
  currency: string
  created_at: string
  updated_at: string
}

export type User = {
  id: string
  name: string
  email: string
  createdAt: string
  role?: string
  isBlocked?: boolean
}

export type AdminUser = User & { role: string; isBlocked: boolean }

type StoredUser = User & { passwordHash: string }

export type TripRecord = {
  id: string
  ownerId: string
  name: string
  destination: string
  startDate: string
  endDate: string
  budget: number
  currency: string
  status: 'planned' | 'active' | 'completed'
  createdAt: string
}

export type TripDayRecord = {
  id: string
  trip_id: string
  day_date: string
}

// Already-existing FastAPI /trips/{trip_id}/days/{day_id}/places contract.
export type SavedPlace = {
  id: string
  trip_day_id: string
  name: string
  address: string | null
  planned_time: string | null
  note: string | null
  position: number
  created_at: string
  updated_at: string
}

export type CreatePlacePayload = {
  name: string
  address?: string | null
  note?: string | null
  planned_time?: string | null
}

// Saved offers are records returned by FastAPI (not search-provider results).
export type SavedFlight = {
  id: string
  trip_id: string
  provider: string
  provider_offer_id: string | null
  airline: string
  flight_number: string | null
  origin: string
  destination: string
  departure_at: string
  arrival_at: string
  passengers: number
  total_price: string
  currency: string
  booking_url: string | null
  quoted_at: string
  created_at: string
  updated_at: string
}

export type FlightSearchOffer = {
  provider: 'mock' | 'duffel'
  provider_offer_id: string
  airline: string
  flight_number: string | null
  origin: string
  destination: string
  departure_at: string
  arrival_at: string
  passengers: number
  total_price: string
  currency: string
  booking_url: null
  stops: number
  operating_carriers: string[]
  is_test_data: true
}

export type FlightSearchParams = {
  origin: string
  destination: string
  departure_date: string
  passengers: number
  cabin_class: 'economy' | 'premium_economy' | 'business' | 'first'
  max_results: number
  mock_currency: 'RUB' | 'EUR' | 'USD'
}

export type FlightSearchResult = {
  mode: 'mock' | 'duffel_sandbox'
  is_test_data: true
  warning: string
  offers: FlightSearchOffer[]
}

export type HotelSearchOffer = {
  provider: 'mock'
  provider_hotel_id: string
  provider_offer_id: string
  name: string
  address: string | null
  check_in: string
  check_out: string
  guests: number
  rooms: number
  nightly_price: string
  total_price: string
  currency: 'RUB' | 'EUR' | 'USD'
  booking_url: null
  amenities: string[]
  demo_rating: number
  is_test_data: true
}

export type HotelSearchParams = {
  city: string
  check_in: string
  check_out: string
  guests: number
  rooms: number
  max_results: number
  mock_currency: 'RUB' | 'EUR' | 'USD'
}

export type HotelSearchResult = {
  mode: 'mock'
  is_test_data: true
  warning: string
  offers: HotelSearchOffer[]
}

export type SavedHotel = {
  id: string
  trip_id: string
  provider: string
  provider_hotel_id: string | null
  provider_offer_id: string | null
  name: string
  address: string | null
  check_in: string
  check_out: string
  guests: number
  rooms: number
  nightly_price: string | null
  total_price: string
  currency: string
  booking_url: string | null
  quoted_at: string
  created_at: string
  updated_at: string
}

export type CreateFlightPayload = Pick<SavedFlight,
  'provider' | 'provider_offer_id' | 'airline' | 'flight_number' |
  'origin' | 'destination' | 'departure_at' | 'arrival_at' |
  'passengers' | 'total_price' | 'currency' | 'booking_url'>

export type CreateHotelPayload = Pick<SavedHotel,
  'provider' | 'provider_hotel_id' | 'provider_offer_id' | 'name' | 'address' |
  'check_in' | 'check_out' | 'guests' | 'rooms' |
  'nightly_price' | 'total_price' | 'currency' | 'booking_url'>

export type ExpenseCategoryCode = 'TRANSPORT' | 'ACCOMMODATION' | 'FOOD' | 'ENTERTAINMENT' | 'SHOPPING' | 'OTHER'

export type ExpenseRecord = {
  id: string
  trip_id: string
  place_id: string | null
  category_code: ExpenseCategoryCode
  description: string
  amount: string
  currency: string
  expense_date: string | null
  created_at: string
  updated_at: string
}

export type CreateExpensePayload = {
  category_code: ExpenseCategoryCode
  description: string
  amount: string
  expense_date?: string | null
}

export type UpdateExpensePayload = Partial<CreateExpensePayload>

export type CreateTripPayload = Pick<TripRecord, 'name' | 'destination' | 'startDate' | 'endDate' | 'budget'>
export type UpdateTripPayload = CreateTripPayload
export type UpdateProfilePayload = Pick<User, 'name' | 'email'>

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const KEYS = {
  users: 'routea_users',
  trips: 'routea_trips',
  token: 'routea_access_token',
  currentUserId: 'routea_current_user_id',
}

const delay = (ms = 180) => new Promise((resolve) => window.setTimeout(resolve, ms))

function readList<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]') as T[]
  } catch {
    return []
  }
}

function writeList<T>(key: string, value: T[]) {
  localStorage.setItem(key, JSON.stringify(value))
}

async function hashPassword(password: string) {
  const bytes = new TextEncoder().encode(password)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function encodeBase64Url(value: object) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(value))))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

function createDemoToken(user: User) {
  const now = Math.floor(Date.now() / 1000)
  return `${encodeBase64Url({ alg: 'HS256', typ: 'JWT' })}.${encodeBase64Url({ sub: user.id, email: user.email, iat: now, exp: now + 86400 })}.frontend-demo-signature`
}

function parseDemoToken(token: string) {
  try {
    const [headerPart, payloadPart, signature] = token.split('.')
    if (!headerPart || !payloadPart || signature !== 'frontend-demo-signature') return null
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
    const normalized = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const payload = JSON.parse(decodeURIComponent(escape(atob(normalized)))) as { sub?: string; exp?: number }
    if (!payload.sub || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

function publicUser(user: StoredUser): User {
  const { passwordHash: _passwordHash, ...safeUser } = user
  return safeUser
}

function requireUser(): StoredUser {
  const token = localStorage.getItem(KEYS.token)
  const userId = localStorage.getItem(KEYS.currentUserId)
  if (!token || !userId) throw new ApiError(401, 'Сессия истекла. Войдите снова.')
  const payload = parseDemoToken(token)
  if (!payload || payload.sub !== userId) throw new ApiError(401, 'Токен недействителен. Войдите снова.')
  const user = readList<StoredUser>(KEYS.users).find((item) => item.id === userId)
  if (!user) throw new ApiError(401, 'Пользователь не найден.')
  return user
}


async function refreshAccessToken(): Promise<string> {
  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
  if (!response.ok)
  {
    localStorage.removeItem(KEYS.token)
    localStorage.removeItem(KEYS.currentUserId)

    throw new ApiError(response.status,'Сессия завершилась. Войдите снова.')
  }

  const data = await response.json() as BackendTokenResponse
  localStorage.setItem(KEYS.token, data.access_token)
  return data.access_token
}

async function authFetch(
  url: string,
  options: RequestInit = {}): Promise<Response> {
    let token = localStorage.getItem(KEYS.token)
    if (!token)
    {
      throw new ApiError(401, 'Вы не авторизованы.')
    }

  const makeRequest = (accessToken: string) => {
      const headers = new Headers(options.headers)
      headers.set('Authorization', `Bearer ${accessToken}`)
      return fetch(url, {...options, headers})
  }
  let response = await makeRequest(token)
  if (response.status !== 401)
  {
    return response
  }
  token = await refreshAccessToken()
  response = await makeRequest(token)
  return response
}


async function savedOfferRequest<T>(url: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: object): Promise<T> {
  const response = await authFetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    let message = 'Не удалось сохранить данные поездки.'
    try {
      const error = await response.json() as BackendError
      if (typeof error.detail === 'string') message = error.detail
      else if (Array.isArray(error.detail)) {
        message = error.detail.map((item) => item.msg).filter(Boolean).join('; ') || message
      }
    } catch { /* Response may not have a JSON body. */ }
    if (response.status === 401) message = 'Сессия истекла. Войдите снова.'
    if (response.status === 404) message = 'Поездка или сохранённый вариант не найдены.'
    throw new ApiError(response.status, message)
  }
  if (response.status === 204) return undefined as T
  return await response.json() as T
}

function mapTrip(data: BackendTrip): TripRecord {
  return {
    id: data.id,
    ownerId: data.user_id,
    name: data.title,
    destination: data.destination,
    startDate: data.start_date,
    endDate: data.end_date,
    budget: Number(data.planned_budget),
    currency: data.currency,
    status: 'planned',
    createdAt: data.created_at,
  }
}


export const frontendApi = {
  //todo: CHANGED
  async register(
    payload: { name: string; email: string; password: string }
  ): Promise<{ verificationEmailSent: boolean }> {
    const name = payload.name.trim()
    const email = payload.email.trim().toLowerCase()
    const password = payload.password

    if (name.length < 2)
    {
      throw new ApiError(422, 'Имя должно быть не менее 2 символов.')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      {
        throw new ApiError(422, 'Введите корректный email.')
      }
    if (password.length < 8 ||
       !/[A-ZА-Я]/.test(password) ||
        !/[a-zа-я]/.test(password) ||
         !/\d/.test(password)) 
    {
      throw new ApiError(422, 
        'Пароль должен содержать минимум 8 символов, заглавную и строчную буквы и цифру.')
    }

    const response = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type' : 'application/json'
      },
      body: JSON.stringify({
        name, email, password
      })
    })
    const data = await response.json() as BackendRegisterResponse | BackendError

    if (!response.ok)
    {
      const errorData = data as BackendError
      let message = 'Не удалось зарегистрироваться.'

      if (typeof errorData.detail === 'string')
      {
        message = response.status === 409
          ? 'Аккаунт с таким email уже существует.'
          : errorData.detail
      } else if (Array.isArray(errorData.detail))
      {
        message = errorData.detail
                  .map((item) => item.msg)
                  .filter(Boolean)
                  .join(' ')
      }
      throw new ApiError(response.status, message)
    }

    return {
      verificationEmailSent: (data as BackendRegisterResponse).verification_email_sent,
    }
  },

  async verifyEmail(payload: { email: string; code: string }): Promise<void> {
    const response = await fetch(`${API_URL}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: payload.email.trim().toLowerCase(),
        code: payload.code,
      }),
    })

    if (!response.ok) {
      throw new ApiError(response.status, 'Код неверный или срок его действия истёк.')
    }
  },

  async resendVerification(email: string): Promise<void> {
    const response = await fetch(`${API_URL}/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    })

    if (!response.ok) {
      throw new ApiError(response.status, 'Не удалось отправить новый код. Попробуйте позже.')
    }
  },

  //todo: CHANGED
async login(payload: {email: string; password: string}): Promise<{ user: User; accessToken: string }> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-type' : 'application/json'
    },
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      password: payload.password
    })
  })
  const data = await response.json() as BackendTokenResponse | BackendError

  if (!response.ok)
  {
    const errorData = data as BackendError
    if (response.status === 403 && errorData.detail === 'EMAIL_NOT_VERIFIED') {
      throw new ApiError(403, 'EMAIL_NOT_VERIFIED')
    }
    let message = 'Неверный email или пароль.'
    if (typeof errorData.detail == 'string')
    {
        message = errorData.detail
    } 
    else if (Array.isArray(errorData.detail))
    {
        message = errorData.detail
          .map((item)=> item.msg)
          .filter(Boolean)
          .join(' ')
    }
    throw new ApiError(response.status, message)
  }
  const authData = data as BackendTokenResponse
  const accessToken = authData.access_token

  localStorage.setItem(KEYS.token, accessToken)
  const profileResponse = await fetch(`${API_URL}/users/me`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  })

  const profileData = await profileResponse.json() as BackendUser | BackendError

  if (!profileResponse.ok)
  {
    localStorage.removeItem(KEYS.token)
    throw new ApiError(profileResponse.status,
                      'Не удалось получить данные пользователя')
  }

  const backendUser = profileData as BackendUser
  const user: User = {
    id: backendUser.id,
    name: backendUser.name,
    email: backendUser.email,
    createdAt: backendUser.created_at,
    role: backendUser.role,
    isBlocked: backendUser.is_blocked,
  }
  localStorage.setItem(KEYS.currentUserId, user.id)
  return {
    user,
    accessToken
  }
},

  //todo: CHANGED
  async logout(): Promise<void> {
    const token = localStorage.getItem(KEYS.token)

    try {
      const response = await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: token
        ? {
          Authorization: `Bearer ${token}`
        } : {}
      })
      if (!response.ok && response.status !== 401)
      {
        throw new ApiError(response.status,'Не удалось завершить сессию.')
      } 
    } finally {
        localStorage.removeItem(KEYS.token)
        localStorage.removeItem(KEYS.currentUserId)
    }
  },

  getAccessToken() {
    return localStorage.getItem(KEYS.token)
  },


  //todo: CHANGED
  async getProfile(): Promise<User> {
    const response = await authFetch(`${API_URL}/users/me`)

    const data = await response.json() as BackendUser | BackendError

    if (!response.ok)
    {
      throw new ApiError(response.status, 'Не удалось получить данные пользователя.')
    }

    const backendUser = data as BackendUser
    return {
      id: backendUser.id,
      name: backendUser.name,
      email: backendUser.email,
      createdAt: backendUser.created_at,
      role: backendUser.role,
      isBlocked: backendUser.is_blocked,
    }
  },

  async updateProfile(payload: UpdateProfilePayload): Promise<User> {
    const name = payload.name.trim()
    const email = payload.email.trim().toLowerCase()
    if (name.length < 2) throw new ApiError(422, 'Имя должно содержать минимум 2 символа.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(422, 'Введите корректный email.')

    const response = await authFetch(`${API_URL}/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email }),
    })
    const data = await response.json() as BackendUser | BackendError
    if (!response.ok) {
      const detail = (data as BackendError).detail
      const message = typeof detail === 'string' ? detail : 'Не удалось сохранить профиль.'
      throw new ApiError(response.status, message)
    }

    const updated = data as BackendUser
    return { id: updated.id, name: updated.name, email: updated.email, createdAt: updated.created_at, role: updated.role, isBlocked: updated.is_blocked }
  },

  async listAdminUsers(): Promise<AdminUser[]> {
    const response = await authFetch(`${API_URL}/admin/users`)
    const data = await response.json() as BackendUser[] | BackendError
    if (!response.ok) {
      const detail = (data as BackendError).detail
      throw new ApiError(response.status, typeof detail === 'string' ? detail : 'Не удалось загрузить список пользователей.')
    }
    return (data as BackendUser[]).map((item) => ({
      id: item.id,
      name: item.name,
      email: item.email,
      createdAt: item.created_at,
      role: item.role,
      isBlocked: item.is_blocked,
    }))
  },

  async setAdminUserBlocked(userId: string, isBlocked: boolean): Promise<AdminUser> {
    const response = await authFetch(`${API_URL}/admin/users/${encodeURIComponent(userId)}/block`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_blocked: isBlocked }),
    })
    const data = await response.json() as BackendUser | BackendError
    if (!response.ok) {
      const detail = (data as BackendError).detail
      throw new ApiError(response.status, typeof detail === 'string' ? detail : 'Не удалось изменить статус учётной записи.')
    }
    const item = data as BackendUser
    return { id: item.id, name: item.name, email: item.email, createdAt: item.created_at, role: item.role, isBlocked: item.is_blocked }
  },

  
async listTrips(): Promise<TripRecord[]> {
  const response = await authFetch(`${API_URL}/trips`)

  if (!response.ok) {
    throw new ApiError(
      response.status,
      'Не удалось загрузить поездки.'
    )
  }

  const data = await response.json() as BackendTrip[]

  return data.map(mapTrip)
},

async createTrip(
  payload: CreateTripPayload
): Promise<TripRecord> {
  const name = payload.name.trim()
  const destination = payload.destination.trim()

  if (name.length < 2) {
    throw new ApiError(422, 'Укажите название поездки.')
  }

  if (destination.length < 2) {
    throw new ApiError(422, 'Укажите город или страну назначения.')
  }

  if (!payload.startDate || !payload.endDate) {
    throw new ApiError(422, 'Укажите даты поездки.')
  }

  if (payload.endDate < payload.startDate) {
    throw new ApiError(
      422,
      'Дата окончания не может быть раньше даты начала.'
    )
  }

  if (!Number.isFinite(payload.budget) || payload.budget <= 0) {
    throw new ApiError(422, 'Бюджет должен быть больше нуля.')
  }

  const response = await authFetch(`${API_URL}/trips`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: name,
      destination,
      start_date: payload.startDate,
      end_date: payload.endDate,
      planned_budget: payload.budget.toFixed(2),
      currency: 'RUB',
    }),
  })

  const data = await response.json() as BackendTrip | BackendError

  if (!response.ok) {
    const errorData = data as BackendError
    const detail = errorData.detail

    const message =
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail.map((item) => item.msg).filter(Boolean).join(' ')
          : 'Не удалось создать поездку.'

    throw new ApiError(response.status, message)
  }

  return mapTrip(data as BackendTrip)
},

async getTrip(id: string): Promise<TripRecord> {
  const response = await authFetch(
    `${API_URL}/trips/${encodeURIComponent(id)}`
  )

  if (!response.ok) {
    throw new ApiError(
      response.status,
      response.status === 404
        ? 'Поездка не найдена.'
        : 'Не удалось загрузить поездку.'
    )
  }

  const data = await response.json() as BackendTrip

  return mapTrip(data)
},

async updateTrip(id: string, payload: UpdateTripPayload): Promise<TripRecord> {
  const name = payload.name.trim()
  const destination = payload.destination.trim()
  if (name.length < 2) throw new ApiError(422, 'Название поездки должно содержать минимум 2 символа.')
  if (destination.length < 2) throw new ApiError(422, 'Укажите город или страну назначения.')
  if (!payload.startDate || !payload.endDate || payload.endDate < payload.startDate) {
    throw new ApiError(422, 'Проверьте даты поездки.')
  }
  if (!Number.isFinite(payload.budget) || payload.budget <= 0) {
    throw new ApiError(422, 'Бюджет должен быть больше нуля.')
  }

  const response = await authFetch(`${API_URL}/trips/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: name,
      destination,
      start_date: payload.startDate,
      end_date: payload.endDate,
      planned_budget: payload.budget.toFixed(2),
    }),
  })
  const data = await response.json() as BackendTrip | BackendError
  if (!response.ok) {
    const detail = (data as BackendError).detail
    const message = typeof detail === 'string' ? detail : 'Не удалось сохранить поездку.'
    throw new ApiError(response.status, message)
  }
  return mapTrip(data as BackendTrip)
},
async searchFlights(params: FlightSearchParams): Promise<FlightSearchResult> {
  const query = new URLSearchParams({
    origin: params.origin,
    destination: params.destination,
    departure_date: params.departure_date,
    passengers: String(params.passengers),
    cabin_class: params.cabin_class,
    max_results: String(params.max_results),
    mock_currency: params.mock_currency,
  })
  return savedOfferRequest<FlightSearchResult>(`${API_URL}/search/flights?${query}`, 'GET')
},

async listSavedFlights(tripId: string): Promise<SavedFlight[]> {
  return savedOfferRequest<SavedFlight[]>(`${API_URL}/trips/${encodeURIComponent(tripId)}/flights`, 'GET')
},

async createSavedFlight(tripId: string, payload: CreateFlightPayload): Promise<SavedFlight> {
  return savedOfferRequest<SavedFlight>(`${API_URL}/trips/${encodeURIComponent(tripId)}/flights`, 'POST', payload)
},

async deleteSavedFlight(tripId: string, flightId: string): Promise<void> {
  return savedOfferRequest<void>(`${API_URL}/trips/${encodeURIComponent(tripId)}/flights/${encodeURIComponent(flightId)}`, 'DELETE')
},

async searchHotels(params: HotelSearchParams): Promise<HotelSearchResult> {
  const query = new URLSearchParams({
    city: params.city,
    check_in: params.check_in,
    check_out: params.check_out,
    guests: String(params.guests),
    rooms: String(params.rooms),
    max_results: String(params.max_results),
    mock_currency: params.mock_currency,
  })
  return savedOfferRequest<HotelSearchResult>(`${API_URL}/search/hotels?${query}`, 'GET')
},

async listSavedHotels(tripId: string): Promise<SavedHotel[]> {
  return savedOfferRequest<SavedHotel[]>(`${API_URL}/trips/${encodeURIComponent(tripId)}/hotels`, 'GET')
},

async createSavedHotel(tripId: string, payload: CreateHotelPayload): Promise<SavedHotel> {
  return savedOfferRequest<SavedHotel>(`${API_URL}/trips/${encodeURIComponent(tripId)}/hotels`, 'POST', payload)
},

async deleteSavedHotel(tripId: string, hotelId: string): Promise<void> {
  return savedOfferRequest<void>(`${API_URL}/trips/${encodeURIComponent(tripId)}/hotels/${encodeURIComponent(hotelId)}`, 'DELETE')
},

async listDayPlaces(tripId: string, dayId: string): Promise<SavedPlace[]> {
  return savedOfferRequest<SavedPlace[]>(
    `${API_URL}/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places`, 'GET'
  )
},

async createDayPlace(tripId: string, dayId: string, payload: CreatePlacePayload): Promise<SavedPlace> {
  return savedOfferRequest<SavedPlace>(
    `${API_URL}/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places`, 'POST', payload
  )
},

async deleteDayPlace(tripId: string, dayId: string, placeId: string): Promise<void> {
  return savedOfferRequest<void>(
    `${API_URL}/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places/${encodeURIComponent(placeId)}`, 'DELETE'
  )
},

// The current API cannot change trip_day_id via PATCH. Transfer creates the
// target (and its cost, if present), then deletes the source. It compensates
// by deleting the target when any intermediate step fails.
// A future backend endpoint should make this a single atomic transaction.
async moveDayPlace(
  tripId: string,
  fromDayId: string,
  toDayId: string,
  placeId: string,
  payload: CreatePlacePayload,
  attachedExpense?: { amount: string; note: string },
): Promise<SavedPlace> {
  const created = await this.createDayPlace(tripId, toDayId, payload)
  try {
    if (attachedExpense) await this.savePlaceExpense(tripId, created.id, attachedExpense.amount, attachedExpense.note)
    await this.deleteDayPlace(tripId, fromDayId, placeId)
  } catch (caught) {
    try { await this.deleteDayPlace(tripId, toDayId, created.id) }
    catch { /* A reload reconciles possible partial failures with the server. */ }
    throw caught
  }
  return created
},

async listTripExpenses(tripId: string): Promise<ExpenseRecord[]> {
  return savedOfferRequest<ExpenseRecord[]>(`${API_URL}/trips/${encodeURIComponent(tripId)}/expenses`, 'GET')
},

async createTripExpense(tripId: string, payload: CreateExpensePayload): Promise<ExpenseRecord> {
  return savedOfferRequest<ExpenseRecord>(`${API_URL}/trips/${encodeURIComponent(tripId)}/expenses`, 'POST', payload)
},

async updateTripExpense(tripId: string, expenseId: string, payload: UpdateExpensePayload): Promise<ExpenseRecord> {
  return savedOfferRequest<ExpenseRecord>(`${API_URL}/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}`, 'PATCH', payload)
},

async deleteTripExpense(tripId: string, expenseId: string): Promise<void> {
  return savedOfferRequest<void>(`${API_URL}/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}`, 'DELETE')
},

async savePlaceExpense(tripId: string, placeId: string, amount: string, note: string): Promise<ExpenseRecord> {
  return savedOfferRequest<ExpenseRecord>(`${API_URL}/trips/${encodeURIComponent(tripId)}/places/${encodeURIComponent(placeId)}/expense`, 'PUT', { amount, note })
},

async listTripDays(tripId: string): Promise<TripDayRecord[]> {
  const response = await authFetch(
    `${API_URL}/trips/${encodeURIComponent(tripId)}/days`
  )

  if (!response.ok) {
    throw new ApiError(
      response.status,
      'Не удалось загрузить дни поездки.'
    )
  }

  return await response.json() as TripDayRecord[]
},

}
