/**
 * @file 一图流导出弹窗中的保存位置设置行与导出结果路径反馈条。
 */
import { memo } from 'react';
import { Badge, Button } from '@zaiji/ui';
import type { LineupExportDir, LineupExportFeedback } from '../services/lineup-export-service';

/** 保存位置与反馈区块入参。 */
interface LineupExportLocationPanelProps {
  /** 是否运行在桌面端。 */
  readonly desktop: boolean;
  /** 当前保存目录信息。 */
  readonly exportDir: LineupExportDir | null;
  /** 目录操作中标记。 */
  readonly dirBusy: boolean;
  /** 路径是否已复制。 */
  readonly copiedPath: boolean;
  /** 导出/错误反馈信息。 */
  readonly feedback: LineupExportFeedback | null;
  /** 更改目录、恢复默认、复制路径及打开文件位置回调。 */
  readonly onPickDir: () => void;
  readonly onResetDir: () => void;
  readonly onCopyPath: (path: string) => void;
  readonly onRevealFile: (path: string) => void;
}

/**
 * 渲染保存位置设置行与导出后的完整路径提示条。
 * @param props 目录状态、反馈与操作回调。
 * @returns 保存位置配置与反馈区块。
 */
export const LineupExportLocationPanel = memo(function LineupExportLocationPanel({
  desktop,
  exportDir,
  dirBusy,
  copiedPath,
  feedback,
  onPickDir,
  onResetDir,
  onCopyPath,
  onRevealFile,
}: LineupExportLocationPanelProps) {
  const displayDir = desktop ? (exportDir?.dir ?? '正在读取默认保存目录…') : '浏览器默认下载目录';

  return (
    <>
      <div className="lc-export-dir-bar" aria-label="保存位置设置">
        <div className="lc-export-dir-info">
          <span className="lc-export-dir-label">保存位置</span>
          {desktop && exportDir && (
            <Badge tone={exportDir.isCustom ? 'brand' : 'neutral'}>
              {exportDir.isCustom ? '自定义' : '默认'}
            </Badge>
          )}
          <span className="lc-export-dir-path" title={displayDir}>
            {displayDir}
          </span>
        </div>
        {desktop && (
          <div className="lc-export-dir-actions">
            <Button size="sm" variant="secondary" disabled={dirBusy} onClick={onPickDir}>
              更改目录
            </Button>
            {exportDir?.isCustom && (
              <Button size="sm" variant="ghost" disabled={dirBusy} onClick={onResetDir}>
                恢复默认
              </Button>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`lc-export-feedback is-${feedback.kind}`}
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="lc-export-feedback-text">
            {feedback.savedPath ? (
              <>
                已保存至：
                <span className="lc-export-feedback-path">{feedback.savedPath}</span>
              </>
            ) : (
              feedback.message
            )}
          </span>
          {feedback.savedPath && (
            <div className="lc-export-feedback-actions">
              <Button size="sm" variant="secondary" onClick={() => onCopyPath(feedback.savedPath!)}>
                {copiedPath ? '已复制' : '复制路径'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onRevealFile(feedback.savedPath!)}
              >
                打开位置
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
});
