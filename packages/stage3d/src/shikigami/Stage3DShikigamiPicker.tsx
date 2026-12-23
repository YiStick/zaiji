/** @file 式神分支角色选择器 Stage3DShikigamiPicker。 */
import type { StageCharacterBundle } from "../types.ts";

/** Stage3DShikigamiPicker 组件属性。 */
export interface Stage3DShikigamiPickerProps {
  readonly bundles: readonly StageCharacterBundle[];
  readonly activeHeroId: string;
  readonly onSelectHero: (heroId: string) => void;
}

/** 渲染式神分支角色胶囊列表（含品级前缀与皮肤数量标识）。 */
export function Stage3DShikigamiPicker({
  bundles,
  activeHeroId,
  onSelectHero,
}: Stage3DShikigamiPickerProps) {
  return (
    <div
      role="group"
      aria-label="式神角色模型选择"
      style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
    >
      {bundles.map((hero) => {
        const active = hero.id === activeHeroId;
        return (
          <button
            key={hero.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelectHero(hero.id)}
            className="z-chip z-focusable"
            data-active={active ? "true" : "false"}
          >
            <span>
              {hero.rarity} · {hero.name}
            </span>
            <span style={{ fontSize: 10, opacity: 0.75 }}>
              ({hero.skins.length}肤)
            </span>
          </button>
        );
      })}
    </div>
  );
}
