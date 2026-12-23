/** @file 快照 JSON 文件导出成功后的路径回显、一键复制与系统定位栏。 */
import { Button, CopyButton } from '@zaiji/ui';
import { formatSnapshotByteSize } from '../model/snapshot-json-summary';
import type {
  SnapshotExportResult,
  WebSnapshotDownloadResult,
} from '../services/snapshot-export-bridge';

/** SnapshotExportResultBox 组件属性。 */
export interface SnapshotExportResultBoxProps {
  /** 桌面端异步落盘成功结果。 */
  readonly savedResult: SnapshotExportResult | null;
  /** 网页端触发浏览器下载成功结果。 */
  readonly webSaved: WebSnapshotDownloadResult | null;
  /** 在系统文件管理器中高亮定位文件的回调。 */
  readonly onRevealFile: (path: string) => void;
}

/**
 * 渲染桌面端落盘完整路径（附 CopyButton 与打开位置）或网页端下载反馈。
 * @param props 桌面端/网页端结果及打开位置回调。
 * @returns 状态反馈框，无结果时返回 null。
 */
export function SnapshotExportResultBox({
  savedResult,
  webSaved,
  onRevealFile,
}: SnapshotExportResultBoxProps) {
  if (savedResult) {
    return (
      <div className="snapshot-result-box" role="status">
        <span className="snapshot-result-title">
          导出成功（{formatSnapshotByteSize(savedResult.bytes)}）
        </span>
        <p className="snapshot-result-path">{savedResult.filePath}</p>
        <div className="snapshot-actions-bar">
          <CopyButton value={savedResult.filePath} label="复制路径" copiedLabel="已复制" />
          <Button size="sm" variant="secondary" onClick={() => onRevealFile(savedResult.filePath)}>
            打开所在位置
          </Button>
        </div>
      </div>
    );
  }

  if (webSaved) {
    return (
      <div className="snapshot-result-box" role="status">
        <span className="snapshot-result-title">
          已触发浏览器下载：{webSaved.fileName}（{formatSnapshotByteSize(webSaved.bytes)}）
        </span>
      </div>
    );
  }

  return null;
}
