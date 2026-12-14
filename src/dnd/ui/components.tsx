import React from 'react';
import {Image, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle, StyleProp} from 'react-native';
import Svg, {Circle, Ellipse, Path, Rect} from 'react-native-svg';
import {observer} from 'mobx-react';

import {dndStore} from '../store';
import {THEMES} from './theme';

export const usePalette = () => THEMES[dndStore.themeId] ?? THEMES.tavern;

export const Card = observer(({children, style, alt}: {children: React.ReactNode; style?: StyleProp<ViewStyle>; alt?: boolean}) => {
  const p = usePalette();
  return <View style={[s.card, {backgroundColor: alt ? p.card2 : p.card}, style]}>{children}</View>;
});

export const Title = observer(({children}: {children: React.ReactNode}) => (
  <Text accessibilityRole="header" style={[s.title, {color: usePalette().text, fontSize: 20 * dndStore.textScale}]}>{children}</Text>
));

export const Body = observer(({children, muted, accent, small, bold}: {children: React.ReactNode; muted?: boolean; accent?: boolean; small?: boolean; bold?: boolean}) => {
  const p = usePalette();
  return (
    <Text
      style={[
        s.body,
        small && s.small,
        bold && s.bold,
        {
          color: accent ? p.accent : muted ? p.muted : p.text,
          fontSize: (small ? 12 : 15) * dndStore.textScale,
          lineHeight: (small ? 17 : 21) * dndStore.textScale,
        },
      ]}>
      {children}
    </Text>
  );
});

export const Button = observer(({label, onPress, main, disabled, style}: {label: string; onPress: () => void; main?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>}) => {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{disabled: !!disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [s.button, {backgroundColor: main ? p.accent : p.card2, opacity: disabled ? 0.4 : pressed ? 0.75 : 1}, style]}>
      <Text style={[s.buttonText, {color: main ? p.onAccent : p.text, fontSize: 14 * dndStore.textScale}]}>{label}</Text>
    </Pressable>
  );
});

export const Chips = observer(({options, value, onChange}: {options: {id: string; label: string}[]; value: string; onChange: (id: string) => void}) => {
  const p = usePalette();
  return (
    <View style={s.chips}>
      {options.map(o => (
        <Pressable
          key={o.id}
          accessibilityRole="button"
          accessibilityState={{selected: o.id === value}}
          onPress={() => onChange(o.id)}
          style={[s.chip, {backgroundColor: o.id === value ? p.accent : p.card2}]}>
          <Text style={[s.small, s.bold, {color: o.id === value ? p.onAccent : p.text, fontSize: 12 * dndStore.textScale}]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
});

export const Field = observer((props: TextInputProps) => {
  const p = usePalette();
  return (
    <TextInput
      placeholderTextColor={p.muted}
      accessibilityLabel={props.placeholder}
      {...props}
      style={[s.field, {backgroundColor: p.card2, color: p.text, fontSize: 15 * dndStore.textScale}, props.style]}
    />
  );
});

const SKIN = ['#e8c4a0', '#d9a27c', '#c8906a', '#f0d0b4', '#9c6b4a', '#b7c58f'];
const HAIR = ['#d8d3c4', '#a5482a', '#2e2a33', '#6b4a2f', '#1f1c27', '#c9a227'];
const BACK = ['#3f7d6b', '#8a5a3c', '#5d5a8c', '#a0566a', '#46688c', '#6f7a3a'];
export const PORTRAITS = SKIN.length;

/** The photo the player chose, or a built-in drawn face. */
export const Portrait = ({index, uri, size}: {index: number; uri?: string; size: number}) => {
  const radius = size * 0.3;
  if (uri) {
    return <Image source={{uri}} style={{width: size, height: size, borderRadius: radius}} />;
  }
  const i = index % PORTRAITS;
  return (
    <View style={{width: size, height: size, borderRadius: radius, overflow: 'hidden'}}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect width="64" height="64" fill={BACK[i]} />
        <Path d="M10 64q3-18 22-18t22 18Z" fill="#2b2b33" />
        {(i === 0 || i === 5) && <Path d="M19 30 6 21l13 3M45 30l13-9-13 3" fill={SKIN[i]} />}
        <Ellipse cx="32" cy="31" rx="14" ry="16" fill={SKIN[i]} />
        <Path d="M17 29q0-18 15-18t15 18q-8-10-15-9t-15 9Z" fill={HAIR[i]} />
        {(i === 1 || i === 4) && <Path d="M18 36q14 30 28 0q-5 9-14 9t-14-9Z" fill={HAIR[i]} />}
        <Circle cx="26" cy="32" r="1.8" fill="#222" />
        <Circle cx="38" cy="32" r="1.8" fill="#222" />
      </Svg>
    </View>
  );
};

export const s = StyleSheet.create({
  card: {borderRadius: 22, padding: 14, gap: 8},
  title: {fontSize: 20, fontWeight: '700'},
  body: {fontSize: 15, lineHeight: 21},
  small: {fontSize: 12, lineHeight: 17},
  bold: {fontWeight: '700'},
  button: {minHeight: 48, borderRadius: 24, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center'},
  buttonText: {fontSize: 14, fontWeight: '600', textAlign: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {minHeight: 48, minWidth: 48, borderRadius: 24, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center'},
  field: {minHeight: 48, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15},
  row: {flexDirection: 'row', gap: 8, alignItems: 'center'},
  wrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  grow: {flex: 1},
  page: {padding: 12, gap: 12},
});
