import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Press, PulseRing, ScreenIn} from '../components/ui';
import {clockParts, fmtDate, fmtDuration, fmtTime, inWindow, minutesUntil, nowMinutes} from '../time';

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function BlinkColon({style}) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1000),
        Animated.timing(v, {toValue: 0.25, duration: 120, useNativeDriver: true}),
        Animated.delay(880),
        Animated.timing(v, {toValue: 1, duration: 120, useNativeDriver: true}),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.Text style={[style, {opacity: v}]}>:</Animated.Text>;
}

function AppRow({label, onPress, size}) {
  const v = useRef(new Animated.Value(0)).current;
  const to = val => Animated.timing(v, {toValue: val, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
  const translateX = v.interpolate({inputRange: [0, 1], outputRange: [0, 10]});
  const arrowX = v.interpolate({inputRange: [0, 1], outputRange: [-10, 0]});
  return (
    <Pressable onPress={onPress} onPressIn={() => to(1)} onPressOut={() => to(0)} accessibilityRole="button" style={styles.row}>
      <Animated.Text numberOfLines={1} style={[styles.rowText, {fontSize: size, transform: [{translateX}]}]}>
        {label}
      </Animated.Text>
      <Animated.Text style={[styles.rowArrow, {opacity: v, transform: [{translateX: arrowX}]}]}>→</Animated.Text>
    </Pressable>
  );
}

export default function Home({state, apps, portrait, width, height, say, go, refresh}) {
  const now = useNow();
  const k = Math.max(0.75, Math.min(1.3, Math.min(width, height) / 800));
  const mins = nowMinutes(now);
  const free = inWindow(mins, state.startMin, state.endMin);
  const color = free ? C.green : C.amber;
  const clock = clockParts(now);

  const status = free
    ? 'Free until ' + fmtTime(state.endMin)
    : 'Focus until ' + fmtTime(state.startMin) + ' · ' + fmtDuration(minutesUntil(mins, state.startMin)) + ' left';

  const homeApps = useMemo(() => {
    const byPkg = {};
    apps.forEach(a => (byPkg[a.pkg] = a));
    const blocked = new Set(state.blocked || []);
    return (state.home || []).filter(p => byPkg[p] && !blocked.has(p)).map(p => byPkg[p]);
  }, [apps, state.home, state.blocked]);

  // Refresh the free-window flag when the minute changes.
  const lastMin = useRef(mins);
  useEffect(() => {
    if (lastMin.current !== mins) {
      lastMin.current = mins;
      refresh();
    }
  }, [mins, refresh]);

  const launch = async pkg => {
    try {
      const r = await call('launchApp', pkg);
      if (r === 'missing') say('Not installed');
    } catch (e) {
      say('Could not open');
    }
  };
  const openClaude = async () => {
    try {
      await call('openClaude');
    } catch (e) {
      say('Could not open Claude');
    }
  };
  const openDrive = async () => {
    if (!state.drive) {
      say('Add a Drive link in settings');
      return;
    }
    try {
      await call('openUrl', state.drive);
    } catch (e) {
      say('Could not open the link');
    }
  };

  const banner = !state.setupDone
    ? {label: 'Finish setup', onPress: () => go('settings')}
    : !state.serviceOn
    ? {label: 'Blocking is off · turn on', onPress: () => call('openAccessibilitySettings').catch(() => {})}
    : null;

  const modeRow = (
    <View style={styles.modeRow}>
      <View style={styles.dotWrap}>
        <PulseRing size={18} color={color} />
        <View style={[styles.dot, {backgroundColor: color}]} />
      </View>
      <Text style={[styles.mode, {color}]}>{free ? 'FREE WINDOW' : 'FOCUS'}</Text>
      {banner ? (
        <Press onPress={banner.onPress} style={styles.banner}>
          <Text style={styles.bannerText}>{banner.label}</Text>
        </Press>
      ) : null}
    </View>
  );

  const clockBlock = (
    <View style={[styles.clockBlock, portrait ? {marginTop: 70 * k} : null]}>
      <View style={styles.clockLine}>
        <Text style={[styles.clock, {fontSize: 168 * k, lineHeight: 176 * k}]}>{clock.h}</Text>
        <BlinkColon style={[styles.clock, {fontSize: 168 * k, lineHeight: 176 * k}]} />
        <Text style={[styles.clock, {fontSize: 168 * k, lineHeight: 176 * k}]}>{clock.m}</Text>
        <Text style={[styles.ampm, {fontSize: 28 * k}]}>{clock.ap}</Text>
      </View>
      <Text style={[styles.date, {fontSize: 22 * k}]}>{fmtDate(now)}</Text>
      <Text style={[styles.status, {fontSize: 17 * k}]}>{status}</Text>
    </View>
  );

  const appsBlock = (
    <View style={[styles.appsBlock, {gap: 40 * k}]}>
      <View style={styles.bigButtons}>
        <FadeIn style={styles.flex1}>
          <Press onPress={openClaude} style={[styles.bigBtn, styles.claude]}>
            <Text style={[styles.bigKicker, {color: C.amberText, opacity: 0.75}]}>ASK</Text>
            <Text style={[styles.bigLabel, {color: C.amberText, fontSize: 30 * k}]}>Claude</Text>
          </Press>
        </FadeIn>
        <FadeIn delay={70} style={styles.flex1}>
          <Press onPress={openDrive} style={[styles.bigBtn, styles.drive]}>
            <Text style={[styles.bigKicker, {color: C.muted}]}>OPEN</Text>
            <Text style={[styles.bigLabel, {color: C.text, fontSize: 30 * k}]}>Drive</Text>
          </Press>
        </FadeIn>
      </View>
      <View>
        {homeApps.map((a, i) => (
          <FadeIn key={a.pkg} delay={140 + i * 60}>
            <AppRow label={a.label} size={34 * k} onPress={() => launch(a.pkg)} />
          </FadeIn>
        ))}
      </View>
    </View>
  );

  const links = (
    <View style={styles.links}>
      <Press onPress={() => go('apps')} style={styles.link} hitSlop={8}>
        <Text style={styles.linkText}>all apps</Text>
      </Press>
      <Press onPress={() => go('settings')} style={styles.link} hitSlop={8}>
        <Text style={styles.linkText}>settings</Text>
      </Press>
    </View>
  );

  if (portrait) {
    return (
      <ScreenIn style={[styles.pad, {paddingHorizontal: 56 * k, paddingTop: 72 * k, paddingBottom: 40 * k}]}>
        {modeRow}
        {clockBlock}
        <View style={styles.portraitApps}>{appsBlock}</View>
        {links}
      </ScreenIn>
    );
  }

  return (
    <ScreenIn style={[styles.pad, styles.landscape, {paddingHorizontal: 80 * k, paddingTop: 60 * k, paddingBottom: 44 * k, gap: 64 * k}]}>
      <View style={styles.left}>
        {modeRow}
        <View style={styles.leftCenter}>{clockBlock}</View>
        {links}
      </View>
      <View style={styles.right}>{appsBlock}</View>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  flex1: {flex: 1},
  pad: {flex: 1},
  landscape: {flexDirection: 'row'},
  left: {flex: 1.15},
  leftCenter: {flex: 1, justifyContent: 'center'},
  right: {flex: 1, justifyContent: 'center'},
  portraitApps: {flex: 1, justifyContent: 'center'},
  modeRow: {flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44},
  dotWrap: {width: 18, height: 18, alignItems: 'center', justifyContent: 'center'},
  dot: {width: 8, height: 8, borderRadius: 4},
  mode: {fontSize: 13, letterSpacing: 2.3, fontFamily: F.medium},
  banner: {marginLeft: 12, borderWidth: 1, borderColor: C.blockBorder, backgroundColor: C.blockBg, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14},
  bannerText: {color: C.blockText, fontSize: 13, fontFamily: F.medium},
  clockBlock: {gap: 12},
  clockLine: {flexDirection: 'row', alignItems: 'flex-end'},
  clock: {color: C.text, fontFamily: F.light, letterSpacing: -4, includeFontPadding: false},
  ampm: {color: C.muted, fontFamily: F.regular, marginLeft: 14, marginBottom: 22},
  date: {color: C.muted, fontFamily: F.regular},
  status: {color: C.textSoft, fontFamily: F.regular, marginTop: 14},
  appsBlock: {},
  bigButtons: {flexDirection: 'row', gap: 14},
  bigBtn: {borderRadius: 16, paddingVertical: 22, paddingHorizontal: 24, gap: 6},
  claude: {backgroundColor: C.amber},
  drive: {borderWidth: 1, borderColor: C.borderStrong},
  bigKicker: {fontSize: 13, letterSpacing: 1.8, fontFamily: F.medium},
  bigLabel: {fontFamily: F.medium},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 14, minHeight: 48},
  rowText: {color: C.text, fontFamily: F.regular, flexShrink: 1},
  rowArrow: {color: C.amber, fontSize: 26, marginLeft: 12},
  links: {flexDirection: 'row', gap: 8},
  link: {paddingVertical: 12, paddingRight: 16, minHeight: 44, justifyContent: 'center'},
  linkText: {color: C.muted, fontSize: 15, fontFamily: F.regular},
});
