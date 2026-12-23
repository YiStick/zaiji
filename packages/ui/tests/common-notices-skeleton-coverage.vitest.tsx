/** @file 补齐 @zaiji/ui 空错三态、通知横幅与 8 套骨架预设时序单测。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  EmptyState,
  ErrorState,
  KeyValueList,
  MetricStrip,
  NoticeBanner,
  OperationNotice,
  SkeletonScreen,
  StatusDot,
  StepTracker,
  TaskProgressDialog,
  type SkeletonPreset,
} from "../src/index.ts";

const ALL_PRESETS: readonly SkeletonPreset[] = [
  "dashboard",
  "catalog",
  "studio",
  "utility",
  "metric-strip",
  "card-grid",
  "data-table",
  "detail-drawer",
];

describe("@zaiji/ui 通知横幅、四态键值与 8 套骨架预设时序覆盖", () => {
  it("覆盖 KeyValueList、Empty/ErrorState、OperationNotice 与 8 套 SkeletonScreen 时序", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const onCancelTask = vi.fn();

    function SkeletonAndNoticeHarness() {
      const [loading, setLoading] = useState(true);
      return (
        <div>
          <KeyValueList
            columns={2}
            items={[
              { key: "1", label: "文本项", value: "纯文本", numeric: false },
              { key: "2", label: "未知项", state: "unknown" },
              { key: "3", label: "失败项", state: "failed" },
            ]}
          />
          <StatusDot tone="brand" label="在线" />
          <MetricStrip
            items={[
              { id: "m", label: "指标", value: 9, unit: "件", footer: "附注" },
            ]}
            ornament="corner"
          />
          <StepTracker
            currentIndex={1}
            steps={[
              { id: "1", title: "完成步" },
              { id: "2", title: "当前步" },
            ]}
          />
          <EmptyState
            title="空标题"
            description="空描述"
            actionLabel="主操作"
            onAction={() => undefined}
            secondaryAction={<span>副操作</span>}
          />
          <ErrorState
            title="错标题"
            description="错描述"
            diagnosticDetail="ERR_IPC_TIMEOUT"
          />
          <NoticeBanner
            tone="danger"
            title="危险横幅"
            onClose={() => undefined}
          >
            内容
          </NoticeBanner>
          <OperationNotice
            items={[
              {
                id: "n1",
                tone: "danger",
                message: "自动消失危险通知",
                durationMs: 80,
              },
              { id: "n2", persistent: true, message: "常驻通知" },
            ]}
            onDismiss={onDismiss}
          />
          <TaskProgressDialog
            open
            title="导出中"
            stageText="打包中"
            onCancel={onCancelTask}
          />
          <button type="button" onClick={() => setLoading(false)}>
            结束加载
          </button>
          <SkeletonScreen loading={loading} delayMs={50} minDurationMs={120}>
            <span>真实加载完成内容</span>
          </SkeletonScreen>
          {ALL_PRESETS.map((p) => (
            <SkeletonScreen
              key={p}
              preset={p}
              loading
              delayMs={0}
              minDurationMs={0}
              staticMode
              count={2}
            />
          ))}
        </div>
      );
    }

    render(<SkeletonAndNoticeHarness />);
    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.click(screen.getByRole("button", { name: "结束加载" }));
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByText("真实加载完成内容")).toBeTruthy();
    expect(onDismiss).toHaveBeenCalledWith("n1");

    fireEvent.click(screen.getAllByRole("button", { name: "关闭通知" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "取消任务" }));
    expect(onCancelTask).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
