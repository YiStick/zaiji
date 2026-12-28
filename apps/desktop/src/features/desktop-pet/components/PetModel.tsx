/** @file 按需加载原版三维桌宠；React 只同步暂停和交互，不在每帧更新状态。 */
import { useEffect, useRef, useState } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import { DEFAULT_PET_CHARACTER_ID, petCharacters, type PetCharacter } from '../model/pet-catalog';
import {
  DEFAULT_PET_RENDER_PRECISION,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import type { PetScene } from '../renderer/pet-scene';
import { resetPetPassthrough, startPetPassthrough } from '../services/pet-passthrough';
import { watchPetPerformance } from '../services/pet-performance-bridge';
import { PetLoading } from './PetLoading';

/** 多开启动期间桌宠降帧待机的目标帧率，按真实累计 dt 保持原速并降低 GPU 负载。 */
const LAUNCH_IDLE_FPS = 20;

/** PetModel 的输入与交互契约，各字段保留业务说明。 */
interface PetModelProps {
  /** 休息或拖拽时暂停骨骼动作。 */
  paused: boolean;
  /** 每次用户点击增加一次，触发原版触摸动作。 */
  reaction: number;
  /** 将模型加载错误反馈到桌宠界面。 */
  reportError: (reason: string) => void;
  /** 当前形象的模型与失败回退立绘，默认不知火 · 蝶步韶华。 */
  character?: PetCharacter;
  /** 三档渲染精度，变更时通过热切换更新渲染表面与材质，不重建 WebGL 上下文。 */
  renderPrecision?: PetRenderPrecision;
  /** 首帧完成后通知桌宠开始欢迎提示与交互展示。 */
  onReady?: () => void;
}

/**
 * 展示原版三维角色，加载中显示微光，首帧完成后淡入，失败时才回退立绘。
 * @param props 动作暂停状态、用户点击序号、渲染精度及错误反馈。
 * @returns 透明画布与加载占位。
 */
export function PetModel({
  paused,
  reaction,
  reportError,
  character = petCharacters[DEFAULT_PET_CHARACTER_ID],
  renderPrecision = DEFAULT_PET_RENDER_PRECISION,
  onReady,
}: PetModelProps) {
  /** effectivePaused 组合拖拽与全屏/锁屏休眠，不修改用户真实桌宠设置；多开启动期间改为 20fps 柔顺待机。 */
  const launching = useLaunchWorkload();
  const [fullscreenOccluded, setFullscreenOccluded] = useState(false);
  const effectivePaused = paused || fullscreenOccluded;
  /** canvas 指向真实画布，scene 保存场景生命周期控制器。 */
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PetScene | undefined>(undefined);
  /** latest 保证异步加载时读取最新暂停状态、启动降帧态、渲染精度和错误回调。 */
  const latest = useRef({
    paused: effectivePaused,
    launching,
    renderPrecision,
    reportError,
    onReady,
  });
  /** loaded 仅表示真实首帧完成；failed 控制失败回退，不冒充模型已经就绪。 */
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    latest.current = {
      paused: effectivePaused,
      launching,
      renderPrecision,
      reportError,
      onReady,
    };
  }, [effectivePaused, launching, renderPrecision, reportError, onReady]);
  useEffect(() => {
    /** active 防止卸载后创建场景或更新界面；切换形象时立即复位加载/失败/遮挡态并将穿透轮询与当前 PetScene 同生命周期绑定。 */
    let active = true;
    let fatalFailed = false;
    let stopPerformance: (() => void) | undefined;
    let stopPassthrough: (() => void) | undefined;
    let pending: string | undefined;
    setLoaded(false);
    setFailed(false);
    setFullscreenOccluded(false);
    const bindPassthrough = (targetEl: HTMLElement, targetScene: PetScene | null): void => {
      stopPassthrough = startPetPassthrough(
        targetEl,
        targetScene,
        (err) => latest.current.reportError(err),
        (occluded) => {
          if (active) setFullscreenOccluded(occluded);
        },
      );
    };
    /** 致命 3D 失败时销毁场景并切至 2D 立绘包围盒穿透；缺少单个动作仅提示不销毁存活 3D 场景。 */
    function fail(reason: string): void {
      if (!active) return;
      if (reason.startsWith('当前模型缺少动作：')) return latest.current.reportError(reason);
      fatalFailed = true;
      stopPassthrough?.();
      stopPassthrough = undefined;
      scene.current?.dispose();
      scene.current = undefined;
      const fallbackTarget = canvas.current?.parentElement ?? canvas.current;
      if (fallbackTarget) bindPassthrough(fallbackTarget, null);
      else resetPetPassthrough();
      setLoaded(false);
      setFailed(true);
      latest.current.reportError(reason);
    }
    void watchPetPerformance(character.id, (name) => {
      if (!active) return;
      pending = name;
      scene.current?.play(name);
    })
      .then((stop) => {
        if (active) stopPerformance = stop;
        else stop();
      })
      .catch((reason) => {
        if (active) latest.current.reportError(`动作监听失败：${String(reason)}`);
      });
    void import('../renderer/pet-scene')
      .then(({ createPetScene }) => {
        const element = canvas.current;
        if (!active || !element) return;
        let created: PetScene | undefined;
        let readyBeforeCreated = false;
        const ensurePassthrough = (target: PetScene): void => {
          if (active && !stopPassthrough) bindPassthrough(element, target);
        };
        created = createPetScene(
          element,
          () => {
            if (!active || fatalFailed) return;
            if (created) ensurePassthrough(created);
            else readyBeforeCreated = true;
            setLoaded(true);
            latest.current.onReady?.();
          },
          fail,
          character,
          latest.current.renderPrecision,
        );
        if (fatalFailed || !active) {
          created.dispose();
          return;
        }
        scene.current = created;
        if (readyBeforeCreated) ensurePassthrough(created);
        created.pause(latest.current.paused);
        created.setTargetFps?.(latest.current.launching ? LAUNCH_IDLE_FPS : null);
        if (pending) created.play(pending);
      })
      .catch((reason) => {
        fail(`3D 渲染不可用：${String(reason)}`);
      });
    return () => {
      active = false;
      stopPassthrough?.();
      stopPassthrough = undefined;
      setFullscreenOccluded(false);
      stopPerformance?.();
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [character]);
  useEffect(() => {
    scene.current?.pause(effectivePaused);
  }, [effectivePaused]);
  useEffect(() => {
    scene.current?.setTargetFps?.(launching ? LAUNCH_IDLE_FPS : null);
  }, [launching]);
  useEffect(() => {
    scene.current?.setPrecision?.(renderPrecision);
  }, [renderPrecision]);
  useEffect(() => {
    if (reaction > 0) scene.current?.interact();
  }, [reaction]);
  return (
    <>
      <PetLoading finished={loaded || failed} />
      {!loaded && failed && (
        <AssetImage
          src={character.portrait}
          alt={`${character.hero}静态立绘（三维模型暂不可用）`}
          draggable={false}
        />
      )}
      <canvas
        ref={canvas}
        className={loaded ? 'pet-model' : 'pet-model pet-model-loading'}
        aria-label={`${character.hero}·${character.skin}三维模型`}
      />
    </>
  );
}
