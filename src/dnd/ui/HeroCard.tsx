import React from 'react';
import {View} from 'react-native';
import {observer} from 'mobx-react';
import {launchImageLibrary} from 'react-native-image-picker';

import {ABILITIES, bonus} from '../core/rules';
import type {Hero} from '../core/types';
import {dndStore} from '../store';
import {Body, Button, Card, Portrait, PORTRAITS, s, Title, usePalette} from './components';

export const HeroCard = observer(({hero, onRemove}: {hero: Hero; onRemove?: () => void}) => {
  const p = usePalette();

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
          <Body bold>Здоровье {hero.hp}/{hero.maxHp}</Body>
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
      <Body muted small>Снаряжение: {hero.items.join(', ') || 'нет'}</Body>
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
        {onRemove && <Button label="Убрать" onPress={onRemove} style={s.grow} />}
      </View>
    </Card>
  );
});
