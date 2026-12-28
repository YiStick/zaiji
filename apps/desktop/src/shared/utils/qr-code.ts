/** @file 跨功能共享离线二维码生成、带标题卡片导出与游戏截图解码辅助模块（零业务耦合）。 */
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import {
  detectQrDarkBounds,
  isRasterQrImageBytes,
  readQrImageMagicHeader,
  resampleRegionWithPad,
} from './qr-preprocess';

/** 将阵容码文本绘制到目标 Canvas 上（默认 168px）。@param canvas 目标画布。@param text 待编码文本。@param size 边长。@returns 是否成功。 */
export function drawQrToCanvas(canvas: HTMLCanvasElement, text: string, size = 168): boolean {
  if (!text.trim()) return false;
  try {
    const qr = qrcode(0, 'L');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const margin = 2;
    const cellSize = size / (count + margin * 2);
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#181225';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) {
          ctx.fillRect(
            Math.floor((col + margin) * cellSize),
            Math.floor((row + margin) * cellSize),
            Math.ceil(cellSize),
            Math.ceil(cellSize),
          );
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** 创建离屏二维码 Canvas，供贴片或无标题 PNG 导出使用。@param text 载荷文本。@param size 边长像素。@returns 离屏 Canvas 或 null。 */
export function createQrCanvas(text: string, size = 168): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !text.trim()) return null;
  const canvas = document.createElement('canvas');
  return drawQrToCanvas(canvas, text, size) ? canvas : null;
}

/** 生成带白边、阵容标题与来源附注的高清二维码卡片 Canvas。@param text #TA# 长码。@param title 标题。@param subtitle 附注。@param qrSize 核心边长。@returns Canvas 或 null。 */
export function createTitledQrCanvas(
  text: string,
  title: string,
  subtitle: string,
  qrSize = 320,
): HTMLCanvasElement | null {
  const qrCanvas = createQrCanvas(text, qrSize);
  if (!qrCanvas) return null;
  const [pad, headerH, footerH] = [28, 58, 34];
  const canvas = document.createElement('canvas');
  canvas.width = qrSize + pad * 2;
  canvas.height = headerH + qrSize + footerH + pad;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#2c243e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 18px "Microsoft YaHei", system-ui, sans-serif';
  const safeTitle = title.trim() || '阴阳师阵容二维码';
  ctx.fillText(safeTitle.slice(0, 24), canvas.width / 2, 32, canvas.width - pad * 2);
  ctx.drawImage(qrCanvas, pad, headerH, qrSize, qrSize);
  ctx.fillStyle = '#665b73';
  ctx.font = '400 13px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, headerH + qrSize + 20, canvas.width - pad * 2);
  return canvas;
}

/** 触发浏览器下载指定 Canvas 为 PNG 图片文件。@param canvas 待导出画布。@param filename 文件名。 */
export function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}

/**
 * 从 RGBA 像素缓冲区多轮识别二维码明文：优先直接解码，失败时自动定位白框并双线性正方缩放重试。
 * @param data RGBA 像素数组。
 * @param width 图像宽度。
 * @param height 图像高度。
 * @returns 解析出的二维码文本，未识别时返回 null。
 */
export function decodeQrFromRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  if (width <= 0 || height <= 0) return null;
  const direct = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
  if (direct?.data?.trim()) return direct.data.trim();
  const source = { data, width, height };
  const bounds = detectQrDarkBounds(source);
  if (bounds) {
    for (const targetSize of [380, 520]) {
      const candidate = resampleRegionWithPad(source, bounds, targetSize, targetSize, 32);
      const decoded = jsQR(candidate.data, candidate.width, candidate.height, {
        inversionAttempts: 'dontInvert',
      });
      if (decoded?.data?.trim()) return decoded.data.trim();
    }
  }
  if (width <= 480 && height <= 480) {
    const fullRect = { x: 0, y: 0, w: width, h: height };
    const scaled = resampleRegionWithPad(source, fullRect, width * 2, height * 2, 24);
    const fallback = jsQR(scaled.data, scaled.width, scaled.height, {
      inversionAttempts: 'dontInvert',
    });
    if (fallback?.data?.trim()) return fallback.data.trim();
  }
  return null;
}

/** 单文件最大字节上限（15 MB）。 */
const MAX_QR_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
/** 单边最大像素上限。 */
const MAX_QR_RAW_DIMENSION = 16_384;
/** 原始图像总像素面积上限（3600 万像素：放行 8K 7680×4320 与 32:9 双 4K 超宽截图，拦截 16384×16384 解压内存炸弹）。 */
const MAX_QR_RAW_PIXELS = 36_000_000;
/** 解码画布最大缩放边长。 */
const MAX_QR_DECODE_DIMENSION = 2048;

/**
 * 从用户上传的光栅二维码图片解析明文（强验光栅魔数禁 SVG、限 15 MB 与 3600 万总像素防内存炸弹）。
 * @param file 浏览器选择的文件对象。
 * @returns 解析出的二维码文本，未识别时返回 null。
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  if (file.size <= 0) throw new Error('二维码图片文件为空');
  if (file.size > MAX_QR_IMAGE_FILE_BYTES) throw new Error('二维码图片文件不能超过 15 MB');
  const mime = file.type.trim().toLowerCase();
  const header = await readQrImageMagicHeader(file);
  if (mime.includes('svg') || !isRasterQrImageBytes(header)) {
    throw new Error('仅支持 PNG、JPG、WebP、GIF 或 BMP 光栅二维码图片');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('图片读取失败'));
      element.src = objectUrl;
    });
    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    if (rawW <= 0 || rawH <= 0) return null;
    if (
      rawW > MAX_QR_RAW_DIMENSION ||
      rawH > MAX_QR_RAW_DIMENSION ||
      rawW * rawH > MAX_QR_RAW_PIXELS
    ) {
      throw new Error('二维码图片分辨率超出安全上限');
    }
    const scale = Math.min(1, MAX_QR_DECODE_DIMENSION / Math.max(rawW, rawH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rawW * scale));
    canvas.height = Math.max(1, Math.round(rawH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return decodeQrFromRgba(imageData.data, imageData.width, imageData.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
