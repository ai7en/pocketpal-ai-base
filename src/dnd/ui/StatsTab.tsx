import React from 'react';
import {Alert, ScrollView} from 'react-native';
import {observer} from 'mobx-react';

import {DIFFICULTIES, LOYALTIES} from '../core/rules';
import type {Game} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, s, Title} from './components';
import {GameSettings} from './GameSettings';

export const StatsTab = observer(({game}: {game: Game}) => (
  <ScrollView contentContainerStyle={s.page}>
    <Card>
      <Title>{game.title}</Title>
      <Body>Ход {game.turn} · мест открыто: {game.places.filter(x => !x.unvisited).length}</Body>
      <Body>Монет у отряда: {game.gold ?? 0}</Body>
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
      <Title>Настройки</Title>
      <GameSettings />
    </Card>
    <Card>
      <Title>Эпилог</Title>
      {!!game.epilogue && <Body>{game.epilogue}</Body>}
      {dndStore.ending ? (
        <Body muted>Мастер пишет…</Body>
      ) : (
        <Button label={game.epilogue ? 'Написать заново' : 'Написать эпилог'} onPress={() => dndStore.writeEpilogue()} disabled={dndStore.busy} />
      )}
    </Card>
    <Button label="Отправить приключение файлом" onPress={() => dndStore.share()} />
    <Button label="Отложить партию" onPress={() => dndStore.shelve()} />
    {!!dndStore.error && <Body accent>{dndStore.error}</Body>}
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
