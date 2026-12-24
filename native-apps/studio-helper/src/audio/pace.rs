//! Keeps uploads from filling the connection, like BitTorrent's LEDBAT: slower
//! answers than usual mean data is queueing, so send less.

use std::collections::VecDeque;
use std::future::Future;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use tokio::time::sleep;

/// Bytes a second
const START: f64 = if cfg!(test) { 1e9 } else { 256.0 * 1024.0 };
/// Slower than this, a piece could take longer than the server waits
const FLOOR: f64 = 64.0 * 1024.0;
const TARGET: Duration = Duration::from_millis(50);
const GROWTH: f64 = 0.1;
const FIRST_GROWTH: f64 = 0.25;
const FAR_OVER: Duration = Duration::from_millis(150);
const SETTLES: Duration = Duration::from_millis(1500);
const REMEMBERED: Duration = Duration::from_secs(600);
/// Our own queue would become the usual delay, so make way now and then
const PROBE_EVERY: Duration = Duration::from_secs(120);
const PROBE_FOR: Duration = Duration::from_secs(3);
const CATCH_UP: Duration = Duration::from_millis(20);

const PING_EVERY: Duration = Duration::from_secs(1);
const PING_IDLE: Duration = Duration::from_secs(10);

struct Control {
    rate: f64,
    delays: VecDeque<(Instant, Duration)>,
    slowed: Option<Instant>,
    eased: bool,
    probed: Instant,
    /// The rate to go back to after a probe
    probing: Option<f64>,
}

impl Control {
    fn new(now: Instant) -> Self {
        Self {
            rate: START,
            delays: VecDeque::new(),
            slowed: None,
            eased: false,
            probed: now,
            probing: None,
        }
    }

    fn is_high(&self, delay: Duration) -> bool {
        self.queue(delay) > TARGET
    }

    fn queue(&self, delay: Duration) -> Duration {
        let usual = self.delays.iter().map(|(_, delay)| *delay).min();
        delay.saturating_sub(usual.unwrap_or(delay))
    }

    /// `delay` is none if no answer came
    fn heard(&mut self, now: Instant, delay: Option<Duration>, used: f64) {
        if let Some(delay) = delay {
            self.delays.push_back((now, delay));
            while self.delays[0].0 + REMEMBERED < now {
                self.delays.pop_front();
            }
        }
        if let Some(before) = self.probing {
            if now < self.probed + PROBE_FOR {
                return;
            }
            self.rate = before;
            self.probing = None;
        }
        let queue = delay.map(|delay| self.queue(delay));
        match queue {
            Some(queue) if queue <= TARGET => {
                self.eased = false;
                let full = used >= self.rate * 0.7;
                if full {
                    let room = 1.0 - queue.as_secs_f64() / TARGET.as_secs_f64();
                    let growth = match self.slowed {
                        None => FIRST_GROWTH,
                        Some(_) => GROWTH,
                    };
                    self.rate *= 1.0 + growth * room;
                }
                if full && now >= self.probed + PROBE_EVERY {
                    self.probed = now;
                    self.probing = Some(self.rate);
                    self.rate = FLOOR;
                }
            }
            _ => {
                if self.eased || self.slowed.is_none_or(|at| now >= at + SETTLES) {
                    // The rate can be far above what's really sent
                    let real = self.rate.min(used.max(START));
                    // If easing off didn't help, it's not just us
                    self.eased = !self.eased && queue.is_some_and(|queue| queue <= FAR_OVER);
                    let keep = if self.eased { 0.85 } else { 0.5 };
                    self.rate = (real * keep).max(FLOOR);
                    self.slowed = Some(now);
                }
            }
        }
    }
}

struct Inner {
    control: Control,
    next: Instant,
    sent: u64,
}

#[derive(Clone)]
pub struct Pace(Arc<Mutex<Inner>>);

