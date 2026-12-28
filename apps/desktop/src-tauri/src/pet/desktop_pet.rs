// 管理独立透明桌宠窗口与本机开关；不依赖游戏进程持续运行。
use crate::{
    pet_character::{read_character, window_title},
    pet_model_store::models_root,
    pet_startup_guard::{
        PetStartupNotice, check_manual_enable_allowed, read_preference_at,
        reconcile_preference_on_startup, save_preference_at,
    },
};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, Position, WebviewUrl, WebviewWindowBuilder,
};

// 桌宠窗口固定标识；窗口状态插件不接管其透明窗口尺寸。
pub(crate) const PET_LABEL: &str = "desktop-pet";
// 与桌宠样式保持同一透明画布尺寸；横向留白容纳固定比例的展开动作。
pub(crate) const PET_WIDTH: f64 = 544.0;
// 保留原有桌宠高度；宽度调整不改变人物在屏幕上的比例。
pub(crate) const PET_HEIGHT: f64 = 340.0;

/// 串行处理异步桌宠开关/角色切换/模型删除迁移的 Tokio 互斥锁（主 UI 线程严禁阻塞等待此锁，根除 AB-BA 死锁）。
#[derive(Default)]
pub(crate) struct PetControl(pub tauri::async_runtime::Mutex<()>);

// 获取独立配置路径；app 为当前助手应用，不写入游戏目录。
fn preference_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|folder| folder.join("desktop-pet.json"))
        .map_err(|error| format!("无法定位桌宠设置：{error}"))
}

// 读取实际偏好；文件不存在时默认关闭，损坏时明确反馈。
fn read_preference(app: &AppHandle) -> Result<bool, String> {
    read_preference_at(&preference_path(app)?)
}

// 原子替换设置文件；enabled 为窗口实际应用成功的状态。
fn save_preference(app: &AppHandle, enabled: bool) -> Result<(), String> {
    save_preference_at(&preference_path(app)?, enabled)
}

// 应用启动阶段核查上次保存的桌宠开关与本地模型可用性；缺失时自动关闭并记录一次性提示。
pub(crate) fn reconcile_startup_state(app: &AppHandle) {
    let control = app.state::<PetControl>();
    let Ok(_guard) = control.0.try_lock() else {
        return;
    };
    let notice = app.state::<PetStartupNotice>();
    let (Ok(pref_path), Ok(root)) = (preference_path(app), models_root(app)) else {
        return;
    };
    let active_character = read_character(app).unwrap_or_default();
    if let Err(error) =
        reconcile_preference_on_startup(&pref_path, &root, &active_character, &notice)
    {
        crate::diagnostics::backend_log::warn("ui", &format!("桌崽启动模型核查失败：{error}"));
    }
}

// 开启时创建唯一窗口，关闭时销毁窗口以释放渲染与动画资源。
fn apply_window(app: &AppHandle, enabled: bool) -> Result<(), String> {
    // existing 为当前桌宠窗口，已经开启时直接复用。
    if let Some(existing) = app.get_webview_window(PET_LABEL) {
        // 用户隐藏最后一个可见桌宠时恢复工作台，避免应用无入口仍留在后台。
        if !enabled
            && let Some(main) = app.get_webview_window("main")
            && !main.is_visible().unwrap_or(true)
        {
            main.show().map_err(|error| error.to_string())?;
        }
        return if enabled {
            existing.show()
        } else {
            // 关闭或收起前记录当前真实物理坐标，供下次打开恢复。
            crate::pet_position::record_current_pet_position_locked(app);
            existing.destroy()
        }
        .map_err(|error| format!("无法切换桌宠窗口：{error}"));
    }
    if !enabled {
        return Ok(());
    }
    // builder 先隐藏创建再按物理坐标精准定位，避免首帧闪烁或跨 DPI 偏移。
    let active_character = read_character(app)?;
    let target_pos = crate::pet_position::resolve_pet_window_position(app);
    let window = WebviewWindowBuilder::new(app, PET_LABEL, WebviewUrl::App("pet.html".into()))
        .title(window_title(&active_character))
        .inner_size(PET_WIDTH, PET_HEIGHT)
        .decorations(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .build()
        .map_err(|error| format!("无法创建桌宠窗口：{error}"))?;
    if let Some((x, y)) = target_pos {
        let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    }
    window
        .show()
        .map_err(|error| format!("无法显示桌宠窗口：{error}"))
}

// 启动时恢复本机设置及窗口；若开启态缺少模型则自动关闭并记录提示，不弹出 404 窗口。
#[tauri::command]
pub(crate) async fn get_desktop_pet_enabled(
    // 当前应用用于读取设置与创建窗口；control 防止并发，notice 保存自动关闭提示。
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    notice: tauri::State<'_, PetStartupNotice>,
) -> Result<bool, String> {
    let _guard = control.0.lock().await;
    let pref_path = preference_path(&app)?;
    let root = models_root(&app)?;
    let active_character = read_character(&app).unwrap_or_default();
    let enabled = reconcile_preference_on_startup(&pref_path, &root, &active_character, &notice)?;
    apply_window(&app, enabled)?;
    Ok(enabled)
}

// 应用、保存并广播开关（仅允许主工作台或桌崽窗口自身发起）；开启前强制核验本地模型存在。
#[tauri::command]
pub(crate) async fn set_desktop_pet_enabled(
    caller: tauri::WebviewWindow,
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    enabled: bool,
) -> Result<bool, String> {
    crate::window_acl::require_main_or_pet_window(&caller)?;
    // guard、previous 用于串行变更及失败回滚；损坏配置可用本次选择修复。
    let _guard = control.0.lock().await;
    if enabled {
        let active_character = read_character(&app)?;
        let root = models_root(&app)?;
        check_manual_enable_allowed(&root, &active_character)?;
    }
    let previous = read_preference(&app).unwrap_or(false);
    apply_window(&app, enabled)?;
    if let Err(error) = save_preference(&app, enabled) {
        let _ = apply_window(&app, previous);
        return Err(error);
    }
    let _ = app.emit("desktop-pet-state", enabled);
    Ok(enabled)
}

// 删除最后一个已安装模型时由持有 PetControl 锁的调用方关闭桌宠窗口并广播关闭态。
pub(crate) fn disable_if_running_locked(app: &AppHandle) -> Result<(), String> {
    apply_window(app, false)?;
    save_preference(app, false)?;
    let _ = app.emit("desktop-pet-state", false);
    Ok(())
}
