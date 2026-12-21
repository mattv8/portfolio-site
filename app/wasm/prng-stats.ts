const BINS = new StaticArray<u32>(256);

function wrapLarge(x: f64): i32 {
  let n = Math.trunc(x) % 4294967296.0;
  if (n < 0.0) n += 4294967296.0;
  if (n >= 2147483648.0) n -= 4294967296.0;
  return i32(n);
}

// @ts-ignore: AssemblyScript decorator
@inline
function jsToInt32(x: f64): i32 {
  if (Math.abs(x) < 9223372036854775807.0) return i32(i64(x));
  if (!isFinite(x)) return 0;
  return wrapLarge(x);
}

function resetBins(): void {
  for (let i = 0; i < 256; i++) unchecked(BINS[i] = 0);
}

function chiSquare(count: u32): f64 {
  if (count == 0) return 0.0;
  const expected = f64(count) / 256.0;
  let result = 0.0;
  for (let i = 0; i < 256; i++) {
    const difference = f64(unchecked(BINS[i])) - expected;
    result += difference * difference / expected;
  }
  return result;
}

export function getBinsPtr(): usize { return changetype<usize>(BINS); }

export function computeSeededPrngBins(seedStart: f64, count: u32): f64 {
  resetBins();
  for (let i: u32 = 0; i < count; i++) {
    const seed = seedStart + f64(i);
    let t: i32 = jsToInt32(Math.floor(seed * 1288490188500.0) + 1831565813.0);
    t = i32.mul(t ^ (t >>> 15), t | 1);
    t = t ^ (t + i32.mul(t ^ (t >>> 7), t | 61));
    const val: u32 = u32((t ^ (t >>> 14)) & 0xFF);
    unchecked(BINS[val] = BINS[val] + 1);
  }
  return chiSquare(count);
}

export function computeSplitMix32Bins(seedStart: f64, count: u32): f64 {
  resetBins();
  for (let i: u32 = 0; i < count; i++) {
    let s: i32 = jsToInt32(seedStart + f64(i) + 2654435769.0);
    let t: i32 = i32.mul(s ^ (s >>> 16), 0x21f0aaad);
    t = i32.mul(t ^ (t >>> 15), 0x735a2d97);
    const val: u32 = u32((t ^ (t >>> 15)) & 0xFF);
    unchecked(BINS[val] = BINS[val] + 1);
  }
  return chiSquare(count);
}
