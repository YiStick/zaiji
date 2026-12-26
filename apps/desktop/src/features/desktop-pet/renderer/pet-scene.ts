/** @file 建立桌面透明 WebGL 桌宠场景：复用 @zaiji/stage3d/core 渲染内核，仅保留桌面窗专属穿透与蝶舞适配。 */
import {
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  createStageRenderSurface,
  createStageWebGLRenderer,
  disposeThreeSubtree,
  warmStageTextures,
  watchDevicePixelRatio,
} from '@zaiji/stage3d/core';
import { OrthographicCamera, Scene, type Object3D } from 'three';
import { DEFAULT_PET_CHARACTER_ID, petCharacters, type PetCharacter } from '../model/pet-catalog';
import {
  DEFAULT_PET_RENDER_PRECISION,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import { createPetAlphaHit } from './pet-alpha-hit';
import type { PetAnimation } from './pet-animation';
import { createPetFrameThrottle } from './pet-frame-throttle';
import { createPetSpeechAnchor, fitPetCamera, type PetSpeechAnchorHandle } from './pet-layout';
import { createPetPresentation } from './pet-presentation';
import { mountPetModel } from './pet-scene-model';

/** 界面通过此接口控制三维场景，不直接操作帧循环或模型内部节点。 */
export interface PetScene {
  hitTest: (x: number, y: number, reply: (visible: boolean) => void) => void;
  pause: (paused: boolean) => void;
  interact: () => void;
  play: (name: string) => void;
  setPrecision: (next: PetRenderPrecision) => void;
  /** 运行期覆盖渲染帧率上限（如多开启动期设为 20fps），传 null 恢复原生满帧。 */
  setTargetFps?: (fps: number | null) => void;
  dispose: () => void;
}

/**
 * 建立桌宠专用透明场景；底层渲染表面、高刷休眠、空闲降帧与 4 档预算全部由 @zaiji/stage3d/core 驱动。
 * @param canvas 唯一的桌宠画布。
 * @param ready 原版模型首帧实际绘制完成的反馈。
 * @param failed 加载或渲染不可用时的明确错误反馈。
 * @param character 当前角色的模型地址、比例和展示角度，默认不知火 · 蝶步韶华。
 * @param precision 初始渲染精度档位，默认 `balanced`。
 * @returns 场景控制器。
 */
export function createPetScene(
  canvas: HTMLCanvasElement,
  ready: () => void,
  failed: (reason: string) => void,
  character: PetCharacter = petCharacters[DEFAULT_PET_CHARACTER_ID],
  precision: PetRenderPrecision = DEFAULT_PET_RENDER_PRECISION,
): PetScene {
  const renderer = createStageWebGLRenderer(canvas);
  const surface = createStageRenderSurface(renderer, precision, 'desktop');
  const alphaHit = createPetAlphaHit(canvas, renderer);
  const power = createStagePowerTracker(surface.quality, 'desktop');
  const scene = new Scene();
  const camera = new OrthographicCamera(-22, 22, 22, -22, 0.1, 200);
  const flags = { disposed: false, paused: false, prepared: false, presented: false };
  let model: Object3D | undefined;
  let animation: PetAnimation | undefined;
  let speechAnchor: PetSpeechAnchorHandle | undefined;
  let pendingAction: string | undefined;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const presentation = createPetPresentation(character, canvas, surface, () => loop.invalidate());
  const throttle = createPetFrameThrottle(power.initialFps, (fps) => loop.setFps(fps));
  const wake = (): void => {
    power.markActive(surface.quality, throttle.syncBaseFps);
    loop.invalidate();
  };

  function resize(): void {
    const w = Math.max(canvas.clientWidth, 1);
    const h = Math.max(canvas.clientHeight, 1);
    presentation.resize(surface.resize(w, h, window.devicePixelRatio));
    fitPetCamera(camera, w, h, character.id === 'shiranui' ? 3.6 : undefined);
    loop.invalidate();
  }

  const loop = createStageFrameLoop(
    (delta, time) => {
      if (!flags.prepared) return;
      const hasHitRequest = typeof alphaHit.pending === 'function' && alphaHit.pending();
      const step = throttle.consume(delta, time, !flags.presented || flags.paused || hasHitRequest);
      if (step === null) return;
      try {
        if (!flags.paused && !motion.matches) animation?.update(step);
        const playback = animation?.state();
        const hasEffects = Boolean(playback && !motion.matches);
        const needsHit = typeof alphaHit.pending === 'function' ? alphaHit.pending() : true;
        if (needsHit || !hasEffects) {
          surface.model(scene, camera, true);
          speechAnchor?.update();
          if (alphaHit.sample()) power.markActive(surface.quality, throttle.syncBaseFps);
          if (hasEffects && playback) {
            presentation.draw(scene, camera, renderer, flags.paused ? 0 : step, playback, true);
          } else presentation.hide();
        } else if (playback) {
          presentation.draw(scene, camera, renderer, flags.paused ? 0 : step, playback, false);
          speechAnchor?.update();
        }
        power.sync(surface.quality, time, playback?.name, throttle.syncBaseFps);
        if (!flags.presented) {
          flags.presented = true;
          canvas.dataset.petModel = 'ready';
          ready();
        }
      } catch (reason) {
        flags.prepared = false;
        alphaHit.cancel?.();
        failed(`3D 绘制失败：${String(reason)}`);
      }
    },
    () => flags.prepared && Boolean(animation) && !flags.paused && !motion.matches,
    () => animation?.transitioning() ?? false,
    power.initialFps,
  );
  const observer = new ResizeObserver(resize);
  const stopRatio = watchDevicePixelRatio(resize);
  const updateMotion = (): void => {
    if (!motion.matches && animation) presentation.prepare(animation.state().name);
    loop.invalidate();
  };
  observer.observe(canvas);
  motion.addEventListener('change', updateMotion);
  resize();
  loop.invalidate();

  void import('three/addons/loaders/GLTFLoader.js')
    .then(({ GLTFLoader }) =>
      flags.disposed ? undefined : new GLTFLoader().loadAsync(character.model),
    )
    .then(async (gltf) => {
      if (!gltf) return;
      if (flags.disposed) return void disposeThreeSubtree(gltf.scene);
      model = gltf.scene;
      animation = mountPetModel({
        model,
        animations: gltf.animations,
        character,
        quality: surface.materialQuality(),
        scene,
        onAction: (name) => {
          canvas.dataset.petAction = name;
          if (!motion.matches) presentation.prepare(name);
        },
      });
      presentation.attach(model);
      if (!motion.matches) presentation.prepare(animation.state().name);
      if (!(await warmStageTextures(model, renderer, () => flags.disposed))) return;
      await surface.prepare(scene, camera);
      if (flags.disposed) return;
      speechAnchor = createPetSpeechAnchor(canvas, model, camera);
      const opening = pendingAction ?? (motion.matches ? undefined : character.entrance);
      if (opening && !animation.play(opening)) failed(`当前模型缺少动作：${opening}`);
      flags.prepared = true;
      loop.invalidate();
    })
    .catch((reason) => {
      if (!flags.disposed) failed(`3D 模型加载失败：${String(reason)}`);
    });

  return {
    hitTest: (x, y, reply) => (alphaHit.request(x, y, reply), loop.invalidate()),
    pause: (value) => {
      flags.paused = value;
      throttle.reset();
      if (value) loop.invalidate();
      else wake();
    },
    interact: () => (animation?.interact(), wake()),
    play: (name) => {
      wake();
      if (!animation || !flags.prepared) pendingAction = name;
      else if (!animation.play(name)) failed(`当前模型缺少动作：${name}`);
    },
    setPrecision: (next) => {
      if (flags.disposed) return;
      const state = surface.setQuality(next);
      presentation.resize(state.particleScale);
      if (model) applyStageModelQuality(model, state.materialQuality);
      wake();
    },
    setTargetFps: (fps) => {
      if (flags.disposed) return;
      throttle.setTargetFps(fps);
      if (fps === null && !flags.paused) loop.invalidate();
    },
    dispose: () => {
      flags.disposed = true;
      alphaHit.cancel?.();
      loop.dispose();
      motion.removeEventListener('change', updateMotion);
      observer.disconnect();
      speechAnchor?.dispose();
      speechAnchor = undefined;
      stopRatio();
      animation?.dispose();
      presentation.dispose();
      if (model) disposeThreeSubtree(model);
      surface.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
