/** @file 按原版动作标注分发一次性粒子事件；发射外观由桌宠适配，避免重复触发或跨片段补发。 */
import type { PetPlayback } from './pet-animation';

/** 已核对的原版标注；amount 是桌宠粒子预算，不是游戏原版粒子数量。 */
interface EffectCue {
  /** 原版特效标注名称。 */
  name: string;
  /** 原版标注时间，单位秒。 */
  time: number;
  /** 桌宠在该时刻发射的微光数量。 */
  amount: number;
}

/** 来源为对应命名 trackgroup 的 Annotation，不按片段时长估算触发点。 */
const cues: Readonly<Record<string, readonly EffectCue[]>> = {
  book: [
    { name: 'fx_book1', time: 0.00089333334, amount: 12 },
    { name: 'fx_book02', time: 0.54091334, amount: 24 },
  ],
  book2: [
    { name: 'fx_book3', time: 0.90635997, amount: 20 },
    { name: 'fx_book2', time: 1.0062, amount: 28 },
  ],
  born: [
    { name: 'fx_born1', time: 0.00089333334, amount: 18 },
    { name: 'fx_born3', time: 2.24718, amount: 20 },
    { name: 'fx_born2', time: 2.2480733, amount: 16 },
  ],
  touch_leg: [
    { name: 'fx_leg1', time: 0.36263332, amount: 12 },
    { name: 'fx_leg2', time: 2.1761835, amount: 12 },
  ],
};

/** 记录播放实例与上一次时间，逐帧读取时只返回本帧跨过的原版事件。@returns 帧事件读取器。 */
export function createPetEffectEvents() {
  /** previous 仅保存标注游标，不缓存骨骼或场景资源。 */
  let previous: PetPlayback | undefined;
  return {
    /** @param playback 当前实际动画状态。@returns 本帧新增的已核对事件。 */
    read(playback: PetPlayback): readonly EffectCue[] {
      /** restarted 也处理没有实例编号的独立预览与测试。 */
      const restarted =
        !previous ||
        playback.instance !== previous.instance ||
        playback.name !== previous.name ||
        playback.time < previous.time;
      const after = restarted ? -1 : (previous?.time ?? -1);
      previous = { ...playback };
      return (cues[playback.name] ?? []).filter(
        (cue) => cue.time > after && cue.time <= playback.time,
      );
    },
  };
}
