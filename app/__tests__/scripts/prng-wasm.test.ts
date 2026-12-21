import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface PrngExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  getBinsPtr(): number;
  computeSeededPrngBins(seed: number, count: number): number;
  computeSplitMix32Bins(seed: number, count: number): number;
}

function seededPRNG(seed: number): () => number {
  let t = Math.floor(seed * 0x12BFFFFFED4) + 0x6D2B79F5;
  return () => {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return t ^ (t >>> 14);
  };
}

function splitmix32(seed: number): () => number {
  return () => {
    seed = (seed + 0x9e3779b9) | 0;
    let t = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return t ^ (t >>> 15);
  };
}

function jsBins(seed: number, count: number, generator: (seed: number) => () => number) {
  const bins = new Uint32Array(256);
  for (let i = 0; i < count; i++) bins[generator(seed + i)() & 255]++;
  const expected = count / 256;
  let chiSquare = 0;
  if (count) for (const bin of bins) chiSquare += (bin - expected) ** 2 / expected;
  return { bins, chiSquare };
}

describe('PRNG WebAssembly', () => {
  let wasm: PrngExports;
  beforeAll(async () => {
    const bytes = readFileSync(join(process.cwd(), 'public/wasm/prng-stats.wasm'));
    const result = await WebAssembly.instantiate(bytes);
    wasm = result.instance.exports as PrngExports;
  });

  test.each([
    ['seededPRNG', seededPRNG, 'computeSeededPrngBins'],
    ['splitmix32', splitmix32, 'computeSplitMix32Bins'],
  ] as const)('%s matches legacy JS for default seeds and boundaries', (_name, generator, method) => {
    const compute = wasm[method];
    for (const [seed, count] of [[42, 100000], [42.5, 100], [-0.5, 100], [1e15, 100], [6991, 1], [0, 1], [-42, 1], [0x1234, 1], [42, 0]]) {
      const expected = jsBins(seed, count, generator);
      const chiSquare = compute(seed, count);
      const bins = new Uint32Array(wasm.memory.buffer, wasm.getBinsPtr(), 256).slice();
      expect(bins).toEqual(expected.bins);
      expect(Math.abs(chiSquare - expected.chiSquare)).toBeLessThanOrEqual(1e-9);
    }
    for (let seed = 42; seed <= 100041; seed++) {
      compute(seed, 1);
      const bins = new Uint32Array(wasm.memory.buffer, wasm.getBinsPtr(), 256);
      const expectedBin = generator(seed)() & 255;
      if (bins[expectedBin] !== 1) throw new Error(`Mismatch at seed ${seed}`);
    }
  });

  test('page includes all bins, inclusive range and JS fallback', () => {
    const html = readFileSync(join(process.cwd(), 'public/pub/prng-tests.html'), 'utf8');
    expect(html).toContain('labels: Array.from({ length: 256 }');
    expect(html).not.toContain('length: 255');
    expect(html).toContain('seedStart + numTests - 1');
    expect(html).toContain('JS fallback');
    expect(html).toContain('computeFallback');
  });
});
