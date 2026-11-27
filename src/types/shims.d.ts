/* إعلانات الأنواع للمكتبات بدون تعريفات TypeScript مدمجة */

declare module 'utif' {
  export interface IFD {
    width: number;
    height: number;
    [key: string]: unknown;
  }
  /** فك ملف TIFF إلى مصفوفة IFD */
  export function decode(buffer: ArrayBuffer | Uint8Array): IFD[];
  /** فك بيانات صورة IFD واحدة (نقطة الالتقاء بعد decode) */
  export function decodeImage(data: ArrayBuffer | Uint8Array, ifd: IFD): void;
  /** تحويل IFD المفكوكة إلى بايتات RGBA */
  export function toRGBA8(ifd: IFD): Uint8Array;
  /** ترميز صورة RGBA إلى ملف TIFF */
  export function encodeImage(rgba: Uint8Array | ArrayBuffer, w: number, h: number): ArrayBuffer;
}

declare module 'gifenc' {
  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options: { palette: number[][]; [key: string]: unknown },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
  }
  export function GIFEncoder(opts?: { auto?: boolean; initialCapacity?: number }): GifEncoderInstance;
  export function quantize(rgba: Uint8Array, maxColors: number, opts?: Record<string, unknown>): number[][];
  export function applyPalette(rgba: Uint8Array, palette: number[][], format?: string): Uint8Array;
}
