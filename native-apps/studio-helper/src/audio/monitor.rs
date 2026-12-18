//! Levels of a device without recording it, for choosing channels.

use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use anyhow::Result;
use serde::Serialize;

use super::device::{self, Device};
use super::feed;
use super::session::SILENT_DEVICE;

const EVERY: Duration = Duration::from_millis(100);
const TRY_AGAIN: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum Event {
    Opened {
        channels: usize,
    },
    /// Per channel, where 1 is full scale. Exactly 0 is no signal at all
    Levels {
        peaks: Vec<f32>,
    },
    /// It's tried again until it works
    Waiting {
        reason: String,
    },
}

/// Until `stop`. `wanted` is as for recording.
pub fn run(wanted: &str, stop: impl Fn() -> bool, mut on_event: impl FnMut(Event)) {
    while !stop() {
        let ended = device::find(wanted).and_then(|device| levels(&device, &stop, &mut on_event));
        let reason = match ended {
            Ok(None) => return,
            Ok(Some(reason)) => reason,
            Err(e) => format!("{e:#}"),
        };
        on_event(Event::Waiting { reason });
        let began = Instant::now();
        while began.elapsed() < TRY_AGAIN && !stop() {
            std::thread::sleep(EVERY);
        }
    }
}

/// Returns why the device stopped, or nothing if it was told to
fn levels(
    device: &Device,
    stop: &impl Fn() -> bool,
    on_event: &mut impl FnMut(Event),
) -> Result<Option<String>> {
    // No tracks, so no files
    let (feed, mut sink, meters) = feed::open(Path::new(""), &device.format(), &[])?;
    let (ended_in, ended) = mpsc::channel();
    let _stream = device.start(feed, ended_in)?;
    on_event(Event::Opened {
        channels: device.info.channels,
    });
    let mut heard = (0, Instant::now());
    while !stop() {
        std::thread::sleep(EVERY);
        sink.drain()?;
        let arrived = meters.arrived.load(Ordering::Relaxed);
        if arrived != heard.0 {
            heard = (arrived, Instant::now());
            on_event(Event::Levels {
                peaks: meters.take_peaks(),
            });
        }
        if let Ok(reason) = ended.try_recv() {
            return Ok(Some(reason));
        }
        if heard.1.elapsed() > SILENT_DEVICE {
            return Ok(Some("No audio is coming from the device".into()));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_are_what_studio_reads() {
        let json = |event: &Event| serde_json::to_string(event).unwrap();
        assert_eq!(
            json(&Event::Levels {
                peaks: vec![0.0, 0.5]
            }),
            r#"{"event":"levels","peaks":[0.0,0.5]}"#
        );
        assert_eq!(
            json(&Event::Opened { channels: 18 }),
            r#"{"event":"opened","channels":18}"#
        );
    }

    #[test]
    fn a_missing_device_is_waited_for() {
        let events = std::cell::RefCell::new(Vec::new());
        run(
            "no such device",
            || !events.borrow().is_empty(),
            |event| events.borrow_mut().push(event),
        );
        let events = events.into_inner();
        assert!(
            matches!(&events[..], [Event::Waiting { reason }] if reason.contains("no such device"))
        );
    }
}
