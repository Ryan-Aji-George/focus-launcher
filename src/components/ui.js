import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text, View} from 'react-native';
import {C, F} from '../theme';

// Fades and lifts its children in when it mounts.
export function FadeIn({delay = 0, from = 16, duration = 420, style, children}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, delay, duration]);
  const translateY = v.interpolate({inputRange: [0, 1], outputRange: [from, 0]});
  return <Animated.View style={[style, {opacity: v, transform: [{translateY}]}]}>{children}</Animated.View>;
}

// Screen-level entrance: fade plus a slight zoom.
export function ScreenIn({children, style}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, {toValue: 1, duration: 340, easing: Easing.out(Easing.cubic), useNativeDriver: true});
    a.start();
    return () => a.stop();
  }, [v]);
  const scale = v.interpolate({inputRange: [0, 1], outputRange: [0.985, 1]});
  return <Animated.View style={[{flex: 1, opacity: v, transform: [{scale}]}, style]}>{children}</Animated.View>;
}

// A button that springs down when pressed.
export function Press({onPress, style, children, disabled, accessibilityLabel, scaleTo = 0.95, hitSlop}) {
  const s = useRef(new Animated.Value(1)).current;
  const to = val => Animated.spring(s, {toValue: val, speed: 40, bounciness: val === 1 ? 10 : 0, useNativeDriver: true}).start();
  return (
    <Pressable
      onPress={onPress}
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

export function Pill({label, onPress, dark}) {
  return (
    <Press onPress={onPress} style={[st.pill, dark ? st.pillDark : st.pillLight]}>
      <Text style={[st.pillText, {color: dark ? C.text : C.amberText}]}>{label}</Text>
    </Press>
  );
}

// Toggle switch with a springy knob.
export function Toggle({on}) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, {toValue: on ? 1 : 0, speed: 18, bounciness: 9, useNativeDriver: false}).start();
  }, [on, v]);
  const translateX = v.interpolate({inputRange: [0, 1], outputRange: [0, 22]});
  const bg = v.interpolate({inputRange: [0, 1], outputRange: [C.border, C.amber]});
  const knob = v.interpolate({inputRange: [0, 1], outputRange: [C.muted, C.amberText]});
  return (
    <Animated.View style={[st.track, {backgroundColor: bg}]}>
      <Animated.View style={[st.knob, {backgroundColor: knob, transform: [{translateX}]}]} />
    </Animated.View>
  );
}

// Looping pulse ring behind a dot or icon.
export function PulseRing({size, color, style}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, {toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true}));
    loop.start();
    return () => loop.stop();
  }, [v]);
  const scale = v.interpolate({inputRange: [0, 1], outputRange: [0.8, 1.7]});
  const opacity = v.interpolate({inputRange: [0, 1], outputRange: [0.7, 0]});
  return (
    <Animated.View
      pointerEvents="none"
      style={[{position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: color, opacity, transform: [{scale}]}, style]}
    />
  );
}

// A lock drawn with plain views.
export function LockIcon({size = 44, color = C.amber}) {
  const w = size * 0.62;
  const bodyH = size * 0.46;
  const shackle = size * 0.42;
  return (
    <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'flex-end'}}>
      <View
        style={{
          width: shackle,
          height: shackle * 0.9,
          borderWidth: size * 0.07,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: shackle / 2,
          borderTopRightRadius: shackle / 2,
          marginBottom: -1,
        }}
      />
      <View style={{width: w, height: bodyH, borderRadius: size * 0.09, borderWidth: size * 0.07, borderColor: color}} />
    </View>
  );
}

export function SectionCard({title, right, children, style}) {
  return (
    <View style={[st.section, style]}>
      {title ? (
        <View style={st.sectionHead}>
          <Text style={st.sectionTitle}>{title}</Text>
          {right ? <Text style={st.sectionRight}>{right}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  pill: {borderRadius: 999, paddingVertical: 12, paddingHorizontal: 22, minHeight: 46, justifyContent: 'center', alignItems: 'center'},
  pillLight: {backgroundColor: C.text},
  pillDark: {borderWidth: 1, borderColor: C.borderStrong},
  pillText: {fontSize: 15, fontFamily: F.medium},
  track: {width: 52, height: 30, borderRadius: 15, padding: 3},
  knob: {width: 24, height: 24, borderRadius: 12},
  section: {borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 22, gap: 14},
  sectionHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline'},
  sectionTitle: {color: C.text, fontSize: 17, fontFamily: F.medium},
  sectionRight: {color: C.muted, fontSize: 14, fontFamily: F.mono},
});
