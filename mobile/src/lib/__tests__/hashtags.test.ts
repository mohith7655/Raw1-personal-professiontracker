import { hashOffers, openHash, putHash, startHash } from '../hashtags';
import type { Tag } from '../../types';

const label = (name: string, parentId?: string): Tag => ({
  id: name.toLowerCase(),
  label: name,
  icon: 'tag',
  color: '#2563eb',
  ...(parentId ? { parentId } : {}),
});

/**
 * The `#` button, for a keyboard that keeps its hash a page away. If this
 * drifted, the hash it put in would be glued to the word before it — where it
 * opens nothing — or a second press would stack them up.
 */
describe('a hash put in by the button', () => {
  it('goes in at the caret, after a space where it meets a word', () => {
    expect(startHash('')).toEqual({ text: '#', caret: 1 });
    expect(startHash('lunch with')).toEqual({ text: 'lunch with #', caret: 12 });
    expect(startHash('lunch with ')).toEqual({ text: 'lunch with #', caret: 12 });
    expect(startHash('with  today', 5)).toEqual({ text: 'with # today', caret: 6 });
    expect(startHash('withtoday', 4)).toEqual({ text: 'with #today', caret: 6 });
  });

  it('opens the labels on the hash it put in', () => {
    const put = startHash('lunch with');
    expect(openHash(put.text, put.caret)).toEqual({ at: 11, query: '' });
  });

  it('leaves a hash already waiting at the caret alone', () => {
    expect(startHash('lunch with #')).toEqual({ text: 'lunch with #', caret: 12 });
  });
});

/**
 * The `#word` being typed. If this stopped holding, the row of labels would
 * open on a hash in the middle of a word, or stay open after the word ended.
 */
describe('the hash being typed', () => {
  it('opens on a hash at the start or after a space, and closes at the next space', () => {
    expect(openHash('#')).toEqual({ at: 0, query: '' });
    expect(openHash('a meeting with #pri')).toEqual({ at: 15, query: 'pri' });
    expect(openHash('a meeting with #priya ')).toBeNull();
  });

  it('is not a tag inside a word', () => {
    expect(openHash('written in C#')).toBeNull();
    expect(openHash('see page#two')).toBeNull();
  });

  it('reads the one before the caret, not the one at the end', () => {
    const text = 'Meeting with #ju\n\nWhat is the category?';

    expect(openHash(text, 16)).toEqual({ at: 13, query: 'ju' });
    expect(openHash(text)).toBeNull();
  });
});

describe('writing the label picked', () => {
  it('writes it over what was typed, hashed as a label is, with a space after', () => {
    const text = 'a meeting with #pri';

    expect(putHash(text, openHash(text)!, 'Priya')).toEqual({
      text: 'a meeting with #priya ',
      caret: 22,
    });
  });

  it('leaves the words after it where they were', () => {
    const text = 'Meeting with #ju\n\nWhat is the category?';

    expect(putHash(text, openHash(text, 16)!, 'Juan').text).toBe(
      'Meeting with #juan\n\nWhat is the category?',
    );
  });
});

describe('what a hash offers', () => {
  const labels = [label('Approvals'), label('Priya', 'work'), label('Meal')];

  it('puts the start of a word ahead of the middle of one', () => {
    const offers = hashOffers(labels, [], 'pr');

    expect(offers.slice(0, 2)).toEqual([{ tag: labels[1] }, { tag: labels[0] }]);
  });

  it('offers the people named who are not labels yet, once each', () => {
    const offers = hashOffers(labels, ['Juan', 'Priya', 'juan'], 'ju');

    // Juan once, whatever the case; Priya is a label already. What was typed
    // comes last, as a word of its own.
    expect(offers).toEqual([{ make: 'Juan' }, { make: 'ju' }]);
  });

  it('offers what was typed as a new label, unless it already is one', () => {
    expect(hashOffers(labels, [], 'gym')).toEqual([{ make: 'gym' }]);
    expect(hashOffers(labels, [], 'meal')).toEqual([{ tag: labels[2] }]);
  });

  it('drops the punctuation a sentence put after the word', () => {
    expect(hashOffers([], [], 'gym,')).toEqual([{ make: 'gym' }]);
  });

  it('puts the lit heading’s own labels first among equals', () => {
    const offers = hashOffers([label('Plans'), label('Priya', 'work')], [], 'p', 'work');

    expect(offers[0]).toEqual({ tag: expect.objectContaining({ label: 'Priya' }) });
  });
});
