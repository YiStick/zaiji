// 使用独立中文临时目录验证读取组件复用、更新、侧载清扫（含 DELETE_PENDING）及编译期哈希强验。
use super::*;
use std::{
    mem::size_of,
    os::windows::{fs::OpenOptionsExt, io::AsRawHandle},
    sync::Barrier,
    thread,
};
use windows_sys::Win32::Storage::FileSystem::{
    DELETE, FILE_DISPOSITION_INFO, FILE_SHARE_READ, FileDispositionInfo, SetFileInformationByHandle,
};

fn stage_verified(
    directory: &Path,
    source: &Path,
    expected_sha256: Option<&str>,
) -> io::Result<PathBuf> {
    crate::win_security::ensure_admin_locked_dir(directory, true)
        .map_err(|err| io::Error::new(ErrorKind::PermissionDenied, err))?;
    stage_verified_in_locked_dir(directory, source, expected_sha256)
}

fn stage(directory: &Path, source: &Path) -> io::Result<PathBuf> {
    stage_verified(directory, source, None)
}

struct Fixture {
    root: PathBuf,
    source: PathBuf,
    runtime: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let seq = TEMPORARY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let root =
            std::env::temp_dir().join(format!("崽记 读取副本测试-{}-{seq}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let (source, runtime) = (root.join("zaiji_live_agent_v1.dll"), root.join("运行 组件"));
        fs::write(&source, b"first build").unwrap();
        Self {
            root,
            source,
            runtime,
        }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn mark_readonly(path: &Path) {
    let mut perm = fs::metadata(path).unwrap().permissions();
    perm.set_readonly(true);
    fs::set_permissions(path, perm).unwrap();
}

#[test]
fn installed_file_updates_while_previous_runtime_copy_is_locked() {
    let fixture = Fixture::new();
    let current = stage(&fixture.runtime, &fixture.source).unwrap();
    let locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(&current)
        .unwrap();
    assert_eq!(current, stage(&fixture.runtime, &fixture.source).unwrap());
    assert!(OpenOptions::new().write(true).open(&current).is_err());
    fs::write(&fixture.source, b"updated build").unwrap();

    let updated = stage(&fixture.runtime, &fixture.source).unwrap();
    assert_ne!(current.file_name(), updated.file_name());
    assert_eq!(fs::read(&current).unwrap(), b"first build");
    assert_eq!(fs::read(&updated).unwrap(), b"updated build");
    drop(locked);
}

#[test]
fn concurrent_reads_share_one_complete_copy() {
    let fixture = Fixture::new();
    let barrier = Barrier::new(2);
    let run = || {
        barrier.wait();
        stage(&fixture.runtime, &fixture.source).unwrap()
    };
    thread::scope(|s| {
        let (a, b) = (s.spawn(run), s.spawn(run));
        assert_eq!(a.join().unwrap(), b.join().unwrap());
    });
    assert_eq!(fs::read_dir(&fixture.runtime).unwrap().count(), 2);
    assert!(fixture.runtime.join("zaiji_live_agent_v1.dll").is_file());
}

#[test]
fn corrupt_copy_is_rejected() {
    let fixture = Fixture::new();
    let current = stage(&fixture.runtime, &fixture.source).unwrap();
    fs::write(&current, b"different data").unwrap();
    assert_eq!(
        stage(&fixture.runtime, &fixture.source).unwrap_err().kind(),
        ErrorKind::InvalidData
    );
}

#[test]
fn stages_launcher_and_sibling_dll_in_locked_runtime_and_blocks_locked_or_delete_pending_sideloads()
{
    let fixture = Fixture::new();
    let launcher_src = fixture.root.join("zaiji-live-launcher.exe");
    fs::write(&launcher_src, b"MZ-launcher-v1").unwrap();
    let expected_hex = format!("{:x}", Sha256::digest(b"MZ-launcher-v1"));

    // 1. 强验 SHA-256 暂存启动器至受锁 runtime 目录，并验证 verify_locked_readonly 阻断写/删及篡改
    let staged_exe = stage_verified(&fixture.runtime, &launcher_src, Some(&expected_hex)).unwrap();
    let guard = verify_locked_readonly(&staged_exe, Some(&expected_hex)).unwrap();
    assert!(OpenOptions::new().write(true).open(&staged_exe).is_err());
    assert!(fs::remove_file(&staged_exe).is_err());
    drop(guard);
    fs::write(&launcher_src, b"MZ-tampered").unwrap();
    assert_eq!(
        stage_verified(&fixture.runtime, &launcher_src, Some(&expected_hex))
            .unwrap_err()
            .kind(),
        ErrorKind::InvalidData
    );

    // 2. 预植 +R 侧载 bcrypt.dll、非空 .exe.local DotLocal 侧载目录、+R 旧版同级基准 DLL 与旧版副本
    let stale_sibling = fixture.runtime.join("zaiji_live_agent_v1.dll");
    fs::write(&stale_sibling, b"stale-readonly-sibling").unwrap();
    mark_readonly(&stale_sibling);
    let staged_dll = stage(&fixture.runtime, &fixture.source).unwrap();
    assert_eq!(fs::read(&stale_sibling).unwrap(), b"first build");

    let exe_name = staged_exe.file_name().unwrap().to_string_lossy();
    let dotlocal_dir = fixture.runtime.join(format!("{exe_name}.local"));
    fs::create_dir_all(&dotlocal_dir).unwrap();
    let dotlocal_dll = dotlocal_dir.join("bcrypt.dll");
    fs::write(&dotlocal_dll, b"MZ-dotlocal-sideload").unwrap();
    mark_readonly(&dotlocal_dll);
    let rogue_bcrypt = fixture.runtime.join("bcrypt.dll");
    fs::write(&rogue_bcrypt, b"MZ-rogue-sideload").unwrap();
    mark_readonly(&rogue_bcrypt);

    // 占锁或处于 DELETE_PENDING 的非信任侧载节点必须 Fail-Closed 返回 Err，释放后彻底清扫
    let open_ro = |p: &Path| {
        OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(p)
            .unwrap()
    };
    let (held_rogue, held_dotlocal) = (open_ro(&rogue_bcrypt), open_ro(&dotlocal_dll));
    assert!(
        super::super::scrub_runtime_dir(&fixture.runtime, &[&staged_exe, &staged_dll]).is_err()
    );
    drop((held_dotlocal, held_rogue));

    let rogue_dp = fixture.runtime.join("version.dll");
    fs::write(&rogue_dp, b"MZ-dp").unwrap();
    #[rustfmt::skip]
    let held_dp = OpenOptions::new().access_mode(DELETE).share_mode(FILE_SHARE_READ).open(&rogue_dp).unwrap();
    let disp = FILE_DISPOSITION_INFO { DeleteFile: true };
    #[rustfmt::skip]
    unsafe { assert_ne!(SetFileInformationByHandle(held_dp.as_raw_handle(), FileDispositionInfo, (&raw const disp).cast(), size_of::<FILE_DISPOSITION_INFO>() as u32), 0) };
    assert!(
        super::super::scrub_runtime_dir(&fixture.runtime, &[&staged_exe, &staged_dll]).is_err()
    );
    drop(held_dp);

    super::super::scrub_runtime_dir(&fixture.runtime, &[&staged_exe, &staged_dll]).unwrap();
    assert!(!dotlocal_dir.exists() && !rogue_bcrypt.exists() && !rogue_dp.exists());
    assert!(staged_exe.is_file() && staged_dll.is_file());

    // 3. 核验真实 release 四组件编译期 SHA-256 暂存及同级基准 DLL 逐字节一致
    let rel_dir =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../crates/live-reader/target/release");
    let (real_exe, real_live) = (
        rel_dir.join("zaiji-live-launcher.exe"),
        rel_dir.join("zaiji_live_agent_v1.dll"),
    );
    if real_exe.is_file() && real_live.is_file() {
        let rt_exe = stage_verified(
            &fixture.runtime,
            &real_exe,
            Some(env!("ZAIJI_PINNED_LAUNCHER_SHA256")),
        )
        .unwrap();
        let rt_dll = stage_verified(
            &fixture.runtime,
            &real_live,
            Some(env!("ZAIJI_PINNED_LIVE_AGENT_SHA256")),
        )
        .unwrap();
        let sibling = rt_exe.parent().unwrap().join("zaiji_live_agent_v1.dll");
        assert_eq!(fs::read(&sibling).unwrap(), fs::read(&rt_dll).unwrap());
    }
}
