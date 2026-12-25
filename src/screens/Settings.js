import React, {memo, useEffect, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Label, LockIcon, Pill, Press, ScreenIn, Toggle} from '../components/ui';
import {fmtDuration, fmtTime, inWindow, minutesUntil, mod, nowMinutes} from '../time';

function useMinutes() {
  const [m, setM] = useState(() => nowMinutes(new Date()));
  useEffect(() => {
    const t = setInterval(() => setM(nowMinutes(new Date())), 5000);
    return () => clearInterval(t);
  }, []);
  return m;
}

const Chip = memo(function Chip({label, mode, onPress, onLongPress}) {
  const box = mode === 'on' ? styles.chipOn : mode === 'blocked' ? styles.chipBlocked : styles.chipOff;
  const text = mode === 'on' ? styles.textOn : mode === 'blocked' ? styles.textBlocked : styles.textOff;
  return (
    <Press onPress={onPress} onLongPress={onLongPress} style={[styles.chip, box]} scaleTo={0.93}>
      <Text style={[styles.chipText, text]}>{label}</Text>
    </Press>
  );
});

function Section({title, right, children, style, delay = 0}) {
  return (
    <FadeIn delay={delay} style={[styles.section, style]}>
      <View style={styles.sectionHead}>
        <Label>{title}</Label>
        {right ? <Text style={styles.sectionRight}>{right}</Text> : null}
      </View>
      {children}
    </FadeIn>
  );
}

function Stepper({label, value, onChange}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepRow}>
        <Press onPress={() => onChange(mod(value - 15))} style={styles.stepBtn} accessibilityLabel={label + ' 15 minutes earlier'}>
          <Text style={styles.stepBtnText}>−</Text>
        </Press>
        <Text style={styles.stepValue}>{fmtTime(value)}</Text>
        <Press onPress={() => onChange(mod(value + 15))} style={styles.stepBtn} accessibilityLabel={label + ' 15 minutes later'}>
          <Text style={styles.stepBtnText}>+</Text>
        </Press>
      </View>
    </View>
  );
}

