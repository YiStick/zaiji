/** @file 验证 ShikigamiThemeCard 选中态徽标零导出按钮，及 SoulDropWeekStrip 七日交互与向后兼容分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { SYSTEM_APPEARANCE_RECIPE } from "@zaiji/ui";
import {
  ShikigamiThemeCard,
  SoulDropWeekStrip,
  type SoulDropDaySchedule,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const FULL_WEEK_DAYS: readonly SoulDropDaySchedule[] = [
  {
    weekday: 1,
    dayLabel: "周一",
    dateKey: "2026-12-07",
    dateLabel: "12月7日",
    isToday: true,
  },
  { weekday: 2, dayLabel: "周二", dateKey: "2026-12-08", dateLabel: "12月8日" },
  { weekday: 3, dayLabel: "周三", dateKey: "2026-12-09", dateLabel: "12月9日" },
  {
    weekday: 4,
    dayLabel: "周四",
    dateKey: "2026-12-10",
    dateLabel: "12月10日",
  },
  {
    weekday: 5,
    dayLabel: "周五",
    dateKey: "2026-12-11",
    dateLabel: "12月11日",
  },
  {
    weekday: 6,
    dayLabel: "周六",
    dateKey: "2026-12-12",
    dateLabel: "12月12日",
  },
  {
    weekday: 7,
    dayLabel: "周日",
    dateKey: "2026-12-13",
    dateLabel: "12月13日",
  },
];

describe("ShikigamiThemeCard 选中态与零导出按钮", () => {
  it("选中态展示实底「✓ 已启用」徽标、data-selected 与 aria-pressed，且不渲染导出按钮与内联边框色", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelect = vi.fn();
    const onToggleFavorite = vi.fn();
    const customRecipe = {
      ...SYSTEM_APPEARANCE_RECIPE,
      id: "dream-card",
      name: "晴明·梦浮桥",
    };

    act(() => {
      root.render(
        <div>
          <ShikigamiThemeCard
            recipe={customRecipe}
            metaText="SSR · 不知火 · 蝶步韶华"
            badgeLabel="SSR"
            tagLabel="人气"
            active
            favorited={false}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
          <ShikigamiThemeCard
            recipe={{ ...customRecipe, id: "idle-card", name: "未启用主题" }}
            metaText="SP · 神堕八岐大蛇"
            active={false}
            favorited
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
        </div>,
      );
    });

    const cards = Array.from(
      host.querySelectorAll<HTMLElement>(".z-theme-card"),
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]?.getAttribute("data-selected")).toBe("true");
    expect(cards[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(cards[0]?.style.borderColor).toBe("");
    expect(
      cards[0]?.querySelector(".z-theme-card-active-badge")?.textContent,
    ).toBe("✓ 已启用");

    expect(cards[1]?.getAttribute("data-selected")).toBeNull();
    expect(cards[1]?.getAttribute("aria-pressed")).toBe("false");
    expect(cards[1]?.querySelector(".z-theme-card-active-badge")).toBeNull();
    expect(host.querySelector('button[aria-label="导出配方 JSON"]')).toBeNull();

    act(() => {
      cards[1]?.click();
      (
        cards[0]?.querySelector(
          'button[aria-label="收藏置顶"]',
        ) as HTMLButtonElement
      ).click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onToggleFavorite).toHaveBeenCalledWith("dream-card");

    act(() => root.unmount());
    host.remove();
  });
});

describe("SoulDropWeekStrip 七日交互与布局防裁剪", () => {
  it("支持一周 7 天卡片、今天徽标、dateKey 选中态、标题区与回调，并兼容整周概览空选中与无 dateKey 日期文案", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelectDay = vi.fn();

    act(() => {
      root.render(
        <div>
          <SoulDropWeekStrip
            bare
            className="custom-week-strip"
            headingId="week-title"
            title="御魂掉落"
            description="北京时间 · 常规轮换，限时自选以游戏内为准。"
            actions={<span>整周概览</span>}
            showExtremeTraits={false}
            selectedKey="2026-12-07"
            onSelectDay={onSelectDay}
            days={FULL_WEEK_DAYS}
          />
          <SoulDropWeekStrip
            selectedKey={null}
            days={[
              {
                weekday: 4,
                dayLabel: "周四",
                dateLabel: "无键日期",
                suits: ["针女", "心眼"],
              },
            ]}
          />
        </div>,
      );
    });

    const fullGrid = host.querySelector('[data-full-week="true"]');
    expect(fullGrid).not.toBeNull();
    const weekButtons = Array.from(
      fullGrid!.querySelectorAll<HTMLButtonElement>("button.z-soul-week-day"),
    );
    expect(weekButtons).toHaveLength(7);
    expect(weekButtons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(weekButtons[0]?.getAttribute("data-selected")).toBe("true");
    expect(weekButtons[0]?.getAttribute("aria-current")).toBe("date");
    expect(
      weekButtons[0]?.querySelector(".z-soul-week-today")?.textContent,
    ).toBe("今天");
    expect(
      weekButtons[0]?.querySelector('time[dateTime="2026-12-07"]')?.textContent,
    ).toBe("12月7日");
    expect(weekButtons[1]?.getAttribute("aria-pressed")).toBe("false");
    expect(weekButtons[1]?.getAttribute("aria-current")).toBeNull();

    expect(host.querySelector("#week-title")?.textContent).toBe("御魂掉落");
    expect(host.textContent).toContain("北京时间 · 常规轮换");
    expect(host.textContent).toContain("无键日期");
    expect(host.textContent).toContain("针女 · 心眼");

    const allDays = Array.from(
      host.querySelectorAll<HTMLButtonElement>("button.z-soul-week-day"),
    );
    expect(allDays[7]?.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      weekButtons[3]?.click();
    });
    expect(onSelectDay).toHaveBeenCalledWith(FULL_WEEK_DAYS[3]);

    act(() => root.unmount());
    host.remove();
  });
});
