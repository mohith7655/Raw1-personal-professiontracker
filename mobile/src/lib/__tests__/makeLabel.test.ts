import { labelNamed, makeLabel } from '../filing';
import { actions, getState, unloadStore } from '../../store';

/**
 * A label made at the moment of filing, rather than on the Tags screen.
 *
 * The rule lives in one place because it is reached from every surface that
 * files: the composer, the check-in, the assistant's two loops, the interview,
 * the template editor and the questions screen all make labels through this.
 * Eight copies of "what does a new label under a heading look like" is eight
 * chances for one of them to make an orphan.
 */
beforeEach(() => {
  unloadStore();
});

describe('a label made under a heading', () => {
  it('takes the heading as its parent, and the heading’s colour', () => {
    const work = actions.addTag('Work', 'box', '#3b82f6')!;

    const made = makeLabel('Rota', work.id)!;

    // Not decoration: a label only means anything inside its own category, so
    // one made while filing under Work has to be offered next time somebody
    // files under Work.
    expect(made).toMatchObject({ label: 'Rota', kind: 'tag', parentId: work.id, color: '#3b82f6' });
    expect(getState().tags.find((t) => t.id === made.id)).toBeDefined();
  });

  it('makes a loose one where nothing is filed under a heading yet', () => {
    const made = makeLabel('Rota', undefined)!;

    expect(made.label).toBe('Rota');
    expect(made).not.toHaveProperty('parentId');
  });

  it('lands in the question vocabulary, not the routine one', () => {
    // Two pools, deliberately — a routine called Work and a question filed
    // under Work are different words about different things.
    const made = makeLabel('Rota', undefined)!;

    expect(made).not.toHaveProperty('scope');
  });
});

describe('a word that already exists', () => {
  it('hands back the one that has it rather than refusing', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const rota = actions.addTag('Rota', 'tag', '#111', work.id)!;

    const again = makeLabel('Rota', work.id);

    // The store refuses to mint a second tag with that word, which is right.
    // But what was asked for was the entry filed under that word, and the word
    // exists — refusing would be the app correcting somebody who was not wrong.
    expect(again?.id).toBe(rota.id);
    expect(getState().tags.filter((t) => t.label === 'Rota')).toHaveLength(1);
  });

  it('finds it however it was capitalised', () => {
    const rota = actions.addTag('Rota', 'tag', '#111')!;

    // The same rule the store uses to decide a name is taken, so a word is
    // never refused by a comparison the person cannot see.
    expect(makeLabel('rota', undefined)?.id).toBe(rota.id);
    expect(makeLabel('  ROTA ', undefined)?.id).toBe(rota.id);
  });

  it('hands back nothing when the word is taken by a heading', () => {
    actions.addTag('Work', 'box', '#111');

    // A heading is not a thing this puts on an entry — `withCategory` is — so
    // there is nothing to hand back and the field stays open.
    expect(makeLabel('Work', undefined)).toBeNull();
  });

  it('hands back nothing for a name that is not one', () => {
    expect(makeLabel('   ', undefined)).toBeNull();
  });
});

describe('finding the label a word already is', () => {
  it('matches on the word, ignoring case and surrounding space', () => {
    const rota = actions.addTag('Rota', 'tag', '#111')!;

    expect(labelNamed('rota', getState().tags)?.id).toBe(rota.id);
    expect(labelNamed(' Rota', getState().tags)?.id).toBe(rota.id);
    expect(labelNamed('Rotas', getState().tags)).toBeUndefined();
  });
});
