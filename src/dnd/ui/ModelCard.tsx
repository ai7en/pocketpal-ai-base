import React, {useEffect, useState} from 'react';
import {Alert, View} from 'react-native';
import {observer} from 'mobx-react';
import DeviceInfo from 'react-native-device-info';

import {fetchGGUFSpecs, fetchModelFilesDetails} from '../../api/hf';
import {urls} from '../../config/urls';
import {modelStore} from '../../store';
import {CacheType, ModelType} from '../../utils/types';
import type {HuggingFaceModel, Model} from '../../utils/types';
import {modelId, MODELS, recommendModel} from '../core/models';
import type {DndModel} from '../core/models';
import {dndStore} from '../store';
import {Body, Button, Card, Chips, Title} from './components';

const download = async ({repo, file}: DndModel) => {
  const files = await fetchModelFilesDetails(repo);
  const found = files.find(f => f.path === file);
  if (!found) {
    throw new Error(`Файл ${file} не найден в репозитории модели.`);
  }
  // The specs only improve the model's description; the download works without.
  const specs = await fetchGGUFSpecs(repo).catch(() => undefined);
  const modelFile = {
    rfilename: file,
    size: found.lfs?.size ?? found.size,
    oid: found.oid,
    lfs: found.lfs,
    url: urls.modelDownloadFile(repo, file),
  };
  const hfModel = {
    id: repo,
    model_id: repo,
    author: repo.split('/')[0],
    url: `https://huggingface.co/${repo}`,
    tags: [],
    siblings: [modelFile],
    specs,
  } as unknown as HuggingFaceModel;
  await modelStore.downloadHFModel(hfModel, modelFile);
};

/** Compressed memory needs flash attention; set before the model is loaded. */
const setCache = (compact: boolean) => {
  modelStore.setFlashAttnType(compact ? 'on' : 'off');
  if (compact) {
    modelStore.setCacheTypeK(CacheType.Q8_0);
    modelStore.setCacheTypeV(CacheType.Q8_0);
  }
};

const load = async (model: Model) => {
  // The game needs more room than the chat default of 2048 tokens.
  if (modelStore.contextInitParams.n_ctx < 4096) {
    modelStore.setNContext(4096);
  }
  setCache(dndStore.compactCache);
  try {
    return await modelStore.selectModel(model);
  } catch (error) {
    // A phone that cannot do it the compressed way still gets to play.
    if (!dndStore.compactCache) {
      throw error;
    }
    dndStore.setSetup({compactCache: false});
    setCache(false);
    Alert.alert('Сжатая память не подошла', 'Телефон не смог загрузить модель со сжатой памятью. Пробую обычную.');
    return modelStore.selectModel(model);
  }
};

const attempt = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    Alert.alert('Не получилось', error instanceof Error ? error.message : String(error));
  }
};

const confirmDelete = (model: Model, name: string) =>
  Alert.alert('Удалить файл модели?', `${name} придётся скачивать заново.`, [
    {text: 'Отмена', style: 'cancel'},
    {text: 'Удалить', style: 'destructive', onPress: () => attempt(() => modelStore.deleteModel(model))},
  ]);

/** Download, load and remove one offered model. */
const Option = observer(({option, recommended}: {option: DndModel; recommended: boolean}) => {
  const [starting, setStarting] = useState(false);
  const id = modelId(option);
  const model = modelStore.models.find(m => m.id === id);
  const active = modelStore.activeModel?.id === id;
  const downloading = !!model && modelStore.isDownloading(id);

  const run = async (work: () => Promise<unknown>) => {
    setStarting(true);
    await attempt(work);
    setStarting(false);
  };

  return (
    <Card alt>
      <Body bold>{option.name} · {option.size}</Body>
      {recommended && <Body accent small bold>Советуем для этого телефона</Body>}
      <Body small>Скорость: {option.speed.toLowerCase()}</Body>
      <Body small>{option.quality}</Body>
      <Body muted small>Подходит: {option.phone.toLowerCase()}</Body>
      {downloading ? (
        <>
          <Body>Скачивается: {Math.round(modelStore.getDownloadProgress(id))}%</Body>
          <Button label="Отменить" onPress={() => modelStore.cancelDownload(id)} />
        </>
      ) : model?.isDownloaded ? (
        <>
          {active ? (
            <Body accent bold>Загружена и готова к игре</Body>
          ) : (
            <Button main label="Загрузить" onPress={() => run(() => load(model))} disabled={starting || modelStore.isContextLoading} />
          )}
          {!active && <Button label="Удалить файл" onPress={() => confirmDelete(model, option.name)} />}
        </>
      ) : (
        <Button main={recommended} label="Скачать" onPress={() => run(() => download(option))} disabled={starting} />
      )}
    </Card>
  );
});

