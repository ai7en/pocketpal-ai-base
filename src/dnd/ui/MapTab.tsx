import React, {useState} from 'react';
import {Pressable, ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';

import {inCombat} from '../core/combat';
import {DICE} from '../core/dice';
import type {Game, Place} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Field, Portrait, s, Title, usePalette} from './components';

/** Places in tree order: each one under the place it was reached from. */
const tree = (places: Place[]): {place: Place; depth: number}[] => {
  const seen = new Set<string>();
  const out: {place: Place; depth: number}[] = [];
  const walk = (place: Place, depth: number) => {
    if (seen.has(place.name)) {
      return;
    }
    seen.add(place.name);
    out.push({place, depth});
    places.filter(x => x.from === place.name).forEach(x => walk(x, depth + 1));
  };
  places.filter(x => !x.from || !places.some(y => y.name === x.from)).forEach(x => walk(x, 0));
  places.forEach(x => walk(x, 0));
  return out;
};

export const MapTab = observer(({game, onGo}: {game: Game; onGo: () => void}) => {
  const p = usePalette();
  const [selected, setSelected] = useState('');
  const [die, setDie] = useState('20');
  const [value, setValue] = useState<number | null>(null);
  const note = (name: string, text: string) =>
    dndStore.editGame({places: game.places.map(x => (x.name === name ? {...x, note: text} : x))});

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Title>Карта</Title>
      {game.places.length === 0 && <Body muted>Места появятся по ходу игры.</Body>}
      {tree(game.places).map(({place, depth}) => {
        const here = place.name === game.location;
        const open = selected === place.name;
        return (
          <View key={place.name} style={{marginLeft: Math.min(depth, 5) * 20, flexDirection: 'row', gap: 6}}>
            {depth > 0 && <View style={{width: 12, height: 3, borderRadius: 2, marginTop: 28, backgroundColor: p.line}} />}
            <View style={{flex: 1, borderRadius: 22, borderWidth: 2, borderStyle: place.unvisited ? 'dashed' : 'solid', borderColor: here ? p.accent : p.line, backgroundColor: here ? p.card2 : p.card}}>
              <Pressable accessibilityRole="button" accessibilityState={{expanded: open}} onPress={() => setSelected(open ? '' : place.name)} style={{minHeight: 56, padding: 14, gap: 6}}>
                <Body bold muted={place.unvisited}>{place.name}</Body>
                {place.unvisited && <Body muted small>Ещё не исследовано</Body>}
                {!!place.note && !open && <Body muted small>{place.note}</Body>}
                {here && (
                  <View style={s.wrap}>
                    {game.heroes.map(h => <Portrait key={h.id} index={h.portrait} uri={h.photoUri} size={32} />)}
                  </View>
                )}
              </Pressable>
              {open && (
                <View style={{padding: 10, gap: 8}}>
                  <Field placeholder="Заметка игроков" value={place.note ?? ''} onChangeText={t => note(place.name, t)} maxLength={120} />
                  {!here && !inCombat(game) && (
                    <Button
                      main
                      label="Идти сюда"
                      onPress={() => {
                        dndStore.setDraft(`Идём в место: ${place.name}.`);
                        onGo();
                      }}
                    />
                  )}
                </View>
              )}
            </View>
          </View>
        );
      })}
      <Card>
        <Title>Кубики</Title>
        <Chips
          options={DICE.map(d => ({id: String(d), label: `d${d}`}))}
          value={die}
          onChange={id => {
            setDie(id);
            dndStore.throwDie(Number(id), `Свободный бросок d${id}`, v => setValue(v));
          }}
        />
        <Body accent bold>{value === null ? 'Нажмите на кубик' : `d${die}: выпало ${value}`}</Body>
      </Card>
    </ScrollView>
  );
});
