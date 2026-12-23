// 验证 4× 超采样图钉渲染器的常态透明命中、悬停/按下渐变、置顶对比、失焦淡化及多 DPI 预乘不变式。
use super::*;
use crate::multi_caption_pin_theme::{
    PinInteraction, PinVisualState, TitlebarTone, is_color_light, resolve_palette,
};

/// 构造指定物理尺寸、DPI、主题与状态的位图渲染规格。
fn spec(size: (i32, i32), dpi: u32, tone: TitlebarTone, state: PinVisualState) -> PinRenderSpec {
    PinRenderSpec {
        width: size.0,
        height: size.1,
        dpi,
        pinned: state.pinned,
        palette: resolve_palette(tone, state),
    }
}

/// 构造 96 DPI 标准按钮（46×30）下的位图渲染规格。
fn std_spec(
    tone: TitlebarTone,
    pinned: bool,
    active: bool,
    interaction: PinInteraction,
) -> PinRenderSpec {
    spec(
        (46, 30),
        96,
        tone,
        PinVisualState {
            pinned,
            active,
            interaction,
        },
    )
}

/// 读取 top-down BGRA 位图中 (x, y) 处的四通道像素 [b, g, r, a]。
fn pixel_at(pixels: &[u8], width: usize, x: usize, y: usize) -> [u8; 4] {
    let offset = (y * width + x) * 4;
    [
        pixels[offset],
        pixels[offset + 1],
        pixels[offset + 2],
        pixels[offset + 3],
    ]
}

/// 统计整张位图中所有像素的 alpha 总和，用于量化墨色强度与填充面积。
fn sum_alpha(pixels: &[u8]) -> u64 {
    pixels
        .as_chunks::<4>()
        .0
        .iter()
        .map(|px| u64::from(px[3]))
        .sum()
}

/// 统计与四角背景不同的图标可见像素数量及最大 alpha 值。
fn icon_stats(pixels: &[u8], bg: [u8; 4]) -> (usize, u8) {
    pixels
        .as_chunks::<4>()
        .0
        .iter()
        .fold((0, 0), |(cnt, max_a), &px| {
            if px != bg {
                (cnt + 1, max_a.max(px[3]))
            } else {
                (cnt, max_a)
            }
        })
}

#[test]
fn normal_background_uses_alpha_one_for_click_hit_testing() {
    // 常态背景角落像素必须为 [0, 0, 0, 1]（视觉透明但保留完整鼠标命中区）。
    for tone in [TitlebarTone::Light, TitlebarTone::Dark] {
        let px = render_pin_bitmap(&std_spec(tone, false, true, PinInteraction::Normal));
        assert_eq!(px.len(), 46 * 30 * 4);
        assert_eq!(pixel_at(&px, 46, 0, 0), [0, 0, 0, 1]);
        assert_eq!(pixel_at(&px, 46, 45, 29), [0, 0, 0, 1]);
    }
}

#[test]
fn hover_and_pressed_background_alpha_progress_monotonically() {
    // 浅色与深色标题栏下，背景不透明度严格满足 Normal(1) < Hovered < Pressed。
    for tone in [TitlebarTone::Light, TitlebarTone::Dark] {
        let n = render_pin_bitmap(&std_spec(tone, false, true, PinInteraction::Normal));
        let h = render_pin_bitmap(&std_spec(tone, false, true, PinInteraction::Hovered));
        let p = render_pin_bitmap(&std_spec(tone, false, true, PinInteraction::Pressed));
        let (an, ah, ap) = (
            pixel_at(&n, 46, 0, 0)[3],
            pixel_at(&h, 46, 0, 0)[3],
            pixel_at(&p, 46, 0, 0)[3],
        );
        assert_eq!(an, 1);
        assert!(ah > an && ap > ah);
        if tone == TitlebarTone::Dark {
            assert!(pixel_at(&h, 46, 0, 0)[2] > 0);
            assert!(pixel_at(&p, 46, 0, 0)[2] > pixel_at(&h, 46, 0, 0)[2]);
        } else {
            assert_eq!(
                (pixel_at(&h, 46, 0, 0)[2], pixel_at(&p, 46, 0, 0)[2]),
                (0, 0)
            );
        }
    }
}

