import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Account } from '../../auth';
import type { LibraryItem } from '../../library';
import { actions, getState, unloadStore } from '../../store';
import { LibraryScreen } from '../LibraryScreen';

const mockShelf: LibraryItem[] = [];
const mockPublish = jest.fn(async () => null);

jest.mock('../../library', () => ({
  ...jest.requireActual('../../library'),
  loadLibrary: jest.fn(async () => mockShelf),
  loadLibraryItem: jest.fn(async (id: string) => mockShelf.find((item) => item.id === id) ?? { error: 'This item is no longer available.' }),
  loadPublicName: jest.fn(async () => null),
  publish: (...args: unknown[]) => (mockPublish as (...a: unknown[]) => unknown)(...args),
  withdraw: jest.fn(async () => null),
}));

const ME: Account = { id: 'me', email: 'raman@example.com', isGuest: false, isLocal: false };
const GUEST: Account = { id: 'guest', email: null, isGuest: true, isLocal: false };
const LOCAL: Account = { id: 'local', email: null, isGuest: true, isLocal: true };

beforeEach(() => {
  unloadStore();
  mockShelf.length = 0;
  mockPublish.mockClear();
});

const shelved = (over: Partial<LibraryItem>): LibraryItem =>
  ({
    id: 'item1',
    kind: 'question',
    sourceId: 'their-ask',
    title: 'Did you stretch today?',
    summary: 'Meal · answered yes or no',
    authorId: 'someone',
    authorName: 'Asha',
    createdAt: '2026-09-29T08:00:00Z',
    payload: { question: 'Did you stretch today?', type: 'meal', responseFormat: 'yesno' },
    filing: { tags: [] },
    ...over,
  }) as LibraryItem;

/**
 * Your things, and everyone's.
 *
 * Private is what is in your journal, each with a way to share it; Public is
 * what has been shared, each with who shared it and a way to add a copy. If
 * the halves blurred, a private question could read as published, or a public
 * one could be added with no idea whose it was.
 */
