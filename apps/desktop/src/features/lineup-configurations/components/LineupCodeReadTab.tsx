/**
 * @file 阵容码弹窗「读取与导入」页签：支持游戏官方文字码（#TA# / |TA| / |TACB|）与官方二维码图片解析。
 */
import { memo, useMemo, useState } from 'react';
import { Button, FileTrigger, NoticeBanner, Textarea } from '@zaiji/ui';
import { lineupRecommendations } from '../../lineup-recommendations/catalog';
import { convertRecommendationToLineupDocument } from '../model/lineup-bridge';
import { parseLineupCode } from '../model/lineup-code';
import type { LineupDocument } from '../model/lineup-types';
import { decodeQrFromImageFile } from '../utils/lineup-qr';

/** 读取页签入参。 */
interface LineupCodeReadTabProps {
  /** 本地阵容库文档列表（用于短码反查）。 */
  readonly localDocuments: readonly LineupDocument[];
  /** 导入完整阵容文档、绑定官方短码、复制纯码及关闭弹窗回调。 */
  readonly onImportDocument: (doc: LineupDocument, notice?: string) => void;
  readonly onBindShortCode: (shortCode: string) => void;
  readonly onCopyText: (text: string, label: string) => void;
  readonly onClose: () => void;
}

/**
 * 渲染官方阵容码读取解析区域（含官方二维码图片与游戏文字码解析）。
 * @param props 本地库索引与导入回调。
 * @returns 读取页签内容。
 */
export const LineupCodeReadTab = memo(function LineupCodeReadTab({
  localDocuments,
  onImportDocument,
  onBindShortCode,
  onCopyText,
  onClose,
}: LineupCodeReadTabProps) {
  /** rawInput 为用户粘贴文本；qrStatus 为二维码图片解析反馈。 */
  const [rawInput, setRawInput] = useState('');
  const [qrStatus, setQrStatus] = useState<string | null>(null);

  /** 实时解析游戏官方阵容码。 */
  const parsed = useMemo(
    () =>
      rawInput.trim()
        ? parseLineupCode(rawInput, {
            recommendations: lineupRecommendations,
            localDocuments,
          })
        : null,
    [rawInput, localDocuments],
  );

  /** 上传并解析二维码 PNG/JPG 图片。 */
  async function handleQrUpload(files: readonly File[]): Promise<void> {
    const file = files[0];
    if (!file) return;
    setQrStatus('正在解析二维码图片…');
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setQrStatus('未在图片中识别到有效二维码，请确认截图清晰且未裁切定位角。');
      } else {
        setRawInput(decoded);
        setQrStatus('已成功识别游戏阵容二维码！');
      }
    } catch {
      setQrStatus('读取二维码图片失败，请尝试 PNG/JPG 格式截图。');
    }
  }

  /** 将反查命中的推荐库条目转换为可编辑文档并导入。 */
  function handleImportMatchedRec(recId: string): void {
    const rec = lineupRecommendations.find((item) => item.id === recId);
    if (!rec) return;
    onImportDocument(convertRecommendationToLineupDocument(rec), `已从推荐库导入「${rec.title}」`);
    onClose();
  }

  return (
    <div className="lc-dialog-stack">
      <NoticeBanner tone="info">
        支持上传<strong>游戏内阵容二维码截图</strong>直接离线解析，或粘贴游戏文字码（如{' '}
        <code>|TA|ca2a4e7eef2000160591a6f556778122</code>）自动清洗并反查本地库与推荐库。
      </NoticeBanner>
      <div className="lc-picker-toolbar">
        <FileTrigger
          accept="image/png,image/jpeg,image/webp"
          variant="primary"
          size="sm"
          onFiles={(files) => void handleQrUpload(files)}
        >
          上传二维码图片解析
        </FileTrigger>
        {qrStatus && <span className="lc-panel-sub">{qrStatus}</span>}
      </div>
      <Textarea
        rows={4}
        aria-label="粘贴阵容码输入框"
        placeholder="在此粘贴游戏文字码（如 |TA|ca2a4e7eef2000160591a6f556778122）..."
        value={rawInput}
        onChange={(event) => setRawInput(event.target.value)}
      />
      {parsed && !parsed.ok && <NoticeBanner tone="warning">{parsed.error}</NoticeBanner>}
      {parsed && parsed.ok && parsed.kind === 'ta-long' && (
        <NoticeBanner tone="success">
          <div className="lc-dialog-stack">
            <div>
              <strong>已成功离线解析游戏阵容二维码：{parsed.document.title}</strong>
              （共 {parsed.document.variants.length} 档配置）
            </div>
            <div className="lc-lib-actions">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  onImportDocument(parsed.document);
                  onClose();
                }}
              >
                立即导入工作台编辑
              </Button>
            </div>
          </div>
        </NoticeBanner>
      )}
      {parsed && parsed.ok && parsed.kind === 'ta-short' && (
        <NoticeBanner tone="warning">
          <div className="lc-dialog-stack">
            <div>
              <strong>清洗后游戏文字码：</strong>
              <code>{parsed.normalizedCode}</code>
            </div>
            <div>{parsed.cloudShortCodeNotice}</div>
            <div className="lc-lib-actions">
              {parsed.matched?.source === 'recommendation' && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => handleImportMatchedRec(parsed.matched!.id)}
                >
                  导入匹配的推荐阵容
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  onBindShortCode(parsed.normalizedCode);
                  onClose();
                }}
              >
                绑定到当前档位
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onCopyText(parsed.normalizedCode, '清洗后的官方短码')}
              >
                仅复制纯码
              </Button>
            </div>
          </div>
        </NoticeBanner>
      )}
    </div>
  );
});
