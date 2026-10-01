import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QuestionsScreen, clearComposer } from '../QuestionsScreen';
import { actions, getState, unloadStore } from '../../store';
import { dueAutomations } from '../../lib/automations';

/**
 * Writing a rule, and the rule doing something.
 *
 * The third thing the dial offers, and the one that is not a question: a
 * simple question asks you something, a detailed one asks you several, this
 * asks the phone. What matters is that it can be written without leaving the
 * page, that it says what it does once written, and that what it writes
 * actually reaches the journal.
 */
beforeEach(() => {
  unloadStore();
  clearComposer();
});

const open = async () => render(<QuestionsScreen onBack={() => {}} />);

const openForm = async () => {
  await open();
  // The dial floats over the page in a `box-none` container, which the query
  // helpers read as hidden even though every child of it is touchable.
  await fireEvent.press(screen.getByLabelText('Open add menu', { includeHiddenElements: true }));
  await fireEvent.press(screen.getByText('Automation'));
  await waitFor(() => expect(screen.getByText('New automation')).toBeOnTheScreen());
};

describe('writing one', () => {
  it('is offered beside the two kinds of question', async () => {
    await open();
    await fireEvent.press(screen.getByLabelText('Open add menu', { includeHiddenElements: true }));

    expect(screen.getByText('Simple Question')).toBeOnTheScreen();
    expect(screen.getByText('Detailed Question')).toBeOnTheScreen();
    expect(screen.getByText('Automation')).toBeOnTheScreen();
  });

  it('refuses to save until it is a whole sentence', async () => {
    await openForm();

    // A rule with no name, or nothing to file, is a form half filled in.
    expect(screen.getByText('Name this rule')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('What to call this automation'), 'Long walk');
    expect(screen.getByText('Say what it files')).toBeOnTheScreen();
  });

  it('asks for a number only where one is being compared against', async () => {
    await openForm();

    // "Was it recorded at all" needs no figure.
    expect(screen.queryByLabelText('The number to compare against')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('When it is over'));
    expect(screen.getByLabelText('The number to compare against')).toBeOnTheScreen();
  });

  it('writes the rule it was given', async () => {
    await openForm();

    await fireEvent.changeText(screen.getByLabelText('What to call this automation'), 'Long walk');
    await fireEvent.press(screen.getByLabelText('When it is over'));
    await fireEvent.changeText(screen.getByLabelText('The number to compare against'), '10000');
    await fireEvent.changeText(
      screen.getByLabelText('What the entry says'),
      'Walked {value} steps',
    );
    await fireEvent.press(screen.getByLabelText('Add Automation'));

    const made = getState().automations?.[0];
    expect(made).toMatchObject({
      label: 'Long walk',
      enabled: true,
      when: { kind: 'metric', measure: 'steps', test: 'over', value: 10000 },
      then: { kind: 'entry', type: 'idea', text: 'Walked {value} steps' },
    });
  });
});

describe('the rules on the page', () => {
  const written = () =>
    actions.addAutomation({
      label: 'Long walk',
      when: { kind: 'metric', measure: 'steps', test: 'over', value: 10000 },
      then: { kind: 'entry', type: 'idea', text: 'Walked {value} steps' },
    })!;

  it('are not there at all until one is written', async () => {
    await open();
    expect(screen.queryByText('AUTOMATIONS')).not.toBeOnTheScreen();
  });

  it('say what they do, rather than naming their settings', async () => {
    written();
    await open();

    // "Long walk · metric · over · 10000" holds the same facts and says
    // nothing about what will appear in the journal tomorrow.
    expect(screen.getByText(/When steps is over 10,000, then file/)).toBeOnTheScreen();
  });

  it('can be switched off from the row, since a silent rule is not noticed', async () => {
    const made = written();
    await open();

    await fireEvent(screen.getByRole('switch'), 'valueChange', false);
    expect(getState().automations?.find((a) => a.id === made.id)?.enabled).toBe(false);
  });
});

describe('a rule that has fired', () => {
  it('puts its line in the journal', () => {
    actions.importMetrics([{ date: '2026-09-10', steps: 12040 }]);
    actions.addAutomation({
      label: 'Long walk',
      when: { kind: 'metric', measure: 'steps', test: 'over', value: 10000 },
      then: { kind: 'entry', type: 'idea', text: 'Walked {value} steps' },
    });

    const now = new Date('2026-09-10T21:30:00');
    actions.runAutomations('2026-09-10', dueAutomations(getState(), '2026-09-10', now));

    expect(getState().ideas.map((i) => i.text)).toEqual(['Walked 12,040 steps']);
  });
});
