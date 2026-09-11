import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SpeakDialScreen } from '../SpeakDialScreen';
import { actions, getState, unloadStore } from '../../store';
import { dialSeats, ringSeats, seatTemplate, templateSeatKey } from '../../types';

beforeEach(() => {
  unloadStore();
});

const open = () => render(<SpeakDialScreen onBack={() => {}} />);

/**
 * The seven seats the app ships are its kinds, not anybody's vocabulary.
 *
 * "Mood" is the app's word for a feeling and "Person" its word for who you
 * saw, and the dial is three words under a thumb — they should be the three
 * the reader would have chosen. Renaming keeps the kind behind the word; a
 * made seat is a route into one of those kinds under a name and a filing of
 * the user's own.
 */
describe('naming the seats', () => {
  it('offers a way in on every seat, and a way to make one', async () => {
    await open();

    expect(screen.getByLabelText('Edit Mood')).toBeOnTheScreen();
    expect(screen.getByLabelText('Edit Custom')).toBeOnTheScreen();
    expect(screen.getByLabelText('Make a new seat')).toBeOnTheScreen();
  });

  it('renames a seat without touching what it files', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Edit Mood'));
    await fireEvent.changeText(screen.getByLabelText('What the seat is called'), 'Feeling');
    await fireEvent.press(screen.getByLabelText('Save the seat'));

    expect(getState().dial.labels.emotion).toBe('Feeling');
    expect(screen.getByLabelText(/^Feeling, seat/)).toBeOnTheScreen();
    // The kind is the reason the seat exists; only the word was up for debate.
    expect(getState().dial.basics).toContain('emotion');
  });

  it('will not put two seats under one word', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Edit Mood'));
    await fireEvent.changeText(screen.getByLabelText('What the seat is called'), 'Task');
    await fireEvent.press(screen.getByLabelText('Save the seat'));

    expect(screen.getByText('There is already a seat called that.')).toBeOnTheScreen();
    expect(getState().dial.labels.emotion).toBeUndefined();
  });

  it('refuses a seat with no word on it', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Make a new seat'));
    await fireEvent.press(screen.getByLabelText('Make the seat'));

    expect(screen.getByText('A seat needs a word on it.')).toBeOnTheScreen();
    expect(getState().dial.customSeats).toHaveLength(0);
  });

  it('makes a seat, and leaves seating it to the user', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Make a new seat'));
    await fireEvent.changeText(screen.getByLabelText('What the seat is called'), 'Gym');
    await fireEvent.press(screen.getByLabelText('Make the seat'));

    expect(getState().dial.customSeats.map((s) => s.label)).toEqual(['Gym']);
    // The ring holds three and displaces the oldest to make room. Doing that
    // as a side effect of naming something would take a seat away unasked.
    expect(getState().dial.basics).toHaveLength(3);
    expect(screen.getByLabelText('Add Gym to the dial')).toBeOnTheScreen();
  });

  it('offers the app’s word back once a seat has been renamed', async () => {
    actions.renameDialSeat('emotion', 'Feeling');
    await open();

    await fireEvent.press(screen.getByLabelText('Edit Feeling'));
    await fireEvent.press(screen.getByLabelText('Use the app’s word again'));

    expect(getState().dial.labels.emotion).toBeUndefined();
    expect(screen.getByLabelText(/^Mood, seat/)).toBeOnTheScreen();
  });

  it('deletes a made seat, and only a made one', async () => {
    const gym = actions.addDialSeat('Gym', 'task')!;
    await open();

    await fireEvent.press(screen.getByLabelText('Edit Gym'));
    expect(screen.getByLabelText('Delete Gym')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Delete Gym'));

    expect(getState().dial.customSeats).toHaveLength(0);
    expect(screen.queryByLabelText('Edit Gym')).not.toBeOnTheScreen();

    // Nothing of the app's is deletable — it is unticked instead.
    await fireEvent.press(screen.getByLabelText('Edit Meal'));
    expect(screen.queryByLabelText('Delete Meal')).not.toBeOnTheScreen();
    expect(gym.key.startsWith('seat:')).toBe(true);
  });

  it('closes the editor rather than editing a seat that is gone', async () => {
    const gym = actions.addDialSeat('Gym', 'task')!;
    await open();

    await fireEvent.press(screen.getByLabelText('Edit Gym'));
    expect(screen.getByLabelText('What the seat is called')).toBeOnTheScreen();

    // Deleted from under the open editor — from the dial itself, say.
    await act(async () => actions.removeDialSeat(gym.key));

    expect(screen.queryByLabelText('What the seat is called')).not.toBeOnTheScreen();
  });
});

