import { askedAlready, isKnown, placeToOffer, settledAt, trimTrail, type Ping } from '../discover';
import { actions, getState, unloadStore } from '../../store';

/**
 * Noticing that you have settled somewhere the journal does not know about.
 *
 * The geofences only watch places already saved, which is the wrong way round
 * for the thing worth asking: a place you have not saved is exactly the one
 * the app cannot recognise. This reads a trail of positions and decides
 * whether to interrupt somebody — so "twelve minutes in a café asks once, a
 * traffic jam never does" has to be answerable without a phone in a car.
 */
beforeEach(() => {
  unloadStore();
});

const NOW = 1_800_000_000_000;
const MIN = 60_000;

/** A trail that has not moved, one fix a minute for `n` minutes. */
const still = (n: number, lat = 51.5, lon = -0.1): Ping[] =>
  Array.from({ length: n }, (_, i) => ({ latitude: lat, longitude: lon, at: NOW - (n - 1 - i) * MIN }));

describe('settledAt', () => {
  it('finds a spot once the trail has stopped for long enough', () => {
    const spot = settledAt(still(12), NOW)!;
    // A centroid, so the coordinates are an average rather than one of the
    // fixes — they land a float's breadth off the points they came from.
    expect(spot.latitude).toBeCloseTo(51.5, 6);
    expect(spot.longitude).toBeCloseTo(-0.1, 6);
    expect(spot.since).toBe(NOW - 11 * MIN);
  });

  it('says nothing while it has not been still long enough yet', () => {
    expect(settledAt(still(4), NOW)).toBeNull();
  });

  it('needs more than a couple of fixes to judge by', () => {
    const sparse: Ping[] = [
      { latitude: 51.5, longitude: -0.1, at: NOW - 20 * MIN },
      { latitude: 51.5, longitude: -0.1, at: NOW },
    ];
    expect(settledAt(sparse, NOW)).toBeNull();
  });

  it('is not fooled by a stop that was followed by a drive', () => {
    // An hour parked, then somewhere else entirely and only just arrived.
    const trail = [
      ...still(20, 51.5, -0.1).map((p) => ({ ...p, at: p.at - 40 * MIN })),
      { latitude: 51.6, longitude: -0.2, at: NOW - MIN },
      { latitude: 51.6, longitude: -0.2, at: NOW },
    ];
    // Measured from the newest fix backwards: the question is whether you are
    // still *now*, not whether you were still at some point today.
    expect(settledAt(trail, NOW)).toBeNull();
  });

  it('knows a phone that was switched off from a person standing still', () => {
    const stale = still(12).map((p) => ({ ...p, at: p.at - 3 * 60 * MIN }));
    expect(settledAt(stale, NOW)).toBeNull();
  });

  it('allows a wander within the radius', () => {
    // Roughly 40m of drift, which is a building rather than a journey.
    const drifting = still(12).map((p, i) => ({ ...p, latitude: 51.5 + i * 0.00003 }));
    expect(settledAt(drifting, NOW)).not.toBeNull();
  });
});

describe('isKnown', () => {
  it('recognises a place already saved', () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    expect(isKnown(getState(), { latitude: 51.5, longitude: -0.1 })).toBe(true);
  });

  it('measures against the place’s own radius, which was set by hand', () => {
    // ~500m away, inside a generous fence.
    actions.addPlace('Campus', '', 51.5, -0.1, 800, 'work');
    expect(isKnown(getState(), { latitude: 51.5045, longitude: -0.1 })).toBe(true);
  });

  it('does not recognise somewhere else', () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    expect(isKnown(getState(), { latitude: 51.6, longitude: -0.2 })).toBe(false);
  });
});

describe('askedAlready', () => {
  const here = { latitude: 51.5, longitude: -0.1 };

  it('holds its tongue where the answer was already no', () => {
    // "Do you want to record this place" being no is not a thing that changes
    // minute to minute, and every fix from the same café would re-ask it.
    expect(askedAlready([{ ...here, at: NOW - 86_400_000 }], here, NOW)).toBe(true);
  });

  it('asks again after a fortnight, since tastes change', () => {
    expect(askedAlready([{ ...here, at: NOW - 20 * 86_400_000 }], here, NOW)).toBe(false);
  });

  it('does not let one refusal silence the next street', () => {
    expect(askedAlready([{ latitude: 51.6, longitude: -0.2, at: NOW }], here, NOW)).toBe(false);
  });
});

describe('trimTrail', () => {
  it('keeps enough of the trail to prove a dwell that has just matured', () => {
    const long = still(60);
    const kept = trimTrail(long, NOW);
    expect(kept.length).toBeLessThan(long.length);
    expect(settledAt(kept, NOW)).not.toBeNull();
  });
});

describe('placeToOffer', () => {
  it('offers somewhere new that you have settled at', () => {
    expect(placeToOffer(getState(), still(12), [], NOW)).not.toBeNull();
  });

  it('stays quiet at a place the journal already knows', () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    expect(placeToOffer(getState(), still(12), [], NOW)).toBeNull();
  });

  it('stays quiet where it has already been told no', () => {
    const no = [{ latitude: 51.5, longitude: -0.1, at: NOW - MIN }];
    expect(placeToOffer(getState(), still(12), no, NOW)).toBeNull();
  });

  it('stays quiet while you are still moving', () => {
    expect(placeToOffer(getState(), still(3), [], NOW)).toBeNull();
  });
});
