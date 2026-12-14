import React from 'react';
import Svg, {Path} from 'react-native-svg';

/** The app's mark: a twenty-sided die, the same drawing as the launcher icon. */
export const D20 = ({size}: {size: number}) => (
  <Svg width={size} height={size} viewBox="22 20 64 68" accessibilityLabel="Игральная кость d20">
    <Path d="M54 23 80.85 38.5 80.85 69.5 54 85 27.15 69.5 27.15 38.5Z" fill="#e0a046" stroke="#e0a046" strokeWidth={4} strokeLinejoin="round" />
    <Path d="M54 34 73 66 35 66Z" fill="#f3c476" />
    <Path d="M54 34 73 66 35 66ZM54 23V34M27.15 38.5 54 34 80.85 38.5M80.85 38.5 73 66 80.85 69.5M73 66 54 85 35 66 27.15 69.5M35 66 27.15 38.5" fill="none" stroke="#3a240e" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M46.6 52.6C47 49 53 49 53 53C53 55.8 49 58 46.6 61H53.2M58.8 50C55.8 50 55.4 53 55.4 55.5C55.4 58 55.8 61 58.8 61C61.8 61 62.2 58 62.2 55.5C62.2 53 61.8 50 58.8 50Z" fill="none" stroke="#3a240e" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
