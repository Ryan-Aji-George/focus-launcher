import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, AppState, BackHandler, Easing, StatusBar, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {C, F} from './theme';
import {call, focusEvents} from './native';
import Home from './screens/Home';
import AllApps from './screens/AllApps';
import Settings from './screens/Settings';

export default function App() {
  const [screen, setScreen] = useState('home');
  const [state, setState] = useState(null);
  const [apps, setApps] = useState([]);
  const [toast, setToast] = useState(null);
  const {width, height} = useWindowDimensions();
  const portrait = height > width;

  const refresh = useCallback(async () => {
    try {
      const s = await call('getState');
      setState(s);
    } catch (e) {
      // Keep the last known state; the launcher stays usable.
    }
  }, []);

  const refreshApps = useCallback(async () => {
    try {
      const list = await call('getApps');
      setApps(Array.isArray(list) ? list : []);
    } catch (e) {}
  }, []);

  // Toast
  const toastV = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);
  const say = useCallback(
    msg => {
      clearTimeout(toastTimer.current);
      setToast(msg);
      toastV.setValue(0);
      Animated.spring(toastV, {toValue: 1, speed: 16, bounciness: 8, useNativeDriver: true}).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastV, {toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true}).start(() => setToast(null));
      }, 2000);
    },
    [toastV],
  );

  useEffect(() => {
    refresh();
    refreshApps();
    const tick = setInterval(refresh, 20000);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        refresh();
        refreshApps();
      }
    });
    const homeSub = focusEvents ? focusEvents.addListener('focusHome', () => setScreen('home')) : null;
    const pkgSub = focusEvents ? focusEvents.addListener('focusPackagesChanged', () => refreshApps()) : null;
    return () => {
      clearInterval(tick);
      clearTimeout(toastTimer.current);
      sub.remove();
      if (homeSub) homeSub.remove();
      if (pkgSub) pkgSub.remove();
    };
  }, [refresh, refreshApps]);

  // Back never leaves the launcher; it only returns to home.
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('home');
      return true;
    });
    return () => h.remove();
  }, []);

  const go = useCallback(
    s => {
      setScreen(s);
      refresh();
      if (s !== 'home') refreshApps();
    },
    [refresh, refreshApps],
  );

  const ctx = {state, apps, portrait, width, height, say, refresh, refreshApps, go, setState};
  const toastY = toastV.interpolate({inputRange: [0, 1], outputRange: [30, 0]});

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      {state == null ? (
        <View style={styles.root} />
      ) : screen === 'apps' ? (
        <AllApps key="apps" {...ctx} />
      ) : screen === 'settings' ? (
        <Settings key="settings" {...ctx} />
      ) : (
        <Home key="home" {...ctx} />
      )}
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
  toast: {
    position: 'absolute',
    bottom: 36,
    alignSelf: 'center',
    backgroundColor: C.text,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 22,
    elevation: 6,
  },
  toastText: {color: C.amberText, fontSize: 14, fontFamily: F.medium},
});
