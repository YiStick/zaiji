/** @file 本地 Web 可视化资产认领工作台：2D 多候选点选绑编号与 @zaiji/stage3d 3D 动作核验。 */
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageContainer,
  PageHeader,
  Tabs,
} from "@zaiji/ui";
import {
  ONMYOJI_STAGE_MODELS,
  SHIKIGAMI_STAGE_MODELS,
  Stage3DStudio,
} from "@zaiji/stage3d";
import {
  parseClaimCommitPayload,
  type Candidate2DSprite,
  type ClaimCommitPayload,
} from "../shared-schema/extractor-types.ts";

/** ExtractorStudioApp 组件属性。 */
export interface ExtractorStudioAppProps {
  readonly candidates2d?: readonly Candidate2DSprite[];
  readonly onCommitClaim?: (payload: ClaimCommitPayload) => void;
}

/** 渲染 2D 待认领切片多候选点选对比与 3D 实模动作实时核验双页签工作台。 */
export function ExtractorStudioApp({
  candidates2d = [],
  onCommitClaim,
}: ExtractorStudioAppProps) {
  const [tab, setTab] = useState("2d");
  const [branch, setBranch] = useState<"shikigami" | "onmyoji">("shikigami");
  const [selectedTempId, setSelectedTempId] = useState<string | null>(null);
  const [verifiedId, setVerifiedId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [family, setFamily] = useState("shikigami");

  const activeCandidate =
    candidates2d.find((item) => item.tempId === selectedTempId) ??
    candidates2d[0] ??
    null;

  const previewModel =
    branch === "shikigami"
      ? SHIKIGAMI_STAGE_MODELS[0]!
      : ONMYOJI_STAGE_MODELS[0]!;

  return (
    <PageContainer skeleton="studio">
      <PageHeader
        title="崽记离线资产认领工作台"
        help={{
          label: "查看资产认领工作台说明",
          title: "离线资产认领说明",
          lines: [
            "只读扫描本机 .idx/.npk 差集 · 人工核对游戏编号原子落盘 · 0 字节打入安装包",
          ],
        }}
        meta={<Badge tone="brand">@zaiji/asset-extractor</Badge>}
      />

      <Tabs
        ariaLabel="认领工作台模式"
        value={tab}
        onChange={setTab}
        items={[
          { id: "2d", label: "2D 图集候选认领", badge: candidates2d.length },
          { id: "3d", label: "3D 模型与动作核验" },
        ]}
      />

      {tab === "2d" ? (
        <div
          style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 16 }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
              gap: 10,
            }}
          >
            {candidates2d.map((sp) => {
              const isSelected = activeCandidate?.tempId === sp.tempId;
              return (
                <Card
                  key={sp.tempId}
                  interactive
                  aria-pressed={isSelected}
                  aria-label={`选择候选 ${sp.frameName}`}
                  onClick={() => setSelectedTempId(sp.tempId)}
                  style={
                    isSelected ? { borderColor: "var(--z-accent)" } : undefined
                  }
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 12 }}>
                      {sp.frameName}
                    </span>
                    {isSelected ? <Badge tone="brand">已选</Badge> : null}
                  </div>
                  <div
                    className="z-num"
                    style={{
                      fontSize: 11,
                      color: "var(--z-text-2)",
                      marginTop: 4,
                    }}
                  >
                    {sp.width}×{sp.height} · {sp.pixelSha256.slice(0, 8)}
                  </div>
                </Card>
              );
            })}
          </div>

          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Field label="资产分类目录">
              <Input
                value={family}
                onChange={(e) => setFamily(e.target.value)}
                aria-label="资产分类目录"
              />
            </Field>
            <Field label="已核实游戏编号">
              <Input
                value={verifiedId}
                onChange={(e) => setVerifiedId(e.target.value)}
                placeholder="例如 518"
                aria-label="已核实游戏编号"
              />
            </Field>
            <Field label="标准中文名称">
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例如 新式神名"
                aria-label="标准中文名称"
              />
            </Field>
            <Button
              variant="primary"
              disabled={!verifiedId.trim() || !displayName.trim()}
              onClick={() => {
                if (!activeCandidate) return;
                const verified = parseClaimCommitPayload({
                  kind: "2d",
                  tempId: activeCandidate.tempId,
                  verifiedGameId: verifiedId.trim(),
                  displayName: displayName.trim(),
                  family: family.trim(),
                  sourcePackage: activeCandidate.sourcePackage,
                  sha256: activeCandidate.pixelSha256,
                  extractedDate: new Date().toISOString().slice(0, 10),
                });
                if (!verified) return;
                onCommitClaim?.(verified);
              }}
            >
              确认编号并原子归档
            </Button>
          </Card>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              size="sm"
              variant={branch === "shikigami" ? "primary" : "secondary"}
              onClick={() => setBranch("shikigami")}
            >
              式神分支预览
            </Button>
            <Button
              size="sm"
              variant={branch === "onmyoji" ? "primary" : "secondary"}
              onClick={() => setBranch("onmyoji")}
            >
              阴阳师分支预览
            </Button>
          </div>
          <Stage3DStudio model={previewModel} />
        </div>
      )}
    </PageContainer>
  );
}
