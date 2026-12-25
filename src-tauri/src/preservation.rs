use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

fn unique_sibling(path: &Path, suffix: &str) -> io::Result<PathBuf> {
    let name = path.file_name().ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidInput, "Missing filename")
    })?;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?
        .as_nanos();

    Ok(path.with_file_name(format!(
        "{}.glyph-{}-{}-{}",
        name.to_string_lossy(),
        std::process::id(),
        stamp,
        suffix
    )))
}

fn write_new(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)?;

    let result = file.write_all(bytes)
        .and_then(|_| file.sync_all());

    drop(file);

    if result.is_err() {
        let _ = fs::remove_file(path);
    }

    result
}

#[allow(dead_code)]
pub(crate) fn replace_document(
    path: &Path,
    expected: &[u8],
    replacement: &[u8],
) -> io::Result<PathBuf> {
    let metadata = fs::symlink_metadata(path)?;

    if !metadata.is_file() || metadata.file_type().is_symlink() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Destination must be a regular file"
        ));
    }

    if metadata.permissions().readonly() {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "Destination is read-only"
        ));
    }

    if replacement.is_empty() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Empty replacement rejected"
        ));
    }

    let current = fs::read(path)?;

    if current != expected {
        return Err(io::Error::other(
            "Document changed outside Glyph"
        ));
    }

    let backup = unique_sibling(path, "backup")?;
    let temporary = unique_sibling(path, "pending")?;

    write_new(&backup, &current)?;
    write_new(&temporary, replacement)?;

    let result = (|| {
        if fs::read(&temporary)? != replacement {
            return Err(io::Error::other(
                "Replacement verification failed"
            ));
        }

        fs::set_permissions(&temporary, metadata.permissions())?;

        if fs::read(path)? != expected {
            return Err(io::Error::other(
                "Document changed during save"
            ));
        }

        fs::rename(&temporary, path)?;

        Ok(backup.clone())
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Trial {
        root: PathBuf,
        path: PathBuf,
    }

    impl Trial {
        fn new() -> Self {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();

            let root = std::env::temp_dir().join(format!(
                "glyph-vault-{}-{}",
                std::process::id(),
                stamp
            ));

            fs::create_dir(&root).unwrap();

            let path = root.join("trial.docx");
            fs::write(&path, b"original").unwrap();

            Self { root, path }
        }
    }

    impl Drop for Trial {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn replacement_preserves_original_backup() {
        let trial = Trial::new();

        let backup = replace_document(
            &trial.path,
            b"original",
            b"updated"
        ).unwrap();

        assert_eq!(fs::read(&trial.path).unwrap(), b"updated");
        assert_eq!(fs::read(backup).unwrap(), b"original");
    }

    #[test]
    fn external_changes_are_rejected() {
        let trial = Trial::new();

        fs::write(&trial.path, b"external edit").unwrap();

        assert!(replace_document(
            &trial.path,
            b"original",
            b"updated"
        ).is_err());

        assert_eq!(
            fs::read(&trial.path).unwrap(),
            b"external edit"
        );
    }

    #[test]
    fn empty_replacement_is_rejected() {
        let trial = Trial::new();

        assert!(replace_document(
            &trial.path,
            b"original",
            b""
        ).is_err());

        assert_eq!(fs::read(&trial.path).unwrap(), b"original");
    }

    #[test]
    fn missing_destination_is_rejected() {
        let trial = Trial::new();

        fs::remove_file(&trial.path).unwrap();

        assert!(replace_document(
            &trial.path,
            b"original",
            b"updated"
        ).is_err());

        assert!(!trial.path.exists());
    }

    #[test]
    fn repeated_saves_preserve_recovery_versions() {
        let trial = Trial::new();

        let first = replace_document(
            &trial.path,
            b"original",
            b"second"
        ).unwrap();

        let second = replace_document(
            &trial.path,
            b"second",
            b"third"
        ).unwrap();

        assert_ne!(first, second);
        assert_eq!(fs::read(first).unwrap(), b"original");
        assert_eq!(fs::read(second).unwrap(), b"second");
        assert_eq!(fs::read(&trial.path).unwrap(), b"third");
    }

    #[test]
    fn successful_save_leaves_no_pending_file() {
        let trial = Trial::new();

        replace_document(
            &trial.path,
            b"original",
            b"updated"
        ).unwrap();

        for entry in fs::read_dir(&trial.root).unwrap() {
            let name = entry.unwrap().file_name();

            assert!(!name.to_string_lossy().ends_with("-pending"));
        }
    }
}