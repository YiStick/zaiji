/** @file 桌崽图鉴式神卡片：委托 @zaiji/game-assets RarityBadge 与 @zaiji/ui Badge/Button/ProgressBar。 */
import type { ComponentProps } from 'react';
import { RarityBadge, type GameRarity } from '@zaiji/game-assets';
import { Badge, Button, ProgressBar } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { PetCharacterId } from '../model/pet-catalog';
import type { PetShikigamiEntry, PetShikigamiSkin } from '../model/pet-shikigami-catalog';
import type { InstalledPetModel, PetDownloadProgress } from '../services/pet-model-bridge';
import { formatDownloadProgress, formatPetBytes } from './pet-display-format';
import '../styles/pet-card.css';

const VALID_RARITIES: ReadonlySet<string> = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', 'SSN']);

/** PetShikigamiCard 的输入与交互契约。 */
interface PetShikigamiCardProps {
  /** 图鉴式神数据条目。 */
  readonly entry: PetShikigamiEntry;
  /** 当前已激活的桌崽模型标识。 */
  readonly activeId: PetCharacterId | null;
  /** 已安装模型索引表。 */
  readonly installedMap: Readonly<Record<string, InstalledPetModel>>;
  /** 正在下载中的模型进度索引表。 */
  readonly downloadingMap: Readonly<Record<string, PetDownloadProgress>>;
  /** 正在切换形象时禁止并发点击。 */
  readonly switching: boolean;
  /** 点击卡片打开式神详情与 3D 预览弹框。 */
  readonly onOpenDetail: (entry: PetShikigamiEntry) => void;
  /** 快捷设为当前桌崽。 */
  readonly onSelectCharacter: (modelId: PetCharacterId) => void;
  /** 快捷触发按需下载。 */
  readonly onDownload: (skin: PetShikigamiSkin) => void;
  /** 快捷取消进行中的下载。 */
  readonly onCancelDownload: (modelId: string) => void;
}

/**
 * 渲染单张式神卡片，采用 Design System 2.0 层次与原版品级徽标，点击主体进入 3D 详情预览。
 * @param props 式神条目、安装与下载状态及操作回调。
 * @returns 式神卡片节点。
 */
export function PetShikigamiCard({
  entry,
  activeId,
  installedMap,
  downloadingMap,
  switching,
  onOpenDetail,
  onSelectCharacter,
  onDownload,
  onCancelDownload,
}: PetShikigamiCardProps) {
  /** primarySkin 优先选取已激活皮肤，其次已安装皮肤，最后默认首款皮肤。 */
  const activeSkin = entry.skins.find(
    (skin) => skin.id === activeId && Boolean(installedMap[skin.id]),
  );
  const installedSkin = entry.skins.find((skin) => Boolean(installedMap[skin.id]));
  const downloadingSkin = entry.skins.find((skin) => Boolean(downloadingMap[skin.id]));
  const primarySkin = activeSkin ?? installedSkin ?? downloadingSkin ?? entry.skins[0];
  const progress = downloadingSkin ? downloadingMap[downloadingSkin.id] : undefined;
  const installedMeta = primarySkin ? installedMap[primarySkin.id] : undefined;
  const isActive = Boolean(activeSkin);
  const isInstalled = Boolean(installedSkin);
  const progressInfo = progress ? formatDownloadProgress(progress) : null;

  const badge: { text: string; tone: ComponentProps<typeof Badge>['tone'] } = !entry.hasModel
    ? { text: '敬请期待', tone: 'neutral' }
    : progressInfo
      ? { text: progressInfo.label, tone: 'info' }
      : isActive
        ? { text: '使用中', tone: 'success' }
        : isInstalled
          ? { text: '已下载', tone: 'brand' }
          : { text: '未下载', tone: 'neutral' };

  const sizeBytes = installedMeta?.sizeBytes ?? primarySkin?.sizeBytes ?? 0;
  const upperRarity = entry.rarity.toUpperCase();

  return (
    <article
      className={`pet-card${isActive ? ' pet-card--active' : ''}${!entry.hasModel ? ' pet-card--coming-soon' : ''}`}
    >
      <Button
        variant="ghost"
        className="pet-card-main z-focusable"
        onClick={() => onOpenDetail(entry)}
        aria-label={`查看 ${entry.name} 详情`}
      >
        <div className="pet-card-media">
          <span className="pet-card-rarity-slot">
            {VALID_RARITIES.has(upperRarity) ? (
              <RarityBadge rarity={upperRarity as GameRarity} size="sm" />
            ) : (
              <Badge tone="neutral">{entry.rarity}</Badge>
            )}
          </span>
          <span className="pet-card-badge-slot">
            <Badge tone={badge.tone}>{badge.text}</Badge>
          </span>
          <AssetImage src={primarySkin?.portrait ?? entry.avatar} alt="" />
        </div>
        <div className="pet-card-body">
          <h2 className="pet-card-title">{entry.name}</h2>
          <p className="pet-card-subtitle">
            {primarySkin ? primarySkin.name : '3D 桌崽模型筹备中'}
          </p>
          {primarySkin && (
            <div className="pet-card-meta z-num">
              <span>{entry.skins.length} 款皮肤</span>
              <span>{primarySkin.actionCount} 个动作</span>
              {sizeBytes > 0 && <span>{formatPetBytes(sizeBytes)}</span>}
            </div>
          )}
        </div>
      </Button>

      {progressInfo && downloadingSkin && (
        <div className="pet-card-progress" role="status">
          <ProgressBar value={progressInfo.percent} />
          <span className="z-num">{progressInfo.label}</span>
        </div>
      )}

      <footer className="pet-card-footer">
        {!entry.hasModel ? (
          <span className="pet-settings-note">敬请期待</span>
        ) : progressInfo && downloadingSkin ? (
          <Button size="sm" variant="ghost" onClick={() => onCancelDownload(downloadingSkin.id)}>
            取消下载
          </Button>
        ) : isActive ? (
          <Button size="sm" variant="secondary" onClick={() => onOpenDetail(entry)}>
            3D 详情
          </Button>
        ) : isInstalled && installedSkin ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={switching}
            onClick={() => onSelectCharacter(installedSkin.id)}
          >
            设为当前
          </Button>
        ) : primarySkin ? (
          <Button size="sm" variant="primary" onClick={() => onDownload(primarySkin)}>
            下载
          </Button>
        ) : null}
      </footer>
    </article>
  );
}
