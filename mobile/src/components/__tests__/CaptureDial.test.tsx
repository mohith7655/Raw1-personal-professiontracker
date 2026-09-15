import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CaptureDial } from '../CaptureDial';
import { actions, getState, unloadStore } from '../../store';
import type { Prompt } from '../../lib/prompts';

/**
 * Holding a seat on the inner ring opens a layer of labels under it.
 *
 * A short press files what you say as that kind and nothing else. Holding one
 * settles the filing too, so "a work idea" is one gesture rather than a
 * recording you go back and file afterwards. What the layer offers is chosen
 * in Speak dial — everybody has a handful of labels they file under constantly
 * and thirty they do not.
 */
beforeEach(() => {
  unloadStore();
});

const openDial = async (onPick = jest.fn()) => {
  await render(
    <CaptureDial
      open
      pending={[]}
      onPick={onPick}
      onCustom={() => {}}
      onAsk={() => {}}
      onClose={() => {}}
    />,
  );
  return onPick;
};

/** A label offered on hold, as the Speak dial screen would set it up. */
const offer = (label: string) => {
  const tag = actions.addTag(label, 'tag', '#2563eb')!;
  actions.toggleDialHoldTag(tag.id);
  return tag;
};

const IDEA = /^Record idea/;

describe('holding a seat on the dial', () => {
  it('says the layer is there, since nothing on the seat shows it', async () => {
    offer('work');
    await openDial();

    expect(screen.getByLabelText(/Record idea.*Hold to file it under a label\./)).toBeOnTheScreen();
  });

  it('promises nothing when no labels were chosen', async () => {
    await openDial();

    // A hold that did nothing would read as a hold that failed.
    expect(screen.getByLabelText(IDEA)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Hold to file it under a label/)).not.toBeOnTheScreen();
  });

  it('opens the chosen labels under the seat that was held', async () => {
    offer('work');
    offer('health');
    await openDial();

    expect(screen.queryByLabelText('File it under work')).not.toBeOnTheScreen();
    await fireEvent(screen.getByLabelText(IDEA), 'longPress');

    expect(screen.getByLabelText('File it under work')).toBeOnTheScreen();
    expect(screen.getByLabelText('File it under health')).toBeOnTheScreen();
  });

  it('files what is said under the label that was picked', async () => {
    const work = offer('work');
    const onPick = await openDial();

    await fireEvent(screen.getByLabelText(IDEA), 'longPress');
    await fireEvent.press(screen.getByLabelText('File it under work'));

    // The kind and the filing both settled before a word is said.
    // An idea files professional — see PROFESSIONAL_TYPES.
    expect(onPick).toHaveBeenCalledWith('idea', 'professional', [work.id]);
  });

  it('still files unlabelled on a plain tap', async () => {
    offer('work');
    const onPick = await openDial();

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalledWith('idea', 'professional');
  });

  it('shuts the layer rather than filing out from under the choice', async () => {
    offer('work');
    const onPick = await openDial();

    await fireEvent(screen.getByLabelText(IDEA), 'longPress');
    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('File it under work')).not.toBeOnTheScreen();
  });

  it('drops a label deleted after it was chosen', async () => {
    const work = offer('work');
    offer('health');
    actions.removeTag(work.id);
    await openDial();

    await fireEvent(screen.getByLabelText(IDEA), 'longPress');

    // An id nothing answers to would sit under the thumb doing nothing.
    expect(screen.queryByLabelText('File it under work')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('File it under health')).toBeOnTheScreen();
  });

  it('holds no more labels than the arc under a seat fits', () => {
    for (const label of ['one', 'two', 'three', 'four', 'five']) offer(label);

    // Oldest out when full, the same way the ring's own seats work.
    expect(getState().dial.holdTagIds).toHaveLength(4);
    expect(getState().dial.holdTagIds).not.toContain(
      getState().tags.find((t) => t.label === 'one')?.id,
    );
  });
});

/**
 * Which kinds the ring offers, changed from the ring.
 *
 * The screen that sets them has always existed and nothing led to it, so the
 * three words under the thumb read as the app's choice rather than one the
 * reader had already been given.
 */
describe('changing what the dial offers', () => {
  it('offers the way in, and only where there is somewhere to go', async () => {
    const onEdit = jest.fn();
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={() => {}}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
        onEdit={onEdit}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Edit what the dial offers'));
    expect(onEdit).toHaveBeenCalled();
  });

  it('says nothing where the host has nowhere to send it', async () => {
    await openDial();

    expect(screen.queryByLabelText('Edit what the dial offers')).not.toBeOnTheScreen();
  });
});

/**
 * The one door on this dial that goes the other way.
 *
 * Every seat here records something *at* the journal. The assistant talks *to*
 * it — what is still waiting, read my questions out, take this down — which is
 * why it is out of the fan with "Edit these" rather than being a seat.
 */
