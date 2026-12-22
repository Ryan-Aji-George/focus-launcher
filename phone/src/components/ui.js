import React, {useEffect, useRef, useState} from 'react';
import {Animated, AppState, Easing, Pressable, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';

const OUT = Easing.bezier(0.2, 0.8, 0.2, 1);

// True while Focus is on screen. Looping animations stop when another app is open.
export function useActive() {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

// Fades and lifts its children in when it mounts.
export function FadeIn({delay = 0, from = 12, duration = 460, style, children, pointerEvents}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {toValue: 1, duration, delay, easing: OUT, useNativeDriver: true});
    a.start();
    return () => a.stop();
  }, [v, delay, duration]);
  const translateY = v.interpolate({inputRange: [0, 1], outputRange: [from, 0]});
  return (
    <Animated.View pointerEvents={pointerEvents} style={[style, {opacity: v, transform: [{translateY}]}]}>
      {children}
    </Animated.View>
  );
}

// Screen entrance: a short fade with a hint of zoom.
export function ScreenIn({children, style, pointerEvents}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {toValue: 1, duration: 380, easing: OUT, useNativeDriver: true});
    a.start();
    return () => a.stop();
  }, [v]);
  const scale = v.interpolate({inputRange: [0, 1], outputRange: [0.99, 1]});
  return (
    <Animated.View pointerEvents={pointerEvents} style={[{flex: 1, opacity: v, transform: [{scale}]}, style]}>
      {children}
    </Animated.View>
  );
}

// Pressable that eases down and springs back.
export function Press({onPress, onLongPress, style, children, disabled, accessibilityLabel, scaleTo = 0.96, hitSlop}) {
  const s = useRef(new Animated.Value(1)).current;
  const to = val =>
    Animated.spring(s, {toValue: val, speed: 32, bounciness: val === 1 ? 6 : 0, useNativeDriver: true}).start();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={550}
      disabled={disabled}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={hitSlop}>
      <Animated.View style={[style, {transform: [{scale: s}]}]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Pill({label, onPress, solid, small, disabled}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      style={[st.pill, small && st.pillSmall, solid ? st.pillSolid : st.pillLine, disabled && {opacity: 0.4}]}>
      <Text style={[st.pillText, small && {fontSize: 13}, {color: solid ? C.ink : C.text}]}>{label}</Text>
    </Press>
  );
}

// Thin indeterminate loader: a short segment gliding along a hairline.
export function LineLoader({width = 140, color = C.text, style}) {
  const v = useRef(new Animated.Value(0)).current;
  const active = useActive();
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(
      Animated.timing(v, {toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true}),
    );
    loop.start();
    return () => loop.stop();
  }, [v, active]);
  const seg = width * 0.32;
  const translateX = v.interpolate({inputRange: [0, 1], outputRange: [-seg, width]});
  return (
    <View style={[{width, height: 2, borderRadius: 1, backgroundColor: C.hair, overflow: 'hidden'}, style]}>
      <Animated.View style={{width: seg, height: 2, borderRadius: 1, backgroundColor: color, transform: [{translateX}]}} />
    </View>
  );
}

// Toggle with a springy knob.
export function Toggle({on}) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, {toValue: on ? 1 : 0, speed: 20, bounciness: 7, useNativeDriver: false}).start();
  }, [on, v]);
  const translateX = v.interpolate({inputRange: [0, 1], outputRange: [0, 20]});
  const bg = v.interpolate({inputRange: [0, 1], outputRange: [C.border, C.text]});
  const knob = v.interpolate({inputRange: [0, 1], outputRange: [C.muted, C.ink]});
  return (
    <Animated.View style={[st.track, {backgroundColor: bg}]}>
      <Animated.View style={[st.knob, {backgroundColor: knob, transform: [{translateX}]}]} />
    </Animated.View>
  );
}

// Soft breathing dot (focus state indicator).
export function BreathDot({color}) {
  const v = useRef(new Animated.Value(0)).current;
  const active = useActive();
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
        Animated.timing(v, {toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, active]);
  const opacity = v.interpolate({inputRange: [0, 1], outputRange: [0.35, 1]});
  return <Animated.View style={{width: 6, height: 6, borderRadius: 3, backgroundColor: color, opacity}} />;
}

// A lock drawn with plain views.
export function LockIcon({size = 40, color = C.text}) {
  const w = size * 0.6;
  const bodyH = size * 0.44;
  const shackle = size * 0.4;
  const stroke = Math.max(1.5, size * 0.05);
  return (
    <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'flex-end'}}>
      <View
        style={{
          width: shackle,
          height: shackle * 0.9,
          borderWidth: stroke,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: shackle / 2,
          borderTopRightRadius: shackle / 2,
          marginBottom: -1,
        }}
      />
      <View style={{width: w, height: bodyH, borderRadius: size * 0.08, borderWidth: stroke, borderColor: color}} />
    </View>
  );
}

export function Label({children, style}) {
  return <Text style={[st.label, style]}>{children}</Text>;
}

const st = StyleSheet.create({
  pill: {borderRadius: 999, paddingVertical: 12, paddingHorizontal: 22, minHeight: 46, justifyContent: 'center', alignItems: 'center'},
  pillSmall: {paddingVertical: 9, paddingHorizontal: 16, minHeight: 40},
  pillSolid: {backgroundColor: C.text},
  pillLine: {borderWidth: 1, borderColor: C.border},
  pillText: {fontSize: 15, fontFamily: F.medium, letterSpacing: 0.2},
  track: {width: 46, height: 26, borderRadius: 13, padding: 3},
  knob: {width: 20, height: 20, borderRadius: 10},
  label: {color: C.muted, fontSize: 11, letterSpacing: 2.2, fontFamily: F.medium},
});
