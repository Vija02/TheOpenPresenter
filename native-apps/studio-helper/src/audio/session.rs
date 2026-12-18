//! A recording from start to stop, through unplugged cables and crashes.
//!
//! ```text
//! <out>/2026-12-17T101500Z/
//!   recording.json
//!   recording.lock       held while recording; free after a crash
//!   part-1/01-Vocals.flac …
//!   part-2/…             after the device came back
//! ```

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use time::{macros::format_description, OffsetDateTime};

use super::channels::{self, Track};
use super::device::{self, Device, DeviceInfo};
use super::feed::{self, Cause, Dropout, Meters};
use super::flac;

pub(super) const MANIFEST: &str = "recording.json";
pub(super) const LOCK: &str = "recording.lock";
const POLL: Duration = Duration::from_millis(100);
/// No audio at all for this long means the device is gone
pub(super) const SILENT_DEVICE: Duration = Duration::from_secs(5);
/// Even an unplugged input has some noise
const NO_SIGNAL: Duration = Duration::from_secs(10);
const SAVE_AGAIN: Duration = Duration::from_secs(2);
const RECONNECT_EVERY: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub device_id: String,
    pub device_name: String,
    pub parts: Vec<Part>,
    pub finished: bool,
}

/// An unbroken run of audio: all its files start at the same sample
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    pub folder: String,
    pub sample_rate: u32,
    pub bits: usize,
    /// By this computer's clock, in ms
    pub started_at: Option<u64>,
    pub ended_at: Option<u64>,
    pub frames: u64,
    pub files: Vec<PartFile>,
    /// Silence put where audio was lost
    pub dropouts: Vec<Gap>,
    /// As reported by the driver, which not all do
    pub driver_dropouts: u32,
    /// About 10 is normal, 100 loses audio
    pub buffer_peak_percent: u32,
    pub end_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartFile {
    pub name: String,
    /// From 1, as printed on the mixer
    pub channels: Vec<usize>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gap {
    pub at_frame: u64,
    pub frames: u64,
    pub cause: Cause,
}

pub enum Event<'a> {
    Started(&'a DeviceInfo, &'a Path),
    Progress(Duration, &'a Meters),
    Dropout(Duration, Cause),
    NoSignal,
    Waiting(&'a str),
}

pub struct Options {
    pub device: String,
    pub channels: Option<String>,
    pub out: PathBuf,
}

/// Records until `stop` says so. Returns the recording's folder.
pub fn record(
    options: &Options,
    stop: impl Fn() -> bool,
    mut on_event: impl FnMut(Event),
) -> Result<PathBuf> {
    let mut device = device::find(&options.device)?;
    let count = device.info.channels;
    let tracks = match &options.channels {
        Some(spec) => channels::parse(spec, count)?,
        None => channels::all(count),
    };
    let (dir, lock) = create_folder(&options.out)?;
    let mut manifest = Manifest {
        device_id: device.info.id.clone(),
        device_name: device.info.name.clone(),
        parts: Vec::new(),
        finished: false,
    };
    save(&dir, &manifest)?;

    loop {
        let opened = record_part(&device, &tracks, &dir, &mut manifest, &stop, &mut on_event);
        let reason = match opened {
            Ok(Ended::Stopped) => break,
            Ok(Ended::DeviceLost(reason)) => reason,
            // Nothing recorded yet, so there's nothing to carry on
            Err(e) if manifest.parts.iter().all(|p| p.started_at.is_none()) => {
                drop(lock);
                let _ = std::fs::remove_dir_all(&dir);
                return Err(e);
            }
            Err(e) if e.is::<WriteFailed>() => return Err(e),
            Err(e) => format!("{e:#}"),
        };
        on_event(Event::Waiting(&reason));
        match reconnect(&manifest, count, &stop) {
            Some(found) => device = found,
            None => break,
        }
    }

    manifest.finished = true;
    save_surely(&dir, &manifest)?;
    Ok(dir)
}

fn reconnect(manifest: &Manifest, count: usize, stop: &impl Fn() -> bool) -> Option<Device> {
    let mut next = Instant::now() + RECONNECT_EVERY;
    while !stop() {
        std::thread::sleep(POLL);
        if Instant::now() < next {
            continue;
        }
        let found = device::list().into_iter().find(|d| {
            // ALSA ids are card numbers, which another device may get
            d.info.id == manifest.device_id
                && d.info.name == manifest.device_name
                && d.info.channels >= count
        });
        if found.is_some() {
            return found;
        }
        next = Instant::now() + RECONNECT_EVERY;
    }
    None
}

enum Ended {
    Stopped,
    DeviceLost(String),
}

#[derive(Debug)]
struct WriteFailed;
impl std::fmt::Display for WriteFailed {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("Couldn't save the recording")
    }
}

fn record_part(
    device: &Device,
    tracks: &[Track],
    dir: &Path,
    manifest: &mut Manifest,
    stop: &impl Fn() -> bool,
    on_event: &mut impl FnMut(Event),
) -> Result<Ended> {
    let format = device.format();
    let folder = format!("part-{}", manifest.parts.len() + 1);
    let part_dir = dir.join(&folder);
    std::fs::create_dir(&part_dir).context(WriteFailed)?;
    let (feed, mut sink, meters) = feed::open(&part_dir, &format, tracks).context(WriteFailed)?;
    manifest.parts.push(Part {
        folder,
        sample_rate: format.rate,
        bits: format.bits,
        started_at: None,
        ended_at: None,
        frames: 0,
        files: tracks
            .iter()
            .map(|t| PartFile {
                name: format!("{}.flac", t.file_stem()),
                channels: t.channels.iter().map(|c| c + 1).collect(),
                label: t.label.clone(),
            })
            .collect(),
        dropouts: Vec::new(),
        driver_dropouts: 0,
        buffer_peak_percent: 0,
        end_reason: None,
    });
    save(dir, manifest).context(WriteFailed)?;
    let index = manifest.parts.len() - 1;

    let (ended_in, ended) = mpsc::channel();
    let stream = match device.start(feed, ended_in) {
        Ok(stream) => stream,
        Err(e) => {
            drop(sink);
            discard_part(dir, manifest);
            return Err(e);
        }
    };
    // Close enough if a crash comes before the exact time is known
    manifest.parts[index].started_at = Some(millis(SystemTime::now()));
    let started_unsaved = save(dir, manifest).is_err();
    on_event(Event::Started(&device.info, dir));

    let seconds = |frames: u64| Duration::from_secs_f64(frames as f64 / format.rate as f64);
    let mut heard = (0, Instant::now());
    let mut failed = None;
    let mut warned = false;
    let mut start_saved = false;
    // A virus scanner can hold the file for a moment, which mustn't end the
    // recording
    let mut unsaved_since = started_unsaved.then(Instant::now);
    let outcome = loop {
        std::thread::sleep(POLL);
        match sink.drain() {
            Ok(dropouts) => {
                let part = &mut manifest.parts[index];
                let mut changed = !dropouts.is_empty()
                    || unsaved_since.is_some_and(|at: Instant| at.elapsed() >= SAVE_AGAIN);
                for dropout in dropouts {
                    on_event(Event::Dropout(seconds(dropout.frames), dropout.cause));
                    part.dropouts.push(dropout.into());
                }
                if !start_saved && sink.started_at().is_some() {
                    start_saved = sink.start_is_final();
                    let started_at = sink.started_at().map(millis);
                    changed |= part.started_at != started_at;
                    part.started_at = started_at;
                }
                part.driver_dropouts = meters.driver_dropouts.load(Ordering::Relaxed);
                part.buffer_peak_percent = meters.buffer_peak();
                if changed {
                    unsaved_since = save(dir, manifest).err().map(|e| {
                        tracing::warn!("Couldn't save {MANIFEST}, trying again: {e:#}");
                        Instant::now()
                    });
                }
            }
            Err(e) => failed = Some(e),
        }
        if failed.is_some() {
            break Ended::Stopped;
        }
        let arrived = meters.arrived.load(Ordering::Relaxed);
        if arrived != heard.0 {
            heard = (arrived, Instant::now());
        }
        on_event(Event::Progress(seconds(sink.frames()), &meters));

        let silent = !meters.any_signal.load(Ordering::Relaxed);
        if silent && !warned && seconds(arrived) > NO_SIGNAL {
            on_event(Event::NoSignal);
            warned = true;
        }

        if stop() {
            break Ended::Stopped;
        }
        if let Ok(reason) = ended.try_recv() {
            break Ended::DeviceLost(reason);
        }
        if heard.1.elapsed() > SILENT_DEVICE {
            break Ended::DeviceLost("No audio is coming from the device".into());
        }
    };
    drop(stream);
    let ended_at = millis(SystemTime::now() - heard.1.elapsed());

    let started_at = sink.started_at().map(millis);
    let finished = sink.finish();
    if heard.0 == 0 && failed.is_none() {
        discard_part(dir, manifest);
        return Ok(outcome);
    }
    let part = &mut manifest.parts[index];
    part.started_at = started_at.or(part.started_at);
    part.ended_at = Some(ended_at);
    part.driver_dropouts = meters.driver_dropouts.load(Ordering::Relaxed);
    part.buffer_peak_percent = meters.buffer_peak();
    part.end_reason = Some(match (&failed, &outcome) {
        (Some(e), _) => format!("{e:#}"),
        (None, Ended::Stopped) => "stopped".into(),
        (None, Ended::DeviceLost(reason)) => reason.clone(),
    });
    match finished {
        Ok(finished) => {
            part.frames = finished.frames;
            part.started_at = finished.started_at.map(millis).or(part.started_at);
            part.ended_at = finished.ended_at.map(millis).or(part.ended_at);
            part.dropouts
                .extend(finished.dropouts.into_iter().map(Gap::from));
        }
        Err(e) => {
            failed.get_or_insert(e);
            recover_part(&part_dir, part);
        }
    }
    let saved = save_surely(dir, manifest);
    match failed.or(saved.err()) {
        Some(e) => Err(e.context(WriteFailed)),
        None => Ok(outcome),
    }
}

/// For a part that got no audio, or waiting for a device leaves many of them
fn discard_part(dir: &Path, manifest: &mut Manifest) {
    if let Some(part) = manifest.parts.pop() {
        let _ = std::fs::remove_dir_all(dir.join(part.folder));
    }
    if let Err(e) = save(dir, manifest) {
        tracing::warn!("Couldn't save {MANIFEST}: {e:#}");
    }
}

impl From<Dropout> for Gap {
    fn from(d: Dropout) -> Self {
        Self {
            at_frame: d.at_frame,
            frames: d.frames,
            cause: d.cause,
        }
    }
}

/// Finishes recordings in `out` that a crash or power cut interrupted.
pub fn recover(out: &Path) -> Result<Vec<PathBuf>> {
    let mut recovered = Vec::new();
    let Ok(entries) = std::fs::read_dir(out) else {
        return Ok(recovered);
    };
    for dir in entries.flatten().map(|e| e.path()) {
        let Ok(text) = std::fs::read(dir.join(MANIFEST)) else {
            continue;
        };
        let Ok(mut manifest) = serde_json::from_slice::<Manifest>(&text) else {
            tracing::warn!("Can't read {}", dir.join(MANIFEST).display());
            continue;
        };
        if manifest.finished {
            continue;
        }
        // Still held by a recorder that's running
        let Ok(_lock) = lock(&dir) else {
            continue;
        };
        for part in manifest.parts.iter_mut().filter(|p| p.ended_at.is_none()) {
            recover_part(&dir.join(&part.folder), part);
            part.end_reason = Some("interrupted".into());
        }
        manifest.finished = true;
        match save(&dir, &manifest) {
            Ok(()) => recovered.push(dir),
            Err(e) => tracing::warn!("Couldn't recover {}: {e:#}", dir.display()),
        }
    }
    Ok(recovered)
}

/// Files can end a block apart: the part is as long as the shortest, leaving
/// out any that lost everything
fn recover_part(dir: &Path, part: &mut Part) {
    let mut shortest = None;
    for file in &part.files {
        match flac::recover(&dir.join(&file.name)) {
            Ok(0) => tracing::warn!("{} has no audio left", file.name),
            Ok(samples) => shortest = Some(shortest.map_or(samples, |s: u64| s.min(samples))),
            Err(e) => tracing::warn!("Couldn't recover {}: {e:#}", file.name),
        }
    }
    part.frames = shortest.unwrap_or(0);
}

fn create_folder(out: &Path) -> Result<(PathBuf, File)> {
    let name = OffsetDateTime::now_utc().format(format_description!(
        "[year]-[month]-[day]T[hour][minute][second]Z"
    ))?;
    std::fs::create_dir_all(out).with_context(|| format!("Couldn't create {}", out.display()))?;
    let dir = out.join(name);
    std::fs::create_dir(&dir).with_context(|| format!("Couldn't create {}", dir.display()))?;
    let lock = lock(&dir)?;
    Ok((dir, lock))
}

fn lock(dir: &Path) -> Result<File> {
    let file = File::create(dir.join(LOCK))?;
    file.try_lock()?;
    Ok(file)
}

/// Blocks for up to 2 seconds, so not for while recording
fn save_surely(dir: &Path, manifest: &Manifest) -> Result<()> {
    for _ in 0..20 {
        if save(dir, manifest).is_ok() {
            return Ok(());
        }
        std::thread::sleep(POLL);
    }
    save(dir, manifest)
}

fn save(dir: &Path, manifest: &Manifest) -> Result<()> {
    write_json(&dir.join(MANIFEST), manifest, false)
}

/// Replaced in one step, so a crash can't leave half of it
pub(super) fn write_json(path: &Path, value: &impl Serialize, private: bool) -> Result<()> {
    let temp = path.with_extension("json.tmp");
    let mut options = File::options();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    if private {
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    }
    #[cfg(not(unix))]
    let _ = private;
    let file = options.open(&temp)?;
    serde_json::to_writer_pretty(&file, value)?;
    file.sync_all()?;
    std::fs::rename(&temp, path)?;
    Ok(())
}

pub fn read(dir: &Path) -> Result<Manifest> {
    let path = dir.join(MANIFEST);
    let text = std::fs::read(&path).with_context(|| format!("Can't read {}", path.display()))?;
    serde_json::from_slice(&text).with_context(|| format!("Can't read {}", path.display()))
}

pub(super) fn millis(at: SystemTime) -> u64 {
    at.duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
