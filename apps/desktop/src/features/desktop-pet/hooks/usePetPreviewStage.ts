/** @file 管理式神 3D 预览舞台的单画布原地换模生命周期，避免切皮时反复销毁重建 WebGL2 上下文。 */
import type { StagePreviewStage } from '@zaiji/stage3d';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAnimationClipsFromNames, type PetAnimationClipInfo } from '../model/pet-performances';
import type { PetRenderPrecision } from '../model/pet-render-precision';
import type { PetShikigamiSkin } from '../model/pet-shikigami-catalog';

/** 3D 预览舞台生命周期 Hook 入参。 */
export interface UsePetPreviewStageOptions {
  readonly skin: PetShikigamiSkin | undefined;
  readonly installed: boolean;
  readonly renderPrecision: PetRenderPrecision;
  readonly onClipsLoaded?: (clips: PetAnimationClipInfo[]) => void;
  readonly onActionChange?: (clipName: string) => void;
}

/**
 * 复用同一 `<canvas>` 与 `StagePreviewStage` 实例完成皮肤热切换（`setModel`），仅在退出 3D 态或卸载时释放上下文。
 * @param options 皮肤、安装态、画质档位与动作回调。
 * @returns 画布引用、加载/错误状态及动作播放、重置视角方法。
 */
export function usePetPreviewStage({
  skin,
  installed,
  renderPrecision,
  onClipsLoaded,
  onActionChange,
}: UsePetPreviewStageOptions) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controller = useRef<StagePreviewStage | null>(null);
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const createSeqRef = useRef(0);
  const latestPrecision = useRef<PetRenderPrecision>(renderPrecision);
  const onClipsLoadedRef = useRef(onClipsLoaded);
  const onActionChangeRef = useRef(onActionChange);
  onClipsLoadedRef.current = onClipsLoaded;
  onActionChangeRef.current = onActionChange;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    latestPrecision.current = renderPrecision;
    controller.current?.setQuality(renderPrecision);
  }, [renderPrecision]);

  const skinId = skin?.id;
  const characterId = skin?.character.id;
  const currentCharacterIdRef = useRef(characterId);
  currentCharacterIdRef.current = characterId;
  const modelUrl = skin?.character.model;
  const modelScale = skin?.character.scale;
  const modelYaw = skin?.character.yaw;
  const modelFloorOffset = skin?.character.floorOffset;

  useEffect(
    () => () => {
      createSeqRef.current += 1;
      controller.current?.dispose();
      controller.current = null;
      stageCanvasRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!installed || !skinId || !characterId || !modelUrl || !canvas) {
      createSeqRef.current += 1;
      controller.current?.dispose();
      controller.current = null;
      stageCanvasRef.current = null;
      return;
    }
    setReady(false);
    setError('');

    if (
      controller.current &&
      stageCanvasRef.current === canvas &&
      typeof controller.current.setModel === 'function'
    ) {
      controller.current.setModel({
        modelUrl,
        scale: modelScale,
        yaw: modelYaw,
        floorOffset: modelFloorOffset,
      });
      return;
    }

    controller.current?.dispose();
    controller.current = null;
    stageCanvasRef.current = null;
    const seq = ++createSeqRef.current;

    void import('@zaiji/stage3d')
      .then(({ createStagePreviewStage }) => {
        if (createSeqRef.current !== seq) return;
        stageCanvasRef.current = canvas;
        controller.current = createStagePreviewStage(canvas, {
          modelUrl,
          scale: modelScale,
          yaw: modelYaw,
          floorOffset: modelFloorOffset,
          quality: latestPrecision.current,
          onReady: () => {
            if (createSeqRef.current === seq) setReady(true);
          },
          onError: (reason) => {
            if (createSeqRef.current === seq) setError(reason);
          },
          onClipsLoaded: (clips) => {
            const activeCharId = currentCharacterIdRef.current;
            if (createSeqRef.current === seq && activeCharId) {
              onClipsLoadedRef.current?.(buildAnimationClipsFromNames(activeCharId, [...clips]));
            }
          },
          onActionChange: (name) => {
            if (createSeqRef.current === seq) onActionChangeRef.current?.(name);
          },
        });
      })
      .catch((reason) => {
        if (createSeqRef.current === seq) setError(`3D 预览模块加载失败：${String(reason)}`);
      });
  }, [installed, skinId, characterId, modelUrl, modelScale, modelYaw, modelFloorOffset]);

  const playAction = useCallback(
    (clipName: string) => controller.current?.playAction(clipName) ?? false,
    [],
  );
  const resetView = useCallback(() => controller.current?.resetView(), []);

  return { canvasRef, ready, error, playAction, resetView };
}
