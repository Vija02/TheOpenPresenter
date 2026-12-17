//! Which channels to record, eg. `1=Vocals,2-8,17+18=Main mix`.

use anyhow::{bail, Context, Result};

/// One file: a channel, or two as a stereo pair. Channels count from 0.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Track {
    pub channels: Vec<usize>,
    pub label: Option<String>,
}

impl Track {
    /// Eg. `01-Vocals` or `17+18-Main mix`
    pub fn file_stem(&self) -> String {
        let numbers: Vec<String> = self
            .channels
            .iter()
            .map(|c| format!("{:02}", c + 1))
            .collect();
        let label: String = self
            .label
            .iter()
            .flat_map(|l| l.chars())
            .map(|c| if is_safe(c) { c } else { '_' })
            .take(60)
            .collect();
        match label.trim().trim_end_matches('.') {
            "" => numbers.join("+"),
            label => format!("{}-{label}", numbers.join("+")),
        }
    }
}

fn is_safe(c: char) -> bool {
    !c.is_control() && !r#"<>:"/\|?*"#.contains(c)
}

pub fn all(count: usize) -> Vec<Track> {
    (0..count)
        .map(|c| Track {
            channels: vec![c],
            label: None,
        })
        .collect()
}

pub fn parse(spec: &str, count: usize) -> Result<Vec<Track>> {
    let number = |text: &str| -> Result<usize> {
        let n: usize = text
            .trim()
            .parse()
            .with_context(|| format!("\"{}\" isn't a channel number", text.trim()))?;
        if n == 0 || n > count {
            bail!("There's no channel {n}: this device has {count}");
        }
        Ok(n - 1)
    };

    let mut tracks = Vec::new();
    for item in spec.split(',').filter(|i| !i.trim().is_empty()) {
        let (channels, label) = match item.split_once('=') {
            Some((channels, label)) => (channels, Some(label.trim().to_string())),
            None => (item, None),
        };
        if let Some((left, right)) = channels.split_once('+') {
            tracks.push(Track {
                channels: vec![number(left)?, number(right)?],
                label,
            });
        } else if let Some((from, to)) = channels.split_once('-') {
            let (from, to) = (number(from)?, number(to)?);
            if from > to {
                bail!("\"{}\" is backwards", channels.trim());
            }
            tracks.extend((from..=to).map(|c| Track {
                channels: vec![c],
                label: label.clone(),
            }));
        } else {
            tracks.push(Track {
                channels: vec![number(channels)?],
                label,
            });
        }
    }

    // Twice would be two writers on one file
    let mut seen = vec![false; count];
    for &channel in tracks.iter().flat_map(|t| &t.channels) {
        if std::mem::replace(&mut seen[channel], true) {
            bail!("Channel {} is listed twice", channel + 1);
        }
    }
    if tracks.is_empty() {
        bail!("No channels to record");
    }
    Ok(tracks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_pairs_and_names() {
        let stems: Vec<String> = parse("1=Vocals, 3-4, 17+18=Main mix", 18)
            .unwrap()
            .iter()
            .map(Track::file_stem)
            .collect();
        assert_eq!(stems, ["01-Vocals", "03", "04", "17+18-Main mix"]);
    }

    #[test]
    fn names_cant_leave_the_folder() {
        let track = &parse("1=../../a:b", 2).unwrap()[0];
        assert_eq!(track.file_stem(), "01-.._.._a_b");
    }

    #[test]
    fn mistakes_are_refused() {
        for spec in ["0", "19", "x", "4-2", "1,1", "1-3,2+4", "5+5", ""] {
            assert!(parse(spec, 18).is_err(), "{spec}");
        }
    }
}
