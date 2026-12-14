import React, {useState} from 'react';
import {observer} from 'mobx-react';

import {WARES} from '../core/shop';
import type {Game} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Title} from './components';

export const ShopPanel = observer(({game}: {game: Game}) => {
  const [buyer, setBuyer] = useState('');
  const alive = game.heroes.filter(h => !h.dead);
  const hero = alive.find(h => h.id === buyer) ?? alive[0];
  if (!hero) {
    return null;
  }
  const gold = game.gold ?? 0;
  return (
    <Card>
      <Title>Лавка · монет: {gold}</Title>
      <Body muted small>Кому покупаем</Body>
      <Chips options={alive.map(h => ({id: h.id, label: h.name}))} value={hero.id} onChange={setBuyer} />
      {WARES.map(w => (
        <Button key={w.name} label={`${w.name} · ${w.price}`} onPress={() => dndStore.buy(hero.id, w.name)} disabled={gold < w.price || dndStore.busy} />
      ))}
    </Card>
  );
});

/** A reminder shown when a game is brought back. */
export const Recap = observer(({game}: {game: Game}) => {
  const records = (game.chronicle ?? []).map(r => r.text).filter(Boolean).slice(-3);
  const open = (game.quests ?? []).filter(q => !q.done);
  return (
    <Card alt>
      <Title>Где мы остановились</Title>
      {records.map(text => <Body key={text} small>{text}</Body>)}
      {!!open.length && <Body small bold>Задания: {open.map(q => q.title).join('; ')}</Body>}
      <Button label="Понятно" onPress={() => dndStore.closeRecap()} />
    </Card>
  );
});
