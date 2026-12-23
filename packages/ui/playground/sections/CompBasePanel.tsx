/** @file 数据录入组件视图（/components/data-entry）：表单域、高精度数框、选择器、勾选与文件拖拽。 */
import { useState } from "react";
import {
  Card,
  Checkbox,
  ChoiceMenu,
  CommandSearch,
  Field,
  Input,
  NumberInput,
  RadioGroup,
  SearchBar,
  SkeletonScreen,
  Slider,
  Switch,
  Textarea,
} from "@zaiji/ui";
import { PLAYGROUND_SEARCH_ITEMS } from "../playground-registry.ts";
import { CompDataEntryUploadSplit } from "./CompDataEntryUploadSplit.tsx";

export interface CompBasePanelProps {
  readonly loading?: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染 Data Entry 数据录入与拖拽上传组件规范页。 */
export function CompBasePanel({
  loading = false,
  onNotify,
}: CompBasePanelProps) {
  const [textVal, setTextVal] = useState("朝月 · 相伴长情");
  const [speedVal, setSpeedVal] = useState<number | null>(158.91);
  const [choiceVal, setChoiceVal] = useState("speed-first");
  const [noteVal, setNoteVal] = useState("保留双速 + 暴伤满收益胚子");
  const [query, setQuery] = useState("");
  const [checkedA, setCheckedA] = useState(true);
  const [switchVal, setSwitchVal] = useState(true);
  const [radioVal, setRadioVal] = useState("auto");
  const [sliderVal, setSliderVal] = useState(68);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Card
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
          gap: 12,
        }}
      >
        <Field
          label="1. Input 单行文本输入"
          required
          helpText="支持高对比只读与错误态"
        >
          <Input value={textVal} onChange={(e) => setTextVal(e.target.value)} />
        </Field>
        <Field label="NumberInput 高精度步进 (精度 2)">
          <NumberInput
            value={speedVal}
            onChange={setSpeedVal}
            precision={2}
            step={0.1}
            min={100}
            max={180}
            ariaLabel="目标速度"
          />
        </Field>
        <Field label="ChoiceMenu 下拉选择器">
          <ChoiceMenu
            ariaLabel="求解优先级"
            value={choiceVal}
            onChange={setChoiceVal}
            options={[
              { value: "speed-first", label: "极限一速优先" },
              { value: "cdmg-first", label: "满暴期望伤害优先" },
              { value: "eff-hit", label: "命中抵抗双修优先" },
            ]}
          />
        </Field>
        <Field label="SearchBar 快捷检索框">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="按御魂或副属性过滤…"
          />
        </Field>
        <Field label="Textarea 多行规则说明">
          <Textarea
            rows={2}
            value={noteVal}
            onChange={(e) => setNoteVal(e.target.value)}
          />
        </Field>
        <Field label="Input 高对比只读态 (readOnly)">
          <Input
            readOnly
            value="shiranui-snapshot-20261205"
            aria-label="只读快照"
          />
        </Field>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>
          2. Checkbox / RadioGroup / Switch / Slider（常驻 SVG 零基线抖动）
        </strong>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 16,
          }}
        >
          <Checkbox
            checked={checkedA}
            onChange={setCheckedA}
            label="三风格自适应复选框"
          />
          <Checkbox
            checked={false}
            indeterminate
            onChange={() => undefined}
            label="半选态 (indeterminate)"
          />
          <Switch
            checked={switchVal}
            onChange={setSwitchVal}
            label="后台静默节流"
          />
          <RadioGroup
            ariaLabel="圆角模式"
            value={radioVal}
            onChange={setRadioVal}
            options={[
              { value: "auto", label: "随风格自动" },
              { value: "sharp", label: "锐利 6px" },
            ]}
          />
        </div>
        <Field label="暴击伤害最低阈值">
          <Slider
            ariaLabel="暴击伤害最低阈值"
            value={sliderVal}
            min={0}
            max={100}
            unit="%"
            onChange={setSliderVal}
          />
        </Field>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <strong>
          3. CommandSearch（支持顶栏 Ctrl+K 模态唤起与嵌入式实时分组高亮检索）
        </strong>
        <CommandSearch
          mode="inline"
          maxResults={6}
          items={PLAYGROUND_SEARCH_ITEMS}
          onSelect={(item) => onNotify(`检索选中：${item.title}`)}
        />
      </Card>

      <CompDataEntryUploadSplit onNotify={onNotify} />
    </SkeletonScreen>
  );
}
