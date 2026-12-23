/** @file 反馈与浮层组件视图（/components/feedback）：进度仪表、四级横幅、模态抽屉、右键菜单与骨架屏。 */
import { useState } from "react";
import {
  Button,
  Card,
  NoticeBanner,
  ProgressBar,
  ProgressRing,
  Skeleton,
  SkeletonScreen,
  SplitPane,
  Switch,
} from "@zaiji/ui";
import { CompCommonOverlaysCard } from "./CompCommonOverlaysCard.tsx";

export interface CompFeedbackViewProps {
  readonly loading: boolean;
  readonly onOpenDrawer: () => void;
  readonly onOpenTour: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染 Feedback 反馈、进度、模态与异步三态组件规范页。 */
export function CompFeedbackView({
  loading,
  onOpenDrawer,
  onOpenTour,
  onNotify,
}: CompFeedbackViewProps) {
  const [staticSkel, setStaticSkel] = useState(false);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <SplitPane
        preset="56-44"
        primary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>
              1. NoticeBanner & OperationNotice（四语义横幅与右上角非阻塞通知）
            </strong>
            <NoticeBanner tone="success" title="同步完成">
              已读取最新本地只读御魂快照。
            </NoticeBanner>
            <NoticeBanner tone="warning" title="库存临近上限">
              当前六星御魂已达 5,820 / 6,000。
            </NoticeBanner>
            <NoticeBanner tone="danger" title="读取受阻">
              尚未检测到已进入庭院的游戏客户端。
            </NoticeBanner>
            <div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => onNotify("已推送右上角 OperationNotice 通知")}
              >
                推送右上角全局通知
              </Button>
            </div>
          </Card>
        }
        secondary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <strong>
              2. ProgressBar & ProgressRing（GPU scaleX 合成层与圆弧仪表）
            </strong>
            <ProgressBar value={82} tone="brand" ariaLabel="多核剪枝计算进度" />
            <ProgressBar
              value={96}
              tone="warning"
              ariaLabel="御魂仓库容量占用"
            />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 16,
              }}
            >
              <ProgressRing value={75} tone="brand" ariaLabel="日常修习" />
              <ProgressRing value={100} tone="success" ariaLabel="全图鉴" />
            </div>
          </Card>
        }
      />

      <CompCommonOverlaysCard
        onOpenDrawer={onOpenDrawer}
        onOpenTour={onOpenTour}
        onNotify={onNotify}
      />

      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <strong>
            4. Skeleton（基础层原子几何骨架块：circle / pill / line / rect · 12
            字阶对齐）
          </strong>
          <Switch
            checked={staticSkel}
            onChange={setStaticSkel}
            label="省电静态占位 (staticMode)"
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Skeleton variant="circle" width={42} staticMode={staticSkel} />
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Skeleton
                variant="pill"
                textRole="badge"
                staticMode={staticSkel}
              />
              <Skeleton
                variant="line"
                textRole="card"
                width="46%"
                staticMode={staticSkel}
              />
            </div>
            <Skeleton
              variant="line"
              textRole="body"
              width="84%"
              staticMode={staticSkel}
            />
          </div>
          <Skeleton
            variant="rect"
            width={96}
            height={46}
            staticMode={staticSkel}
          />
        </div>
      </Card>
    </SkeletonScreen>
  );
}
