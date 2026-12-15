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
import {canRest} from '../core/actions';
import {inCombat} from '../core/combat';
import {parseManualRoll} from '../core/dice';
import {bonus} from '../core/rules';
import type {Game, LogEntry} from '../core/types';
import {dndStore} from '../store';
import {stopSpeaking} from '../voice';
import {shopOpen} from '../core/shop';
import {CombatPanel} from './CombatPanel';
import {Recap, ShopPanel} from './Panels';
import {Body, Button, Card, Field, Portrait, s, Title, usePalette} from './components';

const QUICK = [
  {label: 'Осмотреться', text: 'Осматриваюсь вокруг.'},
  {label: 'Поговорить', text: 'Заговариваю с тем, кто здесь есть.'},
  {label: 'Обыскать', text: 'Обыскиваю это место.'},
  {label: 'Прислушаться', text: 'Замираю и прислушиваюсь.'},
  {label: 'Идти дальше', text: 'Иду дальше.'},
];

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
        <Text style={{color: p.onMine, fontSize: 15 * dndStore.textScale}}>{entry.speaker}: {entry.text}</Text>
      </View>
    );
  }
  return (
    <Pressable accessibilityHint="Озвучить ещё раз" onPress={() => {
      stopSpeaking();
      dndStore.speak([entry]);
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
  const throwIt = (real?: number) => {
    setTyped('');
    dndStore.throwDie(20, `${hero.name}: ${check.reason}`, v => dndStore.submitRoll(v, real !== undefined), real, {bonus: b, dc: check.dc});
  };
  return (
    <Card>
      <Body bold>{hero.name}: {check.reason}</Body>
      <Body muted small>Сложность {check.dc}. Бросьте d20, бонус {b >= 0 ? `+${b}` : b}</Body>
      <Button
        main
        label="Бросить здесь"
        onPress={() => throwIt()}
        disabled={dndStore.busy || !!dndStore.rolling}
      />
      <View style={s.row}>
        <Field placeholder="Число с кубика" keyboardType="number-pad" value={typed} onChangeText={setTyped} maxLength={2} style={s.grow} />
        <Button label="Ввести" onPress={() => manual && throwIt(manual)} disabled={!manual || dndStore.busy || !!dndStore.rolling} />
      </View>
    </Card>
  );
});

export const GameTab = observer(({game}: {game: Game}) => {
  const [asking, setAsking] = useState(false);
  const [holder, setHolder] = useState('');
  const [fightOpen, setFightOpen] = useState(true);
  const [shopping, setShopping] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const voice = useVoiceCapture({
    onTranscript: spoken => dndStore.setDraft(`${dndStore.draft} ${spoken}`.trim()),
  });
  const hero = game.heroes[game.activeHero];
  const recording = asrStore.captureState === 'recording';
  const fighting = inCombat(game);
  const text = dndStore.draft;
  // With one phone for everybody the next player confirms before acting.
  const down = hero.hp <= 0;
  const allDead = game.heroes.every(h => h.dead);
  const handOver = dndStore.passPhone && game.heroes.length > 1 && !dndStore.busy && !game.pending && !down && holder !== hero.id;
  const shop = shopOpen(game);
  // While a roll is requested the only words allowed are questions to the master.
  const questionOnly = asking || !!game.pending;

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
    if (questionOnly) {
      dndStore.ask(text);
      setAsking(false);
    } else {
      dndStore.send(text);
    }
    dndStore.setDraft('');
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
        {dndStore.recap && <Recap game={game} />}
        {game.log.slice(-60).map(entry => <Entry key={entry.id} entry={entry} />)}
        {dndStore.busy && !dndStore.aside && (
          <Card>
            <Body accent small bold>Мастер</Body>
            <Body>{dndStore.streaming || 'Мастер думает…'}</Body>
          </Card>
        )}
        {!!dndStore.aside && (
          <Card alt>
            <Body accent small bold>Вне игры</Body>
            <Body>{dndStore.aside}</Body>
            <Button label="Закрыть" onPress={() => dndStore.closeAside()} disabled={dndStore.busy} />
          </Card>
        )}
        {!!dndStore.error && <Body accent>{dndStore.error}</Body>}
      </ScrollView>
      <View style={[s.page, {paddingTop: 0, gap: 8}]}>
        {game.pending && !dndStore.busy && <RollPanel game={game} />}
        {shop && shopping && !dndStore.busy && (
          <ScrollView style={{maxHeight: 300}} keyboardShouldPersistTaps="handled">
            <ShopPanel game={game} />
          </ScrollView>
        )}
        {fighting && !game.pending && !dndStore.busy && !handOver && (
          <>
            <Button label={fightOpen ? 'Свернуть бой' : 'Показать бой'} onPress={() => setFightOpen(!fightOpen)} />
            {fightOpen && (
              <ScrollView style={{maxHeight: 300}} keyboardShouldPersistTaps="handled">
                <CombatPanel game={game} />
              </ScrollView>
            )}
          </>
        )}
        {downloading && <Body muted small>Скачивается модель распознавания речи. Нажмите «Голос», когда она загрузится.</Body>}
        {asrStore.captureState === 'error' && <Body muted small>Не получилось распознать речь. Проверьте доступ к микрофону и модель.</Body>}
        {dndStore.busy ? (
          <Button label="Остановить" onPress={() => dndStore.stop()} />
        ) : down && !game.pending && !fighting ? (
          <Card>
            <Title>{allDead ? 'Отряд погиб' : hero.dead ? `${hero.name} погиб` : `${hero.name} без сознания`}</Title>
            {allDead ? (
              <Body muted>Напишите эпилог и закончите игру на вкладке «Итоги».</Body>
            ) : (
              <>
                <Body muted small>Ход переходит дальше. Пока героя не подняли, приложение бросает за него спасбросок от смерти.</Body>
                <Button main label="Передать ход" onPress={() => dndStore.passTurn()} />
              </>
            )}
          </Card>
        ) : handOver ? (
          <Card>
            <View style={s.row}>
              <Portrait index={hero.portrait} uri={hero.photoUri} size={64} />
              <View style={s.grow}>
                <Title>Ход: {hero.name}</Title>
                <Body muted>Передайте телефон{hero.player ? ` игроку ${hero.player}` : ''}</Body>
              </View>
            </View>
            <Button main label="Телефон у меня" onPress={() => setHolder(hero.id)} />
          </Card>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled">
              <Button main={questionOnly} label="Вопрос мастеру" onPress={() => setAsking(!asking)} disabled={!!game.pending} />
              {shop && <Button main={shopping} label="Лавка" onPress={() => setShopping(!shopping)} />}
              {!questionOnly && !fighting && QUICK.map(q => <Button key={q.label} label={q.label} onPress={() => dndStore.setDraft(q.text)} />)}
              {canRest(game) && <Button label="Привал" onPress={() => dndStore.rest()} />}
            </ScrollView>
            <Field
              placeholder={
                game.pending
                  ? 'Сначала бросьте кубик. Можно задать вопрос'
                  : asking
                    ? 'Спросите о правилах или о том, что было'
                    : `Что делает ${hero.name}?`
              }
              value={text}
              onChangeText={t => dndStore.setDraft(t)}
              multiline
            />
            <View style={s.row}>
              <Button label={recording ? 'Стоп' : 'Голос'} onPress={mic} style={s.grow} />
              <Button main label={questionOnly ? 'Спросить' : 'Сделать ход'} onPress={send} disabled={!text.trim()} style={s.grow} />
              {!game.pending && !fighting && (
                <Button label={dndStore.error || game.log.length === 0 ? 'Повторить' : 'Дальше'} onPress={() => dndStore.generate()} style={s.grow} />
              )}
              {fighting && !!dndStore.error && <Button label="Повторить" onPress={() => dndStore.generate()} style={s.grow} />}
            </View>
          </>
        )}
      </View>
    </View>
  );
});
