use super::*;
use std::io::Write;
#[test]
#[ignore = "requires a verified disposable directory on an authorized test server"]
fn remote_operations() -> Result<()> {
    let env = |key| std::env::var(key).map_err(|_| format!("Missing {key}"));
    let mut line = String::new();
    if std::env::var_os("PP_TEST_FIXTURE").is_some() {
        std::io::stdin()
            .read_line(&mut line)
            .map_err(|_| "fixture")?;
    }
    let login = || -> Result<ssh2::Session> {
        if !line.is_empty() {
            let config: Value = serde_json::from_str(&line).map_err(|_| "fixture")?;
            let srv = Server {
                host: "127.0.0.1".into(),
                username: "tester".into(),
                namespace: "files".into(),
                port: config["port"].as_u64().unwrap() as u16,
                fingerprint: config["fingerprint"].as_str().unwrap().into(),
            };
            assert!(!srv.fingerprint.is_empty());
            let (ssh, _, _) = session(&srv)?;
            authenticate(&ssh, &srv.username, config["password"].as_str().unwrap())?;
            return Ok(ssh);
        }
        let srv = Server {
            host: env("PP_TEST_HOST")?,
            username: env("PP_TEST_USER")?,
            namespace: "files".into(),
            port: 22,
            fingerprint: String::new(),
        };
        let (ssh, _, known) = session(&srv)?;
        if !known {
            return Err("server not in known_hosts".into());
        }
        if let Ok(identity) = env("PP_TEST_IDENTITY") {
            ssh.userauth_pubkey_file(&srv.username, None, Path::new(&identity), None)
                .map_err(|_| "key authentication failed")?;
        } else {
            authenticate(&ssh, &srv.username, "")?
        }
        Ok(ssh)
    };
    terminal::test_shell(login()?)?;
    let ssh = login()?;
    let s = ssh.sftp().map_err(|_| "SFTP")?;
    let side = Side(Some(&s));
    let base = side.directory(&env("PP_TEST_DIR")?)?;
    assert_eq!(
        side.inspect(&side.child(&base, "context-snapshot.md")?)?
            .kind,
        "file"
    );
    let root = side.child(&base, &format!("fixture-{}", Uuid::new_v4()))?;
    let dir = Path::new(&root);
    side.mkdir(&root)?;
    let test = || -> Result<()> {
        let tmp = tempfile::tempdir().unwrap();
        let local = tmp.path().to_str().unwrap();
        let payload = vec![77u8; 524301];
        let name = "binary.dat";
        let file = tmp.path().join(name);
        fs::write(&file, &payload).unwrap();
        let partial = transfer::partial_name(file.to_str().unwrap(), payload.len() as u64);
        let mut prev = s.create(Path::new(&side.child(&root, &partial)?)).unwrap();
        prev.write_all(&payload[..98304]).unwrap();
        prev.close().unwrap();
        let mut observations = vec![];
        transfer::copy(
            &s,
            true,
            file.to_str().unwrap(),
            &root,
            &false.into(),
            |n, _| observations.push(n),
        )?;
        assert!(observations.contains(&98304));
        let downloads = tmp.path().join("download");
        fs::create_dir(&downloads).unwrap();
        let partial = transfer::partial_name(&side.child(&root, name)?, payload.len() as u64);
        fs::write(downloads.join(&partial), &payload[..21777]).unwrap();
        observations.clear();
        transfer::copy(
            &s,
            false,
            &side.child(&root, name)?,
            downloads.to_str().unwrap(),
            &false.into(),
            |n, _| observations.push(n),
        )?;
        assert!(observations.contains(&21777));
        assert_eq!(fs::read(downloads.join(name)).unwrap(), payload);
        fs::write(tmp.path().join("changes.txt"), "before").unwrap();
        let rows = reconcile::compare(&s, local, &root)?;
        let missing = rows.into_iter().find(|r| r.path == "changes.txt").unwrap();
        reconcile::apply(&s, local, &root, missing, true, false)?;
        let state = reconcile::read_text(side, &root, "changes.txt")?;
        let expected = state["revision"].as_str().unwrap();
        reconcile::save_text(side, &root, "changes.txt", "after", expected)?;
        assert!(reconcile::save_text(side, &root, "changes.txt", "overwrite", expected).is_err());
        let conflict = reconcile::compare(&s, local, &root)?
            .into_iter()
            .find(|r| r.path == "changes.txt")
            .unwrap();
        reconcile::apply(&s, local, &root, conflict, false, true)?;
        assert_eq!(
            fs::read_to_string(tmp.path().join("changes.txt")).unwrap(),
            "after"
        );
        Ok(())
    };
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(test));
    for file in side.list(&root)? {
        assert_eq!(file.kind, "file");
        s.unlink(Path::new(&side.child(&root, &file.name)?))
            .unwrap()
    }
    s.rmdir(dir).unwrap();
    drop(s);
    let _ = ssh.disconnect(None, "Test complete", None);
    result.unwrap()
}
