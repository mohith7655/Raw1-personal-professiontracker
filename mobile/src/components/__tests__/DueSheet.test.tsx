import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DueSheet } from '../DueSheet';
import { dayKey } from '../../lib/date';
import { dueAt, splitDue } from '../../lib/deadline';

/**
 * The one control every deadline in the app is set through.
 *
 * The composer opens it, the sheet an entry is edited in opens it, and both of
 * the assistant's loops open it — so what is under test here is the contract
 * all four rely on: a `Dated` in, a `Dated` out, nothing written anywhere, and
 * nothing chosen that somebody did not choose.
 *
 * The hour itself is the platform's own clock dialog and is `TimePicker`'s to
 * test; what is tested here is everything hung off it.
 */

/** Opens the sheet on a value and reports what it hands back. */
const open = async (value = {}) => {
  const onChange = jest.fn();
  const onClose = jest.fn();
  await render(<DueSheet value={value} onChange={onChange} onClose={onClose} />);
  return { onChange, onClose };
};

/** Taps the rows named, then confirms. */
const choose = async (...taps: (string | RegExp)[]) => {
  for (const tap of taps) await fireEvent.press(await screen.findByLabelText(tap));
  await fireEvent.press(screen.getByLabelText('Set the deadline'));
};

const TOMORROW = () => dayKey(new Date(Date.now() + 86_400_000));

describe('choosing when a thing is owed', () => {
  it('hands back a day, and says no hour was chosen with it', async () => {
    const { onChange } = await open();

    await choose('Due Tomorrow');

    // A day with no hour lands at the end of it so that something can be
    // scheduled against it — and `timed` is what stops the app reading that
    // six in the evening back as an hour somebody picked. See `hasHour`.
    expect(onChange).toHaveBeenCalledWith({ due: dueAt(TOMORROW()), timed: false });
  });

  it('keeps the hour when the day moves under it', async () => {
    const { onChange } = await open({ due: dueAt(dayKey(), '09:15'), timed: true });

    await choose('Due Tomorrow');

    expect(onChange).toHaveBeenCalledWith({ due: dueAt(TOMORROW(), '09:15'), timed: true });
  });

  it('takes one of the hours people actually name', async () => {
    const { onChange } = await open();

    await choose('Due Tomorrow', 'Due at 9:00 AM');

    expect(onChange).toHaveBeenCalledWith({ due: dueAt(TOMORROW(), '09:00'), timed: true });
  });

  it('settles an hour with no day on today, which is what it means', async () => {
    const { onChange } = await open({ due: dueAt(dayKey()), timed: false });

    // "Remind me at nine", said in the morning.
    await choose('Due at 9:00 AM');

    expect(onChange).toHaveBeenCalledWith({ due: dueAt(dayKey(), '09:00'), timed: true });
  });

  it('gives an hour back to the whole day', async () => {
    const { onChange } = await open({ due: dueAt(TOMORROW(), '09:00'), timed: true, early: 30 });

    // A switch, so it is flipped rather than pressed.
    await fireEvent(await screen.findByLabelText('All day'), 'valueChange', true);
    await fireEvent.press(screen.getByLabelText('Set the deadline'));

    // And the head start goes with the hour it was measured against: an alert
    // half an hour before a deadline with no hour is a nudge at a time nobody
    // agreed to.
    expect(onChange).toHaveBeenCalledWith({ due: dueAt(TOMORROW()), timed: false });
  });

  it('takes the whole deadline off', async () => {
    const { onChange } = await open({ due: dueAt(TOMORROW()), timed: false, priority: 'high' });

    await choose(/^Clear the deadline/);

    expect(onChange).toHaveBeenCalledWith({});
  });

  it('writes nothing at all when it is dismissed', async () => {
    const { onChange, onClose } = await open();

    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Cancel'));

    // Staged, so Cancel is a real cancel — this sheet is most often opened to
    // change a deadline, which is when changing your mind halfway has to be
    // free.
    expect(onChange).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('what hangs off the hour', () => {
  it('asks for nothing below the day until there is a day', async () => {
    await open();

    // There is no hour without a day and no early alert without an hour, so
    // the sheet opens downwards rather than showing rows that do nothing.
    expect(screen.queryByLabelText('All day')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Does not repeat')).not.toBeOnTheScreen();
  });

  it('puts the clock on the one control that opens a clock', async () => {
    await open();
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));

    // The day row used to be one press target wearing a calendar, and pressing
    // any of it opened a clock — a row iconed for the date that answers with
    // the time. It is a statement now, and the way to an hour of your own is
    // at the end of the hours, where hours are chosen.
    expect(await screen.findByLabelText('Pick a time')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Set the hour it is owed')).not.toBeOnTheScreen();
  });

  it('names the hour it would be changing, once there is one', async () => {
    await open({ due: dueAt(TOMORROW(), '09:00'), timed: true });

    expect(
      await screen.findByLabelText('Due at 9:00 AM. Pick another time.'),
    ).toBeOnTheScreen();
  });

  it('will not take a head start on a deadline with no hour', async () => {
    await open();
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));

    // Offered but shut, with the reason on the row — a control that vanishes
    // is a control you go looking for.
    const row = await screen.findByLabelText('No early alert. Set an hour first.');
    expect(row).toBeOnTheScreen();
    await fireEvent.press(row);
    expect(screen.queryByLabelText('30 mins before')).not.toBeOnTheScreen();
  });

  it('takes a head start once there is an hour to be early to', async () => {
    const { onChange } = await open({ due: dueAt(TOMORROW(), '09:00'), timed: true });

    await choose('No early alert', '30 mins before');

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ early: 30, timed: true }),
    );
  });

  it('takes a repeat, and gives it back', async () => {
    const { onChange } = await open({ due: dueAt(TOMORROW(), '09:00'), timed: true });

    await choose('Does not repeat', 'Every weekday');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ repeat: 'weekdays' }),
    );

    await choose('Every weekday', 'Does not repeat');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ repeat: undefined }));
  });

  it('takes a numbered repeat interval', async () => {
    const { onChange } = await open({ due: dueAt(TOMORROW(), '09:00'), timed: true });

    await choose('Does not repeat', 'Every 2 weeks');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ repeat: { every: 2, unit: 'week' } }),
    );
  });

  it('takes a priority with or without a deadline above it', async () => {
    // The one row that means something undated: a task nobody has dated can
    // still be the one that has to happen.
    const { onChange } = await open();

    await choose('No priority', 'High priority');

    expect(onChange).toHaveBeenCalledWith({ priority: 'high' });
  });
});

