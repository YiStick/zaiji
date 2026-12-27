/** @file 帮助页应用增量更新卡片：展示当前版本、启动自动检查开关、镜像加速配置、增量体积对照与实时更新进度。 */
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Badge, Button, Card, Checkbox, Input, NoticeBanner, ProgressBarBlock } from '@zaiji/ui';
import {
  calcDeltaSavingsPercent,
  formatUpdateBytes,
  validateUpdateMirrorPrefix,
  type AppUpdateCheckResult,
} from '../model/update-types';
import {
  cancelAppUpdateInstall,
  checkForAppUpdate,
  confirmRelaunchAfterUpdate,
  hydrateAppUpdateState,
  startAppUpdateInstall,
  updateAppUpdaterConfig,
  useAppUpdateStore,
} from '../store/app-update-store';

const COL: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 };
const ROW: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const BETWEEN: CSSProperties = { ...ROW, justifyContent: 'space-between' };
const META: CSSProperties = { fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)', margin: 0 };

function renderStatusBadge(checking: boolean, check: AppUpdateCheckResult | null) {
  if (checking) return <Badge tone="info">检查中…</Badge>;
  if (check?.status === 'ready-to-restart')
    return <Badge tone="success">v{check.latestVersion} 待重启生效</Badge>;
  if (check?.status === 'available')
    return <Badge tone="info">发现新版本 v{check.latestVersion}</Badge>;
  if (check?.status === 'up-to-date') return <Badge tone="success">已是最新</Badge>;
  if (check?.status === 'unconfigured') return <Badge tone="neutral">未启用在线校验</Badge>;
  return <Badge tone="neutral">待检查</Badge>;
}

