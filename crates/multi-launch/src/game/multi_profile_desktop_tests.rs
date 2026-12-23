// 在系统临时目录复现缺失桌面、重定向入口及旧档案修补，不访问真实桌面或账号缓存。
use super::*;
use std::{
    os::windows::process::CommandExt,
    path::PathBuf,
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

// 只持有本测试专属根目录；清理不跟随目录联接进入其他位置。
struct Temporary(PathBuf);
impl Temporary {
    // 以进程和纳秒标识创建独立目录，返回夹具所有权。
    fn new() -> Self {
        // stamp、root 是夹具唯一后缀与固定系统临时根下的目标。
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("zaiji-desktop-test-{}-{stamp}", std::process::id()));
        fs::create_dir(&root).unwrap();
        Self(root)
    }

    // relative 是夹具内相对目录名，返回创建后的绝对路径。
    fn directory(&self, relative: &str) -> PathBuf {
        // path 始终由测试中固定的相对字符串构成。
        let path = self.0.join(relative);
        fs::create_dir_all(&path).unwrap();
        path
    }
}
impl Drop for Temporary {
    // 只递归清理已核实的测试根；Rust remove_dir_all 不跟随目录联接进入外部目标。
    fn drop(&mut self) {
        assert_eq!(self.0.parent(), Some(std::env::temp_dir().as_path()));
        assert!(
            self.0
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("zaiji-desktop-test-")
        );
        fs::remove_dir_all(&self.0).unwrap();
    }
}

// 真实子进程沿隔离 USERPROFILE 的 Desktop 读取重定向目录中的文件，登录缓存仍各自独立。
#[test]
fn child_reads_redirected_desktop_while_profiles_and_parent_environment_stay_private() {
    // temporary、desktop 是无账号数据的夹具与模拟 OneDrive 中文桌面；parent 是原环境快照。
    let temporary = Temporary::new();
    let desktop = temporary.directory("OneDrive 重定向/桌面目录");
    let parent = ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP"]
        .map(|key| (key, std::env::var_os(key)));
    fs::write(desktop.join("desktop-fixture.txt"), b"desktop fixture").unwrap();
    // name 标识两个互相隔离的账号替身。
    for name in ["A", "B"] {
        // profile、command 分别代表两个账号独有目录及实际启动的只读文件子进程。
        let profile = temporary.0.join(name);
        let mut command = Command::new("cmd.exe");
        command
            .args(["/D", "/C"])
            .raw_arg("type \"%USERPROFILE%\\Desktop\\desktop-fixture.txt\"");
        crate::multi_account_environment::configure(&mut command, &profile, Some(&desktop))
            .unwrap();
        // result 核实子进程确实能打开文件；每个目录中的 marker 核实登录数据没有共享。
        let result = command.output().unwrap();
        assert!(
            result.status.success(),
            "{}",
            String::from_utf8_lossy(&result.stderr)
        );
        assert_eq!(result.stdout, b"desktop fixture");
        fs::write(profile.join("AppData/Roaming/marker"), name).unwrap();
        assert_eq!(
            fs::canonicalize(profile.join("Desktop")).unwrap(),
            fs::canonicalize(&desktop).unwrap()
        );
    }
    assert_eq!(
        fs::read(temporary.0.join("A/AppData/Roaming/marker")).unwrap(),
        b"A"
    );
    assert_eq!(
        fs::read(temporary.0.join("B/AppData/Roaming/marker")).unwrap(),
        b"B"
    );
    for (key, value) in parent {
        assert_eq!(std::env::var_os(key), value);
    }
    // 只解除一个桌面入口不删除真实桌面文件，另一个账号继续可读。
    junction::delete(temporary.0.join("A/Desktop")).unwrap();
    assert_eq!(
        fs::read(temporary.0.join("B/Desktop/desktop-fixture.txt")).unwrap(),
        b"desktop fixture"
    );
}

// 重复准备和已存在的独立目录均不覆盖内容，也不擅自重定向既有桌面入口。
#[test]
fn existing_desktop_directories_and_links_are_preserved() {
    // temporary、first、second 分别是夹具根和两个模拟真实桌面。
    let temporary = Temporary::new();
    let first = temporary.directory("first");
    let second = temporary.directory("second");
    let profile = temporary.directory("profile");
    prepare(&profile, Some(&first)).unwrap();
    prepare(&profile, Some(&second)).unwrap();
    assert_eq!(
        fs::canonicalize(profile.join("Desktop")).unwrap(),
        fs::canonicalize(&first).unwrap()
    );
    // independent 中已有用户文件，入口准备只检查可用性。
    let independent = temporary.directory("independent");
    fs::create_dir(independent.join("Desktop")).unwrap();
    fs::write(independent.join("Desktop/existing.txt"), b"preserve").unwrap();
    prepare(&independent, Some(&first)).unwrap();
    assert_eq!(
        fs::read(independent.join("Desktop/existing.txt")).unwrap(),
        b"preserve"
    );
}

