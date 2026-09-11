import { Platform } from 'react-native';
import { hush, say } from '../speech';

// Read as the web build, where the clip is a data URI. The native branch
// writes it to the cache through a dynamic `import`, which this runner cannot
// evaluate — and none of what is being tested here is about the file.
Object.defineProperty(Platform, 'OS', { get: () => 'web' });

/**
 * Reading a question out loud, and knowing when to stop.
 *
 * The interview asks out loud and is answered out loud, and both halves want
 * the one audio session. What is pinned here is that the answer wins: a
 * question is a network call away — up to twenty seconds of it — and the reply
 * to `/api/speak` can land long after the person has stopped listening and
 * started talking. When it does, it must not take the session back, because
 * taking it back stops a live recording (outright on iOS, by resetting the
 * audio mode under a capture on Android) and the answer is lost without a word
 * of warning.
 *
 * The second thing pinned is that `hush` always resolves the caller. `say`
 * resolves at the *end* of the clip, and a clip that is paused never reaches
 * one — so an interrupted question used to leave the screen awaiting a promise
 * that could never settle.
 */

/** Stands for a microphone that has opened. Flipped by the tests that need it. */
let mockMicOpen = false;

jest.mock('../voice', () => ({ micHasSession: () => mockMicOpen }));

const mockSpeakQuestion = jest.fn();
jest.mock('../ai', () => ({
  isApiConfigured: true,
  speakQuestion: (...args: unknown[]) => mockSpeakQuestion(...args),
}));

type Listener = (status: { didJustFinish: boolean }) => void;

type FakePlayer = {
  played: boolean;
  paused: boolean;
  removed: boolean;
  addListener: (name: string, fn: Listener) => { remove: () => void };
  play: () => void;
  pause: () => void;
  remove: () => void;
  /** What the phone does when the clip runs out. */
  finishClip: () => void;
};

const mockPlayers: FakePlayer[] = [];
const mockSetAudioMode = jest.fn(async () => {});

jest.mock('expo-audio', () => ({
  setAudioModeAsync: () => mockSetAudioMode(),
  createAudioPlayer: () => {
    const heard: Listener[] = [];
    const player: FakePlayer = {
      played: false,
      paused: false,
      removed: false,
      addListener: (_name, fn) => {
        heard.push(fn);
        return { remove: () => {} };
      },
      play: () => {
        player.played = true;
      },
      pause: () => {
        player.paused = true;
      },
      remove: () => {
        player.removed = true;
      },
      finishClip: () => heard.slice().forEach((fn) => fn({ didJustFinish: true })),
    };
    mockPlayers.push(player);
    return player;
  },
}));

/** A `speakQuestion` that does not answer until the test says so. */
function pending() {
  let land: (clip: { audio: string; mime: string } | null) => void = () => {};
  const reply = new Promise<{ audio: string; mime: string } | null>((resolve) => {
    land = resolve;
  });
  mockSpeakQuestion.mockReturnValue(reply);
  return { land: () => land({ audio: 'AAAA', mime: 'audio/mpeg' }) };
}

/** Lets every already-settled promise in the chain run to its next await. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  hush();
  mockMicOpen = false;
  mockPlayers.length = 0;
  mockSetAudioMode.mockClear();
  mockSpeakQuestion.mockReset();
});

describe('a question arriving late', () => {
  it('does not take the audio session back off a microphone that has opened', async () => {
    const clip = pending();
    const spoken = say('What is the idea about?', 'alloy');

    // The answer starts before the question has finished downloading, which is
    // the ordinary case: the reader already knows what they want to say.
    mockMicOpen = true;
    clip.land();

    await expect(spoken).resolves.toBe('cut');
    // The two things that would have killed the recording, neither of them done.
    expect(mockSetAudioMode).not.toHaveBeenCalled();
    expect(mockPlayers).toHaveLength(0);
  });

  it('does not play the question over the answer being recorded', async () => {
    const clip = pending();
    void say('What should we call it?', 'alloy');

    mockMicOpen = true;
    clip.land();
    await settle();

    // A question read out into an open microphone comes back as the answer.
    expect(mockPlayers.some((player) => player.played)).toBe(false);
  });

  it('is dropped when it was hushed while still being fetched', async () => {
    const clip = pending();
    const spoken = say('What is the idea about?', 'alloy');

    hush();
    clip.land();

    await expect(spoken).resolves.toBe('cut');
    expect(mockPlayers).toHaveLength(0);
  });
});

describe('a question already being read out', () => {
  /** Gets one to the point of playing, and hands back the player. */
  const start = async () => {
    mockSpeakQuestion.mockResolvedValue({ audio: 'AAAA', mime: 'audio/mpeg' });
    const spoken = say('What is the idea about?', 'alloy');
    await settle();
    return { spoken, player: mockPlayers[0] };
  };

  it('resolves rather than leaving the screen awaiting it forever', async () => {
    const { spoken, player } = await start();
    expect(player.played).toBe(true);

    hush();

    // Not 'spoke': it was stopped. The distinction is what keeps the interview
    // from reporting a broken voice every time somebody answers early.
    await expect(spoken).resolves.toBe('cut');
    expect(player.paused).toBe(true);
    expect(player.removed).toBe(true);
  });

  it('says it spoke when the clip ran to its end', async () => {
    const { spoken, player } = await start();

    player.finishClip();

    await expect(spoken).resolves.toBe('spoke');
  });

  it('is stopped by the next question rather than talked over', async () => {
    const { spoken, player } = await start();

    mockSpeakQuestion.mockResolvedValue({ audio: 'BBBB', mime: 'audio/mpeg' });
    const next = say('What should we call it?', 'alloy');
    await settle();

    await expect(spoken).resolves.toBe('cut');
    expect(player.paused).toBe(true);
    expect(mockPlayers).toHaveLength(2);

    mockPlayers[1].finishClip();
    await expect(next).resolves.toBe('spoke');
  });
});