function SetupRow({label, done, onPress}) {
  return (
    <View style={styles.setupRow}>
      <View style={[styles.check, done ? styles.checkDone : null]}>{done ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <Text style={styles.setupLabel}>{label}</Text>
      {!done ? <Pill label="Open" small onPress={onPress} /> : null}
    </View>
  );
}

export default function Settings({state, apps, portrait, say, go, setState, refresh, askRename}) {
  const mins = useMinutes();
  const free = inWindow(mins, state.startMin, state.endMin);
  const editable = state.unlocked || !state.setupDone || free;
  const [drive, setDrive] = useState(state.drive || '');

  useEffect(() => {
    setDrive(state.drive || '');
  }, [state.drive]);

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
      <Pill label="done" small onPress={() => go('home')} />
    </View>
  );

  if (!editable) {
    return (
      <ScreenIn style={styles.screen}>
        {header}
        <View style={styles.locked}>
          <FadeIn>
            <View style={styles.lockDisc}>
              <LockIcon size={38} color={C.soft} />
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

  const blocked = new Set(state.blocked || []);
  const home = state.home || [];

  const toggleHome = pkg => {
    if (home.includes(pkg)) return save({home: home.filter(p => p !== pkg)});
    if (blocked.has(pkg)) return say('Unblock it first');
    if (home.length >= 5) return say('5 apps max');
    return save({home: home.concat(pkg)});
  };
  const toggleBlock = pkg => {
    if (blocked.has(pkg)) return save({blocked: [...blocked].filter(p => p !== pkg)});
    if (pkg === 'com.anthropic.claude') return say('Claude stays open');
    return save({blocked: [...blocked, pkg]});
  };
  const setWindow = (key, val) => {
    const other = key === 'startMin' ? state.endMin : state.startMin;
    if (val === other) return say('Start and end can’t match');
    return save({[key]: val});
  };
  const commitDrive = () => {
    const v = drive.trim();
    if (v === (state.drive || '')) return;
    if (v && !/^https?:\/\//i.test(v)) return say('Link must start with https://');
    return save({drive: v});
  };
  const finishSetup = () => {
    Alert.alert('Lock settings?', 'After this, settings open only between ' + fmtTime(state.startMin) + ' and ' + fmtTime(state.endMin) + '.', [
      {text: 'Not yet', style: 'cancel'},
      {
        text: 'Lock',
        onPress: async () => {
          try {
            setState(await call('finishSetup'));
          } catch (e) {
            say('Could not finish setup');
          }
        },
      },
    ]);
  };
  const openHome = () => call('openHomeSettings').catch(() => say('Only during the free window'));

  const yt = [
    ['ytShorts', 'Shorts'],
    ['ytSubs', 'Subscriptions'],
    ['ytLibrary', 'Library'],
  ];
  const half = portrait ? styles.full : styles.half;

  return (
    <ScreenIn style={[styles.screen, portrait ? {paddingHorizontal: 40} : null]}>
      {header}
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!state.setupDone ? (
          <Section title="SETUP" style={styles.full}>
            <SetupRow label="Make Focus the home app" done={state.isDefaultLauncher} onPress={openHome} />
            <SetupRow label="Turn on Focus blocking" done={state.serviceOn} onPress={() => call('openAccessibilitySettings').catch(() => {})} />
            <SetupRow label="Keep Focus running" done={state.batteryOk !== false} onPress={() => call('openBatterySettings').catch(() => {})} />
            <View style={styles.setupEnd}>
              <Pill label="Finish setup" solid onPress={finishSetup} />
            </View>
          </Section>
        ) : null}

        <Section title="HOME SCREEN" right={home.length + ' / 5'} style={styles.full} delay={40}>
          <View style={styles.chips}>
            {apps
              .filter(a => a.pkg !== 'com.anthropic.claude')
              .map(a => (
                <Chip
                  key={a.pkg}
                  label={a.label}
                  mode={home.includes(a.pkg) ? 'on' : blocked.has(a.pkg) ? 'blocked' : 'off'}
                  onPress={() => toggleHome(a.pkg)}
                  onLongPress={() => askRename(a)}
                />
              ))}
          </View>
        </Section>

        <Section title="BLOCKED" right={String(blocked.size)} style={styles.full} delay={90}>
          <View style={styles.chips}>
            {apps.map(a => (
              <Chip
                key={a.pkg}
                label={a.label}
                mode={blocked.has(a.pkg) ? 'blocked' : 'off'}
                onPress={() => toggleBlock(a.pkg)}
                onLongPress={() => askRename(a)}
              />
            ))}
          </View>
        </Section>

        <Section title="YOUTUBE" style={half} delay={140}>
          {yt.map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => save({[key]: !state[key]})}
              style={styles.ytRow}
              accessibilityRole="switch"
              accessibilityState={{checked: !!state[key]}}>
              <Text style={styles.ytLabel}>Block {label}</Text>
              <Toggle on={!!state[key]} />
            </Pressable>
          ))}
        </Section>

        <Section title="DRIVE LINK" style={half} delay={190}>
          <TextInput
            value={drive}
            onChangeText={setDrive}
            onEndEditing={commitDrive}
            onSubmitEditing={commitDrive}
            placeholder="https://drive.google.com/…"
            placeholderTextColor={C.dim}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />
          <View style={{height: 10}} />
          <Label>FREE WINDOW</Label>
          <View style={styles.steppers}>
            <Stepper label="From" value={state.startMin} onChange={v => setWindow('startMin', v)} />
            <Stepper label="To" value={state.endMin} onChange={v => setWindow('endMin', v)} />
          </View>
        </Section>

        <FadeIn delay={240} style={[styles.full, styles.leave]}>
          <Text style={styles.leaveText}>Leave this launcher</Text>
          <Pill label="Switch launcher" onPress={openHome} />
        </FadeIn>
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingHorizontal: 72, paddingTop: 40},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20},
  title: {color: C.text, fontSize: 30, fontFamily: F.light, letterSpacing: 0.2},
  body: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 60},
  full: {width: '100%'},
  half: {width: '47%'},
  section: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingVertical: 24, gap: 16},
  sectionHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  sectionRight: {color: C.muted, fontSize: 13, fontFamily: F.mono},
  locked: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingBottom: 60},
  lockDisc: {width: 88, height: 88, borderRadius: 44, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', marginBottom: 6},
  lockTitle: {color: C.text, fontSize: 40, fontFamily: F.thin, textAlign: 'center'},
  lockCount: {color: C.muted, fontSize: 15, fontFamily: F.regular, textAlign: 'center', letterSpacing: 0.4},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderRadius: 999, paddingVertical: 10, paddingHorizontal: 15, minHeight: 42, justifyContent: 'center', borderWidth: 1},
  chipOn: {backgroundColor: C.text, borderColor: C.text},
  chipOff: {backgroundColor: 'transparent', borderColor: C.border},
  chipBlocked: {backgroundColor: C.surface, borderColor: C.hair},
  chipText: {fontSize: 14, fontFamily: F.regular},
  textOn: {color: C.ink, fontFamily: F.medium},
  textOff: {color: C.soft},
  textBlocked: {color: C.muted, textDecorationLine: 'line-through'},
  ytRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, minHeight: 50},
  ytLabel: {color: C.text, fontSize: 15, fontFamily: F.light},
  input: {color: C.text, fontSize: 14, fontFamily: F.mono, borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 10, paddingHorizontal: 0, minHeight: 44},
  steppers: {flexDirection: 'row', gap: 24, flexWrap: 'wrap'},
  stepper: {gap: 8},
  stepLabel: {color: C.muted, fontSize: 12, fontFamily: F.regular},
  stepRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepBtn: {width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center'},
  stepBtnText: {color: C.text, fontSize: 20, fontFamily: F.light, includeFontPadding: false},
  stepValue: {color: C.text, fontSize: 15, fontFamily: F.mono, minWidth: 80, textAlign: 'center'},
  leave: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingVertical: 24, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  leaveText: {color: C.text, fontSize: 15, fontFamily: F.light},
  setupRow: {flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6, minHeight: 52},
  check: {width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center'},
  checkDone: {backgroundColor: C.free, borderColor: C.free},
  checkMark: {color: C.ink, fontSize: 13, fontFamily: F.medium},
  setupLabel: {color: C.text, fontSize: 15, fontFamily: F.light, flex: 1},
  setupEnd: {flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 4},
});
