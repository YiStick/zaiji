/** @file 层级视图交互矩阵、定性色板与全局快捷键子面板 PlaygroundFoundationsMatrixCard。 */
import type { CSSProperties } from "react";
import {
  Button,
  CHART_PALETTE_DARK,
  CHART_PALETTE_LIGHT,
  Card,
  ColorSwatch,
  Input,
  Kbd,
  SplitPane,
  type DesignStyleId,
} from "@zaiji/ui";

const CHART_NAMES = [
  "靛青主序",
  "翠松碧绿",
  "琉璃琥珀",
  "朱绯珊瑚",
  "京紫幽兰",
  "晴空湖蓝",
  "暖柿赤橙",
  "竹青嫩绿",
] as const;

const COL_GAP: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
};

const SHORTCUTS: readonly (readonly [string, string | readonly string[]])[] = [
  ["检索", ["Ctrl", "K"]],
  ["刷新", ["Ctrl", "R"]],
  ["折叠侧栏", ["Ctrl", "B"]],
  ["设置", ["Ctrl", ","]],
  ["逐层关闭", "Esc"],
];

export interface PlaygroundFoundationsMatrixCardProps {
  readonly style: DesignStyleId;
}

/** 渲染 8 态交互矩阵、8 色定性色板与 Tauri 快捷键契约。 */
export function PlaygroundFoundationsMatrixCard({
  style,
}: PlaygroundFoundationsMatrixCardProps) {
  const isDark = style === "obsidian";
  const chartColors = isDark ? CHART_PALETTE_DARK : CHART_PALETTE_LIGHT;

  return (
    <>
      <SplitPane
        preset="56-44"
        primary={
          <Card style={COL_GAP}>
            <strong>
              3. 全站 8 态交互契约矩阵（Default / Hover / Selected / Disabled /
              ReadOnly / Loading）
            </strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" variant="primary">
                默认激活态
              </Button>
              <Button size="sm" variant="secondary">
                次级悬停态
              </Button>
              <Button size="sm" variant="primary" disabled>
                禁用 0.48
              </Button>
              <Button size="sm" variant="primary" loading>
                加载锁宽
              </Button>
            </div>
            <Input
              readOnly
              value="只读快照 ID：shiranui-20261205（高对比可复制）"
              aria-label="只读示例"
            />
          </Card>
        }
        secondary={
          <Card style={COL_GAP}>
            <strong>
              4. 8 色定性可视化色板（
              {isDark ? "暗色玄墨" : "亮色琉璃 / 和纸"}）
            </strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {chartColors.map((hex, i) => (
                <ColorSwatch
                  key={hex}
                  color={hex}
                  label={`${i + 1}.${CHART_NAMES[i]}`}
                />
              ))}
            </div>
          </Card>
        }
      />

      <Card
        style={{
          padding: "8px 12px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <strong>5. Windows Tauri 桌面外壳全局快捷键契约</strong>
        <div
          style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12 }}
        >
          {SHORTCUTS.map(([lbl, keys]) => (
            <span key={lbl}>
              {lbl} <Kbd keys={keys} />
            </span>
          ))}
        </div>
      </Card>
    </>
  );
}
