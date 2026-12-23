/** @file 预览站全仓真实高清游戏原图分类检索卡 PlaygroundGameAssetBrowser。 */
import { useMemo, useState } from "react";
import {
  PLAYGROUND_GAME_ASSET_GROUPS,
  PLAYGROUND_TOTAL_GAME_ASSETS,
} from "virtual:playground-game-catalog";
import { GameAssetIcon } from "@zaiji/game-assets";
import { Badge, Card, ListPagination, SearchBar } from "@zaiji/ui";

/** 渲染全仓高清游戏原版资产分类筛选与跨库检索卡片。 */
export function PlaygroundGameAssetBrowser() {
  const [assetCat, setAssetCat] = useState(
    PLAYGROUND_GAME_ASSET_GROUPS[0]?.id ?? "resources",
  );
  const [subFilter, setSubFilter] = useState("all");
  const [assetQuery, setAssetQuery] = useState("");
  const [assetPage, setAssetPage] = useState(1);

  const curGroup =
    PLAYGROUND_GAME_ASSET_GROUPS.find((g) => g.id === assetCat) ??
    PLAYGROUND_GAME_ASSET_GROUPS[0];

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    const pool = q
      ? PLAYGROUND_GAME_ASSET_GROUPS.flatMap((g) => g.items)
      : (curGroup?.items ?? []);
    return pool.filter((it) => {
      const subOk =
        q ||
        !curGroup?.subFilters ||
        subFilter === "all" ||
        it.sub === subFilter;
      const qOk =
        !q || `${it.name} ${it.meta} ${it.id}`.toLowerCase().includes(q);
      return subOk && qOk;
    });
  }, [assetQuery, curGroup, subFilter]);

  const pageSize = 36;
  const pagedAssets = filteredAssets.slice(
    (assetPage - 1) * pageSize,
    assetPage * pageSize,
  );

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <strong>
          2. 游戏内现成高清原版素材全量直用（仓库实载{" "}
          {PLAYGROUND_TOTAL_GAME_ASSETS} 枚）
        </strong>
        <Badge tone="brand">100% 还原原画色彩</Badge>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {PLAYGROUND_GAME_ASSET_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => {
              setAssetCat(g.id);
              setSubFilter("all");
              setAssetPage(1);
            }}
            className="z-chip z-focusable"
            data-active={assetCat === g.id && !assetQuery ? "true" : "false"}
          >
            {g.label}
          </button>
        ))}
      </div>
      {curGroup?.subFilters && !assetQuery && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {curGroup.subFilters.map((sf) => (
            <button
              key={sf}
              type="button"
              onClick={() => {
                setSubFilter(sf);
                setAssetPage(1);
              }}
              className="z-chip z-focusable"
              data-active={subFilter === sf ? "true" : "false"}
            >
              {sf === "all" ? "全部子分类" : sf}
            </button>
          ))}
        </div>
      )}
      <SearchBar
        value={assetQuery}
        onChange={(v) => {
          setAssetQuery(v);
          setAssetPage(1);
        }}
        placeholder="跨全仓检索式神、技能、觉醒材料、御魂、资源票券、头像框、皮肤或编号…"
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
          gap: 8,
        }}
      >
        {pagedAssets.map((it) => (
          <div
            key={`${it.src}-${it.id}`}
            style={{
              padding: 8,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              border: "1px solid var(--z-border-subtle)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              textAlign: "center",
            }}
          >
            <GameAssetIcon src={it.src} alt={it.name} size={42} />
            <span style={{ fontSize: 11, fontWeight: 600 }}>{it.name}</span>
            <span style={{ fontSize: 10, color: "var(--z-text-3)" }}>
              {it.meta}
            </span>
          </div>
        ))}
      </div>
      <ListPagination
        page={assetPage}
        pageSize={pageSize}
        total={filteredAssets.length}
        onPageChange={setAssetPage}
      />
    </Card>
  );
}
