import { dueAutomations, holds, readingFor, saidAs } from '../automations';
import { actions, getState, unloadStore } from '../../store';
import type { Automation, AutomationWhen } from '../../types';

/**
 * Rules that write into the journal without being asked.
 *
 * Sleep has always arrived this way — the watch records it, Health Connect
 * hands it over, and the journal has a night in it before anybody is awake to
 * be asked. An automation is that arrangement offered for everything else the
 * phone already knows: WHEN something is so, THEN record this.
 */
beforeEach(() => {
  unloadStore();
});

const DATE = '2026-09-10';
const EVENING = new Date('2026-09-10T21:30:00');

const measured = (over: Record<string, number> = {}) =>
  actions.importMetrics([{ date: DATE, steps: 8432, ...over }]);

const rule = (over: Partial<Omit<Automation, 'id' | 'enabled'>> = {}) =>
  actions.addAutomation({
    label: 'Steps',
    when: { kind: 'metric', measure: 'steps', test: 'recorded' },
    then: { kind: 'entry', type: 'idea', text: 'Walked {value} steps' },
    ...over,
  })!;

const due = (now = EVENING) => dueAutomations(getState(), DATE, now);

describe('readingFor', () => {
  it('gathers the day from the two records it is spread across', () => {
    measured({ hrv: 41 });
    actions.logSleep(7.5, 1.2, DATE);

    // A rule should not have to know that steps live on the metrics and hours
    // live on the night.
    expect(readingFor(getState(), DATE)).toMatchObject({
      steps: 8432,
      hrv: 41,
      sleepHours: 7.5,
      deepHours: 1.2,
    });
  });

  it('leaves out what was never measured', () => {
    measured();
    expect(readingFor(getState(), DATE).hrv).toBeUndefined();
  });
});

describe('holds', () => {
  const reading = { steps: 8432 };
  const when = (over: Partial<AutomationWhen>) =>
    ({ kind: 'metric', measure: 'steps', test: 'recorded', ...over }) as AutomationWhen;

  it('is true when a measure was recorded at all', () => {
    expect(holds(when({}), reading, getState(), DATE)).toBe(true);
  });

  it('compares a number when asked to', () => {
    expect(holds(when({ test: 'over', value: 8000 }), reading, getState(), DATE)).toBe(true);
    expect(holds(when({ test: 'over', value: 9000 }), reading, getState(), DATE)).toBe(false);
    expect(holds(when({ test: 'under', value: 9000 }), reading, getState(), DATE)).toBe(true);
  });

  it('is false for a measure nobody recorded, under included', () => {
    // "Fewer than three thousand steps" is a claim about a day that was
    // measured. Reading an absent measure as nought is how a rule about a
    // quiet day fires on every day the phone was left on the side.
    expect(holds(when({ test: 'under', value: 3000 }), {}, getState(), DATE)).toBe(false);
    expect(holds(when({}), {}, getState(), DATE)).toBe(false);
  });
});

describe('saidAs', () => {
  const when: AutomationWhen = { kind: 'metric', measure: 'steps', test: 'recorded' };

  it('puts the figure into the words', () => {
    expect(saidAs('Walked {value} steps', when, { steps: 8432 })).toBe('Walked 8,432 steps');
  });

  it('keeps a decimal on the measures that are fractions of something', () => {
    const hours: AutomationWhen = { kind: 'metric', measure: 'sleepHours', test: 'recorded' };
    expect(saidAs('{value}h slept', hours, { sleepHours: 7.46 })).toBe('7.5h slept');
  });

  it('leaves the words alone when there is no figure to put in', () => {
    expect(saidAs('A long walk', when, { steps: 100 })).toBe('A long walk');
  });
});

describe('which rules are due', () => {
  it('fires one whose condition holds', () => {
    measured();
    rule();

    expect(due().map((d) => d.said)).toEqual(['Walked 8,432 steps']);
  });

  it('leaves alone one whose condition does not', () => {
    measured({ steps: 400 });
    rule({ when: { kind: 'metric', measure: 'steps', test: 'over', value: 10000 } });

    expect(due()).toEqual([]);
  });

  it('never fires one that is switched off', () => {
    measured();
    const made = rule();
    actions.updateAutomation(made.id, { enabled: false });

    expect(due()).toEqual([]);
  });

  it('holds a rule back until its own hour', () => {
    measured({ steps: 400 });
    rule({
      when: { kind: 'metric', measure: 'steps', test: 'under', value: 3000 },
      at: '21:00',
    });

    // False all morning on every day that ends up walking ten thousand, and a
    // rule that fired on the strength of a morning could not take it back.
    expect(dueAutomations(getState(), DATE, new Date('2026-09-10T09:00:00'))).toEqual([]);
    expect(dueAutomations(getState(), DATE, EVENING)).toHaveLength(1);
  });

  it('decides a rule with no hour as soon as it is true', () => {
    measured();
    rule();

    expect(dueAutomations(getState(), DATE, new Date('2026-09-10T06:00:00'))).toHaveLength(1);
  });

  it('obeys the days it runs on', () => {
    measured();
    // The 10th of September 2026 is a Thursday, so a weekend rule is not due.
    rule({ days: [0, 6] });

    expect(due()).toEqual([]);
  });
});

describe('running them', () => {
  it('files what the rule says, in the list it names', () => {
    measured();
    const made = rule();

    expect(actions.runAutomations(DATE, due())).toBe(1);
    expect(getState().ideas.map((i) => i.text)).toEqual(['Walked 8,432 steps']);
    expect(made.id).toBeDefined();
  });

  it('does not fire the same rule twice in a day', () => {
    measured();
    rule();
    actions.runAutomations(DATE, due());

    // The app syncs and re-evaluates on every foreground, so "again" is not a
    // rare case — it is every time the phone is picked up.
    expect(due()).toEqual([]);
    expect(actions.runAutomations(DATE, due())).toBe(0);
    expect(getState().ideas).toHaveLength(1);
  });

  it('carries the labels the rule files under', () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    measured();
    rule({ tagIds: [health.id] });

    actions.runAutomations(DATE, due());
    expect(getState().ideas[0].tagIds).toEqual([health.id]);
  });

  it('writes nothing itself when the rule raises a question instead', () => {
    measured();
    rule({ then: { kind: 'ask', question: 'How was the walk?' } });

    actions.runAutomations(DATE, due());
    // What it does is put the question in front of you; your answer is the
    // record. But it still counts as fired, or it would ask every foreground.
    expect(getState().ideas).toEqual([]);
    expect(due()).toEqual([]);
  });

  it('files into the other lists when it is told to', () => {
    measured();
    rule({ then: { kind: 'entry', type: 'task', text: 'Log the walk' } });

    actions.runAutomations(DATE, due());
    expect(getState().tasks.map((t) => t.text)).toEqual(['Log the walk']);
  });

  it('keeps what a deleted rule already wrote', () => {
    measured();
    const made = rule();
    actions.runAutomations(DATE, due());

    actions.removeAutomation(made.id);

    // Those are entries in the journal, made by a rule but no longer belonging
    // to it. Deleting a rule is not a licence to delete a fortnight of records.
    expect(getState().ideas).toHaveLength(1);
    expect(getState().automations).toEqual([]);
  });
});
