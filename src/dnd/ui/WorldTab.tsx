import React, {useState} from 'react';
import {ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';

import {SUPERTONIC_VOICES} from '../../services/tts';
import type {Game, Npc} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Field, s, Title} from './components';
import {voiceLabel} from './GameSettings';

const ATTITUDES = {friend: 'друг', neutral: 'нейтрален', foe: 'враг'};

/** Quests, people and the memory of past events, all open to correction. */
export const WorldTab = observer(({game}: {game: Game}) => {
  const [editing, setEditing] = useState(false);
  const quests = game.quests ?? [];
  const npcs = game.npcs ?? [];
  const chronicle = game.chronicle ?? [];
  const met = npcs.filter(n => n.met);

  const nextVoice = (npc: Npc) => {
    const ids = ['', ...SUPERTONIC_VOICES.map(v => v.id)];
    const voice = ids[(ids.indexOf(npc.voice ?? '') + 1) % ids.length] || undefined;
    dndStore.editGame({npcs: npcs.map(n => (n.name === npc.name ? {...n, voice} : n))});
    dndStore.speak([{id: 0, kind: 'say', speaker: npc.name, text: `Меня зовут ${npc.name}.`}]);
  };

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Button main={editing} label={editing ? 'Готово' : 'Исправить записи'} onPress={() => setEditing(!editing)} />
      <Card>
        <Title>Задания</Title>
        {quests.length === 0 && <Body muted small>Пока нет.</Body>}
        {quests.map((quest, i) => (
          <View key={`${quest.title}${i}`} style={{gap: 6}}>
            <Body muted={quest.done}>{quest.done ? '✓ ' : '• '}{quest.title}</Body>
            {editing && (
              <View style={s.row}>
                <Button label={quest.done ? 'Не выполнено' : 'Выполнено'} onPress={() => dndStore.editGame({quests: quests.map((q, k) => (k === i ? {...q, done: !q.done} : q))})} style={s.grow} />
                <Button label="Удалить" onPress={() => dndStore.editGame({quests: quests.filter((_, k) => k !== i)})} style={s.grow} />
              </View>
            )}
          </View>
        ))}
      </Card>

      <Card>
        <Title>Кого встретили</Title>
        {met.length === 0 && <Body muted small>Пока никого.</Body>}
        {met.map(npc => (
          <Card alt key={npc.name}>
            <Body bold>{npc.name} · {ATTITUDES[npc.attitude]}</Body>
            {!!npc.about && <Body small>{npc.about}</Body>}
            <Button label={`Голос: ${npc.voice ? voiceLabel(npc.voice) : 'сам выберется'}`} onPress={() => nextVoice(npc)} />
            {editing && <Button label="Удалить" onPress={() => dndStore.editGame({npcs: npcs.filter(n => n.name !== npc.name)})} />}
          </Card>
        ))}
      </Card>

      <Card>
        <Title>Летопись</Title>
        <Chips
          options={[{id: 'on', label: 'Вести летопись'}, {id: 'off', label: 'Не вести'}]}
          value={dndStore.chronicleOn ? 'on' : 'off'}
          onChange={id => dndStore.setSetup({chronicleOn: id === 'on'})}
        />
        {chronicle.map(record =>
          editing ? (
            <View key={record.to} style={{gap: 6}}>
              <Field placeholder="Запись летописи" multiline value={record.text} onChangeText={text => dndStore.editGame({chronicle: chronicle.map(r => (r.to === record.to ? {...r, text} : r))})} />
              <Button label="Удалить запись" onPress={() => dndStore.editGame({chronicle: chronicle.map(r => (r.to === record.to ? {...r, text: ''} : r))})} />
            </View>
          ) : record.text ? (
            <Body key={record.to} small>{record.text}</Body>
          ) : null,
        )}
        {dndStore.chronicling && <Body muted small>Мастер записывает…</Body>}
        {!chronicle.length && !dndStore.chronicling && (
          <Body muted small>Здесь появятся короткие записи о прошедшем. Мастер делает их после своего ответа, пока вы думаете над ходом.</Body>
        )}
      </Card>

      {!!game.facts.length && (
        <Card>
          <Title>Что помнит мастер</Title>
          {game.facts.map(fact => (
            <View key={fact} style={s.row}>
              <View style={s.grow}>
                <Body small>{fact}</Body>
              </View>
              {editing && <Button label="Удалить" onPress={() => dndStore.editGame({facts: game.facts.filter(f => f !== fact)})} />}
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
});
