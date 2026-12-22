import React, {useEffect, useState} from 'react';
import {Alert, PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Label, Pill, ScreenIn, useActive} from '../components/ui';
import {fmtDuration, fmtTime, inWindow, minutesUntil, nowMinutes} from '../time';

function useNow(everyMs) {
  const [now, setNow] = useState(() => Date.now());
  const active = useActive();
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs, active]);
  return now;
}

function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function when(t) {
  const d = new Date(t);
  const h = d.getHours();
  return DAY[d.getDay()] + ' ' + (h % 12 === 0 ? 12 : h % 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM');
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

export default function Status({state, say, go, setState, refresh}) {
  const emergency = state.emergencyActive;
  const now = useNow(emergency ? 1000 : 20000);
  const mins = nowMinutes(new Date(now));
  const free = inWindow(mins, state.startMin, state.endMin);

  const open = name => call(name).catch(e => say(e && e.code === 'LOCKED' ? 'Locked during focus' : 'Could not open'));

  const askNotifications = async () => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const r = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
      if (r !== PermissionsAndroid.RESULTS.GRANTED) open('openNotificationSettings');
    } else {
      open('openNotificationSettings');
    }
    setTimeout(refresh, 600);
  };

  const finishSetup = () => {
    if (!state.serviceOn || !state.overlayOk) {
      say('Turn on the first two steps first');
      return;
    }
    Alert.alert(
      'Start Focus Lock?',
      'Outside ' + fmtTime(state.startMin) + ' – ' + fmtTime(state.endMin) + ', your phone shows only your allowed apps, and settings stay locked.',
      [
        {text: 'Not yet', style: 'cancel'},
        {
          text: 'Start',
          onPress: async () => {
            try {
              setState(await call('finishSetup'));
            } catch (e) {
              say('Could not finish setup');
            }
          },
        },
      ],
    );
  };

  const endEmergency = async () => {
    try {
      setState(await call('endEmergency'));
    } catch (e) {
      say('Could not end it');
    }
  };

  let kicker;
  let headline;
  let sub;
  if (!state.setupDone) {
    kicker = 'SETUP';
    headline = 'Almost ready';
    sub = 'Finish the steps below';
  } else if (emergency) {
    kicker = 'EMERGENCY UNLOCK';
    headline = mmss(state.emergencyUntil - now);
    sub = 'Focus comes back when this reaches zero';
  } else if (free) {
    kicker = 'FREE WINDOW';
    headline = 'Free';
    sub = 'Until ' + fmtTime(state.endMin);
  } else {
    kicker = 'FOCUS';
    headline = 'Focus';
    sub = fmtDuration(minutesUntil(mins, state.startMin)) + ' left · free at ' + fmtTime(state.startMin);
  }

  const warn = state.setupDone && (!state.serviceOn || !state.overlayOk);

  return (
    <ScreenIn style={styles.screen}>
      <View style={styles.head}>
        <Label>FOCUS LOCK</Label>
        <Pill label="settings" small onPress={() => go('settings')} />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <FadeIn style={styles.hero}>
          <Label style={free && state.setupDone && !emergency ? {color: C.free} : null}>{kicker}</Label>
          <Text style={styles.headline}>{headline}</Text>
          <Text style={styles.sub}>{sub}</Text>
          {emergency ? (
            <View style={styles.heroAction}>
              <Pill label="End now" onPress={endEmergency} />
            </View>
          ) : null}
        </FadeIn>

        {warn ? (
          <FadeIn delay={60} style={styles.warn}>
            <Text style={styles.warnText}>{!state.serviceOn ? 'Blocking is off' : 'Display over other apps is off'}</Text>
            <Pill label="Fix" small solid onPress={() => open(!state.serviceOn ? 'openAccessibilitySettings' : 'openOverlaySettings')} />
          </FadeIn>
        ) : null}

        {!state.setupDone ? (
          <FadeIn delay={80} style={styles.section}>
            <Label>SETUP</Label>
            <SetupRow label="Display over other apps" done={state.overlayOk} onPress={() => open('openOverlaySettings')} />
            <SetupRow label="Turn on Focus Lock blocking" done={state.serviceOn} onPress={() => open('openAccessibilitySettings')} />
            <SetupRow label="Allow the emergency timer notification" done={state.notifyOk} onPress={askNotifications} />
            <SetupRow label="Keep Focus Lock running" done={state.batteryOk} onPress={() => open('openBatterySettings')} />
            <View style={styles.setupEnd}>
              <Pill label="Start Focus Lock" solid onPress={finishSetup} />
            </View>
          </FadeIn>
        ) : null}

        <FadeIn delay={120} style={styles.section}>
          <Label>EMERGENCY UNLOCKS</Label>
          <View style={styles.statRow}>
            <Text style={styles.statBig}>{state.weeklyLimit === 0 ? '–' : state.left}</Text>
            <Text style={styles.statText}>
              {state.weeklyLimit === 0 ? 'turned off' : 'of ' + state.weeklyLimit + ' left this week · ' + state.emergencyMinutes + ' min each'}
            </Text>
          </View>
        </FadeIn>

        {state.log && state.log.length ? (
          <FadeIn delay={160} style={styles.section}>
            <Label>RECENT</Label>
            {state.log.slice(0, 8).map((e, i) => (
              <View key={e.t + '-' + i} style={styles.logRow}>
                <Text style={styles.logWhen}>{when(e.t)}</Text>
                <Text style={styles.logWhy}>{e.r}</Text>
              </View>
            ))}
          </FadeIn>
        ) : null}
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingHorizontal: 28, paddingTop: 28},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48},
  body: {paddingBottom: 60},
  hero: {paddingTop: 36, paddingBottom: 30, gap: 8},
  headline: {color: C.text, fontSize: 64, fontFamily: F.thin, includeFontPadding: false, marginTop: 4},
  sub: {color: C.muted, fontSize: 15, fontFamily: F.regular},
  heroAction: {flexDirection: 'row', marginTop: 14},
  warn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 16, marginBottom: 8},
  warnText: {color: C.text, fontSize: 15, fontFamily: F.regular, flex: 1, marginRight: 12},
  section: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingVertical: 22, gap: 12},
  statRow: {flexDirection: 'row', alignItems: 'baseline', gap: 12},
  statBig: {color: C.text, fontSize: 44, fontFamily: F.thin, includeFontPadding: false},
  statText: {color: C.muted, fontSize: 14, fontFamily: F.regular, flex: 1},
  logRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6},
  logWhen: {color: C.soft, fontSize: 14, fontFamily: F.light},
  logWhy: {color: C.muted, fontSize: 14, fontFamily: F.regular},
  setupRow: {flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52},
  check: {width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center'},
  checkDone: {backgroundColor: C.free, borderColor: C.free},
  checkMark: {color: C.ink, fontSize: 13, fontFamily: F.medium},
  setupLabel: {color: C.text, fontSize: 15, fontFamily: F.light, flex: 1},
  setupEnd: {flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 6},
});
