// 记录提前定位、完整尺寸确认与贴边后的相对变化，不输出绝对坐标或身份。
use serde::Serialize;
use windows_sys::Win32::Foundation::HWND;

#[derive(Default, Serialize)]
pub struct PositionTrace {
    // 阶段和确认结果分别记录；位置失败不能伪造成尺寸已失败或已成功。
    pub stage: &'static str,
    pub size_confirmed: bool,
    pub position_confirmed: bool,
    pub last_client: Option<[i32; 2]>,
    pub position_failure: Option<crate::multi_position_failure::PositionFailureReport>,
    pub confirmation: Option<crate::multi_window_confirmation::ConfirmationReport>,
    // 相对初始位置的物理像素变化；查询失败显式为空，不伪造坐标。
    pub placement: Option<crate::multi_position_batch::PositionTiming>,
    pub clamp: Option<crate::multi_position_batch::PositionTiming>,
    pub before: Option<(i32, i32)>,
    pub after_placement: Option<(i32, i32)>,
    pub after_confirmation: Option<(i32, i32)>,
    pub after_clamp: Option<(i32, i32)>,
}

pub(crate) struct Trace {
    // anchor只在本轮内存使用，report不保留屏幕绝对位置。
    anchor: Option<(i32, i32)>,
    pub asynchronous: bool,
    pub report: PositionTrace,
}

impl Trace {
    /// 对已核实主窗口建立相对原点，诊断失败不改变启动成功判定。
    pub fn begin(hwnd: HWND, asynchronous: bool) -> Self {
        let anchor = point(hwnd);
        Self {
            anchor,
            asynchronous,
            report: PositionTrace {
                stage: "initial",
                before: anchor.map(|_| (0, 0)),
                ..Default::default()
            },
        }
    }

    /// 记录当前窗口相对初始原点的位移，不能用诊断坐标执行窗口移动。
    pub fn sample(&self, hwnd: HWND) -> Option<(i32, i32)> {
        self.relative(point(hwnd))
    }

    /// current只能是本轮真实读取的点，不能传入计划坐标伪造定位样本。
    pub fn relative(&self, current: Option<(i32, i32)>) -> Option<(i32, i32)> {
        let (anchor, current) = self.anchor.zip(current)?;
        Some((
            current.0.checked_sub(anchor.0)?,
            current.1.checked_sub(anchor.1)?,
        ))
    }
}

/// hwnd由启动操作持有，诊断仅进行一次边界读取。
fn point(hwnd: HWND) -> Option<(i32, i32)> {
    crate::multi_window_bounds::bounds(hwnd)
        .ok()
        .map(|bounds| (bounds.visible.left, bounds.visible.top))
}
