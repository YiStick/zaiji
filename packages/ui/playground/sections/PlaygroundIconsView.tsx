/** @file 活体预览站视图 4「图标与 Icon 体系」：23 页导航标、全仓真实高清原图库、120 功能标与 4 平台标。 */
import { useMemo, useState, type CSSProperties } from "react";
import {
  GAME_NAV_ICONS,
  GAME_NAV_ICON_NAMES,
  GameNavIcon,
  PET_MENU_ICONS,
  PET_MENU_ICON_NAMES,
  PetMenuIcon,
} from "@zaiji/game-assets";
import {
  Badge,
  CREATOR_PLATFORMS,
  Card,
  PlatformIcon,
  SearchBar,
  SkeletonScreen,
  UI_ICON_NAMES,
  UiIcon,
} from "@zaiji/ui";
import { PlaygroundGameAssetBrowser } from "./PlaygroundGameAssetBrowser.tsx";

export interface PlaygroundIconsViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

const TILE_BTN: CSSProperties = {
  padding: "8px 6px",
  borderRadius: "var(--z-radius-recessed)",
  background: "var(--z-bg-recessed)",
  border: "1px solid var(--z-border-subtle)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 5,
  color: "var(--z-text-1)",
  cursor: "pointer",
};

/** 渲染 23 页和风导航图标、全量游戏原图分类检索、120 通用功能 SVG 与四大平台彩色图标。 */
export function PlaygroundIconsView({
  loading,
  onNotify,
}: PlaygroundIconsViewProps) {
  const [svgQuery, setSvgQuery] = useState("");
  const filteredUiIcons = useMemo(() => {
    const q = svgQuery.trim().toLowerCase();
    return q ? UI_ICON_NAMES.filter((n) => n.includes(q)) : UI_ICON_NAMES;
  }, [svgQuery]);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 8 }}
        >
          <strong>
            1. 全量 23 个页面导航图标（逐页定稿：原图直用 + 精修彩色和风 SVG）
          </strong>
          <Badge tone="success">23 / 23 定稿 ✓</Badge>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(136px, 1fr))",
            gap: 8,
          }}
        >
          {GAME_NAV_ICON_NAMES.map((name) => {
            const def = GAME_NAV_ICONS[name];
            return (
              <button
                key={name}
                type="button"
                onClick={() => onNotify(`${def.pageTitle} → ${def.label}`)}
                className="z-focusable"
                style={TILE_BTN}
              >
                <GameNavIcon name={name} size={28} preferAsset />
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  {def.pageTitle}
                </span>
                <span style={{ fontSize: 10, color: "var(--z-text-3)" }}>
                  {def.label}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 8 }}
        >
          <strong>
            2. 桌崽右键扇形菜单和风图标（{PET_MENU_ICON_NAMES.length}{" "}
            枚统一风格）
          </strong>
          <Badge tone="success">
            {PET_MENU_ICON_NAMES.length} / {PET_MENU_ICON_NAMES.length} 统一 ✓
          </Badge>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(136px, 1fr))",
            gap: 8,
          }}
        >
          {PET_MENU_ICON_NAMES.map((name) => {
            const def = PET_MENU_ICONS[name];
            return (
              <button
                key={name}
                type="button"
                onClick={() => onNotify(`${def.actionTitle} → ${def.label}`)}
                className="z-focusable"
                style={TILE_BTN}
              >
                <PetMenuIcon name={name} size={24} />
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  {def.actionTitle}
                </span>
                <span style={{ fontSize: 10, color: "var(--z-text-3)" }}>
                  {def.label}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <PlaygroundGameAssetBrowser />

      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 8 }}
        >
          <strong>
            3. {UI_ICON_NAMES.length} 枚随 3 风格自适应笔触通用 SVG + 4
            大博主平台全彩标
          </strong>
          <div style={{ display: "flex", gap: 10 }}>
            {CREATOR_PLATFORMS.map((p) => (
              <PlatformIcon
                key={p.id}
                platform={p.id}
                size="md"
                label={p.name}
              />
            ))}
          </div>
        </div>
        <SearchBar
          value={svgQuery}
          onChange={setSvgQuery}
          placeholder="过滤通用矢量图标英文键名（如 search / lock / radar）…"
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))",
            gap: 6,
          }}
        >
          {filteredUiIcons.map((iconName) => (
            <button
              key={iconName}
              type="button"
              onClick={() =>
                onNotify(`图标令牌：<UiIcon name="${iconName}" />`)
              }
              className="z-focusable"
              style={TILE_BTN}
            >
              <UiIcon name={iconName} size="md" />
              <span style={{ fontSize: 10, color: "var(--z-text-2)" }}>
                {iconName}
              </span>
            </button>
          ))}
        </div>
      </Card>
    </SkeletonScreen>
  );
}
