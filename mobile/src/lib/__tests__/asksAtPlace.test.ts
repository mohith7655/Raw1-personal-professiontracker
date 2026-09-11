import { asksAtPlace } from '../asks';
import { actions, getState, unloadStore } from '../../store';

/**
 * Which questions a place raises.
 *
 * Two ways for a question to belong to one, decided in two different places
 * and neither a subset of the other: it can be assigned to the place outright
 * — `Ask.placeId`, set on the question — or hung on a fence that watches it,
 * which is a trigger naming both. A count reading only one of them would be
 * wrong about most of the places anybody actually sets up.
 */
beforeEach(() => {
  unloadStore();
});

const gym = () => actions.addPlace('Club Studio', '', 51.5, -0.1, 150, 'gym');

describe('asksAtPlace', () => {
  it('counts a question assigned to the place', () => {
    const place = gym();
    const ask = actions.addAsk('Did you go to the gym?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, { placeId: place.id });

    expect(asksAtPlace(getState(), place.id)).toEqual([ask.id]);
  });

  it('counts a question hung on a fence that watches the place', () => {
    const place = gym();
    const ask = actions.addAsk('How was the workout?', '20:00', 'idea')!;
    actions.addTrigger(
      '10 min after leaving Club Studio',
      { kind: 'place', placeId: place.id, on: 'leave', after: 10 },
      [ask.id],
      {},
    );

    // Never assigned to the place, and still raised by it.
    expect(getState().asks[0].placeId).toBeUndefined();
    expect(asksAtPlace(getState(), place.id)).toEqual([ask.id]);
  });

  it('counts a question that arrived both ways only once', () => {
    const place = gym();
    const ask = actions.addAsk('How was the workout?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, { placeId: place.id });
    actions.addTrigger(
      'on arriving',
      { kind: 'place', placeId: place.id, on: 'arrive', after: 0 },
      [ask.id],
      {},
    );

    // One question. Counted twice, the row would promise more than it opens.
    expect(asksAtPlace(getState(), place.id)).toEqual([ask.id]);
  });

  it('leaves out a question the trigger kept the id of after it was deleted', () => {
    const place = gym();
    const ask = actions.addAsk('How was the workout?', '20:00', 'idea')!;
    actions.addTrigger(
      'on arriving',
      { kind: 'place', placeId: place.id, on: 'arrive', after: 0 },
      [ask.id],
      {},
    );

    actions.removeAsk(ask.id);

    // A count is a promise there is something there to open.
    expect(asksAtPlace(getState(), place.id)).toEqual([]);
  });

  it('keeps one place’s questions off another’s row', () => {
    const club = gym();
    const beach = actions.addPlace('Beach walk', '', 51.4, -0.2, 150, 'gym');
    const ask = actions.addAsk('Did you go to the gym?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, { placeId: club.id });

    expect(asksAtPlace(getState(), beach.id)).toEqual([]);
  });

  it('says nothing at all for a place nothing is hung on', () => {
    expect(asksAtPlace(getState(), gym().id)).toEqual([]);
  });
});
