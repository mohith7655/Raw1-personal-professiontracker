import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

/**
 * The fence and its storage are a phone. What is under test here is the bar:
 * that the question reaches somebody who never looked at the notification, and
 * that answering it in the app is the same answer as answering it in the tray.
 */
// `mock`-prefixed, which is the one thing a jest factory may reach out for.
const mockAnswerWorkout = jest.fn(async (_placeId: string, _yes: boolean) => {});
const mockClearReview = jest.fn(async (_placeId: string, _at: string) => {});
const mockApplyCrossings = jest.fn(async () => {});
const mockMarkVisitWorkout = jest.fn((_state: unknown, _placeId: string) => {});
const mockPending: {
  ask: { placeId: string; placeName: string; minutes: number } | null;
  reviews: { placeId: string; placeName: string; minutes: number; at: string }[];
} = { ask: null, reviews: [] };

jest.mock('../../places', () => ({
  answerWorkout: (placeId: string, yes: boolean) => mockAnswerWorkout(placeId, yes),
  applyCrossings: () => mockApplyCrossings(),
  clearReview: (placeId: string, at: string) => mockClearReview(placeId, at),
  markVisitWorkout: (state: unknown, placeId: string) => mockMarkVisitWorkout(state, placeId),
  pendingReviews: async () => mockPending.reviews,
  pendingWorkoutAsk: async () => mockPending.ask,
}));

import { WorkoutNudge } from '../WorkoutNudge';
import { getState, unloadStore } from '../../store';

beforeEach(async () => {
  mockPending.ask = null;
  mockPending.reviews = [];
  mockAnswerWorkout.mockClear();
  mockClearReview.mockClear();
  mockApplyCrossings.mockClear();
  mockMarkVisitWorkout.mockClear();
  await unloadStore();
});

describe('the gym’s question, in the app', () => {
  it('says nothing while nothing is waiting', async () => {
    await render(<WorkoutNudge />);

    await waitFor(() => expect(mockApplyCrossings).toHaveBeenCalled());
    expect(screen.queryByText(/Working out at/)).not.toBeOnTheScreen();
  });

  it('asks about a gym you have settled in', async () => {
    mockPending.ask = { placeId: 'p1', placeName: 'Apartment gym', minutes: 12 };
    await render(<WorkoutNudge />);

    // A notification nobody answered is the ordinary outcome, and opening the
    // app is the other moment the user is demonstrably standing here.
    expect(await screen.findByText('Working out at Apartment gym?')).toBeOnTheScreen();
    expect(screen.getByText(/Here 12 mins/)).toBeOnTheScreen();
  });

  it('starts the clock on yes, and marks the visit with it', async () => {
    mockPending.ask = { placeId: 'p1', placeName: 'Apartment gym', minutes: 12 };
    await render(<WorkoutNudge />);

    await fireEvent.press(await screen.findByLabelText('Yes, working out at Apartment gym'));

    await waitFor(() => expect(mockAnswerWorkout).toHaveBeenCalledWith('p1', true));
    expect(mockMarkVisitWorkout).toHaveBeenCalledWith(getState(), 'p1');
  });

  it('remembers a no as an answer rather than as a dismissal', async () => {
    mockPending.ask = { placeId: 'p1', placeName: 'Apartment gym', minutes: 12 };
    await render(<WorkoutNudge />);

    await fireEvent.press(await screen.findByLabelText('Not working out at Apartment gym'));

    // Told no, the fence stops asking for the rest of the visit — which is
    // what `answerWorkout` is for, and why this is not local state.
    await waitFor(() => expect(mockAnswerWorkout).toHaveBeenCalledWith('p1', false));
    expect(mockMarkVisitWorkout).not.toHaveBeenCalled();
  });

  it('stays out of the way while something else has the screen', async () => {
    mockPending.ask = { placeId: 'p1', placeName: 'Apartment gym', minutes: 12 };
    await render(<WorkoutNudge hidden />);

    await waitFor(() => expect(mockApplyCrossings).toHaveBeenCalled());
    expect(screen.queryByText(/Working out at/)).not.toBeOnTheScreen();
  });
});

describe('how the workout went', () => {
  const ended = {
    placeId: 'p1',
    placeName: 'Apartment gym',
    minutes: 48,
    at: '2026-09-02T19:00:00.000Z',
  };

  it('offers the question on the way out, with the time it counted', async () => {
    mockPending.reviews = [ended];
    await render(<WorkoutNudge />);

    expect(await screen.findByText('How was the workout?')).toBeOnTheScreen();
    expect(screen.getByText('48 mins at Apartment gym')).toBeOnTheScreen();
  });

  it('files it into the journal, and takes the question off the queue', async () => {
    mockPending.reviews = [ended];
    await render(<WorkoutNudge />);

    await fireEvent.press(
      await screen.findByLabelText('Say how the workout at Apartment gym went'),
    );
    await fireEvent.press(await screen.findByLabelText('How was it: Great'));
    await fireEvent.press(screen.getByLabelText('File the workout'));

    // The entry is what puts it in the day beside everything else that
    // happened, which is where anybody would look for it a week later.
    await waitFor(() => expect(getState().ideas[0]?.text).toMatch(/Workout at .* 48 mins/));
    expect(getState().ideas[0].text).toMatch(/felt Great/);
    expect(mockClearReview).toHaveBeenCalledWith(ended.placeId, ended.at);
  });

  it('writes nothing when it is skipped', async () => {
    mockPending.reviews = [ended];
    await render(<WorkoutNudge />);

    await fireEvent.press(
      await screen.findByLabelText('Say how the workout at Apartment gym went'),
    );
    await fireEvent.press(await screen.findByLabelText('Do not file this workout'));

    expect(getState().ideas).toHaveLength(0);
    expect(mockClearReview).toHaveBeenCalledWith(ended.placeId, ended.at);
  });
});