describe('talking to it instead of filing something', () => {
  it('sits on the ring itself, not in a corner', async () => {
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={() => {}}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
        onAssistant={() => {}}
      />,
    );

    // It was a capsule at the bottom of the screen, hard against the tab bar —
    // the part a thumb holding the microphone can least reach, for the one
    // thing on this dial somebody opens it to do.
    expect(await screen.findByText('Ask me')).toBeOnTheScreen();
  });

  it('is there whatever the seats are set to', async () => {
    // Every kind taken off the ring: the assistant is not one of them, so
    // nothing on the Speak dial screen can take it off.
    for (const key of getState().dial.basics ?? []) actions.toggleDialBasic(key);
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={() => {}}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
        onAssistant={() => {}}
      />,
    );

    expect(await screen.findByLabelText('Talk to the assistant')).toBeOnTheScreen();
  });

  it('offers the assistant beside the way to edit the seats', async () => {
    const onAssistant = jest.fn();
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={() => {}}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
        onEdit={() => {}}
        onAssistant={onAssistant}
      />,
    );

    // Both in the one corner: they were a capsule above a capsule, which put
    // the upper one into the arc the seats swing through and the lower one
    // hard against the tab bar.
    expect(screen.getByLabelText('Edit what the dial offers')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Talk to the assistant'));
    expect(onAssistant).toHaveBeenCalled();
  });

  it('says nothing where the host has no conversation to open', async () => {
    await openDial();

    expect(screen.queryByLabelText('Talk to the assistant')).not.toBeOnTheScreen();
  });
});

/**
 * The words on the ring, and the seats the user made.
 *
 * The seven the app ships are its kinds, not anybody's vocabulary: "Mood" is
 * the app's word for a feeling and "Person" its word for who you saw. A seat
 * renamed is still the kind behind it, and a seat made outright is a route
 * into one of those kinds under a name and a filing of the user's choosing.
 */
describe('seats the user named', () => {
  it('draws a renamed seat under the word it was given', async () => {
    actions.renameDialSeat('emotion', 'Feeling');
    await openDial();

    expect(screen.getByLabelText(/^Record feeling/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Record mood/)).not.toBeOnTheScreen();
  });

  it('keeps the kind behind a renamed seat', async () => {
    actions.renameDialSeat('idea', 'Spark');
    const onPick = await openDial();

    await fireEvent.press(screen.getByLabelText(/^Record spark/));

    // Renaming changes the word, not what it files.
    expect(onPick).toHaveBeenCalledWith('idea', 'professional');
  });

  it('files a made seat as its kind, under its labels', async () => {
    const health = actions.addTag('health', 'tag', '#2563eb')!;
    const gym = actions.addDialSeat('Gym', 'task', [health.id])!;
    actions.toggleDialBasic(gym.key);
    const onPick = await openDial();

    await fireEvent.press(screen.getByLabelText(/^Record gym/));

    // The whole point of making one: the kind and the filing settled by the tap.
    expect(onPick).toHaveBeenCalledWith('task', 'professional', [health.id]);
  });

  it('adds the held label to what a made seat already files under', async () => {
    const health = actions.addTag('health', 'tag', '#2563eb')!;
    const work = offer('work');
    const gym = actions.addDialSeat('Gym', 'task', [health.id])!;
    actions.toggleDialBasic(gym.key);
    const onPick = await openDial();

    await fireEvent(screen.getByLabelText(/^Record gym/), 'longPress');
    await fireEvent.press(screen.getByLabelText('File it under work'));

    // Both, or holding a label would file less than tapping does.
    expect(onPick).toHaveBeenCalledWith('task', 'professional', [health.id, work.id]);
  });

  it('refuses a second seat under a name already on the ring', () => {
    expect(actions.addDialSeat('Gym', 'task')).not.toBeNull();

    // Two seats reading the same word is a choice nobody can make.
    expect(actions.addDialSeat('gym', 'idea')).toBeNull();
    expect(actions.addDialSeat('Idea', 'idea')).toBeNull();
  });

  it('takes a deleted seat off the ring rather than shortening it silently', async () => {
    const gym = actions.addDialSeat('Gym', 'task')!;
    actions.toggleDialBasic(gym.key);
    expect(getState().dial.basics).toContain(gym.key);

    actions.removeDialSeat(gym.key);

    expect(getState().dial.basics).not.toContain(gym.key);
    await openDial();
    expect(screen.queryByLabelText(/^Record gym/)).not.toBeOnTheScreen();
  });

  it('puts a built-in back to the app’s word when the rename is cleared', () => {
    actions.renameDialSeat('emotion', 'Feeling');
    expect(getState().dial.labels.emotion).toBe('Feeling');

    actions.renameDialSeat('emotion', '');

    // Nothing left behind: an override that equals the app's word is no override.
    expect(getState().dial.labels.emotion).toBeUndefined();
  });
});

/**
 * The questions stand down while a seat is held.
 *
 * The layer of labels fans out from the seat rather than from the microphone,
 * so it crosses the arc the questions sit on and lands square across them. The
 * two are never being chosen between — you are holding one seat, settling what
 * to file it under — so a question under the layer is a card in the way of the
 * one you can actually reach.
 */
