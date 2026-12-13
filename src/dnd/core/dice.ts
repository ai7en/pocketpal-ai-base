export type Rng = () => number;

export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;

export const roll = (sides: number, rng: Rng = Math.random): number =>
  Math.floor(rng() * sides) + 1;

/** 4d6, the lowest die is dropped. */
export const rollAbility = (rng: Rng = Math.random): number => {
  const dice = [roll(6, rng), roll(6, rng), roll(6, rng), roll(6, rng)];
  dice.sort((a, b) => a - b);
  return dice[1] + dice[2] + dice[3];
};

/** Validates a number read from a physical die. */
export const parseManualRoll = (input: string, sides: number): number | null => {
  const text = input.trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const value = Number(text);
  return value >= 1 && value <= sides ? value : null;
};
