/**
 * @file 阵容码弹窗「生成与导出」页签：游戏官方 #TA# 长码与二维码 PNG、|TA| 短码绑定及字段支持对照表。
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Input,
  QrCodeCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@zaiji/ui';
import { cleanOfficialShortCode, encodeTaLongCode } from '../model/lineup-code';
import type { LineupDocument, LineupVariant } from '../model/lineup-types';
import {
  resolveHeroDisplay,
  resolveHunlingDisplay,
  resolveRoleDisplay,
} from '../utils/lineup-display';
import { downloadCanvasPng, drawQrToCanvas } from '../utils/lineup-qr';

/** 生成页签入参。 */
interface LineupCodeGenerateTabProps {
  /** 当前阵容文档与档位。 */
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  /** 保存绑定的官方短码。 */
  readonly onBindShortCode: (shortCode: string) => void;
  /** 复制文本并提示用户。 */
  readonly onCopyText: (text: string, label: string) => void;
}

/**
 * 渲染游戏官方阵容码实时生成区、可下载的 #TA# 二维码及官方字段覆盖对照表。
 * @param props 文档、档位与绑定/复制回调。
 * @returns 生成页签主体。
 */
export const LineupCodeGenerateTab = memo(function LineupCodeGenerateTab({
  doc,
  variant,
  onBindShortCode,
  onCopyText,
}: LineupCodeGenerateTabProps) {
  /** qrCanvasRef 关联实时二维码画布，bindInput 保存待绑定的官方短码输入。 */
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bindInput, setBindInput] = useState(variant.officialShortCode);

  useEffect(() => {
    setBindInput(variant.officialShortCode);
  }, [variant.officialShortCode]);

  /** 实时编码游戏官方 #TA# 离线长码（异常元数据降级为空载荷防止崩溃）。 */
  const taEncoded = useMemo(() => {
    try {
      return encodeTaLongCode(doc, variant.id);
    } catch {
      return { code: '', rawByteLength: 0, compressedByteLength: 0, unsupportedByTaFields: [] };
    }
  }, [doc, variant.id]);

  useEffect(() => {
    if (qrCanvasRef.current) {
      drawQrToCanvas(qrCanvasRef.current, taEncoded.code, 148);
    }
  }, [taEncoded.code]);

  const heroSummary = variant.slots.map((slot) => resolveHeroDisplay(slot.heroId).name).join(' · ');
  const roleInfo = resolveRoleDisplay(variant.onmyoji.roleId);
  const hunInfo = resolveHunlingDisplay(variant.onmyoji.hunlingId, variant.onmyoji.hunlingShiny);

  /** 清洗并保存官方 |TA| 短码绑定。 */
  function handleSaveBind(): void {
    const cleaned = bindInput.trim() ? (cleanOfficialShortCode(bindInput) ?? bindInput.trim()) : '';
    onBindShortCode(cleaned);
  }

  return (
    <div className="lc-dialog-stack">
      <div className="lc-panel">
        <div className="lc-panel-head">
          <h3>1. 游戏阵容二维码（保存图片后可在游戏内扫码导入）</h3>
          <div className="lc-lib-actions">
            <Button
              size="xs"
              variant="primary"
              className="lc-btn lc-btn--sm lc-btn--primary"
              onClick={() => {
                if (qrCanvasRef.current) {
                  downloadCanvasPng(qrCanvasRef.current, `${doc.title || 'lineup'}-ta-qr.png`);
                }
              }}
            >
              下载二维码 PNG
            </Button>
            <Button
              size="xs"
              variant="secondary"
              className="lc-btn lc-btn--sm"
              onClick={() => onCopyText(taEncoded.code, '二维码载荷')}
            >
              复制二维码载荷
            </Button>
          </div>
        </div>
        <div className="lc-qr-row">
          <QrCodeCard
            customQrNode={
              <canvas ref={qrCanvasRef} width={148} height={148} aria-label="游戏官方阵容二维码" />
            }
            payloadText={taEncoded.code}
            qrSizePx={148}
          />
          <div className="lc-slot-hero-info lc-dialog-stack">
            <div className="lc-code-box">{taEncoded.code}</div>
            {taEncoded.unsupportedByTaFields.length > 0 && (
              <div className="lc-callout lc-callout--warn">
                以下扩展信息不写入游戏二维码（仅本地保存）：
                {taEncoded.unsupportedByTaFields.join('、')}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="lc-panel">
        <div className="lc-panel-head">
          <h3>2. 绑定游戏文字码（|TA|...）</h3>
          {variant.officialShortCode && (
            <Button
              size="xs"
              variant="secondary"
              className="lc-btn lc-btn--sm"
              onClick={() => onCopyText(variant.officialShortCode, '游戏文字码')}
            >
              复制绑定文字码
            </Button>
          )}
        </div>
        <div className="lc-picker-toolbar">
          <Input
            type="text"
            controlSize="sm"
            className="lc-picker-search"
            aria-label="绑定官方短码"
            placeholder="可选：粘贴游戏内复制的 |TA|... 文字码绑定到当前档位"
            value={bindInput}
            onChange={(event) => setBindInput(event.target.value)}
          />
          <Button
            size="xs"
            variant="secondary"
            className="lc-btn lc-btn--sm"
            onClick={handleSaveBind}
          >
            保存绑定
          </Button>
        </div>
      </div>

      <Table scrollable={false} className="lc-matrix">
        <TableHead>
          <TableRow>
            <TableHeaderCell>配置字段</TableHeaderCell>
            <TableHeaderCell>游戏二维码</TableHeaderCell>
            <TableHeaderCell>当前档位状态</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell>5 式神 / 技能等级 / 技能锁</TableCell>
            <TableCell>
              <span className="lc-tag lc-tag--native">游戏支持</span>
            </TableCell>
            <TableCell>{heroSummary}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>御魂 4+2 / 246 主属性 / 12 指标 / 速度暴击</TableCell>
            <TableCell>
              <span className="lc-tag lc-tag--native">游戏支持</span>
            </TableCell>
            <TableCell>
              {variant.slots.filter((s) => s.heroId !== null).length}/5 槽位已配
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>阴阳师/英杰 + 2 技能 + 契灵与术印</TableCell>
            <TableCell>
              <span className="lc-tag lc-tag--native">游戏支持</span>
            </TableCell>
            <TableCell>
              {roleInfo.name} · {hunInfo.name}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>多配档位 / 战斗流程节点 / 替补 / 跨成员约束</TableCell>
            <TableCell>
              <span className="lc-tag lc-tag--neutral">仅本地保存</span>
            </TableCell>
            <TableCell>
              {doc.variants.length} 档 · {variant.flowSteps.length} 流程 ·{' '}
              {variant.relations.length} 约束
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
});