export const ModelCard = observer(({expanded}: {expanded?: boolean}) => {
  const [open, setOpen] = useState(!!expanded);
  const [memory, setMemory] = useState(0);
  useEffect(() => {
    DeviceInfo.getTotalMemory().then(setMemory, () => {});
  }, []);

  const active = modelStore.activeModel;
  const advised = memory ? recommendModel(memory) : MODELS[1];
  // Collapsed, one card is enough: the one in use, or the one advised.
  const current =
    MODELS.find(m => modelId(m) === active?.id) ??
    MODELS.find(m => modelStore.isDownloading(modelId(m))) ??
    advised;
  const others = modelStore.models.filter(
    m => m.isDownloaded && m.modelType !== ModelType.PROJECTION && !MODELS.some(o => modelId(o) === m.id),
  );
  const slow = dndStore.tokensPerSecond > 0 && dndStore.tokensPerSecond < 4;

  return (
    <Card>
      <Title>Модель мастера</Title>
      {!!memory && <Body muted small>Память телефона: около {(memory / 1024 ** 3).toFixed(1)} ГБ</Body>}
      {active && <Body muted small>Сейчас загружена: {active.name}</Body>}
      {modelStore.isContextLoading && <Body>Модель загружается в память…</Body>}
      {slow && <Body accent small>Ответы пишутся медленно. Попробуйте модель на ступень легче.</Body>}
      {(open ? MODELS : [current]).map(option => (
        <Option key={option.key} option={option} recommended={option.key === advised.key} />
      ))}
      {open && (
        <View style={{gap: 8}}>
          <Body muted small>Как выбирать: память решает, запустится ли модель, а процессор решает, как быстро она пишет.</Body>
          <Body muted small>Snapdragon 7 и 8, Dimensity 8000 и 9000: берите совет по памяти. Snapdragon 4 и 6, Helio, Unisoc: лучше на ступень легче.</Body>
          <Body muted small>Перед игрой закройте другие приложения и выключите энергосбережение. Скачивайте по Wi-Fi.</Body>
          <Body accent small bold>Память диалога</Body>
          <Chips
            options={[{id: 'on', label: 'Сжатая'}, {id: 'off', label: 'Обычная'}]}
            value={dndStore.compactCache ? 'on' : 'off'}
            onChange={id => dndStore.setSetup({compactCache: id === 'on'})}
          />
          <Body muted small>Сжатая занимает почти вдвое меньше памяти, реже вылетает на слабых телефонах. Применится при следующей загрузке модели.</Body>
          <Body accent small bold>Потоки процессора: {modelStore.contextInitParams.n_threads}</Body>
          <View style={{flexDirection: 'row', gap: 8}}>
            <Button label="Меньше" onPress={() => modelStore.setNThreads(Math.max(1, modelStore.contextInitParams.n_threads - 1))} />
            <Button label="Больше" onPress={() => modelStore.setNThreads(Math.min(12, modelStore.contextInitParams.n_threads + 1))} />
          </View>
          <Body muted small>Подобрано автоматически по быстрым ядрам. Если ответы медленные или телефон сильно греется, попробуйте на один поток меньше. Применится при следующей загрузке модели.</Body>
          {others.map(m => (
            <Button key={m.id} label={active?.id === m.id ? `${m.name} (загружена)` : `Загрузить ${m.name}`} onPress={() => attempt(() => load(m))} disabled={active?.id === m.id} />
          ))}
        </View>
      )}
      <Button label={open ? 'Свернуть' : 'Выбрать другую модель'} onPress={() => setOpen(!open)} />
    </Card>
  );
});
