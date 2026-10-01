import { joinDraft, joinLine } from '../voice';

/**
 * Where a spoken sentence lands in a field that may already hold words.
 *
 * Every text field has a microphone beside it, so a transcript meets whatever
 * was typed there first. Prose gets a sentence break at the seam; a one-line
 * field — a name, a label, a question — gets a space, and loses the full stop
 * a transcriber adds to everything. If these stopped holding, speaking a name
 * would file "Long walk." and speaking twice would glue words together.
 */
describe('speaking into prose', () => {
  it('starts the draft when there is none', () => {
    expect(joinDraft('', 'Woke at four.')).toBe('Woke at four.');
  });

  it('adds a sentence break before a second thought', () => {
    expect(joinDraft('Woke at four', 'Back to sleep by five.')).toBe(
      'Woke at four. Back to sleep by five.',
    );
  });
});

describe('speaking into a one-line field', () => {
  it('drops the full stop a transcriber puts on a name', () => {
    expect(joinLine('', 'Long walk.')).toBe('Long walk');
  });

  it('keeps a question its question mark', () => {
    expect(joinLine('', 'How did it go?')).toBe('How did it go?');
  });

  it('joins a name said in two halves with a space, not a sentence break', () => {
    expect(joinLine('Morning', 'walk.')).toBe('Morning walk');
  });
});
