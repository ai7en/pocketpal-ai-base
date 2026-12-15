import React, {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, Easing, StyleSheet, Text, View} from 'react-native';
import Svg, {Path, Rect} from 'react-native-svg';
import {observer} from 'mobx-react';

import {dndStore, TUMBLE_MS} from '../store';
import {usePalette} from './components';

const SIZE = 168;

/** The die's outline: a round-cornered square for d6, a hexagon otherwise. */
const Body = ({sides, fill, line}: {sides: number; fill: string; line: string}) =>
  sides === 6 ? (
    <Rect x={14} y={14} width={SIZE - 28} height={SIZE - 28} rx={30} fill={fill} stroke={line} strokeWidth={6} strokeLinejoin="round" />
  ) : (
    <>
      <Path d="M84 8 150 46 150 122 84 160 18 122 18 46Z" fill={fill} stroke={line} strokeWidth={6} strokeLinejoin="round" />
      {sides === 20 && <Path d="M84 40 124 112 44 112Z M84 8V40 M18 46 84 40 150 46 M150 122 124 112 M44 112 18 122" fill="none" stroke={line} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
    </>
  );

export const DiceOverlay = observer(() => {
  const p = usePalette();
  const rolling = dndStore.rolling;
  const spin = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  const [still, setStill] = useState(false);
  const id = rolling?.id;

  useEffect(() => {
    if (!rolling) {
      fade.setValue(0);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    setStill(false);
    setShown(rolling.value);
    spin.setValue(0);
    fade.setValue(0);
    Animated.timing(fade, {toValue: 1, duration: 150, useNativeDriver: true}).start();
    const finish = () => {
      if (alive) {
        setShown(rolling.value);
        setStill(true);
        AccessibilityInfo.announceForAccessibility(`Выпало ${rolling.value}`);
      }
    };
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!alive) {
        return;
      }
      if (reduce || rolling.real) {
        finish();
        return;
      }
      // The face changes while the die tumbles, then settles on the result.
      timer = setInterval(() => setShown(1 + Math.floor(Math.random() * rolling.sides)), 70);
      Animated.timing(spin, {toValue: 1, duration: TUMBLE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start(() => {
        clearInterval(timer);
        finish();
      });
    });
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // A new throw has a new id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!rolling) {
    return null;
  }
  const {sides, value, label, bonus, dc, real} = rolling;
  const total = value + (bonus ?? 0);
  const crit = sides === 20 && value === 20;
  const fumble = sides === 20 && value === 1;
  const win = dc === undefined ? undefined : crit || (!fumble && total >= dc);
  const tint = still ? (crit ? p.ok : fumble ? '#d9604c' : p.accent) : p.card2;
  const turns = spin.interpolate({inputRange: [0, 1], outputRange: ['0deg', '900deg']});
  const hop = spin.interpolate({inputRange: [0, 0.3, 0.6, 1], outputRange: [0, -70, 0, 0]});
  const scale = spin.interpolate({inputRange: [0, 0.3, 1], outputRange: [0.6, 1.15, 1]});

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, {opacity: fade}]} accessibilityLiveRegion="polite">
      <View style={[styles.card, {backgroundColor: p.card}]}>
        <Text style={[styles.label, {color: p.text}]}>{label}</Text>
        <Text style={[styles.small, {color: p.muted}]}>{real ? 'Настоящий кубик' : `Бросаем d${sides}`}</Text>
        <Animated.View style={{width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center', transform: [{translateY: hop}, {rotate: turns}, {scale}]}}>
          <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={StyleSheet.absoluteFill}>
            <Body sides={sides} fill={tint} line={p.bg} />
          </Svg>
        </Animated.View>
        {/* The number stays upright while the die turns under it. */}
        <Text style={[styles.number, {color: still ? p.onAccent : p.text, marginTop: -SIZE / 2 - 34}]}>{shown}</Text>
        <View style={{height: SIZE / 2 - 4}} />
        {still && (
          <>
            {bonus !== undefined && (
              <Text style={[styles.small, {color: p.text}]}>
                {value} {bonus >= 0 ? '+' : '−'} {Math.abs(bonus)} = {total}
                {dc !== undefined ? ` против ${dc}` : ''}
              </Text>
            )}
            <Text style={[styles.verdict, {color: crit || win ? p.ok : fumble || win === false ? '#d9604c' : p.accent}]}>
              {crit ? 'Критический успех!' : fumble ? 'Критический провал!' : win === undefined ? `Выпало ${value}` : win ? 'Успех' : 'Провал'}
            </Text>
          </>
        )}
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  backdrop: {backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24},
  card: {borderRadius: 32, paddingVertical: 24, paddingHorizontal: 28, alignItems: 'center', gap: 6, minWidth: 260, maxWidth: '100%'},
  label: {fontSize: 17, fontWeight: '700', textAlign: 'center'},
  small: {fontSize: 14, textAlign: 'center'},
  number: {fontSize: 56, fontWeight: '800', height: 68, textAlign: 'center'},
  verdict: {fontSize: 20, fontWeight: '800', textAlign: 'center'},
});
