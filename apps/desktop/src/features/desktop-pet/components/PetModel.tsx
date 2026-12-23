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
import { startPetPassthrough } from '../services/pet-passthrough';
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
    /** active 防止卸载后创建场景或更新界面。 */
    let active = true;
    /** stopPerformance 取消跨窗口展示监听；pending 保存场景创建前的最后一次请求。 */
    let stopPerformance: (() => void) | undefined;
    let pending: string | undefined;
    /** 场景初始化失败才结束微光并显示回退，卸载后忽略旧场景反馈。@param reason 真实失败原因。@returns 无返回值。 */
    function fail(reason: string): void {
      if (!active) return;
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
        if (!active || !canvas.current) return;
        scene.current = createPetScene(
          canvas.current,
          () => {
            if (!active) return;
            setLoaded(true);
            latest.current.onReady?.();
          },
          fail,
          character,
          latest.current.renderPrecision,
        );
        scene.current.pause(latest.current.paused);
        scene.current.setTargetFps?.(latest.current.launching ? LAUNCH_IDLE_FPS : null);
        if (pending) scene.current.play(pending);
      })
      .catch((reason) => {
        fail(`3D 渲染不可用：${String(reason)}`);
      });
    return () => {
      active = false;
      stopPerformance?.();
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [character]);
  useEffect(() => {
    /** element、controller 只在真实首帧完成后参与原生鼠标采样，加载期间不启动轮询。 */
    const element = canvas.current;
    const controller = scene.current;
    if (!loaded || !element || !controller) return;
    const stop = startPetPassthrough(
      element,
      controller,
      (reason) => latest.current.reportError(reason),
      setFullscreenOccluded,
    );
    return () => {
      stop();
      setFullscreenOccluded(false);
    };
  }, [loaded]);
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
