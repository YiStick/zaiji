/** @file 庭院背景绘卷展示模式与缓存版本管理面板（嵌入主题设置分区）。 */
import { useEffect, useState } from 'react';
import { Badge, Button, Card, SegmentedControl } from '@zaiji/ui';
import type { BannerDisplayMode } from '../../shared/stores/appearance-store';
import { updateAppearanceState, useAppearanceStore } from '../../shared/stores/appearance-store';
import type { OfficialBannerManifestDto } from './official-banner-client';
import {
  FALLBACK_BANNER_MANIFEST,
  fetchBannerManifest,
  hasTauriBannerBridge,
  mutateBannerManifest,
  syncBannerManifest,
} from './official-banner-client';

/** 庭院绘卷展示策略选项列表。 */
const BANNER_MODE_OPTIONS: readonly {
  readonly value: BannerDisplayMode;
  readonly label: string;
}[] = [
  { value: 'auto', label: '自动跟随最新' },
  { value: 'manual', label: '手动固定版本' },
  { value: 'off', label: '关闭绘卷粒子' },
];

/**
 * 渲染工作台庭院背景绘卷展示策略、官网同步与多版本切换清理控件。
 * @returns 庭院背景绘卷管理区块。
 */
export function OfficialBannerSettings() {
  const appearance = useAppearanceStore();
  const [manifest, setManifest] = useState<OfficialBannerManifestDto>(FALLBACK_BANNER_MANIFEST);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchBannerManifest()
      .then((loaded) => {
        if (active) setManifest(loaded);
      })
      .catch((reason: unknown) => {
        if (active) setStatusMsg(`读取本地绘卷列表失败：${String(reason)}`);
      });
    return () => {
      active = false;
    };
  }, []);

  /** 手动触发官网首屏绘卷检查与去重同步。 */
  async function handleForceSync(): Promise<void> {
    if (busy) return;
    if (!hasTauriBannerBridge()) {
      setStatusMsg('桌面端运行环境下可在线同步每周三官网首屏绘卷。');
      return;
    }
    setBusy(true);
    try {
      setManifest(await syncBannerManifest(true));
      setStatusMsg('已完成官网绘卷检查与去重同步。');
    } catch (reason) {
      setStatusMsg(`同步官网绘卷失败：${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }

  /** 切换当前使用的背景绘卷版本。@param bannerId 目标绘卷编号。 */
  async function handleSelectBanner(bannerId: string): Promise<void> {
    if (busy) return;
    if (!hasTauriBannerBridge()) {
      setManifest((prev) => ({ ...prev, activeId: bannerId }));
      return;
    }
    setBusy(true);
    try {
      setManifest(await mutateBannerManifest('set_active_official_banner', bannerId));
      setStatusMsg('');
    } catch (reason) {
      setStatusMsg(`切换背景绘卷失败：${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }

  /** 清理指定的非当前缓存绘卷。@param bannerId 目标绘卷编号。 */
  async function handleRemoveBanner(bannerId: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      setManifest(await mutateBannerManifest('remove_cached_banner', bannerId));
      setStatusMsg('已清理缓存绘卷版本。');
    } catch (reason) {
      setStatusMsg(`清理缓存绘卷失败：${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-group-stack">
      <div className="settings-sub-header">
        <h3 className="settings-sub-title">庭院背景绘卷</h3>
        <p className="settings-sub-desc">
          管理工作台背景绘卷的展示方式与本地缓存版本，桌面端每周三自动检查官网更新。
        </p>
      </div>

      <div className="settings-row-line">
        <SegmentedControl<BannerDisplayMode>
          ariaLabel="绘卷展示模式"
          value={appearance.bannerMode}
          onChange={(bannerMode) => updateAppearanceState({ bannerMode })}
          options={BANNER_MODE_OPTIONS}
        />
        <Button
          size="sm"
          variant="secondary"
          loading={busy}
          disabled={busy}
          onClick={() => void handleForceSync()}
        >
          立即检查官网绘卷
        </Button>
      </div>

      <div className="settings-banner-grid">
        {manifest.items.map((item) => {
          const active = item.id === manifest.activeId;
          return (
            <Card key={item.id} surface="recessed" className="settings-banner-card">
              <div className="settings-banner-info">
                <div className="settings-banner-name" title={item.title}>
                  {item.title}
                </div>
                <div className="settings-banner-date">{item.fetchedAt}</div>
              </div>
              <div className="settings-banner-actions">
                {active ? (
                  <Badge tone="brand">当前使用</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void handleSelectBanner(item.id)}
                  >
                    选用
                  </Button>
                )}
                {!active && !item.builtin && (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void handleRemoveBanner(item.id)}
                  >
                    清理
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {statusMsg && (
        <p role="status" className="settings-status-note">
          {statusMsg}
        </p>
      )}
    </div>
  );
}
