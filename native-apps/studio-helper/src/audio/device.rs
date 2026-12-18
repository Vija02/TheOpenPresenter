//! Audio interfaces, through each system's own API.

use std::sync::atomic::Ordering;
use std::sync::mpsc::Sender;
use std::time::Instant;

use anyhow::{bail, Context, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{
    BufferSize, Data, ErrorKind, Sample, SampleFormat, SizedSample, StreamConfig,
    SupportedStreamConfig, SupportedStreamConfigRange, I24,
};
use serde::Serialize;

use super::feed::{Feed, Format};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    /// The same across restarts and reconnects, where the system allows
    pub id: String,
    pub name: String,
    pub system: String,
    pub channels: usize,
    pub sample_rate: u32,
}

pub struct Device {
    pub info: DeviceInfo,
    device: cpal::Device,
    config: StreamConfig,
    sample_format: SampleFormat,
}

/// Every input, best way in first: the same interface is often listed twice.
pub fn list() -> Vec<Device> {
    let mut hosts = cpal::available_hosts();
    // On Windows only ASIO has every channel of most mixers. On Linux a
    // sound server shares the device, where ALSA would need it to itself
    hosts.sort_by_key(|id| match format!("{id:?}").as_str() {
        "Asio" | "PulseAudio" => 0,
        _ => 1,
    });
    let mut found = Vec::new();
    for id in hosts {
        let Ok(host) = cpal::host_from_id(id) else {
            continue;
        };
        let devices = match host.input_devices() {
            Ok(devices) => devices,
            Err(e) => {
                tracing::warn!("Couldn't list {} devices: {e}", id.name());
                continue;
            }
        };
        found.extend(devices.filter_map(|d| describe(id, d)));
    }
    found
}

fn describe(host: cpal::HostId, device: cpal::Device) -> Option<Device> {
    let id = device.id().ok()?;
    // ALSA also lists dozens of plugins for the same few cards
    if format!("{host:?}") == "Alsa" && !id.id().starts_with("hw:") {
        return None;
    }
    // What an output is playing. A mixer's would look just like its input
    if id.id().ends_with(".monitor") {
        return None;
    }
    let supported = if format!("{host:?}") == "Alsa" {
        // Its default is stereo whenever the device can do that
        widest(device.supported_input_configs().ok()?)?
    } else {
        device.default_input_config().ok()?
    };
    let mut config = supported.config();
    if format!("{host:?}") == "PulseAudio" {
        // Left to itself it saves up seconds, which overflows with many channels
        config.buffer_size = BufferSize::Fixed(config.sample_rate / 50);
    }
    Some(Device {
        info: DeviceInfo {
            id: id.to_string(),
            name: device.description().ok()?.name().to_string(),
            system: host.name().to_string(),
            channels: config.channels.into(),
            sample_rate: config.sample_rate,
        },
        config,
        sample_format: supported.sample_format(),
        device,
    })
}

fn widest(
    configs: impl Iterator<Item = SupportedStreamConfigRange>,
) -> Option<SupportedStreamConfig> {
    let best = configs.max_by(|a, b| {
        (a.channels().cmp(&b.channels())).then_with(|| a.cmp_default_heuristics(b))
    })?;
    Some(
        best.try_with_standard_sample_rate()
            .unwrap_or_else(|| best.with_max_sample_rate()),
    )
}

/// By id, or part of a name. Of several, the one with the most channels.
pub fn find(wanted: &str) -> Result<Device> {
    // Would be part of every name
    if wanted.trim().is_empty() {
        bail!("No audio device given");
    }
    let devices = list();
    let names = devices
        .iter()
        .map(|d| d.info.name.clone())
        .collect::<Vec<_>>()
        .join(", ");
    if let Some(at) = devices.iter().position(|d| d.info.id == wanted) {
        return Ok(devices.into_iter().nth(at).expect("just found"));
    }
    let wanted = wanted.to_lowercase();
    devices
        .into_iter()
        .filter(|d| d.info.name.to_lowercase().contains(&wanted))
        // The first of equals: `max_by_key` would take the last
        .reduce(|best, d| {
            if d.info.channels > best.info.channels {
                d
            } else {
                best
            }
        })
        .with_context(|| format!("No audio input matches \"{wanted}\". Found: {names}"))
}

