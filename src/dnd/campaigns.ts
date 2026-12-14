import * as RNFS from '@dr.pogodin/react-native-fs';

/**
 * Games put aside. Each is its own file, so the one being played stays small.
 * Opening a game takes it out of the list: there is never a copy to go back to.
 */
export interface CampaignInfo {
  id: string;
  name: string;
  turn: number;
  date: number;
}

const DIR = `${RNFS.DocumentDirectoryPath}/dnd-campaigns`;
const INDEX = `${DIR}/index.json`;
const file = (id: string) => `${DIR}/${id}.json`;

const write = async (path: string, data: string): Promise<void> => {
  await RNFS.writeFile(`${path}.tmp`, data, 'utf8');
  if (await RNFS.exists(path)) {
    await RNFS.unlink(path);
  }
  await RNFS.moveFile(`${path}.tmp`, path);
};

export const listCampaigns = async (): Promise<CampaignInfo[]> =>
  (await RNFS.exists(INDEX)) ? JSON.parse(await RNFS.readFile(INDEX, 'utf8')) : [];

export const parkCampaign = async (info: CampaignInfo, data: unknown): Promise<CampaignInfo[]> => {
  await RNFS.mkdir(DIR);
  await write(file(info.id), JSON.stringify(data));
  const list = [info, ...(await listCampaigns()).filter(c => c.id !== info.id)];
  await write(INDEX, JSON.stringify(list));
  return list;
};

export const readCampaign = async (id: string): Promise<any> =>
  JSON.parse(await RNFS.readFile(file(id), 'utf8'));

export const removeCampaign = async (id: string): Promise<CampaignInfo[]> => {
  const list = (await listCampaigns()).filter(c => c.id !== id);
  await write(INDEX, JSON.stringify(list));
  if (await RNFS.exists(file(id))) {
    await RNFS.unlink(file(id));
  }
  return list;
};
