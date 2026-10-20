import { actions, getState } from '../store';
import {
  BLOCK_KINDS,
  TAG_COLORS,
  TAG_ICONS,
  TYPE_LABEL,
  categoriesOf,
  tagsIn,
  type Ask,
  type AskResponseFormat,
  type BlockKind,
  type EntryType,
  type FlowStep,
  type State,
  type Tag,
  type TagIcon,
  type TagScope,
} from '../types';
import { FALLBACK_TIME } from './askClock';
import { blocksRaising } from './asks';
import { chosenCategory, labelNamed, offeredTags } from './filing';
import { uuid } from './uuid';

/**
 * What the library holds, and how one of your things becomes a shared copy and
 * back again.
 *
 * Private is your journal; public is a shelf anyone can read. A
 * thing goes from one to the other only when its author shares it, and what
 * goes is its wording, its shape, and the words it is filed under — never an
 * answer or a place. Routine block times are part of the reusable definition;
 * standalone questions leave their clock behind. The filing goes as words,
 * not ids: an id points into its
 * author's journal and means nothing in anybody else's. See the LIBRARY
 * section of `supabase/schema.sql` for who may read and write the shelf.
 *
 * Everything read back off the shelf was written by someone else, so it is
 * checked field by field before any of it reaches a journal — `readShared`
 * and `readFiling`.
 */

export type LibraryKind = 'question' | 'template' | 'routine';

export const LIBRARY_KINDS: LibraryKind[] = ['question', 'template', 'routine'];

/** Yours, or everyone's — the Library's two halves. */
export type LibraryHalf = 'private' | 'public';

/** A question as it is shared: its wording, and the shape of its answer. */
export type SharedQuestion = {
  question: string;
  type: EntryType;
  responseFormat?: AskResponseFormat;
  responseFormats?: AskResponseFormat[];
  options?: string[];
  optionEmoji?: Record<string, string>;
  choiceMode?: 'one' | 'many';
  withEmotion?: boolean;
  withEnergy?: boolean;
  followUpYes?: string;
  followUpNo?: string;
  followUpMap?: Record<string, string>;
  flowMode?: 'simple' | 'flow';
  startQuestion?: string;
  flowSteps?: Omit<FlowStep, 'id'>[];
  /** Inside a shared routine: minutes after each of its blocks (negative is before). */
  blockAfter?: number;
  /** Positions in the shared block list, never ids from the author's journal. */
  blockIndexes?: number[];
  /** A legacy anchor counts from a block's start, even when it has an end. */
  anchorBlock?: { index: number; offset: number };
};

/** A template as it is shared: its name and its questions. What it files as is read off its filing, which stays private. */
export type SharedTemplate = { label: string; questions: string[] };

/** One block of a shared routine: what it is called and when it runs. */
export type SharedBlock = { label: string; time: string; kind?: BlockKind; endTime?: string };

/**
 * A routine as it is shared: its blocks and the questions it raises.
 *
 * Block positions preserve question assignments without carrying private ids.
 */
export type SharedRoutine = {
  label: string;
  days?: number[];
  blocks: SharedBlock[];
  questions: SharedQuestion[];
};

export type Shared =
  | { kind: 'question'; payload: SharedQuestion }
  | { kind: 'template'; payload: SharedTemplate }
  | { kind: 'routine'; payload: SharedRoutine };

/**
 * A category or a tag as it travels: its word, its icon and its colour.
 *
 * Enough to draw it the way it is drawn in its author's journal, and to find
 * the same word in yours — see `matchFiling`.
 */
export type SharedWord = { label: string; icon: string; color: string };

/** Where its author filed a shared thing: a category, and the tags beside it. */
export type SharedFiling = { category?: SharedWord; tags: SharedWord[] };

/** One of your things, made ready for the shelf. */
export type Outgoing = Shared & {
  /** Its id in your journal, so sharing it again updates the one copy. */
  sourceId: string;
  title: string;
  summary: string;
  filing: SharedFiling;
};

type LibrarySource = Pick<State, 'tags' | 'asks' | 'templates' | 'routines' | 'breaks'>;

/**
 * Which vocabulary each kind is filed in. A routine's labels are their own —
 * see `TagScope` — and a template files the way a question does.
 */
export const SCOPE_OF: Record<LibraryKind, TagScope> = {
  question: 'question',
  template: 'question',
  routine: 'routine',
};

// ── from your journal ─────────────────────────────────────────────────────

