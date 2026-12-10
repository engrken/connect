export type WinType = 'row' | 'column' | 'diagonal';

export const BINGO_LINES: Array<{ type: WinType; indices: number[] }> = [
  ...Array.from({ length: 5 }, (_, row) => ({ type: 'row' as const, indices: Array.from({ length: 5 }, (_, col) => row * 5 + col) })),
  ...Array.from({ length: 5 }, (_, col) => ({ type: 'column' as const, indices: Array.from({ length: 5 }, (_, row) => row * 5 + col) })),
  { type: 'diagonal', indices: [0, 6, 12, 18, 24] },
  { type: 'diagonal', indices: [4, 8, 12, 16, 20] }
];

export function getWinType(completedIndices: number[]): WinType | null {
  const marked = new Set([...completedIndices, 12]);
  return BINGO_LINES.find((line) => line.indices.every((index) => marked.has(index)))?.type ?? null;
}

export function validateSquareMark(args: {
  ownCode: string;
  targetCode: string;
  squareIndex: number;
  completedSquares: Record<string, { target_code?: string; free?: boolean }>;
}): { valid: true } | { valid: false; reason: string } {
  const { ownCode, targetCode, squareIndex, completedSquares } = args;
  if (!Number.isInteger(squareIndex) || squareIndex < 0 || squareIndex > 24 || squareIndex === 12) return { valid: false, reason: 'INVALID_SQUARE' };
  if (!/^\d{4}$/.test(targetCode)) return { valid: false, reason: 'INVALID_TARGET_CODE' };
  if (targetCode === ownCode) return { valid: false, reason: 'CANNOT_USE_OWN_CODE' };
  if (completedSquares[String(squareIndex)]) return { valid: false, reason: 'SQUARE_ALREADY_COMPLETED' };
  if (Object.values(completedSquares).some((square) => square.target_code === targetCode)) return { valid: false, reason: 'TARGET_CODE_ALREADY_USED' };
  return { valid: true };
}

export const GLOBAL_PROMPT_SEEDS = [
  'Has visited Boracay','Speaks three or more languages','Plays a musical instrument','Can cook a favorite dish from scratch',
  'Has a pet at home','Has joined a fun run','Enjoys singing karaoke','Has travelled to another country',
  'Can recommend a good book','Has tried scuba diving or snorkeling','Can solve a Rubik’s Cube','Has learned a new skill this year',
  'Prefers mountains to the beach','Has planted a tree','Can draw a cartoon','Has watched the same movie more than three times',
  'Enjoys board games','Has won a raffle or contest','Can whistle a tune','Has gone camping','Has attended a live concert',
  'Knows a dance move','Has helped organize an event','Can name five superhero movies','Enjoys spicy food',
  'Has a collection of something interesting','Can play chess','Has visited five or more provinces','Is an early riser',
  'Prefers tea over coffee','Has baked bread or a cake','Has been on a boat this year','Has tried a food they could not pronounce',
  'Has a hidden talent','Can name all seven days in reverse','Has volunteered for a community activity',
  'Enjoys public speaking','Has taken a sunrise photo','Has a favorite comfort food','Can recommend a local tourist spot',
  'Has attended a workshop this year','Has completed a puzzle with 500+ pieces','Can speak a local dialect','Has a memorable travel story',
  'Has tried a new hobby recently'
] as const;
