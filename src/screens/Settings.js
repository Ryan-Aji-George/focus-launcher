import React, {useEffect, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, LockIcon, Pill, Press, PulseRing, ScreenIn, SectionCard, Toggle} from '../components/ui';
import {fmtDuration, fmtTime, inWindow, minutesUntil, mod, nowMinutes} from '../time';

function useMinutes() {
  const [m, setM] = useState(() => nowMinutes(new Date()));
  useEffect(() => {
    const t = setInterval(() => setM(nowMinutes(new Date())), 5000);
    return () => clearInterval(t);
  }, []);
  return m;
}

function Chip({label, mode, onPress}) {
  const look = mode === 'on' ? styles.chipOn : mode === 'blocked' ? styles.chipBlocked : styles.chipOff;
  const text = mode === 'on' ? C.amberText : mode === 'blocked' ? C.blockText : '#D9D5CC';
  return (
    <Press onPress={onPress} style={[styles.chip, look]} scaleTo={0.92}>
      <Text style={[styles.chipText, {color: text}]}>{label}</Text>
    </Press>
  );
}

function Stepper({label, value, onChange}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepRow}>
        <Press onPress={() => onChange(mod(value - 15))} style={styles.stepBtn} accessibilityLabel={label + ' earlier'}>
          <Text style={styles.stepBtnText}>−</Text>
        </Press>
        <Text style={styles.stepValue}>{fmtTime(value)}</Text>
        <Press onPress={() => onChange(mod(value + 15))} style={styles.stepBtn} accessibilityLabel={label + ' later'}>
          <Text style={styles.stepBtnText}>+</Text>
        </Press>
      </View>
    </View>
  );
}

