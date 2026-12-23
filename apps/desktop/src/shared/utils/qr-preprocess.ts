/**
 * @file 游戏截图二维码图像预处理：定位亮色二维码框并执行双线性等比缩放与静音区补白，提升高密度截图识别率。
 */

/** RGBA 图像缓冲区与尺寸。 */
export interface RgbaImage {
  /** RGBA 像素数组、宽度与高度。 */
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** 计算像素亮度值（0~255）。@param data RGBA 缓冲区。@param offset 像素起始偏移。@returns 灰度亮度。 */
function pixelLuma(data: Uint8ClampedArray, offset: number): number {
  return 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
}

/** 读取边界钳制后的像素灰度。@param img 源图像。@param x 横坐标。@param y 纵坐标。@returns 灰度值。 */
function sampleGray(img: RgbaImage, x: number, y: number): number {
  const cx = Math.max(0, Math.min(img.width - 1, x));
  const cy = Math.max(0, Math.min(img.height - 1, y));
  return pixelLuma(img.data, (cy * img.width + cx) * 4);
}

/** 双线性插值采样指定浮点坐标灰度。@param img 源图像。@param x 浮点横坐标。@param y 浮点纵坐标。@returns 插值灰度。 */
function sampleBilinearGray(img: RgbaImage, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  return (
    (1 - fx) * (1 - fy) * sampleGray(img, x0, y0) +
    fx * (1 - fy) * sampleGray(img, x0 + 1, y0) +
    (1 - fx) * fy * sampleGray(img, x0, y0 + 1) +
    fx * fy * sampleGray(img, x0 + 1, y0 + 1)
  );
}

/**
 * 定位游戏截图中的亮色二维码卡片及其内部深色二维码外接矩形。
 * @param img 原始截图 RGBA 图像。
 * @returns 深色二维码边界，未检测到有效区域时返回 null。
 */
export function detectQrDarkBounds(
  img: RgbaImage,
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null {
  const { data, width, height } = img;
  if (width < 40 || height < 40) return null;
  const rowBright = new Int32Array(height);
  const colBright = new Int32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] > 210 && data[i + 1] > 210 && data[i + 2] > 210) {
        rowBright[y]++;
        colBright[x]++;
      }
    }
  }
  let top = 0;
  let bottom = height - 1;
  let left = 0;
  let right = width - 1;
  while (top < height && rowBright[top] < width * 0.25) top++;
  while (bottom > top && rowBright[bottom] < width * 0.25) bottom--;
  while (left < width && colBright[left] < height * 0.2) left++;
  while (right > left && colBright[right] < height * 0.2) right--;
  if (right - left < 30 || bottom - top < 30) return null;
  let minX = right;
  let maxX = left;
  let minY = bottom;
  let maxY = top;
  for (let y = top + 1; y < bottom; y++) {
    for (let x = left + 1; x < right; x++) {
      if (pixelLuma(data, (y * width + x) * 4) < 160) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  return w >= 24 && h >= 24 ? { x: minX, y: minY, w, h } : null;
}

/**
 * 将指定源矩形双线性重采样为目标尺寸并填充白色静音区边框。
 * @param img 源图像。
 * @param rect 裁切区域。
 * @param dstW 目标内容宽度。
 * @param dstH 目标内容高度。
 * @param pad 四周白边像素数。
 * @returns 重采样后的 RGBA 图像。
 */
export function resampleRegionWithPad(
  img: RgbaImage,
  rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  dstW: number,
  dstH: number,
  pad = 32,
): RgbaImage {
  const totalW = dstW + pad * 2;
  const totalH = dstH + pad * 2;
  const out = new Uint8ClampedArray(totalW * totalH * 4);
  out.fill(255);
  for (let dy = 0; dy < dstH; dy++) {
    const sy = rect.y + ((dy + 0.5) * rect.h) / dstH - 0.5;
    for (let dx = 0; dx < dstW; dx++) {
      const sx = rect.x + ((dx + 0.5) * rect.w) / dstW - 0.5;
      const g = Math.round(sampleBilinearGray(img, sx, sy));
      const di = ((dy + pad) * totalW + (dx + pad)) * 4;
      out[di] = g;
      out[di + 1] = g;
      out[di + 2] = g;
      out[di + 3] = 255;
    }
  }
  return { data: out, width: totalW, height: totalH };
}
