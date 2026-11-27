/**
 * كودك BMP نقي (بلا Canvas): ترميز/فك 24 بت و 32 بت BI_RGB + لوحة 8 بت — المرحلة 1
 * قابل للتشغيل والاختبار في Node مباشرة.
 */

export interface RawImage {
  width: number;
  height: number;
  /** بايتات RGBA بسطر من الأعلى إلى الأسفل */
  rgba: Uint8Array;
}

const FILE_HEADER_SIZE = 14;
const INFO_HEADER_SIZE = 40;

/** ترميز صورة RGBA إلى BMP 24 بت (BGR من الأسفل للأعلى بمحاذاة 4 بايتات) */
export function encodeBmp(image: RawImage): Uint8Array {
  const { width, height, rgba } = image;
  if (width <= 0 || height <= 0) throw new Error('encodeBmp: أبعاد صورة غير صالحة');
  const rowBytesUnpadded = width * 3;
  const padding = (4 - (rowBytesUnpackedMod4(rowBytesUnpadded))) % 4;
  const rowStride = rowBytesUnpadded + padding;
  const pixelArraySize = rowStride * height;
  const totalSize = FILE_HEADER_SIZE + INFO_HEADER_SIZE + pixelArraySize;

  const buffer = new Uint8Array(totalSize);
  const view = new DataView(buffer.buffer);

  // BITMAPFILEHEADER
  buffer[0] = 0x42; // 'B'
  buffer[1] = 0x4d; // 'M'
  view.setUint32(2, totalSize, true);
  view.setUint32(6, 0, true); // reserved
  view.setUint32(10, FILE_HEADER_SIZE + INFO_HEADER_SIZE, true); // pixel offset
  // BITMAPINFOHEADER
  view.setUint32(14, INFO_HEADER_SIZE, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // موجب = الصف الأول أسفل الصورة
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bits per pixel
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // دقة الطباعة أفقي
  view.setInt32(42, 2835, true); // دقة الطباعة عمودي
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  // كتابة البكسلات من الأسفل للأعلى مع إهمال قناة ألفا
  let offset = FILE_HEADER_SIZE + INFO_HEADER_SIZE;
  for (let y = height - 1; y >= 0; y--) {
    let px = y * width * 4;
    for (let x = 0; x < width; x++) {
      buffer[offset++] = rgba[px + 2]; // B
      buffer[offset++] = rgba[px + 1]; // G
      buffer[offset++] = rgba[px]; // R
      px += 4;
    }
    offset += padding;
  }
  return buffer;
}

function rowBytesUnpackedMod4(rowBytes: number): number {
  return rowBytes % 4;
}

/** فك BMP 24/32 بت غير مضغوط أو 8 بت بلوحة ألوان إلى RGBA */
export function decodeBmp(bytes: Uint8Array): RawImage {
  if (bytes.length < FILE_HEADER_SIZE + INFO_HEADER_SIZE || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    throw new Error('decodeBmp: الترويسة لا تطابق ملف BMP');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixelOffset = view.getUint32(10, true);
  const headerSize = view.getUint32(14, true);
  if (headerSize < 12) throw new Error('decodeBmp: حجم ترويسة المعلومات غير مدعوم');
  // قالب OS/2 (12 بايتاً) يستخدم int16 للأبعاد
  const os21X = headerSize === 12;
  const width = os21X ? view.getInt16(18, true) : view.getInt32(18, true);
  const rawHeight = os21X ? view.getInt16(20, true) : view.getInt32(22, true);
  const bpp = os21X ? view.getUint16(24, true) : view.getUint16(28, true);
  const compression = os21X ? 0 : view.getUint32(30, true);
  if (width <= 0 || rawHeight === 0) throw new Error('decodeBmp: أبعاد غير صالحة');
  const bottomUp = rawHeight > 0;
  const height = Math.abs(rawHeight);
  if (compression !== 0 && !(compression === 3 && (bpp === 32 || bpp === 24))) {
    throw new Error(`decodeBmp: ضغط BMP ${compression} غير مدعوم (يدعم BI_RGB فقط)`);
  }

  // لوحة الألوان لصيغة 8 بت (أو أقل)
  let palette: Uint8Array | null = null;
  if (bpp <= 8) {
    const paletteOffset = FILE_HEADER_SIZE + headerSize;
    const paletteSize = pixelOffset - paletteOffset;
    palette = bytes.subarray(paletteOffset, paletteOffset + paletteSize);
  }

  const rowSize = Math.floor(((bpp * width + 31) / 32)) * 4;
  const rgba = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    // bottomUp: الصف الأول في الملف أسفل الصورة
    const fileRow = bottomUp ? height - 1 - row : row;
    let src = pixelOffset + fileRow * rowSize;
    let dst = row * width * 4;
    for (let x = 0; x < width; x++) {
      if (bpp === 24 || bpp === 32) {
        const b = bytes[src++];
        const g = bytes[src++];
        const r = bytes[src++];
        if (bpp === 32) src++; // ألفا مهملة (BI_RGB)
        rgba[dst++] = r;
        rgba[dst++] = g;
        rgba[dst++] = b;
        rgba[dst++] = 255;
      } else if (bpp === 8) {
        const index = bytes[src++];
        const entry = index * 4;
        rgba[dst++] = palette ? palette[entry + 2] : 0;
        rgba[dst++] = palette ? palette[entry + 1] : 0;
        rgba[dst++] = palette ? palette[entry] : 0;
        rgba[dst++] = 255;
      } else {
        throw new Error(`decodeBmp: عمق ${bpp} بت غير مدعوم (يدعم 8/24/32)`);
      }
    }
  }
  return { width, height, rgba };
}
