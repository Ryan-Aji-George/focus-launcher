import React, {useEffect, useRef} from 'react';
import {Animated, Easing, StyleSheet, Text} from 'react-native';
import {C, F} from '../theme';
import {LineLoader} from './ui';

// Short full-screen fade while an app opens, so the hand-off never looks abrupt.
export default function LaunchOverlay({name}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (name) {
      v.setValue(0);
      Animated.timing(v, {toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true}).start();
    }
  }, [name, v]);
  if (!name) return null;
  const scale = v.interpolate({inputRange: [0, 1], outputRange: [0.98, 1]});
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wrap, {opacity: v}]}>
      <Animated.View style={[styles.inner, {transform: [{scale}]}]}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <LineLoader width={120} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center'},
  inner: {alignItems: 'center', gap: 22},
  name: {color: C.text, fontSize: 30, fontFamily: F.light, letterSpacing: 0.3},
});
