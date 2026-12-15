import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';
import {observer} from 'mobx-react';
import {DrawerActions, useIsFocused, useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {KeyboardAvoidingView} from 'react-native-keyboard-controller';

import {acquireKeepAwake} from '../../utils/keepAwake';
import {dndStore} from '../store';
import {Body, Button, s, Title, usePalette} from './components';
import {DiceOverlay} from './DiceOverlay';
import {GameTab} from './GameTab';
import {HeroCard} from './HeroCard';
import {MapTab} from './MapTab';
import {SetupScreen} from './SetupScreen';
import {StatsTab} from './StatsTab';
import {WorldTab} from './WorldTab';

const TABS = ['Игра', 'Герои', 'Мир', 'Карта', 'Итоги'];

export const GameMasterScreen = observer(() => {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const [tab, setTab] = useState(0);
  const game = dndStore.game;
  const playing = useIsFocused() && !!game;

  // The screen stays on while the table is playing.
  useEffect(() => (playing ? acquireKeepAwake() : undefined), [playing]);

  useEffect(() => {
    dndStore.load();
  }, []);

  return (
    <KeyboardAvoidingView behavior="padding" style={[s.grow, {backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom}]}>
      <View style={[s.row, {padding: 12}]}>
        <Button label="Меню" onPress={() => navigation.dispatch(DrawerActions.openDrawer())} />
        <View style={s.grow}>
          <Title>{game ? game.title : 'Мастер игры'}</Title>
          {game && <Body muted small>{game.location || 'Начало пути'} · ход {game.turn}</Body>}
        </View>
      </View>
      {!dndStore.loaded ? null : !game ? (
        <SetupScreen />
      ) : (
        <>
          <View style={s.grow}>
            {tab === 0 && <GameTab game={game} />}
            {tab === 1 && (
              <ScrollView contentContainerStyle={s.page}>
                {game.heroes.map(h => <HeroCard key={h.id} hero={h} />)}
              </ScrollView>
            )}
            {tab === 2 && <WorldTab game={game} />}
            {tab === 3 && <MapTab game={game} onGo={() => setTab(0)} />}
            {tab === 4 && <StatsTab game={game} />}
          </View>
          <View style={{flexDirection: 'row', marginHorizontal: 12, padding: 6, borderRadius: 30, backgroundColor: p.card}}>
            {TABS.map((label, i) => (
              <Pressable
                key={label}
                accessibilityRole="tab"
                accessibilityState={{selected: tab === i}}
                onPress={() => setTab(i)}
                style={[s.grow, {minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === i ? p.card2 : p.card}]}>
                <Text style={{color: tab === i ? p.text : p.muted, fontWeight: tab === i ? '700' : '400'}}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <DiceOverlay />
    </KeyboardAvoidingView>
  );
});
