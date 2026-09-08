import { askAt, askTextAt, placeAsking } from '../askText';
import { actions, getState, unloadStore } from '../../store';
import { pendingPrompts } from '../prompts';

/**
 * A question raised at a place says which place.
 *
 * The same sentence can be hung on two fences — "How was the gym workout?" is
 * asked at the apartment gym and at the club — and neither the prompt nor the
 * record it became said which of them it was about. The place is half the
 * question, so it goes into the question.
 */
beforeEach(() => {
  unloadStore();
});

describe('naming the place in a question', () => {
  it('works the place in before the punctuation, not after it', () => {
    // Rather than "How was the gym workout? at Apartment gym", which reads as
    // a caption stuck on the end of a finished sentence.
    expect(askAt('How was the gym workout?', 'Apartment gym')).toBe(
      'How was the gym workout at Apartment gym?',
    );
  });

  it('leaves a question with no punctuation to end on', () => {
    expect(askAt('How was the gym workout', 'Apartment gym')).toBe(
      'How was the gym workout at Apartment gym',
    );
  });

  it('says nothing when there is no place', () => {
    expect(askAt('How did you sleep?')).toBe('How did you sleep?');
    expect(askAt('How did you sleep?', '   ')).toBe('How did you sleep?');
  });

  it('does not name a place the question already names', () => {
    // Somebody who wrote the name in themselves has answered this; the
    // alternative is being asked about the apartment gym at the apartment gym.
    expect(askAt('How was the Apartment gym workout?', 'Apartment gym')).toBe(
      'How was the Apartment gym workout?',
    );
    // Whatever case they wrote it in.
    expect(askAt('How was the apartment gym workout?', 'Apartment gym')).toBe(
      'How was the apartment gym workout?',
    );
  });
});

describe('the place a question is raised at', () => {
  const atTheGym = () => {
    const place = actions.addPlace('Apartment gym', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('How was the gym workout?', '20:00', 'task')!;
    actions.addTrigger(
      'Leaving Apartment gym',
      { kind: 'place', placeId: place.id, on: 'leave', after: 5 },
      [ask.id],
    );
    return { place, ask };
  };

  it('is read off the fence that raises it', () => {
    const { ask } = atTheGym();
    expect(placeAsking(getState(), ask.id)).toBe('Apartment gym');
  });

  it('is not read off the place a question is merely filed against', () => {
    // `ask.placeId` files a question against a place; it does not raise it
    // there. Filing is not asking — see `fenceOf`.
    const place = actions.addPlace('Apartment gym', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('How was the gym workout?', '20:00', 'task')!;
    actions.updateAsk(ask.id, { placeId: place.id });

    expect(placeAsking(getState(), ask.id)).toBeUndefined();
  });

  it('goes quiet when the place is deleted, rather than naming a ghost', () => {
    const { place, ask } = atTheGym();
    actions.removePlace(place.id);

    expect(placeAsking(getState(), ask.id)).toBeUndefined();
    expect(askTextAt(getState(), getState().asks.find((a) => a.id === ask.id)!)).toBe(
      'How was the gym workout?',
    );
  });

  it('follows the place being renamed, because it is read and not copied', () => {
    const { place, ask } = atTheGym();
    actions.updatePlace(place.id, { name: 'Club Studio' });

    const saved = getState().asks.find((a) => a.id === ask.id)!;
    expect(askTextAt(getState(), saved)).toBe('How was the gym workout at Club Studio?');
  });
});

describe('what the check-in actually asks', () => {
  it('names the place on the question it raises there', () => {
    const place = actions.addPlace('Apartment gym', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('How was the gym workout?', '07:00', 'task')!;
    actions.addTrigger(
      'Leaving Apartment gym',
      { kind: 'place', placeId: place.id, on: 'leave', after: 5 },
      [ask.id],
    );

    // Eight in the morning, so the question's own hour has come round.
    const raised = pendingPrompts(getState(), new Date('2026-09-08T08:00:00'));
    expect(raised.map((p) => p.question)).toContain('How was the gym workout at Apartment gym?');
  });

  it('leaves a question that no place raises exactly as written', () => {
    actions.addAsk('How did you sleep?', '07:00', 'sleep');

    const raised = pendingPrompts(getState(), new Date('2026-09-08T08:00:00'));
    expect(raised.map((p) => p.question)).toContain('How did you sleep?');
  });
});
