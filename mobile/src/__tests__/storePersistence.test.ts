import AsyncStorage from '@react-native-async-storage/async-storage';
import { actions, getState, hydrate, isEmptyJournal, unloadStore } from '../store';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  jest.restoreAllMocks();
  unloadStore();
});

describe('journal persistence across account changes', () => {
  it('does not replace a journal that only has setup or preferences', () => {
    unloadStore();
    expect(isEmptyJournal()).toBe(true);
    actions.addTemplate('My interview');
    expect(isEmptyJournal()).toBe(false);

    unloadStore();
    actions.setReminders({ morning: '07:15' });
    expect(isEmptyJournal()).toBe(false);
  });

  it('keeps the latest rapid save when an earlier write is slow', async () => {
    const disk = new Map<string, string>();
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => disk.get(key) ?? null);
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
      if (value.includes('"first"') && !value.includes('"second"')) await pause(20);
      disk.set(key, value);
    });

    await hydrate('persistence-test');
    expect(isEmptyJournal()).toBe(true);
    actions.addIdea('first');
    actions.addIdea('second');
    unloadStore();
    await hydrate('persistence-test');

    expect(getState().ideas.map((idea) => idea.text)).toEqual(['second', 'first']);
  });

  it('does not apply an old account read after switching accounts', async () => {
    let releaseOld: (() => void) | undefined;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
      if (key.endsWith(':old')) await new Promise<void>((resolve) => { releaseOld = resolve; });
      return null;
    });

    const old = hydrate('old');
    await pause(0);
    unloadStore();
    await hydrate('new');
    actions.addIdea('new account');
    releaseOld?.();
    await old;

    expect(getState().ideas.map((idea) => idea.text)).toEqual(['new account']);
  });
});
