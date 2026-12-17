//! From the audio callback to the files. The callback may not wait for
//! anything, so it only copies into a ring; `Sink` does the slow work.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use anyhow::{bail, Context, Result};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};

use super::channels::Track;
use super::clock::{Chunk, Clock, Timeline};
use super::flac::FlacWriter;

/// How long the disk may stall before audio is lost
const RING_SECONDS: usize = 10;
const RING_CHUNKS: usize = 16_384;
/// Longer than this and the driver's timing must be wrong
const MAX_DELAY: Duration = Duration::from_secs(2);
const SYNC_EVERY: Duration = Duration::from_secs(10);

pub struct Meters {
    peaks: Vec<AtomicU32>,
    full_scale: f32,
    /// In frames
    pub arrived: AtomicU64,
    /// Whether any sample wasn't exactly 0
    pub any_signal: AtomicBool,
    pub driver_dropouts: AtomicU32,
    fullest: AtomicU32,
}

impl Meters {
    /// In percent. About 10 is normal, as writing runs a second behind
    pub fn buffer_peak(&self) -> u32 {
        self.fullest.load(Ordering::Relaxed)
    }

    /// Peak per channel since the last call, where 1 is full scale
    pub fn take_peaks(&self) -> Vec<f32> {
        self.peaks
            .iter()
            .map(|p| p.swap(0, Ordering::Relaxed) as f32 / self.full_scale)
            .collect()
    }
}

pub struct Feed {
    samples: Producer<i32>,
    chunks: Producer<Chunk>,
    channels: usize,
    rate: u32,
    lost: u64,
    began: Instant,
    meters: Arc<Meters>,
}

impl Feed {
    pub fn meters(&self) -> Arc<Meters> {
        self.meters.clone()
    }