/** The shape of a question's answer, without anything that is only yours. */
function questionShape(ask: Ask): SharedQuestion {
  const shape: SharedQuestion = { question: ask.question.trim(), type: ask.type };
  const keep = <K extends keyof SharedQuestion>(key: K, value: SharedQuestion[K] | undefined) => {
    if (value !== undefined) shape[key] = value;
  };
  keep('responseFormat', ask.responseFormat);
  keep('responseFormats', ask.responseFormats);
  keep('options', ask.options);
  keep('optionEmoji', ask.optionEmoji);
  keep('choiceMode', ask.choiceMode);
  keep('withEmotion', ask.withEmotion);
  keep('withEnergy', ask.withEnergy);
  keep('followUpYes', ask.followUpYes);
  keep('followUpNo', ask.followUpNo);
  keep('followUpMap', ask.followUpMap);
  keep('flowMode', ask.flowMode);
  keep('startQuestion', ask.startQuestion);
  keep(
    'flowSteps',
    ask.flowSteps?.map(({ id: _id, ...step }) => step),
  );
  return shape;
}

const FORMAT_WORD: Record<AskResponseFormat, string> = {
  text: 'in words',
  yesno: 'yes or no',
  rating: 'a rating',
  choice: 'a choice',
  energy: 'an energy level',
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Where one of your things is filed, as the one flat list `EntryFiling` takes.
 *
 * A question keeps its heading apart from its labels; a template and a
 * routine keep the heading among them. This is the one place that knows it.
 */
export function filedAs(state: LibrarySource, kind: LibraryKind, sourceId: string): string[] {
  if (kind === 'question') {
    const ask = state.asks.find((a) => a.id === sourceId);
    if (!ask) return [];
    return [...new Set([...(ask.categoryId ? [ask.categoryId] : []), ...(ask.tagIds ?? [])])];
  }
  if (kind === 'template') return state.templates.find((t) => t.id === sourceId)?.tagIds ?? [];
  return state.routines.find((r) => r.id === sourceId)?.tagIds ?? [];
}

/** Your filing, in words. A tag id that is gone is left off. */
function filingOf(state: LibrarySource, kind: LibraryKind, sourceId: string): SharedFiling {
  const vocabulary = tagsIn(state.tags, SCOPE_OF[kind]);
  const heads = categoriesOf(vocabulary);
  const chosen = filedAs(state, kind, sourceId)
    .map((id) => vocabulary.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);
  const category = chosen.find((tag) => heads.includes(tag));
  const word = ({ label, icon, color }: Tag): SharedWord => ({ label, icon, color });
  return {
    ...(category ? { category: word(category) } : {}),
    tags: chosen.filter((tag) => !heads.includes(tag)).map(word),
  };
}

/**
 * One of your things as it would be shared, or null when there is nothing to
 * share — an id that is gone, or a question with no words.
 */
export function shareable(state: LibrarySource, kind: LibraryKind, sourceId: string): Outgoing | null {
  if (kind === 'question') {
    const ask = state.asks.find((a) => a.id === sourceId);
    if (!ask || !ask.question.trim()) return null;
    const payload = questionShape(ask);
    const formats = ask.responseFormats?.length ? ask.responseFormats : [ask.responseFormat ?? 'text'];
    return {
      kind,
      sourceId,
      payload,
      title: payload.question,
      summary: `${TYPE_LABEL[ask.type]} · answered ${formats.map((f) => FORMAT_WORD[f]).join(' or ')}`,
      filing: filingOf(state, kind, sourceId),
    };
  }

  if (kind === 'template') {
    const template = state.templates.find((t) => t.id === sourceId);
    if (!template) return null;
    const questions = template.questions.map((q) => q.trim()).filter(Boolean);
    return {
      kind,
      sourceId,
      payload: { label: template.label, questions },
      title: template.label,
      summary: plural(questions.length, 'question'),
      filing: filingOf(state, kind, sourceId),
    };
  }

  const routine = state.routines.find((r) => r.id === sourceId);
  if (!routine) return null;
  const slots = state.breaks.slots.filter((slot) => slot.routineId === routine.id);
  const blocks: SharedBlock[] = slots
    .map((slot) => ({
      label: slot.label,
      time: slot.startTime ?? slot.time,
      ...(slot.kind ? { kind: slot.kind } : {}),
      ...(slot.hasEndTime && slot.endTime ? { endTime: slot.endTime } : {}),
    }));
  const questions = state.asks.flatMap((ask): SharedQuestion[] => {
    if (!ask.question.trim()) return [];
    const anchorIndex = ask.anchor?.kind === 'break'
      ? slots.findIndex((slot) => slot.id === ask.anchor!.ref) : -1;
    if (anchorIndex >= 0 && !ask.routineId) {
      return [{ ...questionShape(ask), anchorBlock: { index: anchorIndex, offset: ask.anchor!.offset } }];
    }
    const targets = blocksRaising(state, ask);
    const indexes = slots.flatMap((slot, index) => targets.some((target) => target.id === slot.id) ? [index] : []);
    if (ask.routineId !== routine.id && !indexes.length) return [];
    return [{
      ...questionShape(ask),
      ...(ask.blockAfter ? { blockAfter: ask.blockAfter } : {}),
      ...(indexes.length && indexes.length < slots.length ? { blockIndexes: indexes } : {}),
    }];
  });
  return {
    kind,
    sourceId,
    payload: {
      label: routine.label,
      ...(routine.days ? { days: routine.days } : {}),
      blocks,
      questions,
    },
    title: routine.label,
    summary: `${plural(blocks.length, 'block')} · ${plural(questions.length, 'question')}`,
    filing: filingOf(state, kind, sourceId),
  };
}

// ── off the shelf ─────────────────────────────────────────────────────────

const TYPES = Object.keys(TYPE_LABEL) as EntryType[];
const FORMATS: AskResponseFormat[] = ['text', 'yesno', 'rating', 'choice', 'energy'];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A trimmed string no longer than `max`, or undefined. */
function text(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

function texts(v: unknown, maxItems: number, maxLen: number): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((x) => text(x, maxLen)).filter((x): x is string => !!x);
  return out.length ? out.slice(0, maxItems) : undefined;
}

function wordMap(v: unknown, maxItems: number, maxLen: number): Record<string, string> | undefined {
  if (!isRecord(v)) return undefined;
  const entries = Object.entries(v)
    .map(([k, x]) => [text(k, 80), text(x, maxLen)] as const)
    .filter((e): e is readonly [string, string] => !!e[0] && !!e[1])
    .slice(0, maxItems);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;

function readQuestion(v: unknown): SharedQuestion | null {
  if (!isRecord(v)) return null;
  const question = text(v.question, 300);
  if (!question) return null;
  const q: SharedQuestion = { question, type: oneOf(v.type, TYPES) ?? 'idea' };
  const responseFormat = oneOf(v.responseFormat, FORMATS);
  if (responseFormat) q.responseFormat = responseFormat;
  if (Array.isArray(v.responseFormats)) {
    const formats = [...new Set(v.responseFormats.map((f) => oneOf(f, FORMATS)).filter((f): f is AskResponseFormat => !!f))];
    if (formats.length) q.responseFormats = formats;
  }
  const options = texts(v.options, 20, 80);
  if (options) q.options = options;
  const optionEmoji = wordMap(v.optionEmoji, 20, 8);
  if (optionEmoji) q.optionEmoji = optionEmoji;
  const choiceMode = oneOf(v.choiceMode, ['one', 'many'] as const);
  if (choiceMode) q.choiceMode = choiceMode;
  if (typeof v.withEmotion === 'boolean') q.withEmotion = v.withEmotion;
  if (typeof v.withEnergy === 'boolean') q.withEnergy = v.withEnergy;
  const followUpYes = text(v.followUpYes, 300);
  if (followUpYes) q.followUpYes = followUpYes;
  const followUpNo = text(v.followUpNo, 300);
  if (followUpNo) q.followUpNo = followUpNo;
  const followUpMap = wordMap(v.followUpMap, 20, 300);
  if (followUpMap) q.followUpMap = followUpMap;
  const flowMode = oneOf(v.flowMode, ['simple', 'flow'] as const);
  if (flowMode) q.flowMode = flowMode;
  const startQuestion = text(v.startQuestion, 300);
  if (startQuestion) q.startQuestion = startQuestion;
  if (Array.isArray(v.flowSteps)) {
    const steps = v.flowSteps
      .filter(isRecord)
      .map((s) => {
        const stepQuestion = text(s.question, 300);
        if (!stepQuestion) return null;
        const step: Omit<FlowStep, 'id'> = { question: stepQuestion };
        const condition = text(s.condition, 40);
        if (condition) step.condition = condition;
        const fmt = oneOf(s.responseFormat, FORMATS);
        if (fmt) step.responseFormat = fmt;
        const opts = texts(s.options, 20, 80);
        if (opts) step.options = opts;
        return step;
      })
      .filter((s): s is Omit<FlowStep, 'id'> => !!s)
      .slice(0, 12);
    if (steps.length) q.flowSteps = steps;
  }
  if (typeof v.blockAfter === 'number' && Number.isInteger(v.blockAfter) && Math.abs(v.blockAfter) <= 720) {
    if (v.blockAfter !== 0) q.blockAfter = v.blockAfter;
  }
  return q;
}

/**
 * Something off the shelf, checked, or null when it is not what it claims.
 *
 * Every field is read against what the app would itself have written — a
 * known entry type, a known voice, a real clock time, text of a sane length —
 * and anything else is dropped. A payload with nothing usable left is not
 * shown at all rather than half-adopted.
 */
export function readShared(kind: unknown, payload: unknown): Shared | null {
  if (!isRecord(payload)) return null;

  if (kind === 'question') {
    const q = readQuestion(payload);
    if (!q) return null;
    const { blockAfter: _lag, blockIndexes: _blocks, anchorBlock: _anchor, ...question } = q;
    return { kind, payload: question };
  }

  if (kind === 'template') {
    const label = text(payload.label, 80);
    if (!label) return null;
    return {
      kind,
      payload: { label, questions: texts(payload.questions, 20, 300) ?? [] },
    };
  }

  if (kind === 'routine') {
    const label = text(payload.label, 80);
    if (!label) return null;
    const days = Array.isArray(payload.days)
      ? [...new Set(payload.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))]
      : undefined;
    const sourceBlocks = Array.isArray(payload.blocks) ? payload.blocks : [];
    const keptIndexes: number[] = [];
    const blocks = sourceBlocks
      .map((b, index): SharedBlock | null => {
        if (!isRecord(b)) return null;
        const blockLabel = text(b.label, 60);
        const time = typeof b.time === 'string' && CLOCK.test(b.time) ? b.time : undefined;
        if (!blockLabel || !time) return null;
        const block: SharedBlock = { label: blockLabel, time };
        const blockKind = oneOf(b.kind, BLOCK_KINDS);
        if (blockKind) block.kind = blockKind;
        if (typeof b.endTime === 'string' && CLOCK.test(b.endTime)) block.endTime = b.endTime;
        keptIndexes.push(index);
        return block;
      })
      .filter((b): b is SharedBlock => !!b)
      .slice(0, 24);
    const questions = (Array.isArray(payload.questions) ? payload.questions : [])
      .map((value): SharedQuestion | null => {
        const q = readQuestion(value);
        if (!q || !isRecord(value)) return null;
        if (isRecord(value.anchorBlock)) {
          const index = keptIndexes.slice(0, blocks.length).indexOf(value.anchorBlock.index as number);
          const offset = value.anchorBlock.offset;
          if (index < 0 || typeof offset !== 'number' || !Number.isInteger(offset) || Math.abs(offset) > 720) return null;
          q.anchorBlock = { index, offset };
        } else if (Array.isArray(value.blockIndexes)) {
          const indexes = [...new Set(value.blockIndexes.filter(Number.isInteger)
            .map((index) => keptIndexes.slice(0, blocks.length).indexOf(index)).filter((index) => index >= 0))];
          // An invalid target must not silently become "every block".
          if (!indexes.length) return null;
          q.blockIndexes = indexes;
        }
        return q;
      })
      .filter((q): q is SharedQuestion => !!q)
      .slice(0, 20);
    return {
      kind,
      payload: { label, ...(days && days.length ? { days } : {}), blocks, questions },
    };
  }

  return null;
}

/** A category or a tag off the shelf: a word of sane length, a known icon, a known colour. */
function readWord(v: unknown, fallbackIcon: TagIcon): SharedWord | undefined {
  if (!isRecord(v)) return undefined;
  const label = text(v.label, 40);
  if (!label) return undefined;
  return {
    label,
    icon: oneOf(v.icon, TAG_ICONS) ?? fallbackIcon,
    color: oneOf(v.color, TAG_COLORS) ?? TAG_COLORS[0],
  };
}

/**
 * Filing off the shelf, checked the way `readShared` checks the rest.
 *
 * Never a reason to turn a thing down: filing that does not read is filed
 * under nothing, which is what an unfiled thing is anyway. The colour must be
 * one of `TAG_COLORS`, because a category is filled with it and white is
 * written on top — a colour somebody typed could make the word unreadable.
 */
export function readFiling(v: unknown): SharedFiling {
  if (!isRecord(v)) return { tags: [] };
  const category = readWord(v.category, 'box');
  const seen = new Set<string>();
  const tags = (Array.isArray(v.tags) ? v.tags : [])
    .map((t) => readWord(t, 'tag'))
    .filter((t): t is SharedWord => {
      if (!t || seen.has(t.label.toLowerCase())) return false;
      seen.add(t.label.toLowerCase());
      return true;
    })
    .slice(0, 8);
  return { ...(category ? { category } : {}), tags };
}

// ── narrowing a half of the library ───────────────────────────────────────

/** A chip's key: the word, whatever its case, so two authors' "Health" are one chip. */
const keyOf = (rail: 'c' | 't', word: SharedWord) => `${rail}:${word.label.trim().toLowerCase()}`;

/**
 * A shared word as a tag, so it is drawn exactly as yours are — through
 * `TagWord` and `FilingFilter` — keyed by the word rather than by an id from
 * anybody's journal.
 */
export function asTag(word: SharedWord, heading: boolean): Tag {
  return { id: keyOf(heading ? 'c' : 't', word), ...word, kind: heading ? 'category' : 'tag' };
}

/** Whether something is filed under the lit chips. `all` is no chip lit. */
export function filedUnder(filing: SharedFiling, category: string, tag: string): boolean {
  if (category !== 'all' && (!filing.category || keyOf('c', filing.category) !== category)) return false;
  return tag === 'all' || filing.tags.some((t) => keyOf('t', t) === tag);
}

/**
 * The two rails a half of the library is narrowed by, read off what is on it.
 *
 * Read off the things rather than off your own vocabulary, because the public
 * half is filed in other people's words: a shelf narrowed only by your
 * categories could never find a thing filed under one you do not have. They
 * come back as tags so `FilingFilter` draws them exactly as it draws yours,
 * keyed by word (`c:health`, `t:meal`) rather than by anybody's ids.
 *
 * The tags are the lit category's own, and their counts are of what is left
 * once the category has narrowed the half.
 */
export function railsOf(filings: SharedFiling[], category: string) {
  const categories = new Map<string, Tag>();
  const tags = new Map<string, Tag>();
  const counts = new Map<string, number>();
  const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const filing of filings) {
    if (filing.category) {
      const chip = asTag(filing.category, true);
      if (!categories.has(chip.id)) categories.set(chip.id, chip);
      bump(chip.id);
    }
    if (!filedUnder(filing, category, 'all')) continue;
    for (const word of filing.tags) {
      const chip = asTag(word, false);
      if (!tags.has(chip.id)) tags.set(chip.id, chip);
      bump(chip.id);
    }
  }
  return { categories: [...categories.values()], tags: [...tags.values()], counts };
}

