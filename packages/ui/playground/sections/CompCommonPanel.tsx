/** @file 数据展示组件视图（/components/data-display）：KPI 横带、零抖动数据表与四态键值展示。 */
import { useMemo, useState } from "react";
import {
  Button,
  Card,
  DataTable,
  ListPagination,
  MetricStrip,
  SearchBar,
  SkeletonScreen,
  StickyActionBar,
  type TableSortState,
} from "@zaiji/ui";
import { CompCommonPickersCard } from "./CompCommonPickersCard.tsx";
import { CompExtendedWidgetsCard } from "./CompExtendedWidgetsCard.tsx";

const ROWS = [
  { id: "r1", name: "招财猫 · 二号位满速", speed: 17.56, score: 98.4 },
  { id: "r2", name: "海月火玉 · 六号位暴伤", speed: 14.21, score: 95.1 },
  { id: "r3", name: "狂骨 · 四号位攻击双速", speed: 16.08, score: 92.7 },
  { id: "r4", name: "蚌精 · 一号位暴击满速", speed: 16.74, score: 96.2 },
] as const;

export interface CompCommonPanelProps {
  readonly loading?: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染 Data Display 数据展示组件规范页。 */
export function CompCommonPanel({
  loading = false,
  onNotify,
}: CompCommonPanelProps) {
  const [kw, setKw] = useState("");
  const [sort, setSort] = useState<TableSortState>({
    key: "speed",
    direction: "desc",
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["r1"]));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(4);

  const sortedRows = useMemo(() => {
    const f = ROWS.filter((r) => r.name.includes(kw));
    return [...f].sort((a, b) => {
      const va = sort.key === "score" ? a.score : a.speed;
      const vb = sort.key === "score" ? b.score : b.speed;
      return sort.direction === "asc" ? va - vb : vb - va;
    });
  }, [kw, sort]);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <MetricStrip
        items={[
          {
            id: "m1",
            label: "六星满级御魂",
            value: "2,418",
            deltaText: "+36 本周",
            deltaTone: "success",
          },
          {
            id: "m2",
            label: "散件一速极值",
            value: "158.91",
            deltaText: "达标 ✓",
            deltaTone: "brand",
          },
          {
            id: "m3",
            label: "双速待强化胚",
            value: "64",
            deltaText: "建议核验",
            deltaTone: "warning",
          },
          {
            id: "m4",
            label: "结界寄养状态",
            value: "已挂入",
            deltaText: "6★ 太鼓",
            deltaTone: "info",
          },
        ]}
      />

      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <strong>
          1. DataTable（零行高抖动勾选表格）+ SearchBar + StickyActionBar
        </strong>
        <SearchBar value={kw} onChange={setKw} placeholder="过滤御魂名称…" />
        <DataTable
          ariaLabel="公共数据表格示例"
          rows={sortedRows}
          getRowKey={(r) => r.id}
          sort={sort}
          onSortChange={setSort}
          selectedKeys={selected}
          onSelectionChange={setSelected}
          columns={[
            { key: "name", header: "御魂方案条目", render: (r) => r.name },
            {
              key: "speed",
              header: "速度副属性",
              align: "right",
              sortable: true,
              render: (r) => r.speed.toFixed(2),
            },
            {
              key: "score",
              header: "综合评分",
              align: "right",
              sortable: true,
              render: (r) => r.score.toFixed(1),
            },
          ]}
        />
        <ListPagination
          page={page}
          pageSize={pageSize}
          total={16}
          pageSizeOptions={[4, 8, 12]}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          onPageChange={setPage}
        />
        <div style={{ minHeight: 52 }}>
          <StickyActionBar
            visible={selected.size > 0}
            summary={`已勾选 ${selected.size} 条御魂记录`}
            actions={
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSelected(new Set())}
                >
                  清空勾选
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onNotify(`已锁定 ${selected.size} 条御魂`)}
                >
                  批量锁定
                </Button>
              </>
            }
          />
        </div>
      </Card>

      <CompCommonPickersCard />
      <CompExtendedWidgetsCard onNotify={onNotify} />
    </SkeletonScreen>
  );
}
