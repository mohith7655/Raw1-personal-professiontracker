import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NewPlace } from '../NewPlace';
import { actions, getState, unloadStore } from '../../store';

/**
 * The form saves a place with an address, which is a lookup and a phone.
 * Neither is under test here: what matters is what ends up on the place.
 */
jest.mock('../../places', () => ({
  PLACES_SUPPORTED: true,
  CAN_LOCATE: true,
  findAddress: jest.fn(async () => [{ address: '1 High St', latitude: 51.5, longitude: -0.1 }]),
  hereNow: jest.fn(async () => ({ latitude: 51.5, longitude: -0.1 })),
}));

beforeEach(() => {
  unloadStore();
});

/** Names the place, then saves it off the address search. */
const save = async (name: string) => {
  await fireEvent.changeText(screen.getByLabelText('Name for this place'), name);
  await fireEvent.changeText(screen.getByLabelText('Search for an address'), 'High St');
  await fireEvent.press(screen.getByLabelText('Find this address'));
  await waitFor(() => expect(getState().places).not.toHaveLength(0));
};

/**
 * Filing a place at the moment it is named.
 *
 * The tags live on the form rather than on the place, because the place does
 * not exist until the address comes back — so the thing worth testing is that
 * a tag chosen before there was anything to put it on is still on the place
 * afterwards, and that the form is empty again for the next one.
 */
describe('tags on a new place', () => {
  /** A category and a tag under it, both in the places vocabulary. */
  const vocabulary = () => {
    const health = actions.addTag('Health', 'folder', '#111', undefined, 'category', 'place')!;
    const cardio = actions.addTag('Cardio', 'tag', '#222', health.id, 'tag', 'place')!;
    return { health, cardio };
  };

  it('offers the place tags once their heading is picked', async () => {
    vocabulary();
    await render(<NewPlace />);

    // The shared filing control, first on the form — see RULES.md §10 — with
    // the tags waiting for the heading they sit under.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Cardio')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(screen.getByLabelText('Tag Cardio')).toBeOnTheScreen();
  });

  it('leaves question tags out of it', async () => {
    actions.addTag('Sleep', 'tag', '#333', undefined, 'tag', 'question');
    await render(<NewPlace />);

    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
  });

  it('puts the filing chosen before the save onto the place it saves', async () => {
    const { health, cardio } = vocabulary();
    await render(<NewPlace />);

    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Cardio'));
    await save('Gym');

    expect(getState().places[0]).toMatchObject({ name: 'Gym', tagIds: [health.id, cardio.id] });
  });

  it('saves a place with no tags as one with no tags', async () => {
    vocabulary();
    await render(<NewPlace />);

    await save('Gym');

    expect(getState().places[0].tagIds).toBeUndefined();
  });

  it('starts the next place clean', async () => {
    const { health, cardio } = vocabulary();
    await render(<NewPlace />);

    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Cardio'));
    await save('Gym');
    await save('Office');

    const [gym, office] = getState().places;
    expect(gym.tagIds).toEqual([health.id, cardio.id]);
    expect(office.tagIds).toBeUndefined();
  });
});

/**
 * What sort of place it is, guessed from its name until somebody says.
 *
 * The kind is what the Places menu sorts by, and a form that left every new
 * place under Other made the menu a list of one chip. The guess is only a
 * start: a kind tapped is kept, even when the name suggests another.
 */
describe('the kind of a new place', () => {
  it('lights the kind the name suggests, and saves it', async () => {
    await render(<NewPlace />);

    await fireEvent.changeText(screen.getByLabelText('Name for this place'), 'Beach walk');

    expect(screen.getByLabelText('Mark Beach walk as Outdoors')).toBeSelected();

    await save('Beach walk');

    expect(getState().places[0].kind).toBe('outdoors');
  });

  it('keeps the kind tapped over the one the name suggests', async () => {
    await render(<NewPlace />);

    await fireEvent.changeText(screen.getByLabelText('Name for this place'), 'Club Studio');
    await fireEvent.press(screen.getByLabelText('Mark Club Studio as Gym'));
    await save('Club Studio');

    expect(getState().places[0].kind).toBe('gym');
  });
});
