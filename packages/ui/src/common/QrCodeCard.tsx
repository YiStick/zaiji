/** @file 强制 8px 纯白扫码静区的二维码分享卡 QrCodeCard。 */
import type { ReactNode } from "react";
import { Card } from "../base/Card.tsx";
import { CopyText } from "../base/CopyText.tsx";

/** QrCodeCard 二维码分享卡片属性（暗色模式下强制 8px 纯白静区保障扫码成功率）。 */
export interface QrCodeCardProps {
  /** 二维码布尔点阵矩阵（true 为深墨模块）或外部渲染的 SVG 槽位。 */
  readonly matrix?: readonly (readonly boolean[])[];
  readonly customQrNode?: ReactNode;
  /** 对应的原始方案码或链接，供一键复制回退。 */
  readonly payloadText: string;
  readonly title?: ReactNode;
  readonly qrSizePx?: number;
}

/** 渲染带强制 8px 纯白扫码静区（.z-qrcode-quiet-zone）的二维码分享卡。 */
export function QrCodeCard({
  matrix,
  customQrNode,
  payloadText,
  title = "扫码导入阵容配置",
  qrSizePx = 136,
}: QrCodeCardProps) {
  const dim = matrix?.length ?? 0;
  return (
    <Card
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div style={{ fontSize: "var(--z-type-group)", fontWeight: 600 }}>
        {title}
      </div>
      <div className="z-qrcode-quiet-zone" data-quiet-zone="8px">
        {customQrNode ??
          (dim > 0 ? (
            <svg
              width={qrSizePx}
              height={qrSizePx}
              viewBox={`0 0 ${dim} ${dim}`}
              role="img"
              aria-label="分享二维码"
            >
              <rect width={dim} height={dim} fill="#FFFFFF" />
              {matrix!.map((row, rIdx) =>
                row.map((dark, cIdx) =>
                  dark ? (
                    <rect
                      key={`${rIdx}-${cIdx}`}
                      x={cIdx}
                      y={rIdx}
                      width={1}
                      height={1}
                      fill="#111827"
                    />
                  ) : null,
                ),
              )}
            </svg>
          ) : null)}
      </div>
      <CopyText value={payloadText} middleEllipsis maxChars={24} />
    </Card>
  );
}
