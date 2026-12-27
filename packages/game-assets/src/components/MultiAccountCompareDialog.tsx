/** @file 多角色练度与货币横向比对模态弹框 MultiAccountCompareDialog。 */
import { DataTable, Dialog, type HonestDataState } from "@zaiji/ui";

/** 多账号对比单格诚实四态值。 */
export interface AccountCompareCell {
  readonly state: HonestDataState;
  readonly value?: string | number;
}

/** 多账号对比行数据。 */
export interface AccountCompareRow {
  readonly metricLabel: string;
  readonly valuesByAccount: Readonly<Record<string, AccountCompareCell>>;
}

/** MultiAccountCompareDialog 组件属性。 */
export interface MultiAccountCompareDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly accounts: readonly { readonly id: string; readonly name: string }[];
  readonly rows: readonly AccountCompareRow[];
}

const HONEST_LABELS: Readonly<
  Record<Exclude<HonestDataState, "ready">, string>
> = {
  unread: "未读取",
  unknown: "未知",
  failed: "读取失败",
};

/** 渲染跨多账号练度与货币横向比对模态弹框。 */
export function MultiAccountCompareDialog({
  open,
  onClose,
  accounts,
  rows,
}: MultiAccountCompareDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} size="lg" title="多角色横向练度对比">
      <DataTable
        rows={rows}
        getRowKey={(r) => r.metricLabel}
        columns={[
          { key: "metric", header: "对比维度", render: (r) => r.metricLabel },
          ...accounts.map((acc) => ({
            key: acc.id,
            header: acc.name,
            align: "right" as const,
            render: (r: AccountCompareRow) => {
              const cell = r.valuesByAccount[acc.id];
              if (!cell) return "未知";
              return cell.state === "ready"
                ? cell.value === undefined
                  ? "未知"
                  : String(cell.value)
                : HONEST_LABELS[cell.state];
            },
          })),
        ]}
      />
    </Dialog>
  );
}
