/**
 * كودك TIFF عبر UTIF (بلا Canvas في مسار الفك) — المرحلة 1
 * الفك نقي ويعمل في Node؛ الترميز يأخذ RGBA ويعيد ملف TIFF غير مضغوط.
 */
import * as UTIF from 'utif';
import type { RawImage } from './bmpCodec';

/** فك أول إطار من ملف TIFF إلى RGBA */
export function decodeTiff(bytes: Uint8Array): RawImage {
  const ifds = UTIF.decode(bytes);
  if (!ifds || ifds.length === 0) throw new Error('decodeTiff: لا توجد صور داخل ملف TIFF');
  const ifd = ifds[0];
  UTIF.decodeImage(bytes, ifd);
  const rgba = UTIF.toRGBA8(ifd);
  const width = ifd.width as number;
  const height = ifd.height as number;
  if (!width || !height) throw new Error('decodeTiff: أبعاد TIFF غير مقروءة');
  return { width, height, rgba: new Uint8Array(rgba) };
}

/** ترميز صورة RGBA إلى TIFF (LZW عبر UTIF) */
export function encodeTiff(image: RawImage): Uint8Array {
  return new Uint8Array(UTIF.encodeImage(image.rgba, image.width, image.height));
}
