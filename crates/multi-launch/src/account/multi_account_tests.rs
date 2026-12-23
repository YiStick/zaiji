// 验证真实文件持久化、进程身份及子进程环境隔离，不访问真实账号缓存。
use super::*;
use std::{
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

// 临时目录只位于系统临时目录下；清理前核实其父目录与专用名称。
struct Temporary(PathBuf);
impl Temporary {
    fn new() -> Self {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("zaiji-account-test-{}-{stamp}", std::process::id()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Temporary {
    fn drop(&mut self) {
        assert_eq!(self.0.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.0
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-account-test-")
        );
        fs::remove_dir_all(&self.0).unwrap();
    }
}

// 构造不含登录资料的档案记录，角色编号用于检查写入后保留。
fn record() -> AccountRecord {
    AccountRecord {
        id: "11111111-1111-4111-8111-111111111111".into(),
        label: "主号".into(),
        role: Some(AccountRole {
            old_server_id: None,
            name: "测试角色".into(),
            server_id: 12,
            short_id: 345,
        }),
        active: None,
        expected_role: None,
        binding_window_id: None,
        binding_verified: false,
        auto_label: false,
        binding_logged_in: false,
        binding_closed: false,
        binding_reminded: false,
        binding_error: None,
    }
}

// 两次提交覆盖原子替换目标，角色身份不会因修改备注丢失。
#[test]
fn persists_updates_atomically_without_discarding_role() {
    let directory = Temporary::new();
    let mut file = AccountFile {
        version: 1,
        accounts: vec![record()],
    };
    save(&directory.0, &file).unwrap();
    file.accounts[0].label = "修改后的备注".into();
    save(&directory.0, &file).unwrap();
    let restored = load(&directory.0).unwrap();
    assert_eq!(restored.accounts[0].label, "修改后的备注");
    assert_eq!(restored.accounts[0].role.as_ref().unwrap().short_id, 345);
    assert!(!directory.0.join("accounts.next.json").exists());
}

// 损坏、未知版本及重复档案都必须报错，保留原文件供恢复。
#[test]
fn corrupted_or_unknown_files_do_not_silently_become_empty() {
    let directory = Temporary::new();
    let path = directory.0.join("accounts.json");
    fs::write(&path, "broken").unwrap();
    assert!(load(&directory.0).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "broken");
    fs::write(&path, r#"{"version":2,"accounts":[]}"#).unwrap();
    assert!(load(&directory.0).is_err());
    // 损坏样本直接写入测试文件，生产保存接口不允许覆盖未知版本。
    let duplicate = AccountFile {
        version: 1,
        accounts: vec![record(), record()],
    };
    fs::write(&path, serde_json::to_vec(&duplicate).unwrap()).unwrap();
    assert!(load(&directory.0).is_err());
}

// 即使 PID 相同，创建时间或程序路径不同也不能算仍被原账号占用。
#[test]
fn process_identity_rejects_reused_pid_and_other_executable() {
    let current = crate::multi_account_process::inspect(std::process::id(), "test".into())
        .unwrap()
        .unwrap();
    assert!(is_running(&current).unwrap());
    let mut reused = current.clone();
    reused.created += 1;
    assert!(!is_running(&reused).unwrap());
    reused.created = current.created;
    reused.image = "other.exe".into();
    assert!(!is_running(&reused).unwrap());
}

// 启动真实子进程，核对两个档案的目录互不相同，父进程环境未变。
#[test]
fn separate_children_receive_distinct_appdata_and_parent_is_unchanged() {
    let directory = Temporary::new();
    let parent = std::env::var_os("APPDATA");
    for name in ["A", "B"] {
        let profile = directory.0.join(name);
        let mut command = Command::new("cmd.exe");
        command.args(["/D", "/C", "echo %APPDATA%"]);
        crate::multi_account_environment::configure(&mut command, &profile, None).unwrap();
        let result = command.output().unwrap();
        assert!(result.status.success());
        assert_eq!(
            String::from_utf8_lossy(&result.stdout).trim(),
            profile.join("AppData/Roaming").to_string_lossy()
        );
        assert_eq!(std::env::var_os("APPDATA"), parent);
    }
}

// 中文备注按字符计算长度，并拒绝控制字符。
#[test]
fn validates_labels_without_treating_them_as_login_credentials() {
    assert!(validate_label("  ").is_err());
    assert!(validate_label("名字\n换行").is_err());
    assert!(validate_label(&"号".repeat(41)).is_err());
    assert!(validate_label(&"号".repeat(40)).is_ok());
}

// 不同文件句柄模拟两个客户端，第二个必须等待第一个释放档案锁。
#[test]
fn prevents_cross_client_account_write_races() {
    let directory = Temporary::new();
    let guard = lock(&directory.0).unwrap();
    assert!(lock(&directory.0).is_err());
    drop(guard);
    assert!(lock(&directory.0).is_ok());
}

// 重名不能证明同一角色，改名也不能改变已核对的稳定身份。
#[test]
fn role_check_uses_server_and_role_ids_instead_of_display_name() {
    let mut current = record().role.unwrap();
    let previous = current.clone();
    current.name = "改名后的角色".into();
    assert!(crate::multi_account_identity::ensure_role(Some(&previous), &current).is_ok());
    current.server_id += 1;
    assert!(crate::multi_account_identity::ensure_role(Some(&previous), &current).is_err());
    current.server_id = previous.server_id;
    current.short_id += 1;
    assert!(crate::multi_account_identity::ensure_role(Some(&previous), &current).is_err());
}

// 更新角色档案前保留完整上一版，界面缓存清理不影响此独立备份。
#[test]
fn account_update_preserves_previous_version() {
    let directory = Temporary::new();
    let mut file = AccountFile {
        version: 1,
        accounts: vec![record()],
    };
    save(&directory.0, &file).unwrap();
    file.accounts[0].label = "新备注".into();
    save(&directory.0, &file).unwrap();
    let bytes = fs::read(directory.0.join("accounts.previous.json")).unwrap();
    let previous: AccountFile = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(previous.accounts[0].label, "主号");
    assert_eq!(load(&directory.0).unwrap().accounts[0].label, "新备注");
}

// 损坏的账号文件必须保留，不能被后续空列表或默认值覆盖。
#[test]
fn damaged_account_file_is_not_replaced() {
    let directory = Temporary::new();
    let path = directory.0.join("accounts.json");
    fs::write(&path, b"damaged").unwrap();
    let file = AccountFile {
        version: 1,
        accounts: vec![],
    };
    assert!(save(&directory.0, &file).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"damaged");
}
