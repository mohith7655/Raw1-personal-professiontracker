import { whyUnheard, type Unheard } from '../heard';
import { readClip, worthSending } from '../../voice';

/**
 * What the app says when a recording produced no words.
 *
 * This used to be one sentence for six different faults, and five of them were
 * not the microphone's. What is tested here is that the sentence names the
 * fault: a build with no server, a clip that never got written, and a request
 * that never landed each read as themselves, and only a clip that arrived
 * whole and held nothing gets "Nothing to transcribe".
 */

const REASONS: Unheard[] = [
  'no-server',
  'no-clip',
  'empty-clip',
  'unreachable',
  'refused',
  'silent',
];

describe('why a recording came back empty', () => {
  it('says something different for every fault', () => {
    const said = REASONS.map(whyUnheard);
    expect(new Set(said).size).toBe(REASONS.length);
  });

  it('keeps "nothing to transcribe" for the one case it is true of', () => {
    expect(whyUnheard('silent')).toMatch(/nothing to transcribe/i);
    for (const why of REASONS.filter((reason) => reason !== 'silent')) {
      expect(whyUnheard(why)).not.toMatch(/nothing to transcribe/i);
    }
  });

  it('sends a build with no server to the server, not to the microphone', () => {
    expect(whyUnheard('no-server')).toMatch(/server/i);
    expect(whyUnheard('no-server')).not.toMatch(/microphone/i);
  });
});

/**
 * A recorder that never opened still leaves a file behind.
 *
 * On Android `record()` is a silent no-op when the recorder is not prepared,
 * and `stop()` then throws inside the native module, leaving a container that
 * was never finished being written. The path survives all of that, so the size
 * of what is at the end of it is the only honest signal — and posting a header
 * is a round trip that comes back as silence and gets blamed on the mic.
 */
describe('judging a finished recording', () => {
  /** base64 is four characters per three bytes, which is all the floor reads. */
  const bytes = (n: number) => 'A'.repeat(Math.ceil(n / 3) * 4);

  it('calls a file that was never written no clip at all', () => {
    expect(worthSending('', 'audio/m4a')).toEqual({ why: 'no-clip' });
  });

  it('refuses a file too small to hold speech rather than posting it', () => {
    // 128 bytes: past nothing, nowhere near a tenth of a second of audio.
    expect(worthSending(bytes(128), 'audio/m4a')).toEqual({ why: 'empty-clip' });
  });

  it('hands back a real recording, with the type it was encoded as', () => {
    const got = worthSending(bytes(8000), 'audio/webm');
    expect(got).toEqual({ clip: { base64: bytes(8000), mime: 'audio/webm' } });
  });

  it('does not go looking for a file the recorder never named', async () => {
    // The empty string is what `uri` reads as on Android until a path is set,
    // which is the state a microphone that never opened leaves it in.
    await expect(readClip('')).resolves.toEqual({ why: 'no-clip' });
  });
});
