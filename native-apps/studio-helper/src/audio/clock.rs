//! Notices audio the driver lost, by comparing how much arrived with how much
//! time passed. Drivers rarely say how much an overrun cost, and without
//! filling it in, everything after it would be early.

use std::collections::VecDeque;

/// Long enough that a late burst has caught up, so it isn't taken for a loss
const WINDOW_NS: u64 = 1_000_000_000;
/// Smaller losses look the same as ordinary timing jitter
const THRESHOLD_MS: i64 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Chunk {
    pub frames: u64,
    /// Frames we dropped just before this one
    pub lost: u64,
    pub arrived_ns: u64,
    /// When its first sample reached the interface, going by the driver.
    /// Below 0 if that was before we began
    pub captured_ns: i64,
}

struct Waiting {
    chunk: Chunk,
    /// Frames that should have arrived by now, minus those that did
    behind: i64,
}

pub struct Clock {
    rate: u64,
    arrived: i64,
    /// Silence added so far for losses found here
    filled: i64,
    waiting: VecDeque<Waiting>,
    /// `behind` of recent chunks, after filling
    recent: VecDeque<(u64, i64)>,
}

impl Clock {
    pub fn new(rate: u32) -> Self {
        Self {
            rate: rate.into(),
            arrived: 0,
            filled: 0,
            waiting: VecDeque::new(),
            recent: VecDeque::new(),
        }
    }

    pub fn push(&mut self, chunk: Chunk) {
        self.arrived += (chunk.frames + chunk.lost) as i64;
        let expected = (chunk.arrived_ns as u128 * self.rate as u128 / 1_000_000_000) as i64;
        self.waiting.push_back(Waiting {
            chunk,
            behind: expected - self.arrived,
        });
    }

    /// The next chunk and how many frames went missing before it, once enough
    /// has come after it to tell. `finishing` stops waiting for that.
    pub fn next(&mut self, finishing: bool) -> Option<(Chunk, u64)> {
        let first = self.waiting.front()?;
        let now = first.chunk.arrived_ns;
        let settled = self.waiting.back()?.chunk.arrived_ns >= now + WINDOW_NS;
        if !settled && !finishing {
            return None;
        }

        let mut gap = 0;
        if settled {
            // Late chunks catch up and bring this down; lost audio never does
            let ahead = self.waiting.iter().map(|w| w.behind).min()? - self.filled;
            if let Some(before) = self.recent.iter().map(|(_, behind)| *behind).min() {
                if ahead - before >= THRESHOLD_MS * self.rate as i64 / 1000 {
                    gap = ahead - before;
                    self.filled += gap;
                }
            }
        }

        let Waiting { chunk, behind } = self.waiting.pop_front()?;
        self.recent.push_back((now, behind - self.filled));
        while self
            .recent
            .front()
            .is_some_and(|(at, _)| at + WINDOW_NS < now)
        {
            self.recent.pop_front();
        }
        Some((chunk, gap as u64))
    }
}

/// When the recording really began and ended. Single chunks are off by a few
/// ms, so this takes the middle of a second's worth.
pub struct Timeline {
    rate: u64,
    frames: u64,
    /// When the recording would have begun, going by each chunk
    first: Vec<i64>,
    last: VecDeque<(i64, i64)>,
}

impl Timeline {
    pub fn new(rate: u32) -> Self {
        Self {
            rate: rate.into(),
            frames: 0,
            first: Vec::new(),
            last: VecDeque::new(),
        }
    }

    fn length_ns(&self) -> i64 {
        (self.frames as u128 * 1_000_000_000 / self.rate as u128) as i64
    }

    pub fn push(&mut self, chunk: &Chunk) {
        self.frames += chunk.lost;
        let began = chunk.captured_ns - self.length_ns();
        if !self.settled() {
            self.first.push(began);
        }
        self.frames += chunk.frames;
        let at = chunk.captured_ns;
        self.last.push_back((at, began));
        while (self.last.front()).is_some_and(|(then, _)| then + (WINDOW_NS as i64) < at) {
            self.last.pop_front();
        }
    }

    pub fn settled(&self) -> bool {
        self.frames >= self.rate
    }

    pub fn started_ns(&self) -> Option<i64> {
        middle(self.first.iter().copied())
    }

    pub fn ended_ns(&self) -> Option<i64> {
        Some(middle(self.last.iter().map(|(_, began)| *began))? + self.length_ns())
    }
}

