/** @file 验证 @zaiji/game-assets 御魂计算上下限、伤害加成、周常掉落与图标变体分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  AccountRoleCapsule,
  DamageBonusFields,
  GameAssetIcon,
  GameNavIcon,
  SoulDropWeekStrip,
  StatBoundsEditor,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 御魂属性上下限与伤害加成核验", () => {
  it("覆盖 StatBoundsEditor / DamageBonusFields 数值步进、两阶段清空与图标变体", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onBoundChange = vi.fn();
    const onDmgChange = vi.fn();

    act(() => {
      root.render(
        <div>
          <GameNavIcon name="growth-group" preferAsset />
          <GameNavIcon name="assets" preferAsset />
          <GameAssetIcon src="/assets/souls/300010.png" alt="方形原图" />
          <GameAssetIcon src={null} alt="圆形空图" rounded />
          <AccountRoleCapsule
            roleName="未标星"
            starred={false}
            readStatus="ready"
            serverName="依偎相守"
            onToggleStar={() => undefined}
          />
          <StatBoundsEditor
            bounds={[
              { key: "spd", label: "速度", precision: 2 },
              { key: "atk", label: "攻击", min: 3000, max: 9000 },
            ]}
            onChange={onBoundChange}
          />
          <DamageBonusFields
            extraAtkPct={20}
            extraDmgPct={15}
            enemyDefense={600}
            onChange={onDmgChange}
          />
          <SoulDropWeekStrip
            activeWeekday={1}
            days={[
              { weekday: 1, dayLabel: "周一", suits: ["雪幽魂"] },
              { weekday: 2, dayLabel: "周二", suits: ["招财猫"] },
            ]}
          />
        </div>,
      );
    });

    for (const btn of Array.from(host.querySelectorAll("button"))) {
      act(() => {
        btn.click();
      });
    }
    expect(onBoundChange).toHaveBeenCalled();
    expect(onDmgChange).toHaveBeenCalled();

    const inputs = Array.from(host.querySelectorAll("input"));
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      for (const inp of inputs) {
        setter?.call(inp, "   ");
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    act(() => {
      for (const inp of inputs) {
        inp.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      }
    });
    expect(onDmgChange).toHaveBeenCalledWith({
      extraAtkPct: 0,
      extraDmgPct: 15,
      enemyDefense: 600,
    });

    act(() => root.unmount());
    host.remove();
  });
});
