// 4× 超采样 CPU 抗锯齿图钉图标渲染器，生成 32 位预乘 BGRA 像素缓冲。
use crate::multi_caption_pin_theme::PinPalette;

// 每像素 4×4 超采样网格（16 个子采样点），保证斜线与小尺寸矢量图标平滑清晰。
const SUPERSAMPLE: usize = 4;
// 标准 100% 缩放（96 DPI）下原生标题栏图标参考基准，用于换算物理线宽与图标尺寸。
const BASE_DPI: f32 = 96.0;
// 与 Windows 11 原生标题栏按钮（10×10 DIP、1.0 DIP 线宽）视觉匹配的图钉逻辑尺寸与线宽。
const ICON_SIZE_DIP: f32 = 12.0;
const STROKE_DIP: f32 = 1.05;
// 45° 旋转常数（cos 45° = sin 45° = √2 / 2），用于未置顶态斜向描边图钉。
const FRAC_1_SQRT_2: f32 = std::f32::consts::FRAC_1_SQRT_2;

// 归一化图钉头部轮廓多边形（局部坐标 [-0.5, 0.5]，顶部朝上，左右对称）。
const HEAD_POLYGON: &[(f32, f32)] = &[
    (-0.23, -0.46),
    (0.23, -0.46),
    (0.17, -0.36),
    (0.19, -0.05),
    (0.35, 0.09),
    (-0.35, 0.09),
    (-0.19, -0.05),
    (-0.17, -0.36),
];
// 归一化图钉针尖起止点（从底座中心垂直向下延伸）。
const NEEDLE_START: (f32, f32) = (0.0, 0.09);
const NEEDLE_END: (f32, f32) = (0.0, 0.47);

/// 单帧图钉位图绘制所需的尺寸、DPI、置顶态与配色参数。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct PinRenderSpec {
    /// 按钮物理宽度（像素）。
    pub(crate) width: i32,
    /// 按钮物理高度（像素）。
    pub(crate) height: i32,
    /// 所属主窗当前物理 DPI（96/120/144/192 等）。
    pub(crate) dpi: u32,
    /// 为真时绘制垂直实心图钉，为假时绘制 45° 倾斜描边图钉。
    pub(crate) pinned: bool,
    /// 当前帧的背景与图标墨色。
    pub(crate) palette: PinPalette,
}

/// 计算点 (px, py) 到线段 a-b 的欧氏距离。
fn dist_to_segment(px: f32, py: f32, a: (f32, f32), b: (f32, f32)) -> f32 {
    // dx、dy 为线段方向向量；len_sq 为长度平方，退化为点时直接算点距。
    let dx = b.0 - a.0;
    let dy = b.1 - a.1;
    let len_sq = dx * dx + dy * dy;
    let t = if len_sq <= f32::EPSILON {
        0.0
    } else {
        (((px - a.0) * dx + (py - a.1) * dy) / len_sq).clamp(0.0, 1.0)
    };
    let proj_x = a.0 + t * dx;
    let proj_y = a.1 + t * dy;
    ((px - proj_x).powi(2) + (py - proj_y).powi(2)).sqrt()
}

/// 射线法判断归一化点 (u, v) 是否位于图钉头部闭合多边形内部。
fn point_in_head(u: f32, v: f32) -> bool {
    // inside 记录水平向右射线穿越多边形边的奇偶性。
    let mut inside = false;
    let count = HEAD_POLYGON.len();
    let mut prev = HEAD_POLYGON[count - 1];
    for &curr in HEAD_POLYGON {
        if (curr.1 > v) != (prev.1 > v) {
            let x_at_v = prev.0 + (v - prev.1) * (curr.0 - prev.0) / (curr.1 - prev.1);
            if u < x_at_v {
                inside = !inside;
            }
        }
        prev = curr;
    }
    inside
}

/// 判断局部归一化坐标 (u, v) 是否命中图钉几何；pinned 为真绘制实心，为假绘制描边。
fn hits_pin(u: f32, v: f32, pinned: bool, half_stroke: f32) -> bool {
    // 针尖在置顶实心态略微加粗以对齐单像素竖线，未置顶态与主体保持统一描边粗细。
    let needle_half = if pinned {
        half_stroke * 1.15
    } else {
        half_stroke
    };
    if dist_to_segment(u, v, NEEDLE_START, NEEDLE_END) <= needle_half {
        return true;
    }
    if pinned && point_in_head(u, v) {
        return true;
    }
    // 未置顶态按完整线宽描边，置顶态仅对轮廓外沿做轻量平滑对齐视觉体量。
    let outline_half = if pinned {
        half_stroke * 0.45
    } else {
        half_stroke
    };
    let count = HEAD_POLYGON.len();
    for idx in 0..count {
        if dist_to_segment(u, v, HEAD_POLYGON[idx], HEAD_POLYGON[(idx + 1) % count]) <= outline_half
        {
            return true;
        }
    }
    false
}

