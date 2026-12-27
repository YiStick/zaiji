/** @file 图鉴详情左侧交互 3D 预览舞台，按需动态复用 @zaiji/stage3d 统一预览器并在未下载时展示 2D 引导。 */
import { Button, ProgressBar } from '@zaiji/ui';
import { useImperativeHandle, type Ref } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import { usePetPreviewStage } from '../hooks/usePetPreviewStage';
import type { PetAnimationClipInfo } from '../model/pet-performances';
import {
  DEFAULT_PET_RENDER_PRECISION,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import type { PetShikigamiEntry, PetShikigamiSkin } from '../model/pet-shikigami-catalog';
import type { PetDownloadProgress } from '../services/pet-model-bridge';
import { formatDownloadProgress } from './pet-display-format';

/** 暴露给父弹框的 3D 舞台控制句柄。 */
export interface PetPreviewHandle {
  /** 在左侧 3D 舞台试播指定动作片段。 */
  playAction: (clipName: string) => boolean;
}

/** PetPreviewCanvas 的输入与回调契约。 */
interface PetPreviewCanvasProps {
  readonly entry: PetShikigamiEntry;
  readonly skin: PetShikigamiSkin | undefined;
  readonly installed: boolean;
  readonly progress: PetDownloadProgress | undefined;
  readonly renderPrecision?: PetRenderPrecision;
  readonly stageRef?: Ref<PetPreviewHandle>;
  readonly onClipsLoaded?: (clips: PetAnimationClipInfo[]) => void;
  readonly onActionChange?: (clipName: string) => void;
  readonly onDownload: (skin: PetShikigamiSkin) => void;
  readonly onCancelDownload: (modelId: string) => void;
}

/**
 * 渲染式神 3D 交互预览舞台：已下载时懒加载 @zaiji/stage3d 统一预览控制器（同画布原地换模），未下载时展示 2D 引导。
 * @param props 式神、皮肤、安装与下载状态及控制回调。
 * @returns 预览舞台节点。
 */
export function PetPreviewCanvas({
  entry,
  skin,
  installed,
  progress,
  renderPrecision = DEFAULT_PET_RENDER_PRECISION,
  stageRef,
  onClipsLoaded,
  onActionChange,
  onDownload,
  onCancelDownload,
}: PetPreviewCanvasProps) {
  const { canvasRef, ready, error, playAction, resetView } = usePetPreviewStage({
    skin,
    installed,
    renderPrecision,
    onClipsLoaded,
    onActionChange,
  });

  useImperativeHandle(stageRef, () => ({ playAction }), [playAction]);

  const progressInfo = progress ? formatDownloadProgress(progress) : null;

  return (
    <div className="pet-preview-stage">
      {installed && skin ? (
        <>
          <canvas
            ref={canvasRef}
            className="pet-preview-canvas"
            aria-label={`${entry.name} ${skin.name} 3D 预览舞台`}
          />
          {!ready && !error && (
            <div className="pet-preview-overlay" role="status">
              <span>正在加载 3D 模型…</span>
            </div>
          )}
          {error && (
            <div className="pet-preview-overlay" role="alert">
              <span>{error}</span>
            </div>
          )}
          <span className="pet-preview-hint" aria-hidden="true">
            左键拖拽旋转 · 滚轮缩放
          </span>
          <Button variant="secondary" size="sm" className="pet-preview-reset" onClick={resetView}>
            重置视角
          </Button>
        </>
      ) : (
        <div className="pet-preview-overlay">
          <AssetImage
            className="pet-preview-fallback-img"
            src={skin?.portrait ?? entry.avatar}
            alt={entry.name}
          />
          {!skin ? (
            <p>该式神 3D 桌崽模型正在筹备中，敬请期待。</p>
          ) : progressInfo ? (
            <>
              <p role="status">{progressInfo.label}</p>
              <ProgressBar
                className="pet-preview-progress"
                value={progressInfo.percent}
                max={100}
                tone={progressInfo.percent >= 100 ? 'success' : 'brand'}
                height={8}
                ariaLabel={`${entry.name} 3D 模型下载进度`}
              />
              <Button variant="secondary" size="sm" onClick={() => onCancelDownload(skin.id)}>
                取消下载
              </Button>
            </>
          ) : (
            <>
              <p>下载该 3D 模型后，可在此 360° 旋转预览并试播全部动作。</p>
              <Button variant="primary" size="sm" onClick={() => onDownload(skin)}>
                一键下载 3D 模型
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
