import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { color, hairline, radius, type } from '../theme';

/**
 * Interactive Clock Dial Face TimePicker for Web & Mobile Web.
 */
export function TimePicker({
  title,
  value,
  onCancel,
  onConfirm,
}: {
  title: string;
  /** HH:MM */
  value: string;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [totalMinutes, setTotalMinutes] = React.useState(() => minutesOfDay(value));
  const [mode, setMode] = React.useState<'hours' | 'minutes'>('hours');

  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;

  const setHour = (h: number) => {
    setTotalMinutes(h * 60 + minute);
    // After picking hour, auto switch to minute selection
    setMode('minutes');
  };

  const setMinute = (m: number) => {
    setTotalMinutes(hour * 60 + m);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable style={styles.scrim} onPress={onCancel} accessibilityRole="button" />

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.grip} />
          <Text style={styles.title}>{title}</Text>

          {/* Time Display Header */}
          <View style={styles.timeDisplay}>
            <Pressable onPress={() => setMode('hours')}>
              <Text style={[styles.timeUnit, mode === 'hours' && styles.timeUnitActive]}>
                {String(hour).padStart(2, '0')}
              </Text>
            </Pressable>
            <Text style={styles.timeColon}>:</Text>
            <Pressable onPress={() => setMode('minutes')}>
              <Text style={[styles.timeUnit, mode === 'minutes' && styles.timeUnitActive]}>
                {String(minute).padStart(2, '0')}
              </Text>
            </Pressable>
          </View>

          {/* Mode Switcher */}
          <View style={styles.modeTabs}>
            <Pressable
              onPress={() => setMode('hours')}
              style={[styles.modeTab, mode === 'hours' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, mode === 'hours' && styles.modeTabTextActive]}>
                Hours
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('minutes')}
              style={[styles.modeTab, mode === 'minutes' && styles.modeTabActive]}
            >
              <Text style={[styles.modeTabText, mode === 'minutes' && styles.modeTabTextActive]}>
                Minutes
              </Text>
            </Pressable>
          </View>

          {/* Clock Dial Face */}
          <View style={styles.clockContainer}>
            <ClockDial
              mode={mode}
              selectedHour={hour}
              selectedMinute={minute}
              onSelectHour={setHour}
              onSelectMinute={setMinute}
            />
          </View>

          {/* Action Buttons */}
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(fromMinutes(totalMinutes))}
              style={styles.confirmBtn}
            >
              <Text style={styles.confirmText}>Set time</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ClockDial({
  mode,
  selectedHour,
  selectedMinute,
  onSelectHour,
  onSelectMinute,
}: {
  mode: 'hours' | 'minutes';
  selectedHour: number;
  selectedMinute: number;
  onSelectHour: (h: number) => void;
  onSelectMinute: (m: number) => void;
}) {
  const isHours = mode === 'hours';
  const size = 220;
  const center = size / 2;
  const radiusOuter = 82;

  const items = isHours
    ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  const activeVal = isHours ? (selectedHour % 12 === 0 ? 12 : selectedHour % 12) : Math.round(selectedMinute / 5) * 5;
  const activeIdx = items.indexOf(activeVal >= 0 ? activeVal : items[0]);

  const angleDeg = (activeIdx * (360 / items.length) - 90);
  const angleRad = (angleDeg * Math.PI) / 180;
  const handX = center + radiusOuter * Math.cos(angleRad);
  const handY = center + radiusOuter * Math.sin(angleRad);

  return (
    <View style={[styles.clockDial, { width: size, height: size }]}>
      <View style={[styles.centerHub, { left: center - 4, top: center - 4 }]} />

      <View
        style={[
          styles.handLine,
          {
            left: center,
            top: center,
            width: radiusOuter,
            transform: [
              { translateY: -1.5 },
              { rotate: `${angleDeg + 90}deg` },
            ],
          },
        ]}
      />
      <View
        style={[
          styles.handCircle,
          {
            left: handX - 16,
            top: handY - 16,
          },
        ]}
      />

      {items.map((val, idx) => {
        const itemAngle = (idx * (360 / items.length) - 90) * (Math.PI / 180);
        const x = center + radiusOuter * Math.cos(itemAngle);
        const y = center + radiusOuter * Math.sin(itemAngle);
        const isSelected = isHours
          ? (selectedHour % 12 === val % 12)
          : (Math.round(selectedMinute / 5) * 5 === val);

        return (
          <Pressable
            key={val}
            onPress={() => {
              if (isHours) {
                const isPm = selectedHour >= 12;
                let targetH = val;
                if (val === 12) targetH = isPm ? 12 : 0;
                else if (isPm) targetH = val + 12;
                onSelectHour(targetH);
              } else {
                onSelectMinute(val);
              }
            }}
            style={[
              styles.clockNum,
              {
                left: x - 16,
                top: y - 16,
              },
            ]}
          >
            <Text
              style={[
                styles.clockNumText,
                isSelected && styles.clockNumTextSelected,
              ]}
            >
              {isHours ? val : String(val).padStart(2, '0')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 12,
    alignItems: 'center',
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: { ...type.body, fontFamily: 'InterSemiBold', textAlign: 'center' },

  timeDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  timeUnit: {
    fontFamily: 'InterBold',
    fontSize: 42,
    color: color.inkSoft,
    paddingHorizontal: 6,
  },
  timeUnitActive: {
    color: color.primary,
    backgroundColor: color.primaryFixed,
    borderRadius: radius.md,
  },
  timeColon: {
    fontFamily: 'InterBold',
    fontSize: 40,
    color: color.inkSoft,
  },

  modeTabs: {
    flexDirection: 'row',
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: 3,
    width: '100%',
    maxWidth: 220,
    marginBottom: 14,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: radius.md - 2,
  },
  modeTabActive: {
    backgroundColor: color.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modeTabText: { ...type.small, fontSize: 12, color: color.inkSoft },
  modeTabTextActive: { fontFamily: 'InterSemiBold', color: color.primaryInk },

  clockContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  clockDial: {
    borderRadius: 110,
    backgroundColor: color.surface,
    position: 'relative',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  centerHub: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.primary,
    zIndex: 3,
  },
  handLine: {
    position: 'absolute',
    height: 3,
    backgroundColor: color.primary,
    zIndex: 2,
  },
  handCircle: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: color.primary,
    zIndex: 2,
    opacity: 0.3,
  },
  clockNum: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  clockNumText: {
    ...type.body,
    fontSize: 14,
    fontFamily: 'InterMedium',
    color: color.ink,
  },
  clockNumTextSelected: {
    fontFamily: 'InterBold',
    color: color.primaryInk,
  },

  actions: { flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.lg,
    alignItems: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  cancelText: { ...type.button, fontSize: 14, color: color.ink },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.lg,
    alignItems: 'center',
    backgroundColor: color.primary,
  },
  confirmText: { ...type.button, fontSize: 14, color: color.onAccent },
});
