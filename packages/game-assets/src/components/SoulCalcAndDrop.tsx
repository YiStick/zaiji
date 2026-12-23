/** @file 属性上下限编辑器 StatBoundsEditor、伤害加成 DamageBonusFields 及周常掉落条再导出。 */
import { Field, NumberInput } from "@zaiji/ui";
import {
  DamageBonusToggleFields,
  type DamageBonusToggleProps,
} from "./DamageBonusToggleFields.tsx";
import {
  DynamicStatBoundsEditor,
  type DynamicStatBoundsEditorProps,
} from "./DynamicStatBoundsEditor.tsx";
export { SoulDropWeekStrip } from "./SoulDropWeekStrip.tsx";
export type {
  SoulDropDaySchedule,
  SoulDropWeekStripProps,
  SoulDropWeekday,
} from "./SoulDropWeekStrip.tsx";

/** 单项固定属性上下限约束记录（经典固定模式）。 */
export interface StatBoundRule {
  readonly key: string;
  readonly label: string;
  readonly precision?: 0 | 1 | 2;
  readonly min?: number | null;
  readonly max?: number | null;
}

/** StatBoundsEditor 经典固定行模式属性。 */
export interface StatBoundsLegacyProps {
  readonly bounds: readonly StatBoundRule[];
  readonly onChange: (
    key: string,
    patch: { readonly min?: number | null; readonly max?: number | null },
  ) => void;
}

/** StatBoundsEditor 组件属性（同时兼容经典固定行模式与动态增删模式）。 */
export type StatBoundsEditorProps =
  StatBoundsLegacyProps | DynamicStatBoundsEditorProps;

/** 渲染御魂计算器面板属性上下限编辑器（兼容经典固定行与动态增删双模式）。 */
export function StatBoundsEditor(props: StatBoundsEditorProps) {
  if ("rules" in props) {
    return <DynamicStatBoundsEditor {...props} />;
  }
  const { bounds, onChange } = props;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {bounds.map((b) => (
        <div
          key={b.key}
          style={{
            display: "grid",
            gridTemplateColumns:
              "minmax(64px, 88px) minmax(0, 1fr) minmax(0, 1fr)",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: "var(--z-type-control)", fontWeight: 500 }}>
            {b.label}
          </span>
          <NumberInput
            ariaLabel={`${b.label}下限`}
            placeholder="下限"
            precision={b.precision ?? 1}
            value={b.min ?? null}
            onChange={(val) => onChange(b.key, { min: val, max: b.max })}
          />
          <NumberInput
            ariaLabel={`${b.label}上限`}
            placeholder="上限"
            precision={b.precision ?? 1}
            value={b.max ?? null}
            onChange={(val) => onChange(b.key, { min: b.min, max: val })}
          />
        </div>
      ))}
    </div>
  );
}

/** DamageBonusFields 经典数值输入模式属性。 */
export interface DamageBonusLegacyProps {
  readonly extraAtkPct: number;
  readonly extraDmgPct: number;
  readonly enemyDefense: number;
  readonly onChange: (next: {
    readonly extraAtkPct: number;
    readonly extraDmgPct: number;
    readonly enemyDefense: number;
  }) => void;
}

/** DamageBonusFields 组件属性（兼容经典三栏数值与增伤口径开关+狂骨鬼火双模式）。 */
export type DamageBonusFieldsProps =
  DamageBonusLegacyProps | DamageBonusToggleProps;

/** 渲染战斗额外攻击/增伤/防御输入组或套装对怪增伤口径+狂骨鬼火控件。 */
export function DamageBonusFields(props: DamageBonusFieldsProps) {
  if ("mode" in props) {
    return <DamageBonusToggleFields {...props} />;
  }
  const { extraAtkPct, extraDmgPct, enemyDefense, onChange } = props;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 132px), 1fr))",
        gap: 10,
      }}
    >
      <Field label="额外攻击(%)">
        <NumberInput
          precision={1}
          value={extraAtkPct}
          onChange={(v) =>
            onChange({ extraAtkPct: v ?? 0, extraDmgPct, enemyDefense })
          }
        />
      </Field>
      <Field label="总增伤(%)">
        <NumberInput
          precision={1}
          value={extraDmgPct}
          onChange={(v) =>
            onChange({ extraAtkPct, extraDmgPct: v ?? 0, enemyDefense })
          }
        />
      </Field>
      <Field label="目标防御">
        <NumberInput
          precision={0}
          value={enemyDefense}
          onChange={(v) =>
            onChange({ extraAtkPct, extraDmgPct, enemyDefense: v ?? 0 })
          }
        />
      </Field>
    </div>
  );
}
