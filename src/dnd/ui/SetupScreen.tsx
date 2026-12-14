import React, {useState} from 'react';
import {Alert, ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';

import {modelStore, ttsStore} from '../../store';
import {CLASSES, DIFFICULTIES, LOYALTIES, MAX_PLAYERS, RACES} from '../core/rules';
import type {Difficulty, Loyalty} from '../core/types';
import {importStory} from '../importStory';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Field, s, Title} from './components';
import {HeroCard} from './HeroCard';
import {ModelCard} from './ModelCard';
import {THEMES, ThemeId} from './theme';

const toOptions = (record: Record<string, {name: string}>) =>
  Object.entries(record).map(([id, v]) => ({id, label: v.name}));

export const SetupScreen = observer(() => {
  const [name, setName] = useState('');
  const [player, setPlayer] = useState('');
  const [race, setRace] = useState(RACES[0]);
  const [className, setClassName] = useState(CLASSES[0].name);
  const [reading, setReading] = useState(false);

  const load = async () => {
    setReading(true);
    try {
      const file = await importStory();
      if (file) {
        dndStore.setSetup({title: file.name});
        dndStore.setStory(file.text);
      }
    } catch (error) {
      Alert.alert('Не удалось прочитать файл', error instanceof Error ? error.message : String(error));
    } finally {
      setReading(false);
    }
  };

  const loadGuide = async () => {
    try {
      const file = await importStory();
      if (file) {
        dndStore.setGuide(file.name, file.text);
      }
    } catch (error) {
      Alert.alert('Не удалось прочитать файл', error instanceof Error ? error.message : String(error));
    }
  };

  const add = () => {
    dndStore.addHero(name, player, race, className);
    setName('');
    setPlayer('');
  };

  const context = modelStore.activeContextSettings?.n_ctx ?? modelStore.contextInitParams.n_ctx;

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <ModelCard />
      <Card>
        <Title>Приключение</Title>
        <Body muted small>
          {dndStore.story.length
            ? `Загружено: ${dndStore.title} (частей: ${dndStore.story.length})`
            : 'Файл не выбран. Без него мастер придумает сюжет сам.'}
        </Body>
        <Button label={reading ? 'Читаю файл…' : 'Выбрать PDF или TXT'} onPress={load} disabled={reading} />
        <Body accent small bold>Сложность</Body>
        <Chips
          options={toOptions(DIFFICULTIES)}
          value={dndStore.difficulty}
          onChange={id => dndStore.setSetup({difficulty: id as Difficulty})}
        />
        <Body accent small bold>Лояльность мастера</Body>
        <Chips
          options={toOptions(LOYALTIES)}
          value={dndStore.loyalty}
          onChange={id => dndStore.setSetup({loyalty: id as Loyalty})}
        />
      </Card>

      <Card>
        <Title>Инструкции мастеру</Title>
        <Body muted small>
          {dndStore.guide.length
            ? `Загружено: ${dndStore.guideName}`
            : 'Необязательно. Свои правила и пожелания: лучше короткий файл на 1–2 страницы.'}
        </Body>
        <Button label="Выбрать PDF или TXT" onPress={loadGuide} />
        {!!dndStore.guide.length && <Button label="Убрать инструкции" onPress={() => dndStore.setGuide('', '')} />}
      </Card>

      <Title>Герои: {dndStore.heroes.length} из {MAX_PLAYERS}</Title>
      {dndStore.heroes.map(hero => (
        <HeroCard key={hero.id} hero={hero} onRemove={() => dndStore.removeHero(hero.id)} />
      ))}
      {dndStore.heroes.length < MAX_PLAYERS && (
        <Card>
          <Field placeholder="Имя героя" value={name} onChangeText={setName} maxLength={30} />
          <Field placeholder="Имя игрока" value={player} onChangeText={setPlayer} maxLength={30} />
          <Body accent small bold>Раса</Body>
          <Chips options={RACES.map(r => ({id: r, label: r}))} value={race} onChange={setRace} />
          <Body accent small bold>Класс</Body>
          <Chips options={CLASSES.map(c => ({id: c.name, label: c.name}))} value={className} onChange={setClassName} />
          <Button label="Добавить героя и бросить характеристики" onPress={add} disabled={!name.trim()} />
        </Card>
      )}
      {!!dndStore.error && <Body accent>{dndStore.error}</Body>}

      <Card>
        <Title>Оформление и звук</Title>
        <Chips
          options={toOptions(THEMES)}
          value={dndStore.themeId}
          onChange={id => dndStore.setSetup({themeId: id as ThemeId})}
        />
        <Chips
          options={[{id: 'on', label: 'Озвучка включена'}, {id: 'off', label: 'Без озвучки'}]}
          value={dndStore.voiceOn ? 'on' : 'off'}
          onChange={id => dndStore.setSetup({voiceOn: id === 'on'})}
        />
        <Button label="Скачать и настроить голоса" onPress={() => ttsStore.openSetupSheet()} />
        <Body muted small>Для нескольких голосов на русском установите Supertonic.</Body>
        {context < 4096 && (
          <View style={{gap: 8}}>
            <Body muted small>Память модели: {context} токенов. Для долгой игры нужно не меньше 4096.</Body>
            <Button
              label="Поставить 4096 (затем перезагрузите модель)"
              onPress={() => modelStore.setNContext(4096)}
              disabled={modelStore.contextInitParams.n_ctx >= 4096}
            />
          </View>
        )}
      </Card>

      <Button main label="Начать игру" onPress={() => dndStore.start()} disabled={!dndStore.heroes.length} />
    </ScrollView>
  );
});
