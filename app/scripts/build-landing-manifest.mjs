import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imageDir = path.join(root, 'public/assets/images/landing');
const outputPath = path.join(root, 'generated/landing-manifest.ts');
const categories = ['server', 'resume', 'programming', 'film', 'livestreaming', 'engineering'];
const scriptPath = fileURLToPath(import.meta.url);
const paletteSize = 5;

export function getUpdatedAt() {
  let date = process.env.BUILD_UPDATED_AT?.trim();
  if (!date) {
    try {
      date = execFileSync('git', ['log', '-1', '--format=%cI'], {
        cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      date = '';
    }
  }
  const parsed = date ? new Date(date) : new Date();
  if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid build date: ${date}`);
  return new Intl.DateTimeFormat('en-US', {
    month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(parsed);
}

async function modificationTime(file) {
  try {
    return (await stat(file)).mtimeMs;
  } catch (error) {
    if (error.code === 'ENOENT') return 0;
    throw error;
  }
}

function colorRange(pixels) {
  return [0, 1, 2].map((channel) => {
    let min = 255;
    let max = 0;
    for (const pixel of pixels) {
      min = Math.min(min, pixel[channel]);
      max = Math.max(max, pixel[channel]);
    }
    return max - min;
  });
}

function quantize(data) {
  const pixels = [];
  for (let i = 0; i < data.length; i += 3) {
    pixels.push([data[i], data[i + 1], data[i + 2]]);
  }
  const boxes = [pixels];
  while (boxes.length < paletteSize) {
    let selected = -1;
    let score = -1;
    let axis = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const ranges = colorRange(boxes[i]);
      const channel = ranges.indexOf(Math.max(...ranges));
      const boxScore = ranges[channel] * boxes[i].length;
      if (boxScore > score) {
        selected = i;
        score = boxScore;
        axis = channel;
      }
    }
    if (selected === -1) break;
    const box = boxes.splice(selected, 1)[0];
    box.sort((a, b) => a[axis] - b[axis]);
    const midpoint = Math.floor(box.length / 2);
    boxes.push(box.slice(0, midpoint), box.slice(midpoint));
  }
  const colors = boxes.sort((a, b) => b.length - a.length).map((box) =>
    [0, 1, 2].map((channel) =>
      Math.round(box.reduce((sum, pixel) => sum + pixel[channel], 0) / box.length)),
  );
  while (colors.length < paletteSize) colors.push([...colors[0]]);
  return colors;
}

async function buildImage(filename, scriptMtime, needPalette) {
  const source = path.join(imageDir, filename);
  const sourceMtime = Math.max(await modificationTime(source), scriptMtime);
  const basename = filename.slice(0, -4);
  for (const [format, quality] of [['webp', 82], ['avif', 65]]) {
    const destination = path.join(imageDir, `${basename}.${format}`);
    if (await modificationTime(destination) < sourceMtime) {
      await sharp(source).resize({ width: 550, withoutEnlargement: true })
        [format]({ quality }).toFile(destination);
    }
  }
  if (!needPalette) return null;
  const data = await sharp(source).resize(64, 64, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb').removeAlpha().raw().toBuffer();
  const prefix = `/assets/images/landing/${basename}`;
  return { src: `${prefix}.jpg`, webp: `${prefix}.webp`, avif: `${prefix}.avif`, palette: quantize(data) };
}

async function main() {
  const filenames = await readdir(imageDir);
  const groups = Object.fromEntries(categories.map((category) => [
    category,
    filenames.filter((name) => new RegExp(`^${category}_.*\\.jpg$`).test(name))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
  ]));
  const scriptMtime = await modificationTime(scriptPath);
  const latestInput = Math.max(scriptMtime, ...await Promise.all(
    Object.values(groups).flat().map((name) => modificationTime(path.join(imageDir, name))),
  ));
  const outputMtime = await modificationTime(outputPath);
  const override = process.env.BUILD_UPDATED_AT?.trim();
  const updatedAt = getUpdatedAt();
  let needsManifest = outputMtime < latestInput || outputMtime === 0;
  if (!needsManifest && override) {
    const previous = await readFile(outputPath, 'utf8');
    needsManifest = !previous.includes(`updatedAt: '${updatedAt}'`);
  }
  const entries = {};
  for (const category of categories) {
    entries[category] = [];
    for (const filename of groups[category]) {
      const entry = await buildImage(filename, scriptMtime, needsManifest);
      if (entry) entries[category].push(entry);
    }
  }
  if (!needsManifest) return;
  const lines = categories.map((category) => {
    const assets = entries[category].map((entry) =>
      `    { src: '${entry.src}', webp: '${entry.webp}', avif: '${entry.avif}', palette: ${JSON.stringify(entry.palette)} },`,
    ).join('\n');
    return `    ${category}: [\n${assets}\n    ],`;
  }).join('\n');
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `import type { LandingManifest } from '@/types/hex';\n\nexport const LANDING_MANIFEST: LandingManifest = {\n  updatedAt: '${updatedAt}',\n  categories: {\n${lines}\n  },\n};\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  await main();
}
