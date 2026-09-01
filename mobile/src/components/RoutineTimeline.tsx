import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fromMinutes, hoursLabel, minutesOfDay, shortDate } from '../lib/date';
import { routineSilences } from '../lib/prompts';
import { color, font, hairline, radius, type } from '../theme';
import type { BlockKind, State } from '../types';
import { ThreeDotsMenu } from './ThreeDotsMenu';
import { Card } from './ui';

export type RoutineStatus = 'now' | 'upcoming' | 'done' | 'scheduled';

export type RoutineBlockItem = {
  id: string;
  label: string;
  routineName: string;
  routineId?: string;
  startTime: string; // "09:00"
  endTime: string;   // "17:00"
  startMin: number;  // 540
  endMin: number;    // 1020
  durationMin: number;
  kind: DisplayKind;
  emoji: string;
  status: RoutineStatus;
  progress?: number; // 0..100 for 'now'
  minutesUntilStart?: number;
  minutesUntilEnd?: number;
};

/** Smart emoji resolution based on routine label and kind */
export function getEmojiForRoutine(label: string, kind?: DisplayKind): string {
  const l = label.toLowerCase();
  if (l.includes('breakfast')) return '🍳';
  if (l.includes('lunch')) return '🥗';
  if (l.includes('dinner')) return '🍽️';
  if (l.includes('meal') || l.includes('eat') || l.includes('food')) return '🍱';
  if (l.includes('coffee') || l.includes('tea') || l.includes('snack')) return '☕';
  if (l.includes('work') || l.includes('job') || l.includes('office') || l.includes('focus') || l.includes('new time')) return '💼';
  if (l.includes('meet') || l.includes('sync') || l.includes('call')) return '👥';
  if (l.includes('gym') || l.includes('workout') || l.includes('exercise') || l.includes('run') || l.includes('sport')) return '🏃';
  if (l.includes('study') || l.includes('read') || l.includes('learn')) return '📚';
  if (l.includes('relax') || l.includes('rest') || l.includes('break') || l.includes('pause')) return '☕';
  if (l.includes('sleep') || l.includes('bed') || l.includes('night')) return '🌙';
  if (l.includes('walk') || l.includes('hike')) return '🚶';
  if (l.includes('meditat') || l.includes('yoga') || l.includes('mind')) return '🧘';

  if (kind === 'focus') return '💼';
  if (kind === 'meal') return '🥗';
  if (kind === 'break') return '☕';
  if (kind === 'personal') return '🏃';
  if (kind === 'meeting') return '👥';

  return '📌';
}

/**
 * How a block is drawn, which is not what it is stored as.
 *
 * `BlockKind` has no `meal` — a stored block is a break, a focus stretch, a
 * meeting or personal time. Lunch is worth its own icon and tint on a
 * schedule though, so it is inferred from the block's name for display only.
 * Widening `BlockKind` itself would add a fifth option to the block editor
 * and to every switch over it, to change how one row is coloured.
 */
type DisplayKind = BlockKind | 'meal';

const KIND_ACCENTS: Record<DisplayKind, { accent: string; bg: string; text: string }> = {
  focus: { accent: '#3b82f6', bg: '#eff6ff', text: '#1d4ed8' },
  meal: { accent: '#f59e0b', bg: '#fffbeb', text: '#b45309' },
  break: { accent: '#10b981', bg: '#ecfdf5', text: '#047857' },
  personal: { accent: '#8b5cf6', bg: '#f5f3ff', text: '#6d28d9' },
  meeting: { accent: '#f43f5e', bg: '#fff1f2', text: '#be123c' },
};

