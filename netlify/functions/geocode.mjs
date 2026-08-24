/**
 * Places, by name or by coordinate — Google's Geocoding API, proxied.
 *
 * Proxied rather than called from the app for one reason: the key. Anything
 * the client can send, the client can leak, and a Maps key with billing behind
 * it is worth stealing. It lives here, in the function's environment, and the
 * app never sees it.
 *
 * Two directions on one endpoint, because they are the same call to Google and
 * the same shape coming back:
 *
 * - `{ query }`  — what was typed → the places it could mean.
 * - `{ lat, lng }` — where the phone is → what that place is called.
 *
 * The second is the one the platform geocoder is worst at and the one a travel
 * log needs: a visit recorded as 51.5072,-0.1276 is a number, not a place.
 */

const ENDPOINT = 'https://maps.googleapis.com/maps/api/geocode/json';

/** Google returns every hit it has; a picker needs a shortlist. */
const MAX_RESULTS = 5;

function quiet(extra = {}) {
  return Response.json({ ok: false, places: [], ...extra });
}

export default async (req) => {
  if (req.method !== 'POST') return quiet();

  const key = process.env.GOOGLE_MAPS_API_KEY;
  // Not an error: the app falls back to the platform geocoder, which needs no
  // key at all. An unset key means "this deployment has no Google", not "this
  // request failed".
  if (!key) return quiet({ reason: 'unconfigured' });

  try {
    const body = await req.json();
    const url = new URL(ENDPOINT);
    url.searchParams.set('key', key);

    if (typeof body.query === 'string' && body.query.trim().length >= 3) {
      url.searchParams.set('address', body.query.trim().slice(0, 200));
    } else if (Number.isFinite(body.lat) && Number.isFinite(body.lng)) {
      url.searchParams.set('latlng', `${body.lat},${body.lng}`);
    } else {
      return quiet({ reason: 'nothing to look up' });
    }

    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`geocode ${res.status}`);

    const out = await res.json();
    // ZERO_RESULTS is a real answer, not a failure — the caller shows "nothing
    // found" rather than "something went wrong".
    if (out.status === 'ZERO_RESULTS') return Response.json({ ok: true, places: [] });
    if (out.status !== 'OK') throw new Error(`geocode ${out.status}: ${out.error_message ?? ''}`);

    const places = (out.results ?? []).slice(0, MAX_RESULTS).map((hit) => ({
      address: hit.formatted_address,
      latitude: hit.geometry?.location?.lat,
      longitude: hit.geometry?.location?.lng,
    }));

    return Response.json({ ok: true, places: places.filter((p) => p.latitude && p.longitude) });
  } catch (err) {
    console.error('[geocode]', err.message);
    return quiet();
  }
};