impl Device {
    pub fn format(&self) -> Format {
        Format {
            rate: self.config.sample_rate,
            channels: self.config.channels.into(),
            bits: match self.sample_format {
                SampleFormat::I8 | SampleFormat::U8 | SampleFormat::I16 | SampleFormat::U16 => 16,
                _ => 24,
            },
        }
    }

    /// Records into `feed` until the result is dropped. A problem that ends
    /// the recording is sent to `ended`.
    pub fn start(&self, feed: Feed, ended: Sender<String>) -> Result<cpal::Stream> {
        let stream = match self.sample_format {
            SampleFormat::I16 => self.stream::<i16, _>(feed, ended, |s| s.into()),
            SampleFormat::I24 => self.stream::<I24, _>(feed, ended, I24::inner),
            SampleFormat::I32 => self.stream::<i32, _>(feed, ended, |s| s >> 8),
            SampleFormat::F32 => self.stream::<f32, _>(feed, ended, from_float),
            SampleFormat::F64 => self.stream::<f64, _>(feed, ended, |s| from_float(s as f32)),
            SampleFormat::U8 => self.stream::<u8, _>(feed, ended, |s| i16::from_sample(s).into()),
            SampleFormat::U16 => self.stream::<u16, _>(feed, ended, |s| i16::from_sample(s).into()),
            other => bail!(
                "{} sends {other} audio, which isn't supported",
                self.info.name
            ),
        }
        .with_context(|| format!("Couldn't open {}", self.info.name))?;
        stream
            .play()
            .with_context(|| format!("Couldn't start {}", self.info.name))?;
        Ok(stream)
    }

    fn stream<T, F>(
        &self,
        mut feed: Feed,
        ended: Sender<String>,
        convert: F,
    ) -> Result<cpal::Stream>
    where
        T: SizedSample,
        F: Fn(T) -> i32 + Send + 'static,
    {
        let meters = feed.meters();
        Ok(self.device.build_input_stream_raw(
            self.config,
            T::FORMAT,
            move |data: &Data, info| {
                let arrived = Instant::now();
                if let Some(samples) = data.as_slice::<T>() {
                    let times = info.timestamp();
                    let delay = times.callback.checked_duration_since(times.capture);
                    feed.push(samples.iter().map(|s| convert(*s)), arrived, delay);
                }
            },
            move |error| match error.kind() {
                ErrorKind::Xrun => {
                    meters.driver_dropouts.fetch_add(1, Ordering::Relaxed);
                }
                ErrorKind::RealtimeDenied => tracing::debug!("{error}"),
                ErrorKind::DeviceNotAvailable
                | ErrorKind::DeviceChanged
                | ErrorKind::StreamInvalidated
                | ErrorKind::PermissionDenied => {
                    let _ = ended.send(error.to_string());
                }
                // If it was fatal, audio stops arriving and that ends it
                _ => tracing::warn!("Audio device: {error}"),
            },
            None,
        )?)
    }
}

/// Past full scale is possible in float, and would wrap round
fn from_float(sample: f32) -> i32 {
    const FULL: f32 = 8_388_607.0;
    (sample * FULL).round().clamp(-FULL, FULL) as i32
}

#[cfg(test)]
mod tests {
    use super::*;
    use cpal::SupportedBufferSize;

    #[test]
    fn no_name_is_not_any_device() {
        assert!(find(" ").is_err());
    }

    #[test]
    fn alsa_uses_every_channel() {
        let range = |channels, format| {
            SupportedStreamConfigRange::new(
                channels,
                44_100,
                96_000,
                SupportedBufferSize::Unknown,
                format,
            )
        };
        let best = widest(
            [
                range(2, SampleFormat::I32),
                range(18, SampleFormat::I16),
                range(18, SampleFormat::I32),
                range(1, SampleFormat::I32),
            ]
            .into_iter(),
        )
        .unwrap();
        assert_eq!((best.channels(), best.sample_rate()), (18, 48_000));
        assert_eq!(best.sample_format(), SampleFormat::I32);
    }
}
