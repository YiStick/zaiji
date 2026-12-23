// 客户端进程入口：区分音量恢复监护与正常界面启动，避免监护模式创建窗口。
#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

// 无输入参数；恢复监护完成后直接退出，更新自重启先等待旧进程释放单实例锁，正常启动交由应用库管理生命周期。
fn main() {
    if !zaiji_desktop_lib::audio_recovery_mode() {
        zaiji_desktop_lib::wait_for_parent_exit_if_requested();
        zaiji_desktop_lib::run()
    }
}
