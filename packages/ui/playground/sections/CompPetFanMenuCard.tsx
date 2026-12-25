/** @file 桌崽专属和风扇形右键菜单 PetFanContextMenu 业务演示卡。 */
import { useState } from "react";
import {
  GameAssetIcon,
  PetFanContextMenu,
  RarityBadge,
} from "@zaiji/game-assets";
import { Button, Card, SplitPane } from "@zaiji/ui";

export interface CompPetFanMenuCardProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染桌崽专属 7 项扇形右键菜单（含切换已安装桌崽与多开预设二级子扇面）。 */
export function CompPetFanMenuCard({ onNotify }: CompPetFanMenuCardProps) {
  const [petAnchor, setPetAnchor] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [activePetId, setActivePetId] = useState("shiranui");

  const petList = [
    {
      id: "shiranui",
      label: "不知火 · 蝶步韶华",
      active: activePetId === "shiranui",
      avatarSrc: "/assets/shikigami/330.png",
    },
    {
      id: "seimei",
      label: "晴明 · 少时之约",
      active: activePetId === "seimei",
    },
  ];

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
          PetFanContextMenu（桌崽右键扇形菜单 · 7 大快捷动作 +
          形象/多开二级扇面）
        </strong>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setPetAnchor({ x: 460, y: 360 })}
        >
          弹出桌崽右键扇
        </Button>
      </div>

      <SplitPane
        preset="56-44"
        primary={
          <div
            style={{
              padding: 10,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <PetFanContextMenu
              open
              inline
              anchorPoint={{ x: 400, y: 400 }}
              activeCharacterName={
                activePetId === "shiranui" ? "不知火" : "幼年晴明"
              }
              characters={petList}
              presets={[
                { id: "hunt", label: "魂王双开" },
                { id: "event", label: "爬塔挂机" },
              ]}
              onClose={() => onNotify("已收起桌崽扇形菜单")}
              onSelectAction={(act) => onNotify(`桌崽菜单执行：${act}`)}
              onSelectCharacter={(id) => {
                setActivePetId(id);
                onNotify(`切换桌崽形象：${id}`);
              }}
              onSelectPreset={(pid) => onNotify(`执行多开方案：${pid}`)}
            />
          </div>
        }
        secondary={
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              setPetAnchor({ x: e.clientX || 420, y: e.clientY || 360 });
            }}
            style={{
              minHeight: 220,
              padding: 16,
              borderRadius: "var(--z-radius-recessed)",
              border: "1.5px dashed var(--z-border-strong)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              cursor: "context-menu",
            }}
          >
            <GameAssetIcon
              src="/assets/shikigami/330.png"
              alt="不知火桌崽"
              size="xl"
              rounded
            />
            <RarityBadge
              rarity="SSR"
              size="md"
              heroName="不知火 · 桌崽交互区（右键呼出扇面）"
            />
            <span
              style={{
                fontSize: 12,
                color: "var(--z-text-2)",
                textAlign: "center",
              }}
            >
              对桌崽立绘点击鼠标右键，体验贴边自动转向与「切换形象 /
              一键多开」二级折扇展开。
            </span>
          </div>
        }
      />

      <PetFanContextMenu
        open={petAnchor !== null}
        anchorPoint={petAnchor ?? { x: 0, y: 0 }}
        activeCharacterName={activePetId === "shiranui" ? "不知火" : "幼年晴明"}
        characters={petList}
        presets={[
          { id: "hunt", label: "魂王双开" },
          { id: "event", label: "爬塔挂机" },
        ]}
        onClose={() => setPetAnchor(null)}
        onSelectAction={(act) => onNotify(`桌崽菜单执行：${act}`)}
        onSelectCharacter={(id) => {
          setActivePetId(id);
          onNotify(`切换桌崽形象：${id}`);
        }}
        onSelectPreset={(pid) => onNotify(`执行多开方案：${pid}`)}
      />
    </Card>
  );
}
