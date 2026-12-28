/** @file 纸人手札寄养记录列表组件 FosterRecordList：支持「我的寄养记录 / 好友寄养记录」切换、结界卡图标与单笔收益展示。 */
import { useState } from "react";
import {
  Badge,
  EmptyState,
  NoticeBanner,
  SegmentedControl,
  type HonestDataState,
} from "@zaiji/ui";
import { RealmCardIcon } from "./RealmCardIcon.tsx";

/** 寄养记录子视图类别：我去好友结界（mine）或好友来我结界（friends）。 */
export type FosterRecordKind = "mine" | "friends";

/** 单条纸人手札寄养记录。 */
export interface FosterRecordEntry {
  /** 好友稳定标识。 */
  readonly uid: string;
  /** 好友昵称；已移除好友或本地缓存未命中时为 null。 */
  readonly name: string | null;
  /** 好友等级；未命中时为 null。 */
  readonly level: number | null;
  /** 寄养时间戳（Unix 秒）。 */
  readonly timestamp: number;
  /** 结界卡道具编号；未知时为 null。 */
  readonly cardItemId: number | null;
  /** 结界卡名称（如 太鼓 / 斗鱼）；未知时为 null。 */
  readonly cardName: string | null;
  /** 结界卡星级（1–6）；未知时为 null。 */
  readonly cardStar: number | null;
  /** 单笔寄养结算勾玉（仅我的寄养记录提供）。 */
  readonly jade?: number;
  /** 单笔寄养结算体力（仅我的寄养记录提供）。 */
  readonly energy?: number;
  /** 单笔寄养结算式神经验（仅我的寄养记录提供）。 */
  readonly exp?: number;
}

/** FosterRecordList 组件属性。 */
export interface FosterRecordListProps {
  /** 我的寄养记录列表（时间倒序）。 */
  readonly myRecords: readonly FosterRecordEntry[];
  /** 好友寄养记录列表（时间倒序）。 */
  readonly friendRecords: readonly FosterRecordEntry[];
  /** 数据诚实状态：ready / unread / failed / unknown。 */
  readonly state: HonestDataState;
  /** 失败或未读取时的补充说明文案。 */
  readonly message?: string;
  /** 参考当前时间（毫秒），默认取 Date.now()，便于单测固定相对时间。 */
  readonly nowMs?: number;
  /** 初始激活子标签，默认展示「我的寄养记录」。 */
  readonly defaultKind?: FosterRecordKind;
}

/** 将 Unix 秒格式化为相对时间（刚刚 / X分钟前 / X小时前 / X天前）。 */
export function formatFosterRelativeTime(
  timestampSec: number,
  nowMs: number,
): string {
  const diffSec = Math.max(0, Math.floor(nowMs / 1000) - timestampSec);
  if (diffSec < 60) return "刚刚";
  const minutes = Math.floor(diffSec / 60);
  if (minutes < 60) return `${minutes}分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}小时前`;
  return `${Math.floor(hours / 24)}天前`;
}

/** 将 Unix 秒格式化为完整本地时间悬停提示。 */
function formatExactTime(timestampSec: number): string {
  const date = new Date(timestampSec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 渲染「我的寄养记录」与「好友寄养记录」切换列表，严守诚实数据四态。 */
export function FosterRecordList({
  myRecords,
  friendRecords,
  state,
  message = "",
  nowMs,
  defaultKind = "mine",
}: FosterRecordListProps) {
  const [kind, setKind] = useState<FosterRecordKind>(defaultKind);
  const refNow = nowMs ?? Date.now();
  const activeRecords = kind === "mine" ? myRecords : friendRecords;
  const options = [
    {
      value: "mine" as const,
      label:
        state === "ready"
          ? `我的寄养记录 (${myRecords.length})`
          : "我的寄养记录",
    },
    {
      value: "friends" as const,
      label:
        state === "ready"
          ? `好友寄养记录 (${friendRecords.length})`
          : "好友寄养记录",
    },
  ];

  return (
    <div className="z-foster-records">
      <div className="z-foster-records-head">
        <div className="z-foster-records-title">
          <h3>寄养记录</h3>
          <span>来自游戏内纸人手札最近记录，按时间倒序展示。</span>
        </div>
        <SegmentedControl
          ariaLabel="寄养记录分类"
          size="compact"
          value={kind}
          options={options}
          onChange={setKind}
        />
      </div>

      {state === "failed" ? (
        <NoticeBanner tone="danger">
          {message || "寄养记录读取失败，请重新读取当前角色。"}
        </NoticeBanner>
      ) : state === "unknown" ? (
        <NoticeBanner tone="warning">
          {message ||
            "当前存档无法确认寄养记录状态（未知），请重新读取当前角色。"}
        </NoticeBanner>
      ) : state !== "ready" ? (
        <NoticeBanner tone="info">
          {message || "当前快照尚未包含寄养记录，请重新读取当前角色。"}
        </NoticeBanner>
      ) : activeRecords.length === 0 ? (
        <EmptyState
          title={kind === "mine" ? "暂无我的寄养记录" : "暂无好友寄养记录"}
          description="当前角色纸人手札中暂无对应寄养记录。"
        />
      ) : (
        <ul
          className="z-foster-record-list"
          aria-label={kind === "mine" ? "我的寄养记录列表" : "好友寄养记录列表"}
        >
          {activeRecords.map((entry, idx) => {
            const cardLabel = entry.cardName
              ? entry.cardStar
                ? `${entry.cardStar}★ ${entry.cardName}`
                : entry.cardName
              : "未知结界卡";
            const relative = formatFosterRelativeTime(entry.timestamp, refNow);
            const exact = formatExactTime(entry.timestamp);
            return (
              <li
                key={`${kind}-${entry.uid}-${entry.timestamp}-${idx}`}
                className="z-foster-record-row"
              >
                <div className="z-foster-record-player">
                  <Badge tone="neutral">
                    {entry.level != null ? `Lv.${entry.level}` : "Lv.--"}
                  </Badge>
                  <div className="z-foster-record-meta">
                    <strong>{entry.name ?? "未知好友"}</strong>
                    <time title={exact}>{relative}</time>
                  </div>
                </div>
                <div className="z-foster-record-right">
                  {kind === "mine" &&
                    (entry.jade !== undefined ||
                      entry.energy !== undefined) && (
                      <div className="z-foster-record-rewards">
                        {entry.jade !== undefined && entry.jade > 0 && (
                          <Badge tone="brand">+{entry.jade} 勾玉</Badge>
                        )}
                        {entry.energy !== undefined && entry.energy > 0 && (
                          <Badge tone="accent">+{entry.energy} 体力</Badge>
                        )}
                      </div>
                    )}
                  <div className="z-foster-record-card" title={cardLabel}>
                    {entry.cardName && (
                      <RealmCardIcon
                        name={entry.cardName}
                        star={entry.cardStar}
                        size="sm"
                        fallback="placeholder"
                      />
                    )}
                    <span>{cardLabel}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
