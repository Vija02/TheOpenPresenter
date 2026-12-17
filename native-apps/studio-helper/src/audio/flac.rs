//! FLAC files that are usable however the recording ends. Whole frames are
//! appended as they're made, so a crash only leaves the length unset.

use std::cell::RefCell;
use std::fs::{File, OpenOptions};
use std::io::{Cursor, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::rc::Rc;

use anyhow::{bail, Context, Result};
use flac_codec::decode::FlacStreamReader;
use flac_codec::encode::{FlacStreamWriter, Options};

const BLOCK: usize = 4096;
pub(super) const HEADER_LEN: usize = 42;

pub struct FlacWriter {
    file: File,
    /// Into memory, so each frame reaches the file in one write
    encoder: FlacStreamWriter<SharedBuffer>,
    encoded: SharedBuffer,
    format: Format,
    pending: Vec<i32>,
    samples: u64,
}

/// The encoder keeps its writer to itself, so this is shared with it
#[derive(Clone, Default)]
struct SharedBuffer(Rc<RefCell<Vec<u8>>>);

impl Write for SharedBuffer {
    fn write(&mut self, data: &[u8]) -> std::io::Result<usize> {
        self.0.borrow_mut().extend_from_slice(data);
        Ok(data.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Format {
    rate: u32,
    channels: usize,
    bits: usize,
}

impl Format {
    fn header(&self, samples: u64) -> [u8; HEADER_LEN] {
        let mut out = [0u8; HEADER_LEN];
        out[..4].copy_from_slice(b"fLaC");
        // Last metadata block
        out[4] = 0x80;
        out[7] = 34;
        out[8..10].copy_from_slice(&(BLOCK as u16).to_be_bytes());
        out[10..12].copy_from_slice(&(BLOCK as u16).to_be_bytes());
        // Frame sizes and the MD5 stay 0, which means unknown
        let packed = (self.rate as u64) << 44
            | (self.channels as u64 - 1) << 41
            | (self.bits as u64 - 1) << 36
            | (samples & 0xF_FFFF_FFFF);
        out[18..26].copy_from_slice(&packed.to_be_bytes());
        out
    }

    fn read(header: &[u8; HEADER_LEN]) -> Result<Self> {
        let packed = u64::from_be_bytes(header[18..26].try_into()?);
        let format = Self {
            rate: (packed >> 44) as u32,
            channels: ((packed >> 41) & 7) as usize + 1,
            bits: ((packed >> 36) & 31) as usize + 1,
        };
        // Only files made here: others may number their frames differently
        if header[..18] != format.header(0)[..18] {
            bail!("Not a recording made by this app");
        }
        Ok(format)
    }
}

/// Makes a file's start the same before and after finishing it
pub fn clear_length(start: &mut [u8]) {
    if let Some(length) = start.get_mut(21..26) {
        length[0] &= 0xF0;
        length[1..].fill(0);
    }
}

impl FlacWriter {
    pub fn create(path: &Path, rate: u32, bits: usize, channels: usize) -> Result<Self> {
        let format = Format {
            rate,
            channels,
            bits,
        };
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .with_context(|| format!("Couldn't create {}", path.display()))?;
        file.write_all(&format.header(0))?;
        let encoded = SharedBuffer::default();
        Ok(Self {
            file,
            encoder: FlacStreamWriter::new(encoded.clone(), Options::default()),
            encoded,
            format,
            pending: Vec::with_capacity(BLOCK * channels),
            samples: 0,
        })
    }

    /// One frame: a sample per channel of this file
    pub fn push(&mut self, frame: impl Iterator<Item = i32>) -> Result<()> {
        self.pending.extend(frame);
        if self.pending.len() >= BLOCK * self.format.channels {
            self.write_block()?;
        }
        Ok(())
    }

    fn write_block(&mut self) -> Result<()> {
        let Format {
            rate,
            channels,
            bits,
        } = self.format;
        self.encoder
            .write(rate, channels as u8, bits as u32, &self.pending)
            .context("Couldn't encode")?;
        let mut encoded = self.encoded.0.borrow_mut();
        self.file.write_all(&encoded)?;
        encoded.clear();
        self.samples += (self.pending.len() / channels) as u64;
        self.pending.clear();
        Ok(())
    }

    pub fn sync(&mut self) -> Result<()> {
        Ok(self.file.sync_data()?)
    }

    pub fn finish(mut self) -> Result<u64> {
        if !self.pending.is_empty() {
            self.write_block()?;
        }
        self.file.seek(SeekFrom::Start(0))?;
        self.file.write_all(&self.format.header(self.samples))?;
        self.file.sync_all()?;
        Ok(self.samples)
    }
}

/// Finishes a file whose recorder died: cuts off a half-written frame and
/// sets the length. Returns the number of samples.
pub fn recover(path: &Path) -> Result<u64> {
    let mut file = OpenOptions::new().read(true).write(true).open(path)?;
    let len = file.metadata()?.len();
    let mut header = [0u8; HEADER_LEN];
    file.read_exact(&mut header)
        .context("Too short to be a recording")?;
    let format = Format::read(&header)?;

    // Searched backwards a step at a time: a power cut can leave any amount of
    // zeros at the end. Each step overlaps the one before by a whole frame
    let step = (BLOCK * format.channels * format.bits.div_ceil(8) + 1024) as u64 * 4;
    let first = HEADER_LEN as u64;
    let (mut samples, mut end) = (0, first);
    let mut start = len;
    while start > first {
        start = first.max(start.saturating_sub(step));
        let mut part = Vec::new();
        file.seek(SeekFrom::Start(start))?;
        (&mut file).take(step * 2).read_to_end(&mut part)?;
        if let Some((frame, length)) = last_frame(&part) {
            samples = frame.number * BLOCK as u64 + frame.block as u64;
            end = start + length as u64;
            break;
        }
    }

    file.set_len(end)?;
    file.seek(SeekFrom::Start(0))?;
    file.write_all(&format.header(samples))?;
    file.sync_all()?;
    Ok(samples)
}

/// The last whole frame, and where it ends
fn last_frame(data: &[u8]) -> Option<(FrameHeader, usize)> {
    (0..data.len()).rev().find_map(|at| {
        // Audio can look like a header by chance. Decoding checks the frame's
        // checksum, and is the only way to tell exactly where it ends
        let frame = FrameHeader::parse(&data[at..])?;
        let mut rest = Cursor::new(&data[at..]);
        FlacStreamReader::new(&mut rest).read().ok()?;
        Some((frame, at + rest.position() as usize))
    })
}

struct FrameHeader {
    number: u64,
    block: usize,
}

impl FrameHeader {
    fn parse(data: &[u8]) -> Option<Self> {
        // Sync code, with a fixed block size
        if data.len() < 6 || data[0] != 0xFF || data[1] != 0xF8 {
            return None;
        }
        // The number is coded like UTF-8
        let first = data[4];
        let extra = match first.leading_ones() {
            0 => 0,
            n @ 2..=7 => n as usize - 1,
            _ => return None,
        };
        let mut number = if extra == 0 {
            first as u64
        } else {
            (first as u64) & (0x3F >> extra)
        };
        for &byte in data.get(5..5 + extra)? {
            if byte & 0xC0 != 0x80 {
                return None;
            }
            number = number << 6 | (byte & 0x3F) as u64;
        }
        let mut at = 5 + extra;
        let block = match data[2] >> 4 {
            1 => 192,
            n @ 2..=5 => 576 << (n - 2),
            6 => {
                at += 1;
                *data.get(at - 1)? as usize + 1
            }
            7 => {
                at += 2;
                u16::from_be_bytes([*data.get(at - 2)?, *data.get(at - 1)?]) as usize + 1
            }
            n @ 8..=15 => 256 << (n - 8),
            _ => return None,
        };
        at += match data[2] & 15 {
            12 => 1,
            13 | 14 => 2,
            15 => return None,
            _ => 0,
        };
        (crc8(data.get(..at)?) == *data.get(at)?).then_some(Self { number, block })
    }
}

fn crc8(data: &[u8]) -> u8 {
    data.iter().fold(0, |crc, byte| {
        (0..8).fold(crc ^ byte, |c, _| {
            if c & 0x80 != 0 {
                c << 1 ^ 0x07
            } else {
                c << 1
            }
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn noise(i: usize) -> i32 {
        ((i as u64).wrapping_mul(2_654_435_761) % 2_000_003) as i32 - 1_000_000
    }

    fn write(path: &Path, frames: usize, channels: usize) -> FlacWriter {
        let mut writer = FlacWriter::create(path, 48_000, 24, channels).unwrap();
        for i in 0..frames {
            writer
                .push((0..channels).map(|c| noise(i * 7 + c)))
                .unwrap();
        }
        writer
    }

    #[test]
    fn finishing_sets_the_length() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        assert_eq!(write(&path, 10_000, 1).finish().unwrap(), 10_000);
        let bytes = std::fs::read(&path).unwrap();
        let header: [u8; HEADER_LEN] = bytes[..HEADER_LEN].try_into().unwrap();
        let format = Format::read(&header).unwrap();
        assert_eq!((format.rate, format.channels, format.bits), (48_000, 1, 24));
        assert_eq!(header, format.header(10_000));
    }

    fn decode(path: &Path) -> Vec<i32> {
        let mut reader = flac_codec::decode::FlacSampleReader::open(path).unwrap();
        let mut samples = Vec::new();
        reader.read_to_end(&mut samples).unwrap();
        samples
    }

    #[test]
    fn loud_24_bit_audio_is_exact_and_never_much_bigger_than_raw() {
        const FULL: i32 = 8_388_607;
        let signals: [fn(i32) -> i32; 4] = [
            |i| (i.wrapping_mul(1_103_515_245).wrapping_add(12_345)) >> 8,
            |i| if i % 2 == 0 { FULL } else { -FULL - 1 },
            |i| if i / 7 % 2 == 0 { FULL } else { -FULL - 1 },
            |_| 0,
        ];
        let dir = tempfile::tempdir().unwrap();
        for (n, signal) in signals.into_iter().enumerate() {
            // Ends on a block of one sample
            let samples: Vec<i32> = (0..BLOCK as i32 * 3 + 1).map(signal).collect();
            let path = dir.path().join(format!("{n}.flac"));
            let mut writer = FlacWriter::create(&path, 48_000, 24, 1).unwrap();
            for sample in &samples {
                writer.push([*sample].into_iter()).unwrap();
            }
            writer.finish().unwrap();
            assert_eq!(decode(&path), samples, "signal {n}");
            let size = std::fs::metadata(&path).unwrap().len();
            assert!(size < samples.len() as u64 * 3 * 102 / 100, "{n}: {size}");
        }
    }

    #[test]
    fn recovery_matches_a_proper_finish() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        write(&path, 10_000, 2).finish().unwrap();
        let whole = std::fs::read(&path).unwrap();
        assert_eq!(recover(&path).unwrap(), 10_000);
        assert_eq!(std::fs::read(&path).unwrap(), whole);
    }

    #[test]
    fn a_cut_anywhere_keeps_every_whole_frame() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        write(&path, BLOCK * 5, 1).finish().unwrap();
        let whole = std::fs::read(&path).unwrap();

        // Just after each frame starts, where its header is cut short
        let starts =
            (HEADER_LEN..whole.len()).filter(|at| FrameHeader::parse(&whole[*at..]).is_some());
        let near_starts: Vec<usize> = starts.flat_map(|at| at..at + 20).collect();

        let mut lengths = std::collections::BTreeSet::new();
        for cut in (HEADER_LEN..=whole.len())
            .step_by(97)
            .chain(near_starts)
            .chain(whole.len() - 40..=whole.len())
        {
            std::fs::write(&path, &whole[..cut]).unwrap();
            let samples = recover(&path).unwrap();
            assert_eq!(samples % BLOCK as u64, 0);
            let kept = std::fs::read(&path).unwrap();
            assert!(kept.len() <= cut);
            assert_eq!(kept[HEADER_LEN..], whole[HEADER_LEN..kept.len()]);
            lengths.insert(samples / BLOCK as u64);
        }
        assert_eq!(lengths.into_iter().collect::<Vec<_>>(), [0, 1, 2, 3, 4, 5]);
    }

    #[test]
    fn whole_frames_are_never_trimmed() {
        // Enough that some checksums end in a zero byte, or two
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        let mut writer = FlacWriter::create(&path, 48_000, 16, 1).unwrap();
        let mut ends = Vec::new();
        for block in 0..1500 {
            writer
                .push((0..BLOCK as i32).map(|i| i / 64 * block % 999))
                .unwrap();
            ends.push(writer.file.metadata().unwrap().len() as usize);
        }
        writer.finish().unwrap();
        let whole = std::fs::read(&path).unwrap();
        let zeros = ends.iter().filter(|end| whole[**end - 1] == 0).count();
        assert!(zeros > 0);
        for (i, end) in ends.into_iter().enumerate() {
            std::fs::write(&path, &whole[..end]).unwrap();
            assert_eq!(recover(&path).unwrap(), (i as u64 + 1) * BLOCK as u64);
            assert_eq!(std::fs::metadata(&path).unwrap().len(), end as u64);
        }
    }

    #[test]
    fn zeros_left_by_a_power_cut_are_removed() {
        for zeros in [1, 2, 100, 5_000, 200_000, 3_000_000] {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("a.flac");
            let mut writer = FlacWriter::create(&path, 48_000, 24, 1).unwrap();
            for i in 0..BLOCK as i32 * 20 {
                writer.push([i * 7919 % 99_991].into_iter()).unwrap();
            }
            let whole = writer.file.metadata().unwrap().len();
            drop(writer);
            let file = OpenOptions::new().write(true).open(&path).unwrap();
            file.set_len(whole + zeros).unwrap();
            assert_eq!(recover(&path).unwrap(), BLOCK as u64 * 20);
            assert_eq!(std::fs::metadata(&path).unwrap().len(), whole);
        }
    }

    #[test]
    fn loud_stereo_is_exact_at_every_rate() {
        for (rate, bits) in [(44_100, 24), (48_000, 24), (96_000, 24), (48_000, 16)] {
            let full = (1i32 << (bits - 1)) - 1;
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("a.flac");
            let mut writer = FlacWriter::create(&path, rate, bits, 2).unwrap();
            let mut samples = Vec::new();
            for i in 0..BLOCK as i32 * 2 + 77 {
                // Opposite sides: the difference needs a bit more than either
                let frame = if i % 3 == 0 {
                    [full, -full - 1]
                } else {
                    [-full - 1, full]
                };
                samples.extend(frame);
                writer.push(frame.into_iter()).unwrap();
            }
            writer.finish().unwrap();
            assert_eq!(decode(&path), samples, "{rate} Hz, {bits} bit");
        }
    }

    #[test]
    fn other_files_are_left_alone() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        std::fs::write(&path, [7u8; 5000]).unwrap();
        assert!(recover(&path).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), [7u8; 5000]);
    }
}
