import React from 'react';
import {observer} from 'mobx-react';

import {SUPERTONIC_VOICES} from '../../services/tts';
import {ttsStore} from '../../store';
import {LENGTHS, TONES} from '../core/prompt';
import type {Length, Tone} from '../core/types';
import {AMBIENCES} from '../effects';
import type {Ambience} from '../effects';
import {dndStore} from '../store';
import {Body, Button, Chips} from './components';

const toOptions = (record: Record<string, {name: string}>) =>
  Object.entries(record).map(([id, v]) => ({id, label: v.name}));

const onOff = (on: string, off: string) => [{id: 'on', label: on}, {id: 'off', label: off}];

export const voiceLabel = (id: string): string => `${id.startsWith('F') ? 'Жен.' : 'Муж.'} ${id.slice(1)}`;

/** Choices that can also be changed in the middle of a game. */
export const GameSettings = observer(() => (
  <>
    <Body accent small bold>Размер текста</Body>
    <Chips
      options={[{id: '1', label: 'Обычный'}, {id: '1.15', label: 'Крупный'}, {id: '1.3', label: 'Очень крупный'}]}
      value={String(dndStore.textScale)}
      onChange={id => dndStore.setSetup({textScale: Number(id)})}
    />
    <Body accent small bold>Длина рассказа</Body>
    <Chips options={toOptions(LENGTHS)} value={dndStore.length} onChange={id => dndStore.setSetup({length: id as Length})} />
    <Body accent small bold>Тон</Body>
    <Chips options={toOptions(TONES)} value={dndStore.tone} onChange={id => dndStore.setSetup({tone: id as Tone})} />
    <Body accent small bold>Озвучка</Body>
    <Chips
      options={onOff('Включена', 'Выключена')}
      value={dndStore.voiceOn ? 'on' : 'off'}
      onChange={id => dndStore.setSetup({voiceOn: id === 'on'})}
    />
    {dndStore.voiceOn && (
      <>
        <Body muted small>Голос рассказчика (для голосов Supertonic)</Body>
        <Chips
          options={SUPERTONIC_VOICES.map(v => ({id: v.id, label: voiceLabel(v.id)}))}
          value={dndStore.narrator}
          onChange={id => {
            dndStore.setSetup({narrator: id});
            dndStore.speak([{id: 0, kind: 'gm', speaker: 'Мастер', text: 'Приключение начинается.'}]);
          }}
        />
        <Button label="Скачать и настроить голоса" onPress={() => ttsStore.openSetupSheet()} />
      </>
    )}
    <Body accent small bold>Кубик и атмосфера</Body>
    <Chips
      options={onOff('Звук кубика', 'Без звука кубика')}
      value={dndStore.soundsOn ? 'on' : 'off'}
      onChange={id => dndStore.setSetup({soundsOn: id === 'on'})}
    />
    <Chips options={AMBIENCES} value={dndStore.ambience} onChange={id => dndStore.setSetup({ambience: id as Ambience})} />
    <Body accent small bold>Один телефон на всех</Body>
    <Chips
      options={onOff('Просить передать телефон', 'Не просить')}
      value={dndStore.passPhone ? 'on' : 'off'}
      onChange={id => dndStore.setSetup({passPhone: id === 'on'})}
    />
  </>
));
