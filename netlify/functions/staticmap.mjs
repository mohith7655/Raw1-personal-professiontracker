/**
 * A map of a day, as an image.
 *
 * Google's Static Maps API, proxied for the same reason the geocoder is: the
 * key would otherwise have to be in the URL the app renders, and a URL in an
 * <Image> is a URL anyone can read off the wire.
 *
 * An image rather than a map component, which is the interesting choice here.
 * `react-native-maps` is a native module: it needs the key compiled into the
 * APK, a new dependency, a fresh build to appear at all, and it renders
 * nothing on the web. A PNG works on every platform the app already runs on,
 * costs no native surface, and a day's travel is not something you pan around
 * — it is something you glance at. When it needs to be interactive, that is
 * the moment to take the native dependency, not before.
 *
 * GET rather than POST, so the image can be the `src` of an <Image> directly.
 */

const ENDPOINT = 'https://maps.googleapis.com/maps/api/staticmap';

/** Google's own ceiling on the free tier without a premium plan. */
const MAX_SIZE = 640;

/** A transparent 1×1 PNG: what a map with nothing to draw looks like. */
const BLANK =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function blank() {
  return new Response(Buffer.from(BLANK, 'base64'), {
    status: 200,
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
  });
}

export default async (req) => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return blank();

  try {
    const asked = new URL(req.url);
    // "lat,lng|lat,lng|…" — the day's stops, in the order they happened.
    const points = (asked.searchParams.get('points') ?? '')
      .split('|')
      .map((pair) => pair.trim())
      .filter((pair) => /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(pair))
      .slice(0, 25);

    if (points.length === 0) return blank();

    const width = Math.min(MAX_SIZE, Number(asked.searchParams.get('w')) || 640);
    const height = Math.min(MAX_SIZE, Number(asked.searchParams.get('h')) || 320);
    const scale = asked.searchParams.get('scale') === '2' ? '2' : '1';

    const url = new URL(ENDPOINT);
    url.searchParams.set('key', key);
    url.searchParams.set('size', `${width}x${height}`);
    url.searchParams.set('scale', scale);
    url.searchParams.set('maptype', 'roadmap');

    // No centre and no zoom: with markers and a path present, Google frames
    // the picture around them, which is the right frame by definition.
    for (const [index, point] of points.entries()) {
      url.searchParams.append(
        'markers',
        `color:0x3b82f6|label:${index < 9 ? index + 1 : ''}|${point}`,
      );
    }
    if (points.length > 1) {
      url.searchParams.append('path', `color:0x3b82f6aa|weight:4|${points.join('|')}`);
    }

    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`staticmap ${res.status}`);

    return new Response(await res.arrayBuffer(), {
      status: 200,
      headers: {
        'Content-Type': res.headers.get('content-type') ?? 'image/png',
        // A day's stops do not change once the day is over, and change slowly
        // while it is running.
        'Cache-Control': 'public, max-age=900',
      },
    });
  } catch (err) {
    console.error('[staticmap]', err.message);
    return blank();
  }
};