// ── into your journal ─────────────────────────────────────────────────────

/**
 * Your own filing for something off the shelf: its author's words, where
 * your journal has the same ones.
 *
 * By name, whatever the case — their "health" finds your Health, and a tag
 * under that category before one of the same word under another. A word you
 * do not have is left off rather than made. Making it is a choice, offered
 * beside the picker (`takeTheirFiling`): a journal that grew a category every
 * time somebody added a copy would be having its filing invented for it.
 */
export function matchFiling(state: State, filing: SharedFiling, scope: TagScope): string[] {
  const vocabulary = tagsIn(state.tags, scope);
  const category = filing.category && labelNamed(filing.category.label, categoriesOf(vocabulary));
  const labels = offeredTags(vocabulary);
  const ids = category ? [category.id] : [];
  for (const word of filing.tags) {
    const own =
      (category && labelNamed(word.label, labels.filter((t) => t.parentId === category.id))) ||
      labelNamed(word.label, labels);
    if (own && !ids.includes(own.id)) ids.push(own.id);
  }
  return ids;
}

/** Whether some of the words its author filed it under are not in your journal. */
export function missingWords(state: State, filing: SharedFiling, scope: TagScope): boolean {
  const theirs = (filing.category ? 1 : 0) + filing.tags.length;
  return matchFiling(state, filing, scope).length < theirs;
}

