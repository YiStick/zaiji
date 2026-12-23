/** @file 分区 5：数据与存储设置卡片（历史快照上限 + 本地日志与脱敏诊断包导出）。 */
import { SectionHeader } from '@zaiji/ui';
import type { ArchiveController } from '../account-read/archives';
import { ArchiveSettings } from './ArchiveSettings';
import { DiagnosticsControls } from './DiagnosticsControls';
import './settings-panel.css';

/** DataStorageSettings 的输入与交互契约。 */
export interface DataStorageSettingsProps {
  /** 由应用持有的本机归档控制器。 */
  readonly archive: ArchiveController;
  /** 正在检测或读取账号时暂不变更归档上限。 */
  readonly busy: boolean;
}

/**
 * 渲染分区 5「数据与存储」：汇总本机历史快照留存上限、日志目录与脱敏诊断包导出。
 * @param props 本地归档控制器与读取忙碌状态。
 * @returns 数据与存储设置分区卡片。
 */
export function DataStorageSettings({ archive, busy }: DataStorageSettingsProps) {
  return (
    <section
      className="panel settings-section data-storage-settings"
      aria-labelledby="data-storage-settings-title"
    >
      <SectionHeader
        id="data-storage-settings-title"
        title="数据与存储"
        description="管理本地角色历史快照的保存上限，以及运行日志目录和脱敏诊断包导出。"
      />

      <div className="settings-group-stack">
        <ArchiveSettings archive={archive} busy={busy} embedded />
        <div className="settings-divider" />
        <DiagnosticsControls />
      </div>
    </section>
  );
}
