import { COMMANDS, matchCommands, slashOf } from '../commands';
import { jumpTo, slotOf, slotsFor, startIntake, take } from '../intake';

/**
 * The slash menu's own rules.
 *
 * Two things matter here and the second is the reason for the first. One: a
 * command is matched rather than guessed at — that is the whole difference
 * between this and the sentence matcher, and the reason it is worth having a
 * quiet way in at all. Two: nothing is ever offered where it cannot work.
 * A row that appears and then does nothing is worse than a row that is
 * missing, because the person has already decided by the time they tap it.
 */

const NOW = new Date('2026-09-16T14:30:00');

describe('telling a command from a sentence', () => {
  it('reads the query out of what is being typed', () => {
    expect(slashOf('/')).toBe('');
    expect(slashOf('/dead')).toBe('dead');
    expect(slashOf('/CATEGORY')).toBe('category');
  });

  it('leaves prose alone', () => {
    expect(slashOf('log a meeting')).toBeNull();
    // A space means they have gone back to writing a sentence, and swallowing
    // it into a menu would lose what they wrote.
    expect(slashOf('/task list for Priya')).toBeNull();
  });
});

describe('what the menu offers', () => {
  it('offers the kinds only with nothing in progress', () => {
    // Starting a meeting halfway through taking down a meal would throw the
    // meal away, and a shortcut that destroys what you were doing is not one.
    const talking = matchCommands('', 'talking').map((c) => c.key);
    expect(talking).toEqual(expect.arrayContaining(['meeting', 'task', 'idea', 'workout']));

    const mid = matchCommands('', 'intake', ['subject', 'category', 'tags']).map((c) => c.key);
    expect(mid).not.toContain('meeting');
  });

  it('offers the filing only when something is being filed', () => {
    expect(matchCommands('', 'talking').map((c) => c.key)).not.toContain('category');
    expect(matchCommands('', 'intake', ['category', 'tags']).map((c) => c.key)).toContain(
      'category',
    );
    expect(matchCommands('', 'sorted', ['category', 'tags']).map((c) => c.key)).toContain('tags');
  });

  it('offers a deadline only where the run actually has one', () => {
    // A task has a "when is it owed"; a meeting has no slot for one at all.
    const task = slotsFor('task').map((slot) => slot.id);
    const meeting = slotsFor('meeting').map((slot) => slot.id);

    expect(matchCommands('', 'intake', task).map((c) => c.key)).toContain('deadline');
    expect(matchCommands('', 'intake', meeting).map((c) => c.key)).not.toContain('deadline');
  });

  it('narrows by prefix, and by the other word somebody might reach for', () => {
    const slots = slotsFor('task').map((slot) => slot.id);
    expect(matchCommands('dea', 'intake', slots).map((c) => c.key)).toEqual(['deadline']);
    // "due" is how half of people would look for it.
    expect(matchCommands('due', 'intake', slots).map((c) => c.key)).toEqual(['deadline']);
    expect(matchCommands('cancel', 'intake', slots).map((c) => c.key)).toEqual(['drop']);
  });

  it('keeps the table order so the list does not reshuffle under a thumb', () => {
    const keys = matchCommands('', 'talking').map((c) => c.key);
    const table = COMMANDS.filter((c) => c.where.includes('talking')).map((c) => c.key);
    expect(keys).toEqual(table);
  });

  it('comes back empty for a command that does not exist', () => {
    expect(matchCommands('zzz', 'talking')).toEqual([]);
  });

  it('gives every row a key of its own, in each place it is offered', () => {
    // Unique per context rather than across the table: `/tags` means "pick the
    // labels" wherever it appears, and the row that does it differs by screen.
    for (const where of ['talking', 'intake', 'sorted', 'composer'] as const) {
      const here = COMMANDS.filter((c) => c.where.includes(where)).map((c) => c.key);
      expect(new Set(here).size).toBe(here.length);
    }
  });

  it('offers the sheet its own controls by name', () => {
    // A row of round glyphs is four things you have to already know.
    const sheet = matchCommands('', 'composer', ['tasks']).map((c) => c.key);
    expect(sheet).toEqual(
      expect.arrayContaining(['idea', 'task', 'date', 'time', 'priority', 'category', 'tags', 'todo', 'save']),
    );
    // And nothing that belongs to a conversation it is not part of.
    expect(sheet).not.toContain('skip');
    expect(sheet).not.toContain('questions');
  });

  it('keeps the sheet’s task list off the kinds that cannot carry one', () => {
    expect(matchCommands('', 'composer', ['tasks']).map((c) => c.key)).toContain('todo');
    expect(matchCommands('', 'composer', []).map((c) => c.key)).not.toContain('todo');
  });
});

describe('going straight to one question', () => {
  it('lands on the named question wherever it sits', () => {
    const intake = startIntake('task', undefined, NOW);
    expect(slotOf(jumpTo(intake, 'category'))?.id).toBe('category');
    expect(slotOf(jumpTo(intake, 'when'))?.id).toBe('when');
  });

  it('goes back to one that has already been answered', () => {
    // Every other move lands on the next question still needing an answer,
    // which is right when the conversation is driving. Here the person named
    // the question, and being bounced past it would overrule them.
    let intake = take(startIntake('task', undefined, NOW), 'Call the dentist');
    intake = take(intake, 'tomorrow');
    expect(slotOf(intake)?.id).toBe('category');

    expect(slotOf(jumpTo(intake, 'when'))?.id).toBe('when');
  });

  it('leaves the run alone for a question this kind does not have', () => {
    const meeting = startIntake('meeting', undefined, NOW);
    expect(jumpTo(meeting, 'when')).toBe(meeting);
  });
});
