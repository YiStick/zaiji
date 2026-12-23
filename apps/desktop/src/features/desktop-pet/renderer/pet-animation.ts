/** @file 管理原版骨骼片段的播放时钟、同角色动作衔接与日常轮换。 */
import type { AnimationClip, Object3D } from 'three';
import { nextPetAction } from '../model/pet-actions';
import type { PetCharacterId } from '../model/pet-catalog';
import { petTransitionSeconds } from '../model/pet-transition-timing';
import { createPetPoses } from './pet-animation-pose';

/** 原版骨骼动作控制接口，由渲染循环持有。 */
export interface PetAnimation {
  /** 更新未暂停的动画，参数为经过上限限制的秒数。 */
  update: (delta: number) => void;
  /** 插入一次触摸动作，完成后自动回到日常循环。 */
  interact: () => void;
  /** 播放指定原版动作，返回是否实际存在；完成后回到待机。 */
  play: (name: string) => boolean;
  /** 读取当前片段的真实播放时间，供展示特效同步。 */
  state: () => PetPlayback;
  /** 当前是否在混合两段姿势，供渲染循环提高过渡期间的采样频率。 */
  transitioning: () => boolean;
  /** 停止动作并释放骨骼绑定。 */
  dispose: () => void;
}

/** 特效读取的动作状态，不允许外部修改混合器。 */
export interface PetPlayback {
  /** 每次播放递增，保证重播同名动作时特效也重新触发。 */
  instance?: number;
  /** 原版片段名。 */
  name: string;
  /** 当前片段时间，单位为秒。 */
  time: number;
  /** 完整片段时长，单位为秒。 */
  duration: number;
  /** 当前动作的混合占比，供仍在消退的展示层使用。 */
  weight?: number;
}

/** 一次片段播放使用独立时间，同名重播也能从上一帧接续。 */
interface PlayingClip {
  /** 原版骨骼片段。 */
  clip: AnimationClip;
  /** 当前秒数。 */
  time: number;
}

/** 正在进行的过渡，起点为旧动作或连点时已经混合好的姿势。 */
interface PetTransition {
  /** 普通切换继续采样上一个片段；打断过渡时使用已冻结的显示姿势。 */
  outgoing?: PlayingClip;
  /** 过渡总时长与已播放秒数。 */
  duration: number;
  elapsed: number;
}

/** 容许连续帧求和时产生的浮点舍入误差。 */
const frameEpsilon = 1e-7;

/** 两端斜率为零，连续点击仍从实际已显示的姿势起步。@param transition 当前过渡。@returns 新动作占比。 */
function transitionWeight(transition?: PetTransition): number {
  if (!transition) return 1;
  /** progress 为本次过渡的进度。 */
  const progress = transition.elapsed / transition.duration;
  return progress * progress * (3 - 2 * progress);
}

/**
 * 为实际加载的骨骼模型创建动作循环。
 * @param root 带原版皮肤和骨骼的模型根节点。
 * @param clips 从 GLB 解码的真实动作。
 * @param report 当前动作变化的反馈回调，供验收与状态同步。
 * @param sequence 角色专用日常顺序，不自动播放不适合陪伴的战斗状态。
 * @param interactions 轻点时交替播放的原版互动片段。
 * @param character 用于查找当前形象的原版过渡时长。
 * @returns 动画控制器。
 */
