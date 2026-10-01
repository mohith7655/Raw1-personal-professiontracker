import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TemplatesScreen } from '../TemplatesScreen';
import { actions, getState, unloadStore } from '../../store';

/**
 * Where a template's runs are filed, decided once on the template.
 *
 * The questions show themselves during a run. The filing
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
  const template = actions.addTemplate('Standup');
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

    // The shared filing control, first in the editor — see RULES.md §10.
    expect(screen.getByText('Categories')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });

  it('offers the labels beside the heading, once it is chosen', async () => {
    setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    // The heading first: a label is read against it, so none is offered
    // before it — and then they sit on the heading's own row.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Category Health'));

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
    expect(
      screen.getAllByText(/^(Health|#sleep)$/).map((node) => node.props.children),
    ).toEqual(['Health', '#sleep']);
    expect(saved(template.id)?.tagIds).toEqual([health.id, sleep.id]);
  });

  it('draws each of them beside its icon, as they are drawn everywhere else', async () => {
    const { template, health, sleep } = setUp();
    actions.updateTemplate(template.id, { tagIds: [health.id, sleep.id] });
    await open();

    // It was a line of grey words in the summary: the one place a label was
    // met without the icon and the colour it wears on every other screen.
    expect(screen.getAllByTestId('tag-glyph', { includeHiddenElements: true })).toHaveLength(2);
  });

  it('says nothing at all about filing when there is none', async () => {
    setUp();
    await open();

    // Not "files nowhere": an unfiled template is the ordinary case, so the
    // summary simply stops after what it does have to say.
    expect(screen.getByText(/1 question/)).toBeOnTheScreen();
    expect(screen.queryByText(/#/)).not.toBeOnTheScreen();
  });

  it('says how many questions it asks, and not a kind or a voice it no longer has', async () => {
    setUp();
    await open();

    expect(screen.getByText('1 question')).toBeOnTheScreen();
    expect(screen.queryByText(/Record:/)).not.toBeOnTheScreen();
    expect(screen.queryByText(/alloy/)).not.toBeOnTheScreen();
  });
});

/**
 * Which of the journal's lists a run lands in — read off its filing.
 *
 * It was a row of five record types and a row of ten voices on every
 * template. The owner's call: the category and tags already say what it is,
 * and a run is read in the default voice. If a picker came back, a template
 * would again be filed twice in two vocabularies that rarely agree.
 */
describe('what a run becomes', () => {
  it('asks for no record type and no voice', async () => {
    setUp();
    await open();
    await fireEvent.press(screen.getByText('Standup'));

    expect(screen.queryByText('RECORD TYPE')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Files as Meeting')).not.toBeOnTheScreen();
    expect(screen.queryByText('VOICE')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Voice alloy')).not.toBeOnTheScreen();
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