export function getRoutineBlocksForDate(
  state: State,
  date: string,
  nowAtMinutes: number,
  isToday: boolean,
): RoutineBlockItem[] {
  const activeRoutines = state.routines.filter((r) => !routineSilences(state, date, r.id));
  const activeRoutineIds = new Set(activeRoutines.map((r) => r.id));

  const slots = state.breaks.slots.filter((slot) => {
    if (slot.routineId) {
      return activeRoutineIds.has(slot.routineId);
    }
    return state.breaks.enabled;
  });

  const items: Omit<RoutineBlockItem, 'status' | 'progress' | 'minutesUntilStart' | 'minutesUntilEnd'>[] = [];

  for (const slot of slots) {
    const routine = slot.routineId ? state.routines.find((r) => r.id === slot.routineId) : undefined;
    const routineName = routine ? routine.label : 'Daily Schedule';
    const startMin = minutesOfDay(slot.startTime ?? slot.time);

    let endMin = slot.hasEndTime && slot.endTime ? minutesOfDay(slot.endTime) : 0;
    if (!endMin || endMin <= startMin) {
      // No 'meal' arm: that kind is display-only and is never what a block
      // is stored as, so the branch could never be taken.
      const defaultLen = slot.kind === 'focus' ? 180 : slot.kind === 'break' ? 30 : 60;
      endMin = startMin + (slot.minutes > 0 ? slot.minutes : defaultLen);
    }

    const kind: DisplayKind = slot.kind ?? (slot.label.toLowerCase().includes('work') ? 'focus' : slot.label.toLowerCase().includes('lunch') || slot.label.toLowerCase().includes('dinner') || slot.label.toLowerCase().includes('meal') || slot.label.toLowerCase().includes('breakfast') ? 'meal' : slot.label.toLowerCase().includes('break') ? 'break' : 'personal');

    const emoji = getEmojiForRoutine(slot.label, kind);

    items.push({
      id: slot.id,
      label: slot.label,
      routineName,
      routineId: slot.routineId,
      startTime: fromMinutes(startMin),
      endTime: fromMinutes(endMin),
      startMin,
      endMin,
      durationMin: endMin - startMin,
      kind,
      emoji,
    });
  }

  if (items.length === 0) {
    return [];
  }

  const fullBlocks: RoutineBlockItem[] = items.map((item) => {
    let status: RoutineStatus = 'scheduled';
    let progress: number | undefined;
    let minutesUntilStart: number | undefined;
    let minutesUntilEnd: number | undefined;

    if (isToday) {
      if (nowAtMinutes >= item.startMin && nowAtMinutes < item.endMin) {
        status = 'now';
        const total = item.endMin - item.startMin;
        const elapsed = nowAtMinutes - item.startMin;
        progress = Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
        minutesUntilEnd = item.endMin - nowAtMinutes;
      } else if (nowAtMinutes < item.startMin) {
        status = 'upcoming';
        minutesUntilStart = item.startMin - nowAtMinutes;
      } else {
        status = 'done';
      }
    } else {
      status = 'scheduled';
    }

    return {
      ...item,
      status,
      progress,
      minutesUntilStart,
      minutesUntilEnd,
    };
  });

  return fullBlocks.sort((a, b) => a.startMin - b.startMin);
}

