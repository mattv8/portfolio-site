import { relativeLuminance } from '@/lib/hex-math';
import type { RGBTuple } from '@/types/hex';

export type BadgeVariant = 'light' | 'dark';
export interface Rgba { r: number; g: number; b: number; a: number }
export type LayerColor = Rgba | 'video' | 'unknown';

/** #bgvideo is blurred and 20%-saturated; reading its pixels each frame would be costly. */
export const VIDEO_BACKDROP_RGB: RGBTuple = [40, 40, 40];
const PAGE_BACKDROP_RGB: RGBTuple = [0, 0, 0];
/** Dead-band around the WCAG black/white crossover (L ≈ 0.179) so surface edges don't flicker. */
export const LIGHT_BELOW = 0.13;
export const DARK_ABOVE = 0.23;
/** WCAG adds this to both luminances in a contrast ratio. */
const CONTRAST_OFFSET = 0.05;

export function parseCssColor(value: string): Rgba | null {
  const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value.trim());
  if (!match) return null;
  const alpha = match[4];
  const a = alpha === undefined ? 1 : alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a };
}

function compositeOver(top: Rgba, bottom: RGBTuple): RGBTuple {
  return [top.r, top.g, top.b].map((channel, i) => Math.round(channel * top.a + bottom[i] * (1 - top.a))) as RGBTuple;
}

/** Layers are topmost first. Returns null when an image-only layer hides the true color. */
export function resolveBackdrop(layers: readonly LayerColor[]): RGBTuple | null {
  const translucent: Rgba[] = [];
  let base = PAGE_BACKDROP_RGB;
  for (const layer of layers) {
    if (layer === 'unknown') return null;
    if (layer === 'video') { base = VIDEO_BACKDROP_RGB; break; }
    if (layer.a >= 1) { base = [layer.r, layer.g, layer.b]; break; }
    if (layer.a > 0) translucent.push(layer);
  }
  return translucent.reduceRight<RGBTuple>((under, layer) => compositeOver(layer, under), base);
}

export function nextVariant(current: BadgeVariant, luminance: number): BadgeVariant {
  if (luminance < LIGHT_BELOW) return 'light';
  if (luminance > DARK_ABOVE) return 'dark';
  return current;
}

export function variantForSamples(current: BadgeVariant, samples: readonly (RGBTuple | null)[]): BadgeVariant {
  const known = samples.filter((sample): sample is RGBTuple => sample !== null);
  if (!known.length) return current;
  // Contrast is a ratio, so it averages in log space. A plain mean lets a few bright samples outweigh a mostly dark backdrop.
  const meanLog = known.reduce((sum, sample) => sum + Math.log(relativeLuminance(sample) + CONTRAST_OFFSET), 0) / known.length;
  return nextVariant(current, Math.exp(meanLog) - CONTRAST_OFFSET);
}
