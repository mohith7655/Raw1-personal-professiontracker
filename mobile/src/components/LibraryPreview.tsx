import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Shared } from '../lib/library';
import { layout, type } from '../theme';

/** The actual contents are visible before a visitor commits a copy to their journal. */
export function LibraryPreview({ item }: { item: Shared }) {
  if (item.kind === 'template') {
    return <View style={styles.list}>{item.payload.questions.map((q, i) =>
      <Text key={i} style={type.body}>{i + 1}. {q}</Text>,
    )}</View>;
  }
  if (item.kind === 'question') {
    const q = item.payload;
    return <View style={styles.list}>
      <Text style={type.body}>{q.question}</Text>
      {q.options?.map((option, i) => <Text key={i} style={type.small}>{option}</Text>)}
      {q.flowSteps?.map((step, i) => <Text key={i} style={type.small}>{step.question}</Text>)}
    </View>;
  }
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return <View style={styles.list}>
    <Text style={type.small}>{item.payload.days?.map((d) => days[d]).join(' · ') || 'Every day'}</Text>
    {item.payload.blocks.map((block, i) => <Text key={i} style={type.body}>
      {block.time}{block.endTime ? `–${block.endTime}` : ''} · {block.label}
    </Text>)}
    {item.payload.questions.map((q, i) => <Text key={`q${i}`} style={type.small}>{q.question}</Text>)}
  </View>;
}

const styles = StyleSheet.create({ list: { gap: layout.controlGap } });
