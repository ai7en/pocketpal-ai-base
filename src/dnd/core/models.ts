/** Models offered to the player. Sizes as listed on Hugging Face. */
export interface DndModel {
  key: 'light' | 'middle' | 'better' | 'large';
  name: string;
  repo: string;
  file: string;
  size: string;
  speed: string;
  quality: string;
  phone: string;
}

export const MODELS: DndModel[] = [
  {
    key: 'light',
    name: 'Qwen3.5 2B',
    repo: 'unsloth/Qwen3.5-2B-GGUF',
    file: 'Qwen3.5-2B-Q4_K_M.gguf',
    size: '1,3 ГБ',
    speed: 'Самая быстрая из списка',
    quality: 'Русский проще, сюжет держит слабее',
    phone: 'Память 4 ГБ или недорогой процессор',
  },
  {
    key: 'middle',
    name: 'Gemma 4 E2B, сжатая',
    repo: 'unsloth/gemma-4-E2B-it-GGUF',
    file: 'gemma-4-E2B-it-Q3_K_M.gguf',
    size: '2,5 ГБ',
    speed: 'Средняя',
    quality: 'Хороший русский, ведёт связно',
    phone: 'Память 6 ГБ',
  },
  {
    key: 'better',
    name: 'Gemma 4 E2B',
    repo: 'unsloth/gemma-4-E2B-it-GGUF',
    file: 'gemma-4-E2B-it-Q4_K_M.gguf',
    size: '3,1 ГБ',
    speed: 'Чуть медленнее сжатой',
    quality: 'Меньше ошибок в словах и правилах',
    phone: 'Память 8 ГБ',
  },
  {
    key: 'large',
    name: 'Gemma 4 E4B',
    repo: 'unsloth/gemma-4-E4B-it-GGUF',
    file: 'gemma-4-E4B-it-Q4_K_M.gguf',
    size: '5,0 ГБ',
    speed: 'Заметно медленнее остальных',
    quality: 'Лучший мастер из списка',
    phone: 'Память 12 ГБ и мощный процессор',
  },
];

export const modelId = (m: DndModel): string => `${m.repo}/${m.file}`;

/** Phones report a bit less than the advertised memory. */
export const recommendModel = (totalBytes: number): DndModel => {
  const gib = totalBytes / 1024 ** 3;
  const index = gib < 5 ? 0 : gib < 6.5 ? 1 : gib < 10 ? 2 : 3;
  return MODELS[index];
};
