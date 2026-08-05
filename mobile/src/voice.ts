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

export type Clip = { base64: string; mime: string };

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

/** Asks for the microphone and puts the session into recording mode. */
export async function openMic(): Promise<boolean> {
  try {
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!permission.granted) return false;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    return true;
  } catch {
    return false;
  }
}

/** Hands the audio session back so playback elsewhere is not left muffled. */
export async function closeMic(): Promise<void> {
  try {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch {
    /* the recording already succeeded; restoring the mode is best-effort */
  }
}

/**
 * Reads a finished recording as base64.
 *
 * Native gives a `file://` path, which expo-file-system reads directly. Web
 * gives a `blob:` URL, which only `fetch` can resolve — and its type carries
 * whatever the browser chose to encode with, so it has to be read off the blob
 * rather than assumed.
 */
export async function readClip(uri: string): Promise<Clip | null> {
  try {
    if (Platform.OS === 'web') {
      const blob = await fetch(uri).then((r) => r.blob());
      const base64 = await blobToBase64(blob);
      return base64 ? { base64, mime: blob.type || 'audio/webm' } : null;
    }

    const { File } = await import('expo-file-system');
    const base64 = await new File(uri).base64();
    return base64 ? { base64, mime: 'audio/m4a' } : null;
  } catch {
    return null;
  }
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
