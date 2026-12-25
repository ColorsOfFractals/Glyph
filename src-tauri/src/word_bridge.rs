use std::path::Path;
use std::sync::Mutex;
use tauri_plugin_fs::FsExt;

static SAVE_LOCK: Mutex<()> = Mutex::new(());

#[tauri::command]
pub fn replace_word(
    app: tauri::AppHandle,
    path: String,
    expected: Vec<u8>,
    replacement: Vec<u8>,
) -> Result<String, String> {
    let _guard = SAVE_LOCK.lock()
        .map_err(|_| "Save lock unavailable".to_string())?;

    let path = Path::new(&path);

    if !path.is_absolute() ||
        !path.extension()
            .and_then(|value| value.to_str())
            .is_some_and(|value| value.eq_ignore_ascii_case("docx"))
    {
        return Err("Only absolute DOCX paths are supported".into());
    }

    let scope = app.try_fs_scope()
        .ok_or("Filesystem scope unavailable")?;

    if !scope.is_allowed(path) {
        return Err("Document path is not authorized".into());
    }

    let canonical = path.canonicalize()
        .map_err(|error| error.to_string())?;

    if !scope.is_allowed(&canonical) {
        return Err("Resolved document path is not authorized".into());
    }

    const LIMIT: usize = 50 * 1024 * 1024;

    if expected.len() > LIMIT || replacement.len() > LIMIT {
        return Err("Document exceeds save size limit".into());
    }

    if !expected.starts_with(b"PK\x03\x04") ||
        !replacement.starts_with(b"PK\x03\x04")
    {
        return Err("Invalid Word package signature".into());
    }

    crate::preservation::replace_document(
        path,
        &expected,
        &replacement
    )
    .map(|backup| backup.to_string_lossy().into_owned())
    .map_err(|error| error.to_string())
}