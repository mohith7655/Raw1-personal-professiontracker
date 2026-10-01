import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { TagWord } from '../TagWord';
import { color } from '../../theme';
import type { Tag } from '../../types';

/**
 * Categories are solid, tags are words — RULES.md §10.
 *
 * If this stops holding, the question row, the timeline, the filing picker,
 * the template row and the Tags screen go back to drawing a category and a
 * label however each one happens to — and the one difference that tells them
 * apart at a glance goes with it.
 */
const meal: Tag = { id: 'm', label: 'Meal', icon: 'meal', color: '#b45309', kind: 'tag' };
const health: Tag = { id: 'h', label: 'Health', icon: 'heart', color: '#1d4ed8', kind: 'category' };

const styleOf = (node: ReturnType<typeof screen.getByText>) =>
  StyleSheet.flatten(node.props.style) ?? {};

describe('a tag', () => {
  it('draws its icon beside its hashed word', async () => {
    await render(<TagWord tag={meal} />);

    expect(screen.getByText('#meal')).toBeOnTheScreen();
    expect(screen.getAllByTestId('tag-glyph', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('carries its colour in the word, with nothing behind it', async () => {
    await render(<TagWord tag={meal} accessibilityLabel="Filed under Meal" />);

    expect(styleOf(screen.getByText('#meal')).color).toBe('#b45309');
    expect(styleOf(screen.getByLabelText('Filed under Meal')).backgroundColor).toBeUndefined();
  });
});

describe('a category', () => {
  it('is named bare, and still wears its icon', async () => {
    await render(<TagWord tag={health} heading />);

    expect(screen.getByText('Health')).toBeOnTheScreen();
    expect(screen.queryByText('#health')).not.toBeOnTheScreen();
    expect(screen.getAllByTestId('tag-glyph', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('is a solid pill in its own colour, its name in white', async () => {
    await render(<TagWord tag={health} heading accessibilityLabel="Filed under Health" />);

    expect(styleOf(screen.getByLabelText('Filed under Health')).backgroundColor).toBe('#1d4ed8');
    expect(styleOf(screen.getByText('Health')).color).toBe(color.onAccent);
  });
});
