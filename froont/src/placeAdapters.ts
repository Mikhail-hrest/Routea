import type { NearbyPlace } from './TripPlanner'
import type { SavedPlace, TripDayRecord } from './services/frontendApi'

// The current places API stores route membership, but not OSM coordinates or expenses.
// A saved record is authoritative. Map coordinates can be reattached only if the
// current OpenStreetMap results identify the location unambiguously.
export function savedPlaceToNearby(record: SavedPlace, day: number): NearbyPlace {
  return {
    id: record.id,
    savedId: record.id,
    dayId: record.trip_day_id,
    title: record.name,
    category: 'Сохранённое место',
    distance: '—',
    note: record.note ?? '',
    address: record.address ?? undefined,
    day,
  }
}

export function flattenSavedPlaces(
  days: TripDayRecord[], rows: SavedPlace[][],
): NearbyPlace[] {
  if (rows.length !== days.length) throw new Error('Не удалось сопоставить места с днями поездки.')
  return rows.flatMap((places, index) =>
    [...places].sort((a, b) => a.position - b.position)
      .map((place) => savedPlaceToNearby(place, index + 1))
  )
}

function normalized(value: string) {
  return value.trim().toLocaleLowerCase('ru-RU').replace(/\s+/g, ' ')
}

// No stable OSM identifier exists in the DB schema yet. Only use the name+address
// fallback when the result is unique; never invent geographical coordinates.
export function matchingCatalogPlace(saved: NearbyPlace, catalog: NearbyPlace[]): NearbyPlace | undefined {
  const matches = catalog.filter((candidate) =>
    normalized(candidate.title) === normalized(saved.title) &&
    (!saved.address || (candidate.address && normalized(saved.address) === normalized(candidate.address)))
  )
  return matches.length === 1 ? matches[0] : undefined
}

export function sameCatalogPlace(a: NearbyPlace, b: NearbyPlace): boolean {
  if (a.savedId && b.savedId) return a.savedId === b.savedId
  if (a.id === b.id) return true
  // Used for highlighting an OSM search result that was restored from the DB.
  return normalized(a.title) === normalized(b.title) &&
    ((!a.address && !b.address) || (Boolean(a.address && b.address) && normalized(a.address ?? '') === normalized(b.address ?? '')))
}

export function enrichSavedPlace(saved: NearbyPlace, catalog: NearbyPlace[]): NearbyPlace {
  if (saved.lat !== undefined && saved.lon !== undefined) return saved
  const found = matchingCatalogPlace(saved, catalog)
  return found ? { ...saved, lat: found.lat, lon: found.lon, distance: found.distance, category: found.category } : saved
}
