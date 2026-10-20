import {
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type Idea,
  type Meal,
  type Meeting,
  type Night,
  type Person,
  type Place,
  type State,
  type Task,
  type Trip,
  type Visit,
} from '../types';
import { dayKey, epochAt, fromMinutes } from './date';
import { END_OF_DAY } from './deadline';
import { uuid } from './uuid';
import { sampleDefinitions } from './sampleDefinitions';

/**
 * A journal that looks lived in, for testing against.
 *
 * Built on the device rather than written into the database, and that is not a
 * convenience — it is the only place it can work. The cloud is a strict mirror
 * of one phone: `pushState` upserts what the device holds and then *deletes
 * every row the device did not send*. Seeding Supabase directly therefore
 * survives exactly until that phone next syncs, which is minutes.
 *
 * So this builds a whole `State` and the store commits it in one go. The
 * ordinary push then mirrors the lot up — see `lib/cloudShape`.
 *
 * Deterministic: the same call makes the same journal, so a bug found against
 * it can be found again.
 */

// ── a repeatable shuffle ──────────────────────────────────────────────
let seed = 20260903;
const reset = () => {
  seed = 20260903;
};
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
const round1 = (n: number) => Math.round(n * 10) / 10;
const chance = (p: number) => rnd() < p;

/** How far back the journal runs. Two months reads as a habit; a week does not. */
const DAYS = 90;

const dayAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

// ── what it is written about ──────────────────────────────────────────
const MOODS = ['JOY', 'CALM', 'FOCUS', 'GRATEFUL', 'ANXIETY', 'TIRED', 'RESTLESS', 'LOW'];

const BREAKFAST = [
  'oats with banana and peanut butter', 'two eggs on sourdough',
  'greek yoghurt and berries', 'masala omelette and chai',
  'protein shake and an apple', 'idli with sambar',
];
const LUNCH = [
  'grain bowl and iced tea', 'chicken salad wrap', 'dal, rice and salad',
  'leftover pasta at my desk', 'poke bowl from downstairs', 'paneer roll and a lassi',
];
const DINNER = [
  'grilled salmon and greens', 'stir fry with tofu', 'rajma chawal',
  'roast chicken and potatoes', 'ramen at the place on 5th', 'khichdi, felt like something plain',
];
const SNACK = ['handful of almonds', 'dark chocolate and coffee', 'banana before the gym', 'cold brew'];

const IDEAS = [
  'Ship a weekly digest — one screen of the week, nothing configurable',
  'Let a question be duplicated instead of retyped from scratch',
  'The check-in should open on whatever it is nearest to, not always the morning',
  'Voice capture could offer the last three tags used, not all of them',
  'A quiet-week mode that keeps the journal but stops every nudge',
  'Colour the day rail by how much of it was answered, not how much happened',
  'Export a month as a single markdown file',
  'Search should look inside answers, not only questions',
  'Let a routine be paused until a date rather than switched off and forgotten',
  'Meeting notes could suggest the follow-up task automatically',
  'Tags need a merge — there is Work and work and Office',
  'Sleep insight should say what changed, not what the average is',
  'The timeline could collapse a run of similar entries',
  'Let the dial be reordered by how often each seat is actually used',
  'Cache the last transcript so a failed upload can be retried',
  'Retire questions nobody has answered in a fortnight',
  'Let a trigger fire on leaving a place as well as arriving',
  'A "this time last month" line on the dashboard',
  'Batch the evening nudges into one instead of four',
];

const TASKS: [string, boolean][] = [
  ['Send the Atlas deck to Priya', true], ['Book the dentist', false],
  ['Review the pull request on the sync layer', true], ['Renew the domain', true],
  ['Write up the September game plan', false], ['Call the bank about the card', true],
  ['Draft the freelance influencer template with Juan', false],
  ['Pay the quarterly tax', true], ['Move the standup to 09:30', true],
  ['Reply to Marco about the roadmap', false], ['Back up the old laptop', false],
  ['Cancel the unused subscription', true], ['Fix the flaky notification test', true],
  ['Plan the offsite agenda', false], ['Send the invoice for August', true],
  ['Book the flights for October', false], ['Write the retro notes', true],
  ['Get the car serviced', false], ['Ask Sarah about the design review', true],
  ['Chase the missing receipt', false], ['Buy running shoes', false],
  ['Read the Supabase RLS docs properly', true], ['Tidy the tag list', false],
];

