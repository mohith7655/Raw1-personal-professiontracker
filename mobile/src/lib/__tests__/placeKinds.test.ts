import { kindFromName, kindMenu, kindOfPlace } from '../placeKinds';
import type { Place, PlaceKind } from '../../types';

const place = (name: string, kind?: PlaceKind): Place => ({
  id: name,
  name,
  address: '',
  latitude: 0,
  longitude: 0,
  radius: 150,
  ...(kind ? { kind } : {}),
});

/**
 * The menu over the saved places. If this stopped holding, the Places list
 * would offer a chip that narrows to nothing, or lose a place that was never
 * given a kind.
 */
describe('the kinds menu', () => {
  it('counts each kind in the menu order, leaving off the ones with nothing under them', () => {
    const places = [place('Beach walk', 'outdoors'), place('Club Studio', 'gym'), place('Home', 'home'), place('Apartment gym', 'gym')];

    expect(kindMenu(places)).toEqual([
      { kind: 'home', count: 1 },
      { kind: 'gym', count: 2 },
      { kind: 'outdoors', count: 1 },
    ]);
  });

  it('puts a place nobody gave a kind under Other, so it is still on the menu', () => {
    const unsaid = place('3300 Via Dolce, Marina Del Rey');

    expect(kindOfPlace(unsaid)).toBe('other');
    expect(kindMenu([unsaid])).toEqual([{ kind: 'other', count: 1 }]);
  });
});

describe('the kind a name suggests', () => {
  it('reads the gym before the home it is in', () => {
    expect(kindFromName('Apartment gym')).toBe('gym');
    expect(kindFromName('Office gym')).toBe('gym');
  });

  it('knows a park from a restaurant', () => {
    expect(kindFromName('Beach walk')).toBe('outdoors');
    expect(kindFromName('Riverside park')).toBe('outdoors');
    expect(kindFromName('Corner restaurant')).toBe('food');
    expect(kindFromName('Home')).toBe('home');
  });

  it('says Other rather than guess at nothing', () => {
    expect(kindFromName('')).toBe('other');
    expect(kindFromName("Sam's")).toBe('other');
  });
});
