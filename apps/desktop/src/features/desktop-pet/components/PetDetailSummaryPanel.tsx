/** @file 式神详情弹框右侧状态摘要卡与主操作按钮行，复用 @zaiji/ui Button 与 NoticeBanner。 */
import { Button, NoticeBanner } from '@zaiji/ui';
import type { PetShikigamiSkin } from '../model/pet-shikigami-catalog';
import type { InstalledPetModel, PetDownloadProgress } from '../services/pet-model-bridge';
import { formatPetBytes, formatPetSource } from './pet-display-format';

/** PetDetailSummaryPanel 的输入与交互契约。 */
interface PetDetailSummaryPanelProps {
  readonly skin: PetShikigamiSkin | undefined;
  readonly installedMeta: InstalledPetModel | undefined;
  readonly progress: PetDownloadProgress | undefined;
  readonly isActive: boolean;
  readonly petEnabled: boolean;
  readonly switching: boolean;
  readonly hasSelectedClip: boolean;
  readonly playError: string;
  readonly onSelectCharacter: () => void;
  readonly onPlayInPet: () => void;
  readonly onRequestDelete: () => void;
  readonly onDownload: () => void;
  readonly onCancelDownload: () => void;
}

/**
 * 渲染式神详情状态摘要（状态、体积、版本、来源）与设为当前、桌宠播放、清理模型操作行。
 * @param props 皮肤、安装状态与按钮回调。
 * @returns 状态摘要与操作按钮区块。
 */
export function PetDetailSummaryPanel({
  skin,
  installedMeta,
  progress,
  isActive,
  petEnabled,
  switching,
  hasSelectedClip,
  playError,
  onSelectCharacter,
  onPlayInPet,
  onRequestDelete,
  onDownload,
  onCancelDownload,
}: PetDetailSummaryPanelProps) {
  const isInstalled = Boolean(installedMeta);
  const statusText = !skin
    ? '敬请期待'
    : progress
      ? '下载中'
      : isActive
        ? '当前使用中'
        : isInstalled
          ? '已下载'
          : '未下载';

  return (
    <>
      <dl className="pet-detail-summary">
        <div>
          <dt>本地状态</dt>
          <dd>{statusText}</dd>
        </div>
        <div>
          <dt>模型体积</dt>
          <dd className="z-num">
            {formatPetBytes(installedMeta?.sizeBytes ?? skin?.sizeBytes ?? 0)}
          </dd>
        </div>
        <div>
          <dt>模型版本</dt>
          <dd className="z-num">{installedMeta?.version ?? skin?.version ?? '--'}</dd>
        </div>
        <div>
          <dt>来源</dt>
          <dd>{formatPetSource(installedMeta?.source)}</dd>
        </div>
      </dl>

      {skin && (
        <div className="pet-detail-actions">
          {isInstalled ? (
            <>
              <Button
                size="sm"
                variant={isActive ? 'secondary' : 'primary'}
                disabled={isActive || switching}
                onClick={onSelectCharacter}
              >
                {isActive ? '当前使用中' : '设为当前桌崽'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!petEnabled || !isActive || !hasSelectedClip}
                onClick={onPlayInPet}
              >
                在桌宠中播放
              </Button>
              <Button size="sm" variant="danger" onClick={onRequestDelete}>
                清理本地模型
              </Button>
            </>
          ) : progress ? (
            <Button size="sm" variant="ghost" onClick={onCancelDownload}>
              取消下载
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={onDownload}>
              下载 3D 模型
            </Button>
          )}
        </div>
      )}

      {playError && <NoticeBanner tone="danger">{playError}</NoticeBanner>}
    </>
  );
}
