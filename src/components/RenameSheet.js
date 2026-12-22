import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, Keyboard, Modal, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {C, F} from '../theme';
import {Label, Pill} from './ui';

// Bottom sheet for renaming an app. `app` is {pkg, label, original, renamed} or null.
export default function RenameSheet({app, onSave, onClose}) {
  const [text, setText] = useState('');
  const [shown, setShown] = useState(false);
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (app) {
      setText(app.label);
      setShown(true);
      v.setValue(0);
      Animated.timing(v, {toValue: 1, duration: 320, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true}).start();
    }
  }, [app, v]);

  const close = after => {
    Keyboard.dismiss();
    Animated.timing(v, {toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true}).start(() => {
      setShown(false);
      if (after) after();
      else onClose();
    });
  };

  if (!app && !shown) return null;
  const translateY = v.interpolate({inputRange: [0, 1], outputRange: [40, 0]});
  const current = app || {label: '', original: ''};

  const save = name => close(() => onSave(current, name));

  return (
    <Modal transparent visible={shown} onRequestClose={() => close()} statusBarTranslucent animationType="none">
      <Animated.View style={[styles.backdrop, {opacity: v}]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close" />
        <Animated.View style={[styles.sheet, {opacity: v, transform: [{translateY}]}]}>
          <Label>RENAME</Label>
          <Text style={styles.original} numberOfLines={1}>
            {current.original}
          </Text>
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            selectTextOnFocus
            maxLength={40}
            placeholder={current.original}
            placeholderTextColor={C.dim}
            onSubmitEditing={() => save(text)}
            returnKeyType="done"
            style={styles.input}
          />
          <View style={styles.actions}>
            {current.renamed ? <Pill label="Reset" small onPress={() => save('')} /> : <View />}
            <View style={styles.right}>
              <Pill label="Cancel" small onPress={() => close()} />
              <Pill label="Save" small solid onPress={() => save(text)} />
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24},
  sheet: {width: '100%', maxWidth: 480, backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.hair, padding: 26, gap: 14},
  original: {color: C.muted, fontSize: 14, fontFamily: F.regular},
  input: {color: C.text, fontSize: 24, fontFamily: F.light, borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 10, paddingHorizontal: 0},
  actions: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6},
  right: {flexDirection: 'row', gap: 10},
});
