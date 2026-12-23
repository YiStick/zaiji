/** @file 多开页顶部轻量恢复提示横幅：正常态返回 null，异常或待恢复态提供一键打开治理弹窗。 */
import { useState } from 'react';
import { Button, NoticeBanner } from '@zaiji/ui';
import { useMultiRecovery } from '../hooks/useMultiRecovery';
import { buildRecoveryBannerText } from '../model/recovery-types';
import type { WindowProfile } from '../model/window-types';
import { MultiRecoveryDialog } from './MultiRecoveryDialog';

/** MultiRecoveryBanner 的输入契约。 */
interface MultiRecoveryBannerProps {
  /** 当前保存的游戏安装根目录。 */
  readonly gameRoot: string;
  /** 当前多开窗口配置列表。 */
  readonly profiles: readonly WindowProfile[];
  /** 认领或重挂后刷新账号档案列表。 */
  readonly onRefreshAccounts: () => Promise<void>;
}

/** 仅在存在异常恢复提示、待认领进程、孤儿目录、冲突或无权进程时渲染提示横幅。
 * @param props 游戏目录、窗口配置与刷新回调。
 * @returns 警告横幅与治理弹窗，或正常态下的 null。
 */
export function MultiRecoveryBanner({
  gameRoot,
  profiles,
  onRefreshAccounts,
}: MultiRecoveryBannerProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const recovery = useMultiRecovery({ gameRoot, profiles, onRefreshAccounts });

  if (!recovery.hasAttention || !recovery.summary) return null;

  /** 打开治理弹窗时按需触发一次确定性进程扫描与孤儿目录诊断。 */
  const handleOpenDialog = (): void => {
    setDialogOpen(true);
    void recovery.refreshDetails();
  };

  return (
    <>
      <NoticeBanner
        tone="warning"
        title="多开恢复提醒"
        action={
          <Button size="sm" variant="secondary" onClick={handleOpenDialog}>
            查看与恢复
          </Button>
        }
      >
        {buildRecoveryBannerText(recovery.summary)}
      </NoticeBanner>
      <MultiRecoveryDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        summary={recovery.summary}
        scanReport={recovery.scanReport}
        orphans={recovery.orphans}
        busyKey={recovery.busyKey}
        error={recovery.error}
        feedback={recovery.feedback}
        onRefresh={recovery.refreshDetails}
        onClaim={recovery.claimItems}
        onReattach={recovery.reattachOrphan}
        onPurge={recovery.purgeOrphan}
      />
    </>
  );
}
