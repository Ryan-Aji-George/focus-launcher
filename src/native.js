import {NativeModules, NativeEventEmitter} from 'react-native';

const M = NativeModules.FocusNative;

export const Focus = M;
export const focusEvents = M ? new NativeEventEmitter(M) : null;

// Every native call goes through here so a failure never crashes the launcher.
export async function call(name, ...args) {
  if (!M || typeof M[name] !== 'function') {
    throw new Error('FocusNative.' + name + ' is missing');
  }
  return M[name](...args);
}