describe('the outer ring while a seat is held', () => {
  const ask = (id: string, question: string): Prompt => ({
    id,
    question,
    domain: 'personal',
    type: 'emotion',
  });

  const withAsks = async (onPick = jest.fn()) => {
    await render(
      <CaptureDial
        open
        pending={[ask('a', 'How did you sleep?'), ask('b', 'What did you eat?')]}
        onPick={onPick}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
      />,
    );
  };

  it('shows the questions when nothing is held', async () => {
    offer('work');
    await withAsks();

    expect(screen.getByLabelText('Answer: How did you sleep?')).toBeOnTheScreen();
    expect(screen.getByLabelText('Answer: What did you eat?')).toBeOnTheScreen();
  });

  it('takes them off the arc the layer is about to cover', async () => {
    offer('work');
    await withAsks();

    await fireEvent(screen.getByLabelText(IDEA), 'longPress');

    expect(screen.getByLabelText('File it under work')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Answer: How did you sleep?')).not.toBeOnTheScreen();
  });

  it('puts them back when the hold ends', async () => {
    offer('work');
    await withAsks();

    await fireEvent(screen.getByLabelText(IDEA), 'longPress');
    // Tapping the held seat again shuts the layer — see the note on onPress.
    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(screen.getByLabelText('Answer: How did you sleep?')).toBeOnTheScreen();
  });
});

/**
 * A seat that asks instead of recording.
 *
 * A template is the same entry arrived at by being asked: the questions are
 * read out one at a time and the answers written up as one record. The dial is
 * where people reach when they want to file something, so the interviews they
 * wrote have to be reachable from it — and the seat that already says "Idea"
 * is where an interview called "Idea" belongs.
 */
describe('a seat with a template behind it', () => {
  const openDial = async (onInterview = jest.fn(), onPick = jest.fn()) => {
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={onPick}
        onInterview={onInterview}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
      />,
    );
    return { onInterview, onPick };
  };

  /** A template with a question in it, so the name match will offer it. */
  const write = (label: string, question = 'What is the idea?') => {
    const template = actions.addTemplate(label)!;
    actions.addTemplateQuestion(template.id, question);
    return getState().templates.find((t) => t.id === template.id)!;
  };

  it('asks the template that shares the seat’s name', async () => {
    const template = write('Idea');
    const { onInterview, onPick } = await openDial();

    await fireEvent.press(screen.getByLabelText(/^Answer questions about idea/));

    expect(onInterview).toHaveBeenCalledWith(template, undefined);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('records as it always did when nothing shares the name', async () => {
    write('Workout debrief');
    const { onInterview, onPick } = await openDial();

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalled();
    expect(onInterview).not.toHaveBeenCalled();
  });

  it('leaves an empty template alone', async () => {
    // Nothing to ask: the run would end the moment it opened, which reads as
    // the dial being broken rather than as a template being unfinished.
    actions.addTemplate('Idea');
    const { onInterview, onPick } = await openDial();

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalled();
    expect(onInterview).not.toHaveBeenCalled();
  });

  it('takes a seat pinned to the microphone at its word', async () => {
    write('Idea');
    actions.setDialSeatTemplate('idea', 'mic');
    const { onInterview, onPick } = await openDial();

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalled();
    expect(onInterview).not.toHaveBeenCalled();
  });

  it('asks the template it was pointed at, whatever it is called', async () => {
    const debrief = write('Workout debrief', 'How did it go?');
    actions.setDialSeatTemplate('idea', debrief.id);
    const { onInterview } = await openDial();

    await fireEvent.press(screen.getByLabelText(/^Answer questions about idea/));

    expect(onInterview).toHaveBeenCalledWith(debrief, undefined);
  });

  it('falls back to the microphone once that template is deleted', async () => {
    const debrief = write('Workout debrief');
    actions.setDialSeatTemplate('idea', debrief.id);
    actions.removeTemplate(debrief.id);
    const { onInterview, onPick } = await openDial();

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalled();
    expect(onInterview).not.toHaveBeenCalled();
    // And the binding is let go of, so the settings agree with the dial.
    expect(getState().dial.seatTemplates?.idea).toBeUndefined();
  });

  it('carries the label chosen on a hold into the interview', async () => {
    const template = write('Idea');
    const tag = offer('work');
    const { onInterview } = await openDial();

    await fireEvent(screen.getByLabelText(/^Answer questions about idea/), 'longPress');
    await fireEvent.press(screen.getByLabelText('File it under work'));

    expect(onInterview).toHaveBeenCalledWith(template, [tag.id]);
  });

  it('records when the caller has nowhere to put an interview', async () => {
    write('Idea');
    const onPick = jest.fn();
    await render(
      <CaptureDial
        open
        pending={[]}
        onPick={onPick}
        onCustom={() => {}}
        onAsk={() => {}}
        onClose={() => {}}
      />,
    );

    await fireEvent.press(screen.getByLabelText(IDEA));

    expect(onPick).toHaveBeenCalled();
  });
});