/// 生成 top-down 32 位预乘 BGRA 像素缓冲，供分层窗口透明提交。
pub(crate) fn render_pin_bitmap(spec: &PinRenderSpec) -> Vec<u8> {
    if spec.width <= 0 || spec.height <= 0 {
        return Vec::new();
    }
    let width = spec.width as usize;
    let height = spec.height as usize;
    // scale 为物理 DPI 缩放倍率；icon_size 限制在按钮可视尺寸内防止紧凑标题栏溢出。
    let scale = (spec.dpi.max(96) as f32) / BASE_DPI;
    let max_icon = ((spec.height as f32) * 0.62).min((spec.width as f32) * 0.55);
    let icon_size = (ICON_SIZE_DIP * scale).min(max_icon).max(8.0);
    let half_stroke = ((STROKE_DIP * scale) / icon_size) * 0.5;
    // 置顶态将垂直轴对齐到像素中心（整数 + 0.5），确保 100% DPI 下的竖直针尖锐利不发虚。
    let cx = if spec.pinned {
        (spec.width / 2) as f32 + 0.5
    } else {
        (spec.width as f32) * 0.5
    };
    let cy = (spec.height as f32) * 0.5;
    let inv_size = 1.0 / icon_size;
    // bg、ink 为直通配色；bg_a 与 bg_r/g/b 为预乘背景通道。
    let bg = spec.palette.background;
    let ink = spec.palette.ink;
    let bg_a = f32::from(bg.a) / 255.0;
    let bg_r = f32::from(bg.r) * bg_a;
    let bg_g = f32::from(bg.g) * bg_a;
    let bg_b = f32::from(bg.b) * bg_a;
    let ink_a_base = f32::from(ink.a) / 255.0;
    let total_samples = (SUPERSAMPLE * SUPERSAMPLE) as f32;
    let mut pixels = vec![0_u8; width * height * 4];
    for y in 0..height {
        for x in 0..width {
            // hits 累计 4×4 子采样网格命中图标的个数。
            let mut hits = 0_u32;
            for sy in 0..SUPERSAMPLE {
                let py = y as f32 + (sy as f32 + 0.5) / SUPERSAMPLE as f32;
                let ny = (py - cy) * inv_size;
                for sx in 0..SUPERSAMPLE {
                    let px = x as f32 + (sx as f32 + 0.5) / SUPERSAMPLE as f32;
                    let nx = (px - cx) * inv_size;
                    // 未置顶态执行逆向 -45° 映射，使绘制出的图钉顺时针倾斜 45°（针尖指向左下）。
                    let (u, v) = if spec.pinned {
                        (nx, ny)
                    } else {
                        (
                            nx * FRAC_1_SQRT_2 + ny * FRAC_1_SQRT_2,
                            -nx * FRAC_1_SQRT_2 + ny * FRAC_1_SQRT_2,
                        )
                    };
                    if hits_pin(u, v, spec.pinned, half_stroke) {
                        hits += 1;
                    }
                }
            }
            // Porter-Duff source-over 合成并严格保证预乘约束 r/g/b <= a。
            let cov = (hits as f32) / total_samples;
            let fa = ink_a_base * cov;
            let inv_fa = 1.0 - fa;
            let out_a = ((fa + bg_a * inv_fa) * 255.0).round().clamp(0.0, 255.0) as u8;
            let out_r = (f32::from(ink.r) * fa + bg_r * inv_fa)
                .round()
                .clamp(0.0, f32::from(out_a)) as u8;
            let out_g = (f32::from(ink.g) * fa + bg_g * inv_fa)
                .round()
                .clamp(0.0, f32::from(out_a)) as u8;
            let out_b = (f32::from(ink.b) * fa + bg_b * inv_fa)
                .round()
                .clamp(0.0, f32::from(out_a)) as u8;
            let offset = (y * width + x) * 4;
            pixels[offset] = out_b;
            pixels[offset + 1] = out_g;
            pixels[offset + 2] = out_r;
            pixels[offset + 3] = out_a;
        }
    }
    pixels
}

#[cfg(test)]
#[path = "multi_caption_pin_render_tests.rs"]
mod tests;
