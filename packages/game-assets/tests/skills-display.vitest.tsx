/** @file 验证技能列表 SkillList、浮层 SkillTooltip 与升级状态辅助函数。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  SkillList,
  SkillTooltip,
  getSkillUpgrades,
  getUpgradeStatus,
  type SkillDisplayItem,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("@zaiji/game-assets SkillList 与 SkillTooltip", () => {
  it("覆盖悬停 Popover tooltip、升级四态、关联效果与缺省分支", () => {
    const leveledSkill: SkillDisplayItem = {
      id: "101",
      level: 3,
      detail: {
        name: "天照神威",
        type: "主动",
        icon: "/assets/skills/101.png",
        baseDescription: "造成全体伤害",
        descriptionNote: "来自官网资料",
        iconNote: "来自图鉴",
        levels: [
          { level: 1, cost: 3, description: "基础伤害" },
          { level: 2, upgrade: "伤害+5%" },
          { level: 3, cost: 3, upgrade: "伤害+10%" },
          { level: 4, upgrade: "伤害+15%" },
        ],
        effects: {
          burn: {
            name: "灼烧",
            description: "回合结束扣血",
            upgrades: { "2": "系数+20%" },
          },
        },
      },
    };
    const linkSkill: SkillDisplayItem = {
      id: "102",
      level: null,
      name: "联结技",
      link: true,
      targets: "须佐之男",
    };
    const noLevelSkill: SkillDisplayItem = {
      id: "103",
      level: 1,
      noLevel: true,
    };
    const unownedSkill: SkillDisplayItem = {
      id: "104",
      level: null,
      unowned: true,
    };
    const unknownSkill: SkillDisplayItem = {
      id: "105",
      level: null,
      detail: {
        levels: [
          { level: 1, description: "1级描述" },
          { level: 2, upgrade: "升级2" },
        ],
      },
    };

    expect(getSkillUpgrades(leveledSkill)).toHaveLength(3);
    expect(getSkillUpgrades(linkSkill)).toHaveLength(0);
    expect(getUpgradeStatus(leveledSkill, 2)).toBe("已生效");
    expect(getUpgradeStatus(leveledSkill, 3)).toBe("当前等级");
    expect(getUpgradeStatus(leveledSkill, 4)).toBe("未达到");
    expect(getUpgradeStatus(unownedSkill, 2)).toBe("参考");

    const view = mount(
      <div>
        <SkillList skills={[]} emptyLabel="暂无技能" />
        <SkillList
          className="custom-skills"
          skills={[
            leveledSkill,
            linkSkill,
            noLevelSkill,
            unownedSkill,
            unknownSkill,
          ]}
        />
        <SkillTooltip className="standalone-tip" skill={linkSkill} />
        <SkillTooltip skill={noLevelSkill} />
        <SkillTooltip skill={unownedSkill} />
        <SkillTooltip skill={unknownSkill} />
      </div>,
    );

    expect(view.host.textContent).toContain("暂无技能");
    expect(view.host.textContent).toContain("可联结形态：须佐之男");
    expect(view.host.textContent).toContain("未持有 · 1级资料");
    expect(view.host.textContent).toContain("等级未知 · 1级资料");

    const trigger = view.host.querySelector(".skill-item")
      ?.parentElement as HTMLElement;
    act(() => {
      trigger.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    const tooltip = document.body.querySelector('[role="tooltip"]');
    expect(tooltip?.textContent).toContain("天照神威");
    expect(tooltip?.textContent).toContain("鬼火 3");
    expect(tooltip?.textContent).toContain("灼烧");
    view.unmount();
  });
});
