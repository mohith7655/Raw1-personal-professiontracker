import { libraryRoute, libraryUrl, sampleItemId } from '../libraryLink';

const ID = '12345678-1234-1234-1234-123456789abc';

it('opens the shelf or a particular published item, including links with query parameters', () => {
  expect(libraryRoute('https://example.com/library')).toEqual({});
  expect(libraryRoute(`https://example.com/library/${ID}?ref=share`)).toEqual({ itemId: ID });
  expect(libraryRoute(`https://example.com/library/${ID}/`)).toEqual({ itemId: ID });
  expect(libraryRoute('https://example.com/')).toBeNull();
  expect(libraryRoute('https://example.com/library/not-a-public-id')).toBeNull();
});

it('builds a link on the website origin without leaking another route or a query', () => {
  expect(libraryUrl('https://example.com/api?private=value', ID)).toBe(`https://example.com/library/${ID}`);
  expect(() => libraryUrl('javascript:alert(1)', ID)).toThrow();
  expect(() => libraryUrl('https://example.com', '../private')).toThrow();
});

it('keeps a sample link stable across fresh journal imports', () => {
  const id = sampleItemId('routine', 'Workday');
  expect(libraryRoute(libraryUrl('https://example.com', id))).toEqual({ itemId: 'sample-routine-workday' });
  expect(libraryRoute('https://example.com/library/sample-anything-private')).toBeNull();
});
