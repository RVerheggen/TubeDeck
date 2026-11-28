//! Persistent app settings (stored as JSON in the SQLite `settings` table).

use crate::{installer::Channel, options::DownloadOptions};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Dark,
    Light,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub theme: Theme,
    /// Default output folder when a job's options don't set one.
    pub download_folder: String,
    pub max_concurrent: u32,
    /// Automatic retries for transient failures (network, HTTP 403/429/5xx). 0 = off.
    pub auto_retry: u32,
    /// Resume downloads that were running or queued when TubeDeck closed.
    pub resume_on_startup: bool,
    /// Windows notification when all downloads are done (while TubeDeck isn't focused).
    pub notify_when_done: bool,
    /// Offer to add a link found on the clipboard when TubeDeck gets focus.
    pub suggest_clipboard: bool,
    /// Release channel for the managed yt-dlp.
    pub ytdlp_channel: Channel,
    /// Check daily and update the managed yt-dlp automatically.
    pub auto_update: bool,
    /// Last automatic update check (ms since epoch).
    pub last_update_check: u64,
    /// TubeDeck version that ran last, to notice updates (also ones installed by a version
    /// that didn't leave an "updated" note yet).
    pub last_version: String,
    /// Optional explicit binary paths; empty = auto-detect.
    pub ytdlp_path: String,
    pub ffmpeg_path: String,
    pub deno_path: String,
    /// Options currently loaded in the Configure view.
    pub current_options: DownloadOptions,
    pub active_preset_id: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: Theme::System,
            download_folder: String::new(),
            max_concurrent: 3,
            auto_retry: 3,
            resume_on_startup: true,
            notify_when_done: true,
            suggest_clipboard: true,
            ytdlp_channel: Channel::Stable,
            auto_update: true,
            last_update_check: 0,
            last_version: String::new(),
            ytdlp_path: String::new(),
            ffmpeg_path: String::new(),
            deno_path: String::new(),
            current_options: DownloadOptions::default(),
            active_preset_id: Some("builtin-best-video".into()),
        }
    }
}

impl Settings {
    /// Clamp values that came from disk or the UI into valid ranges.
    pub fn sanitized(mut self) -> Self {
        self.max_concurrent = self.max_concurrent.clamp(1, 10);
        self.auto_retry = self.auto_retry.min(5);
        self
    }
}
