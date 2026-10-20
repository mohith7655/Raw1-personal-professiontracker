import { loadLibrary, loadLibraryItem, loadPublicName } from '../library';
import { sampleLibrary } from '../lib/sampleLibrary';

let mockRows: Record<string, unknown>[] = [];
let mockFailure = false;
let mockHang = false;
const mockFilters: [string, unknown][] = [];
const mockSignals: AbortSignal[] = [];

jest.mock('../supabase', () => ({
  supabase: {
    from: () => {
      const filters: [string, unknown][] = [];
      let single = false;
      const result = () => {
        if (mockFailure) throw new Error('Network unavailable');
        return { data: mockRows.filter((row) => filters.every(([key, value]) => row[key] === value)), error: null };
      };
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters.push([key, value]); mockFilters.push([key, value]); return query; },
        is: (key: string, value: unknown) => { filters.push([key, value]); mockFilters.push([key, value]); return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: () => { single = true; return query; },
        abortSignal: (signal: AbortSignal) => { mockSignals.push(signal); return query; },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          const response = mockHang ? new Promise(() => {}) : Promise.resolve().then(() => {
            const got = result();
            return { ...got, data: single ? got.data[0] ?? null : got.data };
          });
          return response.then(resolve, reject);
        },
      };
      return query;
    },
  },
}));

beforeEach(() => {
  mockRows = []; mockFilters.length = 0; mockSignals.length = 0;
  mockFailure = false; mockHang = false;
});

function sampleRow() {
  const sample = sampleLibrary().find((item) => item.id === 'sample-template-meeting')!;
  return { id: '11111111-1111-4111-8111-111111111111', kind: sample.kind, source_id: sample.id,
    title: 'Meeting from the database', summary: sample.summary, payload: sample.payload,
    filing: sample.filing, author_id: null, author: null, created_at: sample.createdAt };
}

it('uses each database starter once and keeps user publications with the same source separate', async () => {
  mockRows = [sampleRow(), { ...sampleRow(), id: '22222222-2222-4222-8222-222222222222',
    author_id: 'real-user', author: { display_name: 'Asha' }, title: 'My meeting' }];
  const items = await loadLibrary();
  if (!Array.isArray(items)) throw new Error(items.error);
  expect(items.filter((item) => item.id === 'sample-template-meeting')).toHaveLength(1);
  expect(items.find((item) => item.id === 'sample-template-meeting')?.title).toBe('Meeting from the database');
  expect(items.find((item) => item.id.startsWith('2222'))?.authorName).toBe('Asha');
  expect(items).toHaveLength(sampleLibrary().length + 1);
});

it('resolves the stable sample link to its current Supabase definition', async () => {
  mockRows = [sampleRow()];
  const item = await loadLibraryItem('sample-template-meeting');
  expect(item).toMatchObject({ id: 'sample-template-meeting', title: 'Meeting from the database', authorId: null, authorName: 'RA1 samples' });
  expect(mockFilters).toContainEqual(['author_id', null]);
  expect(mockFilters).toContainEqual(['source_id', 'sample-template-meeting']);
});

it('retains the bundled sample when offline and reports an unavailable community item', async () => {
  mockFailure = true;
  expect(await loadLibraryItem('sample-template-meeting')).toMatchObject({ title: 'Meeting' });
  expect(await loadLibraryItem('11111111-1111-4111-8111-111111111111')).toEqual({ error: 'The library could not be reached. Try again.' });
});

it('releases starter links, community links and the shelf when transport never responds', async () => {
  jest.useFakeTimers();
  try {
    mockHang = true;
    const starter = loadLibraryItem('sample-template-meeting');
    const community = loadLibraryItem('11111111-1111-4111-8111-111111111111');
    const shelf = loadLibrary();
    const name = loadPublicName('real-user');
    await jest.advanceTimersByTimeAsync(10000);
    expect(await starter).toMatchObject({ title: 'Meeting' });
    expect(await community).toEqual({ error: 'The library could not be reached. Try again.' });
    expect(await shelf).toEqual({ error: 'The library could not be reached. Try again.' });
    expect(await name).toBeNull();
    expect(mockSignals).toHaveLength(4);
    expect(mockSignals.every((signal) => signal.aborted)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

it('loads an author name and tolerates a failed profile read', async () => {
  mockRows = [{ user_id: 'real-user', display_name: 'Asha' }];
  expect(await loadPublicName('real-user')).toBe('Asha');
  mockFailure = true;
  expect(await loadPublicName('real-user')).toBeNull();
});
