import {AppState} from 'react-native';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import NativeDndText from '../specs/NativeDndText';

export type Ambience = 'none' | 'fire' | 'rain' | 'wind';

export const AMBIENCES: {id: Ambience; label: string}[] = [
  {id: 'none', label: 'Тишина'},
  {id: 'fire', label: 'Костёр'},
  {id: 'rain', label: 'Дождь'},
  {id: 'wind', label: 'Ветер'},
];

let wanted: Ambience = 'none';

export const setAmbience = (kind: Ambience): void => {
  wanted = kind;
  NativeDndText?.setAmbience(kind);
};

// The background noise must not go on after the app is put away.
AppState.addEventListener('change', state => {
  NativeDndText?.setAmbience(state === 'active' ? wanted : 'none');
});

/** Rattle and vibration for a die thrown in the app. */
export const diceFeedback = (sound: boolean): void => {
  ReactNativeHapticFeedback.trigger('impactMedium', {
    enableVibrateFallback: true,
    ignoreAndroidSystemSettings: false,
  });
  if (sound) {
    NativeDndText?.playDice();
  }
};
