import React, {useRef, useState} from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import {observer} from 'mobx-react';

import {useVoiceCapture} from '../../hooks/useVoiceCapture';
import {asrStore} from '../../store';
import {parseManualRoll, roll} from '../core/dice';
import {bonus} from '../core/rules';
import type {Game, LogEntry} from '../core/types';
import {dndStore} from '../store';
import {stopSpeaking, speakEntries} from '../voice';
import {Body, Button, Card, Field, Portrait, s, usePalette} from './components';

const Party = observer(({game}: {game: Game}) => {
  const p = usePalette();
  return (
    <View style={[s.wrap, {paddingHorizontal: 12, paddingBottom: 8}]}>
      {game.heroes.map((hero, i) => (
        <Pressable
          key={hero.id}
          accessibilityRole="button"
          accessibilityLabel={`${hero.name}, здоровье ${hero.hp} из ${hero.maxHp}${i === game.activeHero ? ', сейчас ходит' : ''}`}
          onPress={() => dndStore.setActiveHero(i)}
          style={[s.row, {width: game.heroes.length > 4 ? '31%' : '48%', flexGrow: 1, borderRadius: 18, padding: 6, borderWidth: 2, borderColor: i === game.activeHero ? p.accent : p.card, backgroundColor: p.card}]}>
          <Portrait index={hero.portrait} uri={hero.photoUri} size={32} />
          <View style={s.grow}>
            <Body small bold>{hero.name}</Body>
            <View style={{height: 6, borderRadius: 3, backgroundColor: p.line}}>
              <View style={{height: 6, borderRadius: 3, backgroundColor: p.ok, width: `${(hero.hp / hero.maxHp) * 100}%`}} />
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  );
});

const Entry = observer(({entry}: {entry: LogEntry}) => {
  const p = usePalette();
  if (entry.kind === 'system') {
    return <Body muted small>{entry.text}</Body>;
  }
  if (entry.kind === 'player') {
    return (
      <View style={{alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 22, padding: 12, backgroundColor: p.mine}}>
        <Text style={{color: p.onMine, fontSize: 15}}>{entry.speaker}: {entry.text}</Text>
      </View>
    );
  }
  return (
    <Pressable accessibilityHint="Озвучить ещё раз" onPress={() => {
      stopSpeaking();
      speakEntries([entry]);
    }}>
      <Card alt={entry.kind === 'say'}>
        <Body accent small bold>{entry.speaker}</Body>
        <Body>{entry.text}</Body>
      </Card>
    </Pressable>
  );
});

const RollPanel = observer(({game}: {game: Game}) => {
  const [typed, setTyped] = useState('');
  const check = game.pending!;
  const hero = game.heroes.find(h => h.id === check.heroId);
  if (!hero) {
    return null;
  }
  const b = bonus(hero, check.ability);
  const manual = parseManualRoll(typed, 20);
  const submit = (die: number) => {
    setTyped('');
    dndStore.submitRoll(die);
  };
  return (
    <Card>
      <Body bold>{hero.name}: {check.reason}</Body>
      <Body muted small>Сложность {check.dc}. Бросьте d20, бонус {b >= 0 ? `+${b}` : b}</Body>
      <View style={s.row}>
        <Button main label="Бросить здесь" onPress={() => submit(roll(20))} disabled={dndStore.busy} style={s.grow} />
        <Button label="Без броска" onPress={() => dndStore.skipCheck()} style={s.grow} />
      </View>
      <View style={s.row}>
        <Field placeholder="Число с кубика" keyboardType="number-pad" value={typed} onChangeText={setTyped} maxLength={2} style={s.grow} />
        <Button label="Ввести" onPress={() => manual && submit(manual)} disabled={!manual || dndStore.busy} />
      </View>
    </Card>
  );
});

export const GameTab = observer(({game}: {game: Game}) => {
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const voice = useVoiceCapture({
    onTranscript: spoken => setText(old => `${old} ${spoken}`.trim()),
  });
  const hero = game.heroes[game.activeHero];
  const recording = asrStore.captureState === 'recording';

  const mic = () => {
    if (recording) {
      voice.stop();
      return;
    }
    stopSpeaking();
    asrStore.setSpokenLanguage('ru');
    if (!asrStore.isSelectedTierReady) {
      asrStore.downloadModel(asrStore.setupTier);
      return;
    }
    voice.start();
  };

  const send = () => {
    dndStore.send(text);
    setText('');
  };

  const downloading = asrStore.downloadStates[asrStore.setupTier] === 'downloading';

  return (
    <View style={s.grow}>
      <Party game={game} />
      <ScrollView
        ref={scroll}
        style={s.grow}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({animated: true})}>
        {game.log.slice(-60).map(entry => <Entry key={entry.id} entry={entry} />)}
        {dndStore.busy && (
          <Card>
            <Body accent small bold>Мастер</Body>
            <Body>{dndStore.streaming || 'Мастер думает…'}</Body>
          </Card>
        )}
        {!!dndStore.error && <Body accent>{dndStore.error}</Body>}
      </ScrollView>
      <View style={[s.page, {paddingTop: 0, gap: 8}]}>
        {game.pending && !dndStore.busy && <RollPanel game={game} />}
        {downloading && <Body muted small>Скачивается модель распознавания речи. Нажмите «Голос», когда она загрузится.</Body>}
        {asrStore.captureState === 'error' && <Body muted small>Не получилось распознать речь. Проверьте доступ к микрофону и модель.</Body>}
        {dndStore.busy ? (
          <Button label="Остановить" onPress={() => dndStore.stop()} />
        ) : (
          <>
            <Field placeholder={`Что делает ${hero.name}?`} value={text} onChangeText={setText} multiline />
            <View style={s.row}>
              <Button label={recording ? 'Стоп' : 'Голос'} onPress={mic} style={s.grow} />
              <Button main label="Сделать ход" onPress={send} disabled={!text.trim()} style={s.grow} />
              {!game.pending && (
                <Button label={dndStore.error || game.log.length === 0 ? 'Повторить' : 'Дальше'} onPress={() => dndStore.generate()} style={s.grow} />
              )}
            </View>
          </>
        )}
      </View>
    </View>
  );
});
