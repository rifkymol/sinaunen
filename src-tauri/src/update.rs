//! New versions of the app. They are downloaded in the background, and installed when the learner says so.
use crate::ai::Fail;
use std::{sync::Mutex, time::Duration};
use tauri::{utils::platform::bundle_type, AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The new version that is downloaded and waits for a restart.
#[derive(Default)]
pub struct Waiting(Mutex<Option<(Update, Vec<u8>)>>);

impl Waiting {
    fn version(&self) -> Option<String> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|w| w.0.version.clone())
    }
}

/// Looks for a newer version and downloads it. Returns the version that is ready to install.
/// The download is only accepted when it is signed with our key.
#[tauri::command]
pub async fn find_update(app: AppHandle, waiting: State<'_, Waiting>) -> Result<Option<String>, Fail> {
    // An app that runs from the source code is updated with git.
    if bundle_type().is_none() {
        return Ok(None);
    }
    let found = app.updater_builder().timeout(Duration::from_secs(20)).build()?.check().await?;
    let ready = waiting.version();
    match found {
        Some(update) if ready.as_ref() != Some(&update.version) => {
            let file = update.download(|_, _| {}, || {}).await?;
            let version = update.version.clone();
            *waiting.0.lock().unwrap_or_else(|e| e.into_inner()) = Some((update, file));
            Ok(Some(version))
        }
        _ => Ok(ready),
    }
}

/// Installs the version that is ready and opens the app again. On Windows the installer does the opening.
#[tauri::command(async)]
pub fn install_update(app: AppHandle, waiting: State<Waiting>) -> Result<(), Fail> {
    if let Some((update, file)) = waiting.0.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        update.install(file)?;
        app.restart();
    }
    Ok(())
}
