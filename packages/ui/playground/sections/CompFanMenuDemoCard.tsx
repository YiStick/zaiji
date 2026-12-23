/** @file 通用扇形/径向菜单 FanMenu 交互沙盒卡片（内嵌折扇/星环预览 + 右键呼出测试区）。 */
import { useState } from "react";
import {
  Card,
  FanMenu,
  SegmentedControl,
  SplitPane,
  UiIcon,
  type FanMenuItem,
  type FanMenuSpread,
} from "@zaiji/ui";

export interface CompFanMenuDemoCardProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染和风扇形快捷菜单的折扇/星环拓扑切换、二级子扇面与屏幕边缘避障实测区。 */
export function CompFanMenuDemoCard({ onNotify }: CompFanMenuDemoCardProps) {
  const [spread, setSpread] = useState<FanMenuSpread>("fan");
  const [floatingAnchor, setFloatingAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const demoItems: readonly FanMenuItem[] = [
    {
      id: "home",
      label: "庭院主页",
      icon: <UiIcon name="home" size="sm" />,
      onSelect: () => onNotify("触发扇叶：庭院主页"),
    },
    {
      id: "presets",
      label: "多开方案",
      icon: <UiIcon name="window-grid" size="sm" />,
      children: [
        {
          id: "p-hunt",
          label: "魂王双开",
          onSelect: () => onNotify("子扇叶：魂王双开"),
        },
        {
          id: "p-duel",
          label: "斗技单排",
          onSelect: () => onNotify("子扇叶：斗技单排"),
        },
        {
          id: "p-daily",
          label: "日常三开",
          onSelect: () => onNotify("子扇叶：日常三开"),
        },
      ],
    },
    {
      id: "switch",
      label: "切换角色",
      icon: <UiIcon name="user-switch" size="sm" />,
      onSelect: () => onNotify("触发扇叶：切换角色"),
    },
    {
      id: "theme",
      label: "前置窗口（未启动）",
      disabled: true,
      icon: <UiIcon name="palette" size="sm" />,
      onSelect: () => onNotify("触发禁用扇叶（不应触发）"),
    },
    {
      id: "quit",
      label: "收起退出",
      danger: true,
      icon: <UiIcon name="close" size="sm" />,
      onSelect: () => onNotify("触发危险扇叶：收起退出"),
    },
  ];

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <strong>
          4. FanMenu（和风扇形/径向菜单 · 边缘自适应张角 + 二级子扇面钻取）
        </strong>
        <SegmentedControl
          ariaLabel="扇形拓扑模式"
          value={spread}
          onChange={setSpread}
          options={[
            { value: "fan", label: "和风折扇 (fan)" },
            { value: "ring", label: "周天星环 (ring)" },
          ]}
        />
      </div>

      <SplitPane
        preset="56-44"
        primary={
          <div
            style={{
              padding: 12,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <FanMenu
              open
              inline
              spread={spread}
              radiusPx={96}
              anchorPoint={{ x: 400, y: 400 }}
              centerLabel="不知火"
              centerAvatar={
                <img src="/assets/shikigami/330.png" alt="不知火" />
              }
              items={demoItems}
              onClose={() => onNotify("点击中心枢轴收起")}
            />
          </div>
        }
        secondary={
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              setFloatingAnchor({ x: e.clientX || 360, y: e.clientY || 320 });
            }}
            style={{
              minHeight: 216,
              padding: 16,
              borderRadius: "var(--z-radius-recessed)",
              border: "1.5px dashed var(--z-border-strong)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              textAlign: "center",
              cursor: "context-menu",
            }}
          >
            <strong>在此虚线区任意位置点击「鼠标右键」</strong>
            <span style={{ fontSize: 12, color: "var(--z-text-2)" }}>
              自动探测屏幕四边与角落余量调整扇叶朝向；支持方向键旋转、点击「多开方案
              ▸」钻取二级子扇面、Esc 退出。
            </span>
          </div>
        }
      />

      <FanMenu
        open={floatingAnchor !== null}
        anchorPoint={floatingAnchor ?? { x: 0, y: 0 }}
        spread={spread}
        items={demoItems}
        onClose={() => setFloatingAnchor(null)}
      />
    </Card>
  );
}
