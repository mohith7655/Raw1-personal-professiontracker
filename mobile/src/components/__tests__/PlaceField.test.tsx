import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

type At = { latitude: number; longitude: number };
const mockHereNow = jest.fn<Promise<At | null>, []>(async () => null);
const mockNameOf = jest.fn<Promise<string | null>, [At]>(async () => null);
const mockFindAddress = jest.fn<Promise<(At & { address: string })[]>, [string]>(async () => []);

jest.mock('../../places', () => ({
  PLACES_SUPPORTED: true,
  CAN_LOCATE: true,
  hereNow: () => mockHereNow(),
  nameOf: (at: At) => mockNameOf(at),
  findAddress: (query: string) => mockFindAddress(query),
}));

import { PlaceField } from '../PlaceField';
import type { EntryPlace } from '../../lib/entryLocation';
import { actions, unloadStore } from '../../store';

/**
 * The one way a place goes on an entry — the composer, the edit sheet and the
 * interview all draw this. If it breaks, an entry is filed somewhere it never
 * happened, or a saved place cannot be chosen and has to be stood in again.
 */

const lalbagh = { latitude: 12.9507, longitude: 77.5848 };

/** The row as a form holds it: the pin's toggle open, the value kept. */
function Form({ onChange }: { onChange: (next: EntryPlace | null) => void }) {
  const [value, setValue] = React.useState<EntryPlace | null>(null);
  const [choosing, setChoosing] = React.useState(true);
  return (
    <PlaceField
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
      choosing={choosing}
      onChoosing={setChoosing}
    />
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockHereNow.mockResolvedValue(null);
  mockNameOf.mockResolvedValue(null);
  mockFindAddress.mockResolvedValue([]);
  await unloadStore();
});

describe('the place line', () => {
  it('draws nothing until it is asked for or has a place to say', async () => {
    await render(<PlaceField value={null} onChange={() => {}} choosing={false} onChoosing={() => {}} />);
    expect(screen.queryByLabelText('Pick a place on the map')).not.toBeOnTheScreen();
  });

  it('offers home, work and the gym ahead of everywhere else, then here, the map, and the cog', async () => {
    actions.addPlace('Blue Tokai', '', 12.97, 77.6, 150);
    actions.addPlace('Gym', '', 12.98, 77.61, 150, 'gym');
    actions.addPlace('Home', '', 12.99, 77.62, 150, 'home');
    await render(<Form onChange={() => {}} />);

    const drawn = JSON.stringify(screen.toJSON());
    const order = [
      'At Home',
      'At Gym',
      'At Blue Tokai',
      'Use your current location',
      'Choose a place on the map',
      'Save a new place',
    ];
    const at = order.map((label) => drawn.indexOf(label));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('takes the place where the phone stands as the saved place it is inside', async () => {
    const office = actions.addPlace('Office', '1 MG Road', 12.9716, 77.5946, 150);
    mockHereNow.mockResolvedValue({ latitude: 12.9717, longitude: 77.5947 });
    const onChange = jest.fn();
    await render(<Form onChange={onChange} />);

    await fireEvent.press(screen.getByLabelText('Use your current location'));

    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ id: office.id, label: 'Office' }));
    expect(screen.getByLabelText('At Office — pick another place on the map')).toBeOnTheScreen();
  });

  it('clears the place with its cross', async () => {
    actions.addPlace('Gym', '', 12.98, 77.61, 150, 'gym');
    const onChange = jest.fn();
    await render(<Form onChange={onChange} />);

    await fireEvent.press(screen.getByLabelText('At Gym'));
    await fireEvent.press(screen.getByLabelText('Clear the location Gym'));

    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('picking on the map', () => {
  it('opens on where the phone is and takes what the pin rests on, by its name', async () => {
    mockHereNow.mockResolvedValue(lalbagh);
    mockNameOf.mockResolvedValue('Lalbagh Botanical Garden');
    const onChange = jest.fn();
    await render(<Form onChange={onChange} />);

    await fireEvent.press(screen.getByLabelText('Pick a place on the map'));
    const done = await screen.findByLabelText('Put it at Lalbagh Botanical Garden');
    await fireEvent.press(done);

    expect(onChange).toHaveBeenCalledWith({
      pending: { ...lalbagh, address: 'Lalbagh Botanical Garden' },
      label: 'Lalbagh Botanical Garden',
    });
    expect(screen.queryByLabelText('Search for a place')).not.toBeOnTheScreen();
  });

  it('will not take a pin dropped on a whole continent', async () => {
    await render(<Form onChange={() => {}} />);

    await fireEvent.press(screen.getByLabelText('Pick a place on the map'));

    // No fix and nothing searched: the world, too far out to mean a place.
    expect(screen.getByLabelText('Put it here')).toBeDisabled();
  });

  it('goes to the search hit chosen, keeping the name it was found by', async () => {
    mockFindAddress.mockResolvedValue([
      { address: 'Cult Indiranagar', latitude: 12.978, longitude: 77.64 },
      { address: 'Cult Koramangala', latitude: 12.935, longitude: 77.62 },
    ]);
    mockNameOf.mockResolvedValue('100 Feet Road');
    const onChange = jest.fn();
    await render(<Form onChange={onChange} />);

    await fireEvent.press(screen.getByLabelText('Pick a place on the map'));
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'cult');
    await fireEvent(screen.getByLabelText('Search for a place'), 'submitEditing');
    await fireEvent.press(await screen.findByLabelText('Go to Cult Koramangala'));
    await fireEvent.press(screen.getByLabelText('Put it at Cult Koramangala'));

    expect(onChange).toHaveBeenCalledWith({
      pending: { latitude: 12.935, longitude: 77.62, address: 'Cult Koramangala' },
      label: 'Cult Koramangala',
    });
    expect(mockNameOf).not.toHaveBeenCalled();
  });

  it('opens the map from Custom on the row, as from the pill', async () => {
    actions.addPlace('Gym', '', 12.98, 77.61, 150, 'gym');
    mockHereNow.mockResolvedValue(lalbagh);
    mockNameOf.mockResolvedValue('Lalbagh Botanical Garden');
    const onChange = jest.fn();
    await render(<Form onChange={onChange} />);

    await fireEvent.press(screen.getByLabelText('Choose a place on the map'));
    expect(screen.getByLabelText('Search for a place')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByLabelText('Put it at Lalbagh Botanical Garden'));

    expect(onChange).toHaveBeenCalledWith({
      pending: { ...lalbagh, address: 'Lalbagh Botanical Garden' },
      label: 'Lalbagh Botanical Garden',
    });
  });

  it('credits the map where it is drawn', async () => {
    await render(<Form onChange={() => {}} />);
    await fireEvent.press(screen.getByLabelText('Pick a place on the map'));

    const credit = screen.getByLabelText('Map data © OpenStreetMap contributors');
    expect(within(credit).getByText('© OpenStreetMap contributors')).toBeOnTheScreen();
  });
});
