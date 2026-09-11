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
  findAddress: jest.fn(async () => [{ address: '1 High St', latitude: 51.5, longitude: -0.1 }]),
  hereNow: jest.fn(async () => ({ latitude: 51.5, longitude: -0.1 })),
}));

beforeEach(() => {
  unloadStore();
});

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

  /** Names the place, then saves it off the address search. */
  const save = async (name: string) => {
    await fireEvent.changeText(screen.getByLabelText('Name for this place'), name);
    await fireEvent.changeText(screen.getByLabelText('Search for an address'), 'High St');
    await fireEvent.press(screen.getByLabelText('Find this address'));
    await waitFor(() => expect(getState().places).not.toHaveLength(0));
  };

  it('offers the place tags, under their headings', async () => {
    vocabulary();
    await render(<NewPlace />);

    expect(screen.getByText('TAGS ON THIS PLACE')).toBeOnTheScreen();
    expect(screen.getByLabelText('Cardio, under Health')).toBeOnTheScreen();
  });

  it('leaves question tags out of it', async () => {
    actions.addTag('Sleep', 'tag', '#333', undefined, 'tag', 'question');
    await render(<NewPlace />);

    expect(screen.queryByLabelText(/^Sleep/)).not.toBeOnTheScreen();
  });

  it('puts a tag chosen before the save onto the place it saves', async () => {
    const { cardio } = vocabulary();
    await render(<NewPlace />);

    await fireEvent.press(screen.getByLabelText('Cardio, under Health'));
    await save('Gym');

    expect(getState().places[0]).toMatchObject({ name: 'Gym', tagIds: [cardio.id] });
  });

  it('saves a place with no tags as one with no tags', async () => {
    vocabulary();
    await render(<NewPlace />);

    await save('Gym');

    expect(getState().places[0].tagIds).toBeUndefined();
  });

  it('starts the next place clean', async () => {
    const { cardio } = vocabulary();
    await render(<NewPlace />);

    await fireEvent.press(screen.getByLabelText('Cardio, under Health'));
    await save('Gym');
    await save('Office');

    const [gym, office] = getState().places;
    expect(gym.tagIds).toEqual([cardio.id]);
    expect(office.tagIds).toBeUndefined();
  });
});