// 无实际桌面时创建可用空目录；冲突文件、失效联接和私有目录联接必须保留且报错。
#[test]
fn unavailable_or_conflicting_paths_never_overwrite_existing_data() {
    // temporary、profile、missing 分别是夹具、独立档案及不可用的真实桌面。
    let temporary = Temporary::new();
    let profile = temporary.directory("fallback");
    let missing = temporary.0.join("offline-desktop");
    prepare(&profile, Some(&missing)).unwrap();
    assert!(profile.join("Desktop").is_dir());
    assert!(!missing.exists());
    // conflict 保留同名文件；broken 保留原失效联接；linked 拒绝把私有根联接当作账号目录。
    let conflict = temporary.directory("conflict");
    fs::write(conflict.join("Desktop"), b"preserve").unwrap();
    assert!(prepare(&conflict, None).is_err());
    assert_eq!(fs::read(conflict.join("Desktop")).unwrap(), b"preserve");
    let broken = temporary.directory("broken");
    let target = temporary.directory("removed-target");
    junction::create(&target, broken.join("Desktop")).unwrap();
    fs::remove_dir(&target).unwrap();
    assert!(prepare(&broken, None).is_err());
    assert!(fs::symlink_metadata(broken.join("Desktop")).is_ok());
    let linked = temporary.0.join("linked-profile");
    junction::create(&profile, &linked).unwrap();
    assert!(prepare(&linked, None).is_err());
}

// 错误的系统桌面若指向私有根本身、父目录或子目录，只回退实体入口，避免联接递归。
#[test]
fn recursive_desktop_targets_fall_back_to_independent_directories() {
    // temporary 是夹具根；name 区分三种可能形成循环的目标关系。
    let temporary = Temporary::new();
    for name in ["self", "parent", "child"] {
        // profile、target 分别是私有根与本例异常的系统桌面候选。
        let profile = temporary.directory(name);
        let target = match name {
            "self" => profile.clone(),
            "parent" => temporary.0.clone(),
            _ => temporary.directory(&format!("{name}/nested")),
        };
        prepare(&profile, Some(&target)).unwrap();
        assert!(profile.join("Desktop").is_dir());
        assert_eq!(
            fs::canonicalize(profile.join("Desktop")).unwrap(),
            fs::canonicalize(&profile).unwrap().join("Desktop")
        );
    }
}

// 客户端启动修补旧档案时只处理稳定账号目录，不创建空档案或触碰其他目录。
#[test]
fn repairs_initialized_profiles_without_creating_accounts_or_changing_caches() {
    // temporary、root、desktop 是旧档案根和模拟桌面；id 是合法稳定编号。
    let temporary = Temporary::new();
    let root = temporary.directory("accounts");
    let desktop = temporary.directory("actual-desktop");
    let id = "11111111-1111-4111-8111-111111111111";
    let profile = temporary.directory(&format!("accounts/{id}/profile"));
    fs::write(profile.join("cache-marker"), b"preserve").unwrap();
    fs::create_dir(root.join("22222222-2222-4222-8222-222222222222")).unwrap();
    fs::create_dir(root.join("other")).unwrap();
    assert_eq!(repair_profiles(&root, Some(&desktop)).unwrap(), 1);
    assert_eq!(repair_profiles(&root, Some(&desktop)).unwrap(), 1);
    assert_eq!(fs::read(profile.join("cache-marker")).unwrap(), b"preserve");
    assert_eq!(
        fs::canonicalize(profile.join("Desktop")).unwrap(),
        fs::canonicalize(&desktop).unwrap()
    );
    assert!(!root.join("other/profile").exists());
    assert!(
        !root
            .join("22222222-2222-4222-8222-222222222222/profile")
            .exists()
    );
    assert!(!root.join("accounts.json").exists());
}

// 旧档案扫描不得沿账号或 profile 联接进入其他目录，根目录本身的联接也必须拒绝。
#[test]
fn repair_skips_linked_accounts_and_profiles_without_writing_their_targets() {
    // temporary、root、external 是夹具、档案根和不能被修补写入的目标目录。
    let temporary = Temporary::new();
    let root = temporary.directory("accounts");
    let external = temporary.directory("external");
    fs::create_dir(external.join("profile")).unwrap();
    junction::create(&external, root.join("11111111-1111-4111-8111-111111111111")).unwrap();
    // account 是实体账号根，但 profile 是指向外部目录的联接。
    let account = temporary.directory("accounts/22222222-2222-4222-8222-222222222222");
    junction::create(&external, account.join("profile")).unwrap();
    assert_eq!(repair_profiles(&root, None).unwrap(), 0);
    assert!(!external.join("Desktop").exists());
    assert!(!external.join("profile/Desktop").exists());
    // linked_root 验证在创建档案锁前拒绝根目录联接。
    let linked_root = temporary.0.join("linked-root");
    junction::create(&external, &linked_root).unwrap();
    assert!(repair_profiles(&linked_root, None).is_err());
    assert!(!external.join("accounts.lock").exists());
}
