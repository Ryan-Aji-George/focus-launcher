import React, {memo, useEffect, useRef, useState} from 'react';
import {Animated, Easing, ScrollView, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {Label, Pill, Press, ScreenIn} from '../components/ui';
import {shuffle} from '../time';

const WAIT = 10;
const RESHUFFLE_MS = 15000;

const Name = memo(function Name({app, onOpen, onRename}) {
  return (
    <Press onPress={() => onOpen(app)} onLongPress={() => onRename(app)} style={styles.name} scaleTo={0.92}>
      <Text style={styles.nameText}>{app.label}</Text>
    </Press>
  );
});

export default function AllApps({state, apps, portrait, go, launch, askRename}) {
  const [left, setLeft] = useState(WAIT);
  const bar = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const wall = useRef(new Animated.Value(0)).current;

  const visible = () => {
    const blocked = new Set(state.blocked || []);
    return apps.filter(a => !blocked.has(a.pkg));
  };
  const [order, setOrder] = useState(() => shuffle(visible()));

  // Keep names current after a rename, without reordering.
  useEffect(() => {
    setOrder(prev => {
      const byPkg = {};
      visible().forEach(a => (byPkg[a.pkg] = a));
      const kept = prev.filter(a => byPkg[a.pkg]).map(a => byPkg[a.pkg]);
      const added = Object.values(byPkg).filter(a => !kept.some(k => k.pkg === a.pkg));
      return kept.concat(shuffle(added));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, state.blocked]);

  // Countdown gate.
  useEffect(() => {
    const anim = Animated.timing(bar, {toValue: 1, duration: WAIT * 1000, easing: Easing.linear, useNativeDriver: true});
    anim.start();
    const t = setInterval(() => {
      setLeft(n => {
        const next = Math.max(0, n - 1);
        if (next === 0) clearInterval(t);
        return next;
      });
    }, 1000);
    return () => {
      anim.stop();
      clearInterval(t);
    };
  }, [bar]);

  useEffect(() => {
    if (left > 0 && left < WAIT) {
      pop.setValue(0.6);
      Animated.timing(pop, {toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
    }
  }, [left, pop]);

  // Once open: fade in, then quietly reshuffle every 15 seconds.
  useEffect(() => {
    if (left > 0) return undefined;
    Animated.timing(wall, {toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
    const t = setInterval(() => {
      Animated.timing(wall, {toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true}).start(() => {
        setOrder(prev => shuffle(prev));
        Animated.timing(wall, {toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
      });
    }, RESHUFFLE_MS);
    return () => clearInterval(t);
  }, [left, wall]);

  if (left > 0) {
    const BAR = 240;
    const translateX = bar.interpolate({inputRange: [0, 1], outputRange: [0, -BAR]});
    return (
      <ScreenIn style={styles.gate}>
        <Label>HOLD ON</Label>
        <Animated.Text style={[styles.count, {opacity: pop}]}>{left}</Animated.Text>
        <View style={[styles.barTrack, {width: BAR}]}>
          <Animated.View style={[styles.barFill, {width: BAR, transform: [{translateX}]}]} />
        </View>
        <Text style={styles.question}>Need something in here?</Text>
        <Pill label="Back to focus" solid onPress={() => go('home')} />
      </ScreenIn>
    );
  }

  const shift = wall.interpolate({inputRange: [0, 1], outputRange: [6, 0]});
  return (
    <ScreenIn style={[styles.list, portrait ? {paddingHorizontal: 40} : null]}>
      <View style={styles.head}>
        <Label>EVERYTHING ELSE</Label>
        <Pill label="back" small onPress={() => go('home')} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Animated.View style={[styles.wall, {opacity: wall, transform: [{translateY: shift}]}]}>
          {order.map(a => (
            <Name key={a.pkg} app={a} onOpen={launch} onRename={askRename} />
          ))}
        </Animated.View>
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  gate: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, padding: 48},
  count: {color: C.text, fontSize: 112, fontFamily: F.thin, includeFontPadding: false},
  barTrack: {height: 2, borderRadius: 1, backgroundColor: C.hair, overflow: 'hidden'},
  barFill: {height: 2, backgroundColor: C.text},
  question: {color: C.soft, fontSize: 19, fontFamily: F.light},
  list: {flex: 1, paddingHorizontal: 72, paddingTop: 44, paddingBottom: 20, gap: 22},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  scroll: {paddingBottom: 40},
  wall: {flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -10},
  name: {paddingVertical: 13, paddingHorizontal: 10, minHeight: 46, justifyContent: 'center'},
  nameText: {color: C.soft, fontSize: 15, fontFamily: F.light, letterSpacing: 0.3},
});
