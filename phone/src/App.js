import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, AppState, BackHandler, Easing, StatusBar, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {C, F} from './theme';
import {call} from './native';
import {LineLoader} from './components/ui';
import Status from './screens/Status';
import Settings from './screens/Settings';

export default function App() {
  const [screen, setScreen] = useState('status');
  const [state, setState] = useState(null);
  const [apps, setApps] = useState([]);
  const [toast, setToast] = useState(null);
  const {width, height} = useWindowDimensions();
  const portrait = height > width;

  const lastState = useRef('');
  const refresh = useCallback(async () => {
    try {
      const s = await call('getState');
      const key = JSON.stringify(s);
      if (key !== lastState.current) {
        lastState.current = key;
        setState(s);
      }
    } catch (e) {}
  }, []);
  const applyState = useCallback(s => {
    lastState.current = JSON.stringify(s);
    setState(s);
  }, []);
  const refreshApps = useCallback(async () => {
    try {
      const list = await call('getApps');
      setApps(Array.isArray(list) ? list : []);
    } catch (e) {}
  }, []);

  const toastV = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);
  const say = useCallback(
    msg => {
      clearTimeout(toastTimer.current);
      setToast(msg);
      toastV.setValue(0);
      Animated.timing(toastV, {toValue: 1, duration: 260, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true}).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastV, {toValue: 0, duration: 200, useNativeDriver: true}).start(() => setToast(null));
      }, 2200);
    },
    [toastV],
  );

  const ready = useRef(false);
  useEffect(() => {
    if (!ready.current && state) {
      ready.current = true;
      call('markReady').catch(() => {});
    }
  }, [state]);

  useEffect(() => {
    refresh();
    refreshApps();
    const tick = setInterval(refresh, 5000);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        refresh();
        refreshApps();
      }
    });
    return () => {
      clearInterval(tick);
      clearTimeout(toastTimer.current);
      sub.remove();
    };
  }, [refresh, refreshApps]);

  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'settings') {
        setScreen('status');
        return true;
      }
      return false;
    });
    return () => h.remove();
  }, [screen]);

  // Turn-and-settle animation when the phone rotates.
  const turn = useRef(new Animated.Value(1)).current;
  const wasPortrait = useRef(portrait);
  useEffect(() => {
    if (wasPortrait.current === portrait) return;
    wasPortrait.current = portrait;
    turn.setValue(0);
    Animated.spring(turn, {toValue: 1, speed: 11, bounciness: 4, useNativeDriver: true}).start();
  }, [portrait, turn]);
  const turnStyle = {
    opacity: turn.interpolate({inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp'}),
    transform: [
      {scale: turn.interpolate({inputRange: [0, 1], outputRange: [0.92, 1]})},
      {rotate: turn.interpolate({inputRange: [0, 1], outputRange: [portrait ? '8deg' : '-8deg', '0deg']})},
    ],
  };

  const go = useCallback(
    s => {
      setScreen(s);
      refresh();
      if (s === 'settings') refreshApps();
    },
    [refresh, refreshApps],
  );
  const ctx = {state, apps, portrait, width, height, say, refresh, go, setState: applyState};
  const toastY = toastV.interpolate({inputRange: [0, 1], outputRange: [16, 0]});

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <Animated.View style={[styles.root, turnStyle]}>
        {state == null ? (
          <View style={styles.boot}>
            <LineLoader width={120} />
          </View>
        ) : screen === 'settings' ? (
          <Settings key="settings" {...ctx} />
        ) : (
          <Status key="status" {...ctx} />
        )}
      </Animated.View>
      {toast ? (
        <Animated.View pointerEvents="none" style={[styles.toast, {opacity: toastV, transform: [{translateY: toastY}]}]}>
          <Text style={styles.toastText}>{toast}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: C.bg},
  boot: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  toast: {position: 'absolute', bottom: 40, alignSelf: 'center', backgroundColor: C.raised, borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingVertical: 11, paddingHorizontal: 20, maxWidth: '90%'},
  toastText: {color: C.text, fontSize: 14, fontFamily: F.regular, textAlign: 'center'},
});
