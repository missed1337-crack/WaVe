//! Many saved songs as one ZIP that grows while the core saves them. A sent song leaves the disk at once.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime};

use axum::body::Body;
use serde_json::Value;
use tokio::io::AsyncReadExt;
use tokio::sync::mpsc;

use crate::visitors::Visitor;

const CHUNK: usize = 64 * 1024;
const LOOK: Duration = Duration::from_millis(1000);
/// The list of songs is written just after the save is marked done.
const LAST_LOOK: Duration = Duration::from_millis(1500);
const TAKEN: &str = ".taken";
const FULL: u64 = u32::MAX as u64;

type Chunks = mpsc::Sender<Result<Vec<u8>, std::io::Error>>;

struct Entry {
    name: String,
    crc: u32,
    size: u32,
    at: u64,
}

#[derive(Default)]
struct Zip {
    at: u64,
    entries: Vec<Entry>,
}

/// MS-DOS date, UTC.
fn day(now: SystemTime) -> u16 {
    let days = now.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |since| since.as_secs() / 86_400) as i64;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let date = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    (((year - 1980).clamp(0, 127) << 9) | (month << 5) | date) as u16
}

fn u16s(out: &mut Vec<u8>, values: &[u16]) {
    values.iter().for_each(|value| out.extend(value.to_le_bytes()));
}

fn u32s(out: &mut Vec<u8>, values: &[u32]) {
    values.iter().for_each(|value| out.extend(value.to_le_bytes()));
}

fn u64s(out: &mut Vec<u8>, values: &[u64]) {
    values.iter().for_each(|value| out.extend(value.to_le_bytes()));
}

impl Zip {
    /// What goes before the song's bytes; songs are stored as they are.
    fn begin(&mut self, name: &str, crc: u32, size: u32) -> Vec<u8> {
        let mut head = b"PK\x03\x04".to_vec();
        u16s(&mut head, &[20, 0x0800, 0, 0, day(SystemTime::now())]);
        u32s(&mut head, &[crc, size, size]);
        u16s(&mut head, &[name.len() as u16, 0]);
        head.extend(name.as_bytes());
        self.entries.push(Entry { name: name.into(), crc, size, at: self.at });
        self.at += head.len() as u64 + u64::from(size);
        head
    }

    fn end(self) -> Vec<u8> {
        let mut out = Vec::new();
        for entry in &self.entries {
            let far = entry.at >= FULL;
            out.extend(b"PK\x01\x02");
            u16s(&mut out, &[45, if far { 45 } else { 20 }, 0x0800, 0, 0, day(SystemTime::now())]);
            u32s(&mut out, &[entry.crc, entry.size, entry.size]);
            u16s(&mut out, &[entry.name.len() as u16, if far { 12 } else { 0 }, 0, 0, 0]);
            u32s(&mut out, &[0, if far { u32::MAX } else { entry.at as u32 }]);
            out.extend(entry.name.as_bytes());
            if far {
                u16s(&mut out, &[1, 8]);
                u64s(&mut out, &[entry.at]);
            }
        }
        let (count, size) = (self.entries.len() as u64, out.len() as u64);
        if self.at >= FULL {
            out.extend(b"PK\x06\x06");
            u64s(&mut out, &[44]);
            u16s(&mut out, &[45, 45]);
            u32s(&mut out, &[0, 0]);
            u64s(&mut out, &[count, count, size, self.at]);
            out.extend(b"PK\x06\x07");
            u32s(&mut out, &[0]);
            u64s(&mut out, &[self.at + size]);
            u32s(&mut out, &[1]);
        }
        out.extend(b"PK\x05\x06");
        u16s(&mut out, &[0, 0, count as u16, count as u16]);
        u32s(&mut out, &[size as u32, self.at.min(FULL) as u32]);
        u16s(&mut out, &[0]);
        out
    }
}

/// Finished files only: the core reserves a name with an empty file and works in hidden ones.
async fn ready(dir: &Path, sent: &HashSet<String>) -> Vec<String> {
    let mut names = Vec::new();
    let Ok(mut entries) = tokio::fs::read_dir(dir).await else { return names };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let Ok(name) = entry.file_name().into_string() else { continue };
        if !name.starts_with('.') && !sent.contains(&name) && entry.metadata().await.is_ok_and(|meta| meta.is_file() && (1..FULL).contains(&meta.len())) {
            names.push(name);
        }
    }
    names.sort();
    names
}

async fn checksum(path: &Path) -> std::io::Result<(u32, u32)> {
    let mut file = tokio::fs::File::open(path).await?;
    let mut chunk = vec![0; CHUNK];
    let (mut crc, mut size) = (crc32fast::Hasher::new(), 0u32);
    loop {
        let read = file.read(&mut chunk).await?;
        if read == 0 {
            return Ok((crc.finalize(), size));
        }
        crc.update(&chunk[..read]);
        size += read as u32;
    }
}

