import { AudioModule, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';

/**
 * Platform plumbing for voice capture — no React, no UI.
 *
 * The recording itself is expo-audio (supported on web as well as native), so
 * the only thing that really differs per platform is how the finished clip is
 * read back into base64: a file on native, a blob URL in the browser.
 */

/** Recordings are journal fragments. A minute is already generous. */
export const MAX_SECONDS = 60;

/**
 * The ceiling when the whole day is being spoken at once.
 *
 * Longer than a fragment because this one clip is meant to carry the meals,
 * the mood and the night together — but still bounded, because the base64
 * body has to fit inside a Netlify function's 6MB request.
 */
export const MAX_STORY_SECONDS = 120;

/**
 * How long a pause has to run before it is taken as the end of an answer.
 *
 * Five seconds is long enough to think mid-sentence and short enough that a
 * question nobody answered does not hold the run up. It is the whole of the
 * hands-free rule: the phone asks, it listens, and it stops listening when you
 * have stopped talking — there is no button to press because pressing one is
 * the thing this mode exists instead of.
 */
export const SILENCE_MS = 5000;

/**
 * How often the level is read while listening.
 *
 * Fast enough that the end of an answer is noticed within a fifth of a second
 * of the pause reaching five, slow enough not to be a poll loop on the main
 * thread for a minute at a time.
 */
export const LISTEN_POLL_MS = 200;

/**
 * The level below which the room counts as quiet, in dBFS.
 *
 * A compromise, and knowingly one: iOS reports average power and Android the
 * peak amplitude since the last read, so the same room reads hotter on one
 * than the other. −40 sits above ordinary room tone on both and below any
 * speech close enough for the microphone to be worth using.
 *
 * Erring high is deliberate. Too high and a quiet answer ends early, and what
 * was said up to then is still transcribed; too low and nothing ever counts as
 * silence, and every turn runs to `MAX_SECONDS` with the reader waiting on it.
 * The first failure costs a few words, the second costs a minute each time.
 *
 * Nothing rests on it being right, either way: what decides whether a question
 * counts as answered is the transcript, not the level. See `InterviewScreen`.
 */
export const SILENCE_DB = -40;

/**
 * Whether what the microphone is hearing counts as nobody talking.
 *
 * Absent metering reads as quiet rather than as loud: a recorder that cannot
 * report a level would otherwise never fall silent, and the turn would run to
 * the ceiling every time. Quiet is the safe way to be wrong here — the answer
 * ends early and is still transcribed.
 */
export function isQuiet(metering: number | undefined): boolean {
  return metering === undefined || metering < SILENCE_DB;
}

export type Clip = { base64: string; mime: string };

/** A finished recording, or why there is nothing to send. */
export type Recorded = { clip: Clip } | { why: 'no-clip' | 'empty-clip' };

/**
 * The smallest file that could hold speech, in bytes.
 *
 * A recording that never started, and one whose container was never finished,
 * both leave a file behind with a perfectly good name on it. Android's
 * MediaRecorder throws out of `stop()` when it has no frames to write, and
 * what it leaves is a bare header or nothing at all — but the recorder still
 * reports the path, so the app used to read that file, post it, and get back
 * an empty transcript. That arrived as "Nothing to transcribe", which is the
 * sentence for a microphone that heard silence, so it read as the microphone
 * being at fault when the recording had failed before a word was said.
 *
 * A tenth of a second of AAC is already past this line. A header is not.
 */
const MIN_CLIP_BYTES = 1024;

/** Bytes a base64 payload decodes to, without decoding it. */
function bytesIn(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/**
 * Whether what came off the disk is a recording, or the wreck of one.
 *
 * Kept apart from the reading so it can be about the judgement alone: the two
 * failures it names look identical from the outside, and both used to be sent
 * to the server and charged for as silence.
 */
export function worthSending(base64: string, mime: string): Recorded {
  if (!base64) return { why: 'no-clip' };
  return bytesIn(base64) < MIN_CLIP_BYTES ? { why: 'empty-clip' } : { clip: { base64, mime } };
}

/**
 * Appends a transcript to a draft without gluing words together.
 *
 * Speaking twice into the same entry is normal — a second thought arrives after
 * the first — and the seam between them should read as a sentence break.
 */
export function joinDraft(draft: string, spoken: string): string {
  const left = draft.trimEnd();
  if (!left) return spoken;
  return /[.,!?;:]$/.test(left) ? `${left} ${spoken}` : `${left}. ${spoken}`;
}

/**
 * Appends a transcript to a one-line field: a name, a label, a question.
 *
 * `joinDraft` is for prose and joins with a sentence break; a name said in two
 * halves is one name, so here the seam is a space. The full stop a transcriber
 * puts on everything goes — "Long walk." is not what anyone calls a routine —
 * but a question mark stays, because a field that holds a question is asking
 * one.
 */
export function joinLine(draft: string, spoken: string): string {
  const said = spoken.trim().replace(/\.+$/, '');
  const left = draft.trimEnd();
  return left ? `${left} ${said}` : said;
}

/**
 * Whether the microphone currently owns the audio session.
 *
 * There is one session and both halves of a spoken interview want it: the
 * question is played through it, the answer is recorded through it. Recording
 * has to win while it is happening, because handing the session back is not a
 * polite request — on iOS `allowsRecording: false` stops every live recorder
 * outright and refuses the next `record()`, and on Android setting the mode
 * resets `AudioManager.mode` under a MediaRecorder that is mid-capture. Either
 * way the answer is lost, and it is lost silently.
 *
 * So the flag is here rather than inside a component: `say` reads it before it
 * touches the session at all. See `hush` for the other half of the same
 * problem — a question still being fetched when the answer starts.
 */
let micOwnsSession = false;

/** Whether a recording is holding the audio session right now. */
export function micHasSession(): boolean {
  return micOwnsSession;
}

/** Asks for the microphone and puts the session into recording mode. */
export async function openMic(): Promise<boolean> {
  try {
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!permission.granted) return false;
    // Claimed before the mode is set, not after: the call is a round trip to
    // native, and a question landing during it would otherwise still think the
    // session was free and take it back.
    micOwnsSession = true;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    return true;
  } catch {
    micOwnsSession = false;
    return false;
  }
}

/** Hands the audio session back so playback elsewhere is not left muffled. */
export async function closeMic(): Promise<void> {
  micOwnsSession = false;
  try {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch {
    /* the recording already succeeded; restoring the mode is best-effort */
  }
}

/**
 * Reads a finished recording as base64, or says why it could not.
 *
 * Native gives a `file://` path, which expo-file-system reads directly. Web
 * gives a `blob:` URL, which only `fetch` can resolve — and its type carries
 * whatever the browser chose to encode with, so it has to be read off the blob
 * rather than assumed.
 *
 * An empty `uri` is the recorder saying it has nothing: on Android the `uri`
 * property is the empty string until a file path has been set, which is the
 * state a microphone that never opened leaves it in.
 */
export async function readClip(uri: string): Promise<Recorded> {
  if (!uri) return { why: 'no-clip' };

  try {
    const clip = await load(uri);
    return clip ? worthSending(clip.base64, clip.mime) : { why: 'no-clip' };
  } catch {
    // The file is named but unreadable — deleted under us, or never written.
    return { why: 'no-clip' };
  }
}

async function load(uri: string): Promise<Clip | null> {
  if (Platform.OS === 'web') {
    const blob = await fetch(uri).then((r) => r.blob());
    const base64 = await blobToBase64(blob);
    return base64 ? { base64, mime: blob.type || 'audio/webm' } : null;
  }

  const { File } = await import('expo-file-system');
  const base64 = await new File(uri).base64();
  return base64 ? { base64, mime: 'audio/m4a' } : null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('unreadable clip'));
    reader.onload = () => {
      // "data:audio/webm;codecs=opus;base64,AAAA…" — only the payload travels.
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
}
