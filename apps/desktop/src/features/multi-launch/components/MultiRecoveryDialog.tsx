/** @file 多开异常恢复详情与孤儿目录治理弹窗，使用 @zaiji/ui 扁平列表原语零卡片嵌套。 */
import { useState, type CSSProperties } from 'react';
import { Badge, Button, ConfirmDialog, Dialog, NoticeBanner } from '@zaiji/ui';
import type {
  ClaimScanReport,
  ClaimedProcess,
  OrphanAccountProfile,
  RecoverySummary,
} from '../model/recovery-types';
import { ClaimableProcessList, OrphanAccountList, recoveryListStyle } from './MultiRecoveryLists';

/** 徽章摘要横向换行容器样式。 */
const badgeRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };

/** MultiRecoveryDialog 的输入契约。 */
interface MultiRecoveryDialogProps {
  /** 是否打开弹窗。 */
  readonly open: boolean;
  /** 关闭弹窗回调。 */
  readonly onClose: () => void;
  /** 冷启动恢复摘要。 */
  readonly summary: RecoverySummary;
  /** 按需扫描返回的候选进程报告。 */
  readonly scanReport: ClaimScanReport | null;
  /** 未登记孤儿账号目录只读诊断列表。 */
  readonly orphans: readonly OrphanAccountProfile[];
  /** 当前正在执行的动作键；非空时禁用并发点击。 */
  readonly busyKey: string;
  /** 最近一次操作错误提示。 */
  readonly error: string;
  /** 最近一次操作成功提示。 */
  readonly feedback: string;
  /** 重新扫描运行中进程与孤儿目录。 */
  readonly onRefresh: () => Promise<void>;
  /** 认领指定候选进程集合。 */
  readonly onClaim: (items: readonly ClaimedProcess[], actionKey: string) => Promise<boolean>;
  /** 一键重挂指定孤儿账号目录。 */
  readonly onReattach: (orphan: OrphanAccountProfile) => Promise<boolean>;
  /** 二次确认后安全清理指定未运行孤儿账号目录。 */
  readonly onPurge: (accountId: string) => Promise<boolean>;
}

/** 渲染恢复状态诊断、确定性进程认领与孤儿目录重挂/清理弹窗。
 * @param props 恢复状态数据与操作回调。
 * @returns 恢复治理弹窗节点。
 */
export function MultiRecoveryDialog({
  open,
  onClose,
  summary,
  scanReport,
  orphans,
  busyKey,
  error,
  feedback,
  onRefresh,
  onClaim,
  onReattach,
  onPurge,
}: MultiRecoveryDialogProps) {
  const [purgingId, setPurgingId] = useState<string | null>(null);
  const busy = busyKey.length > 0;
  const claimable = (scanReport?.claimed ?? []).filter((item) => item.mode !== 'binding');
  const conflicts = scanReport ? scanReport.conflicts : summary.conflicts;
  const deniedPids = scanReport ? scanReport.access_denied_pids : summary.access_denied_pids;

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="多开状态恢复与孤儿目录治理"
        description="仅依据系统内核强特征执行确定性认领与目录重挂，绝不按角色名或窗口标题猜测。"
        size="lg"
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              loading={busyKey === 'scan'}
              onClick={() => void onRefresh()}
            >
              重新扫描
            </Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={onClose}>
              关闭
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error.length > 0 && <NoticeBanner tone="danger">{error}</NoticeBanner>}
          {feedback.length > 0 && <NoticeBanner tone="success">{feedback}</NoticeBanner>}
          {summary.error !== null && <NoticeBanner tone="danger">{summary.error}</NoticeBanner>}

          <div style={badgeRowStyle}>
            {summary.config_loss_guard && <Badge tone="warning">已启用配置防覆盖守卫</Badge>}
            {summary.restored_from_snapshot && <Badge tone="info">已从 L2 快照还原配置</Badge>}
            {summary.restored_from_previous.length > 0 && (
              <Badge tone="info">上一版自愈：{summary.restored_from_previous.join('、')}</Badge>
            )}
            {summary.auto_claimed_windows.length > 0 && (
              <Badge tone="success">自动接管 {summary.auto_claimed_windows.length} 个窗口</Badge>
            )}
            {deniedPids.length > 0 && (
              <Badge tone="warning">无权读取 PID：{deniedPids.join(', ')}</Badge>
            )}
          </div>

          {conflicts.length > 0 && (
            <NoticeBanner tone="warning" title="存在归属冲突（已拒绝自动猜测）">
              <ul style={recoveryListStyle}>
                {conflicts.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </NoticeBanner>
          )}

          <ClaimableProcessList
            items={claimable}
            scanned={scanReport !== null}
            busyKey={busyKey}
            onClaim={onClaim}
          />

          <OrphanAccountList
            orphans={orphans}
            busyKey={busyKey}
            onReattach={onReattach}
            onRequestPurge={setPurgingId}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={purgingId !== null}
        title="确认安全清理孤儿账号目录？"
        description={
          purgingId
            ? `将仅摘除目录 ${purgingId.slice(0, 8)} 内的联接外壳并删除该孤儿目录，绝不触碰原游戏安装目录或桌面文件；目录内遗留的本地登录缓存将无法找回。`
            : ''
        }
        tone="danger"
        confirmLabel="确认清理"
        onClose={() => setPurgingId(null)}
        onConfirm={async () => {
          if (!purgingId) return false;
          return onPurge(purgingId);
        }}
      />
    </>
  );
}
