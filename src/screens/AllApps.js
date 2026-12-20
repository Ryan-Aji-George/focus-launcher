import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, ScrollView, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';
import {call} from '../native';
import {FadeIn, Pill, Press, ScreenIn} from '../components/ui';
import {shuffle, strip} from '../time';

const WAIT = 10;

export default function AllApps({state, apps, portrait, say, go}) {
  const [left, setLeft] = useState(WAIT);
  const bar = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;

  // A new random order every time this screen opens.
  const order = useMemo(() => {
    const blocked = new Set(state.blocked || []);
    return shuffle(apps.filter(a => !blocked.has(a.pkg)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps.length]);

  useEffect(() => {
    const anim = Animated.timing(bar, {toValue: 0, duration: WAIT * 1000, easing: Easing.linear, useNativeDriver: false});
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
    if (left > 0) {
      pop.setValue(1.18);
      Animated.spring(pop, {toValue: 1, speed: 20, bounciness: 8, useNativeDriver: true}).start();
    }
  }, [left, pop]);

  const launch = async pkg => {
    try {
      const r = await call('launchApp', pkg);
      if (r === 'missing') say('Not installed');
    } catch (e) {
      say('Could not open');
    }
  };

  if (left > 0) {
    const width = bar.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']});
    return (
      <ScreenIn style={styles.gate}>
        <Text style={styles.kicker}>HOLD ON</Text>
        <Animated.Text style={[styles.count, {transform: [{scale: pop}]}]}>{left}</Animated.Text>
        <View style={styles.barTrack}>
          <Animated.View style={[styles.barFill, {width}]} />
        </View>
        <Text style={styles.question}>Need something in here?</Text>
        <Pill label="Back to focus" onPress={() => go('home')} />
      </ScreenIn>
    );
  }

  const cols = portrait ? 4 : 7;
  return (
    <ScreenIn style={styles.list}>
      <View style={styles.head}>
        <Text style={styles.title}>everything else</Text>
        <Pill label="back" dark onPress={() => go('home')} />
      </View>
      <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        {order.map((a, i) => (
          <FadeIn key={a.pkg} delay={Math.min(i * 14, 420)} from={10} style={{width: 100 / cols + '%'}}>
            <Press onPress={() => launch(a.pkg)} style={styles.cell} scaleTo={0.9}>
              <Text style={styles.cellText} numberOfLines={1}>
                {strip(a.label)}
              </Text>
            </Press>
          </FadeIn>
        ))}
      </ScrollView>
    </ScreenIn>
  );
}

const styles = StyleSheet.create({
  gate: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, padding: 48},
  kicker: {color: C.muted, fontSize: 13, letterSpacing: 2.3, fontFamily: F.medium},
  count: {color: C.text, fontSize: 120, fontFamily: F.light, includeFontPadding: false},
  barTrack: {width: 260, height: 4, borderRadius: 2, backgroundColor: C.line, overflow: 'hidden'},
  barFill: {height: 4, backgroundColor: C.amber},
  question: {color: C.textSoft, fontSize: 22, fontFamily: F.regular},
  list: {flex: 1, paddingHorizontal: 56, paddingTop: 44, gap: 24},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  title: {color: C.text, fontSize: 26, fontFamily: F.regular},
  grid: {flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 48},
  cell: {paddingVertical: 15, paddingHorizontal: 10, minHeight: 50, borderRadius: 6, justifyContent: 'center'},
  cellText: {color: C.grid, fontFamily: F.mono, fontSize: 13, letterSpacing: 1.8},
});
