import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import { isApiConfigured, speakQuestion } from './ai';
import { micHasSession } from './voice';

/**
 * Reading a question out loud.
 *
 * The voice is the model's — see `speak` on the server — so what arrives here
 * is an mp3 in base64 and the job is only to get it playing. Native cannot
 * play a data URI, so it is written to a file in the cache first; the web can,
 * and does.
 *
 * Every failure is silence and nothing more. A question that cannot be spoken
 * is still on screen as text, and an interview that stopped because the voice
 * failed would be the app losing an idea over a codec.
 */

/** One clip at a time. A second question over the first is two voices. */
let playing: AudioPlayer | null = null;

/**
 * Where a spoken question is written before it is played.
 *
 * The cache rather than documents: a question that has been read out has no
 * further use, and the system is welcome to reclaim it. Counted so two runs in
 * one session cannot fight over the same filename — a player still holding the
 * old file would otherwise be handed the new one mid-sentence.
 */
let clipNo = 0;

/**
 * Which `say` is the current one.
 *
 * A question is a network call away — up to twenty seconds of it — and the
 * answer to it may be started before it ever lands. "Stop talking" therefore
 * has to reach a clip that does not exist yet, and a counter is the whole of
 * what that takes: `say` reads it back after every await and gives up if it
 * has moved on.
 *
 * Without it `hush` could only stop a player that already existed, so a late
 * reply from `/api/speak` would still seize the audio session and play the
 * question — into a microphone that was, by then, recording the answer.
 */
let generation = 0;

/**
 * Resolves the `say` in flight, so a hushed caller is not left awaiting.
 *
 * `say` resolves on the end of the clip, and a clip that is paused and
 * released never reaches its end. The promise used to hang there for the life
 * of the screen, which meant the interview never learned that its question had
 * stopped being read.
 */
let cutOff: (() => void) | null = null;

/** Stops whatever is speaking and releases it. Safe to call when nothing is. */
export function hush(): void {
  // First, so anything mid-flight sees it before it takes the session.
  generation += 1;

  const stop = cutOff;
  cutOff = null;
  stop?.();

  const player = playing;
  playing = null;
  if (!player) return;
  try {
    player.pause();
    player.remove();
  } catch {
    /* already gone; nothing to release */
  }
}

async function sourceFor(audio: string, mime: string): Promise<string | null> {
  if (Platform.OS === 'web') return `data:${mime};base64,${audio}`;
  try {
    const { File, Paths } = await import('expo-file-system');
    clipNo += 1;
    const file = new File(Paths.cache, `spoken-${clipNo}.mp3`);
    if (file.exists) file.delete();
    file.create();
    file.write(audio, { encoding: 'base64' });
    return file.uri;
  } catch {
    return null;
  }
}

/**
 * What happened when something was asked to be read out.
 *
 * Three answers rather than a boolean, because silence has causes and they are
 * not the reader's fault in the same way. A build with no server configured
 * was never going to speak; a server that answers everything else and not this
 * has not been given the endpoint yet. Both used to arrive as the same mute
 * question, which reads as the feature being broken.
 */
export type Said = 'spoke' | 'cut' | 'no-server' | 'no-voice';

/**
 * Says one thing, and resolves when it has finished being said.
 *
 * Resolving on the *end* of the clip rather than the start is what lets the
 * caller open the microphone afterwards: a recorder started while the phone is
 * still talking records the phone talking, and the answer comes back with the
 * question in front of it.
 */
export async function say(text: string, voice: string): Promise<Said> {
  hush();
  const mine = generation;

  /**
   * Whether this question still has any business making a sound.
   *
   * Two ways it stops having one, and they are the same answer: something
   * newer was asked for (`hush`, or another question), or the microphone has
   * opened since — because the person is answering, and the phone talking over
   * that is the bug this exists to stop. Checked after every await, and
   * crucially *before* the audio session is touched: taking the session back is
   * what kills a live recording.
   */
  const cut = () => generation !== mine || micHasSession();

  if (!isApiConfigured) return 'no-server';

  const clip = await speakQuestion(text, voice);
  if (cut()) return 'cut';
  if (!clip) return 'no-voice';

  const source = await sourceFor(clip.audio, clip.mime);
  if (cut()) return 'cut';
  if (!source) return 'no-voice';

  try {
    // Recording is left off for this: a session still in recording mode plays
    // back through the earpiece on some phones, which reads as the voice
    // having failed rather than as the phone having chosen the quiet speaker.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch {
    /* the clip is more likely to play than not; try anyway */
  }
  if (cut()) return 'cut';

  return new Promise<Said>((resolve) => {
    let done = false;
    const finish = (said: Said) => {
      if (done) return;
      done = true;
      if (cutOff === stopped) cutOff = null;
      resolve(said);
    };
    const stopped = () => finish('cut');

    try {
      const player = createAudioPlayer(source);
      playing = player;
      // From here on `hush` can end this clip, and the promise ends with it.
      cutOff = stopped;

      const sub = player.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish) return;
        sub.remove();
        // Resolved before the release, because `hush` would otherwise reach
        // `stopped` first and this would come back as an interruption.
        finish('spoke');
        if (playing === player) hush();
      });

      player.play();
    } catch {
      finish('no-voice');
    }
  });
}