/**
 * Which seat the thumb reaches first, and how it is changed.
 *
 * There is one order now, and it is the row of chips: the number in a chip's
 * corner is its place among the chosen ones, so rearranging the row rearranges
 * the ring. It was two — the list drawn in the app's order, the ring in the
 * order you happened to tap them — which made the one fact that matters about
 * the ring a number you could read and not move.
 */
describe('the order of the seats', () => {
  const arrangement = () => dialSeats(getState().dial).map((seat) => seat.label);
  const ring = () => ringSeats(getState().dial).map((seat) => seat.label);

  it('starts in the app’s order, with the ring reading off it', () => {
    expect(arrangement().slice(0, 3)).toEqual(['Idea', 'Mood', 'Task']);
    // Idea, Mood and Custom are the three the dial starts with.
    expect(ring()).toEqual(['Idea', 'Mood', 'Custom']);
  });

  it('moves a seat, and the ring follows the row', () => {
    // Task is third in the row and on no seat; moving it to the front changes
    // the row without changing the ring, which holds the other three.
    actions.moveDialSeat(2, 0);

    expect(arrangement().slice(0, 3)).toEqual(['Task', 'Idea', 'Mood']);
    expect(ring()).toEqual(['Idea', 'Mood', 'Custom']);
  });

  it('changes what the thumb reaches first when a chosen seat moves', () => {
    // Mood is second in the row and second on the ring. Ahead of Idea, it is
    // first in both.
    actions.moveDialSeat(1, 0);

    expect(ring()).toEqual(['Mood', 'Idea', 'Custom']);
  });

  it('renumbers the chips it moved', async () => {
    actions.moveDialSeat(1, 0);
    await open();

    expect(screen.getByLabelText('Mood, seat 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Idea, seat 2')).toBeOnTheScreen();
  });

  it('offers the move to a reader who cannot drag', async () => {
    await open();

    await fireEvent(screen.getByLabelText('Mood, seat 2'), 'accessibilityAction', {
      nativeEvent: { actionName: 'moveEarlier' },
    });

    expect(ring()).toEqual(['Mood', 'Idea', 'Custom']);
  });

  it('will not push a seat off either end', () => {
    // A drop outside the grid is a drag abandoned, not a move to the nearest end.
    actions.moveDialSeat(0, -1);
    expect(arrangement().slice(0, 2)).toEqual(['Idea', 'Mood']);
    actions.moveDialSeat(0, 99);
    expect(arrangement().slice(0, 2)).toEqual(['Idea', 'Mood']);
  });

  it('leaves a seat made later at the end rather than the front', () => {
    actions.moveDialSeat(1, 0);
    const gym = actions.addDialSeat('Gym', 'task')!;

    // The arrangement never mentioned it, and the end is where a new thing
    // belongs — and, more to the point, is not where the eye is.
    expect(arrangement()[arrangement().length - 1]).toBe('Gym');
    expect(dialSeats(getState().dial).some((s) => s.key === gym.key)).toBe(true);
  });

  it('follows a renamed seat, since the order is of seats not words', () => {
    actions.renameDialSeat('emotion', 'Feeling');
    actions.moveDialSeat(1, 0);

    expect(ring()).toEqual(['Feeling', 'Idea', 'Custom']);
  });
});

/**
 * Where a seat files what is said — any seat, the app's own included.
 *
 * Filing used to be something only a made seat could carry, on the reasoning
 * that the app's seats are kinds and a kind has no opinion about headings. But
 * the heading is exactly what the user has an opinion about, and the kind
 * being the app's does not make where it lands the app's too.
 */
