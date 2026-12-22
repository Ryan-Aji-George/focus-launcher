import React, {memo, useEffect, useState} from 'react';
import {Alert, ScrollView, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Label, LockIcon, Pill, Press, ScreenIn} from '../components/ui';
import {fmtDuration, fmtTime, inWindow, minutesUntil, mod, nowMinutes} from '../time';

const DURATIONS = [5, 10, 15, 30, 60];

function useMinutes() {
  const [m, setM] = useState(() => nowMinutes(new Date()));
  useEffect(() => {
    const t = setInterval(() => setM(nowMinutes(new Date())), 5000);
    return () => clearInterval(t);
  }, []);
  return m;
}

const Chip = memo(function Chip({label, on, onPress}) {
  return (
    <Press onPress={onPress} style={[styles.chip, on ? styles.chipOn : styles.chipOff]} scaleTo={0.93}>
      <Text style={[styles.chipText, on ? styles.textOn : styles.textOff]}>{label}</Text>
    </Press>
  );
});

function Section({title, right, children, delay = 0}) {
  return (
    <FadeIn delay={delay} style={styles.section}>
      <View style={styles.sectionHead}>
        <Label>{title}</Label>
        {right ? <Text style={styles.sectionRight}>{right}</Text> : null}
      </View>
      {children}
    </FadeIn>
  );
}

function Stepper({label, value, text, onMinus, onPlus}) {
  return (
    <View style={styles.stepper}>
      {label ? <Text style={styles.stepLabel}>{label}</Text> : null}
      <View style={styles.stepRow}>
        <Press onPress={onMinus} style={styles.stepBtn} accessibilityLabel={(label || '') + ' less'}>
          <Text style={styles.stepBtnText}>−</Text>
        </Press>
        <Text style={styles.stepValue}>{text != null ? text : value}</Text>
        <Press onPress={onPlus} style={styles.stepBtn} accessibilityLabel={(label || '') + ' more'}>
          <Text style={styles.stepBtnText}>+</Text>
        </Press>
      </View>
    </View>
  );
}

