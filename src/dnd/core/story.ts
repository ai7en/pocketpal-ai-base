const CHUNK = 900;

/** Splits an adventure into chunks on paragraph and sentence borders. */
export const chunkStory = (text: string, size: number = CHUNK): string[] => {
  const clean = text
    .replace(/\r/g, '')
    .replace(/-\n(?=[а-яёa-z])/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  const parts = clean.split(/\n{2,}|(?<=[.!?…])\s+/).filter(p => p.trim());
  const chunks: string[] = [];
  let current = '';
  for (let part of parts) {
    while (part.length > size) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(part.slice(0, size));
      part = part.slice(size);
    }
    if (current && current.length + part.length + 1 > size) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current} ${part.trim()}` : part.trim();
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
};

/** Words cut to five letters: a cheap stand-in for Russian stemming. */
export const stems = (text: string): string[] =>
  (text.toLowerCase().replace(/ё/g, 'е').match(/[а-яa-z]{3,}/g) ?? []).map(w => w.slice(0, 5));

/**
 * Picks the chunk that fits the query best. Rare words weigh more, and chunks
 * next to the current one get a small advantage so the plot moves in order.
 */
export const findChunk = (chunks: string[], query: string, current: number): number => {
  if (chunks.length === 0) {
    return 0;
  }
  const sets = chunks.map(c => new Set(stems(c)));
  const words = [...new Set(stems(query))];
  const weights = words.map(w => {
    const found = sets.filter(s => s.has(w)).length;
    return found === 0 ? 0 : Math.log(1 + chunks.length / found);
  });
  let best = Math.min(current, chunks.length - 1);
  let bestScore = 0;
  sets.forEach((set, i) => {
    let score = words.reduce((sum, w, k) => sum + (set.has(w) ? weights[k] : 0), 0);
    if (i === current || i === current + 1) {
      score *= 1.4;
    }
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
};