describe('what a seat files under', () => {
  const vocabulary = () => {
    const health = actions.addTag('Health', 'box', '#059669')!;
    const sleep = actions.addTag('Sleep', 'tag', '#6366f1', health.id)!;
    return { health, sleep };
  };

  const filingOf = (key: string) => getState().dial.seatFiling?.[key];

  it('offers a heading and labels on one of the app’s own seats', async () => {
    vocabulary();
    await open();
    await fireEvent.press(screen.getByLabelText('Edit Mood'));

    expect(screen.getByLabelText('File under Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Wear Sleep')).toBeOnTheScreen();
  });

  it('files a built-in seat under a heading, keeping its kind', async () => {
    const { health } = vocabulary();
    await open();
    await fireEvent.press(screen.getByLabelText('Edit Mood'));
    await fireEvent.press(screen.getByLabelText('File under Health'));
    await fireEvent.press(screen.getByLabelText('Save the seat'));

    expect(filingOf('emotion')?.categoryId).toBe(health.id);
    // Still an emotion — the filing is the user's, the kind is the app's.
    expect(dialSeats(getState().dial).find((s) => s.key === 'emotion')?.type).toBe('emotion');
  });

  it('wears the labels that were ticked', async () => {
    const { sleep } = vocabulary();
    await open();
    await fireEvent.press(screen.getByLabelText('Edit Mood'));
    await fireEvent.press(screen.getByLabelText('Wear Sleep'));
    await fireEvent.press(screen.getByLabelText('Save the seat'));

    expect(filingOf('emotion')?.tagIds).toEqual([sleep.id]);
  });

  it('lets the filing go again', async () => {
    const { health } = vocabulary();
    actions.setDialSeatFiling('emotion', { categoryId: health.id });
    await open();
    await fireEvent.press(screen.getByLabelText('Edit Mood'));
    await fireEvent.press(screen.getByLabelText('Health, filed under'));
    await fireEvent.press(screen.getByLabelText('Save the seat'));

    // Filed nowhere is stored as nothing, not as an empty entry.
    expect(filingOf('emotion')).toBeUndefined();
  });

  it('clears a made seat’s original labels rather than falling back to them', async () => {
    const { sleep } = vocabulary();
    const gym = actions.addDialSeat('Gym', 'task', [sleep.id])!;
    expect(dialSeats(getState().dial).find((s) => s.key === gym.key)?.tagIds).toEqual([sleep.id]);

    actions.setDialSeatFiling(gym.key, {});

    // Two places to read the filing from is two places for them to disagree.
    expect(dialSeats(getState().dial).find((s) => s.key === gym.key)?.tagIds).toBeUndefined();
  });

  it('forgets a deleted seat’s filing', () => {
    const { health } = vocabulary();
    const gym = actions.addDialSeat('Gym', 'task')!;
    actions.setDialSeatFiling(gym.key, { categoryId: health.id });

    actions.removeDialSeat(gym.key);

    expect(getState().dial.seatFiling?.[gym.key]).toBeUndefined();
  });
});

/**
 * A template is a seat.
 *
 * It already carries a name, a kind and where it files — which is the whole of
 * what a seat is — so making a seat and then pointing it at the template was
 * asking the user to say the same thing twice. Put on the ring it asks its
 * questions instead of opening the microphone, which is the one fact about it
 * that the word on the chip cannot say, so the chip says it too.
 */
describe('templates on the ring', () => {
  const named = () => dialSeats(getState().dial, getState().templates).map((seat) => seat.label);

  const write = (label: string) => {
    const template = actions.addTemplate(label, 'meeting')!;
    actions.addTemplateQuestion(template.id, 'What moved yesterday?');
    return template;
  };

  it('offers every written template as a seat, after the app’s own', async () => {
    write('Standup');
    await open();

    expect(named()).toContain('Standup');
    expect(screen.getByLabelText('Add Standup to the dial')).toBeOnTheScreen();
  });

  it('leaves out a template with nothing to ask', async () => {
    // A run of one ends the moment it opens, and a seat that flashes a screen
    // and files nothing reads as the dial being broken.
    actions.addTemplate('Empty', 'idea');
    await open();

    expect(named()).not.toContain('Empty');
  });

  it('puts one on the ring, where it asks rather than records', async () => {
    const template = write('Standup');
    await open();

    await fireEvent.press(screen.getByLabelText('Add Standup to the dial'));

    const seat = ringSeats(getState().dial, getState().templates).find(
      (s) => s.key === templateSeatKey(template.id),
    );
    expect(seat).toBeDefined();
    expect(seatTemplate(getState().dial, getState().templates, seat!)?.id).toBe(template.id);
  });

  it('carries the template’s own filing onto the seat', async () => {
    const template = write('Standup');
    const health = actions.addTag('Health', 'box', '#111', undefined, 'category')!;
    actions.updateTemplate(template.id, { tagIds: [health.id] });
    await open();

    const seat = dialSeats(getState().dial, getState().templates).find(
      (s) => s.key === templateSeatKey(template.id),
    );
    expect(seat?.tagIds).toEqual([health.id]);
  });

  it('has no editor of its own, because everything about it is the template’s', async () => {
    write('Standup');
    await open();

    // Name, kind and filing all live on Templates. A second place to change
    // them is a second answer to disagree with the first.
    expect(screen.queryByLabelText('Edit Standup')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Edit Mood')).toBeOnTheScreen();
  });

  it('drops off the ring when the template is deleted', async () => {
    const template = write('Standup');
    actions.toggleDialBasic(templateSeatKey(template.id));
    expect(named()).toContain('Standup');

    actions.removeTemplate(template.id);

    // The key is still in `basics`; it simply resolves to nothing, the same
    // way a made seat that has been deleted does.
    expect(named()).not.toContain('Standup');
    expect(ringSeats(getState().dial, getState().templates).map((s) => s.label)).not.toContain(
      'Standup',
    );
  });
});
