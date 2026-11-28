//! The download option model shared by the UI, presets and the engine.
//!
//! Field names are camelCase on the wire so `src/lib/types.ts` can mirror them 1:1.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Video,
    Audio,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum Quality {
    #[default]
    #[serde(rename = "best")]
    Best,
    #[serde(rename = "2160")]
    P2160,
    #[serde(rename = "1440")]
    P1440,
    #[serde(rename = "1080")]
    P1080,
    #[serde(rename = "720")]
    P720,
    #[serde(rename = "480")]
    P480,
    #[serde(rename = "360")]
    P360,
}

impl Quality {
    /// Maximum height in pixels, or `None` for "best available".
    pub fn height(self) -> Option<u32> {
        match self {
            Quality::Best => None,
            Quality::P2160 => Some(2160),
            Quality::P1440 => Some(1440),
            Quality::P1080 => Some(1080),
            Quality::P720 => Some(720),
            Quality::P480 => Some(480),
            Quality::P360 => Some(360),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Container {
    #[default]
    Mp4,
    Mkv,
    Webm,
}

impl Container {
    pub fn as_str(self) -> &'static str {
        match self {
            Container::Mp4 => "mp4",
            Container::Mkv => "mkv",
            Container::Webm => "webm",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum VideoCodec {
    #[default]
    Any,
    H264,
    Vp9,
    Av1,
}

impl VideoCodec {
    /// Value for yt-dlp's `-S vcodec:<x>` sort field.
    pub fn sort_value(self) -> Option<&'static str> {
        match self {
            VideoCodec::Any => None,
            VideoCodec::H264 => Some("h264"),
            VideoCodec::Vp9 => Some("vp9"),
            VideoCodec::Av1 => Some("av01"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AudioFormat {
    #[default]
    Best,
    Mp3,
    M4a,
    Opus,
    Flac,
    Wav,
}

impl AudioFormat {
    pub fn as_str(self) -> &'static str {
        match self {
            AudioFormat::Best => "best",
            AudioFormat::Mp3 => "mp3",
            AudioFormat::M4a => "m4a",
            AudioFormat::Opus => "opus",
            AudioFormat::Flac => "flac",
            AudioFormat::Wav => "wav",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Subtitles {
    #[default]
    None,
    Embed,
    Write,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SponsorBlock {
    #[default]
    Off,
    Mark,
    Remove,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Browser {
    Firefox,
    Edge,
    Chrome,
    Brave,
}

impl Browser {
    pub fn as_str(self) -> &'static str {
        match self {
            Browser::Firefox => "firefox",
            Browser::Edge => "edge",
            Browser::Chrome => "chrome",
            Browser::Brave => "brave",
        }
    }
}

pub const DEFAULT_FILENAME_TEMPLATE: &str = "%(title)s [%(id)s].%(ext)s";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DownloadOptions {
    pub mode: Mode,
    pub quality: Quality,
    pub container: Container,
    pub video_codec: VideoCodec,
    pub audio_format: AudioFormat,
    /// 0 (best) … 10 (worst); only used when re-encoding audio.
    pub audio_quality: u8,
    pub embed_thumbnail: bool,
    pub embed_metadata: bool,
    pub embed_chapters: bool,
    pub subtitles: Subtitles,
    pub auto_subs: bool,
    pub sub_langs: String,
    pub sponsor_block: SponsorBlock,
    pub no_playlist: bool,
    pub fragments: u32,
    pub retries: u32,
    pub rate_limit: String,
    pub cookies_from_browser: Option<Browser>,
    /// Empty = use the folder from settings.
    pub output_folder: String,
    pub filename_template: String,
    pub trim_filenames: Option<u32>,
    pub extra_args: String,
    /// Only download part of the video: start and end times ("90", "1:30", "1:02:03").
    /// Both empty = the whole video; an empty end = until the end.
    pub clip_start: String,
    pub clip_end: String,
}

/// Seconds from "90", "1:30", "1:02:03" or "1:30.5"; None when not a time.
pub fn parse_time(s: &str) -> Option<f64> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    if parts.is_empty() || parts.len() > 3 || parts.iter().any(|p| p.trim().is_empty()) {
        return None;
    }
    let (last, rest) = parts.split_last()?;
    let mut secs: f64 = 0.0;
    for p in rest {
        let n: u32 = p.trim().parse().ok()?;
        secs = secs * 60.0 + f64::from(n);
    }
    let tail: f64 = last.trim().parse().ok()?;
    if !tail.is_finite() || tail < 0.0 || (!rest.is_empty() && tail >= 60.0) {
        return None;
    }
    Some(secs * 60.0 + tail)
}

/// "1h02m03s", "1m30s", "45s" (for file names).
pub fn time_label(secs: f64) -> String {
    let whole = secs.floor() as u64;
    let frac = secs - whole as f64;
    let (h, m, s) = (whole / 3600, whole / 60 % 60, whole % 60);
    let s = if frac >= 0.05 {
        format!("{:.1}", s as f64 + frac)
    } else {
        s.to_string()
    };
    match (h, m) {
        (0, 0) => format!("{s}s"),
        (0, m) => format!("{m}m{s:0>2}s"),
        (h, m) => format!("{h}h{m:02}m{s:0>2}s"),
    }
}

fn secs_arg(secs: f64) -> String {
    let s = format!("{secs:.3}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

impl DownloadOptions {
    /// The part to download as (start, end) seconds, None for the whole video, or why the
    /// clip times are not usable.
    pub fn clip(&self) -> Result<Option<(f64, Option<f64>)>, String> {
        let (start, end) = (self.clip_start.trim(), self.clip_end.trim());
        if start.is_empty() && end.is_empty() {
            return Ok(None);
        }
        let s = if start.is_empty() {
            0.0
        } else {
            parse_time(start)
                .ok_or_else(|| format!("\"{start}\" is not a time (examples: 90, 1:30, 1:02:03)"))?
        };
        let e =
            if end.is_empty() {
                None
            } else {
                Some(parse_time(end).ok_or_else(|| {
                    format!("\"{end}\" is not a time (examples: 90, 1:30, 1:02:03)")
                })?)
            };
        if let Some(e) = e
            && e <= s
        {
            return Err("the end time must be after the start time".into());
        }
        if s == 0.0 && e.is_none() {
            return Ok(None);
        }
        Ok(Some((s, e)))
    }

    /// yt-dlp --download-sections value, e.g. "*90-150" or "*90-inf".
    pub fn clip_section(&self) -> Option<String> {
        let (s, e) = self.clip().ok()??;
        Some(format!(
            "*{}-{}",
            secs_arg(s),
            e.map(secs_arg).unwrap_or_else(|| "inf".into())
        ))
    }

    /// Added to file names so a clip doesn't collide with the full download.
    pub fn clip_label(&self) -> Option<String> {
        let (s, e) = self.clip().ok()??;
        Some(match e {
            Some(e) => format!("clip {}-{}", time_label(s), time_label(e)),
            None => format!("from {}", time_label(s)),
        })
    }
}

impl Default for DownloadOptions {
    fn default() -> Self {
        Self {
            mode: Mode::Video,
            quality: Quality::Best,
            container: Container::Mp4,
            video_codec: VideoCodec::Any,
            audio_format: AudioFormat::Best,
            audio_quality: 0,
            embed_thumbnail: true,
            embed_metadata: true,
            embed_chapters: true,
            subtitles: Subtitles::None,
            auto_subs: false,
            sub_langs: "en.*".into(),
            sponsor_block: SponsorBlock::Off,
            no_playlist: false,
            fragments: 4,
            retries: 10,
            rate_limit: String::new(),
            cookies_from_browser: None,
            output_folder: String::new(),
            filename_template: DEFAULT_FILENAME_TEMPLATE.into(),
            trim_filenames: Some(180),
            extra_args: String::new(),
            clip_start: String::new(),
            clip_end: String::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deserializes_partial_json_with_defaults() {
        let o: DownloadOptions =
            serde_json::from_str(r#"{"mode":"audio","quality":"720","audioFormat":"mp3"}"#)
                .unwrap();
        assert_eq!(o.mode, Mode::Audio);
        assert_eq!(o.quality, Quality::P720);
        assert_eq!(o.audio_format, AudioFormat::Mp3);
        assert_eq!(o.fragments, 4);
        assert_eq!(o.filename_template, DEFAULT_FILENAME_TEMPLATE);
    }

    #[test]
    fn round_trips_camel_case() {
        let json = serde_json::to_value(DownloadOptions::default()).unwrap();
        assert!(json.get("videoCodec").is_some());
        assert!(json.get("cookiesFromBrowser").is_some());
        assert_eq!(json["quality"], "best");
    }

    #[test]
    fn parses_times() {
        assert_eq!(parse_time("90"), Some(90.0));
        assert_eq!(parse_time("1:30"), Some(90.0));
        assert_eq!(parse_time(" 1:02:03 "), Some(3723.0));
        assert_eq!(parse_time("0:05.5"), Some(5.5));
        assert_eq!(parse_time("75:00"), Some(4500.0));
        for bad in ["", "abc", "1:", ":30", "1:60", "1:2:3:4", "-5", "1:-2"] {
            assert_eq!(parse_time(bad), None, "{bad:?}");
        }
        assert_eq!(time_label(45.0), "45s");
        assert_eq!(time_label(90.0), "1m30s");
        assert_eq!(time_label(3723.0), "1h02m03s");
        assert_eq!(time_label(5.5), "5.5s");
    }

    #[test]
    fn clip_ranges() {
        let clip = |s: &str, e: &str| DownloadOptions {
            clip_start: s.into(),
            clip_end: e.into(),
            ..Default::default()
        };
        assert_eq!(clip("", "").clip(), Ok(None));
        assert_eq!(clip("0", "").clip(), Ok(None));
        assert_eq!(
            clip("1:30", "2:30").clip_section().as_deref(),
            Some("*90-150")
        );
        assert_eq!(clip("1:30", "").clip_section().as_deref(), Some("*90-inf"));
        assert_eq!(
            clip("", "0:10.25").clip_section().as_deref(),
            Some("*0-10.25")
        );
        assert_eq!(
            clip("1:30", "2:30").clip_label().as_deref(),
            Some("clip 1m30s-2m30s")
        );
        assert_eq!(clip("1:30", "").clip_label().as_deref(), Some("from 1m30s"));
        assert!(clip("2:00", "1:00").clip().is_err());
        assert!(clip("soon", "").clip().is_err());
        assert_eq!(clip("x", "").clip_section(), None);
    }
}