const MEETINGS = [
  'Standup with the team', 'Design review · onboarding flow',
  'Sync with Juan on the September game plan', '1:1 with Priya',
  'Quarterly planning', 'Client call · Atlas', 'Retro',
  'Coffee with Marco about the roadmap', 'Interview · backend candidate',
  'Product review with the design team', 'Kickoff · influencer template',
  'Catch-up with Sarah', 'All-hands', 'Pairing on the sync layer',
  'Sprint planning', 'Content review with marketing', 'Offsite planning',
];

const PEOPLE: [string, string][] = [
  ['Priya Raman', 'met Priya from design at the product meetup, she runs their design system'],
  ['Marco', 'caught up with Marco about the roadmap over coffee, he wants in on the offsite'],
  ['Juan', 'met Juan to talk the September game plan and the influencer template'],
  ['Sarah', 'Sarah from the design team, good support during the review'],
  ['Aditi', 'met Aditi at the coworking space, she is building something in health data'],
  ['Tom Whitfield', 'introduced to Tom at the vendor demo, handles their partnerships'],
  ['Nadia', 'spoke with Nadia about the contract renewal, she will send terms'],
  ['Kenji', 'sat next to Kenji at the conference, works on offline-first sync'],
];

type Seeded = Pick<
  State,
  | 'nights' | 'metrics' | 'emotions' | 'meals' | 'people' | 'ideas' | 'tasks'
  | 'meetings' | 'projects' | 'hydration' | 'breaks' | 'asks' | 'places'
  | 'triggers' | 'routines' | 'tags' | 'templates' | 'reminders' | 'goals' | 'dial'
  | 'sleepSync' | 'autoCheckIn' | 'feels' | 'visits' | 'trips'
  | 'answered' | 'skipped'
>;

/**
 * The whole journal, ready to commit.
 *
 * Returns a complete `State` rather than calling actions one at a time: six
 * hundred separate commits would each write the journal to disk and wake every
 * screen watching it, which on a real phone is a visible freeze.
 */
