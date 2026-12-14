import React, {useEffect, useState} from 'react';
import {ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {uiStore} from '../../store';
import {dndStore} from '../store';
import {Body, Button, Card, s, Title, usePalette} from './components';
import {D20} from './D20';
import {ModelCard} from './ModelCard';

const POINTS = [
  ['Ведёт игру', 'Мастер читает ваш сюжет из PDF или TXT и отвечает на действия героев.'],
  ['От 1 до 6 игроков', 'Карточки героев, кубики, карта и летопись приключения.'],
  ['Без интернета', 'После скачивания модели игра идёт прямо на телефоне.'],
];

/** Shown once, on the first start. */
export const WelcomeScreen = observer(() => {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);

  useEffect(() => {
    dndStore.load();
  }, []);

  const finish = () => uiStore.completeOnboarding({topic: null, modelId: null});

  return (
    <View style={[s.grow, {backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom}]}>
      <ScrollView contentContainerStyle={s.page}>
        {step === 0 ? (
          <>
            <View style={{alignItems: 'center', gap: 12, paddingVertical: 24}}>
              <D20 size={160} />
              <Title>Мастер игры</Title>
            </View>
            {POINTS.map(([title, text]) => (
              <Card key={title}>
                <Body bold>{title}</Body>
                <Body muted>{text}</Body>
              </Card>
            ))}
          </>
        ) : (
          <>
            <Title>Выберите модель мастера</Title>
            <Body muted>Это «мозг» мастера. Скачивается один раз, потом интернет не нужен. Сменить можно в любой момент.</Body>
            <ModelCard expanded />
          </>
        )}
      </ScrollView>
      <View style={{padding: 12, gap: 8}}>
        {step === 0 ? (
          <Button main label="Дальше" onPress={() => setStep(1)} />
        ) : (
          <>
            <Button main label="К героям и сюжету" onPress={finish} />
            <Button label="Назад" onPress={() => setStep(0)} />
          </>
        )}
      </View>
    </View>
  );
});
