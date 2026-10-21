import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { LocationTime } from '../LocationTime';
import { actions, getState, unloadStore, useStore } from '../../store';
import { dayKey } from '../../lib/date';

jest.setTimeout(15_000);
jest.mock('../../places/discover', () => ({ DISCOVER_SUPPORTED: false }));

function LiveTime() { return <LocationTime state={useStore()} date={dayKey()} />; }
beforeEach(() => { unloadStore(); });

it('creates, edits and deletes a daily time goal without saving cancelled drafts', async () => {
  await render(<LiveTime />);
  await fireEvent.press(screen.getByLabelText('Add location time goal'));
  await fireEvent.press(screen.getByLabelText('Location goal: Gym'));
  await fireEvent.changeText(screen.getByLabelText('Location goal hours per day'), '0.5');
  await fireEvent.press(screen.getByLabelText('Save location time goal'));
  expect(getState().locationGoals).toEqual([expect.objectContaining({ target: 'gym', minutes: 30, direction: 'at-least' })]);
  await fireEvent.press(screen.getByLabelText('Edit Gym location time goal'));
  await fireEvent.changeText(screen.getByLabelText('Location goal hours per day'), '0');
  expect(screen.getByLabelText('Save location time goal')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Cancel location time goal'));
  expect(getState().locationGoals![0].minutes).toBe(30);
  await fireEvent.press(screen.getByLabelText('Edit Gym location time goal'));
  await fireEvent.press(screen.getByLabelText('Location goal: Home'));
  await fireEvent.press(screen.getByLabelText('Spend at most'));
  await fireEvent.changeText(screen.getByLabelText('Location goal hours per day'), '12');
  await fireEvent.press(screen.getByLabelText('Save location time goal'));
  expect(getState().locationGoals).toEqual([expect.objectContaining({ target: 'home', minutes: 720, direction: 'at-most' })]);
  await fireEvent.press(screen.getByLabelText('Edit Home location time goal'));
  await fireEvent.press(screen.getByLabelText('Delete location time goal'));
  expect(getState().locationGoals).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText('Confirm delete location time goal'));
  expect(getState().locationGoals).toEqual([]);
});

it('shows observed percentages, unrecorded time and the selected week', async () => {
  const home = actions.addPlace('Home', '', 12, 77, 150, 'home');
  const gym = actions.addPlace('Gym', '', 13, 77, 150, 'gym');
  const now = Date.now();
  const points = [home, home, gym, gym].map((place, index) => ({ latitude: place.latitude, longitude: place.longitude, at: now - (3 - index) * 60_000 }));
  actions.recordLocationHistory(points);
  await render(<LiveTime />);
  expect(screen.getByText('Home 50%')).toBeOnTheScreen();
  expect(screen.getByText('Away 50%')).toBeOnTheScreen();
  expect(screen.getByText(/3 mins recorded.*unrecorded/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Location time week'));
  expect(screen.getByLabelText('Location time week')).toBeSelected();
});
