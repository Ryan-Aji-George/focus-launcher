import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Label, LineLoader, Press, ScreenIn, useActive} from '../components/ui';
import {clockParts, fmtDate, fmtDuration, fmtTime, inWindow, minutesUntil, nowMinutes} from '../time';

const wait = ms => new Promise(r => setTimeout(r, ms));

// Re-renders once a minute, exactly on the minute, instead of every second.
function useMinuteNow() {
  const [now, setNow] = useState(() => new Date());
  const active = useActive();
  useEffect(() => {
    if (active) setNow(new Date());
  }, [active]);
  useEffect(() => {
    let t;
    const schedule = () => {
      const d = new Date();
      t = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 30);
    };
    schedule();
    return () => clearTimeout(t);
  }, []);
  return now;
}

// Blinks once a second with a single redraw (no continuous animation).
function Colon({style}) {
  const active = useActive();
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!active) {
      setOn(true);
      return undefined;
    }
    const t = setInterval(() => setOn(v => !v), 1000);
    return () => clearInterval(t);
  }, [active]);
  return <Text style={[style, {opacity: on ? 1 : 0.25}]}>:</Text>;
}

const AppRow = memo(function AppRow({app, size, onOpen, onRename}) {
  const v = useRef(new Animated.Value(0)).current;
  const to = val => Animated.timing(v, {toValue: val, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
  const translateX = v.interpolate({inputRange: [0, 1], outputRange: [0, 8]});
  const opacity = v.interpolate({inputRange: [0, 1], outputRange: [1, 0.55]});
  return (
    <Pressable
      onPress={() => onOpen(app)}
      onLongPress={() => onRename(app)}
      delayLongPress={550}
      onPressIn={() => to(1)}
      onPressOut={() => to(0)}
      accessibilityRole="button"
      accessibilityHint="Long press to rename"
      style={styles.row}>
      <Animated.Text numberOfLines={1} style={[styles.rowText, {fontSize: size, opacity, transform: [{translateX}]}]}>
        {app.label}
      </Animated.Text>
    </Pressable>
  );
});

function CleanButton({say}) {
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState('');
  const fade = useRef(new Animated.Value(1)).current;
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const swap = next => {
    Animated.timing(fade, {toValue: 0, duration: 140, useNativeDriver: true}).start(() => {
      if (!alive.current) return;
      next();
      Animated.timing(fade, {toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
    });
  };

  const run = async () => {
    if (phase !== 'idle') return;
    swap(() => setPhase('busy'));
    const started = Date.now();
    let text;
    try {
      const r = await call('cleanUp');
      const mb = Math.round((r.freedMb || 0) + (r.cacheMb || 0));
      const freeGb = Math.round(((r.availMb || 0) / 1024) * 10) / 10;
      text = (mb >= 10 ? 'Freed ' + mb + ' MB' : 'Already clean') + ' · ' + freeGb + ' GB free';
    } catch (e) {
      text = 'Could not clean';
    }
    await wait(Math.max(0, 1500 - (Date.now() - started)));
    if (!alive.current) return;
    swap(() => {
      setResult(text);
      setPhase('done');
    });
    await wait(3200);
    if (alive.current) swap(() => setPhase('idle'));
  };

  return (
    <Press onPress={run} style={styles.link} hitSlop={8} accessibilityLabel="Clean memory">
      <Animated.View style={{opacity: fade, minHeight: 20, justifyContent: 'center'}}>
        {phase === 'busy' ? (
          <View style={styles.busy}>
            <Text style={styles.linkText}>cleaning</Text>
            <LineLoader width={56} color={C.soft} />
          </View>
        ) : phase === 'done' ? (
          <Text style={[styles.linkText, {color: C.soft}]}>{result}</Text>
        ) : (
          <Text style={styles.linkText}>clean</Text>
        )}
      </Animated.View>
    </Press>
  );
}

export default function Home({state, apps, portrait, width, height, say, go, refresh, launch, askRename}) {
  const now = useMinuteNow();
  const k = Math.max(0.75, Math.min(1.3, Math.min(width, height) / 800));
  const mins = nowMinutes(now);
  const free = inWindow(mins, state.startMin, state.endMin);
  const clock = clockParts(now);

  const status = state.unlocked
    ? 'Blocking is switched off'
    : free
    ? 'Free until ' + fmtTime(state.endMin)
    : fmtDuration(minutesUntil(mins, state.startMin)) + ' of focus left';

  const homeApps = useMemo(() => {
    const byPkg = {};
    apps.forEach(a => (byPkg[a.pkg] = a));
    const blocked = new Set(state.blocked || []);
    return (state.home || []).filter(p => byPkg[p] && !blocked.has(p)).map(p => byPkg[p]);
  }, [apps, state.home, state.blocked]);

  // Re-check the window each minute.
  const lastMin = useRef(mins);
  useEffect(() => {
    if (lastMin.current !== mins) {
      lastMin.current = mins;
      refresh();
    }
  }, [mins, refresh]);

  // Double tap on empty space turns the screen off.
  const lastTap = useRef(0);
  const onEmptyTap = async () => {
    const t = Date.now();
    if (t - lastTap.current > 320) {
      lastTap.current = t;
      return;
    }
    lastTap.current = 0;
    try {
      await call('lockScreen');
    } catch (e) {
      say(e && e.code === 'SERVICE_OFF' ? 'Turn on Focus blocking to use double tap' : 'Screen lock not available');
    }
  };

  const openClaude = () => call('openClaude').catch(() => say('Could not open Claude'));
  const openDrive = () => {
    if (!state.drive) return say('Add a Drive link in settings');
    return call('openUrl', state.drive).catch(() => say('Could not open the link'));
  };

  const banner = state.unlocked
    ? null
    : !state.setupDone
    ? {label: 'Finish setup', onPress: () => go('settings')}
    : !state.serviceOn
    ? {label: 'Blocking is off', onPress: () => call('openAccessibilitySettings').catch(() => {})}
    : null;

  const modeRow = (
    <View style={styles.modeRow} pointerEvents="box-none">
      <View style={styles.modeLeft} pointerEvents="none">
        <View style={[styles.dot, {backgroundColor: free ? C.free : C.text}]} />
        <Label style={free || state.unlocked ? {color: C.free} : null}>
          {state.unlocked ? 'UNLOCKED' : free ? 'FREE WINDOW' : 'FOCUS'}
        </Label>
      </View>
      {banner ? (
        <Press onPress={banner.onPress} style={styles.banner}>
          <Text style={styles.bannerText}>{banner.label}</Text>
        </Press>
      ) : null}
    </View>
  );

  const clockSize = 150 * k;
  const clockBlock = (
    <FadeIn pointerEvents="none" style={[styles.clockBlock, portrait ? {marginTop: 64 * k} : null]}>
      <View style={styles.clockLine}>
        <Text style={[styles.clock, {fontSize: clockSize, lineHeight: clockSize * 1.04}]}>{clock.h}</Text>
        <Colon style={[styles.clock, {fontSize: clockSize, lineHeight: clockSize * 1.04}]} />
        <Text style={[styles.clock, {fontSize: clockSize, lineHeight: clockSize * 1.04}]}>{clock.m}</Text>
        <Text style={[styles.ampm, {fontSize: 20 * k, marginBottom: clockSize * 0.16}]}>{clock.ap}</Text>
      </View>
      <Text style={[styles.date, {fontSize: 18 * k}]}>{fmtDate(now)}</Text>
      <Text style={[styles.status, {fontSize: 15 * k}]}>{status}</Text>
    </FadeIn>
  );

  const appsBlock = (
    <View style={{gap: 34 * k}} pointerEvents="box-none">
      <View style={styles.bigButtons} pointerEvents="box-none">
        <FadeIn delay={60} style={styles.flex1}>
          <Press onPress={openClaude} style={[styles.bigBtn, styles.claude]} accessibilityLabel="Ask Claude">
            <Text style={[styles.bigLabel, {color: C.ink, fontSize: 19 * k}]}>Ask Claude</Text>
            <Text style={[styles.bigArrow, {color: C.ink}]}>↗</Text>
          </Press>
        </FadeIn>
        <FadeIn delay={120} style={styles.flex1}>
          <Press onPress={openDrive} style={[styles.bigBtn, styles.drive]} accessibilityLabel="Open Drive">
            <Text style={[styles.bigLabel, {color: C.text, fontSize: 19 * k}]}>Drive</Text>
            <Text style={[styles.bigArrow, {color: C.muted}]}>↗</Text>
          </Press>
        </FadeIn>
      </View>
      <View pointerEvents="box-none">
        {homeApps.map((a, i) => (
          <FadeIn key={a.pkg} delay={180 + i * 55}>
            <AppRow app={a} size={28 * k} onOpen={launch} onRename={askRename} />
          </FadeIn>
        ))}
      </View>
    </View>
  );

  const links = (
    <FadeIn delay={240} style={styles.links}>
      <Press onPress={() => go('apps')} style={styles.link} hitSlop={8}>
        <Text style={styles.linkText}>apps</Text>
      </Press>
      <CleanButton say={say} />
      <Press onPress={() => go('settings')} style={styles.link} hitSlop={8}>
        <Text style={styles.linkText}>settings</Text>
      </Press>
    </FadeIn>
  );

  const body = portrait ? (
    <ScreenIn pointerEvents="box-none" style={{paddingHorizontal: 56 * k, paddingTop: 64 * k, paddingBottom: 36 * k}}>
      {modeRow}
      {clockBlock}
      <View style={styles.portraitApps} pointerEvents="box-none">
        {appsBlock}
      </View>
      {links}
    </ScreenIn>
  ) : (
    <ScreenIn pointerEvents="box-none" style={[styles.landscape, {paddingHorizontal: 88 * k, paddingTop: 56 * k, paddingBottom: 40 * k, gap: 80 * k}]}>
      <View style={styles.left} pointerEvents="box-none">
        {modeRow}
        <View style={styles.leftCenter} pointerEvents="box-none">
          {clockBlock}
        </View>
        {links}
      </View>
      <View style={styles.right} pointerEvents="box-none">
        {appsBlock}
      </View>
    </ScreenIn>
  );

  return (
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onEmptyTap} accessible={false} />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
  flex1: {flex: 1},
  landscape: {flexDirection: 'row'},
  left: {flex: 1.2},
  leftCenter: {flex: 1, justifyContent: 'center'},
  right: {flex: 1, justifyContent: 'center'},
  portraitApps: {flex: 1, justifyContent: 'center'},
  modeRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44},
  modeLeft: {flexDirection: 'row', alignItems: 'center', gap: 10},
  dot: {width: 6, height: 6, borderRadius: 3},
  banner: {borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14},
  bannerText: {color: C.soft, fontSize: 13, fontFamily: F.regular},
  clockBlock: {gap: 10},
  clockLine: {flexDirection: 'row', alignItems: 'flex-end'},
  clock: {color: C.text, fontFamily: F.thin, letterSpacing: -3, includeFontPadding: false},
  ampm: {color: C.muted, fontFamily: F.light, marginLeft: 12, letterSpacing: 1},
  date: {color: C.soft, fontFamily: F.light},
  status: {color: C.muted, fontFamily: F.regular, marginTop: 6, letterSpacing: 0.2},
  bigButtons: {flexDirection: 'row', gap: 12},
  bigBtn: {borderRadius: 18, paddingVertical: 20, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64},
  claude: {backgroundColor: C.text},
  drive: {borderWidth: 1, borderColor: C.border},
  bigLabel: {fontFamily: F.medium, letterSpacing: 0.2},
  bigArrow: {fontSize: 18, fontFamily: F.light},
  row: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingVertical: 15, minHeight: 52, justifyContent: 'center'},
  rowText: {color: C.text, fontFamily: F.light, letterSpacing: 0.2},
  links: {flexDirection: 'row', gap: 26, alignItems: 'center'},
  link: {paddingVertical: 12, minHeight: 44, justifyContent: 'center'},
  linkText: {color: C.muted, fontSize: 14, fontFamily: F.regular, letterSpacing: 0.4},
  busy: {flexDirection: 'row', alignItems: 'center', gap: 10},
});