export function createPetAnimation(
  root: Object3D,
  clips: AnimationClip[],
  report: (name: string) => void,
  sequence?: readonly string[],
  interactions: readonly string[] = ['touch_head'],
  character?: PetCharacterId,
): PetAnimation {
  /** actions 只接受实际可播放的源片段；idle 是日常和手动动作的回归点。 */
  const actions = new Map(
    clips.filter((clip) => clip.duration > 0).map((clip) => [clip.name, clip]),
  );
  const idle = actions.get('idle');
  if (!idle) throw new Error('模型缺少原版待机动作');
  const available = Array.from(actions.keys());
  const poses = createPetPoses(root, Array.from(actions.values()));
  /** responses 过滤当前资源未提供的互动，不对动作名称做推测。 */
  const responses = interactions.filter((name) => actions.has(name));
  /** current 为正在播放的片段；transition 只保留当前这一次过渡。 */
  let current: PlayingClip = { clip: idle, time: 0 };
  let transition: PetTransition | undefined;
  /** cycle 为下一个日常动作序号。 */
  let cycle = 0;
  /** manual 保证手动动作完成后先恢复待机；interaction 轮换轻点回应。 */
  let manual = false;
  let interaction = 0;
  /** instance 区分连续请求的同名片段，供特效清理旧轨迹。 */
  let instance = 0;
  let disposed = false;

  /**
   * 播放完整片段并接续已显示的姿势。
   * @param name 已验证存在的动作名称。
   * @param requested 是否来自用户的一次性展示请求。
   * @returns 是否找到并播放原版片段。
   */
  function play(name: string, requested = false): boolean {
    /** next 为经过清单校验的原版动作。 */
    const next = actions.get(name);
    if (!next || disposed) return false;
    if (instance && (requested || next !== current.clip || transition)) {
      poses.freeze();
      transition = {
        outgoing: transition ? undefined : current,
        duration: Math.min(petTransitionSeconds(character, current.clip.name, name), next.duration),
        elapsed: 0,
      };
    }
    current = { clip: next, time: 0 };
    instance++;
    manual = requested;
    if (!transition) poses.draw(next, 0);
    report(name);
    return true;
  }

  /** 完整播完当前动作后轮换下一段，避免固定计时提前截断。@returns 无返回值。 */
  function advance(): void {
    /** next 接续有原版关联的二态动作；日常轮换仍由当前角色配置决定。 */
    const next = character === 'shiranui' ? shiranuiFollowups[current.clip.name] : undefined;
    const name = manual ? (next ?? 'idle') : nextPetAction(available, cycle++, sequence);
    play(name && actions.has(name) ? name : 'idle', manual && Boolean(next && actions.has(next)));
  }

  /**
   * 按片段边界分割实际经过时间，最后一帧采样完毕后再接上下一段。
   * @param delta 本次经过的未暂停秒数。
   * @returns 无返回值。
   */
  function update(delta: number): void {
    if (disposed || !Number.isFinite(delta) || delta <= 0) return;
    /** remaining 保留越过片段结尾的秒数，避免不同刷新率累计不同的节奏。 */
    let remaining = delta;
    while (remaining > 0 && !disposed) {
      /** step 为本片段能消费的时间。 */
      const step = Math.min(remaining, current.clip.duration - current.time);
      current.time += step;
      remaining -= step;
      if (transition) {
        transition.elapsed += step;
        if (transition.elapsed + frameEpsilon >= transition.duration) transition = undefined;
      }
      /** outgoing 在旧动作已播完时保持最后一帧。 */
      const outgoing = transition?.outgoing;
      if (outgoing) outgoing.time = Math.min(outgoing.time + step, outgoing.clip.duration);
      poses.draw(
        current.clip,
        current.time,
        transitionWeight(transition),
        outgoing?.clip,
        outgoing?.time,
      );
      if (current.clip.duration - current.time <= frameEpsilon) advance();
    }
  }

  advance();
  return {
    update,
    interact: () => {
      play(responses.length ? responses[interaction++ % responses.length] : 'idle', true);
    },
    play: (name) => play(name, true),
    state: () => ({
      name: current.clip.name,
      time: current.time,
      duration: current.clip.duration,
      instance,
      weight: transitionWeight(transition),
    }),
    transitioning: () => Boolean(transition),
    dispose: () => {
      disposed = true;
      transition = undefined;
      poses.dispose();
    },
  };
}

/** 二态受击、倒下跟随 TransitInfo；技能 4 按游戏片段顺序展示一次中段后收势。 */
const shiranuiFollowups: Readonly<Partial<Record<string, string>>> = {
  hit2: 'idle2',
  die2: 'idle2',
  skill4_0: 'skill4_1',
  skill4_1: 'skill4_end',
};
