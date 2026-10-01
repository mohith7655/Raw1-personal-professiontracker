import { PLACE_FALLBACK, PLACE_KINDS, type Place, type PlaceKind } from '../types';

/**
 * What sort of place a saved place is, and how a list of them is sorted by it.
 *
 * The kinds are the menu over the Triggers screen's places: twenty saved
 * places is a list you scan, and the same twenty behind a house, a dumbbell
 * and a tree is one you pick from.
 */

/** A place's kind, or Other until somebody says. */
export const kindOfPlace = (place: Place): PlaceKind => place.kind ?? PLACE_FALLBACK;

/**
 * The kinds a list of places falls under, in the menu's order, each with how
 * many. A kind with nothing under it is left off: a chip that narrows the list
 * to nothing is a door into an empty room.
 */
export function kindMenu(places: Place[]): { kind: PlaceKind; count: number }[] {
  return PLACE_KINDS.map((kind) => ({
    kind,
    count: places.filter((place) => kindOfPlace(place) === kind).length,
  })).filter((row) => row.count > 0);
}

/**
 * What sort of place a name suggests.
 *
 * A guess, and only ever offered as one: the icon beside a Google import that
 * names "Juhu Beach" and says nothing else, and the kind a new place starts on
 * while it is being named. Never run over a saved place's address — "100 Park
 * Ave" is not a park.
 *
 * The gym before home and work, because "Apartment gym" and "Office gym" are
 * gyms, where a home gym's home is only where the gym is.
 */
export function kindFromName(name: string): PlaceKind {
  const word = name.toLowerCase();
  if (/\b(gym|fitness|climb|pool|court|pitch|yoga)\b/.test(word)) return 'gym';
  if (/\b(home|flat|house|apartment)\b/.test(word)) return 'home';
  if (/\b(work|office|desk|studio)\b/.test(word)) return 'work';
  if (/\b(cafe|café|coffee|restaurant|canteen|kitchen|bakery|bar)\b/.test(word)) return 'food';
  if (/\b(park|beach|trail|woods|garden|lake|hill)\b/.test(word)) return 'outdoors';
  if (/\b(mall|market|store|shop|pharmacy|bank)\b/.test(word)) return 'errand';
  return PLACE_FALLBACK;
}
