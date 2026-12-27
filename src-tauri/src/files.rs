// Робота з файлами в папках, які користувач сам обрав (Vault, папка синхронізації).
use std::path::{Component, Path, PathBuf};

pub type Result<T> = std::result::Result<T, String>;

/// Відносний шлях не може виходити за межі обраної папки.
pub fn join_safe(root: &str, rel: &str) -> Result<PathBuf> {
    let root = Path::new(root);
    if !root.is_absolute() {
        return Err("Вкажіть повний шлях до папки".into());
    }
    if !root.is_dir() {
        return Err(format!("Папки не існує: {}", root.display()));
    }
    let rel = Path::new(rel);
    if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err("Некоректний відносний шлях".into());
    }
    Ok(root.join(rel))
}

/// Запис через тимчасовий файл, щоб збій не залишив половину вмісту.
pub fn write_atomic(path: &Path, data: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    {
        use std::io::Write;
        let mut f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(data).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

pub fn read_opt(path: &Path) -> Result<Option<String>> {
    match std::fs::read(path) {
        Ok(b) => Ok(Some(String::from_utf8_lossy(&b).into_owned())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Рекурсивний список файлів із потрібним розширенням; приховані папки пропускаються.
pub fn list(root: &Path, ext: &str) -> Result<Vec<String>> {
    fn walk(base: &Path, dir: &Path, ext: &str, out: &mut Vec<String>, depth: u8) {
        if depth > 12 || out.len() >= 5000 {
            return;
        }
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_dir() {
                walk(base, &e.path(), ext, out, depth + 1);
            } else if kind.is_file() && name.to_lowercase().ends_with(ext) {
                if let Ok(rel) = e.path().strip_prefix(base) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    let mut out = Vec::new();
    if root.is_dir() {
        walk(root, root, ext, &mut out, 0);
    }
    out.sort();
    Ok(out)
}

/// Записує двійковий файл із base64, якщо такого ще немає.
pub fn put_base64(path: &Path, data: &str) -> Result<()> {
    use base64::Engine;
    if path.exists() {
        return Ok(());
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    write_atomic(path, &bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_escape_and_writes_atomically() {
        let dir = std::env::temp_dir().join(format!("edir-files-{}", crate::db::now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let root = dir.to_string_lossy().to_string();
        assert!(join_safe(&root, "../x.md").is_err());
        assert!(join_safe(&root, "/etc/passwd").is_err());
        assert!(join_safe("relative", "x.md").is_err());
        let p = join_safe(&root, "Держави/Тест.md").unwrap();
        write_atomic(&p, "вміст".as_bytes()).unwrap();
        assert_eq!(read_opt(&p).unwrap().unwrap(), "вміст");
        assert_eq!(list(&dir, ".md").unwrap(), ["Держави/Тест.md"]);
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn binary_files_are_written_once() {
        let dir = std::env::temp_dir().join(format!("edir-put-{}", std::process::id()));
        let p = dir.join("sub").join("a.bin");
        put_base64(&p, "AAEC").unwrap();
        put_base64(&p, "AwQF").unwrap();
        assert_eq!(std::fs::read(&p).unwrap(), vec![0, 1, 2]);
        assert!(put_base64(&dir.join("b.bin"), "не base64").is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