export function RoutineTimeline({
  state,
  date,
  nowAtMinutes,
  isToday,
  onSelectRoutine,
  onManageRoutines,
}: {
  state: State;
  date: string;
  nowAtMinutes: number;
  isToday: boolean;
  onSelectRoutine?: (routineId: string | undefined) => void;
  onManageRoutines?: () => void;
}) {
  const blocks = React.useMemo(
    () => getRoutineBlocksForDate(state, date, nowAtMinutes, isToday),
    [state, date, nowAtMinutes, isToday],
  );

  const activeNowBlock = blocks.find((b) => b.status === 'now');
  const nextUpcomingBlock = blocks.find((b) => b.status === 'upcoming');

  return (
    <Card style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <View style={styles.titleRow}>
            <Text style={type.eyebrow}>Routine Timeline</Text>
            <View style={styles.liveBadge}>
              <View style={[styles.liveDot, { backgroundColor: isToday ? color.good : color.inkFaint }]} />
              <Text style={styles.liveText}>{isToday ? 'Live Today' : shortDate(date)}</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>
            {blocks.length === 0
              ? '0 blocks · tracking day routines'
              : `${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'} · tracking day routines`}
          </Text>
        </View>

        {onManageRoutines && (
          <ThreeDotsMenu
            size="sm"
            label="Routine options"
            items={[
              {
                key: 'triggers',
                label: 'Manage Triggers & Places',
                emoji: '🎯',
                onPress: onManageRoutines,
              },
            ]}
          />
        )}
      </View>

      {blocks.length === 0 ? (
        <View style={styles.quietHeroCard}>
          <Text style={styles.quietText}>Nothing scheduled</Text>
        </View>
      ) : (
        <>
          {/* Hero Active Banner */}
          {isToday && (
            <View style={styles.heroSection}>
              {activeNowBlock ? (
                <View style={styles.activeHeroCard}>
                  <View style={styles.heroRow}>
                    <View style={styles.heroBadgeNow}>
                      <View style={styles.pulseDot} />
                      <Text style={styles.heroBadgeNowText}>IN PROGRESS NOW</Text>
                    </View>
                    <Text style={styles.heroTimeRange}>
                      {activeNowBlock.startTime} – {activeNowBlock.endTime}
                    </Text>
                  </View>

                  <View style={styles.heroBody}>
                    <Text style={styles.heroEmoji}>{activeNowBlock.emoji}</Text>
                    <View style={styles.heroDetails}>
                      <Text style={styles.heroTitle}>{activeNowBlock.label}</Text>
                      <Text style={styles.heroMeta}>
                        {activeNowBlock.routineName} · {activeNowBlock.minutesUntilEnd}m remaining ({activeNowBlock.progress}% done)
                      </Text>
                    </View>
                  </View>

                  <View style={styles.progressBarTrack}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {
                          width: `${activeNowBlock.progress ?? 0}%`,
                          backgroundColor: KIND_ACCENTS[activeNowBlock.kind].accent,
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : nextUpcomingBlock ? (
                <View style={styles.upcomingHeroCard}>
                  <View style={styles.heroRow}>
                    <View style={styles.heroBadgeUpcoming}>
                      <Text style={styles.heroBadgeUpcomingText}>COMING UP NEXT</Text>
                    </View>
                    <Text style={styles.heroTimeRange}>
                      Starts at {nextUpcomingBlock.startTime}
                    </Text>
                  </View>
                  <View style={styles.heroBody}>
                    <Text style={styles.heroEmoji}>{nextUpcomingBlock.emoji}</Text>
                    <View style={styles.heroDetails}>
                      <Text style={styles.heroTitle}>{nextUpcomingBlock.label}</Text>
                      <Text style={styles.heroMeta}>
                        Starts at {nextUpcomingBlock.startTime} · {nextUpcomingBlock.routineName}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.quietHeroCard}>
                  <Text style={styles.quietText}>✨ All routines finished for today</Text>
                </View>
              )}
            </View>
          )}

          {/* 24-Hour Visual Schedule Bar */}
          <View style={styles.scheduleStripCard}>
            <View style={styles.stripLabels}>
              <Text style={styles.stripTimeLabel}>06:00</Text>
              <Text style={styles.stripTimeLabel}>09:00</Text>
              <Text style={styles.stripTimeLabel}>12:00</Text>
              <Text style={styles.stripTimeLabel}>15:00</Text>
              <Text style={styles.stripTimeLabel}>18:00</Text>
              <Text style={styles.stripTimeLabel}>21:00</Text>
            </View>

            <View style={styles.stripTrack}>
              {[6, 9, 12, 15, 18, 21].map((h) => (
                <View
                  key={h}
                  style={[
                    styles.gridLine,
                    { left: `${((h * 60 - 360) / (24 * 60 - 360)) * 100}%` },
                  ]}
                />
              ))}

              {blocks.map((block) => {
                const minStart = 6 * 60;
                const minEnd = 24 * 60;
                const totalRange = minEnd - minStart;

                const clampedStart = Math.max(minStart, Math.min(minEnd, block.startMin));
                const clampedEnd = Math.max(minStart, Math.min(minEnd, block.endMin));

                const leftPct = ((clampedStart - minStart) / totalRange) * 100;
                const widthPct = Math.max(2, ((clampedEnd - clampedStart) / totalRange) * 100);

                const colors = KIND_ACCENTS[block.kind];
                const isNow = block.status === 'now';

                return (
                  <View
                    key={block.id}
                    style={[
                      styles.spanBlock,
                      {
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: colors.accent,
                        opacity: block.status === 'done' ? 0.4 : 0.85,
                      },
                      isNow && styles.spanBlockNow,
                    ]}
                  />
                );
              })}

              {isToday && nowAtMinutes >= 360 && nowAtMinutes <= 1440 && (
                <View
                  style={[
                    styles.nowNeedle,
                    {
                      left: `${((nowAtMinutes - 360) / (1440 - 360)) * 100}%`,
                    },
                  ]}
                >
                  <View style={styles.nowNeedleHead} />
                  <View style={styles.nowNeedleLine} />
                </View>
              )}
            </View>
          </View>

          {/* Routine Cards List with Emoji Avatars */}
          <View style={styles.feedList}>
            {blocks.map((block) => {
              const colors = KIND_ACCENTS[block.kind];
              const isNow = block.status === 'now';

              return (
                <Pressable
                  key={block.id}
                  onPress={() => onSelectRoutine?.(block.routineId)}
                  style={({ pressed }) => [
                    styles.blockRow,
                    isNow && styles.blockRowNow,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.emojiAvatarBox, { backgroundColor: colors.bg }]}>
                    <Text style={styles.emojiAvatarText}>{block.emoji}</Text>
                  </View>

                  <View style={styles.blockMainInfo}>
                    <View style={styles.blockTitleRow}>
                      <Text style={styles.blockTitle}>{block.label}</Text>
                      {isNow ? (
                        <View style={styles.statusPillNow}>
                          <Text style={styles.statusPillNowText}>NOW</Text>
                        </View>
                      ) : (
                        <View style={styles.statusPillTime}>
                          <Text style={styles.statusPillTimeText}>{block.startTime}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.blockSubRow}>
                      <Text style={styles.blockRoutineTag}>{block.routineName}</Text>
                      <Text style={styles.blockDot}>·</Text>
                      <Text style={styles.blockTimeText}>
                        {block.startTime} – {block.endTime} ({hoursLabel(block.durationMin / 60)})
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
  },
  liveText: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.semibold,
    color: color.inkSoft,
  },
  subtitle: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.75,
  },

  // Hero Section
  heroSection: {
    marginTop: 2,
  },
  activeHeroCard: {
    backgroundColor: '#eff6ff',
    borderWidth: 1.5,
    borderColor: '#3b82f6',
    borderRadius: radius.lg,
    padding: 12,
    gap: 8,
  },
  upcomingHeroCard: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: radius.lg,
    padding: 12,
    gap: 6,
  },
  quietHeroCard: {
    backgroundColor: '#f8f9fa',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    padding: 10,
    alignItems: 'center',
  },
  quietText: {
    ...type.small,
    fontSize: 12,
    color: color.inkSoft,
    fontFamily: font.medium,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroBadgeNow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1d4ed8',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: '#ffffff',
  },
  heroBadgeNowText: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.bold,
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  heroBadgeUpcoming: {
    backgroundColor: '#d97706',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  heroBadgeUpcomingText: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.bold,
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  heroTimeRange: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.inkSoft,
  },
  heroBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroEmoji: {
    fontSize: 26,
  },
  heroDetails: {
    flex: 1,
  },
  heroTitle: {
    ...type.body,
    fontFamily: font.bold,
    fontSize: 15,
    color: color.ink,
  },
  heroMeta: {
    ...type.small,
    fontSize: 11,
    color: color.inkSoft,
    marginTop: 1,
  },
  progressBarTrack: {
    height: 5,
    backgroundColor: '#dbeafe',
    borderRadius: radius.full,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: radius.full,
  },

  // 24H Ruler Strip
  scheduleStripCard: {
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    padding: 10,
    gap: 6,
  },
  stripLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  stripTimeLabel: {
    ...type.small,
    fontSize: 9,
    fontFamily: font.medium,
    color: color.inkFaint,
  },
  stripTrack: {
    height: 18,
    backgroundColor: '#e5e7eb',
    borderRadius: radius.md,
    position: 'relative',
    overflow: 'hidden',
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: '#d1d5db',
    zIndex: 1,
  },
  spanBlock: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    borderRadius: 4,
    zIndex: 2,
  },
  spanBlockNow: {
    borderWidth: 1.5,
    borderColor: '#ffffff',
    zIndex: 3,
  },
  nowNeedle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    alignItems: 'center',
    zIndex: 10,
  },
  nowNeedleHead: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: '#dc2626',
    marginTop: -2,
  },
  nowNeedleLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#dc2626',
  },

  // Feed List
  feedList: {
    gap: 8,
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    padding: 10,
    gap: 12,
  },
  blockRowNow: {
    borderColor: '#3b82f6',
    backgroundColor: '#faf5ff',
  },
  emojiAvatarBox: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiAvatarText: {
    fontSize: 22,
  },
  blockMainInfo: {
    flex: 1,
    gap: 2,
  },
  blockTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  blockTitle: {
    ...type.body,
    fontSize: 14,
    fontFamily: font.semibold,
    color: color.ink,
    flexShrink: 1,
  },
  statusPillNow: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  statusPillNowText: {
    ...type.small,
    fontSize: 9,
    fontFamily: font.bold,
    color: '#ffffff',
  },
  statusPillTime: {
    backgroundColor: color.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  statusPillTimeText: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.inkSoft,
  },
  statusPillDone: {
    ...type.small,
    fontSize: 10,
    color: color.inkFaint,
  },
  blockSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  blockRoutineTag: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.medium,
    color: color.primaryInk,
  },
  blockDot: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
  },
  blockTimeText: {
    ...type.small,
    fontSize: 11,
    color: color.inkSoft,
  },
});
