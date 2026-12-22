export const CELL_SIZE = 90;
export const COLUMNS = 4;
const ROWS = 3;
export const WIDTH = COLUMNS * CELL_SIZE;
export const HEIGHT = ROWS * CELL_SIZE;
const CELL_COUNT = COLUMNS * ROWS;
const BROKEN_CELL = 6;
const SEED = 7;
const RANDOM_MULTIPLIER = 16807;
const RANDOM_MODULUS = 2147483647;
const MARGIN = 6;
const SEARCH_SIZE = CELL_SIZE - 2 * MARGIN;
const CENTER = CELL_SIZE / 2;
const MIN_OPENING_PIXELS = 700;
const RADIUS_BASE = 23;
const RADIUS_VARIATION = 5;
const CENTER_VARIATION = 6;
const DARK_LEVEL = 20;
const CONTRAST = 190;
const EDGE_POSITION = 1.12;
const EDGE_SHARPNESS = 7;
const BROKEN_WALL_HALF_WIDTH = 9;
const BROKEN_WALL_LEVEL = 55;
const NOISE_RANGE = 46;
const SEED_RADIUS = 4;

type CellResult = 'good' | 'flagged' | 'missed';

export function generatePattern(): Float32Array {
  let seed = SEED;
  const random = () => {
    seed = (seed * RANDOM_MULTIPLIER) % RANDOM_MODULUS;
    return seed / RANDOM_MODULUS;
  };
  const cells = Array.from({ length: CELL_COUNT }, () => ({
    rx: RADIUS_BASE + random() * RADIUS_VARIATION, ry: RADIUS_BASE + random() * RADIUS_VARIATION,
    dx: (random() - 0.5) * CENTER_VARIATION, dy: (random() - 0.5) * CENTER_VARIATION,
  }));
  const image = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const column = Math.floor(x / CELL_SIZE);
      const row = Math.floor(y / CELL_SIZE);
      const cell = cells[row * COLUMNS + column];
      const u = (x % CELL_SIZE - CENTER - cell.dx) / cell.rx;
      const v = (y % CELL_SIZE - CENTER - cell.dy) / cell.ry;
      const distance = Math.pow(u ** 4 + v ** 4, 0.25);
      let gray = DARK_LEVEL + CONTRAST / (1 + Math.exp(-(distance - EDGE_POSITION) * EDGE_SHARPNESS));
      if (row * COLUMNS + column === BROKEN_CELL && x % CELL_SIZE > CENTER && Math.abs(y % CELL_SIZE - CENTER) < BROKEN_WALL_HALF_WIDTH) gray = Math.min(gray, BROKEN_WALL_LEVEL);
      image[y * WIDTH + x] = Math.max(0, Math.min(255, gray + (random() - 0.5) * NOISE_RANGE));
    }
  }
  return image;
}

function judgeCell(image: Float32Array, threshold: number, cellIndex: number): CellResult {
  const column = cellIndex % COLUMNS;
  const row = Math.floor(cellIndex / COLUMNS);
  const seen = new Uint8Array(SEARCH_SIZE * SEARCH_SIZE);
  const stack: [number, number][] = [];
  for (let x = -SEED_RADIUS; x <= SEED_RADIUS; x++) {
    for (let y = -SEED_RADIUS; y <= SEED_RADIUS; y++) stack.push([CENTER - MARGIN + x, CENTER - MARGIN + y]);
  }
  let count = 0;
  let touchesBorder = false;
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= SEARCH_SIZE || y >= SEARCH_SIZE) {
      touchesBorder = true;
      continue;
    }
    const index = y * SEARCH_SIZE + x;
    if (seen[index]) continue;
    seen[index] = 1;
    if (image[(row * CELL_SIZE + MARGIN + y) * WIDTH + column * CELL_SIZE + MARGIN + x] >= threshold) continue;
    count++;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return count < MIN_OPENING_PIXELS ? 'missed' : touchesBorder ? 'flagged' : 'good';
}

export function judgePattern(image: Float32Array, threshold: number): CellResult[] {
  return Array.from({ length: CELL_COUNT }, (_, index) => judgeCell(image, threshold, index));
}

export function resultMessage(results: CellResult[]): string {
  const missed = results.filter(result => result === 'missed').length;
  const flagged = results.filter(result => result === 'flagged').length;
  if (missed) return `Too low: it can't find ${missed} of the ${CELL_COUNT} openings.`;
  if (!flagged) return 'Too low: it misses the broken wall.';
  if (flagged === 1 && results[BROKEN_CELL] === 'flagged') return 'About right: it only flags the broken cell.';
  return `Too high: it flags ${flagged} cells, but only one is broken.`;
}
