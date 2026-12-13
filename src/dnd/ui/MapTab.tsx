import React, {useState} from 'react';
import {ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';

import {DICE, roll} from '../core/dice';
import type {Game} from '../core/types';
import {Body, Card, Chips, Portrait, s, Title, usePalette} from './components';

/** A route of visited places, each linked to the one the party came from. */
export const MapTab = observer(({game}: {game: Game}) => {
  const p = usePalette();
  const [die, setDie] = useState('20');
  const [value, setValue] = useState<number | null>(null);
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Title>Карта</Title>
      {game.places.length === 0 && <Body muted>Места появятся по ходу игры.</Body>}
      {game.places.map((place, i) => {
        const here = place.name === game.location;
        return (
          <View key={place.name} style={{marginLeft: (i % 3) * 32, marginRight: (2 - (i % 3)) * 32}}>
            <View style={{borderRadius: 22, padding: 14, gap: 8, borderWidth: 2, borderColor: here ? p.accent : p.line, backgroundColor: here ? p.card2 : p.card}}>
              <Body bold>{place.name}</Body>
              {!!place.from && <Body muted small>путь из: {place.from}</Body>}
              {here && (
                <View style={s.wrap}>
                  {game.heroes.map(h => <Portrait key={h.id} index={h.portrait} uri={h.photoUri} size={32} />)}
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
            setValue(roll(Number(id)));
          }}
        />
        <Body accent bold>{value === null ? 'Нажмите на кубик' : `d${die}: выпало ${value}`}</Body>
      </Card>
    </ScrollView>
  );
});