/**
 * Makes its author's category and tags yours where you have not got them,
 * and returns the lot as your filing.
 *
 * Asked for, never assumed — see `matchFiling`. The category keeps its
 * author's icon and colour, and the tags are made under it, the way
 * `makeLabel` makes a label under the heading it is filed against. A word
 * your journal already has is used rather than made twice.
 */
export function takeTheirFiling(filing: SharedFiling, scope: TagScope): string[] {
  const vocabulary = () => tagsIn(getState().tags, scope);
  const theirs = filing.category;
  const category = theirs
    ? (labelNamed(theirs.label, categoriesOf(vocabulary())) ??
      actions.addTag(theirs.label, theirs.icon, theirs.color, undefined, 'category', scope))
    : null;
  const ids = category ? [category.id] : [];
  for (const word of filing.tags) {
    const labels = offeredTags(vocabulary());
    const own =
      (category && labelNamed(word.label, labels.filter((t) => t.parentId === category.id))) ||
      labelNamed(word.label, labels) ||
      actions.addTag(word.label, word.icon, word.color, category?.id, 'tag', scope);
    if (own && !ids.includes(own.id)) ids.push(own.id);
  }
  return ids;
}

/** A shared question's shape as `addAsk` takes it. */
function aspectsOf(q: SharedQuestion) {
  const { question: _q, type: _t, flowSteps, blockAfter, blockIndexes: _blocks, anchorBlock: _anchor, ...rest } = q;
  return {
    ...rest,
    ...(flowSteps ? { flowSteps: flowSteps.map((step) => ({ id: uuid(), ...step })) } : {}),
    ...(blockAfter ? { blockAfter } : {}),
  };
}

