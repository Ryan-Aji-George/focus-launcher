import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, AppState, BackHandler, Easing, StatusBar, StyleSheet, Text, Vibration, View, useWindowDimensions} from 'react-native';
import {C, F} from './theme';
import {call, focusEvents} from './native';
import {LineLoader} from './components/ui';
import RenameSheet from './components/RenameSheet';
import LaunchOverlay from './components/LaunchOverlay';
import Home from './screens/Home';
import AllApps from './screens/AllApps';
import Settings from './screens/Settings';

export default function App() {
  const [screen, setScreen] = useState('home');
  const [state, setState] = useState(null);
  const [apps, setApps] = useState([]);
  const [toast, setToast] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [launching, setLaunching] = useState(null);
  const {width, height} = useWindowDimensions();
  const portrait = height > width;

  // Only re-render when something actually changed.
  const lastState = useRef('');
  const lastApps = useRef('');
  const refresh = useCallback(async () => {
    try {
      const s = await call('getState');
      const key = JSON.stringify(s);
      if (key !== lastState.current) {
        lastState.current = key;
        setState(s);
      }
    } catch (e) {
      // Keep the last known state; the launcher stays usable.
    }
  }, []);
  const setStateFromSave = useCallback(s => {
    lastState.current = JSON.stringify(s);
    setState(s);
  }, []);

  const refreshApps = useCallback(async () => {
    try {
      const list = await call('getApps');
      const next = Array.isArray(list) ? list : [];
      const key = JSON.stringify(next);
      if (key !== lastApps.current) {
        lastApps.current = key;
        setApps(next);
      }
    } catch (e) {}
  }, []);

  // Tell the native side (and the device test) when home is ready to use.
  const readySent = useRef(false);
  useEffect(() => {
    if (!readySent.current && state && apps.length > 0) {
      readySent.current = true;
      call('markReady').catch(() => {});
    }
  }, [state, apps]);

  // ---- toast ----
  const toastV = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);
  const say = useCallback(
    msg => {
      clearTimeout(toastTimer.current);
      setToast(msg);
      toastV.setValue(0);
      Animated.timing(toastV, {toValue: 1, duration: 260, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true}).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastV, {toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true}).start(() => setToast(null));
      }, 2000);
    },
    [toastV],
  );

  // ---- launching with a short fade ----
  const launchTimer = useRef(null);
  const launch = useCallback(
    async app => {
      if (!app) return;
      console.log('focus:tap ' + app.pkg);
      clearTimeout(launchTimer.current);
      setLaunching(app.label);
      launchTimer.current = setTimeout(() => setLaunching(null), 1500);
      try {
        const r = await call('launchApp', app.pkg);
        if (r !== 'ok') setLaunching(null);
        if (r === 'missing') say('Not installed');
      } catch (e) {
        setLaunching(null);
        say('Could not open');
      }
    },
    [say],
  );

  // ---- renaming ----
  const askRename = useCallback(app => {
    Vibration.vibrate(12);
    setRenaming(app);
  }, []);
  const saveRename = useCallback(
    async (app, name) => {
      setRenaming(null);
      const clean = (name || '').trim();
      if (clean === app.label && clean !== '') return;
      try {
        await call('renameApp', app.pkg, clean === app.original ? '' : clean);
        await refreshApps();
        say(clean && clean !== app.original ? 'Renamed' : 'Original name back');
      } catch (e) {
        say('Could not rename');
      }
    },
    [refreshApps, say],
  );

  useEffect(() => {
    refresh();
    refreshApps();
    const tick = setInterval(refresh, 20000);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        setLaunching(null);
        refresh();
        refreshApps();
      }
    });
    const homeSub = focusEvents ? focusEvents.addListener('focusHome', () => setScreen('home')) : null;
    const pkgSub = focusEvents ? focusEvents.addListener('focusPackagesChanged', () => refreshApps()) : null;
    return () => {
      clearInterval(tick);
      clearTimeout(toastTimer.current);
      clearTimeout(launchTimer.current);
      sub.remove();
      if (homeSub) homeSub.remove();
      if (pkgSub) pkgSub.remove();
    };
  }, [refresh, refreshApps]);

  // Back never leaves the launcher; it only returns home.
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

  // Rotation: content settles in with a short turn-and-zoom after the screen turns.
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
      {scale: turn.interpolate({inputRange: [0, 1], outputRange: [0.9, 1]})},
      {rotate: turn.interpolate({inputRange: [0, 1], outputRange: [portrait ? '8deg' : '-8deg', '0deg']})},
    ],
  };

  const ctx = {state, apps, portrait, width, height, say, refresh, refreshApps, go, setState: setStateFromSave, launch, askRename};
  const toastY = toastV.interpolate({inputRange: [0, 1], outputRange: [16, 0]});

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <Animated.View style={[styles.root, turnStyle]}>
        {state == null ? (
          <View style={styles.boot}>
            <LineLoader width={120} />
          </View>
        ) : screen === 'apps' ? (
          <AllApps key="apps" {...ctx} />
        ) : screen === 'settings' ? (
          <Settings key="settings" {...ctx} />
        ) : (
          <Home key="home" {...ctx} />
        )}
      </Animated.View>
      <LaunchOverlay name={launching} />
      <RenameSheet app={renaming} onSave={saveRename} onClose={() => setRenaming(null)} />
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
  toast: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 20,
  },
  toastText: {color: C.text, fontSize: 14, fontFamily: F.regular},
});