    /// Called by the audio thread: must not allocate, lock or block. `delay` is
    /// how long ago the first sample was captured, going by the driver.
    pub fn push(
        &mut self,
        samples: impl ExactSizeIterator<Item = i32>,
        arrived: Instant,
        delay: Option<Duration>,
    ) {
        let count = samples.len() - samples.len() % self.channels;
        let frames = (count / self.channels) as u64;
        if frames == 0 {
            return;
        }
        self.meters.arrived.fetch_add(frames, Ordering::Relaxed);
        let room = self.chunks.slots() > 0;
        let Some(ring) = room
            .then(|| self.samples.write_chunk_uninit(count).ok())
            .flatten()
        else {
            self.lost += frames;
            self.meters.fullest.store(100, Ordering::Relaxed);
            return;
        };
        let peaks = &self.meters.peaks;
        let mut signal = 0;
        ring.fill_from_iter(samples.take(count).enumerate().map(|(i, sample)| {
            peaks[i % peaks.len()].fetch_max(sample.unsigned_abs(), Ordering::Relaxed);
            signal |= sample;
            sample
        }));
        if signal != 0 {
            self.meters.any_signal.store(true, Ordering::Relaxed);
        }
        let size = self.samples.buffer().capacity();
        let used = (size - self.samples.slots()) * 100 / size;
        self.meters
            .fullest
            .fetch_max(used as u32, Ordering::Relaxed);

        let arrived_ns = arrived.saturating_duration_since(self.began).as_nanos() as u64;
        let length = Duration::from_nanos(frames * 1_000_000_000 / self.rate as u64);
        let delay = delay
            .filter(|d| (length..MAX_DELAY).contains(d))
            .unwrap_or(length);
        let _ = self.chunks.push(Chunk {
            frames,
            lost: std::mem::take(&mut self.lost),
            arrived_ns,
            captured_ns: arrived_ns as i64 - delay.as_nanos() as i64,
        });
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Dropout {
    pub at_frame: u64,
    pub frames: u64,
    pub cause: Cause,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Cause {
    /// The disk or this computer couldn't keep up
    BufferFull,
    /// It never reached us: the device, its cable or its driver
    Device,
}

pub struct Sink {
    samples: Consumer<i32>,
    chunks: Consumer<Chunk>,
    clock: Clock,
    timeline: Timeline,
    channels: usize,
    began_wall: SystemTime,
    files: Vec<(Vec<usize>, FlacWriter)>,
    frames: u64,
    last_sync: Instant,
    /// A write failed partway, so the files no longer match each other
    broken: bool,
}

pub struct Format {
    pub rate: u32,
    pub bits: usize,
    pub channels: usize,
}

pub fn open(dir: &Path, format: &Format, tracks: &[Track]) -> Result<(Feed, Sink, Arc<Meters>)> {
    let (samples_in, samples) =
        RingBuffer::new(RING_SECONDS * format.rate as usize * format.channels);
    let (chunks_in, chunks) = RingBuffer::new(RING_CHUNKS);
    let meters = Arc::new(Meters {
        peaks: (0..format.channels).map(|_| AtomicU32::new(0)).collect(),
        full_scale: ((1u32 << (format.bits - 1)) - 1) as f32,
        arrived: AtomicU64::new(0),
        any_signal: AtomicBool::new(false),
        driver_dropouts: AtomicU32::new(0),
        fullest: AtomicU32::new(0),
    });
    let files = tracks
        .iter()
        .map(|track| {
            let path = dir.join(format!("{}.flac", track.file_stem()));
            let writer = FlacWriter::create(&path, format.rate, format.bits, track.channels.len())?;
            Ok((track.channels.clone(), writer))
        })
        .collect::<Result<_>>()?;
    let began = Instant::now();
    Ok((
        Feed {
            samples: samples_in,
            chunks: chunks_in,
            channels: format.channels,
            rate: format.rate,
            lost: 0,
            began,
            meters: meters.clone(),
        },
        Sink {
            samples,
            chunks,
            clock: Clock::new(format.rate),
            timeline: Timeline::new(format.rate),
            channels: format.channels,
            began_wall: SystemTime::now(),
            files,
            frames: 0,
            last_sync: began,
            broken: false,
        },
        meters,
    ))
}

pub struct Finished {
    pub frames: u64,
    pub dropouts: Vec<Dropout>,
    pub started_at: Option<SystemTime>,
    pub ended_at: Option<SystemTime>,
}

impl Sink {
    /// Can move by a few ms until `start_is_final`
    pub fn started_at(&self) -> Option<SystemTime> {
        self.timeline.started_ns().and_then(|ns| self.wall(ns))
    }

    pub fn start_is_final(&self) -> bool {
        self.timeline.settled()
    }

    fn wall(&self, ns: i64) -> Option<SystemTime> {
        let distance = Duration::from_nanos(ns.unsigned_abs());
        if ns < 0 {
            self.began_wall.checked_sub(distance)
        } else {
            self.began_wall.checked_add(distance)
        }
    }

    pub fn frames(&self) -> u64 {
        self.frames
    }

    /// Writes what has arrived, a second behind. Returns the silence it added.
    pub fn drain(&mut self) -> Result<Vec<Dropout>> {
        let dropouts = self.write(false)?;
        if self.last_sync.elapsed() >= SYNC_EVERY {
            for (_, file) in &mut self.files {
                file.sync()?;
            }
            self.last_sync = Instant::now();
        }
        Ok(dropouts)
    }

    /// Call once the stream has stopped. After an error the files need
    /// recovering.
    pub fn finish(mut self) -> Result<Finished> {
        if self.broken {
            bail!("Stopped after a failed write");
        }
        let dropouts = self.write(true)?;
        let mut failed = None;
        let started_at = self.started_at();
        let ended_at = self.timeline.ended_ns().and_then(|ns| self.wall(ns));
        for (_, file) in self.files {
            if let Err(e) = file.finish() {
                failed.get_or_insert(e);
            }
        }
        match failed {
            Some(e) => Err(e).context("Couldn't finish a file"),
            None => Ok(Finished {
                frames: self.frames,
                dropouts,
                started_at,
                ended_at,
            }),
        }
    }

    fn write(&mut self, finishing: bool) -> Result<Vec<Dropout>> {
        let written = self.write_chunks(finishing);
        self.broken |= written.is_err();
        written
    }

    fn write_chunks(&mut self, finishing: bool) -> Result<Vec<Dropout>> {
        while let Ok(chunk) = self.chunks.pop() {
            self.timeline.push(&chunk);
            self.clock.push(chunk);
        }
        let mut dropouts = Vec::new();
        while let Some((chunk, gap)) = self.clock.next(finishing) {
            for (frames, cause) in [(chunk.lost, Cause::BufferFull), (gap, Cause::Device)] {
                if frames == 0 {
                    continue;
                }
                dropouts.push(Dropout {
                    at_frame: self.frames,
                    frames,
                    cause,
                });
                for (channels, file) in &mut self.files {
                    for _ in 0..frames {
                        file.push(channels.iter().map(|_| 0))?;
                    }
                }
                self.frames += frames;
            }
            let data = self
                .samples
                .read_chunk(chunk.frames as usize * self.channels)
                .map_err(|e| anyhow::anyhow!("Audio buffer out of step: {e}"))?;
            let (a, b) = data.as_slices();
            let sample = |i: usize| if i < a.len() { a[i] } else { b[i - a.len()] };
            for (channels, file) in &mut self.files {
                for frame in 0..chunk.frames as usize {
                    let base = frame * self.channels;
                    file.push(channels.iter().map(|c| sample(base + c)))?;
                }
            }
            data.commit_all();
            self.frames += chunk.frames;
        }
        Ok(dropouts)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::channels;

    const FRAMES: usize = 480;

    fn decode(path: &Path) -> Vec<i32> {
        let mut samples = Vec::new();
        flac_codec::decode::FlacSampleReader::open(path)
            .unwrap()
            .read_to_end(&mut samples)
            .unwrap();
        samples
    }

    /// Channel `c` of frame `f`, so any mix-up or slip shows
    fn sample(f: usize, c: usize) -> i32 {
        (f * 10 + c + 1) as i32
    }

    #[test]
    fn a_full_buffer_loses_audio_but_never_the_alignment() {
        let dir = tempfile::tempdir().unwrap();
        let format = Format {
            rate: 48_000,
            bits: 24,
            channels: 3,
        };
        let tracks = channels::parse("1,2+3=Pair", 3).unwrap();
        let (mut feed, mut sink, meters) = open(dir.path(), &format, &tracks).unwrap();
        let mut push = |from: u64, to: u64| {
            for chunk in from..to {
                let first = chunk as usize * FRAMES;
                let at = feed.began + Duration::from_millis((chunk + 1) * 10);
                let data: Vec<i32> = (first..first + FRAMES)
                    .flat_map(|f| (0..3).map(move |c| sample(f, c)))
                    .collect();
                feed.push(data.into_iter(), at, Some(Duration::from_millis(30)));
            }
        };

        // Only 10 s fit
        push(0, 1200);
        sink.drain().unwrap();
        push(1200, 1400);
        let began = sink.began_wall;
        let finished = sink.finish().unwrap();
        let (frames, dropouts) = (finished.frames, finished.dropouts);
        assert_eq!(meters.buffer_peak(), 100);
        // Each chunk was 30 ms old when it came, of which 10 ms was its length
        assert_eq!(finished.started_at, Some(began - Duration::from_millis(20)));
        assert_eq!(
            finished.ended_at,
            Some(began + Duration::from_millis(13_980))
        );

        assert_eq!(frames, 1400 * FRAMES as u64);
        let expected = Dropout {
            at_frame: 1000 * FRAMES as u64,
            frames: 200 * FRAMES as u64,
            cause: Cause::BufferFull,
        };
        assert_eq!(dropouts, [expected]);
        assert_eq!(meters.arrived.load(Ordering::Relaxed), frames);

        let single = decode(&dir.path().join("01.flac"));
        let pair = decode(&dir.path().join("02+03-Pair.flac"));
        assert_eq!((single.len(), pair.len()), (1400 * FRAMES, 2800 * FRAMES));
        for f in 0..1400 * FRAMES {
            let lost = (1000 * FRAMES..1200 * FRAMES).contains(&f);
            let want = |c| if lost { 0 } else { sample(f, c) };
            assert_eq!(single[f], want(0), "frame {f}");
            assert_eq!(pair[f * 2..f * 2 + 2], [want(1), want(2)], "frame {f}");
        }
    }
}
