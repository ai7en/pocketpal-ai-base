import React, {useState} from 'react';
import {View} from 'react-native';
import {observer} from 'mobx-react';

import {skillsLeft} from '../core/actions';
import {attackBonus} from '../core/combat';
import {parseManualRoll, roll} from '../core/dice';
import {consumable, TIERS} from '../core/skills';
import type {Skill} from '../core/skills';
import type {Game} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Field, s, usePalette} from './components';

/** What the hero whose turn it is can do in a fight. */
export const CombatPanel = observer(({game}: {game: Game}) => {
  const p = usePalette();
  const [target, setTarget] = useState(0);
  const [patient, setPatient] = useState('');
  const [typed, setTyped] = useState('');
  const hero = game.heroes[game.activeHero];
  const foes = (game.enemies ?? []).filter(e => e.hp > 0);
  const enemy = foes.find(e => e.id === target) ?? foes[0];
  if (!enemy || !hero) {
    return null;
  }
  const manual = parseManualRoll(typed, 20);
  const bonus = attackBonus(hero);
  const disabled = dndStore.busy || hero.hp <= 0 || (!!typed && !manual);

  const real = !!manual;
  /** The number from a real die, or a throw in the app. */
  const die = () => {
    if (manual) {
      setTyped('');
      return manual;
    }
    dndStore.rattle();
    return roll(20);
  };
  const cast = (skill: Skill) =>
    dndStore.castSkill(
      hero.id,
      skill.id,
      {enemyId: enemy.id, heroId: patient || hero.id, die: skill.kind === 'strike' ? die() : undefined},
      skill.kind === 'strike' && real,
    );
  const heals = skillsLeft(hero).some(x => x.skill.kind === 'heal' && !x.skill.self && x.left);

  return (
    <Card>
      <Body bold>Бой · ходит {hero.name}</Body>
      {foes.map(foe => (
        <View key={foe.id} style={{gap: 2}}>
          <Body small>{foe.name} ({TIERS[foe.tier].name}) · {foe.hp}/{foe.maxHp} · защита {TIERS[foe.tier].armor}</Body>
          <View style={{height: 6, borderRadius: 3, backgroundColor: p.line}}>
            <View style={{height: 6, borderRadius: 3, backgroundColor: p.accent, width: `${(foe.hp / foe.maxHp) * 100}%`}} />
          </View>
        </View>
      ))}
      {foes.length > 1 && (
        <Chips options={foes.map(f => ({id: String(f.id), label: f.name}))} value={String(enemy.id)} onChange={id => setTarget(Number(id))} />
      )}
      <Field placeholder="Число с настоящего d20 (можно не заполнять)" keyboardType="number-pad" value={typed} onChangeText={setTyped} maxLength={2} />
      <Button main label={`Атаковать (d20 ${bonus >= 0 ? '+' : ''}${bonus})`} onPress={() => dndStore.attack(enemy.id, die(), real)} disabled={disabled} />
      {heals && (
        <>
          <Body muted small>Кого лечить</Body>
          <Chips options={game.heroes.map(h => ({id: h.id, label: `${h.name} ${h.hp}/${h.maxHp}`}))} value={patient || hero.id} onChange={setPatient} />
        </>
      )}
      <View style={s.wrap}>
        {skillsLeft(hero).map(({skill, left}) => (
          <Button key={skill.id} label={`${skill.name} (${left})`} onPress={() => cast(skill)} disabled={disabled || !left} style={s.grow} />
        ))}
        {hero.items.map((item, i) =>
          consumable(item) ? (
            <Button key={`${item}${i}`} label={item} onPress={() => dndStore.consumeItem(hero.id, item)} disabled={dndStore.busy || hero.hp <= 0} style={s.grow} />
          ) : null,
        )}
      </View>
      <Body muted small>Можно и по-своему: опишите действие в поле ниже.</Body>
    </Card>
  );
});
