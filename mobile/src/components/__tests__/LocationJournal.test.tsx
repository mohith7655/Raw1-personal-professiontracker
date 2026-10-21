import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LocationJournal } from '../LocationJournal';
import { actions, getState, unloadStore } from '../../store';
import { clockNow, dayKey } from '../../lib/date';

jest.setTimeout(15_000);

let mockLast: any = null;
let mockReceive: (response: any) => void;
const mockClear = jest.fn();
const mockDismiss = jest.fn(async (_id: string) => {});
jest.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: (receive: typeof mockReceive) => {
    mockReceive = receive;
    return { remove: jest.fn() };
  },
  getLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: () => mockClear(),
  dismissNotificationAsync: (id: string) => mockDismiss(id),
  DEFAULT_ACTION_IDENTIFIER: 'default',
}));
jest.mock('../../notify', () => ({
  REMINDERS_SUPPORTED: true,
  armFollowUp: jest.fn(async () => {}),
  armDeadline: jest.fn(async () => {}),
}));

const since = new Date(2026, 9, 20, 23, 55).getTime();
const response = (action = 'yes', extra = {}) => ({
  actionIdentifier: action,
  notification: { request: { identifier: 'stop-one', content: { data: {
    kind: 'discover', latitude: 12.97, longitude: 77.59, name: 'Studio Cafe', since, ...extra,
  } } } },
});
beforeEach(() => {
  unloadStore();
  mockClear.mockClear();
  mockDismiss.mockClear();
  mockLast = response();
});
const next = async () => fireEvent.press(screen.getByLabelText('Next location question'));
const reachPeople = async () => {
  await next();
  await fireEvent.changeText(screen.getByLabelText('About this location'), 'A community workspace');
  await next();
  await fireEvent.press(screen.getByLabelText('professional visit'));
  await next();
  await fireEvent.changeText(screen.getByLabelText('Activity at this location'), 'Planning a new project');
  await next();
};

it('opens on a cold notification tap and keeps everything drafted until saving', async () => {
  await render(<LocationJournal />);
  expect(screen.getByText('What do you call this place?')).toBeOnTheScreen();
  await reachPeople();
  expect(screen.getByText('Who did you meet here?')).toBeOnTheScreen();
  expect(getState().places).toHaveLength(0);
  expect(getState().people).toHaveLength(0);
  expect(getState().visits).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText('Cancel location journal'));
  expect(getState().places).toHaveLength(0);
  expect(getState().visits).toHaveLength(0);
});

it('keeps each person, their conversation and follow-up with the original local arrival time', async () => {
  await render(<LocationJournal />);
  await reachPeople();
  await fireEvent.changeText(screen.getByLabelText('People met at this location'), 'Priya Shah, Ravi Kumar, Priya Shah');
  await next();
  expect(screen.queryByText('Who did you meet here?')).not.toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Notes about people met'), 'Design team. Send the proposal on Friday.');
  await fireEvent.press(screen.getByLabelText('Save location journal'));
  const state = getState();
  expect(state.places).toHaveLength(1);
  expect(state.visits).toHaveLength(1);
  expect(state.people.map((person) => person.name)).toEqual(['Ravi Kumar', 'Priya Shah']);
  for (const person of state.people) {
    expect(person).toMatchObject({ placeId: state.places[0].id, date: dayKey(new Date(since)), time: clockNow(new Date(since)) });
    expect(person.note).toContain('Send the proposal on Friday.');
    expect(person.note).toContain('Studio Cafe');
    expect(person.followUpAt).not.toBeNull();
  }
  expect(state.visits[0]).toMatchObject({ purpose: 'professional', personIds: expect.arrayContaining(state.people.map((p) => p.id)) });
  expect(state.visits[0].journalNote).toContain('Planning a new project');
  expect(screen.queryByText('This stop')).not.toBeOnTheScreen();
});

it('saves a quiet personal stop without inventing a person or a reminder', async () => {
  await render(<LocationJournal />);
  await next();
  await next();
  await fireEvent.press(screen.getByLabelText('personal visit'));
  await next();
  await next();
  await fireEvent.press(screen.getByLabelText('Nobody met here'));
  await fireEvent.press(screen.getByLabelText('Save location journal'));
  expect(getState().visits[0]).toMatchObject({ purpose: 'personal', journalNote: 'Nobody met.', personIds: [] });
  expect(getState().people).toHaveLength(0);
});

it('handles a warm tap, ignores No and invalid locations, and does not reopen a consumed tap', async () => {
  mockLast = null;
  await render(<LocationJournal />);
  await act(async () => { mockReceive(response('no')); });
  expect(screen.queryByText('This stop')).not.toBeOnTheScreen();
  await act(async () => { mockReceive(response('yes', { latitude: Infinity })); });
  expect(getState().places).toHaveLength(0);
  const tapped = response('default');
  tapped.notification.request.identifier = 'stop-two';
  await act(async () => { mockReceive(tapped); });
  expect(screen.getByText('This stop')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Cancel location journal'));
  await act(async () => { mockReceive(tapped); });
  expect(screen.queryByText('This stop')).not.toBeOnTheScreen();
  expect(mockDismiss).toHaveBeenCalledWith('stop-two');
  expect(mockDismiss).toHaveBeenCalledTimes(2);
});

it('lets the visitor go back to edit and reuses a place saved since the notification arrived', async () => {
  const place = actions.addPlace('Known Cafe', '', 12.97, 77.59, 150);
  await render(<LocationJournal />);
  await reachPeople();
  await fireEvent.press(screen.getByLabelText('Back'));
  expect(screen.getByLabelText('Activity at this location')).toHaveDisplayValue('Planning a new project');
  await next();
  await fireEvent.press(screen.getByLabelText('Save location journal'));
  expect(getState().places).toHaveLength(1);
  expect(getState().visits[0].placeId).toBe(place.id);
});

it('keeps a recorded stop from blocking later tracked arrivals or stealing their departure', async () => {
  await render(<LocationJournal />);
  await reachPeople();
  await fireEvent.press(screen.getByLabelText('Save location journal'));
  const snapshot = getState().visits[0];
  const place = getState().places[0];
  expect(snapshot.recordedAt).toEqual(expect.any(Number));
  const later = new Date(since + 60 * 60_000);
  const left = new Date(since + 120 * 60_000);
  await act(async () => {
    actions.arriveAt(place, later);
    // Adding context to an already tracked visit must leave its real exit live.
    actions.arriveAt(place, later, { journalNote: 'Back for a meeting', recordedAt: Date.now() });
    actions.leaveFrom(place.id, left);
  });
  expect(getState().visits).toHaveLength(2);
  expect(getState().visits[0]).toMatchObject({ id: snapshot.id, recordedAt: expect.any(Number) });
  expect(getState().visits[0].left).toBeUndefined();
  expect(getState().visits[1]).toMatchObject({ journalNote: 'Back for a meeting', left: clockNow(left) });
  expect(getState().visits[1].recordedAt).toBeUndefined();
});
