// 排列诊断仅保留本轮耗时与操作数，几何由最终真实复核生成，不记录账号或路径。
use serde::Serialize;

#[derive(Default, Serialize)]
pub struct LayoutTiming {
    // 准备及测量、纯布局、实际位置处理、最终复核及几何生成，单位毫秒。
    pub measure_ms: f64,
    pub plan_ms: f64,
    pub move_ms: f64,
    pub verify_ms: f64,
    // moved为需要执行位置处理的数量，unchanged为已经在目标位置而跳过的数量。
    pub moved: usize,
    pub unchanged: usize,
    // 提交、观察、等待和图钉处理及相对位置差，禁止写入身份或绝对位置。
    pub position: crate::multi_position_batch::PositionTiming,
}

#[derive(Serialize)]
pub struct LayoutReport {
    // 成功数、最终真实几何及原生阶段时间；失败时不会生成成功报告。
    pub count: usize,
    pub geometries: Vec<crate::multi_window_bounds::InstanceGeometry>,
    pub timing: LayoutTiming,
}
