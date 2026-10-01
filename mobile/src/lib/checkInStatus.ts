import type { CheckPointStatus } from './prompts';

/** The shared symbols for question states across timelines, lists, and check-ins. */
export const CHECK_IN_STATUS_ICON = {
  answered: '✅',
  unanswered: '❗',
  upcoming: '⏳',
} as const;

export type CheckInStatusKind = keyof typeof CHECK_IN_STATUS_ICON;

/** Missed and overdue are both unanswered; now and ahead are still upcoming. */
export function checkInStatusKind(status: CheckPointStatus): CheckInStatusKind {
  if (status === 'done') return 'answered';
  if (status === 'missed' || status === 'overdue') return 'unanswered';
  return 'upcoming';
}

export function checkInStatusIcon(status: CheckPointStatus): string {
  return CHECK_IN_STATUS_ICON[checkInStatusKind(status)];
}