function SetupRow({label, done, action, onPress}) {
  return (
    <View style={styles.setupRow}>
      <View style={[styles.check, done ? styles.checkDone : null]}>{done ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <Text style={styles.setupLabel}>{label}</Text>
      {!done ? <Pill label={action} dark onPress={onPress} /> : null}
    </View>
  );
}

export default function Settings({state, apps, portrait, say, go, setState, refresh}) {
  const mins = useMinutes();
  const free = inWindow(mins, state.startMin, state.endMin);
  const editable = !state.setupDone || free;
  const [drive, setDrive] = useState(state.drive || '');

  useEffect(() => {
    setDrive(state.drive || '');
  }, [state.drive]);

  const save = async patch => {
    try {
      const next = await call('save', patch);
      setState(next);
    } catch (e) {
      if (e && e.code === 'LOCKED') say('Settings are locked now');
      else say(e && e.message ? e.message : 'Could not save');
      refresh();
    }
  };

  const header = (
    <View style={styles.head}>
      <Text style={styles.title}>Settings</Text>
      <Pill label="done" dark onPress={() => go('home')} />
    </View>
  );

  if (!editable) {
    return (
      <ScreenIn style={styles.screen}>
        {header}
        <View style={styles.locked}>
          <View style={styles.lockWrap}>
            <PulseRing size={120} color={C.amber} />
            <View style={styles.lockDisc}>
              <LockIcon size={44} />
            </View>
          </View>
          <FadeIn>
            <Text style={styles.lockTitle}>Opens at {fmtTime(state.startMin)}</Text>
          </FadeIn>
          <FadeIn delay={90}>
            <Text style={styles.lockCount}>{fmtDuration(minutesUntil(mins, state.startMin)).toUpperCase()}</Text>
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
    if (v && !/^https?:\/\//i.test(v)) {
      say('Link must start with https://');
      return;
    }
    save({drive: v});
  };
  const finishSetup = () => {
    Alert.alert('Lock settings?', 'After this, settings only open between ' + fmtTime(state.startMin) + ' and ' + fmtTime(state.endMin) + '.', [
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
  const openHome = async () => {
    try {
      await call('openHomeSettings');
    } catch (e) {
      say('Only during the free window');
    }
  };

  const yt = [
    ['ytShorts', 'Shorts'],
    ['ytSubs', 'Subscriptions'],
    ['ytLibrary', 'Library'],
  ];
  const half = portrait ? styles.full : styles.half;

  return (
    <ScreenIn style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!state.setupDone ? (
          <FadeIn style={styles.full}>
            <SectionCard title="Setup">
              <SetupRow label="Make Focus the home app" done={state.isDefaultLauncher} action="Open" onPress={openHome} />
              <SetupRow label="Turn on blocking" done={state.serviceOn} action="Open" onPress={() => call('openAccessibilitySettings').catch(() => {})} />
              <View style={styles.setupEnd}>
                <Pill label="Finish setup" onPress={finishSetup} />
              </View>
            </SectionCard>
          </FadeIn>
        ) : null}

        <FadeIn delay={40} style={styles.full}>
          <SectionCard title="Home screen apps" right={home.length + ' / 5'}>
            <View style={styles.chips}>
              {apps
                .filter(a => a.pkg !== 'com.anthropic.claude')
                .map(a => (
                  <Chip key={a.pkg} label={a.label} mode={home.includes(a.pkg) ? 'on' : blocked.has(a.pkg) ? 'blocked' : 'off'} onPress={() => toggleHome(a.pkg)} />
                ))}
            </View>
          </SectionCard>
        </FadeIn>

        <FadeIn delay={100} style={styles.full}>
          <SectionCard title="Blocked apps" right={String(blocked.size)}>
            <View style={styles.chips}>
              {apps.map(a => (
                <Chip key={a.pkg} label={a.label} mode={blocked.has(a.pkg) ? 'blocked' : 'off'} onPress={() => toggleBlock(a.pkg)} />
              ))}
            </View>
          </SectionCard>
        </FadeIn>

        <FadeIn delay={160} style={half}>
          <SectionCard title="YouTube" style={styles.grow}>
            {yt.map(([key, label]) => (
              <Pressable key={key} onPress={() => save({[key]: !state[key]})} style={styles.ytRow} accessibilityRole="switch" accessibilityState={{checked: !!state[key]}}>
                <Text style={styles.ytLabel}>Block {label}</Text>
                <Toggle on={!!state[key]} />
              </Pressable>
            ))}
          </SectionCard>
        </FadeIn>

        <FadeIn delay={220} style={half}>
          <SectionCard title="Drive link" style={styles.grow}>
            <TextInput
              value={drive}
              onChangeText={setDrive}
              onEndEditing={commitDrive}
              onSubmitEditing={commitDrive}
              placeholder="https://drive.google.com/..."
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
            />
            <Text style={[styles.sub, {marginTop: 8}]}>Free window</Text>
            <View style={styles.steppers}>
              <Stepper label="From" value={state.startMin} onChange={v => setWindow('startMin', v)} />
              <Stepper label="To" value={state.endMin} onChange={v => setWindow('endMin', v)} />
            </View>
          </SectionCard>
        </FadeIn>

        <FadeIn delay={280} style={styles.full}>
          <SectionCard>
            <View style={styles.leaveRow}>
              <Text style={styles.sectionTitle}>Leave this launcher</Text>
              <Pill label="Switch launcher" onPress={openHome} />
            </View>
          </SectionCard>
        </FadeIn>
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingHorizontal: 56, paddingTop: 40},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24},
  title: {color: C.text, fontSize: 32, fontFamily: F.regular},
  body: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 20, paddingBottom: 60},
  full: {width: '100%'},
  half: {width: '49%'},
  grow: {flexGrow: 1},
  locked: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, paddingBottom: 60},
  lockWrap: {width: 120, height: 120, alignItems: 'center', justifyContent: 'center'},
  lockDisc: {width: 92, height: 92, borderRadius: 46, backgroundColor: '#1A1714', borderWidth: 1, borderColor: C.blockBg, alignItems: 'center', justifyContent: 'center'},
  lockTitle: {color: C.text, fontSize: 52, fontFamily: F.regular, textAlign: 'center'},
  lockCount: {color: C.muted, fontSize: 16, fontFamily: F.mono, letterSpacing: 2, textAlign: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderRadius: 999, paddingVertical: 11, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderWidth: 1},
  chipOn: {backgroundColor: C.amber, borderColor: C.amber},
  chipOff: {backgroundColor: 'transparent', borderColor: C.borderStrong},
  chipBlocked: {backgroundColor: C.blockBg, borderColor: C.blockBorder},
  chipText: {fontSize: 14, fontFamily: F.medium},
  ytRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 12, minHeight: 54},
  ytLabel: {color: C.text, fontSize: 15, fontFamily: F.regular},
  input: {backgroundColor: C.card, borderWidth: 1, borderColor: C.borderStrong, borderRadius: 10, color: C.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontFamily: F.mono, minHeight: 46},
  sub: {color: C.text, fontSize: 17, fontFamily: F.medium},
  sectionTitle: {color: C.text, fontSize: 17, fontFamily: F.medium},
  steppers: {flexDirection: 'row', gap: 16, flexWrap: 'wrap'},
  stepper: {gap: 8},
  stepLabel: {color: C.muted, fontSize: 13, fontFamily: F.regular},
  stepRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepBtn: {width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center'},
  stepBtnText: {color: C.text, fontSize: 22, fontFamily: F.regular, includeFontPadding: false},
  stepValue: {color: C.text, fontSize: 16, fontFamily: F.mono, minWidth: 82, textAlign: 'center'},
  leaveRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16},
  setupRow: {flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10, minHeight: 56},
  check: {width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center'},
  checkDone: {backgroundColor: C.green, borderColor: C.green},
  checkMark: {color: C.amberText, fontSize: 15, fontFamily: F.medium},
  setupLabel: {color: C.text, fontSize: 15, fontFamily: F.regular, flex: 1},
  setupEnd: {flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 6},
});
