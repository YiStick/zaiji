/**
 * @file Canvas 2D 高清单张攻略一图流 PNG 合成器：绘制标题、配速链、6 槽位卡、流程与 #TA# 二维码贴片。
 */
import { LINEUP_CATEGORY_LABELS } from '../model/lineup-constants';
import type { LineupDocument, LineupVariant, SpeedOrderItem } from '../model/lineup-types';
import { drawSixSlotCards } from './lineup-canvas-cards';
import {
  drawDiagonalWatermark,
  drawRoundRect,
  loadLogicalImage,
  resolveExportPalette,
} from './lineup-canvas-primitives';
import { resolveHeroDisplay, resolveRoleDisplay } from './lineup-display';
import { createQrCanvas } from './lineup-qr';

/** 一图流导出可调参数。 */
export interface ExportCardOptions {
  /** 是否包含配速链、战斗流程、阵容码及二维码贴片。 */
  readonly showSpeed: boolean;
  readonly showFlow: boolean;
  readonly showCodes: boolean;
  /** 斜向防盗水印文案与不透明度（0~25%）。 */
  readonly watermark: string;
  readonly watermarkOpacity: number;
}

/**
 * 将当前阵容与档位渲染为 2x 高清攻略一图流 Canvas：
 * 第一阶段纯异步预加载全部头像与二维码贴片（期间绝不触碰画布尺寸或上下文），
 * 第二阶段经 `signal?.aborted` 核验后一次性原子同步完成全部光栅化，彻底消除并发重绘踩踏与闪烁。
 * @param canvas 目标画布。
 * @param doc 阵容文档。
 * @param variant 档位。
 * @param speedOrder 配速链。
 * @param taLongCode 实时 #TA# 长码。
 * @param theme 主题名。
 * @param options 导出配置。
 * @param signal 可选取消信号。
 * @returns 是否实际完成绘制（中途取消或无 2D 上下文时返回 false）。
 */
export async function renderGuideCardCanvas(
  canvas: HTMLCanvasElement,
  doc: LineupDocument,
  variant: LineupVariant,
  speedOrder: readonly SpeedOrderItem[],
  taLongCode: string,
  theme: string,
  options: ExportCardOptions,
  signal?: AbortSignal,
): Promise<boolean> {
  if (signal?.aborted) return false;
  const roleAvatar = resolveRoleDisplay(variant.onmyoji.roleId).avatar;
  const images = await Promise.all([
    ...variant.slots.map((slot) =>
      loadLogicalImage(resolveHeroDisplay(slot.heroId).avatar, signal),
    ),
    loadLogicalImage(roleAvatar, signal),
  ]);
  if (signal?.aborted) return false;
  const qrCanvas = options.showCodes ? createQrCanvas(taLongCode, 92) : null;
  if (signal?.aborted) return false;

  const palette = resolveExportPalette(theme);
  const width = 1040;
  const flowRows = options.showFlow ? Math.ceil(variant.flowSteps.length / 2) : 0;
  const height =
    430 +
    (options.showSpeed ? 58 : 0) +
    (flowRows > 0 ? 34 + flowRows * 64 : 0) +
    (options.showCodes ? 128 : 24);
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.scale(scale, scale);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  drawRoundRect(ctx, 16, 16, width - 32, height - 32, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = palette.main;
  ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `崽记 · 阴阳师攻略一图流 · ${LINEUP_CATEGORY_LABELS[doc.category]} · ${variant.name}`,
    36,
    48,
  );
  ctx.fillStyle = palette.ink;
  ctx.font = 'bold 24px "Microsoft YaHei", sans-serif';
  ctx.fillText(doc.title || '未命名阵容', 36, 80);
  ctx.fillStyle = palette.muted;
  ctx.font = '12px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    `作者/整理：${doc.author || '本地自建'} · ${'★'.repeat(doc.difficulty)}`,
    width - 36,
    76,
  );
  ctx.textAlign = 'left';

  let cursorY = 100;
  if (options.showSpeed) {
    drawRoundRect(ctx, 36, cursorY, width - 72, 42, 9);
    ctx.fillStyle = palette.wash;
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    const chain = speedOrder
      .map((item) => {
        const range =
          item.minSpeed !== null || item.maxSpeed !== null
            ? `(${item.minSpeed ?? '?'}~${item.maxSpeed ?? '?'})`
            : `(${item.sortSpeed})`;
        return `${item.label}${range}`;
      })
      .join(' › ');
    ctx.fillText(`配速顺序：${chain}`, 48, cursorY + 26, width - 96);
    cursorY += 56;
  }

  drawSixSlotCards(ctx, variant, images, palette, cursorY, width);
  cursorY += 280;

  if (options.showFlow && variant.flowSteps.length > 0) {
    ctx.fillStyle = palette.ink;
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    ctx.fillText('战斗操作流程要点', 36, cursorY + 14);
    cursorY += 24;
    const stepW = (width - 72 - 12) / 2;
    variant.flowSteps.forEach((step, idx) => {
      const sx = 36 + (idx % 2) * (stepW + 12);
      const sy = cursorY + Math.floor(idx / 2) * 64;
      drawRoundRect(ctx, sx, sy, stepW, 56, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.stroke();
      ctx.fillStyle = palette.main;
      ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
      ctx.fillText(
        `[${step.wave}] ${step.action} · ${step.targetMark || '全自动'}`,
        sx + 10,
        sy + 20,
        stepW - 20,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.fillText(step.detail, sx + 10, sy + 42, stepW - 20);
    });
    cursorY += flowRows * 64 + 8;
  }

  if (options.showCodes) {
    drawRoundRect(ctx, 36, cursorY, width - 72, 108, 10);
    ctx.fillStyle = palette.wash;
    ctx.fill();
    if (qrCanvas) ctx.drawImage(qrCanvas, width - 140, cursorY + 8, 92, 92);
    ctx.fillStyle = palette.ink;
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `官方短码：${variant.officialShortCode || '未绑定（扫码右侧导入 #TA# 游戏原生离线长码）'}`,
      50,
      cursorY + 32,
      width - 210,
    );
    ctx.fillStyle = palette.muted;
    ctx.font = '11px monospace';
    ctx.fillText(`#TA# 长码：${taLongCode.slice(0, 74)}...`, 50, cursorY + 58, width - 210);
    ctx.font = '11.5px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      '由 崽记 · 阵容配置工作台 离线生成（支持游戏扫码导入）',
      50,
      cursorY + 86,
      width - 210,
    );
  }
  drawDiagonalWatermark(
    ctx,
    width,
    height,
    palette.main,
    options.watermark,
    options.watermarkOpacity,
  );
  return true;
}
