import { EMOTIONS } from '../types';

/**
 * Turning what someone said into one of the grid's tags.
 *
 * Emotions are stored as short uppercase tags so the eight-tag grid can render
 * them. Prefers one of the canonical eight — matched directly or through a
 * synonym — and only mints a free tag when the text names something else.
 */

/** Common phrasings that mean one of the eight canonical tags. */
const EMOTION_SYNONYMS: Record<string, string> = {
  HAPPY: 'JOY', GLAD: 'JOY', GREAT: 'JOY', GOOD: 'JOY',
  RELAXED: 'CALM', PEACEFUL: 'CALM', SETTLED: 'CALM', FINE: 'CALM',
  FOCUSED: 'FOCUS', SHARP: 'FOCUS', CLEAR: 'FOCUS',
  THANKFUL: 'GRATEFUL', GRATITUDE: 'GRATEFUL',
  ANXIOUS: 'ANXIETY', NERVOUS: 'ANXIETY', WORRIED: 'ANXIETY', STRESSED: 'ANXIETY',
  EXHAUSTED: 'TIRED', SLEEPY: 'TIRED', DRAINED: 'TIRED', KNACKERED: 'TIRED',
  WIRED: 'RESTLESS', ANTSY: 'RESTLESS', FIDGETY: 'RESTLESS',
  SAD: 'LOW', DOWN: 'LOW', FLAT: 'LOW', GLOOMY: 'LOW',
};

const FILLER = new Set([
  'FEELING', 'FEEL', 'BIT', 'REALLY', 'VERY', 'QUITE', 'SO', 'AM', 'WAS', 'THE', 'AND',
  'TODAY', 'MUCH', 'JUST', 'NOT', 'ABOUT', 'THIS', 'THAT', 'WITH', 'MORE', 'LESS',
]);

/**
 * One tag from a phrase.
 *
 * Picking the last word, as this used to, turned "feeling a bit anxious today"
 * into TODAY — hence the filler list and the preference for the canonical eight.
 */
export function normaliseEmotion(raw: string): string {
  const words = raw
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const canonical: readonly string[] = EMOTIONS;
  for (const word of words) {
    if (canonical.includes(word)) return word;
    if (EMOTION_SYNONYMS[word]) return EMOTION_SYNONYMS[word];
  }

  const fallback = words
    .filter((w) => w.length > 2 && !FILLER.has(w))
    .sort((a, b) => b.length - a.length)[0];

  return (fallback ?? 'NOTED').slice(0, 12);
}

/**
 * How a stored tag is written on screen: JOY -> "Joy".
 *
 * The uppercase form is the storage key and the thing synonyms resolve to, so
 * it stays as it is. Shown as-is it reads as shouting, and eight words in caps
 * is exactly the kind of thing that has to be decoded rather than read.
 */
export function emotionLabel(tag: string): string {
  return tag.charAt(0) + tag.slice(1).toLowerCase();
}

/**
 * Cleans up a list of tags the model proposed for one spoken mood.
 *
 * A sentence can carry two feelings at once ("tired but happy"), so this keeps
 * more than one — but every tag still goes through the same normalisation a
 * typed emotion gets, so voice and typing cannot disagree about what CALM is.
 */
export function normaliseEmotionTags(raw: unknown, fallbackText = ''): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const tags = list
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => normaliseEmotion(t));

  const unique = [...new Set(tags)].slice(0, 3);
  if (unique.length) return unique;

  // The model named a feeling but no usable tag — read one off the sentence.
  return fallbackText.trim() ? [normaliseEmotion(fallbackText)] : [];
}