describe('the calendar behind the quick days', () => {
  it('is on screen from the start, rather than behind a chip', async () => {
    await open();

    // "Pick a day…" was a door in front of the commonest thing this sheet is
    // opened for, and a door you have to open to find out what is behind it
    // is one most people never open.
    expect(screen.queryByLabelText('Pick a day from the calendar')).not.toBeOnTheScreen();

    // `MonthPicker` is the journal's own calendar and refuses every date after
    // today, because looking back is what it is for. This one refuses the
    // past, for the mirror-image reason.
    const today = new Date();
    const ahead = new Date(Date.now() + 2 * 86_400_000);
    if (ahead.getMonth() === today.getMonth()) {
      expect(screen.getByLabelText(new RegExp(`^${ahead.getDate()} `))).toBeEnabled();
    }
    expect(screen.getByLabelText('Previous month')).toBeDisabled();
  });

  it('files the day it was given, keeping the hour', async () => {
    const { onChange } = await open({ due: dueAt(dayKey(), '09:15'), timed: true });
    const ahead = new Date(Date.now() + 2 * 86_400_000);

    await fireEvent.press(
      await screen.findByLabelText(new RegExp(`^${ahead.getDate()} `)),
    );
    await fireEvent.press(screen.getByLabelText('Set the deadline'));

    const handed = onChange.mock.calls[0][0];
    expect(splitDue(handed.due).date).toBe(dayKey(ahead));
    expect(splitDue(handed.due).time).toBe('09:15');
  });
});

describe('what it refuses to carry back out', () => {
  it('hands back the deadline and nothing else it was given', async () => {
    // The assistant opens this on a whole `Segment` — an id, a kind and the
    // words. A draft that carried those would hand them straight back through
    // `onChange`, making the sheet a thing that quietly rewrites its own row.
    const { onChange } = await open({
      id: 'seg-1',
      type: 'task',
      text: 'Send the deck',
      due: dueAt(dayKey()),
      timed: false,
    } as never);

    await choose('Due Tomorrow');

    expect(onChange).toHaveBeenCalledWith({ due: dueAt(TOMORROW()), timed: false });
  });
});