export default function Settings({state, apps, say, go, setState, refresh}) {
  const mins = useMinutes();
  const free = inWindow(mins, state.startMin, state.endMin);
  const editable = !state.setupDone || free;

  const save = async patch => {
    try {
      setState(await call('save', patch));
    } catch (e) {
      say(e && e.code === 'LOCKED' ? 'Settings are locked now' : e && e.message ? e.message : 'Could not save');
      refresh();
    }
  };

  const header = (
    <View style={styles.head}>
      <Text style={styles.title}>Settings</Text>
      <Pill label="done" small onPress={() => go('status')} />
    </View>
  );

  if (!editable) {
    return (
      <ScreenIn style={styles.screen}>
        {header}
        <View style={styles.locked}>
          <FadeIn>
            <View style={styles.lockDisc}>
              <LockIcon size={36} color={C.soft} />
            </View>
          </FadeIn>
          <FadeIn delay={80}>
            <Text style={styles.lockTitle}>Opens at {fmtTime(state.startMin)}</Text>
          </FadeIn>
          <FadeIn delay={160}>
            <Text style={styles.lockCount}>in {fmtDuration(minutesUntil(mins, state.startMin))}</Text>
          </FadeIn>
        </View>
      </ScreenIn>
    );
  }

  const allowed = new Set(state.allowed || []);
  const choosable = apps.filter(a => !a.always);
  const toggle = pkg => {
    const next = new Set(allowed);
    if (next.has(pkg)) next.delete(pkg);
    else next.add(pkg);
    save({allowed: [...next]});
  };
  const setWindow = (key, val) => {
    const other = key === 'startMin' ? state.endMin : state.startMin;
    if (val === other) return say('Start and end can’t match');
    return save({[key]: val});
  };
  const resetWeek = () => {
    Alert.alert('Reset this week?', 'Gives back all ' + state.weeklyLimit + ' emergency unlocks for this week.', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Reset',
        onPress: async () => {
          try {
            setState(await call('resetWeek'));
            say('Unlocks reset');
          } catch (e) {
            say('Only during the free window');
          }
        },
      },
    ]);
  };
  const allowedCount = choosable.filter(a => allowed.has(a.pkg)).length;

  return (
    <ScreenIn style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Section title="ALLOWED DURING FOCUS" right={String(allowedCount)}>
          <View style={styles.chips}>
            {choosable.map(a => (
              <Chip key={a.pkg} label={a.label} on={allowed.has(a.pkg)} onPress={() => toggle(a.pkg)} />
            ))}
          </View>
          <Text style={styles.note}>Calls, contacts, alarms and the lock screen always work.</Text>
        </Section>

        <Section title="EMERGENCY UNLOCKS" delay={60}>
          <Stepper
            label="Per week"
            value={state.weeklyLimit}
            text={state.weeklyLimit === 0 ? 'off' : String(state.weeklyLimit)}
            onMinus={() => state.weeklyLimit > 0 && save({weeklyLimit: state.weeklyLimit - 1})}
            onPlus={() => state.weeklyLimit < 7 && save({weeklyLimit: state.weeklyLimit + 1})}
          />
          <Text style={styles.stepLabel}>Each lasts</Text>
          <View style={styles.chips}>
            {DURATIONS.map(d => (
              <Chip key={d} label={d + ' min'} on={state.emergencyMinutes === d} onPress={() => save({emergencyMinutes: d})} />
            ))}
          </View>
          <View style={styles.resetRow}>
            <Text style={styles.resetText}>
              {state.used} used this week · {state.left} left
            </Text>
            <Pill label="Reset" small onPress={resetWeek} disabled={state.used === 0} />
          </View>
        </Section>

        <Section title="FREE WINDOW" delay={120}>
          <View style={styles.steppers}>
            <Stepper
              label="From"
              text={fmtTime(state.startMin)}
              onMinus={() => setWindow('startMin', mod(state.startMin - 15))}
              onPlus={() => setWindow('startMin', mod(state.startMin + 15))}
            />
            <Stepper
              label="To"
              text={fmtTime(state.endMin)}
              onMinus={() => setWindow('endMin', mod(state.endMin - 15))}
              onPlus={() => setWindow('endMin', mod(state.endMin + 15))}
            />
          </View>
        </Section>
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingHorizontal: 28, paddingTop: 28},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, minHeight: 48},
  title: {color: C.text, fontSize: 28, fontFamily: F.light},
  body: {paddingBottom: 60},
  section: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingVertical: 22, gap: 14},
  sectionHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  sectionRight: {color: C.muted, fontSize: 13, fontFamily: F.mono},
  locked: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingBottom: 60},
  lockDisc: {width: 84, height: 84, borderRadius: 42, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', marginBottom: 6},
  lockTitle: {color: C.text, fontSize: 36, fontFamily: F.thin, textAlign: 'center'},
  lockCount: {color: C.muted, fontSize: 15, fontFamily: F.regular, textAlign: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderRadius: 999, paddingVertical: 10, paddingHorizontal: 15, minHeight: 42, justifyContent: 'center', borderWidth: 1},
  chipOn: {backgroundColor: C.text, borderColor: C.text},
  chipOff: {backgroundColor: 'transparent', borderColor: C.border},
  chipText: {fontSize: 14, fontFamily: F.regular},
  textOn: {color: C.ink, fontFamily: F.medium},
  textOff: {color: C.soft},
  note: {color: C.muted, fontSize: 13, fontFamily: F.regular},
  steppers: {flexDirection: 'row', gap: 24, flexWrap: 'wrap'},
  stepper: {gap: 8},
  stepLabel: {color: C.muted, fontSize: 12, fontFamily: F.regular},
  stepRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepBtn: {width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center'},
  stepBtnText: {color: C.text, fontSize: 20, fontFamily: F.light, includeFontPadding: false},
  stepValue: {color: C.text, fontSize: 15, fontFamily: F.mono, minWidth: 80, textAlign: 'center'},
  resetRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4},
  resetText: {color: C.soft, fontSize: 14, fontFamily: F.light},
});