/** 渲染帮助中心的版本检查与增量更新卡片。 */
export function AppUpdateCard() {
  const store = useAppUpdateStore();
  const [showMirror, setShowMirror] = useState(false);
  const [mirrorDraft, setMirrorDraft] = useState(store.config.mirrorPrefix);
  const [configNotice, setConfigNotice] = useState('');

  useEffect(() => {
    void hydrateAppUpdateState();
  }, []);
  useEffect(() => {
    setMirrorDraft(store.config.mirrorPrefix);
  }, [store.config.mirrorPrefix]);

  const check = store.checkResult;
  const available = check?.status === 'available';
  const pendingRestart =
    check?.status === 'ready-to-restart' || Boolean(store.applyResult?.needsRestart);
  const savings = available ? calcDeltaSavingsPercent(check.deltaBytes, check.fullBytes) : null;

  async function handleToggleAutoCheck(checked: boolean): Promise<void> {
    setConfigNotice('');
    if (await updateAppUpdaterConfig({ ...store.config, autoCheckOnStartup: checked })) {
      setConfigNotice(checked ? '已开启启动自动检查更新。' : '已关闭启动自动检查更新。');
    }
  }

  async function handleSaveMirror(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const invalid = validateUpdateMirrorPrefix(mirrorDraft);
    if (invalid) return setConfigNotice(invalid);
    if (await updateAppUpdaterConfig({ ...store.config, mirrorPrefix: mirrorDraft })) {
      setConfigNotice('镜像加速设置已保存。');
    }
  }

  return (
    <Card style={{ ...COL, gap: 12 }}>
      <div style={BETWEEN}>
        <div style={ROW}>
          <strong>版本检查与增量更新</strong>
          <Badge tone="neutral">
            当前版本：
            {store.versionStatus === 'ready' && store.currentVersion
              ? `v${store.currentVersion}`
              : store.versionStatus === 'unavailable'
                ? 'Web 预览未启用'
                : store.versionStatus === 'failed'
                  ? '读取失败'
                  : '读取中'}
          </Badge>
          {renderStatusBadge(store.checking, check)}
        </div>
        <div style={ROW}>
          <Button
            size="sm"
            variant={available ? 'secondary' : 'primary'}
            loading={store.checking}
            disabled={store.checking || store.updating || pendingRestart}
            onClick={() => void checkForAppUpdate('manual')}
          >
            {store.checking ? '检查中…' : '检查更新'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setShowMirror((prev) => !prev)}>
            {showMirror ? '收起镜像设置' : '镜像加速'}
          </Button>
        </div>
      </div>

      <div style={BETWEEN}>
        <Checkbox
          checked={store.config.autoCheckOnStartup}
          disabled={store.updating}
          label="启动客户端时默认自动检查一次更新（后台静默，不打断使用）"
          onChange={(checked) => void handleToggleAutoCheck(checked)}
        />
        {store.lastCheckedAt && <span style={META}>上次检查：{store.lastCheckedAt}</span>}
      </div>

      {showMirror && (
        <form onSubmit={(event) => void handleSaveMirror(event)} style={ROW}>
          <Input
            controlSize="sm"
            type="url"
            aria-label="更新镜像加速前缀"
            placeholder="可选国内镜像前缀，例如：https://ghproxy.net/（留空直连 GitHub）"
            value={mirrorDraft}
            onChange={(event) => setMirrorDraft(event.target.value)}
            style={{ flex: '1 1 280px' }}
          />
          <Button type="submit" size="sm" variant="secondary" disabled={store.updating}>
            保存镜像
          </Button>
        </form>
      )}

      {available && check && (
        <div style={COL}>
          <NoticeBanner tone="info">
            {check.mode === 'delta'
              ? `新版本 v${check.latestVersion} 支持增量差分更新：仅需下载 ${formatUpdateBytes(check.deltaBytes)}（完整包 ${formatUpdateBytes(check.fullBytes)}${savings ? `，节省约 ${savings}% 流量` : ''}），全程校验 Ed25519 签名与 SHA-256。`
              : `新版本 v${check.latestVersion} 可用（完整安全覆盖包 ${formatUpdateBytes(check.fullBytes)}）。${check.fallbackReason ?? ''}`}
          </NoticeBanner>
          {check.notes && <p style={{ ...META, whiteSpace: 'pre-wrap' }}>{check.notes}</p>}
          <div style={ROW}>
            {!store.updating && !store.applyResult?.needsRestart && (
              <Button
                size="sm"
                variant="primary"
                disabled={!check.canAutoApply}
                onClick={() => void startAppUpdateInstall(false)}
              >
                {check.mode === 'delta' ? '立即增量更新' : '下载并覆盖升级'}
              </Button>
            )}
            {store.updating && (
              <Button size="sm" variant="secondary" onClick={() => void cancelAppUpdateInstall()}>
                取消下载
              </Button>
            )}
            {store.applyResult?.needsRestart && (
              <Button size="sm" variant="primary" onClick={() => void confirmRelaunchAfterUpdate()}>
                立即重启完成更新
              </Button>
            )}
          </div>
        </div>
      )}

      {store.progress && (
        <ProgressBarBlock
          variant="plain"
          label={store.progress.message}
          progressLabel="应用更新进度"
          value={store.progress.totalBytes ? store.progress.downloadedBytes : undefined}
          max={store.progress.totalBytes ?? 0}
          indeterminateText="处理中"
          detail={`${formatUpdateBytes(store.progress.downloadedBytes)}${store.progress.totalBytes ? ` / ${formatUpdateBytes(store.progress.totalBytes)}` : ''}`}
        />
      )}

      {!available && check?.status === 'ready-to-restart' && (
        <div style={ROW}>
          <Button size="sm" variant="primary" onClick={() => void confirmRelaunchAfterUpdate()}>
            立即重启完成更新
          </Button>
        </div>
      )}
      {store.applyResult && <NoticeBanner tone="success">{store.applyResult.message}</NoticeBanner>}
      {!available && check?.message && <NoticeBanner tone="info">{check.message}</NoticeBanner>}
      {configNotice && <NoticeBanner tone="info">{configNotice}</NoticeBanner>}
      {store.error && <NoticeBanner tone="danger">更新失败：{store.error}</NoticeBanner>}
    </Card>
  );
}