#[test]
fn pinned_filled_upright_differs_clearly_from_unpinned_tilted_outline() {
    // 置顶实心垂直图钉与未置顶 45° 描边图钉像素明显不同，且实心态总墨量显著更高。
    let base = PinVisualState {
        pinned: false,
        active: true,
        interaction: PinInteraction::Normal,
    };
    let unpinned = render_pin_bitmap(&spec((69, 44), 144, TitlebarTone::Light, base));
    let pinned = render_pin_bitmap(&spec(
        (69, 44),
        144,
        TitlebarTone::Light,
        PinVisualState {
            pinned: true,
            ..base
        },
    ));
    assert_ne!(unpinned, pinned);
    assert!(sum_alpha(&pinned) > sum_alpha(&unpinned));
    assert!(pixel_at(&pinned, 69, 34, 27)[3] > 180);
}

#[test]
fn inactive_dims_ink_to_approx_45_percent_and_hover_restores_full_ink() {
    // 失焦常态图标淡化至约 45% 透明度；鼠标悬停在失焦窗口按钮上时立即恢复完整清晰墨色。
    for tone in [TitlebarTone::Light, TitlebarTone::Dark] {
        let act = std_spec(tone, true, true, PinInteraction::Normal);
        let inact = std_spec(tone, true, false, PinInteraction::Normal);
        let hov = std_spec(tone, true, false, PinInteraction::Hovered);
        let ratio = f32::from(inact.palette.ink.a) / f32::from(act.palette.ink.a);
        assert!((0.40..=0.52).contains(&ratio));
        assert_eq!(hov.palette.ink.a, act.palette.ink.a);
        assert!(
            sum_alpha(&render_pin_bitmap(&act)) > sum_alpha(&render_pin_bitmap(&inact)) * 15 / 10
        );
    }
}

#[test]
fn light_and_dark_themes_maintain_high_contrast_and_color_threshold() {
    // 浅色标题栏使用深黑墨色，深色标题栏使用纯白墨色，并校验亮度判定边界。
    assert!(is_color_light(0x00FF_FFFF));
    assert!(!is_color_light(0x0018_1818));
    let light = render_pin_bitmap(&std_spec(
        TitlebarTone::Light,
        true,
        true,
        PinInteraction::Normal,
    ));
    let dark = render_pin_bitmap(&std_spec(
        TitlebarTone::Dark,
        true,
        true,
        PinInteraction::Normal,
    ));
    assert_eq!(
        light.as_chunks::<4>().0.iter().map(|p| p[2]).max().unwrap(),
        0
    );
    assert!(dark.as_chunks::<4>().0.iter().map(|p| p[2]).max().unwrap() > 200);
}

#[test]
fn renders_valid_premultiplied_bgra_across_96_to_192_dpi() {
    // 覆盖 96/120/144/192 DPI 下描边与实心两种形态，严守 r/g/b <= a 预乘不变式且图标清晰可见。
    for (dpi, w, h) in [(96, 46, 30), (120, 58, 37), (144, 69, 44), (192, 92, 60)] {
        for pinned in [false, true] {
            for tone in [TitlebarTone::Light, TitlebarTone::Dark] {
                let state = PinVisualState {
                    pinned,
                    active: true,
                    interaction: PinInteraction::Normal,
                };
                let pixels = render_pin_bitmap(&spec((w, h), dpi, tone, state));
                assert_eq!(pixels.len(), (w * h * 4) as usize);
                for px in pixels.as_chunks::<4>().0 {
                    assert!(px[0] <= px[3] && px[1] <= px[3] && px[2] <= px[3]);
                }
                let (changed, max_a) = icon_stats(&pixels, [0, 0, 0, 1]);
                assert!(changed >= 20 && max_a >= 180);
            }
        }
    }
}