fn middle(values: impl Iterator<Item = i64>) -> Option<i64> {
    let mut values: Vec<i64> = values.collect();
    values.sort_unstable();
    values.get(values.len() / 2).copied()
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;
    const FRAMES: u64 = 480;
    const TICK: u64 = 10_000_000;

    /// Gaps as (chunk number, frames), from arrival times in ns
    fn gaps(arrivals: impl Iterator<Item = u64>) -> Vec<(usize, u64)> {
        let mut clock = Clock::new(RATE);
        let mut found = Vec::new();
        let mut index = 0;
        let mut collect = |clock: &mut Clock, finishing| {
            while let Some((_, gap)) = clock.next(finishing) {
                if gap > 0 {
                    found.push((index, gap));
                }
                index += 1;
            }
        };
        for arrived_ns in arrivals {
            clock.push(Chunk {
                frames: FRAMES,
                lost: 0,
                arrived_ns,
                captured_ns: 0,
            });
            collect(&mut clock, false);
        }
        collect(&mut clock, true);
        found
    }

    fn jitter(i: u64) -> u64 {
        (i * 7919 % 13) * 300_000
    }

    #[test]
    fn steady_audio_has_no_gaps() {
        assert_eq!(gaps((1..2000).map(|i| i * TICK + jitter(i))), []);
    }

    #[test]
    fn a_loss_is_found_where_it_happened() {
        // 50 ms vanish before chunk 500
        let found = gaps((0..1000).map(|i| (i + 1) * TICK + if i >= 500 { 50_000_000 } else { 0 }));
        assert_eq!(found, [(500, 2400)]);
    }

    #[test]
    fn a_loss_under_jitter_is_about_right() {
        let found = gaps(
            (0..1000).map(|i| (i + 1) * TICK + jitter(i) + if i >= 500 { 50_000_000 } else { 0 }),
        );
        assert_eq!(found.len(), 1);
        assert!((497..=500).contains(&found[0].0), "{found:?}");
        assert!(found[0].1.abs_diff(2400) < 200, "{found:?}");
    }

    #[test]
    fn a_stall_that_catches_up_is_not_a_loss() {
        // Nothing for 600 ms, then it all arrives at once
        let found = gaps((0..1000).map(|i| {
            let due = (i + 1) * TICK;
            if (400..460).contains(&i) {
                461 * TICK
            } else {
                due
            }
        }));
        assert_eq!(found, []);
    }

    #[test]
    fn several_losses_add_up() {
        let found = gaps((0..2000).map(|i| (i + 1) * TICK + (i / 500) * 30_000_000));
        assert_eq!(found, [(500, 1440), (1000, 1440), (1500, 1440)]);
    }

    #[test]
    fn a_device_clock_that_drifts_is_left_alone() {
        // 200 ppm either way for 20 minutes, worse than any real interface
        for ppm in [-200i64, 200] {
            let tick = (TICK as i64 + TICK as i64 * ppm / 1_000_000) as u64;
            assert_eq!(gaps((1..120_000).map(|i| i * tick)), [], "{ppm}");
        }
    }

    #[test]
    fn drops_we_know_of_are_not_found_again() {
        let mut clock = Clock::new(RATE);
        for i in 0..300u64 {
            // Chunk 100 came after we dropped one
            let late = u64::from(i >= 100);
            clock.push(Chunk {
                frames: FRAMES,
                lost: if i == 100 { FRAMES } else { 0 },
                arrived_ns: (i + 1 + late) * TICK,
                captured_ns: 0,
            });
        }
        let total: u64 = std::iter::from_fn(|| clock.next(true))
            .map(|(_, gap)| gap)
            .sum();
        assert_eq!(total, 0);
    }

    #[test]
    fn start_and_end_ignore_timing_jitter() {
        let mut timeline = Timeline::new(RATE);
        assert_eq!(timeline.started_ns(), None);
        // Began at -20 ms, and 50 ms went missing on the way
        for i in 0..500u64 {
            let late = if i >= 250 { 50_000_000 } else { 0 };
            timeline.push(&Chunk {
                frames: FRAMES,
                lost: 0,
                arrived_ns: 0,
                captured_ns: (i * TICK + jitter(i) + late) as i64 - 20_000_000,
            });
        }
        let ms = |ns: Option<i64>| ns.unwrap() / 1_000_000;
        assert!((-20..=-16).contains(&ms(timeline.started_ns())));
        assert!((5030..=5034).contains(&ms(timeline.ended_ns())));
    }
}
