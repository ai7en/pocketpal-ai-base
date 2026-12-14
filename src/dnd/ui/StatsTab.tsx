import React from 'react';
import {Alert, ScrollView} from 'react-native';
import {observer} from 'mobx-react';

import {DIFFICULTIES, LOYALTIES} from '../core/rules';
import type {Game} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, s, Title} from './components';

export const StatsTab = observer(({game}: {game: Game}) => (
  <ScrollView contentContainerStyle={s.page}>
    <Card>
      <Title>{game.title}</Title>
      <Body>Ход {game.turn} · мест открыто: {game.places.length}</Body>
      {!!dndStore.speed && <Body muted small>Скорость: {dndStore.speed}</Body>}
      <Body muted small>
        Сложность: {DIFFICULTIES[game.difficulty].name} · мастер: {LOYALTIES[game.loyalty].name}
      </Body>
    </Card>
    {game.heroes.map(h => (
      <Card key={h.id}>
        <Body bold>{h.name}</Body>
        <Body small>Бросков {h.stats.rolls}, успехов {h.stats.successes}</Body>
        <Body small>Критических удач {h.stats.crits}, провалов {h.stats.fumbles}</Body>
        <Body small>Получено урона {h.stats.damageTaken}, восстановлено {h.stats.healed}</Body>
      </Card>
    ))}
    <Card>
      <Title>Летопись</Title>
      <Chips
        options={[{id: 'on', label: 'Вести летопись'}, {id: 'off', label: 'Не вести'}]}
        value={dndStore.chronicleOn ? 'on' : 'off'}
        onChange={id => dndStore.setSetup({chronicleOn: id === 'on'})}
      />
      {(game.chronicle ?? []).map(record => <Body key={record.to} small>{record.text}</Body>)}
      {dndStore.chronicling && <Body muted small>Мастер записывает…</Body>}
      {!game.chronicle?.length && !dndStore.chronicling && (
        <Body muted small>Здесь появятся короткие записи о прошедшем. Мастер делает их после своего ответа, пока вы думаете над ходом.</Body>
      )}
    </Card>
    {!!game.facts.length && (
      <Card>
        <Title>Что помнит мастер</Title>
        {game.facts.map(f => <Body key={f} small>{f}</Body>)}
      </Card>
    )}
    <Button
      label="Закончить игру"
      onPress={() =>
        Alert.alert('Закончить игру?', 'Герои сохранятся, журнал этой партии будет удалён.', [
          {text: 'Отмена', style: 'cancel'},
          {text: 'Закончить', style: 'destructive', onPress: () => dndStore.finish()},
        ])
      }
    />
  </ScrollView>
));
