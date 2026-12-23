/** @file 阶段 2 新增与增强原语展示卡：ConfirmDialog、FileTrigger、Table、HelpTooltip、SectionHeader、CopyButton、ProgressBarBlock 与分组 ChoiceMenu。 */
import { useState } from "react";
import {
  Button,
  Card,
  ChoiceMenu,
  ConfirmDialog,
  CopyButton,
  FileTrigger,
  HelpTooltip,
  NumberInput,
  ProgressBarBlock,
  SectionHeader,
  SegmentedControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type ChoiceOption,
} from "@zaiji/ui";

const GROUPED_SUITS: readonly ChoiceOption[] = [
  { value: "po", label: "破势", group: "输出套装", description: "高血量增伤" },
  {
    value: "kuang",
    label: "狂骨",
    group: "输出套装",
    description: "按鬼火增伤",
  },
  {
    value: "zhao",
    label: "招财猫",
    group: "功能套装",
    description: "回合初供火",
  },
  { value: "bang", label: "蚌精", group: "功能套装", description: "开局护盾" },
];

export interface CompExtendedWidgetsCardProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染新增 6 类原语与增强型下拉/数值/分段控件的实景交互卡片。 */
export function CompExtendedWidgetsCard({
  onNotify,
}: CompExtendedWidgetsCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [suit, setSuit] = useState("po");
  const [multiSuits, setMultiSuits] = useState<string[]>(["po", "zhao"]);
  const [mode, setMode] = useState("compact");
  const [ratio, setRatio] = useState<number | null>(158.25);

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SectionHeader
        eyebrow="阶段 2 扩展组件"
        title="ConfirmDialog / FileTrigger / Table / HelpTooltip / CopyButton / ProgressBarBlock"
        description="统一承接客户端确认弹框、文件导入按钮、语义矩阵表、悬浮帮助、异步复制与分组下拉。"
        actions={
          <HelpTooltip
            label="查看阶段 2 组件说明"
            title="100% 底层组件收拢"
            lines={[
              "所有浮层通过 Portal 定位并避开滚动裁切。",
              "语义表格 Table 原语族支持 scope=row 矩阵表头。",
            ]}
          />
        }
      />

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Button size="sm" variant="danger" onClick={() => setConfirmOpen(true)}>
          打开 ConfirmDialog
        </Button>
        <FileTrigger
          accept=".json,image/png"
          onFiles={(files) => onNotify(`已选择文件：${files[0]?.name ?? ""}`)}
        >
          导入 JSON / 图片
        </FileTrigger>
        <CopyButton
          value="|TA|ca2a4e7eef2000160591a6f556778122"
          label="复制阵容码"
          onCopied={() => onNotify("阵容码已写入剪贴板")}
        />
        <Button size="xs" variant="secondary" active>
          激活态 xs 按钮
        </Button>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 10,
        }}
      >
        <ChoiceMenu
          size="sm"
          ariaLabel="分组单选套装"
          value={suit}
          onChange={setSuit}
          options={GROUPED_SUITS}
        />
        <ChoiceMenu
          size="sm"
          multiple
          showBatchActions
          ariaLabel="分组多选套装"
          values={multiSuits}
          onValuesChange={setMultiSuits}
          options={GROUPED_SUITS}
        />
        <NumberInput
          size="sm"
          showSteppers={false}
          allowArbitraryStep
          value={ratio}
          onChange={setRatio}
          unit="速"
          ariaLabel="紧凑速度输入"
        />
        <SegmentedControl
          size="compact"
          ariaLabel="密度模式"
          value={mode}
          onChange={setMode}
          options={[
            { value: "compact", label: "紧凑", hint: "24px" },
            { value: "default", label: "标准", hint: "28px" },
          ]}
        />
      </div>

      <ProgressBarBlock
        label="离线资产核验进度"
        progressLabel="离线资产核验"
        value={72}
        max={100}
        detail="已核对 72 / 100 项御魂与结界卡索引。"
      />

      <Table ariaLabel="周常掉落矩阵示例">
        <TableHead>
          <TableRow>
            <TableHeaderCell scope="col">副本</TableHeaderCell>
            <TableHeaderCell scope="col">周二</TableHeaderCell>
            <TableHeaderCell scope="col" align="right">
              掉率权重
            </TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableHeaderCell scope="row">魂土</TableHeaderCell>
            <TableCell>招财猫 · 涅槃之火</TableCell>
            <TableCell align="right" numeric>
              100.0%
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="确认删除该测试方案？"
        description="删除后无法恢复，仅演示异步二次确认流程。"
        confirmLabel="确认删除"
        pendingLabel="正在删除…"
        onConfirm={async () => {
          onNotify("已执行异步确认删除");
          return true;
        }}
      />
    </Card>
  );
}
