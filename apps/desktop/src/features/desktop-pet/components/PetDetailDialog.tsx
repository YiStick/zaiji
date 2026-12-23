/** @file 式神详情与交互式 3D 预览弹框，组合左侧 3D 舞台、皮肤切换与右侧摘要、动作试播。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ConfirmDialog, Dialog } from '@zaiji/ui';
import type { PetCharacterId } from '../model/pet-catalog';
import type { PetAnimationClipInfo } from '../model/pet-performances';
import type { PetRenderPrecision } from '../model/pet-render-precision';
import type { PetShikigamiEntry, PetShikigamiSkin } from '../model/pet-shikigami-catalog';
import { loadPetAnimations } from '../services/pet-animations-service';
import type { InstalledPetModel, PetDownloadProgress } from '../services/pet-model-bridge';
import { requestPetPerformance } from '../services/pet-performance-bridge';
import { PetActionList } from './PetActionList';
import { PetDetailSummaryPanel } from './PetDetailSummaryPanel';
import { PetPreviewCanvas, type PetPreviewHandle } from './PetPreviewCanvas';
import '../styles/pet-detail-dialog.css';

/** PetDetailDialog 的输入与操作契约。 */
interface PetDetailDialogProps {
  readonly entry: PetShikigamiEntry;
  readonly activeId: PetCharacterId | null;
  readonly petEnabled: boolean;
  readonly installedMap: Readonly<Record<string, InstalledPetModel>>;
  readonly downloadingMap: Readonly<Record<string, PetDownloadProgress>>;
  readonly switching: boolean;
  readonly renderPrecision?: PetRenderPrecision;
  readonly onSelectCharacter: (id: PetCharacterId) => Promise<void>;
  readonly onDownload: (skin: PetShikigamiSkin) => Promise<unknown>;
  readonly onCancelDownload: (modelId: string) => Promise<void>;
  readonly onRemoveModel: (modelId: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/**
 * 展示式神双栏详情弹框：左侧 3D 预览与皮肤切换，右侧状态摘要、操作行及动作试播列表。
 * @param props 式神条目、安装与桌宠状态及操作回调。
 * @returns 宽幅详情弹框节点。
 */
export function PetDetailDialog({
  entry,
  activeId,
  petEnabled,
  installedMap,
  downloadingMap,
  switching,
  renderPrecision,
  onSelectCharacter,
  onDownload,
  onCancelDownload,
  onRemoveModel,
  onClose,
}: PetDetailDialogProps) {
  /** defaultSkinIndex 优先定位到当前使用或已安装的皮肤。 */
  const defaultSkinIndex = useMemo(() => {
    const activeIdx = entry.skins.findIndex((s) => s.id === activeId);
    if (activeIdx >= 0) return activeIdx;
    const installedIdx = entry.skins.findIndex((s) => Boolean(installedMap[s.id]));
    return installedIdx >= 0 ? installedIdx : 0;
  }, [activeId, entry.skins, installedMap]);

  const [skinIndex, setSkinIndex] = useState(defaultSkinIndex);
  const [clips, setClips] = useState<PetAnimationClipInfo[]>([]);
  const [selectedClip, setSelectedClip] = useState('');
  const [playError, setPlayError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stageRef = useRef<PetPreviewHandle>(null);

  const skin = entry.skins[skinIndex] ?? entry.skins[0];
  const installedMeta = skin ? installedMap[skin.id] : undefined;
  const isInstalled = Boolean(installedMeta);
  const isActive = Boolean(skin && isInstalled && activeId === skin.id);
  const progress = skin ? downloadingMap[skin.id] : undefined;

  useEffect(() => {
    if (!skin) {
      setClips([]);
      setSelectedClip('');
      return;
    }
    const abort = new AbortController();
    void loadPetAnimations(skin.id, abort.signal)
      .then((list) => {
        if (abort.signal.aborted) return;
        setClips(list);
        setSelectedClip(list[0]?.id ?? '');
      })
      .catch(() => {});
    return () => abort.abort();
  }, [skin]);

  /** 接收 GLB 实时解码的动作清单与时长。@param loaded 真实解码动作列表。@returns 无返回值。 */
  const handleClipsLoaded = useCallback((loaded: PetAnimationClipInfo[]) => {
    if (loaded.length > 0) {
      setClips(loaded);
      setSelectedClip((prev) => (loaded.some((c) => c.id === prev) ? prev : loaded[0].id));
    }
  }, []);

  /** 选中动作并在左侧 3D 舞台试播。@param clipId 动作标识。@returns 无返回值。 */
  function handlePreviewClip(clipId: string): void {
    setSelectedClip(clipId);
    setPlayError('');
    stageRef.current?.playAction(clipId);
  }

  /** 将当前动作发送到桌面独立宠窗播放。@returns 发送任务。 */
  async function handlePlayInPet(): Promise<void> {
    if (!skin || !selectedClip) return;
    setPlayError('');
    try {
      await requestPetPerformance(skin.id, selectedClip);
    } catch (reason) {
      setPlayError(`桌宠播放动作失败：${String(reason)}`);
    }
  }

  return (
    <>
      <Dialog
        open
        title={`${entry.name}${skin ? ` · ${skin.name}` : ''}`}
        size="xl"
        className="pet-detail-dialog"
        onClose={onClose}
      >
        <div className="pet-detail-grid">
          <div className="pet-detail-left">
            <PetPreviewCanvas
              entry={entry}
              skin={skin}
              installed={isInstalled}
              progress={progress}
              renderPrecision={renderPrecision}
              stageRef={stageRef}
              onClipsLoaded={handleClipsLoaded}
              onActionChange={setSelectedClip}
              onDownload={(target) => void onDownload(target)}
              onCancelDownload={(modelId) => void onCancelDownload(modelId)}
            />
            {entry.skins.length > 0 && (
              <div className="pet-skin-pills" role="group" aria-label="切换皮肤">
                {entry.skins.map((item, idx) => (
                  <Button
                    key={item.id}
                    size="xs"
                    variant="secondary"
                    shape="pill"
                    className={`pet-filter-pill${idx === skinIndex ? ' active' : ''}`}
                    active={idx === skinIndex}
                    onClick={() => setSkinIndex(idx)}
                  >
                    {item.name}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div className="pet-detail-right">
            <PetDetailSummaryPanel
              skin={skin}
              installedMeta={installedMeta}
              progress={progress}
              isActive={isActive}
              petEnabled={petEnabled}
              switching={switching}
              hasSelectedClip={Boolean(selectedClip)}
              playError={playError}
              onSelectCharacter={() => {
                if (skin) void onSelectCharacter(skin.id);
              }}
              onPlayInPet={() => void handlePlayInPet()}
              onRequestDelete={() => setConfirmDelete(true)}
              onDownload={() => {
                if (skin) void onDownload(skin);
              }}
              onCancelDownload={() => {
                if (skin) void onCancelDownload(skin.id);
              }}
            />
            <PetActionList
              clips={clips}
              selectedClip={selectedClip}
              installed={isInstalled}
              onSelectClip={handlePreviewClip}
            />
          </div>
        </div>
      </Dialog>
      {confirmDelete && skin && (
        <ConfirmDialog
          open
          title={`清理 ${entry.name} · ${skin.name}`}
          description="将从本机磁盘删除该 3D 模型文件以释放空间，之后可随时重新下载。"
          confirmLabel="确认清理"
          pendingLabel="正在清理…"
          errorMessage="清理本地模型失败，请重试。"
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => onRemoveModel(skin.id)}
        />
      )}
    </>
  );
}
