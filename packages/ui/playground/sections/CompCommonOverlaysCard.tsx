/** @file 公共复合组件浮层、二维码与 8 套骨架预设子卡 CompCommonOverlaysCard。 */
import { useState } from "react";
import {
  Button,
  Card,
  ChoiceMenu,
  ConfirmPopover,
  ContextMenu,
  Dialog,
  EmptyState,
  ErrorState,
  NoticeBanner,
  Popover,
  QrCodeCard,
  SkeletonScreen,
  TaskProgressDialog,
  type SkeletonPreset,
} from "@zaiji/ui";

const SAMPLE_QR: readonly (readonly boolean[])[] = [
  "1110111",
  "1010101",
  "1110111",
  "0001000",
  "1110101",
  "1011010",
  "1110111",
].map((row) => [...row].map((ch) => ch === "1"));

const SKEL_PRESETS = (
  [
    ["metric-strip", "指标带"],
    ["card-grid", "网格"],
    ["data-table", "数据表"],
    ["detail-drawer", "抽屉"],
    ["dashboard", "看板全页"],
    ["catalog", "目录全页"],
    ["studio", "工作台全页"],
    ["utility", "工具全页"],
  ] as const
).map(([value, name]) => ({ value, label: `${value} ${name}` }));

export interface CompCommonOverlaysCardProps {
  readonly onOpenDrawer: () => void;
  readonly onOpenTour: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染浮层体系、8px 静区二维码、空/错三态及 8 套同构骨架切换。 */
export function CompCommonOverlaysCard({
  onOpenDrawer,
  onOpenTour,
  onNotify,
}: CompCommonOverlaysCardProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [ctx, setCtx] = useState({ open: false, x: 0, y: 0 });
  const [skelPreset, setSkelPreset] = useState<SkeletonPreset>("metric-strip");
  const [showSkel, setShowSkel] = useState(true);

  const actions = [
    ["右侧 Drawer", "primary", onOpenDrawer],
    ["模态 Dialog", "secondary", () => setDialogOpen(true)],
    ["长任务进度框", "secondary", () => setTaskOpen(true)],
    ["启动漫游 Tour", "secondary", onOpenTour],
  ] as const;

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <strong>
        3. 浮层体系、QrCodeCard、Empty/ErrorState 与 8 套 SkeletonScreen
      </strong>
      <NoticeBanner tone="info" title="页内四级横幅 NoticeBanner">
        支持一键触发抽屉、模态框、漫游引导与右键菜单。
      </NoticeBanner>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {actions.map(([lbl, variant, fn]) => (
          <Button key={lbl} size="sm" variant={variant} onClick={fn}>
            {lbl}
          </Button>
        ))}
        <Popover
          trigger={
            <Button size="sm" variant="secondary">
              Popover
            </Button>
          }
          content={<span>自动避障气泡内容</span>}
        />
        <ConfirmPopover
          title="确认归档当前方案？"
          confirmLabel="确认归档"
          onConfirm={() => onNotify("已确认归档")}
          trigger={
            <Button size="sm" variant="danger">
              ConfirmPopover
            </Button>
          }
        />
      </div>
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          setCtx({ open: true, x: e.clientX, y: e.clientY });
        }}
        style={{
          padding: 10,
          borderRadius: 8,
          border: "1px dashed var(--z-border-strong)",
          fontSize: 12,
          textAlign: "center",
        }}
      >
        在此区域点击鼠标右键唤起 ContextMenu
      </div>
      <QrCodeCard
        title="暗色强制 ≥8px 纯白静区码"
        matrix={SAMPLE_QR}
        payloadText="zaiji://preset/quiet-zone-demo"
        qrSizePx={96}
      />
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <ChoiceMenu
          ariaLabel="骨架预设切换"
          value={skelPreset}
          onChange={setSkelPreset}
          options={SKEL_PRESETS}
        />
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setShowSkel((v) => !v)}
        >
          {showSkel ? "显示真实内容" : "显示骨架"}
        </Button>
      </div>
      <SkeletonScreen
        preset={skelPreset}
        loading={showSkel}
        delayMs={0}
        minDurationMs={0}
        count={2}
      >
        <EmptyState title="暂无匹配方案" description="放宽副属性下限后重试。" />
        <ErrorState
          title="读取器连接超时"
          description="目标游戏窗口尚未登录完成。"
          onRetry={() => onNotify("已重试读取")}
        />
      </SkeletonScreen>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="模态弹框 Dialog（Esc 逐层关闭）"
        footer={
          <Button variant="primary" onClick={() => setDialogOpen(false)}>
            完成
          </Button>
        }
      >
        <p style={{ margin: 0 }}>
          L4 高遮蔽表面，支持焦点陷阱与 Esc 安全退出。
        </p>
      </Dialog>
      <TaskProgressDialog
        open={taskOpen}
        title="御魂 Worker 剪枝求解中"
        percent={76}
        stageText="已扫描 42,000 组有效御魂组合…"
        onCancel={() => setTaskOpen(false)}
      />
      <ContextMenu
        open={ctx.open}
        anchorPoint={{ x: ctx.x, y: ctx.y }}
        onClose={() => setCtx((p) => ({ ...p, open: false }))}
        items={[
          {
            id: "c1",
            label: "复制御魂快照 ID",
            onSelect: () => onNotify("已复制快照 ID"),
          },
          {
            id: "c2",
            label: "标记弃置",
            danger: true,
            onSelect: () => onNotify("已标记弃置"),
          },
        ]}
      />
    </Card>
  );
}
