/** @file 阴阳师与英杰分支角色选择器 Stage3DOnmyojiPicker。 */
import type { StageCharacterBundle } from "../types.ts";

/** Stage3DOnmyojiPicker 组件属性。 */
export interface Stage3DOnmyojiPickerProps {
  readonly bundles: readonly StageCharacterBundle[];
  readonly activeHeroId: string;
  readonly onSelectHero: (heroId: string) => void;
}

/** 渲染阴阳师与英杰分支 6 大主角胶囊切换列表。 */
export function Stage3DOnmyojiPicker({
  bundles,
  activeHeroId,
  onSelectHero,
}: Stage3DOnmyojiPickerProps) {
  return (
    <div
      role="group"
      aria-label="阴阳师与英杰角色模型选择"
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
