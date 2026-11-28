//! What has been downloaded before: recognise the same video behind different URLs and
//! find earlier downloads with the same output format (duplicate warning, playlist picker).

use crate::{
    engine::job::{Job, JobStatus},
    options::{DownloadOptions, Mode},
};
use serde::Serialize;

/// A key that is equal for URLs of the same video. YouTube links in all their forms
/// (watch, youtu.be, shorts, live, embed, music) map to the video id; other URLs are
/// compared without scheme, "www.", fragment and trailing slash.
pub fn video_key(url: &str) -> String {
    let url = url.trim();
    let rest = url
        .split_once("://")
        .map(|(_, r)| r)
        .unwrap_or(url)
        .split('#')
        .next()
        .unwrap_or_default();
    let (host, path_query) = rest.split_once('/').unwrap_or((rest, ""));
    let host = host.to_ascii_lowercase();
    let host = host
        .strip_prefix("www.")
        .or_else(|| host.strip_prefix("m."))
        .or_else(|| host.strip_prefix("music."))
        .unwrap_or(&host);
    let (path, query) = path_query.split_once('?').unwrap_or((path_query, ""));

    let youtube_id = match host {
        "youtube.com" | "youtube-nocookie.com" => {
            let mut parts = path.split('/');
            match parts.next() {
                Some("watch") => query
                    .split('&')
                    .find_map(|kv| kv.strip_prefix("v="))
                    .map(str::to_string),
                Some("shorts" | "live" | "embed" | "v") => parts.next().map(str::to_string),
                _ => None,
            }
        }
        "youtu.be" => path.split('/').next().map(str::to_string),
        _ => None,
    };
    match youtube_id {
        Some(id) if !id.is_empty() => format!("youtube:{id}"),
        _ => format!(
            "{host}/{}{}",
            path.trim_end_matches('/'),
            if query.is_empty() {
                String::new()
            } else {
                format!("?{query}")
            }
        ),
    }
}

/// Options that change which file comes out. Two downloads with the same key produce the
/// same kind of file (an MP4 and an MP3 of one video are different downloads).
pub fn format_key(o: &DownloadOptions) -> String {
    let kind = match o.mode {
        Mode::Audio => format!("audio:{:?}", o.audio_format),
        Mode::Video => format!("video:{:?}:{:?}", o.container, o.quality),
    };
    // A clip is a different file than the whole video (or another clip).
    match o.clip_section() {
        Some(section) => format!("{kind}|{section}"),
        None => kind,
    }
}

/// An earlier download (or one still in the queue) of a URL being added.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Existing {
    /// The URL being added that matched.
    pub url: String,
    pub job_id: String,
    pub title: Option<String>,
    pub status: JobStatus,
    pub finished_at: Option<u64>,
    pub output_path: Option<String>,
    /// Still in the queue (queued, running or paused) rather than finished.
    pub in_queue: bool,
}

/// For each URL, the most recent job of the same video with the same output format that is
/// either completed or still in the queue. Failed and canceled jobs don't count.
pub fn find_existing(jobs: &[Job], urls: &[String], options: &DownloadOptions) -> Vec<Existing> {
    let format = format_key(options);
    let mut out = Vec::new();
    for url in urls {
        let key = video_key(url);
        let best = jobs
            .iter()
            .filter(|j| {
                !matches!(j.status, JobStatus::Failed | JobStatus::Canceled)
                    && video_key(&j.url) == key
                    && format_key(&j.options) == format
            })
            .max_by_key(|j| j.finished_at.unwrap_or(j.created_at));
        if let Some(j) = best {
            out.push(Existing {
                url: url.clone(),
                job_id: j.id.clone(),
                title: j.title.clone(),
                status: j.status,
                finished_at: j.finished_at,
                output_path: j.output_path.clone(),
                in_queue: !j.status.is_finished(),
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::options::AudioFormat;

    #[test]
    fn youtube_urls_of_one_video_share_a_key() {
        let k = "youtube:9RN2aNH0BKU";
        for url in [
            "https://www.youtube.com/watch?v=9RN2aNH0BKU",
            "https://www.youtube.com/watch?v=9RN2aNH0BKU&list=RD9RN2aNH0BKU&index=2",
            "https://youtube.com/watch?feature=share&v=9RN2aNH0BKU",
            "https://m.youtube.com/watch?v=9RN2aNH0BKU#t=30",
            "https://music.youtube.com/watch?v=9RN2aNH0BKU",
            "https://youtu.be/9RN2aNH0BKU?si=abc",
            "https://www.youtube.com/shorts/9RN2aNH0BKU",
            "https://www.youtube.com/live/9RN2aNH0BKU",
            "https://www.youtube-nocookie.com/embed/9RN2aNH0BKU",
        ] {
            assert_eq!(video_key(url), k, "{url}");
        }
        assert_ne!(video_key("https://youtu.be/other"), k);
    }

    #[test]
    fn other_urls_ignore_scheme_www_fragment_and_trailing_slash() {
        assert_eq!(
            video_key("https://www.Vimeo.com/123/#x"),
            video_key("http://vimeo.com/123")
        );
        assert_ne!(
            video_key("https://example.com/a?id=1"),
            video_key("https://example.com/a?id=2")
        );
        // A playlist URL is not the same as a video in it.
        assert_ne!(
            video_key("https://www.youtube.com/playlist?list=PL1"),
            video_key("https://www.youtube.com/playlist?list=PL2")
        );
    }

    fn job(id: &str, url: &str, options: DownloadOptions, status: JobStatus, at: u64) -> Job {
        let mut j = Job::new(id.into(), url.into(), options, None);
        j.status = status;
        j.created_at = at;
        j.finished_at = status.is_finished().then_some(at);
        j
    }

    #[test]
    fn finds_completed_or_queued_jobs_with_the_same_format() {
        let mp3 = DownloadOptions {
            mode: Mode::Audio,
            audio_format: AudioFormat::Mp3,
            ..Default::default()
        };
        let video = DownloadOptions::default();
        let url = "https://www.youtube.com/watch?v=abc";
        let jobs = vec![
            job("old-mp3", url, mp3.clone(), JobStatus::Completed, 1),
            job(
                "new-mp3",
                "https://youtu.be/abc",
                mp3.clone(),
                JobStatus::Completed,
                5,
            ),
            job("mp4", url, video.clone(), JobStatus::Completed, 9),
            job("failed", url, mp3.clone(), JobStatus::Failed, 10),
            job(
                "other",
                "https://youtu.be/xyz",
                mp3.clone(),
                JobStatus::Queued,
                3,
            ),
        ];
        let urls = vec![
            url.to_string(),
            "https://youtu.be/xyz".to_string(),
            "https://youtu.be/new".to_string(),
        ];

        let found = find_existing(&jobs, &urls, &mp3);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].job_id, "new-mp3");
        assert!(!found[0].in_queue);
        assert_eq!(found[1].job_id, "other");
        assert!(found[1].in_queue);

        // As video, only the MP4 download matches.
        let found = find_existing(&jobs, &urls[..1], &video);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].job_id, "mp4");
    }
}
