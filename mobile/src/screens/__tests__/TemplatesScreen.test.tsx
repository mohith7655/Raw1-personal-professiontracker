import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TemplatesScreen } from '../TemplatesScreen';
import { actions, getState, unloadStore } from '../../store';

/**
 * Where a template's runs are filed, decided once on the template.
 *
 * The questions and the voice both show themselves during a run. The filing
 * does not — it lands on the entry after the interview is over — so the
 * thing worth pinning here is that it can be chosen without running anything,
 * that it survives on the row when the editor is shut again, and that a run
 * actually leaves with it. A picker whose answer never reached the interview
 * would be decoration that reads as a setting.
 */

jest.mock('../../speech', () => ({ say: jest.fn(async () => 'spoke'), hush: jest.fn() }));

beforeEach(() => {
  unloadStore();
});

// Awaited: `render` resolves in this harness, and `screen` is not bound until
// it has — an unawaited one reads as "render has not been called".
const open = async (onRun = jest.fn()) => {
  await render(<TemplatesScreen onBack={() => {}} onRun={onRun} />);
  return { onRun };
};

/** A template with a heading and a label already available to file under. */
const setUp = () => {
  const template = actions.addTemplate('Standup', 'meeting');
  // One question, because Run is dead on a template that asks nothing.
  actions.addTemplateQuestion(template!.id, 'What moved yesterday?');
  const health = actions.addTag('Health', 'box', '#111', undefined, 'category');
  const sleep = actions.addTag('Sleep', 'moon', '#0a0', health?.id, 'tag');
  return { template: template!, health: health!, sleep: sleep! };
};

const saved = (id: string) => getState().templates.find((t) => t.id === id);

describe('where a template files', () => {
  it('offers the headings inside the editor, and nowhere else', async () => {
    setUp();
    await open();

    // Shut, the picker is not drawn: the row is a list entry until it is opened.
    expect(screen.queryByLabelText('Category Health')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Standup'));

    expect(screen.getByText('WHERE A RUN FILES')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });

  it('holds the labels back until there is a heading to read them against', async () => {
    setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    // A tag only means anything inside its own category — two people can both
    // have "Sleep", one under Health and one under Work. Offered before the
    // heading that narrows them, the right word and the wrong one look alike.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(screen.queryByText('TAGS')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Category Health'));

    // And they arrive the moment they are answerable.
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });

  it('offers only the labels that live under the heading chosen', async () => {
    const { health } = setUp();
    const work = actions.addTag('Work', 'box', '#222', undefined, 'category');
    actions.addTag('Standup', 'sun', '#00a', work?.id, 'tag');
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    await fireEvent.press(screen.getByLabelText(`Category ${health.label}`));

    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    // Work's own label is not Health's to offer.
    expect(screen.queryByLabelText('Tag Standup')).not.toBeOnTheScreen();
  });

  it('files the template under the heading that was picked', async () => {
    const { template, health } = setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(saved(template.id)?.tagIds).toEqual([health.id]);
  });

  it('keeps the labels beside the heading rather than instead of it', async () => {
    const { template, health, sleep } = setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    expect(saved(template.id)?.tagIds).toEqual([health.id, sleep.id]);
  });

  it('takes a label back off when it is pressed again', async () => {
    const { template, health, sleep } = setUp();
    // Already filed, so the labels are drawn: the heading is the thing that
    // has to come first, and this one has come.
    actions.updateTemplate(template.id, { tagIds: [health.id, sleep.id] });
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    // The chosen chip is the way off: pressing a label that is already on
    // takes it back, which is the only edit left once it has been picked.
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    expect(saved(template.id)?.tagIds).toEqual([health.id]);
  });
});

describe('the row with the editor shut', () => {
  it('says what it files under, so it need not be opened to find out', async () => {
    const { template, health, sleep } = setUp();
    actions.updateTemplate(template.id, { tagIds: [health.id, sleep.id] });
    await open();

    // The heading bare and first, its labels hashed after it — the shapes the
    // picker draws them in, so the shut row is recognisably the same fact.
    expect(screen.getByText(/Health #sleep/)).toBeOnTheScreen();
    expect(saved(template.id)?.tagIds).toEqual([health.id, sleep.id]);
  });

  it('says nothing at all about filing when there is none', async () => {
    setUp();
    await open();

    // Not "files nowhere": an unfiled template is the ordinary case, so the
    // summary simply stops after what it does have to say.
    expect(screen.getByText(/1 question/)).toBeOnTheScreen();
    expect(screen.queryByText(/#/)).not.toBeOnTheScreen();
  });

  it('reports the kind a run becomes, which is asked for again', async () => {
    setUp();
    await open();

    // The one setting here whose effect is invisible until a run has already
    // filed, so the row whose job is to be skimmed is the cheapest place to
    // notice it is pointed at the wrong list.
    expect(screen.getByText(/Meeting/)).toBeOnTheScreen();
  });
});

/**
 * Which of the journal's lists a run lands in.
 *
 * Asked again after a spell of not being. The reasoning for taking it away was
 * that the heading already says where a run belongs — but a heading is what a
 * record is *about*, and the kind is which list it is *in*, and no heading is
 * consulted when the record is made: `fileEntry` is handed the kind and
 * nothing else. Left at its default, an interview plainly about a meeting
 * files under #work as an Idea, the row reads "idea", and the Meetings list
 * stays empty however many meetings were held.
 */
describe('what a run becomes', () => {
  it('offers the kinds inside the editor, and nowhere else', async () => {
    setUp();
    await open();

    // Shut, the row is a list entry until it is opened — the same rule the
    // filing picker above follows.
    expect(screen.queryByLabelText('Files as Meeting')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Standup'));

    expect(screen.getByText('WHAT A RUN BECOMES')).toBeOnTheScreen();
    expect(screen.getByLabelText('Files as Meeting')).toBeOnTheScreen();
  });

  it('changes which list a run files into', async () => {
    const { template } = setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    await fireEvent.press(screen.getByLabelText('Files as Task'));

    expect(saved(template.id)?.type).toBe('task');
  });

  it('leaves out the two kinds a template cannot file', async () => {
    setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    // A feeling and a night are answered on their own scales and never arrive
    // through a template — see `fileEntry`, which would file either as an idea.
    expect(screen.queryByLabelText('Files as Emotion')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Files as Sleep')).not.toBeOnTheScreen();
  });
});

describe('running one', () => {
  it('hands the run a template with its filing already on it', async () => {
    const { template, health } = setUp();
    actions.updateTemplate(template.id, { tagIds: [health.id] });
    const { onRun } = await open();

    await fireEvent.press(screen.getByLabelText('Run Standup'));

    expect(onRun).toHaveBeenCalledWith(expect.objectContaining({ tagIds: [health.id] }));
  });
});
