/** @file 阵容详情官方 #TA# 二维码展示与本地 PNG 下载区块；无核实配装时提示复制 |TA| 短码导入。 */
import { useEffect, useMemo, useRef } from 'react';
import { Button, CopyButton } from '@zaiji/ui';
import {
  createTitledQrCanvas,
  downloadCanvasPng,
  drawQrToCanvas,
} from '../../../shared/utils/qr-code';
import { resolveRecommendationQrLongCode } from '../../lineup-configurations/recommendation-qr';
import type { RecommendationQrCodeSource } from '../../lineup-configurations/recommendation-qr';
import type { LineupRecommendation } from '../model/recommendation-types';

/** 二维码区块的输入契约。 */
interface RecommendationQrSectionProps {
  /** 当前打开详情的推荐阵容条目。 */
  readonly entry: LineupRecommendation;
}

/** 两种官方 #TA# 二维码来源的徽章、副标题与说明配置。 */
const QR_SOURCE_META: Readonly<
  Record<
    RecommendationQrCodeSource,
    {
      readonly badge: string;
      readonly badgeClass: string;
      readonly subtitle: string;
      readonly description: string;
    }
  >
> = {
  builtin: {
    badge: '原稿 #TA# 二维码',
    badgeClass: ' is-builtin',
    subtitle: '原稿 #TA# 二维码 · 崽记',
    description:
      '使用内置已核实的游戏原生 #TA# 离线长码生成，可下载 PNG 图片后在游戏内扫码直接导入。',
  },
  generated: {
    badge: '核实配装生成 #TA#',
    badgeClass: '',
    subtitle: '核实配装生成 #TA# · 崽记',
    description:
      '基于已核实的御魂套装、主属性与契灵配置自动编码生成，可在游戏内扫码导入后微调面板。',
  },
};

/** 清理文件名中的非法路径字符。@param title 阵容标题。@returns 可安全保存的文件名片段。 */
function sanitizeFilename(title: string): string {
  const cleaned = title.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'yys-lineup';
}

/**
 * 渲染官方 #TA# 二维码预览、PNG 下载与复制按钮；纯 |TA| 无配装时如实说明。
 * @param props 当前推荐阵容条目。
 * @returns 配置详情内的二维码区块。
 */
export function RecommendationQrSection({ entry }: RecommendationQrSectionProps) {
  /** canvasRef 挂载内联二维码画布，qrData 解析可用 #TA# 长码与来源标识。 */
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrData = useMemo(() => resolveRecommendationQrLongCode(entry), [entry]);

  useEffect(() => {
    if (!qrData || !canvasRef.current) return;
    drawQrToCanvas(canvasRef.current, qrData.taLongCode, 156);
  }, [qrData]);

  /** meta 为当前二维码来源对应的文案与样式配置。 */
  const meta = qrData ? QR_SOURCE_META[qrData.source] : null;

  /** 生成带白边与阵容标题的高清 PNG 并触发浏览器下载。 */
  function handleDownloadPng(): void {
    if (!qrData || !meta) return;
    const cardCanvas = createTitledQrCanvas(qrData.taLongCode, entry.title, meta.subtitle);
    if (!cardCanvas) return;
    downloadCanvasPng(cardCanvas, `${sanitizeFilename(entry.title)}-TA二维码.png`);
  }

  return (
    <section className="recommendation-detail-section" aria-label="官方 #TA# 阵容二维码">
      <h3>官方 #TA# 阵容二维码</h3>
      {qrData && meta ? (
        <div className="recommendation-qr-card">
          <div className="recommendation-qr-frame">
            <canvas
              ref={canvasRef}
              width={156}
              height={156}
              className="recommendation-qr-canvas"
              aria-label={`${entry.title} 官方 #TA# 二维码`}
            />
          </div>
          <div className="recommendation-qr-info">
            <div className="recommendation-qr-head">
              <span className={`recommendation-qr-badge${meta.badgeClass}`}>{meta.badge}</span>
            </div>
            <p className="recommendation-qr-note">{meta.description}</p>
            <div className="recommendation-qr-actions">
              <Button size="sm" variant="primary" onClick={handleDownloadPng}>
                下载二维码 PNG
              </Button>
              <CopyButton value={qrData.taLongCode} label="复制 #TA# 长码" variant="secondary" />
            </div>
          </div>
        </div>
      ) : (
        <div className="recommendation-qr-empty">
          <p>当前暂无 #TA# 二维码，可复制下方 |TA| 码在游戏内导入。</p>
        </div>
      )}
    </section>
  );
}