export function seedJournal(): Seeded {
  reset();

  // ── the vocabulary, first: everything else files against it ─────────
  const { tags, asks, routines, places, triggers, templates, breaks } = sampleDefinitions();
  const workday = routines[0];
  const tagId = (label: string) => tags.find((tag) => tag.label === label)?.id;

  // ── ninety days of it ───────────────────────────────────────────────
  const nights: Night[] = [];
  const metrics: State['metrics'] = {};
  const emotions: Record<string, string[]> = {};
  const hydration: Record<string, number> = {};
  const meals: Meal[] = [];
  const ideas: Idea[] = [];
  const tasks: Task[] = [];
  const meetings: Meeting[] = [];

  const workTags = [tagId('Work')!];
  const foodTags = [tagId('Health')!, tagId('Food')!];

  for (let i = 0; i < DAYS; i += 1) {
    const d = dayAgo(i);
    const date = dayKey(d);
    const off = d.getDay() === 0 || d.getDay() === 6;

    const rough = chance(0.12);
    const total = round1(rough ? between(4.4, 5.6) : between(off ? 7.2 : 6.2, off ? 9 : 8.1));
    const bed = Math.round(between(22 * 60 + 20, 24 * 60 + 40));
    nights.push({
      date,
      total,
      deep: round1(Math.min(total, between(0.9, 2.1))),
      bed: fromMinutes(bed),
      wake: fromMinutes(bed + total * 60),
    });

    metrics[date] = {
      date,
      steps: Math.round(between(off ? 3200 : 5200, off ? 13500 : 11800)),
      distance: Math.round(between(2600, 9200)),
      floors: Math.round(between(2, 18)),
      activeKcal: Math.round(between(280, 780)),
      totalKcal: Math.round(between(1900, 2750)),
      exerciseMinutes: Math.round(between(0, 68)),
      restingHr: Math.round(between(52, 64)),
      avgHr: Math.round(between(68, 84)),
      minHr: Math.round(between(46, 55)),
      maxHr: Math.round(between(118, 168)),
      hrv: round1(between(28, 74)),
      spo2: round1(between(95, 99)),
    } as State['metrics'][string];

    hydration[date] = (4 + Math.floor(rnd() * 8)) * 250;

    if (chance(0.86)) {
      const first = rough ? pick(['TIRED', 'LOW', 'RESTLESS']) : pick(MOODS);
      emotions[date] = chance(0.38) ? [first, pick(MOODS.filter((m) => m !== first))] : [first];
    }

    const meal = (text: string, mins: number) =>
      meals.push({ id: uuid(), date, time: fromMinutes(Math.round(mins)), text, tagIds: foodTags });
    if (chance(0.82)) meal(pick(BREAKFAST), between(7 * 60 + 20, 9 * 60 + 30));
    if (chance(off ? 0.6 : 0.88)) meal(pick(LUNCH), between(12 * 60 + 30, 14 * 60 + 30));
    if (chance(0.8)) meal(pick(DINNER), between(19 * 60, 21 * 60 + 30));
    if (chance(0.28)) meal(pick(SNACK), between(15 * 60, 17 * 60 + 30));

    if (!off) {
      if (chance(0.38)) {
        ideas.push({
          id: uuid(), text: pick(IDEAS), tagIds: workTags, routineId: workday.id,
          ts: epochAt(date, fromMinutes(Math.round(between(9 * 60, 18 * 60)))),
        });
      }
      if (chance(0.5)) {
        const [text, done] = pick(TASKS);
        tasks.push({
          id: uuid(), text, tagIds: workTags,
          // The last few days are what an open list looks like; older ones are
          // mostly closed, which is what makes the overdue colour mean anything.
          done: i > 6 ? done : done && chance(0.5),
          ts: epochAt(date, fromMinutes(Math.round(between(9 * 60, 17 * 60)))),
        });
      }
      if (chance(0.45)) {
        meetings.push({
          id: uuid(), date, attended: i > 1 ? chance(0.85) : false,
          time: fromMinutes(Math.round(between(9 * 60, 17 * 60) / 15) * 15),
          title: pick(MEETINGS), tagIds: [tagId('Work')!, tagId('Meetings')!],
          routineId: workday.id,
        });
      }
    }
  }

  // ── the things this journal is for showing off ──────────────────────
  //
  // Everything above is ninety days of ordinary noise, generated. These are
  // hand-written and land in the last few days, because each one is a feature
  // that is invisible until something in the journal uses it: a deadline with
  // a head start on it, a repeat, a name lit up inside a sentence, a meeting
  // recorded as a run of questions.

  /** A day ahead and an hour on it, as the epoch a deadline is stored as. */
  const at = (days: number, hhmm: string) => epochAt(dayKey(dayAgo(-days)), hhmm);
  /** The end of a day ahead, for a deadline given as a day and no hour. */
  const endOf = (days: number) => epochAt(dayKey(dayAgo(-days)), END_OF_DAY);
  /**
   * The filing a record wears: one flat list with the heading among the labels.
   *
   * `filed` above answers the shape a *question* takes, which keeps the two
   * apart — see `lib/filing` for why a record does not.
   */
  const under = (...labels: string[]) => labels.map((label) => tagId(label)!).filter(Boolean);

  tasks.push(
    {
      // Every weekday at nine, with ten minutes' warning. The one that shows
      // what a repeat looks like once it has been ticked off a few times.
      id: uuid(),
      text: 'Standup with the team',
      done: false,
      tagIds: under('Work', 'Meetings'),
      ts: epochAt(dayKey(dayAgo(1)), '08:40'),
      due: at(1, '09:00'),
      timed: true,
      early: 10,
      repeat: 'weekdays',
      priority: 'high',
    },
    {
      // An interval with no name — the case the five named repeats miss.
      id: uuid(),
      text: 'One-to-one with Priya',
      done: false,
      tagIds: under('Work', 'Priya'),
      ts: epochAt(dayKey(dayAgo(1)), '11:20'),
      due: at(3, '15:00'),
      timed: true,
      early: 60,
      repeat: { every: 2, unit: 'week' },
    },
    {
      // A day with no hour, which is how most deadlines are actually given.
      id: uuid(),
      text: 'Send the quarterly invoice',
      done: false,
      tagIds: under('Work', 'Admin'),
      ts: epochAt(dayKey(dayAgo(2)), '16:05'),
      due: endOf(4),
      timed: false,
      priority: 'normal',
    },
    {
      // Late, so the overdue tone on a row has something to colour.
      id: uuid(),
      text: 'Chase the missing receipt from Marco',
      done: false,
      tagIds: under('Work', 'Admin', 'Marco'),
      ts: epochAt(dayKey(dayAgo(6)), '09:30'),
      due: epochAt(dayKey(dayAgo(2)), '17:00'),
      timed: true,
    },
    {
      // Something that came out of the meeting below — see `Task.fromId`.
      id: uuid(),
      text: 'Draft the welcome message with Nikhil',
      done: false,
      tagIds: under('Work', 'Nikhil'),
      ts: epochAt(dayKey(dayAgo(0)), '13:40'),
      fromId: 'seed-social-meeting',
      due: at(2, '12:00'),
      timed: true,
      early: 1440,
    },
  );

  ideas.push({
    // An idea with a deadline on it, which the journal has always allowed and
    // nothing in the seed ever showed.
    id: uuid(),
    text: 'Pitch the affiliate report as a monthly thing',
    tagIds: under('Work', 'Planning'),
    ts: epochAt(dayKey(dayAgo(0)), '14:05'),
    due: endOf(7),
    timed: false,
    repeat: 'monthly',
  });

  meetings.push({
    // A meeting taken down as a run of questions, the way a template or the
    // assistant files one — and the reason the names in it light up. The id is
    // fixed so the task above can name it as where it came from.
    id: 'seed-social-meeting',
    date: dayKey(dayAgo(0)),
    time: '13:25',
    attended: true,
    title: [
      'Meeting with the social media team',
      '',
      'Who was the meeting with?\nThe meeting was with the social media team, which included Juan, Nikhil and Priya.',
      '',
      'What did you talk about?\nThe affiliate report and why we are pulling it, then the social media strategy for bringing the affiliates across.',
      '',
      "What's next?\nThey are going to implement the welcome message. Priya is going to look into the AI tools for organizing the video.",
    ].join('\n'),
    note: 'With Juan, Nikhil, Priya · Work',
    tagIds: under('Work', 'Meetings', 'Juan', 'Nikhil', 'Priya'),
  });

  // ── people, with the recent follow-ups still open ────────────────────
  const people: Person[] = PEOPLE.map(([name, note]) => {
    const ago = Math.round(between(1, DAYS - 2));
    const closed = ago > 20 || chance(0.5);
    return {
      id: uuid(), date: dayKey(dayAgo(ago)),
      time: fromMinutes(Math.round(between(10 * 60, 19 * 60))),
      name, note,
      followUpAt: closed ? null : dayAgo(Math.max(0, ago - 3)).setHours(10, 0, 0, 0),
      followedUp: closed, reminderId: null,
      tagIds: [tagId('Social')!, tagId('Networking')!],
    };
  });

  const { visits, trips } = travelled(places);

  return {
    nights: nights.sort((a, b) => a.date.localeCompare(b.date)),
    metrics,
    emotions,
    feels: {},
    meals,
    people,
    ideas,
    tasks,
    meetings,
    projects: [
      { id: uuid(), name: 'Horizon — voice capture', progress: 72 },
      { id: uuid(), name: 'Atlas client work', progress: 45 },
      { id: uuid(), name: 'Influencer template', progress: 20 },
      { id: uuid(), name: 'Sync layer rewrite', progress: 88 },
    ],
    hydration,
    breaks,
    asks: asks.sort((a, b) => a.time.localeCompare(b.time)),
    places,
    triggers,
    routines,
    tags,
    /**
     * Two flows, so the assistant's rail has something in it.
     *
     * A template is a short interview — a fixed list of questions read out in
     * order, whose answers become one entry — and until there is one written
     * the row that runs them is empty, which reads as a feature that does not
     * exist. These are the two anybody writes first.
     */
    templates,
    reminders: { ...DEFAULT_REMINDERS, enabled: true },
    goals: DEFAULT_GOALS,
    dial: DEFAULT_DIAL,
    sleepSync: DEFAULT_SLEEP_SYNC,
    autoCheckIn: true,
    visits,
    trips,
    // This device's memory of what it has already raised today. A seeded
    // journal has raised nothing, so the check-in opens on a full queue.
    answered: {},
    skipped: {},
  };
}

