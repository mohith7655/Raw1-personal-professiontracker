import React from 'react';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { useStore } from '../store';
import { categoriesOf, tagsIn, type TagScope } from '../types';
import { FilingPicker } from './FilingPicker';

/** Adapts an entry's stored ids to the one category/tag picker used by forms. */
export function EntryFiling({ tagIds, onChange, editing = true, scope = 'question', tagsBelow }: {
  tagIds: string[];
  onChange: (ids: string[]) => void;
  editing?: boolean;
  scope?: TagScope;
  /** See `FilingPicker`'s `tagsBelow`. */
  tagsBelow?: boolean;
}) {
  const state = useStore();
  const vocabulary = tagsIn(state.tags, scope);
  const categoryId = chosenCategory(state, tagIds, scope);
  // Some hosts persist immediately. Read the latest draft for consecutive
  // category/tag callbacks (clearing a category clears its selected tags too).
  const current = React.useRef(tagIds);
  current.current = tagIds;
  const change = (ids: string[]) => {
    current.current = ids;
    onChange(ids);
  };
  return (
    <FilingPicker
      categories={categoriesOf(vocabulary)}
      tags={offeredTags(vocabulary)}
      categoryId={categoryId}
      tagIds={tagIds}
      locked={false}
      editing={editing}
      tagsBelow={tagsBelow}
      onCategory={(id) => change(withCategory(state, current.current, id, scope))}
      onToggleTag={(id) => change(current.current.includes(id)
        ? current.current.filter((existing) => existing !== id)
        : [...current.current, id])}
      onCreateTag={(label) => makeLabel(label, categoryId, state, scope)}
    />
  );
}
