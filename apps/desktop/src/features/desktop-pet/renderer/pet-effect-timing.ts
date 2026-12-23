/** @file 将原版舞蹈标注时间转成桌宠展示强度；曲线为桌面适配，不冒充完整游戏粒子系统。 */
import type { PetPlayback } from './pet-animation';

/** 原版动作缓存中明确标注的展示边界。 */
interface DanceCue {
  /** 第一段展示触发秒数。 */
  start: number;
  /** 恢复待机特效的秒数，缺失时按片段末尾淡出。 */
  end?: number;
}

/** 典藏 book 以 fx_book02 起舞、fx_idle 恢复；book2 以 fx_book3 开始。来源为命名动作缓存。 */
const danceCues: Record<string, DanceCue> = {
  book: { start: 0.54091334, end: 3.6121936 },
  book2: { start: 0.90635997 },
};

/**
 * 计算展示强度，暂停时同一片段时间会得到稳定结果。
 * @param playback 当前原版片段名、时间和完整时长。
 * @returns 零到一的柔和展示强度。
 */
export function petEffectStrength(playback: PetPlayback): number {
  /** cue 为已核实舞蹈事件；start、end 定义粒子增强区间。 */
  const cue = danceCues[playback.name];
  const start = cue?.start ?? 0;
  const end = cue?.end ?? Math.max(start, playback.duration - 0.25);
  /** ramp 在开始和结束时各留出柔和过渡，避免突然闪现。 */
  const ramp = Math.max(
    0,
    Math.min(1, (playback.time - start) / 0.35, (end - playback.time) / 0.4),
  );
  if (cue) return 0.12 + ramp * 0.88;
  if (['born', 'pose', 'win', 'touch_head', 'touch_leg'].includes(playback.name))
    return 0.12 + ramp * 0.38;
  return 0.12;
}
