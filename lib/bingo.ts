export const PROMPTS = [
  "Has visited 5 or more provinces",
  "Can speak more than one language",
  "Plays a musical instrument",
  "Loves spicy food",
  "Has a pet at home",
  "Can whistle a tune",
  "Has the same birth month as you",
  "Prefers tea over coffee",
  "Has joined a fun run",
  "Can name 5 superhero movies",
  "Has learned a new hobby this year",
  "Enjoys singing karaoke",
  "Has a memorable travel story",
  "Can cook a dish from scratch",
  "Has met someone famous",
  "Loves board games",
  "Can do a card trick",
  "Has watched a series twice",
  "Is an early riser",
  "Has a hidden talent",
  "Has planted a tree",
  "Can recommend a great book",
  "Has won a raffle or contest",
  "Knows a dance move",
  "Has gone camping",
  "Can solve a Rubik's Cube",
  "Has a nickname with a story",
  "Enjoys public speaking",
  "Has been on a boat this year",
  "Can draw a cartoon",
  "Has learned something from YouTube",
  "Prefers mountains to the beach",
  "Has a collection",
  "Can name all 7 days in reverse",
  "Has helped organize an event",
  "Has a favorite comfort food"
] as const;

export const BINGO_LINES = [
  [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19], [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20], [1, 6, 11, 16, 21], [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23], [4, 9, 14, 19, 24],
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20]
] as const;

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createBingoCard(): string[] {
  const prompts = shuffle(PROMPTS).slice(0, 24);
  return [...prompts.slice(0, 12), "FREE SPACE", ...prompts.slice(12)];
}

export function hasBingo(marks: readonly number[]): boolean {
  const marked = new Set(marks);
  return BINGO_LINES.some((line) => line.every((index) => marked.has(index)));
}