// ── where the fortnight went ──────────────────────────────────────────

/**
 * Two weeks of visits and the travel between them, so the Travel card and its
 * week (`WeekVisits`) have something in them.
 *
 * Both halves of the log: the three saved places the fences would have
 * recorded — office on weekdays, the gym four mornings a week, home every
 * evening — and the kind a Google Timeline export brings in, places nobody
 * saved: a café, a park, a beach on Saturdays. Those carry no place id of
 * ours, as an import's do not.
 *
 * Patterned by weekday rather than drawn from the shuffle, and built after
 * everything else, so the rest of the sample comes out exactly as it did.
 * Today holds only what has already happened: a visit still running is open,
 * one that has not started is not there.
 */
function travelled(places: Place[]): { visits: Visit[]; trips: Trip[] } {
  const [office, gym, home] = places;
  const google = (name: string, latitude: number, longitude: number) => ({
    id: '',
    name,
    latitude,
    longitude,
  });
  const coffee = google('Third Wave Coffee', 12.9719, 77.6412);
  const park = google('Cubbon Park', 12.9763, 77.5929);
  const beach = google('Malpe Beach', 13.35, 74.7032);

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const visits: Visit[] = [];
  const trips: Trip[] = [];

  for (let n = 13; n >= 0; n -= 1) {
    const day = dayAgo(n);
    const date = dayKey(day);
    const weekday = day.getDay();
    const today = n === 0;
    const started = (hhmm: string) => !today || toMinutes(hhmm) <= nowMinutes;

    const visit = (
      at: { id: string; name: string; latitude: number; longitude: number },
      arrived: string,
      left: string,
      extra: Partial<Visit> = {},
    ) => {
      if (!started(arrived)) return;
      visits.push({
        id: uuid(),
        date,
        placeId: at.id,
        name: at.name,
        latitude: at.latitude,
        longitude: at.longitude,
        arrived,
        // Still there, today, if it has not ended yet.
        ...(started(left) ? { left } : {}),
        ...extra,
      });
    };
    const trip = (start: string, end: string, metres: number, mode: string, from: string, to: string) => {
      if (!started(end)) return;
      trips.push({ id: uuid(), date, start, end, metres, mode, from, to });
    };

    const workday = weekday >= 1 && weekday <= 5;
    if ([1, 3, 5, 6].includes(weekday)) {
      visit(gym, weekday === 6 ? '09:00' : '07:00', weekday === 6 ? '10:20' : '08:05', {
        workout: true,
        workoutMinutes: weekday === 6 ? 70 : 55,
        workoutFeel: weekday === 3 ? 3 : 4,
      });
    }
    if (weekday === 2 || weekday === 4) visit(coffee, '08:30', '08:55');
    if (workday) {
      trip('09:05', '09:35', 8400, 'Driving', home.name, office.name);
      visit(office, '09:40', '17:50');
      trip('17:55', '18:30', 8600, 'Driving', office.name, home.name);
    }
    if (weekday === 2 || weekday === 4) {
      trip('18:35', '18:50', 1800, 'Walking', home.name, park.name);
      visit(park, '18:50', '19:35');
    }
    if (weekday === 0) {
      trip('07:10', '07:30', 1800, 'Walking', home.name, park.name);
      visit(park, '07:30', '08:45');
    }
    if (weekday === 6) {
      trip('06:30', '10:40', 58000, 'Driving', home.name, beach.name);
      visit(beach, '11:00', '15:30');
    }
    visit(home, workday ? '18:40' : '19:30', '23:45');
  }

  return { visits, trips };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
