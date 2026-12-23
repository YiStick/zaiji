/** @file 组件实时调试台状态模型、JSX 生成器与右侧属性控制面板。 */
import type { ComponentProps } from "react";
import {
  Card,
  Field,
  Input,
  SegmentedControl,
  Slider,
  Switch,
  type Badge,
  type Button,
  type NoticeTone,
} from "@zaiji/ui";

export type ButtonVariant = NonNullable<
  ComponentProps<typeof Button>["variant"]
>;
export type ButtonSize = NonNullable<ComponentProps<typeof Button>["size"]>;
export type ButtonShape = NonNullable<ComponentProps<typeof Button>["shape"]>;
export type BadgeTone = NonNullable<ComponentProps<typeof Badge>["tone"]>;
export type TargetKind =
  "Button" | "Badge" | "NoticeBanner" | "ProgressBar" | "Card";

export interface SandboxState {
  readonly target: TargetKind;
  readonly label: string;
  readonly btnVariant: ButtonVariant;
  readonly btnSize: ButtonSize;
  readonly btnShape: ButtonShape;
  readonly tone: BadgeTone;
  readonly progress: number;
  readonly recessed: boolean;
  readonly disabled: boolean;
  readonly loading: boolean;
  readonly showGrid: boolean;
}

export const INITIAL_SANDBOX_STATE: SandboxState = {
  target: "Button",
  label: "立即开始御魂求解",
  btnVariant: "primary",
  btnSize: "md",
  btnShape: "default",
  tone: "brand",
  progress: 72,
  recessed: false,
  disabled: false,
  loading: false,
  showGrid: true,
};

export const TARGET_OPTS = (
  ["Button", "Badge", "NoticeBanner", "ProgressBar", "Card"] as const
).map((v) => ({
  value: v,
  label: v === "NoticeBanner" ? "Notice" : v === "ProgressBar" ? "Progress" : v,
}));

const NL = String.fromCharCode(10);
const toOpts = <T extends string>(csv: string) =>
  (csv.split(",") as T[]).map((value) => ({ value, label: value }));
const BTN_VARIANTS = toOpts<ButtonVariant>("primary,secondary,ghost,danger");
const BTN_SIZES = toOpts<ButtonSize>("sm,md,lg");
const BTN_SHAPES = toOpts<ButtonShape>("default,pill");
const TONE_OPTS = toOpts<BadgeTone>("brand,success,warning,danger,info");

export function buildSandboxJsx(
  s: SandboxState,
  noticeTone: NoticeTone,
  progressTone: string,
): string {
  const pkg = (comp: string, body: string) =>
    `import { ${comp} } from "@zaiji/ui";${NL}${NL}${body}`;
  if (s.target === "Button") {
    const flags = `${s.loading ? " loading" : ""}${s.disabled ? " disabled" : ""}`;
    return pkg(
      "Button",
      `<Button variant="${s.btnVariant}" size="${s.btnSize}" shape="${s.btnShape}"${flags}>${NL}  ${s.label}${NL}</Button>`,
    );
  }
  if (s.target === "Badge")
    return pkg("Badge", `<Badge tone="${s.tone}">${s.label}</Badge>`);
  if (s.target === "NoticeBanner") {
    return pkg(
      "NoticeBanner",
      `<NoticeBanner tone="${noticeTone}" title="${s.label}">${NL}  快照归档校验通过，可直接发起多核剪枝计算。${NL}</NoticeBanner>`,
    );
  }
  if (s.target === "ProgressBar") {
    return pkg(
      "ProgressBar",
      `<ProgressBar value={${s.progress}} tone="${progressTone}" ariaLabel="${s.label}" />`,
    );
  }
  const extra = !s.recessed ? ' interactive ornament="corner"' : "";
  return pkg(
    "Card",
    `<Card surface="${s.recessed ? "recessed" : "elevated"}"${extra}>${NL}  ${s.label}${NL}</Card>`,
  );
}

export interface PlaygroundPropsControlsProps {
  readonly state: SandboxState;
  readonly onPatch: (patch: Partial<SandboxState>) => void;
}

/** 渲染实时 Props 参数调节面板。 */
export function PlaygroundPropsControls({
  state: s,
  onPatch,
}: PlaygroundPropsControlsProps) {
  return (
    <Card
      surface="recessed"
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      <Field label="文案内容 (children / title)">
        <Input
          value={s.label}
          onChange={(e) => onPatch({ label: e.target.value })}
        />
      </Field>
      {s.target === "Button" && (
        <>
          <Field label="视觉变体 (variant)">
            <SegmentedControl
              ariaLabel="按钮变体"
              value={s.btnVariant}
              onChange={(btnVariant) => onPatch({ btnVariant })}
              options={BTN_VARIANTS}
            />
          </Field>
          <Field label="尺寸与轮廓 (size / shape)">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <SegmentedControl
                ariaLabel="按钮尺寸"
                value={s.btnSize}
                onChange={(btnSize) => onPatch({ btnSize })}
                options={BTN_SIZES}
              />
              <SegmentedControl
                ariaLabel="按钮轮廓"
                value={s.btnShape}
                onChange={(btnShape) => onPatch({ btnShape })}
                options={BTN_SHAPES}
              />
            </div>
          </Field>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
            <Switch
              checked={s.loading}
              onChange={(loading) => onPatch({ loading })}
              label="loading 锁宽"
            />
            <Switch
              checked={s.disabled}
              onChange={(disabled) => onPatch({ disabled })}
              label="disabled 禁用"
            />
          </div>
        </>
      )}
      {(s.target === "Badge" ||
        s.target === "NoticeBanner" ||
        s.target === "ProgressBar") && (
        <Field label="语义色调 (tone)">
          <SegmentedControl
            ariaLabel="语义色调"
            value={s.tone}
            onChange={(tone) => onPatch({ tone })}
            options={TONE_OPTS}
          />
        </Field>
      )}
      {s.target === "ProgressBar" && (
        <Field label="进度值 (value)">
          <Slider
            ariaLabel="进度值"
            value={s.progress}
            min={0}
            max={100}
            unit="%"
            onChange={(progress) => onPatch({ progress })}
          />
        </Field>
      )}
      {s.target === "Card" && (
        <Switch
          checked={s.recessed}
          onChange={(recessed) => onPatch({ recessed })}
          label="L1 内凹槽 (recessed)"
        />
      )}
      <Switch
        checked={s.showGrid}
        onChange={(showGrid) => onPatch({ showGrid })}
        label="显示 16px 栅格点阵"
      />
    </Card>
  );
}
