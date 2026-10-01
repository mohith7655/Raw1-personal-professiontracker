import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ChecklistField } from '../ChecklistField';
import type { ChecklistItem } from '../../types';

/**
 * The ＋ inside an entry's fields, and the lines it adds.
 *
 * Shared by the entry editor and the interview's filing card. If it broke,
 * a list could be started in one and not the other, or typing one down would
 * mean reaching back for the ＋ after every line.
 */

function Host({ start = [] }: { start?: ChecklistItem[] }) {
  const [items, setItems] = React.useState(start);
  return <ChecklistField items={items} onChange={setItems} />;
}

const lines = () => screen.queryAllByLabelText('Checklist item').map((field) => field.props.value);

describe('a checklist inside an entry', () => {
  it('is the ＋ alone until something is added', async () => {
    await render(<Host />);

    expect(screen.getByLabelText('Add checklist item')).toBeOnTheScreen();
    expect(lines()).toEqual([]);
  });

  it('adds a line from the ＋, ready to be typed into', async () => {
    await render(<Host />);

    await fireEvent.press(screen.getByLabelText('Add checklist item'));

    expect(screen.getByLabelText('Checklist item').props.autoFocus).toBe(true);
  });

  it('adds the next line straight after the one finished with Next', async () => {
    await render(
      <Host
        start={[
          { id: 'a', text: 'Brief', checked: false },
          { id: 'b', text: 'Ship', checked: false },
        ]}
      />,
    );

    await fireEvent(screen.getAllByLabelText('Checklist item')[0], 'submitEditing');

    expect(lines()).toEqual(['Brief', '', 'Ship']);
  });

  it('ticks a line and takes one away', async () => {
    await render(<Host start={[{ id: 'a', text: 'Brief', checked: false }]} />);

    await fireEvent.press(screen.getByLabelText('Check Brief'));
    expect(screen.getByLabelText('Uncheck Brief')).toBeChecked();

    await fireEvent.press(screen.getByLabelText('Remove Brief'));
    expect(lines()).toEqual([]);
  });
});
