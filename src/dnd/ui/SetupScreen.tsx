import React, {useState} from 'react';
import {Alert, ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';

import {modelStore} from '../../store';
import {ADVENTURES, READY_HEROES} from '../core/presets';
import {CLASSES, DIFFICULTIES, LOYALTIES, MAX_PLAYERS, RACES} from '../core/rules';
import type {Difficulty, Loyalty} from '../core/types';
import {importStory} from '../importStory';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Field, s, Title} from './components';
import {GameSettings} from './GameSettings';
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
      {dndStore.campaigns.length > 0 && (
        <Card>
          <Title>Отложенные партии</Title>
          {dndStore.campaigns.map(c => (
            <Card alt key={c.id}>
              <Body bold>{c.name}</Body>
              <Body muted small>{c.turn ? `Ход ${c.turn}` : 'Ещё не начата'} · {new Date(c.date).toLocaleDateString('ru-RU')}</Body>
              <View style={s.row}>
                <Button main label="Открыть" onPress={() => dndStore.openCampaign(c.id)} style={s.grow} />
                <Button
                  label="Удалить"
                  onPress={() =>
                    Alert.alert('Удалить партию?', c.name, [
                      {text: 'Отмена', style: 'cancel'},
                      {text: 'Удалить', style: 'destructive', onPress: () => dndStore.deleteCampaign(c.id)},
                    ])
                  }
                  style={s.grow}
                />
              </View>
            </Card>
          ))}
        </Card>
      )}
      <Card>
        <Title>Приключение</Title>
        <Body muted small>Готовые, на один вечер:</Body>
        {ADVENTURES.map(a => (
          <Button key={a.id} main={dndStore.title === a.title} label={`${a.title} · ${a.about.toLowerCase()}`} onPress={() => dndStore.chooseAdventure(a)} />
        ))}
        <Body muted small>
          {dndStore.story.length
            ? `Загружено: ${dndStore.title} (частей: ${dndStore.story.length})`
            : 'Файл не выбран. Без него мастер придумает сюжет сам.'}
        </Body>
        <Button label={reading ? 'Читаю файл…' : 'Свой сюжет: PDF или TXT'} onPress={load} disabled={reading} />
        {!!dndStore.story.length &&
          (dndStore.plan ? (
            <Body muted small>Сюжет разобран: сцен {dndStore.plan.scenes.length}, персонажей {dndStore.plan.npcs.length}.</Body>
          ) : dndStore.analysing ? (
            <>
              <Body small>{dndStore.analysing}</Body>
              <Button label="Остановить разбор" onPress={() => dndStore.stop()} />
            </>
          ) : (
            <>
              <Button label="Разобрать сюжет" onPress={() => dndStore.analyse()} disabled={dndStore.busy} />
              <Body muted small>Мастер заранее найдёт сцены, цель и персонажей. Нужна загруженная модель, занимает несколько минут.</Body>
            </>
          ))}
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
      {dndStore.heroes.length < MAX_PLAYERS && (
        <Card>
          <Body muted small>Готовые герои, одним нажатием:</Body>
          <View style={s.wrap}>
            {READY_HEROES.filter(r => !dndStore.heroes.some(h => h.name === r.name)).map(r => (
              <Button key={r.name} label={`${r.name}, ${r.heroClass.toLowerCase()}`} onPress={() => dndStore.addReadyHero(r)} style={s.grow} />
            ))}
          </View>
        </Card>
      )}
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
        <Title>Оформление и игра</Title>
        <Chips
          options={toOptions(THEMES)}
          value={dndStore.themeId}
          onChange={id => dndStore.setSetup({themeId: id as ThemeId})}
        />
        <GameSettings />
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
