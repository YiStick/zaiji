/** @file 验证 @zaiji/game-assets FosterRecordList 的双标签切换、收益徽标、时间格式化与诚实四态。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  FosterRecordList,
  formatFosterRelativeTime,
  type FosterRecordEntry,
} from "../src/index.ts";

const NOW_MS = 1_796_700_000_000;

const MY_RECORDS: readonly FosterRecordEntry[] = [
  {
    uid: "u1",
    name: "夏瑾凉安",
    level: 58,
    timestamp: 1_796_700_000 - 13 * 3600,
    cardItemId: 200036,
    cardName: "太鼓",
    cardStar: 6,
    jade: 67,
    exp: 23520,
  },
  {
    uid: "u2",
    name: null,
    level: null,
    timestamp: 1_796_700_000 - 2 * 86400,
    cardItemId: null,
    cardName: null,
    cardStar: null,
    energy: 112,
  },
];

const FRIEND_RECORDS: readonly FosterRecordEntry[] = [
  {
    uid: "u3",
    name: "新男神",
    level: 60,
    timestamp: 1_796_700_000 - 20 * 3600,
    cardItemId: 200026,
    cardName: "斗鱼",
    cardStar: 6,
  },
];

describe("@zaiji/game-assets FosterRecordList", () => {
  it("准确格式化相对时间并支持我的/好友寄养记录切换与诚实兜底", () => {
    expect(formatFosterRelativeTime(1_796_700_000 - 20, NOW_MS)).toBe("刚刚");
    expect(formatFosterRelativeTime(1_796_700_000 - 180, NOW_MS)).toBe(
      "3分钟前",
    );
    expect(formatFosterRelativeTime(1_796_700_000 - 13 * 3600, NOW_MS)).toBe(
      "13小时前",
    );
    expect(formatFosterRelativeTime(1_796_700_000 - 86400, NOW_MS)).toBe(
      "1天前",
    );

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <FosterRecordList
          myRecords={MY_RECORDS}
          friendRecords={FRIEND_RECORDS}
          state="ready"
          nowMs={NOW_MS}
        />,
      );
    });

    expect(host.textContent).toContain("夏瑾凉安");
    expect(host.textContent).toContain("Lv.58");
    expect(host.textContent).toContain("13小时前");
    expect(host.textContent).toContain("6★ 太鼓");
    expect(host.querySelector("img")?.getAttribute("src")).toBe(
      "/assets/realm-cards/200036.png",
    );
    expect(host.textContent).toContain("+67 勾玉");
    expect(host.textContent).toContain("未知好友");
    expect(host.textContent).toContain("未知结界卡");
    expect(host.textContent).toContain("+112 体力");

    const friendTab = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("好友寄养记录"),
    )!;
    act(() => {
      friendTab.click();
    });

    expect(host.textContent).toContain("新男神");
    expect(host.textContent).toContain("20小时前");
    expect(host.textContent).toContain("6★ 斗鱼");
    expect(host.querySelector("img")?.getAttribute("src")).toBe(
      "/assets/realm-cards/200026.png",
    );

    act(() => root.unmount());
    host.remove();
  });

  it("诚实区分未读取、未知、读取失败与空记录四态", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <FosterRecordList myRecords={[]} friendRecords={[]} state="unread" />,
      );
    });
    expect(host.textContent).toContain("尚未包含寄养记录");

    act(() => {
      root.render(
        <FosterRecordList myRecords={[]} friendRecords={[]} state="unknown" />,
      );
    });
    expect(host.textContent).toContain("无法确认寄养记录状态（未知）");
    expect(host.textContent).not.toContain("尚未包含寄养记录");

    act(() => {
      root.render(
        <FosterRecordList
          myRecords={[]}
          friendRecords={[]}
          state="unknown"
          message="存档字段版本未知"
        />,
      );
    });
    expect(host.textContent).toContain("存档字段版本未知");

    act(() => {
      root.render(
        <FosterRecordList
          myRecords={[]}
          friendRecords={[]}
          state="failed"
          message="读取异常"
        />,
      );
    });
    expect(host.textContent).toContain("读取异常");

    act(() => {
      root.render(
        <FosterRecordList myRecords={[]} friendRecords={[]} state="ready" />,
      );
    });
    expect(host.textContent).toContain("暂无我的寄养记录");

    act(() => root.unmount());
    host.remove();
  });
});
