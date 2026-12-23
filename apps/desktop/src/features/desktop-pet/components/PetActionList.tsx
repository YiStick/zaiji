/** @file 桌崽详情弹框右侧动作明细区，支持常用/全部动作切换、时长展示与点击 3D 试播。 */
import { useMemo, useState } from 'react';
import { Button } from '@zaiji/ui';
import type { PetAnimationClipInfo } from '../model/pet-performances';

/** PetActionList 的输入与交互契约。 */
interface PetActionListProps {
  /** 当前皮肤的动作详情清单。 */
  readonly clips: readonly PetAnimationClipInfo[];
  /** 当前正在预览或选中的动作标识。 */
  readonly selectedClip: string;
  /** 模型是否已下载，未下载时禁用 3D 试播按钮。 */
  readonly installed: boolean;
  /** 点击某条动作时触发试播与选中。 */
  readonly onSelectClip: (clipId: string) => void;
}

/**
 * 展示式神模型包含的动作总数、常用/全部分组与时长，点击即可在左侧 3D 舞台试播。
 * @param props 动作列表、选中态、安装态及点击回调。
 * @returns 动作明细区块。
 */
export function PetActionList({
  clips,
  selectedClip,
  installed,
  onSelectClip,
}: PetActionListProps) {
  /** tab 在常用动作与全部动作间切换，默认优先展示精选常用动作。 */
  const [tab, setTab] = useState<'featured' | 'all'>('featured');
  const featuredClips = useMemo(() => clips.filter((clip) => clip.featured), [clips]);
  const visibleClips = tab === 'featured' && featuredClips.length > 0 ? featuredClips : clips;

  return (
    <section className="pet-action-section" aria-label="动作明细">
      <div className="pet-action-header">
        <h3>动作明细（共 {clips.length} 个动作）</h3>
        {featuredClips.length > 0 && featuredClips.length < clips.length && (
          <div className="pet-pill-group" role="tablist" aria-label="动作分组">
            <Button
              size="xs"
              variant="secondary"
              shape="pill"
              role="tab"
              aria-selected={tab === 'featured'}
              className={`pet-filter-pill${tab === 'featured' ? ' active' : ''}`}
              onClick={() => setTab('featured')}
            >
              常用动作 ({featuredClips.length})
            </Button>
            <Button
              size="xs"
              variant="secondary"
              shape="pill"
              role="tab"
              aria-selected={tab === 'all'}
              className={`pet-filter-pill${tab === 'all' ? ' active' : ''}`}
              onClick={() => setTab('all')}
            >
              全部动作 ({clips.length})
            </Button>
          </div>
        )}
      </div>

      {!installed && (
        <p className="pet-settings-note">下载 3D 模型后，点击下方动作即可在左侧舞台实时试播。</p>
      )}

      {visibleClips.length === 0 ? (
        <p className="pet-settings-note">暂无可展示的动作明细。</p>
      ) : (
        <div className="pet-action-list" role="group" aria-label="可试播动作列表">
          {visibleClips.map((clip) => (
            <Button
              key={clip.id}
              size="auto"
              variant="secondary"
              className="pet-action-item"
              active={selectedClip === clip.id}
              disabled={!installed}
              onClick={() => onSelectClip(clip.id)}
            >
              <span>{clip.label}</span>
              <span className="pet-action-duration">
                {clip.duration > 0 ? `${clip.duration.toFixed(1)}s` : '--'}
              </span>
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
