/**
 * ترميز GIF ثابت (إطار واحد) عبر gifenc مع تكميل لوحة ألوان — المرحلة 1
 */
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import type { RawImage } from './bmpCodec';

/** ترميز صورة RGBA إلى GIF ثابت (حتى 256 لوناً) */
export function encodeGif(image: RawImage, maxColors = 256): Uint8Array {
  const { width, height, rgba } = image;
  const palette = quantize(rgba, maxColors);
  const index = applyPalette(rgba, palette);
  const encoder = GIFEncoder();
  // gifenc: الإطار يأخذ الخيارات ككائن { palette }
  encoder.writeFrame(index, width, height, { palette });
  encoder.finish();
  return encoder.bytes();
}
