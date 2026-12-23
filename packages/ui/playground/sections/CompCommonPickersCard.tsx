/** @file 数据展示复合子面板：四态键值、排序列表、甘特轴、8px 白静区码与对话气泡。 */
import { useState } from "react";
import {
  Button,
  Card,
  GanttCalendar,
  KeyValueList,
  Popover,
  QrCodeCard,
  SortableList,
  SpeechBubble,
  SplitPane,
  StatusDot,
  Tooltip,
} from "@zaiji/ui";

const SAMPLE_QR = [
  [true, true, true, false, true],
  [true, false, true, true, false],
  [true, true, true, false, true],
  [false, true, false, true, false],
  [true, false, true, true, true],
] as const;

export function CompCommonPickersCard() {
  const [queue, setQueue] = useState([
    "一速散件检索",
    "独立套装配平",
    "伤害阈值校验",
  ]);

  return (
    <SplitPane
      preset="56-44"
      primary={
        <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>
            2. KeyValueList（四态诚实原则）& StatusDot & SortableList
          </strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <StatusDot tone="success" label="归档已就绪" />
            <StatusDot tone="warning" label="等待同步" />
            <StatusDot tone="danger" label="连接断开" />
          </div>
          <KeyValueList
            items={[
              {
                key: "k1",
                label: "满速招财胚（真实零值）",
                value: 0,
                state: "ready",
              },
              { key: "k2", label: "结界寄养收益", state: "unread" },
              { key: "k3", label: "跨服斗技名次", state: "unknown" },
              { key: "k4", label: "姿度库存读取", state: "failed" },
            ]}
          />
          <SortableList
            items={queue}
            getKey={(x) => x}
            onReorder={setQueue}
            renderItem={(x, i) => (
              <span>
                {i + 1}. {x}
              </span>
            )}
          />
        </Card>
      }
      secondary={
        <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>
            3. GanttCalendar / QrCodeCard / SpeechBubble / Popover
          </strong>
          <GanttCalendar
            slotLabels={["一", "二", "三", "四", "五", "六", "日"]}
            highlightSlot={4}
            tasks={[
              {
                id: "g1",
                title: "超鬼王征伐期",
                startSlot: 0,
                endSlot: 4,
                colorIndex: 1,
              },
              {
                id: "g2",
                title: "魂土双倍加成",
                startSlot: 5,
                endSlot: 6,
                colorIndex: 3,
              },
            ]}
          />
          <QrCodeCard
            title="暗色强制 ≥8px 纯白静区码"
            matrix={SAMPLE_QR}
            payloadText="zaiji://preset/quiet-zone-demo"
            qrSizePx={88}
          />
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
            }}
          >
            <SpeechBubble tailSide="left">阿离已为你备好配装快照</SpeechBubble>
            <Tooltip content="悬停即时显现提示">
              <Button size="sm" variant="secondary">
                Tooltip
              </Button>
            </Tooltip>
            <Popover
              trigger={
                <Button size="sm" variant="secondary">
                  Popover 浮泡
                </Button>
              }
              content={<span>边界自适应实底信息浮层</span>}
            />
          </div>
        </Card>
      }
    />
  );
}
