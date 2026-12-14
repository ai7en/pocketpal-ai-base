import React, {useState} from 'react';
import {View} from 'react-native';
import {observer} from 'mobx-react';
import {launchImageLibrary} from 'react-native-image-picker';

import {skillsLeft} from '../core/actions';
import {inCombat} from '../core/combat';
import {ABILITIES, bonus} from '../core/rules';
import {consumable} from '../core/skills';
import type {Hero} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Field, Portrait, PORTRAITS, s, Title, usePalette} from './components';

/** The hero who needs healing most. */
const weakest = (heroes: Hero[]): Hero =>
  heroes.reduce((worst, h) => (h.hp / h.maxHp < worst.hp / worst.maxHp ? h : worst));

export const HeroCard = observer(({hero, onRemove}: {hero: Hero; onRemove?: () => void}) => {
  const p = usePalette();
  const [editing, setEditing] = useState(false);
  const [item, setItem] = useState('');
  const game = dndStore.game;
  const fighting = !!game && inCombat(game);
  const update = (patch: Partial<Hero>) => dndStore.updateHero(hero.id, patch);
  // A correction by hand may also undo a death the app got wrong.
  const hp = (delta: number) => {
    const value = Math.max(0, Math.min(hero.maxHp, hero.hp + delta));
    update(value > 0 ? {hp: value, dead: false, dying: undefined} : {hp: value});
  };

  const photo = async () => {
    // The picker copies into the cache, which Android may clear; the drawn
    // face is shown again if that happens.
    const result = await launchImageLibrary({mediaType: 'photo', maxWidth: 512, maxHeight: 512});
    const uri = result.assets?.[0]?.uri;
    if (uri) {
      dndStore.updateHero(hero.id, {photoUri: uri});
    }
  };

  return (
    <Card>
      <View style={s.row}>
        <Portrait index={hero.portrait} uri={hero.photoUri} size={96} />
        <View style={s.grow}>
          <Title>{hero.name}</Title>
          <Body muted small>
            {hero.race}, {hero.heroClass} {hero.level} ур.{hero.player ? ` · игрок ${hero.player}` : ''}
          </Body>
          <Body bold>
            Здоровье {hero.hp}/{hero.maxHp}
            {hero.dead ? ' · погиб' : hero.hp <= 0 ? ' · без сознания' : ''}
          </Body>
          <Body small>Защита {hero.armor} · опыт {hero.xp}</Body>
        </View>
      </View>
      <View style={s.wrap}>
        {ABILITIES.map(a => {
          const b = bonus(hero, a.key);
          return (
            <View key={a.key} style={{flexBasis: '30%', flexGrow: 1, borderRadius: 18, padding: 8, alignItems: 'center', backgroundColor: p.card2}}>
              <Body muted small>{a.short}</Body>
              <Title>{hero.abilities[a.key]}</Title>
              <Body accent small bold>{b >= 0 ? `+${b}` : b}</Body>
            </View>
          );
        })}
      </View>
      {!!hero.backstory && <Body>{hero.backstory}</Body>}
      {!!hero.perks && (
        <Card alt>
          <Body bold>Новый уровень: выберите улучшение ({hero.perks})</Body>
          <View style={s.wrap}>
            <Button main label="Здоровье +4" onPress={() => dndStore.choosePerk(hero.id, 'hp')} style={s.grow} />
            {ABILITIES.map(a => (
              <Button key={a.key} label={`${a.name} +1`} onPress={() => dndStore.choosePerk(hero.id, a.key)} style={s.grow} />
            ))}
          </View>
        </Card>
      )}
      <Body accent small bold>Умения (восстанавливаются на привале)</Body>
      {skillsLeft(hero).map(({skill, left}) => (
        <View key={skill.id} style={s.row}>
          <View style={s.grow}>
            <Body small>{skill.name}: осталось {left} из {skill.uses}</Body>
          </View>
          {!!game && !fighting && skill.kind === 'heal' && (
            <Button label="Применить" onPress={() => dndStore.castSkill(hero.id, skill.id, {heroId: skill.self ? hero.id : weakest(game.heroes).id})} disabled={!left || dndStore.busy || (skill.self ? hero.hp >= hero.maxHp : game.heroes.every(h => h.hp >= h.maxHp))} />
          )}
        </View>
      ))}
      <Body accent small bold>Снаряжение</Body>
      <View style={s.wrap}>
        {hero.items.length === 0 && <Body muted small>нет</Body>}
        {hero.items.map((name, i) => {
          if (editing) {
            return <Button key={`${name}${i}`} label={`${name} ✕`} onPress={() => update({items: hero.items.filter((_, k) => k !== i)})} />;
          }
          if (game && !fighting && consumable(name)) {
            return <Button key={`${name}${i}`} label={`Использовать: ${name}`} onPress={() => dndStore.consumeItem(hero.id, name)} disabled={dndStore.busy} />;
          }
          return (
            <View key={`${name}${i}`} style={{borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: p.card2}}>
              <Body small>{name}</Body>
            </View>
          );
        })}
      </View>
      {editing && (
        <>
          <View style={s.row}>
            <Button label="Здоровье −1" onPress={() => hp(-1)} style={s.grow} />
            <Button label="Здоровье +1" onPress={() => hp(1)} style={s.grow} />
          </View>
          <View style={s.row}>
            <Field placeholder="Новый предмет" value={item} onChangeText={setItem} maxLength={40} style={s.grow} />
            <Button
              label="Добавить"
              onPress={() => {
                update({items: [...hero.items, item.trim()]});
                setItem('');
              }}
              disabled={!item.trim()}
            />
          </View>
        </>
      )}
      {dndStore.backstoryError?.id === hero.id && <Body accent>{dndStore.backstoryError.text}</Body>}
      <View style={s.wrap}>
        <Button
          label={dndStore.writingFor === hero.id ? 'Пишу историю…' : 'История от ИИ'}
          onPress={() => dndStore.writeBackstory(hero.id)}
          disabled={!!dndStore.writingFor}
          style={s.grow}
        />
        <Button label="Фото" onPress={photo} style={s.grow} />
        <Button
          label="Другой рисунок"
          onPress={() => dndStore.updateHero(hero.id, {photoUri: undefined, portrait: (hero.portrait + 1) % PORTRAITS})}
          style={s.grow}
        />
        <Button label={editing ? 'Готово' : 'Исправить'} onPress={() => setEditing(!editing)} style={s.grow} />
        {onRemove && <Button label="Убрать" onPress={onRemove} style={s.grow} />}
      </View>
    </Card>
  );
});
