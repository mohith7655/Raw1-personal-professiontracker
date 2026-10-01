/**
 * Where a browser is, for an entry's Current location.
 *
 * A browser holds no geofence, but it can give one fix — and without this the
 * web build offered no Current location at all, and no "Use where I am now"
 * on a new place. If it broke, both would vanish from the web again, or a
 * refused permission would leave the chip spinning for good.
 */

type Geo = Pick<Geolocation, 'getCurrentPosition'>;
type Web = typeof import('../index');

/**
 * The browser half, by its own file — the test runner would otherwise pick the
 * phone's `index.native.ts`, as Metro does on a phone — loaded after the
 * browser's geolocation is in place, as it is on a real page.
 */
const webWith = (geo: Geo | undefined): Web => {
  Object.defineProperty(globalThis.navigator, 'geolocation', { value: geo, configurable: true });
  let web: Web | undefined;
  jest.isolateModules(() => {
    web = require('../index.ts');
  });
  return web!;
};

afterEach(() => {
  Object.defineProperty(globalThis.navigator, 'geolocation', { value: undefined, configurable: true });
});

describe('a fix from the browser', () => {
  it('hands back where the browser says it is', async () => {
    const web = webWith({
      getCurrentPosition: (ok) =>
        ok({ coords: { latitude: 12.97, longitude: 77.59 } } as GeolocationPosition),
    });

    expect(web.CAN_LOCATE).toBe(true);
    await expect(web.hereNow()).resolves.toEqual({ latitude: 12.97, longitude: 77.59 });
  });

  it('comes back empty when the browser is refused, rather than waiting forever', async () => {
    const web = webWith({
      getCurrentPosition: (_ok, fail) => fail?.({ code: 1 } as GeolocationPositionError),
    });

    await expect(web.hereNow()).resolves.toBeNull();
  });

  it('offers no Current location where the browser has no geolocation', async () => {
    const web = webWith(undefined);

    expect(web.CAN_LOCATE).toBe(false);
    await expect(web.hereNow()).resolves.toBeNull();
  });
});
