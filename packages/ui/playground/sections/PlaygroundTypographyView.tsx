/** @file 活体预览站视图 2「字体与排版规范」：5 类字体栈、12 级排版阶梯、四态诚实数字与路径中间省略。 */
import {
  Badge,
  Card,
  CopyText,
  FONT_FAMILY_TOKENS,
  FONT_WEIGHT_TOKENS,
  KeyValueList,
  SkeletonScreen,
  SplitPane,
  StatusDot,
  TYPOGRAPHY_SCALE,
  truncateMiddle,
  type TypographyRoleId,
} from "@zaiji/ui";
import { PlaygroundGameFontCard } from "./PlaygroundGameFontCard.tsx";

/** PlaygroundTypographyView 属性。 */
export interface PlaygroundTypographyViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

const ROLE_SAMPLES: Readonly<Record<TypographyRoleId, string>> = {
  kpi: "158.62 · 286.8%",
  page: "御魂配装与一速归档中心",
  studio: "双栏求解实时预览工作台",
  section: "本周日常修习与逢魔首领",
  card: "招财猫 · 二号位满速胚子",
  group: "主属性与副属性收益过滤",
  body: "长段正文最大行宽锁定 60ch，盘古中英留白，全角中文标点，确保长时间阅读舒适不疲劳。",
  control: "立即求解方案",
  data: "11,187 勾玉 · +17.56 速度",
  help: "支持导入藏宝阁快照与只读本地归档，绝不修改任何游戏文件。",
  meta: "上次同步：2 分钟前 · 相伴长情",
  badge: "SSR · 典藏内置",
};

const ROLE_KEYS = Object.keys(TYPOGRAPHY_SCALE) as readonly TypographyRoleId[];

/** 渲染字体家族、4 档字重、12 级排版角色矩阵、四态诚实数值与截断复制示例。 */
export function PlaygroundTypographyView({
  loading,
  onNotify,
}: PlaygroundTypographyViewProps) {
  const sampleLongPath =
    "D:/Program Files (x86)/Onmyoji/Documents/zaiji-snapshots/2026-12-05-shiranui-archive.json";

  return (
    <SkeletonScreen
      preset="utility"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <SplitPane
        preset="56-44"
        primary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>
              1. 七类分层字体家族与 4 档字重阶梯（禁用 300 / 800+）
            </strong>
            {Object.entries(FONT_FAMILY_TOKENS).map(([key, stack]) => (
              <div
                key={key}
                style={{
                  padding: "6px 10px",
                  borderRadius: "var(--z-radius-recessed)",
                  background: "var(--z-bg-recessed)",
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 700 }}>--z-font-{key}</div>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--z-text-3)",
                    wordBreak: "break-word",
                  }}
                >
                  {stack}
                </div>
              </div>
            ))}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {Object.entries(FONT_WEIGHT_TOKENS).map(([name, w]) => (
                <Badge key={name} tone="neutral">
                  <span style={{ fontWeight: w }}>
                    {name} ({w})
                  </span>
                </Badge>
              ))}
            </div>
          </Card>
        }
        secondary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>2. 等宽数字与四态诚实表达（严禁把未读取伪造为 0）</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <StatusDot tone="success" label="真实零值 0" />
              <StatusDot tone="neutral" label="未读取" />
              <StatusDot tone="warning" label="未知" />
              <StatusDot tone="danger" label="读取失败" />
            </div>
            <KeyValueList
              items={[
                {
                  key: "k1",
                  label: "满速招财二号位",
                  value: 0,
                  state: "ready",
                },
                { key: "k2", label: "结界卡库存", state: "unread" },
                { key: "k3", label: "历史最高名士星", state: "unknown" },
                { key: "k4", label: "姿度藏品列表", state: "failed" },
              ]}
            />
            <strong>3. 长路径中间省略（truncateMiddle）+ 一键复制</strong>
            <CopyText
              value={sampleLongPath}
              displayText={truncateMiddle(sampleLongPath, 42)}
              onCopied={() => onNotify("已复制完整快照路径")}
            />
          </Card>
        }
      />

      <PlaygroundGameFontCard />

      <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong>4. 全站统一 12 级排版阶梯（不随三大风格漂移）</strong>
        {ROLE_KEYS.map((role) => {
          const spec = TYPOGRAPHY_SCALE[role];
          return (
            <div
              key={role}
              style={{
                display: "grid",
                gridTemplateColumns: "180px minmax(0, 1fr)",
                alignItems: "baseline",
                gap: 12,
                padding: "6px 0",
                borderBottom: "1px solid var(--z-border-subtle)",
              }}
            >
              <span
                className="z-num"
                style={{ fontSize: 11, color: "var(--z-text-3)" }}
              >
                {spec.cssVar} ({spec.sizePx}/{spec.weight}/{spec.lineHeight})
              </span>
              <span
                className={spec.tabularNums ? "z-num" : undefined}
                style={{
                  fontSize: `var(${spec.cssVar})`,
                  fontWeight: spec.weight,
                  lineHeight: spec.lineHeight,
                  maxWidth: role === "body" ? "60ch" : undefined,
                }}
              >
                {ROLE_SAMPLES[role]}
              </span>
            </div>
          );
        })}
      </Card>
    </SkeletonScreen>
  );
}