describe('the library', () => {
  it('lists your own things privately, each with a way to share it', async () => {
    actions.addAsk('How was your day?', '21:00', 'emotion');
    await render(<LibraryScreen account={ME} onBack={() => {}} />);

    expect(screen.getByText('How was your day?')).toBeOnTheScreen();
    expect(screen.getByLabelText('Share How was your day? to the public library')).toBeOnTheScreen();
  });

  it('shares under the name given, with the wording and none of the schedule', async () => {
    const ask = actions.addAsk('How was your day?', '21:00', 'emotion');
    await render(<LibraryScreen account={ME} onBack={() => {}} />);

    await fireEvent.press(screen.getByLabelText('Share How was your day? to the public library'));
    await fireEvent.changeText(screen.getByLabelText('The name it is shown under'), 'Raman');
    await fireEvent.press(screen.getByLabelText('Share it'));

    await waitFor(() => expect(mockPublish).toHaveBeenCalled());
    const [userId, outgoing, name] = mockPublish.mock.calls[0] as unknown as [
      string,
      { sourceId: string; payload: unknown },
      string,
    ];
    expect(userId).toBe('me');
    expect(name).toBe('Raman');
    expect(outgoing.sourceId).toBe(ask.id);
    expect(JSON.stringify(outgoing.payload)).not.toContain('21:00');
  });

  it('shows what is shared with who shared it, and adds a copy of your own', async () => {
    mockShelf.push(shelved({}));
    await render(<LibraryScreen account={ME} onBack={() => {}} />);

    await fireEvent.press(screen.getByText('Public'));
    expect(await screen.findByText('Did you stretch today?')).toBeOnTheScreen();
    expect(screen.getByText('by Asha')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Add Did you stretch today? to yours'));
    await fireEvent.press(screen.getByLabelText('Add it to yours'));

    const copy = getState().asks.find((a) => a.question === 'Did you stretch today?');
    expect(copy?.enabled).toBe(false);
    expect(screen.getByText('Added')).toBeOnTheScreen();
  });

  it('opens on the half its door was for', async () => {
    mockShelf.push(shelved({}));
    await render(<LibraryScreen account={ME} half="public" onBack={() => {}} />);

    expect(await screen.findByText('by Asha')).toBeOnTheScreen();
  });

  it('marks your own shared things as yours rather than offering to add them', async () => {
    mockShelf.push(shelved({ authorId: 'me', authorName: 'Raman' }));
    await render(<LibraryScreen account={ME} onBack={() => {}} />);

    await fireEvent.press(screen.getByText('Public'));
    expect(await screen.findByText('Yours')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add Did you stretch today? to yours')).not.toBeOnTheScreen();
  });

  it('lets a guest browse but not share', async () => {
    actions.addAsk('How was your day?', '21:00', 'emotion');
    await render(<LibraryScreen account={GUEST} onBack={() => {}} />);

    expect(screen.queryByLabelText('Share How was your day? to the public library')).not.toBeOnTheScreen();
    expect(screen.getByText(/Guests can browse the public library but not share/)).toBeOnTheScreen();
  });

  it('lets a local journal browse and copy from the public library', async () => {
    mockShelf.push(shelved({}));
    await render(<LibraryScreen account={LOCAL} onBack={() => {}} />);

    await fireEvent.press(screen.getByText('Public'));
    await fireEvent.press(await screen.findByLabelText('Add Did you stretch today? to yours'));
    await fireEvent.press(screen.getByLabelText('Add it to yours'));
    expect(getState().asks.some((ask) => ask.question === 'Did you stretch today?')).toBe(true);
  });

  it('lets a signed-out visitor preview and continue without writing into an unhydrated journal', async () => {
    const use = jest.fn();
    mockShelf.push(shelved({}));
    await render(<LibraryScreen account={null} publicOnly onUse={use} onBack={() => {}} />);
    await fireEvent.press(await screen.findByLabelText('Preview Did you stretch today?'));
    await fireEvent.press(screen.getByLabelText('Use this in my journal'));
    expect(use).toHaveBeenCalledWith('item1');
    expect(getState().asks).toHaveLength(0);
    expect(screen.queryByText('Private')).not.toBeOnTheScreen();
  });

  it('opens a directly linked item even when it is not on the first shelf page', async () => {
    mockShelf.push(shelved({ id: 'older' }));
    await render(<LibraryScreen account={null} publicOnly initialItemId="older" onBack={() => {}} />);
    expect(await screen.findByLabelText('Use this in my journal')).toBeOnTheScreen();
  });

  it('explains a withdrawn item and still offers the public library', async () => {
    await render(<LibraryScreen account={null} publicOnly initialItemId="missing" onBack={() => {}} />);
    expect(await screen.findByText('This item is no longer available.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Retry this public item')).toBeOnTheScreen();
  });
});

const HEALTH = { label: 'Health', icon: 'heart', color: '#be123c' };
const MEAL = { label: 'meal', icon: 'meal', color: '#b45309' };

/**
 * Categories and tags, on both halves.
 *
 * Each half narrows by what is filed on it, and a copy off the shelf is filed
 * in your own words before it is added — found by name, changeable, and the
 * author's made yours only when you say so. If this stopped holding, the
 * public half could not be searched by what things are about, and every copy
 * would land filed under nothing.
 */
describe('filing in the library', () => {
  it('narrows your own things by category', async () => {
    const health = actions.addTag('Health', 'heart', '#be123c', undefined, 'category')!;
    const work = actions.addTag('Work', 'box', '#1d4ed8', undefined, 'category')!;
    actions.updateAsk(actions.addAsk('Did you sleep well?', '08:00', 'sleep').id, { categoryId: health.id });
    actions.updateAsk(actions.addAsk('What shipped today?', '18:00', 'idea').id, { categoryId: work.id });
    await render(<LibraryScreen account={ME} onBack={() => {}} />);

    await fireEvent.press(screen.getByLabelText('Show Health'));

    expect(screen.getByText('Did you sleep well?')).toBeOnTheScreen();
    expect(screen.queryByText('What shipped today?')).not.toBeOnTheScreen();
  });

  it('narrows the shelf by the words it was filed under', async () => {
    mockShelf.push(
      shelved({ id: 'a', title: 'Breakfast?', filing: { category: HEALTH, tags: [MEAL] } }),
      shelved({ id: 'b', title: 'Standup?', filing: { category: { ...HEALTH, label: 'Work' }, tags: [] } }),
    );
    await render(<LibraryScreen account={ME} half="public" onBack={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Show tag meal'));

    expect(screen.getByText('Breakfast?')).toBeOnTheScreen();
    expect(screen.queryByText('Standup?')).not.toBeOnTheScreen();
  });

  it('files a copy under your own category and tag of the same name', async () => {
    const health = actions.addTag('health', 'box', '#065f46', undefined, 'category')!;
    const meal = actions.addTag('Meal', 'meal', '#065f46', health.id, 'tag')!;
    mockShelf.push(shelved({ filing: { category: HEALTH, tags: [MEAL] } }));
    await render(<LibraryScreen account={ME} half="public" onBack={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Add Did you stretch today? to yours'));
    // Only a chosen category carries the ✕ that clears it.
    expect(screen.getByLabelText('Clear the category health')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Add it to yours'));

    const copy = getState().asks.find((a) => a.question === 'Did you stretch today?')!;
    expect(copy.categoryId).toBe(health.id);
    expect(copy.tagIds).toEqual([meal.id]);
  });

  it('makes the author’s category and tag yours only when asked', async () => {
    mockShelf.push(shelved({ filing: { category: HEALTH, tags: [MEAL] } }));
    await render(<LibraryScreen account={ME} half="public" onBack={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Add Did you stretch today? to yours'));
    expect(getState().tags.some((t) => t.label === 'Health')).toBe(false);

    await fireEvent.press(screen.getByLabelText(/^Use Asha's category and tags/));
    await fireEvent.press(screen.getByLabelText('Add it to yours'));

    const health = getState().tags.find((t) => t.label === 'Health')!;
    const copy = getState().asks.find((a) => a.question === 'Did you stretch today?')!;
    expect(health.color).toBe('#be123c');
    expect(copy.categoryId).toBe(health.id);
  });
});
