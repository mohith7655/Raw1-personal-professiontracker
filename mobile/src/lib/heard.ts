/**
 * Why a spoken answer came back as nothing.
 *
 * Voice capture has five places it can fail and, until this existed, one
 * sentence for all of them: "Nothing to transcribe". That sentence is only
 * true of the last one. It sent people to check a microphone that was working
 * when the build had no server, when the clip never made it off the phone, and
 * when the recorder handed back a file it had failed to finish writing — three
 * different faults wearing the same face, none of them fixable by speaking up.
 *
 * So each failure says which it was. The words are for the person holding the
 * phone, not for a log: what happened, and whether trying again is worth it.
 */
export type Unheard =
  /** This build has no proxy, so audio has nowhere to go. Configuration. */
  | 'no-server'
  /** The recorder produced no file. It was never really recording. */
  | 'no-clip'
  /** There is a file and it is too small to hold speech — see `MIN_CLIP_BYTES`. */
  | 'empty-clip'
  /** The request never landed: no signal, or it ran out of time. */
  | 'unreachable'
  /** The server answered, and could not do it. */
  | 'refused'
  /** The clip arrived whole, and held no words. The honest silence. */
  | 'silent';

const SAID: Record<Unheard, string> = {
  'no-server': 'Voice needs a server — this build has none.',
  'no-clip': 'Nothing was recorded — the microphone never opened.',
  'empty-clip': 'The recording came out empty. Try holding it a moment longer.',
  unreachable: 'Could not reach the server — check your signal and try again.',
  refused: 'The server could not transcribe that.',
  silent: 'Nothing to transcribe — no words were heard.',
};

/** The one line to show when a recording produced no words. */
export function whyUnheard(why: Unheard): string {
  return SAID[why];
}