/// `false` once nobody takes the archive any more.
async fn send(zip: &mut Zip, path: &Path, name: &str, out: &Chunks) -> bool {
    let Ok((crc, size)) = checksum(path).await else { return true };
    if out.send(Ok(zip.begin(name, crc, size))).await.is_err() {
        return false;
    }
    let copied = async {
        let mut file = tokio::fs::File::open(path).await?.take(u64::from(size));
        let mut left = u64::from(size);
        while left > 0 {
            let mut chunk = vec![0; CHUNK];
            let read = file.read(&mut chunk).await?;
            if read == 0 {
                return Err(std::io::ErrorKind::UnexpectedEof.into());
            }
            chunk.truncate(read);
            left -= read as u64;
            out.send(Ok(chunk)).await.map_err(|_| std::io::Error::from(std::io::ErrorKind::BrokenPipe))?;
        }
        Ok::<(), std::io::Error>(())
    };
    match copied.await {
        Ok(()) => {
            // the empty file keeps the name taken for the next song called the same
            let _ = tokio::fs::File::create(path).await;
            true
        }
        Err(err) => {
            let _ = out.send(Err(err)).await;
            false
        }
    }
}

async fn running(visitor: &Visitor, job: &str) -> bool {
    let Ok(answer) = visitor.ask(reqwest::Method::GET, "/v1/downloads").timeout(Duration::from_secs(20)).send().await else { return false };
    let Ok(jobs) = answer.json::<Value>().await else { return false };
    jobs["items"].as_array().into_iter().flatten().any(|item| item["id"] == job && item["status"] == "running")
}

async fn fill(visitor: Arc<Visitor>, dir: PathBuf, job: String, out: Chunks) {
    let (mut zip, mut sent) = (Zip::default(), HashSet::new());
    let taken = 'all: loop {
        let last = !running(&visitor, &job).await;
        if last {
            tokio::time::sleep(LAST_LOOK).await;
        }
        for name in ready(&dir, &sent).await {
            if !send(&mut zip, &dir.join(&name), &name, &out).await {
                break 'all false;
            }
            sent.insert(name);
        }
        if last {
            break true;
        }
        tokio::select! {
            () = out.closed() => break false,
            () = tokio::time::sleep(LOOK) => {}
        }
    };
    if taken {
        let _ = out.send(Ok(zip.end())).await;
    } else {
        // nobody waits for the rest
        let _ = visitor.ask(reqwest::Method::DELETE, &format!("/v1/downloads/{job}")).send().await;
    }
    let _ = tokio::fs::remove_dir_all(&dir).await;
}

/// The archive of one save, given once.
pub async fn open(visitor: Arc<Visitor>, dir: PathBuf, job: String) -> Option<Body> {
    let plain = !job.is_empty() && job.len() <= 64 && job.bytes().all(|byte| byte == b'-' || byte.is_ascii_alphanumeric());
    if !plain {
        return None;
    }
    tokio::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(TAKEN)).await.ok()?;
    let (out, chunks) = mpsc::channel(4);
    tokio::spawn(fill(visitor, dir, job, out));
    Some(Body::from_stream(futures::stream::unfold(chunks, |mut chunks| async move { chunks.recv().await.map(|chunk| (chunk, chunks)) })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_are_real() {
        let at = |secs| day(SystemTime::UNIX_EPOCH + Duration::from_secs(secs));
        assert_eq!(at(1_798_416_000), (46 << 9) | (12 << 5) | 28);
        assert_eq!(at(1_709_164_800), (44 << 9) | (2 << 5) | 29);
    }

    #[tokio::test]
    async fn songs_leave_the_disk_and_keep_their_names() {
        let dir = tempfile::tempdir().unwrap();
        for (name, body) in [("Б.mp3", "two"), ("А.mp3", "one"), (".nuvo-1.part", "half"), ("empty.mp3", "")] {
            std::fs::write(dir.path().join(name), body).unwrap();
        }
        let names = ready(dir.path(), &HashSet::new()).await;
        assert_eq!(names, ["А.mp3", "Б.mp3"]);
        let (out, mut chunks) = mpsc::channel(64);
        let mut zip = Zip::default();
        for name in &names {
            assert!(send(&mut zip, &dir.path().join(name), name, &out).await);
            assert_eq!(std::fs::metadata(dir.path().join(name)).unwrap().len(), 0);
        }
        out.send(Ok(zip.end())).await.unwrap();
        drop(out);
        let mut bytes = Vec::new();
        while let Some(chunk) = chunks.recv().await {
            bytes.extend(chunk.unwrap());
        }
        let end = bytes.len() - 22;
        assert_eq!(&bytes[end..end + 4], b"PK\x05\x06");
        assert_eq!(bytes[end + 10], 2);
        let central = u32::from_le_bytes(bytes[end + 16..end + 20].try_into().unwrap()) as usize;
        assert_eq!(&bytes[central..central + 4], b"PK\x01\x02");
    }

    #[test]
    fn an_archive_over_four_gigabytes_has_the_long_ending() {
        let mut zip = Zip { at: FULL + 5, entries: Vec::new() };
        zip.begin("a", 1, 1);
        let end = zip.end();
        assert!(end.windows(4).any(|part| part == b"PK\x06\x06") && end.windows(4).any(|part| part == b"PK\x06\x07"));
    }
}
