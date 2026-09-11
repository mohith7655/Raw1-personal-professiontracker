import { fenceStrayPlaces } from '../asks';
import { actions, applyPulled, getState, unloadStore } from '../../store';

/**
 * Repairing a question filed at a place that nothing ever raised.
 *
 * Answering "At a place" used to stamp the question with the place and build
 * no fence, so the question was filed at the gym, drawn at the gym with the
 * gym's name in its row, and never once asked there. The form builds both
 * halves now; this is the pass that finds the questions written before it did.
 *
 * The line it has to hold is between that damage and the second shape
 * `asksAtPlace` describes — a question filed at a place and deliberately asked
 * by the clock — which is a working question and must be left alone.
 */
beforeEach(() => {
  unloadStore();
});

const gym = () => actions.addPlace('Club Studio', '', 51.5, -0.1, 150, 'gym');

/** A question the old form left filed at a place with nothing raising it. */
const stranded = (place: string) => {
  const ask = actions.addAsk('How was your workout?', '20:00', 'idea')!;
  actions.updateAsk(ask.id, { placeId: place });
  return ask;
};

describe('fenceStrayPlaces', () => {
  it('builds the fence the filing always implied', () => {
    const place = gym();
    const ask = stranded(place.id);

    const [fence, ...rest] = fenceStrayPlaces(getState());
    expect(rest).toEqual([]);
    expect(fence.when).toEqual({ kind: 'place', placeId: place.id, on: 'arrive', after: 0 });
    expect(fence.askIds).toEqual([ask.id]);
    expect(fence.enabled).toBe(true);
    // Named the way the form names the same crossing — see `defaultLabel`.
    expect(fence.label).toBe('Arriving at Club Studio');
  });

  it('carries every stranded question at one place on a single fence', () => {
    const place = gym();
    const first = stranded(place.id);
    const second = stranded(place.id);

    // Two questions are two questions raised by one arrival, not two identical
    // fences for the phone to watch.
    const built = fenceStrayPlaces(getState());
    expect(built).toHaveLength(1);
    expect(built[0].askIds.sort()).toEqual([first.id, second.id].sort());
  });

  it('leaves a question alone once a fence already watches it', () => {
    const place = gym();
    const ask = stranded(place.id);
    actions.addTrigger(
      'Leaving Club Studio',
      { kind: 'place', placeId: place.id, on: 'leave', after: 10 },
      [ask.id],
      {},
    );

    // Already raised there, and on the crossing its owner picked. A second
    // fence would ask the same question twice a visit.
    expect(fenceStrayPlaces(getState())).toEqual(getState().triggers);
  });

  it('leaves a question filed at a place but asked at an hour of its own', () => {
    const place = gym();
    const ask = actions.addAsk('How was your workout?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { placeId: place.id });

    // The second shape `asksAtPlace` describes: filed at the gym, asked at
    // nine. Nothing is broken about it, so nothing is done to it.
    expect(fenceStrayPlaces(getState())).toEqual([]);
  });

  it('leaves a question a routine already raises', () => {
    const place = gym();
    const meals = actions.addRoutine('Meals')!;
    const ask = stranded(place.id);
    actions.setAskRaising(ask.id, { routineId: meals.id });

    // Something already asks it. A fence on top would be a second way to fire
    // that nobody asked for.
    expect(fenceStrayPlaces(getState())).toEqual([]);
  });

  it('leaves a question one of a routine’s blocks already raises', () => {
    const place = gym();
    const meals = actions.addRoutine('Meals')!;
    const lunch = actions.addBreakSlot('12:00', 0, 'Lunch', meals.id, 'break')!;
    const ask = stranded(place.id);
    actions.setAskOnRoutineBlocks(ask.id, meals.id, [lunch.id]);

    expect(fenceStrayPlaces(getState())).toEqual([]);
  });

  it('leaves a question hung on a trigger of any other kind', () => {
    const place = gym();
    const ask = stranded(place.id);
    actions.addTrigger('At 07:00', { kind: 'time', time: '07:00' }, [ask.id], {});

    expect(fenceStrayPlaces(getState())).toHaveLength(1);
  });

  it('builds nothing for a place that has been deleted out from under it', () => {
    const place = gym();
    const ask = stranded(place.id);
    actions.removePlace(place.id);

    // A fence with no coordinates can never fire, so there is nothing useful
    // to build. The question keeps its dangling id and its clock.
    expect(getState().asks.find((a) => a.id === ask.id)?.placeId).toBe(place.id);
    expect(fenceStrayPlaces(getState())).toEqual([]);
  });

  it('runs on load, so an existing journal is repaired without being touched', () => {
    const place = gym();
    const ask = stranded(place.id);

    // What every launch does, and what a pull from the cloud does.
    applyPulled(getState());

    const fence = getState().triggers.find((t) => t.askIds.includes(ask.id));
    expect(fence?.when).toMatchObject({ kind: 'place', placeId: place.id, on: 'arrive' });
  });

  it('repairs the same journal only once', () => {
    const place = gym();
    stranded(place.id);

    applyPulled(getState());
    const after = getState().triggers;
    applyPulled(getState());

    // The second pass finds the question already fenced and adds nothing.
    expect(getState().triggers).toEqual(after);
  });
});
