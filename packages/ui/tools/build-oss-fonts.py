"""从官方 SIL OFL 1.1 上游字体生成去保留名的 WOFF2 子集资产，兼顾全仓词库覆盖与包体体积。"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from fontTools.subset import Options, Subsetter, load_font, save_font


@dataclass(frozen=True)
class FontSpec:
    """单个开源字体子集化规格定义。"""

    source_name: str
    output_name: str
    family_name: str
    charset: str
    features: tuple[str, ...] = ("kern", "tnum", "lnum", "locl", "ccmp")


FONT_SPECS: tuple[FontSpec, ...] = (
    FontSpec("InterVariable.ttf", "inter-num.woff2", "ZaijiInterNum", "latin"),
    FontSpec(
        "JetBrainsMono[wght].ttf", "jetbrains-mono.woff2", "ZaijiMonoNum", "latin"
    ),
    FontSpec(
        "LXGWWenKaiGBScreen.ttf", "wenkai-screen.woff2", "ZaijiWenKai", "cjk_full"
    ),
    FontSpec(
        "MaShanZheng-Regular.ttf",
        "mashanzheng-brush.woff2",
        "ZaijiBrush",
        "cjk_display",
    ),
    FontSpec(
        "ZhuqueFangsong-Regular.ttf",
        "zhuque-fangsong.woff2",
        "ZaijiFangsong",
        "cjk_full",
    ),
    FontSpec(
        "LXGWMarkerGothic-Regular.ttf", "marker-gothic.woff2", "ZaijiMarker", "cjk_full"
    ),
)

EXTRA_SYMBOLS = (
    "±×÷°‰℃·•—…￥¥€£©®™←→↑↓✓✕★☆◆◇●○▲△▼▽“”‘’《》〈〉「」『』【】（）〔〕、。，；：！？～"
)


def gb2312_chars(include_level2: bool) -> set[str]:
    """生成 GB2312 一级（3,755 字）或一二级全量（6,763 字）规范简体汉字集合。"""
    end_zone = 0xF8 if include_level2 else 0xD8
    chars: set[str] = set()
    for b1 in range(0xB0, end_zone):
        for b2 in range(0xA1, 0xFF):
            try:
                ch = bytes([b1, b2]).decode("gb2312")
            except UnicodeDecodeError:
                continue
            if len(ch) == 1:
                chars.add(ch)
    return chars


def scan_repo_chars(repo_root: Path) -> set[str]:
    """扫描前端源码与游戏资料目录，确保全仓式神、御魂、技能与文案字符 100% 纳入子集。"""
    chars: set[str] = set()
    exts = {".ts", ".tsx", ".json", ".css", ".html"}
    for rel in (
        "apps/desktop/src",
        "apps/desktop/public/data",
        "packages/ui/src",
        "packages/ui/playground",
        "packages/game-assets/src",
        "packages/game-assets/data",
        "packages/stage3d/src",
    ):
        root = repo_root / rel
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if path.is_file() and path.suffix in exts:
                chars.update(path.read_text(encoding="utf-8", errors="ignore"))
    return {ch for ch in chars if ord(ch) >= 0x20}


def build_charsets(repo_root: Path) -> dict[str, set[str]]:
    """按用途构建三档字符集：纯拉丁数字、标题书法子集与全量 CJK 正文字集。"""
    latin = {chr(c) for c in range(0x20, 0x7F)} | set(EXTRA_SYMBOLS)
    cjk_punct = {chr(c) for c in range(0x3000, 0x3040)} | {
        chr(c) for c in range(0xFF01, 0xFF5F)
    }
    repo = scan_repo_chars(repo_root)
    return {
        "latin": latin,
        "cjk_display": latin | cjk_punct | gb2312_chars(False) | repo,
        "cjk_full": latin | cjk_punct | gb2312_chars(True) | repo,
    }


def rewrite_rfn_names(font: object, family: str) -> None:
    """遵循 SIL OFL 1.1 第 3 条，将子集化衍生字体内部名称替换为无保留字自有族名。"""
    name_table = font["name"]  # type: ignore[index]
    replacements = {
        1: family,
        2: "Regular",
        3: f"1.000;ZAIJ;{family}-Regular",
        4: f"{family} Regular",
        6: f"{family}-Regular",
        16: family,
        17: "Regular",
    }
    for name_id, value in replacements.items():
        name_table.setName(value, name_id, 3, 1, 0x0409)
        name_table.setName(value, name_id, 1, 0, 0)


def subset_single(
    spec: FontSpec, source_path: Path, output_path: Path, chars: Iterable[str]
) -> dict[str, object]:
    """执行单个字体的 WOFF2 无损轮廓子集化，并校验输出完整性与哈希。"""
    options = Options()
    options.flavor = "woff2"
    options.layout_features = list(spec.features)
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
    options.name_legacy = True
    options.desubroutinize = False
    options.hinting = True
    font = load_font(str(source_path), options)
    try:
        subsetter = Subsetter(options=options)
        subsetter.populate(text="".join(sorted(set(chars))))
        subsetter.subset(font)
        rewrite_rfn_names(font, spec.family_name)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        save_font(font, str(output_path), options)
        glyph_count = len(font.getGlyphOrder())
    finally:
        font.close()
    raw = output_path.read_bytes()
    return {
        "file": spec.output_name,
        "family": spec.family_name,
        "glyphs": glyph_count,
        "bytes": len(raw),
        "kib": round(len(raw) / 1024, 1),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }


def main() -> None:
    """解析上游字体目录并批量输出合规 WOFF2 子集与统计清单。"""
    repo_root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(
        description="构建崽记开源 SIL OFL 1.1 WOFF2 字库子集"
    )
    parser.add_argument("--upstream", required=True, help="上游原始 TTF 文件目录")
    parser.add_argument(
        "--out",
        default=str(repo_root / "packages/ui/assets/fonts"),
        help="WOFF2 输出目录",
    )
    args = parser.parse_args()
    charsets = build_charsets(repo_root)
    results = [
        subset_single(
            spec,
            Path(args.upstream).resolve() / spec.source_name,
            Path(args.out).resolve() / spec.output_name,
            charsets[spec.charset],
        )
        for spec in FONT_SPECS
    ]
    total_bytes = sum(int(item["bytes"]) for item in results)
    print(
        json.dumps(
            {"totalMiB": round(total_bytes / 1048576, 3), "fonts": results},
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
