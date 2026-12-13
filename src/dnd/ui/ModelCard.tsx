import React, {useState} from 'react';
import {Alert} from 'react-native';
import {observer} from 'mobx-react';

import {fetchGGUFSpecs, fetchModelFilesDetails} from '../../api/hf';
import {urls} from '../../config/urls';
import {modelStore} from '../../store';
import type {HuggingFaceModel} from '../../utils/types';
import {Body, Button, Card, Title} from './components';

const REPO = 'unsloth/gemma-4-E2B-it-GGUF';
/** The middle choice: for phones with about 6 GB of memory. */
const FILE = 'gemma-4-E2B-it-Q3_K_M.gguf';
const ID = `${REPO}/${FILE}`;

const download = async () => {
  const files = await fetchModelFilesDetails(REPO);
  const found = files.find(f => f.path === FILE);
  if (!found) {
    throw new Error(`Файл ${FILE} не найден в репозитории модели.`);
  }
  // The specs only improve the model's description; the download works without.
  const specs = await fetchGGUFSpecs(REPO).catch(() => undefined);
  const modelFile = {
    rfilename: FILE,
    size: found.lfs?.size ?? found.size,
    oid: found.oid,
    lfs: found.lfs,
    url: urls.modelDownloadFile(REPO, FILE),
  };
  const hfModel = {
    id: REPO,
    model_id: REPO,
    author: 'unsloth',
    url: `https://huggingface.co/${REPO}`,
    tags: [],
    siblings: [modelFile],
    specs,
  } as unknown as HuggingFaceModel;
  await modelStore.downloadHFModel(hfModel, modelFile);
};

/** One button that takes the recommended model from nothing to ready. */
export const ModelCard = observer(() => {
  const [starting, setStarting] = useState(false);
  const model = modelStore.models.find(m => m.id === ID);
  const active = modelStore.activeModel;
  const progress = modelStore.models.length ? modelStore.getDownloadProgress(ID) : 0;
  const downloading = !!model && modelStore.isDownloading(ID);

  const run = async (work: () => Promise<unknown>) => {
    setStarting(true);
    try {
      await work();
    } catch (error) {
      Alert.alert('Не получилось', error instanceof Error ? error.message : String(error));
    } finally {
      setStarting(false);
    }
  };

  const load = () => {
    // The game needs more room than the chat default of 2048 tokens.
    if (modelStore.contextInitParams.n_ctx < 4096) {
      modelStore.setNContext(4096);
    }
    return modelStore.selectModel(model!);
  };

  return (
    <Card>
      <Title>Модель мастера</Title>
      {active && <Body muted small>Сейчас загружена: {active.name}</Body>}
      {modelStore.isContextLoading ? (
        <Body>Модель загружается в память…</Body>
      ) : downloading ? (
        <>
          <Body>Скачивается: {Math.round(progress)}%</Body>
          <Button label="Отменить" onPress={() => modelStore.cancelDownload(ID)} />
        </>
      ) : model?.isDownloaded ? (
        active?.id === ID ? (
          <Body accent bold>Модель готова к игре</Body>
        ) : (
          <Button main label="Загрузить Gemma 4 E2B" onPress={() => run(load)} disabled={starting} />
        )
      ) : (
        <>
          <Body muted small>Gemma 4 E2B, около 2,5 ГБ. Лучше скачивать по Wi-Fi.</Body>
          <Button main label="Скачать модель" onPress={() => run(download)} disabled={starting} />
        </>
      )}
    </Card>
  );
});
