/**
 * @file 跨功能共享离线二维码生成、带标题卡片导出与游戏截图解码辅助模块（零业务耦合）。
 */
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { detectQrDarkBounds, resampleRegionWithPad } from './qr-preprocess';

/**
 * 将阵容码文本绘制到目标 Canvas 上，用于弹窗预览或一图流二维码贴片。
 * @param canvas 目标画布元素。
 * @param text 待编码的文本（如 #TA# 官方长码）。
 * @param size 输出像素边长，默认 168。
 * @returns 是否成功绘制。
 */
export function drawQrToCanvas(canvas: HTMLCanvasElement, text: string, size = 168): boolean {
  if (!text.trim()) return false;
  try {
    /** qr 使用自动版本号与低纠错以容纳较长 #TA# 载荷。 */
    const qr = qrcode(0, 'L');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const margin = 2;
    const totalModules = count + margin * 2;
    const cellSize = size / totalModules;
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

/**
 * 创建离屏二维码 Canvas，供贴片或无标题 PNG 导出使用。
 * @param text 载荷文本。
 * @param size 边长像素。
 * @returns 绘制完成的离屏 Canvas，失败返回 null。
 */
export function createQrCanvas(text: string, size = 168): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !text.trim()) return null;
  const canvas = document.createElement('canvas');
  return drawQrToCanvas(canvas, text, size) ? canvas : null;
}

/**
 * 生成带清晰白边、阵容标题与来源附注的高清二维码卡片 Canvas，便于本地保存与游戏内扫码。
 * @param text 待编码的 #TA# 官方长码。
 * @param title 阵容标题。
 * @param subtitle 来源说明（如「原稿 #TA# 二维码」）。
 * @param qrSize 二维码核心区域边长，默认 320 像素。
 * @returns 绘制完成的卡片 Canvas，失败返回 null。
 */
export function createTitledQrCanvas(
  text: string,
  title: string,
  subtitle: string,
  qrSize = 320,
): HTMLCanvasElement | null {
  const qrCanvas = createQrCanvas(text, qrSize);
  if (!qrCanvas) return null;
  const pad = 28;
  const headerH = 58;
  const footerH = 34;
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

/**
 * 触发浏览器下载指定 Canvas 为 PNG 图片文件。
 * @param canvas 待导出的画布。
 * @param filename 文件名（含 .png）。
 */
export function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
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
    const scaled = resampleRegionWithPad(
      source,
      { x: 0, y: 0, w: width, h: height },
      width * 2,
      height * 2,
      24,
    );
    const fallback = jsQR(scaled.data, scaled.width, scaled.height, {
      inversionAttempts: 'dontInvert',
    });
    if (fallback?.data?.trim()) return fallback.data.trim();
  }
  return null;
}

const MAX_QR_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
const MAX_QR_RAW_DIMENSION = 16_384;
const MAX_QR_DECODE_DIMENSION = 2048;

/**
 * 从用户上传的 PNG/JPG/WebP 二维码图片文件中解析明文载荷（限 15 MB 并等比缩放到 2048px 内防内存溢出）。
 * @param file 浏览器选择的文件对象。
 * @returns 解析出的二维码文本，未识别时返回 null。
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  if (file.size > MAX_QR_IMAGE_FILE_BYTES) {
    throw new Error('二维码图片文件不能超过 15 MB');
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
    if (rawW > MAX_QR_RAW_DIMENSION || rawH > MAX_QR_RAW_DIMENSION) {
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
