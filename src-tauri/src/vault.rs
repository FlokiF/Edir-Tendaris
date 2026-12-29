// Секрети (довгий жетон входу на сервер) лежать у Диспетчері облікових даних Windows, а не в базі програми.
// На інших системах, де програма запускається лише для розробки, — у файлі, доступному тільки власникові.
#[cfg(windows)]
mod imp {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC};
    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }
    pub fn save(_: &std::path::Path, key: &str, secret: &str) -> Result<(), String> {
        let (mut target, mut user) = (wide(&format!("EdirTendaris/{key}")), wide("Едір - Тендаріс"));
        let mut blob = secret.as_bytes().to_vec();
        let mut c: CREDENTIALW = unsafe { std::mem::zeroed() };
        c.Type = CRED_TYPE_GENERIC;
        c.TargetName = target.as_mut_ptr();
        c.UserName = user.as_mut_ptr();
        c.CredentialBlob = blob.as_mut_ptr();
        c.CredentialBlobSize = blob.len() as u32;
        c.Persist = CRED_PERSIST_LOCAL_MACHINE;
        if unsafe { CredWriteW(&c, 0) } == 0 {
            return Err(format!("Windows не зберегла вхід (код {}).", unsafe { GetLastError() }));
        }
        Ok(())
    }
    pub fn load(_: &std::path::Path, key: &str) -> Result<Option<String>, String> {
        let target = wide(&format!("EdirTendaris/{key}"));
        let mut p: *mut CREDENTIALW = std::ptr::null_mut();
        if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut p) } == 0 {
            let e = unsafe { GetLastError() };
            return if e == ERROR_NOT_FOUND { Ok(None) } else { Err(format!("Windows не віддала збережений вхід (код {e}).")) };
        }
        let bytes = unsafe {
            let c = &*p;
            let v = std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize).to_vec();
            CredFree(p as *const _);
            v
        };
        String::from_utf8(bytes).map(Some).map_err(|e| e.to_string())
    }
    pub fn clear(_: &std::path::Path, key: &str) {
        unsafe { CredDeleteW(wide(&format!("EdirTendaris/{key}")).as_ptr(), CRED_TYPE_GENERIC, 0) };
    }
}
#[cfg(not(windows))]
mod imp {
    use std::path::{Path, PathBuf};
    fn file(root: &Path, key: &str) -> PathBuf {
        root.join(format!(".login-{key}"))
    }
    pub fn save(root: &Path, key: &str, secret: &str) -> Result<(), String> {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let (path, part) = (file(root, key), root.join(format!(".login-{key}.part")));
        let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&part).map_err(|e| e.to_string())?;
        f.write_all(secret.as_bytes()).and_then(|_| f.sync_all()).and_then(|_| std::fs::rename(&part, path)).map_err(|e| e.to_string())
    }
    pub fn load(root: &Path, key: &str) -> Result<Option<String>, String> {
        match std::fs::read_to_string(file(root, key)) {
            Ok(s) => Ok(Some(s)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
    pub fn clear(root: &Path, key: &str) {
        let _ = std::fs::remove_file(file(root, key));
    }
}
pub use imp::{clear, load, save};

#[cfg(test)]
mod tests {
    #[test]
    fn keeps_replaces_and_forgets() {
        let dir = std::env::temp_dir().join(format!("edir-vault-{}", crate::db::now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let key = format!("test-{}", crate::db::now_ms());
        assert_eq!(super::load(&dir, &key).unwrap(), None);
        super::save(&dir, &key, "перший").unwrap();
        super::save(&dir, &key, "другий").unwrap();
        assert_eq!(super::load(&dir, &key).unwrap().as_deref(), Some("другий"));
        super::clear(&dir, &key);
        assert_eq!(super::load(&dir, &key).unwrap(), None);
        std::fs::remove_dir_all(dir).ok();
    }
}
