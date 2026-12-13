export type ThemeId = 'tavern' | 'parchment' | 'table';

export interface Palette {
  name: string;
  bg: string;
  card: string;
  card2: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  mine: string;
  onMine: string;
  line: string;
  ok: string;
}

/** Flat colours only: no gradients, every corner rounded. */
export const THEMES: Record<ThemeId, Palette> = {
  tavern: {name: 'Таверна', bg: '#1b1613', card: '#2a221d', card2: '#382d25', text: '#f3e9da', muted: '#b3a291', accent: '#e0a046', onAccent: '#201509', mine: '#5a3b2a', onMine: '#fbeedc', line: '#54453a', ok: '#8fbf6b'},
  parchment: {name: 'Пергамент', bg: '#f4f0e7', card: '#fffdf8', card2: '#e9e3d5', text: '#232733', muted: '#5f5d5b', accent: '#31518f', onAccent: '#ffffff', mine: '#31518f', onMine: '#ffffff', line: '#cfc7b6', ok: '#3f8a63'},
  table: {name: 'Игровой стол', bg: '#12291f', card: '#1c3a2d', card2: '#28503f', text: '#eef7f1', muted: '#9fbdae', accent: '#ff7a59', onAccent: '#2a0d05', mine: '#eef7f1', onMine: '#12291f', line: '#3d6a57', ok: '#9be27b'},
};
