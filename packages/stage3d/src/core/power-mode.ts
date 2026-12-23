/** @file 统一 3D 空闲降帧与节能帧率策略：无交互 15 秒自动降至低功耗帧率，互动/拖拽/展示时瞬间唤醒。 */
import type {
  Stage3DQualityTier,
  Stage3DRenderMode,
} from "./quality-profiles.ts";
import { getStage3DQualityProfile } from "./quality-resolution.ts";

/** 连续无交互达到该毫秒数后自动进入空闲低帧率模式。 */
export const STAGE3D_IDLE_DOWNCLOCK_MS = 15_000;

/** 保持全速帧率播放的重点展示动作集合（如不知火蝶舞）。 */
const SHOWCASE_ACTIONS = new Set(["book", "book2"]);

/** 计算当前画质档位在活跃态的目标帧率。 */
export function resolveStageActiveFps(
  tier: Stage3DQualityTier,
  mode: Stage3DRenderMode = "desktop",
): number {
  const profile = getStage3DQualityProfile(tier);
  return mode === "desktop" ? profile.desktopFps : profile.fps;
}

/** 计算当前画质档位在空闲待机态的目标帧率。 */
export function resolveStageIdleFps(tier: Stage3DQualityTier): number {
  return getStage3DQualityProfile(tier).idleFps;
}

/** 结合画质档位、最近互动时间、动作名与渲染模式决定实时帧率上限。 */
export function resolveEffectiveStageFps(
  tier: Stage3DQualityTier,
  nowMs: number,
  lastActivityMs: number,
  actionName?: string,
  mode: Stage3DRenderMode = "desktop",
): number {
  const activeFps = resolveStageActiveFps(tier, mode);
  if (actionName && SHOWCASE_ACTIONS.has(actionName)) return activeFps;
  return nowMs - lastActivityMs >= STAGE3D_IDLE_DOWNCLOCK_MS
    ? resolveStageIdleFps(tier)
    : activeFps;
}

/** 活跃度追踪器返回契约。 */
export interface StagePowerTracker {
  readonly initialFps: number;
  readonly markActive: (
    tier: Stage3DQualityTier,
    setFps: (fps: number) => void,
  ) => void;
  readonly sync: (
    tier: Stage3DQualityTier,
    time: number,
    actionName: string | undefined,
    setFps: (fps: number) => void,
  ) => void;
}

/** 创建帧率活跃度追踪器，自动在活跃与空闲低帧率间无抖动切换。 */
export function createStagePowerTracker(
  initialTier: Stage3DQualityTier,
  mode: Stage3DRenderMode = "desktop",
): StagePowerTracker {
  let lastActivityTime = 0;
  let pendingActive = false;
  let activeFps = resolveStageActiveFps(initialTier, mode);
  return {
    initialFps: activeFps,
    markActive(tier: Stage3DQualityTier, setFps: (fps: number) => void): void {
      pendingActive = true;
      const target = resolveStageActiveFps(tier, mode);
      if (activeFps !== target) {
        activeFps = target;
        setFps(target);
      }
    },
    sync(
      tier: Stage3DQualityTier,
      time: number,
      actionName: string | undefined,
      setFps: (fps: number) => void,
    ): void {
      if (pendingActive || lastActivityTime === 0) {
        lastActivityTime = time;
        pendingActive = false;
      }
      const next = resolveEffectiveStageFps(
        tier,
        time,
        lastActivityTime,
        actionName,
        mode,
      );
      if (next !== activeFps) {
        activeFps = next;
        setFps(next);
      }
    },
  };
}
