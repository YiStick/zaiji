/** @file 本地日志目录打开与脱敏诊断包导出操作区块（嵌入数据与存储分区）。 */
import { useState } from 'react';
import { Button } from '@zaiji/ui';
import {
  exportClientDiagnosticBundle,
  openClientLogsDirectory,
} from '../../shared/logging/client-logger';

/**
 * 渲染本地运行日志目录入口与脱敏诊断压缩包导出按钮。
 * @returns 日志与诊断工具区块。
 */
export function DiagnosticsControls() {
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleOpenLogs = (): void => {
    if (busy) return;
    setBusy(true);
    void openClientLogsDirectory()
      .then((dir) =>
        setStatusMsg(dir ? `已打开日志目录：${dir}` : '仅桌面客户端支持打开本地日志目录。'),
      )
      .catch((reason: unknown) => setStatusMsg(`打开日志目录失败：${String(reason)}`))
      .finally(() => setBusy(false));
  };

  const handleExportBundle = (): void => {
    if (busy) return;
    setBusy(true);
    void exportClientDiagnosticBundle()
      .then((zipPath) =>
        setStatusMsg(zipPath ? `诊断包已导出：${zipPath}` : '仅桌面客户端支持导出诊断压缩包。'),
      )
      .catch((reason: unknown) => setStatusMsg(`导出诊断包失败：${String(reason)}`))
      .finally(() => setBusy(false));
  };

  return (
    <div className="settings-group-stack">
      <div className="settings-sub-header">
        <h3 className="settings-sub-title">运行日志与诊断</h3>
        <p className="settings-sub-desc">
          遇到异常时可打开本地日志目录排查，或一键打包脱敏后的诊断日志反馈问题。
        </p>
      </div>

      <div className="settings-actions-row">
        <Button size="sm" variant="secondary" disabled={busy} onClick={handleOpenLogs}>
          打开本地日志目录
        </Button>
        <Button size="sm" variant="primary" disabled={busy} onClick={handleExportBundle}>
          导出脱敏诊断包 (.zip)
        </Button>
      </div>

      {statusMsg && (
        <p role="status" className="settings-status-note">
          {statusMsg}
        </p>
      )}
    </div>
  );
}