impl Pace {
    pub fn new() -> Self {
        let now = Instant::now();
        Self(Arc::new(Mutex::new(Inner {
            control: Control::new(now),
            next: now,
            sent: 0,
        })))
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn rate(&self) -> f64 {
        self.lock().control.rate
    }

    pub async fn wait(&self, bytes: usize) {
        let now = Instant::now();
        let at = {
            let mut inner = self.lock();
            let earliest = now.checked_sub(CATCH_UP).unwrap_or(now);
            let at = inner.next.max(earliest);
            inner.next = at + Duration::from_secs_f64(bytes as f64 / inner.control.rate);
            inner.sent += bytes as u64;
            at
        };
        if at > now {
            sleep(at - now).await;
        }
    }

    /// `ping` needs a connection of its own
    pub async fn watch<F: Future<Output = bool>>(&self, ping: impl Fn() -> F) {
        let timed = |limit: Duration| {
            let asked = Instant::now();
            let answer = tokio::time::timeout(limit, ping());
            async move { matches!(answer.await, Ok(true)).then(|| asked.elapsed()) }
        };
        // Connecting takes longer, so it doesn't count
        timed(Duration::from_secs(10)).await;
        let mut lost = false;
        let mut last = Instant::now();
        let mut first = true;
        loop {
            sleep(PING_EVERY).await;
            if !first && self.lock().sent == 0 && last.elapsed() < PING_IDLE {
                continue;
            }
            first = false;
            let limit = Duration::from_secs(if lost { 5 } else { 1 });
            let mut delay = timed(limit).await;
            if let Some(high) = delay.filter(|delay| self.lock().control.is_high(*delay)) {
                // Could be the server being slow just once
                delay = timed(limit).await.map(|again| again.min(high));
            }
            lost = delay.is_none();

            let now = Instant::now();
            let mut inner = self.lock();
            let used = std::mem::take(&mut inner.sent) as f64 / (now - last).as_secs_f64();
            last = now;
            inner.control.heard(now, delay, used);
            tracing::debug!(
                "Upload: {:.2} of {:.2} Mbit/s, answered in {delay:?}",
                used * 8e-6,
                inner.control.rate * 8e-6
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MS: Duration = Duration::from_millis(1);

    struct Link {
        control: Control,
        now: Instant,
    }

    impl Link {
        fn new() -> Self {
            let now = Instant::now();
            let mut control = Control::new(now);
            control.rate = 1e6;
            Self { control, now }
        }

        fn after(&mut self, seconds: u64, delay: Option<Duration>, used: impl Fn(f64) -> f64) {
            for _ in 0..seconds {
                self.now += Duration::from_secs(1);
                let used = used(self.control.rate);
                self.control.heard(self.now, delay, used);
            }
        }
    }

    #[test]
    fn it_speeds_up_while_nothing_queues() {
        let mut link = Link::new();
        link.after(20, Some(MS * 30), |rate| rate);
        assert!(link.control.rate > 5e6);
    }

    #[test]
    fn it_makes_way_when_answers_slow_down_and_comes_back() {
        for busy in [Some(MS * 200), None] {
            let mut link = Link::new();
            link.after(1, Some(MS * 30), |rate| rate);
            link.after(1, busy, |rate| rate);
            assert!(link.control.rate < 0.7e6);
            link.after(20, busy, |rate| rate);
            assert_eq!(link.control.rate, FLOOR);
            link.after(40, Some(MS * 30), |rate| rate);
            assert!(link.control.rate > 1e6);
        }
    }

    #[test]
    fn it_only_eases_off_when_slightly_over() {
        let mut link = Link::new();
        link.after(1, Some(MS * 30), |rate| rate);
        let before = link.control.rate;
        link.after(1, Some(MS * 100), |rate| rate);
        assert_eq!(link.control.rate, before * 0.85);
        link.after(1, Some(MS * 100), |rate| rate);
        assert!(link.control.rate < before * 0.45);
    }

    #[test]
    fn it_only_speeds_up_if_it_needs_to() {
        let mut link = Link::new();
        link.after(100, Some(MS * 30), |_| 0.5e6);
        assert_eq!(link.control.rate, 1e6);
    }

    #[test]
    fn a_slower_network_becomes_the_usual() {
        let mut link = Link::new();
        link.after(1, Some(MS * 10), |rate| rate);
        link.after(500, Some(MS * 100), |rate| rate);
        assert_eq!(link.control.rate, FLOOR);
        link.after(150, Some(MS * 100), |rate| rate);
        assert!(link.control.rate > FLOOR);
    }

    #[test]
    fn it_makes_way_now_and_then_to_measure() {
        let mut link = Link::new();
        link.after(119, Some(MS * 30), |rate| rate);
        assert!(link.control.probing.is_none());
        link.after(1, Some(MS * 30), |rate| rate);
        let before = link.control.probing.unwrap();
        assert_eq!(link.control.rate, FLOOR);
        link.after(3, Some(MS * 30), |rate| rate);
        assert_eq!(link.control.rate, before);
    }

    #[test]
    fn it_stays_slow_if_the_connection_got_busy_while_measuring() {
        let mut link = Link::new();
        link.after(120, Some(MS * 30), |rate| rate);
        link.after(3, Some(MS * 300), |rate| rate);
        assert!(link.control.probing.is_none());
        assert!(link.control.rate <= START / 2.0);
    }

    #[tokio::test]
    async fn it_sends_at_its_rate() {
        let pace = Pace::new();
        pace.lock().control.rate = 1e6;
        let began = Instant::now();
        let send = || async {
            for _ in 0..10 {
                pace.wait(25_000).await;
            }
        };
        tokio::join!(send(), send());
        let took = began.elapsed().as_secs_f64();
        assert!((0.4..0.8).contains(&took), "{took}");
    }
}
