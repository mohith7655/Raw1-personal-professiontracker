import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ConnectHealth } from '../ConnectHealth';
import { actions, getState, unloadStore } from '../../store';

/**
 * The offer to read the watch, made where the watch's data would have been.
 *
 * Connecting used to live only on the Account screen, so the Health tab sat
 * empty pointing at a switch on another page and the check-in went on asking
 * how you slept beside a phone that already knew. The offer is a question now,
 * asked where the answer would show — and asked with a sentence first, because
 * Health Connect's own dialog explains nothing and Android caps how often a
 * refusal may be asked again.
 */
jest.mock('../../health', () => ({
  SLEEP_SYNC_SUPPORTED: true,
  sleepSyncStatus: jest.fn(),
  connectSleepSync: jest.fn(),
}));

jest.mock('../../sleepSync', () => ({ syncSleep: jest.fn() }));

const health = jest.requireMock('../../health') as {
  sleepSyncStatus: jest.Mock;
  connectSleepSync: jest.Mock;
};
const sleep = jest.requireMock('../../sleepSync') as { syncSleep: jest.Mock };

beforeEach(() => {
  unloadStore();
  jest.clearAllMocks();
  health.sleepSyncStatus.mockResolvedValue('needs-permission');
  health.connectSleepSync.mockResolvedValue('ready');
  sleep.syncSleep.mockResolvedValue(3);
});

const show = async () => {
  render(<ConnectHealth />);
  await waitFor(() => expect(screen.getByText('Read your watch?')).toBeOnTheScreen());
};

const hidden = async () => {
  render(<ConnectHealth />);
  await waitFor(() => expect(health.sleepSyncStatus).toHaveBeenCalled());
  expect(screen.queryByText('Read your watch?')).not.toBeOnTheScreen();
};

describe('the offer to connect', () => {
  it('is made when the watch could be read and is not', async () => {
    await show();

    // A sentence before the system dialog, not instead of it.
    expect(screen.getByText(/Health Connect/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Connect Health Connect')).toBeOnTheScreen();
  });

  it('asks Health Connect only once it is tapped', async () => {
    await show();
    expect(health.connectSleepSync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('Connect Health Connect'));
    await waitFor(() => expect(health.connectSleepSync).toHaveBeenCalled());
  });

  it('switches the reading on and reads, once access is granted', async () => {
    await show();
    await fireEvent.press(screen.getByLabelText('Connect Health Connect'));

    await waitFor(() => expect(sleep.syncSleep).toHaveBeenCalled());
    expect(getState().sleepSync.enabled).toBe(true);
    // A sync switched off long ago and connected again from here is genuinely
    // back on, rather than being re-refused by the next launch read.
    expect(getState().sleepSync.off).toBe(false);
  });

  it('leaves the reading off when access is refused', async () => {
    health.connectSleepSync.mockResolvedValue('needs-permission');
    await show();
    await fireEvent.press(screen.getByLabelText('Connect Health Connect'));

    await waitFor(() => expect(health.connectSleepSync).toHaveBeenCalled());
    expect(getState().sleepSync.enabled).toBe(false);
    expect(sleep.syncSleep).not.toHaveBeenCalled();
  });

  it('stays away once it has been waved off', async () => {
    await show();
    await fireEvent.press(screen.getByLabelText('Do not connect the watch'));

    expect(getState().sleepSync.declined).toBe(true);
    expect(screen.queryByText('Read your watch?')).not.toBeOnTheScreen();
  });

  it('does not read a refusal as the sync being switched off', async () => {
    await show();
    await fireEvent.press(screen.getByLabelText('Do not connect the watch'));

    // `off` is a working sync stopped by hand and means "do not read". This
    // is an offer declined before there was anything to stop, and the launch
    // read must go on picking up a permission granted elsewhere.
    expect(getState().sleepSync.off).toBeUndefined();
  });
});

describe('the offer is not made', () => {
  it('when the watch is already being read', async () => {
    actions.setSleepSync({ enabled: true });
    await hidden();
  });

  it('when it has already been waved off', async () => {
    actions.setSleepSync({ declined: true });
    await hidden();
  });

  it('when the sync was switched off on purpose', async () => {
    actions.setSleepSync({ enabled: false, off: true });
    await hidden();
  });

  it('when access is granted already, since the launch read takes it from there', async () => {
    health.sleepSyncStatus.mockResolvedValue('ready');
    await hidden();
  });
});
