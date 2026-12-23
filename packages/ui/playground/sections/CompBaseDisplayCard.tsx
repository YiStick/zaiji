/** @file 通用原语视图（/components/general）：按钮、徽标、方印、头像、色块、键帽与复制器。 */
import { useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ColorSwatch,
  CopyText,
  Divider,
  FilterChip,
  IconButton,
  Kbd,
  SkeletonScreen,
  Spinner,
  Stamp,
  Tooltip,
} from "@zaiji/ui";

export interface CompBaseDisplayCardProps {
  readonly loading?: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染 General 通用原子组件规范页。 */
export function CompBaseDisplayCard({
  loading = false,
  onNotify,
}: CompBaseDisplayCardProps) {
  const [chipActive, setChipActive] = useState(true);
  const [swatchSel, setSwatchSel] = useState("#3B5CCC");

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <strong>
            Button & IconButton（四语义变体 · 三档高度 · 胶囊轮廓 · 异步锁宽）
          </strong>
          <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
            import &#123; Button, IconButton &#125; from "@zaiji/ui"
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Button variant="primary" onClick={() => onNotify("触发主按钮")}>
            立即求解
          </Button>
          <Button variant="secondary" onClick={() => onNotify("触发次级按钮")}>
            导出快照
          </Button>
          <Button variant="ghost">幽灵按钮</Button>
          <Button variant="danger">批量弃置</Button>
          <Button variant="primary" shape="pill" size="sm">
            胶囊小钮 (sm)
          </Button>
          <Button variant="secondary" size="lg">
            宽松大钮 (lg)
          </Button>
          <Button variant="primary" loading>
            加载锁宽
          </Button>
          <Button variant="secondary" disabled>
            禁用态
          </Button>
          <Tooltip content="刷新本地只读快照">
            <IconButton
              icon="refresh"
              label="刷新本地快照"
              onClick={() => onNotify("已刷新快照")}
            />
          </Tooltip>
        </div>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <strong>
            Badge / Stamp / FilterChip（六语义胶囊徽章 · 和风朱砂印 ·
            计数筛选片）
          </strong>
          <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
            import &#123; Badge, Stamp, FilterChip &#125; from "@zaiji/ui"
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Badge tone="brand">Brand 主色</Badge>
          <Badge tone="neutral">Neutral 中性</Badge>
          <Badge tone="success">Success 达标</Badge>
          <Badge tone="warning">Warning 预警</Badge>
          <Badge tone="danger">Danger 阻断</Badge>
          <Badge tone="info">Info 提示</Badge>
          <Stamp tone="danger">弃置标记</Stamp>
          <Stamp tone="brand">满速极品</Stamp>
          <FilterChip
            active={chipActive}
            count={42}
            onToggle={() => setChipActive((v) => !v)}
          >
            仅看满速胚子
          </FilterChip>
        </div>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>
          Avatar / ColorSwatch / Kbd / CopyText / Divider / Spinner
        </strong>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
          }}
        >
          <Avatar name="朝月" src="/assets/shikigami/330.png" size="md" />
          <Avatar name="晴明" size="md" />
          {(["#3B5CCC", "#C93B5B", "#1F7A58"] as const).map((hex) => (
            <ColorSwatch
              key={hex}
              color={hex}
              label="种子"
              selected={swatchSel === hex}
              onClick={() => {
                setSwatchSel(hex);
                onNotify(`已选中色值 ${hex}`);
              }}
            />
          ))}
          <Spinner size="md" label="计算中" />
          <Kbd keys={["Ctrl", "K"]} />
          <CopyText
            value="zaiji-lineup://shiranui-v2-preset"
            onCopied={() => onNotify("已复制阵容码")}
          />
        </div>
        <Divider />
        <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
          Divider 保持 1px 语义分割线（--z-border-subtle），Spinner 采用纯 GPU
          transform 旋转。
        </div>
      </Card>
    </SkeletonScreen>
  );
}
