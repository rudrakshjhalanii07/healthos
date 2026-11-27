import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Card, CardHeader, T } from './ui';

import { Colors, Radius, Spacing } from '@/constants/theme';
import type { HistoryDay, HistoryWeek } from '@/lib/archive';
import { formatDay } from '@/lib/dates';
import type { Macros } from '@/lib/macros';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmt(Math.abs(n))}`;

/** Over target reads as a warning, close to target as on-track, under as neutral. */
function tone(diff: number, target: number) {
  if (target > 0 && Math.abs(diff) / target <= 0.03) return Colors.accent;
  return diff > 0 ? Colors.warn : Colors.textDim;
}

const ROWS: { key: keyof Macros; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
];

type View_ = 'overall' | number;

/** Up to four finished weeks plus the one in progress: each day's miss, and the overall total. */
export function HistoryCard({ weeks }: { weeks: HistoryWeek[] }) {
  // Newest first, capped to the week in progress plus the four before it.
  const shown = [...weeks].reverse().slice(0, 5);
  const [view, setView] = useState<View_>('overall');
  if (shown.length === 0) return null;
  const week = typeof view === 'number' ? shown[view] : null;

  return (
    <Card>
      <CardHeader title="History · last 4 weeks" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        <Tab label="Overall" active={view === 'overall'} onPress={() => setView('overall')} />
        {shown.map((w, i) => (
          <Tab key={w.start} label={w.current ? 'This week' : w.label} active={view === i} onPress={() => setView(i)} />
        ))}
      </ScrollView>
      {week ? <WeekView week={week} /> : <Overall weeks={shown} />}
    </Card>
  );
}

function Tab({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active && styles.tabActive]}>
      <T variant="label" color={active ? Colors.text : Colors.textMuted} style={{ fontSize: 12.5 }}>
        {label}
      </T>
    </Pressable>
  );
}

function Overall({ weeks }: { weeks: HistoryWeek[] }) {
  const zero: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const total = (f: (w: HistoryWeek) => Macros) =>
    weeks.reduce<Macros>(
      (s, w) => ({
        kcal: s.kcal + f(w).kcal,
        protein: s.protein + f(w).protein,
        carbs: s.carbs + f(w).carbs,
        fat: s.fat + f(w).fat,
      }),
      zero,
    );
  const target = total((w) => w.target);
  const eaten = total((w) => w.eaten);
  const days = weeks.reduce((s, w) => s + w.loggedDays, 0);
  const missed = weeks.reduce((s, w) => s + w.missedDays, 0);

  if (days === 0) {
    return (
      <T variant="caption">
        Nothing to compare yet. Once you finish a logged day, how far you were from its target shows up here.
      </T>
    );
  }

  return (
    <View style={{ gap: Spacing.three }}>
      <View style={styles.table}>
        <Row cells={['', 'Target', 'Eaten', 'Miss']} head />
        {ROWS.map(({ key, label, unit }) => {
          const diff = eaten[key] - target[key];
          return (
            <Row
              key={key}
              cells={[
                label,
                `${fmt(target[key])}`,
                `${fmt(eaten[key])}`,
                <T key="d" variant="mono" color={tone(diff, target[key])} style={{ fontSize: 13 }}>
                  {signed(diff)} {unit}
                </T>,
              ]}
            />
          );
        })}
      </View>
      <T variant="caption">
        Across {days} finished, logged {days === 1 ? 'day' : 'days'} — about {signed((eaten.kcal - target.kcal) / days)} kcal
        a day versus target.
        {missed > 0 ? ` ${missed} tracked ${missed === 1 ? 'day was' : 'days were'} not logged and left out.` : ''}
      </T>
    </View>
  );
}

function WeekView({ week }: { week: HistoryWeek }) {
  return (
    <View style={{ gap: Spacing.three }}>
      <View style={styles.summary}>
        <Stat label="Budget" value={fmt(week.goal)} />
        <Stat label="Carried in" value={week.carryIn === 0 ? '—' : signed(week.carryIn)} />
        <Stat
          label={week.complete ? 'Carried out' : 'Carry out'}
          value={week.carryOut === null ? 'after week ends' : week.carryOut === 0 ? '—' : signed(week.carryOut)}
        />
      </View>
      {week.forgiven !== 0 && (
        <T variant="caption" color={Colors.textDim}>
          {fmt(Math.abs(week.forgiven))} kcal {week.forgiven > 0 ? 'left unspent' : 'over'} went beyond your carry limit and
          was let go.
        </T>
      )}

      <View style={styles.table}>
        {week.days.map((d) => (
          <DayRow key={d.date} day={d} />
        ))}
      </View>

      {week.loggedDays > 0 && (
        <T variant="caption">
          Week miss:{' '}
          <T variant="mono" color={tone(week.diff.kcal, week.target.kcal)} style={{ fontSize: 12 }}>
            {signed(week.diff.kcal)} kcal
          </T>{' '}
          · P {signed(week.diff.protein)} g · C {signed(week.diff.carbs)} g · F {signed(week.diff.fat)} g
        </T>
      )}
    </View>
  );
}

function DayRow({ day }: { day: HistoryDay }) {
  const name = formatDay(day.date, { weekday: 'short', day: 'numeric' });
  let right: ReactNode;
  let sub: string | null = null;

  if (day.state === 'logged') {
    right = (
      <T variant="mono" color={tone(day.diff.kcal, day.target.kcal)} style={{ fontSize: 13 }}>
        {signed(day.diff.kcal)} kcal
      </T>
    );
    sub = `${fmt(day.eaten.kcal)} of ${fmt(day.target.kcal)} · P ${signed(day.diff.protein)} · C ${signed(day.diff.carbs)} · F ${signed(day.diff.fat)}`;
  } else if (day.state === 'missed') {
    right = <Badge color={Colors.warn} bg={Colors.warnSoft}>Not logged</Badge>;
  } else if (day.state === 'before') {
    right = <T variant="caption">Before you joined</T>;
  } else {
    right = <T variant="caption">In progress</T>;
  }

  return (
    <View style={styles.dayRow}>
      <T variant="label" color={Colors.text} style={{ width: 64 }}>
        {name}
      </T>
      <View style={{ flex: 1 }}>{sub && <T variant="caption">{sub}</T>}</View>
      {right}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T variant="caption">{label}</T>
      <T variant="mono" color={Colors.text} style={{ fontSize: 14 }}>
        {value}
      </T>
    </View>
  );
}

function Row({ cells, head }: { cells: ReactNode[]; head?: boolean }) {
  return (
    <View style={styles.dayRow}>
      {cells.map((c, i) => (
        <View key={i} style={{ flex: i === 0 ? 1 : 1.2, alignItems: i === 0 ? 'flex-start' : 'flex-end' }}>
          {typeof c === 'string' ? (
            <T variant={head ? 'caption' : i === 0 ? 'label' : 'mono'} color={head || i === 0 ? undefined : Colors.text} style={i > 0 ? { fontSize: 13 } : undefined}>
              {c}
            </T>
          ) : (
            c
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: Spacing.two, paddingBottom: Spacing.one },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.surfaceHover, borderColor: Colors.borderStrong },
  summary: { flexDirection: 'row', gap: Spacing.three },
  table: { gap: 2 },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
});
