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
    expect(slashOf('/DEADLINE')).toBe('deadline');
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

    const mid = matchCommands('', 'intake', ['subject']).map((c) => c.key);
    expect(mid).not.toContain('meeting');
  });

  it('offers no filing command, because the filing is never a question', () => {
    // The picker is on screen for the whole run; `/category` and `/tags`
    // jumped to questions that asked for what it already showed.
    for (const where of ['talking', 'intake', 'sorted'] as const) {
      const keys = matchCommands('', where, slotsFor('meeting').map((s) => s.id)).map((c) => c.key);
      expect(keys).not.toContain('category');
      expect(keys).not.toContain('tags');
    }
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
    // Unique per context rather than across the table: `/drop` means "put it
    // down" wherever it appears, and what it puts down differs by screen.
    for (const where of ['talking', 'intake', 'sorted'] as const) {
      const here = COMMANDS.filter((c) => c.where.includes(where)).map((c) => c.key);
      expect(new Set(here).size).toBe(here.length);
    }
  });

  it('is not offered on the sheet an entry is typed into', () => {
    // It was, and its rows were the names of the round buttons under that
    // sheet's fields — which made a menu you had to know to summon by typing a
    // slash the only thing saying what those buttons did. The words went onto
    // the buttons, and a slash typed there is now just a slash.
    expect(COMMANDS.every((c) => !(c.where as string[]).includes('composer'))).toBe(true);
  });
});

describe('going straight to one question', () => {
  it('lands on the named question wherever it sits', () => {
    const intake = startIntake('idea', undefined, NOW);
    expect(slotOf(jumpTo(intake, 'tasks'))?.id).toBe('tasks');
    expect(slotOf(jumpTo(intake, 'when'))?.id).toBe('when');
  });

  it('goes back to one that has already been answered', () => {
    // Every other move lands on the next question still needing an answer,
    // which is right when the conversation is driving. Here the person named
    // the question, and being bounced past it would overrule them.
    let intake = take(startIntake('idea', undefined, NOW), 'A shared deck template');
    intake = take(intake, 'so nobody rebuilds it');
    intake = take(intake, 'tomorrow');
    expect(slotOf(intake)?.id).toBe('tasks');

    expect(slotOf(jumpTo(intake, 'when'))?.id).toBe('when');
  });

  it('leaves the run alone for a question this kind does not have', () => {
    const meeting = startIntake('meeting', undefined, NOW);
    expect(jumpTo(meeting, 'when')).toBe(meeting);
  });
});
