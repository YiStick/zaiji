/** @file 独立逢魔密信悬浮查题小窗 FengmoMiniWindow 与一键复制答案卡 FengmoAnswerCard。 */
import { useState } from "react";
import { Badge, SearchBar, SegmentedControl } from "@zaiji/ui";

/** 逢魔小窗窗口级不透明度档位（100% 零毛玻璃真透明）。 */
export type FengmoOpacityTier = "opaque" | "soft" | "airy";

const OPACITY_ALPHA: Readonly<Record<FengmoOpacityTier, number>> = {
  opaque: 1,
  soft: 0.92,
  airy: 0.82,
};

/** FengmoAnswerCard 单条逢魔答案卡属性。 */
export interface FengmoAnswerCardProps {
  readonly question: string;
  readonly answer: string;
  readonly copied?: boolean;
  readonly onCopy?: (answer: string) => void;
}

/** 渲染整卡点击即复制答案的逢魔快查结果项。 */
export function FengmoAnswerCard({
  question,
  answer,
  copied = false,
  onCopy,
}: FengmoAnswerCardProps) {
  return (
    <button
      type="button"
      onClick={() => onCopy?.(answer)}
      className="z-focusable"
      style={{
        width: "100%",
        padding: "7px 10px",
        borderRadius: "var(--z-radius-recessed)",
        background: "var(--z-bg-recessed)",
        border: "1px solid var(--z-border-subtle)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      <span
        style={{
          fontSize: 12,
          color: "var(--z-text-2)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {question}
      </span>
      <Badge tone={copied ? "success" : "brand"}>
        {copied ? `${answer} ✓` : answer}
      </Badge>
    </button>
  );
}

/** FengmoMiniWindow 独立逢魔密信快查浮窗视图属性（300px × 86~324px，零 Three.js）。 */
export interface FengmoMiniWindowProps {
  readonly items: readonly {
    readonly question: string;
    readonly answer: string;
  }[];
  readonly defaultQuery?: string;
  readonly opacityTier?: FengmoOpacityTier;
  readonly onCopyAnswer?: (answer: string) => void;
}

/** 渲染贴边小窗专用的紧凑逢魔答题检索面板（空输入自动折叠为 86px 极简胶囊）。 */
export function FengmoMiniWindow({
  items,
  defaultQuery = "",
  opacityTier = "opaque",
  onCopyAnswer,
}: FengmoMiniWindowProps) {
  const [kw, setKw] = useState(defaultQuery);
  const [field, setField] = useState<"question" | "answer">("question");
  const [copiedAns, setCopiedAns] = useState<string | null>(null);

  const q = kw.trim().toLowerCase();
  const matched = q
    ? items
        .filter((x) =>
          (field === "question" ? x.question : x.answer)
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 5)
    : [];

  const handleCopy = (ans: string): void => {
    setCopiedAns(ans);
    onCopyAnswer?.(ans);
  };

  return (
    <div
      role="region"
      aria-label="逢魔密信悬浮查题小窗"
      style={{
        width: 300,
        minHeight: 86,
        maxHeight: 324,
        padding: 10,
        borderRadius: "var(--z-radius-card)",
        background: "var(--z-bg-overlay)",
        border: "1px solid var(--z-border-default)",
        opacity: OPACITY_ALPHA[opacityTier],
        display: "flex",
        flexDirection: "column",
        gap: 8,
        overflowY: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700 }}>逢魔密信快查</span>
        <SegmentedControl
          ariaLabel="检索字段切换"
          value={field}
          onChange={setField}
          options={[
            { value: "question", label: "搜问" },
            { value: "answer", label: "搜答" },
          ]}
        />
      </div>
      <SearchBar
        value={kw}
        onChange={setKw}
        placeholder="输入逢魔题目拼音或字词…"
      />
      {matched.map((m, idx) => (
        <FengmoAnswerCard
          key={idx}
          question={m.question}
          answer={m.answer}
          copied={copiedAns === m.answer}
          onCopy={handleCopy}
        />
      ))}
    </div>
  );
}