/**
 * Copies something off the shelf into your journal, as a thing of your own.
 *
 * It arrives switched off. A question needs an hour and a routine needs its
 * days and blocks looked over, and a copy that started nudging the minute it
 * was added would be asking at times the author chose for their own life.
 * The copy is yours from then on: nothing links it back, so the author
 * changing or withdrawing theirs changes nothing here.
 *
 * `tagIds` is where you chose to file it, in your own vocabulary for its kind
 * (`SCOPE_OF`) — its author's filing is only ever a suggestion.
 *
 * Returns what was made, to say so — "Added to your questions".
 */
export function adoptShared(shared: Shared, tagIds: string[] = []): { where: string } {
  const filed = tagIds.length ? { tagIds } : {};

  if (shared.kind === 'question') {
    const q = shared.payload;
    const ask = actions.addAsk(q.question, FALLBACK_TIME, q.type, undefined, aspectsOf(q));
    // A question holds its heading apart from its labels — see `filedAs`.
    const categoryId = chosenCategory(getState(), tagIds, 'question');
    const labels = tagIds.filter((id) => id !== categoryId);
    actions.updateAsk(ask.id, {
      enabled: false,
      ...(categoryId ? { categoryId } : {}),
      ...(labels.length ? { tagIds: labels } : {}),
    });
    return { where: 'your questions' };
  }

  if (shared.kind === 'template') {
    const t = shared.payload;
    const template = actions.addTemplate(t.label);
    if (template) actions.updateTemplate(template.id, { questions: t.questions, ...filed });
    return { where: 'your templates' };
  }

  const r = shared.payload;
  const routine = actions.addRoutine(r.label, r.days);
  if (!routine) return { where: 'your routines' };
  actions.updateRoutine(routine.id, { enabled: false, ...filed });
  const slots = r.blocks.map((block) => {
    const slot = actions.addBreakSlot(block.time, 0, block.label, routine.id, block.kind);
    if (block.endTime) {
      actions.updateBreakSlot(slot.id, { startTime: block.time, endTime: block.endTime, hasEndTime: true });
    }
    return slot;
  });
  for (const q of r.questions) {
    const ask = actions.addAsk(q.question, FALLBACK_TIME, q.type, undefined, {
      ...aspectsOf(q),
      noClock: true,
    });
    if (q.anchorBlock) {
      const slot = slots[q.anchorBlock.index];
      if (slot) actions.updateAsk(ask.id, {
        anchor: { kind: 'break', ref: slot.id, offset: q.anchorBlock.offset }, enabled: false, noClock: undefined,
      });
    } else {
      actions.setAskRaising(ask.id, { routineId: routine.id });
      actions.setAskOnRoutineBlocks(ask.id, routine.id, q.blockIndexes?.map((index) => slots[index]?.id).filter(Boolean));
    }
  }
  return { where: 'your routines' };
}
