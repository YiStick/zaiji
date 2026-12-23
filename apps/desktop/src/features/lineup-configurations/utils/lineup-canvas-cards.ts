/**
 * @file Canvas 2D 一图流 6 槽位编排卡片绘制器（5 式神 + 1 阴阳师/契灵）。
 */
import type { LineupVariant } from '../model/lineup-types';
import { drawCircleAvatar, drawRoundRect } from './lineup-canvas-primitives';
import type { ExportPalette } from './lineup-canvas-primitives';
import {
  formatAiSkillLabel,
  formatMain246,
  formatSoulComboLabel,
  getSlotStatBound,
  resolveHeroDisplay,
  resolveHunlingDisplay,
  resolveRoleDisplay,
} from './lineup-display';
import {
  buildSlotMetricTags,
  formatSlotMetricName,
  formatSlotSkillLevels,
} from './lineup-slot-summary';

/** 绘制 6 张并排槽位卡（5 式神 + 1 阴阳师）。@param ctx 上下文。@param variant 档位。@param images 预载头像。@param palette 主题色板。@param topY 顶坐标。@param width 画布宽。 */
export function drawSixSlotCards(
  ctx: CanvasRenderingContext2D,
  variant: LineupVariant,
  images: readonly (HTMLImageElement | null)[],
  palette: ExportPalette,
  topY: number,
  width: number,
): void {
  const roleInfo = resolveRoleDisplay(variant.onmyoji.roleId);
  const hunInfo = resolveHunlingDisplay(variant.onmyoji.hunlingId, variant.onmyoji.hunlingShiny);
  const cardW = (width - 72 - 50) / 6;
  const cardH = 264;
  for (let i = 0; i < 6; i++) {
    const x = 36 + i * (cardW + 10);
    const cx = x + cardW / 2;
    drawRoundRect(ctx, x, topY, cardW, cardH, 10);
    ctx.fillStyle = i === 5 ? palette.wash : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    if (i < 5) {
      const slot = variant.slots[i];
      const hero = resolveHeroDisplay(slot.heroId);
      const spd = getSlotStatBound(slot, 'speed');
      const crit = getSlotStatBound(slot, 'crit');
      drawCircleAvatar(ctx, images[i], cx, topY + 46, 26, palette.main, hero.name);
      ctx.fillStyle = palette.ink;
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.fillText(hero.name, cx, topY + 92, cardW - 12);
      ctx.fillStyle = palette.main;
      ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      ctx.fillText(
        `${formatAiSkillLabel(slot.aiSkill)} · ${formatSlotSkillLevels(slot.skills)}`,
        cx,
        topY + 112,
        cardW - 12,
      );
      ctx.fillStyle = palette.ink;
      ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
      ctx.fillText(formatSoulComboLabel(slot.soul), cx, topY + 140, cardW - 12);
      ctx.fillStyle = palette.muted;
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.fillText(formatMain246(slot.soul), cx, topY + 160, cardW - 12);
      ctx.fillText(formatSlotMetricName(slot.soul), cx, topY + 180, cardW - 12);
      const extraTag = buildSlotMetricTags(slot).filter((t) => t !== '不限暴击')[0] ?? '';
      ctx.fillStyle = palette.ink;
      ctx.fillText(
        `速 ${spd?.min ?? '-'}~${spd?.max ?? '-'}${crit?.min ? ` · ${crit.min}暴` : extraTag ? ` · ${extraTag}` : ''}`,
        cx,
        topY + 204,
        cardW - 12,
      );
      ctx.fillStyle = palette.muted;
      ctx.fillText((slot.note || slot.alias).slice(0, 14), cx, topY + 236, cardW - 12);
    } else {
      drawCircleAvatar(ctx, images[5], cx, topY + 46, 26, palette.main, roleInfo.name);
      ctx.fillStyle = palette.ink;
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.fillText(roleInfo.name, cx, topY + 92, cardW - 12);
      ctx.fillStyle = palette.main;
      ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      ctx.fillText(
        `速 ${variant.onmyoji.speed} · ${formatAiSkillLabel(variant.onmyoji.aiSkill)}`,
        cx,
        topY + 112,
        cardW - 12,
      );
      ctx.fillStyle = palette.ink;
      ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
      ctx.fillText(`契灵：${hunInfo.name}`, cx, topY + 148, cardW - 12);
      ctx.fillStyle = palette.muted;
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.fillText(variant.onmyoji.note.slice(0, 16) || '主角槽位', cx, topY + 182, cardW - 12);
    }
    ctx.textAlign = 'left';
  }
}
