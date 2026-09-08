import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import { isApiConfigured, speakQuestion } from './ai';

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

/** Stops whatever is speaking and releases it. Safe to call when nothing is. */
export function hush(): void {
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
export type Said = 'spoke' | 'no-server' | 'no-voice';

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

  if (!isApiConfigured) return 'no-server';

  const clip = await speakQuestion(text, voice);
  if (!clip) return 'no-voice';

  const source = await sourceFor(clip.audio, clip.mime);
  if (!source) return 'no-voice';

  try {
    // Recording is left off for this: a session still in recording mode plays
    // back through the earpiece on some phones, which reads as the voice
    // having failed rather than as the phone having chosen the quiet speaker.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch {
    /* the clip is more likely to play than not; try anyway */
  }

  return new Promise<Said>((resolve) => {
    let done = false;
    const finish = (said: Said) => {
      if (done) return;
      done = true;
      resolve(said);
    };

    try {
      const player = createAudioPlayer(source);
      playing = player;

      const sub = player.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish) return;
        sub.remove();
        if (playing === player) hush();
        finish('spoke');
      });

      player.play();
    } catch {
      finish('no-voice');
    }
  });
}
