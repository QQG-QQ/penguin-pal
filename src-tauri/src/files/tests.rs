use super::*;

fn sample() -> Site {
    Site {
        name: "demo".into(),
        host: "127.0.0.1".into(),
        port: 22,
        username: "tester".into(),
        fingerprint: String::new(),
    }
}

#[test]
fn site_storage_and_validation() {
    let root = tempfile::tempdir().unwrap();
    let state = ManagerState::new(root.path());
    let mut site = sample();
    site.port = 0;
    assert!(site.server().is_err());
    site.port = 22;
    state.update(&site, false).unwrap();
    site.fingerprint = "test fingerprint".into();
    assert_eq!(state.update(&site, false).unwrap().len(), 1);
    assert_eq!(state.book().unwrap()[0].fingerprint, site.fingerprint);
    assert!(!fs::read_to_string(&state.sites)
        .unwrap()
        .contains("password"));
    assert!(state.update(&site, true).unwrap().is_empty());
}

#[test]
#[cfg(windows)]
fn saved_password_is_bound_to_the_site_and_fingerprint() {
    let tmp = tempfile::tempdir().unwrap();
    let state = ManagerState::new(tmp.path());
    let mut site = sample();
    site.name = Uuid::new_v4().to_string();
    site.fingerprint = "test pin".into();
    let value = Uuid::new_v4().to_string();
    state.update(&site, false).unwrap();
    site.store_password(&value).unwrap();
    let restored = ManagerState::new(tmp.path());
    let result = restored.resolve_password(&site, String::new(), true);
    let mut wrong = site.clone();
    wrong.fingerprint = "different".into();
    let rejected = restored
        .resolve_password(&wrong, String::new(), true)
        .is_err();
    let in_book = fs::read_to_string(&state.sites).unwrap().contains(&value);
    restored.forget_password(&site).unwrap();
    assert!(result.is_ok_and(|v| v == value));
    assert!(rejected && !in_book);
    assert!(restored
        .resolve_password(&site, String::new(), true)
        .is_err());
    site.store_password(&value).unwrap();
    state.update(&site, true).unwrap();
    assert!(ManagerState::password_sites(&[site]).is_empty());
}

#[test]
fn local_changes_and_paths() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().to_str().unwrap();
    let local = Side(None);
    for name in [
        "..", ".", "foo/bar", "..\\x", "x:y", "NUL.txt", "COM1", "name.", "name ", "x\n",
    ] {
        assert!(local.child(dir, name).is_err(), "{name}");
    }
    change(local, dir, "mkdir", "中文", "", false).unwrap();
    let sub = tmp.path().join("中文");
    fs::write(sub.join("f"), b"x").unwrap();
    assert!(change(local, dir, "delete", "中文", "", true).is_err());
    fs::write(tmp.path().join("a"), b"a").unwrap();
    assert!(change(local, dir, "rename", "a", "中文", false).is_err());
    change(local, dir, "rename", "a", "b", false).unwrap();
    assert!(change(local, dir, "delete", "b", "", false).is_err());
    assert_eq!(fs::read(tmp.path().join("b")).unwrap(), b"a");
    change(local, dir, "delete", "b", "", true).unwrap();
    assert_eq!(local.list(dir).unwrap().len(), 1);
    assert!(local.directory("relative").is_err());
    assert!(local.directory(r"\\server\share").is_err());
}

#[test]
#[ignore = "requires isolated disposable loopback SFTP fixture on stdin"]
fn loopback_transfer() {
    let mut fixture = String::new();
    std::io::stdin().read_line(&mut fixture).unwrap();
    let fixture: Value = serde_json::from_str(&fixture).unwrap();
    let mut site = sample();
    site.port = fixture["port"].as_u64().unwrap() as u16;
    let password = fixture["password"].as_str().unwrap();
    site.fingerprint = "mismatch".into();
    assert!(connect(&site, password).err().unwrap().contains("指纹"));
    site.fingerprint = fixture["fingerprint"].as_str().unwrap().to_string();
    let link = connect(&site, password).unwrap();
    let remote = Side(Some(&link.sftp));
    let root = tempfile::tempdir().unwrap();
    let upload = root.path().join("上传目录");
    let download = root.path().join("下载");
    fs::create_dir_all(upload.join("empty")).unwrap();
    fs::create_dir(&download).unwrap();
    let payload = vec![0x17; 1024 * 1024 + 57];
    fs::write(upload.join("内容.dat"), &payload).unwrap();
    let cancelled = AtomicBool::new(false);
    let put = || {
        transfer::copy(
            &link.sftp,
            true,
            upload.to_str().unwrap(),
            &link.home,
            &cancelled,
            |_, _| {},
        )
    };
    assert_eq!(put().unwrap(), payload.len() as u64);
    assert!(put().is_err());
    let remote_dir = remote.child(&link.home, "上传目录").unwrap();
    assert_eq!(remote.list(&remote_dir).unwrap().len(), 2);
    change(remote, &remote_dir, "chmod", "内容.dat", "640", true).unwrap();
    change(remote, &remote_dir, "rename", "内容.dat", "new.dat", false).unwrap();
    transfer::copy(
        &link.sftp,
        false,
        &remote_dir,
        download.to_str().unwrap(),
        &cancelled,
        |_, _| {},
    )
    .unwrap();
    assert_eq!(
        fs::read(download.join("上传目录/new.dat")).unwrap(),
        payload
    );
    assert!(download.join("上传目录/empty").is_dir());
    change(remote, &remote_dir, "delete", "new.dat", "", true).unwrap();
    change(remote, &remote_dir, "delete", "empty", "", true).unwrap();
    change(remote, &link.home, "delete", "上传目录", "", true).unwrap();
    cancelled.store(true, Ordering::Release);
    assert!(put().unwrap_err().contains("取消"));
    assert!(remote.list(&link.home).unwrap().is_empty());
}
