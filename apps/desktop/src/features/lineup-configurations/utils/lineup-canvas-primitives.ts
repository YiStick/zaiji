/**
 * @file Canvas 2D 一图流基础绘图原语、三套主题导出色板与逻辑图片异步加载器。
 */
import { publishedImages } from '../../../shared/images/published-images';

/** 导出画布单套主题色板定义。 */
export interface ExportPalette {
  /** 画布底色、卡片表面、边框、主强调色、主文字、次文字及淡色高光。 */
  readonly bg: string;
  readonly card: string;
  readonly border: string;
  readonly main: string;
  readonly ink: string;
  readonly muted: string;
  readonly wash: string;
}

/** 三套崽记主题对应的导出画布色板。 */
const THEME_PALETTES: Readonly<Record<string, ExportPalette>> = {
  dream: {
    bg: '#f6e9f1',
    card: '#fbfaff',
    border: '#c7bfd6',
    main: '#bd1658',
    ink: '#2c243e',
    muted: '#665b73',
    wash: '#e6edf8',
  },
  phoenix: {
    bg: '#ead6b4',
    card: '#fffaf0',
    border: '#cfa975',
    main: '#ab4b23',
    ink: '#4f3520',
    muted: '#7d6247',
    wash: '#ffdec5',
  },
  fox: {
    bg: '#d1e3e3',
    card: '#f5fffd',
    border: '#96b9bd',
    main: '#286c98',
    ink: '#243f48',
    muted: '#536d73',
    wash: '#cdeef2',
  },
};

/** 按主题编号解析导出色板，未知主题回退至笼梦绯影。@param theme 主题名。@returns 色板对象。 */
export function resolveExportPalette(theme: string): ExportPalette {
  return THEME_PALETTES[theme] ?? THEME_PALETTES.dream;
}

/** 异步加载并解析逻辑图片路径，取消或失败时即时返回 null。@param logicalSrc 逻辑路径。@param signal 可选取消信号。@returns 图片或 null。 */
export async function loadLogicalImage(
  logicalSrc: string | null,
  signal?: AbortSignal,
): Promise<HTMLImageElement | null> {
  if (!logicalSrc || typeof Image === 'undefined' || signal?.aborted) return null;
  try {
    const resolved = await publishedImages.resolve(logicalSrc);
    if (signal?.aborted) return null;
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      const finish = (value: HTMLImageElement | null): void => {
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      };
      const onAbort = (): void => {
        img.onload = null;
        img.onerror = null;
        finish(null);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = resolved;
    });
  } catch {
    return null;
  }
}

/** 绘制圆角矩形路径。@param ctx 2D 上下文。@param x 横坐标。@param y 纵坐标。@param w 宽。@param h 高。@param r 圆角半径。 */
export function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

/** 绘制圆形头像或双字占位印章。@param ctx 上下文。@param img 头像图。@param cx 圆心 X。@param cy 圆心 Y。@param radius 半径。@param stroke 描边色。@param fallback 占位名。 */
export function drawCircleAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  radius: number,
  stroke: string,
  fallback: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#e5dfec';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = stroke;
    ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallback.slice(0, 2), cx, cy);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 绘制斜向平铺防盗水印。@param ctx 上下文。@param width 画布宽。@param height 画布高。@param color 主色。@param text 水印文本。@param opacity 百分比不透明度。 */
export function drawDiagonalWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
  text: string,
  opacity: number,
): void {
  if (!text.trim() || opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(0.25, opacity / 100);
  ctx.fillStyle = color;
  ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.28);
  for (let gx = -1; gx <= 1; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      ctx.textAlign = 'center';
      ctx.fillText(text, gx * 320, gy * 170);
    }
  }
  ctx.restore();
}
