//! Sends a recording to the server, also while it's being made, through the
//! cameras' endpoints (`packages/lib/src/captureProtocol.ts`).

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use anyhow::{anyhow, bail, Context, Result};
use reqwest::{Method, StatusCode};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio::task::JoinSet;
use tokio::time::{sleep, timeout};
use tokio_stream::wrappers::ReceiverStream;

use super::flac;
use super::pace::Pace;
use super::session::{self, Part};

const STATE: &str = "upload.json";
/// A piece always covers the same bytes, so changing this breaks resuming
const PIECE: u64 = 2 * 1024 * 1024;
const AT_ONCE: usize = 4;
const CHUNK: usize = 16 * 1024;
/// Bytes a second. Some routers share by connection, so extra ones crowd out a
/// livestream.
const PER_CONNECTION: f64 = 2.5e6;
/// Node gives a request 5 minutes
const PIECE_TIMEOUT: Duration = Duration::from_secs(280);
const STALLED: Duration = Duration::from_secs(if cfg!(test) { 2 } else { 60 });
/// Leaves time for heartbeats
const ROUND: Duration = Duration::from_secs(10);
const MAX_DROPOUTS: usize = 10_000;
const POLL: Duration = Duration::from_secs(1);
/// The server takes 3 minutes of nothing as having stopped
const HEARTBEAT_EVERY: Duration = Duration::from_secs(15);
const MAX_BACKOFF: Duration = Duration::from_secs(30);
/// The start time is only exact after the first second
const START_SETTLES: u64 = 5_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub server: String,
    /// `<source id>:<secret>`
    pub credential: String,
    pub take_id: String,
}

/// Saved before the server hears of a track, so a retry is the same track
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct State {
    target: Target,
    parts: BTreeMap<String, PartState>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PartState {
    group_id: String,
    tracks: BTreeMap<String, TrackState>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrackState {
    id: String,
    done: bool,
    error: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Progress {
    pub sent: u64,
    pub recorded: u64,
}

#[derive(Debug)]
enum Failure {
    /// The server can't be reached, so nothing can be sent now
    Offline(anyhow::Error),
    /// Try this again later, others may work now
    Later(anyhow::Error),
    /// This track can never be sent, others may
    Track(anyhow::Error),
    /// Nothing can be sent, eg. the device was removed
    All(anyhow::Error),
}
type Attempt<T> = std::result::Result<T, Failure>;

#[derive(Clone)]
struct Api {
    client: reqwest::Client,
    server: String,
    credential: String,
    pace: Pace,
}

#[derive(Deserialize)]
struct Time {
    now: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Pieces {
    seqs: Vec<u64>,
    ended: bool,
}

impl Api {
    fn new(server: &str, credential: &str) -> Result<Self> {
        let _ = rustls::crypto::ring::default_provider().install_default();
        Ok(Self {
            client: reqwest::Client::builder()
                // Over HTTP/2, pings would wait behind the pieces
                .http1_only()
                .connect_timeout(Duration::from_secs(10))
                .timeout(Duration::from_secs(30))
                .build()?,
            server: server.trim_end_matches('/').to_string(),
            credential: credential.to_string(),
            pace: Pace::new(),
        })
    }

    fn request(&self, method: Method, path: &str) -> reqwest::RequestBuilder {
        self.client
            .request(method, format!("{}/capture/{path}", self.server))
            .header("x-capture-device", &self.credential)
    }

    async fn get<T: DeserializeOwned>(&self, path: &str) -> Attempt<T> {
        answer(self.request(Method::GET, path)).await
    }

    async fn post<T: DeserializeOwned>(&self, path: &str, body: Value) -> Attempt<T> {
        let request = self
            .request(Method::POST, path)
            .header("content-type", "application/json")
            .body(body.to_string());
        answer(request).await
    }

    async fn put_piece(&self, track: &str, seq: u64, data: Vec<u8>) -> Attempt<()> {
        let sum = top_runtime_manager::storage::cas::hash_bytes(&data);
        let (chunks, body) = mpsc::channel::<std::io::Result<Vec<u8>>>(1);
        let request = self
            .request(Method::PUT, &format!("tracks/{track}/pieces/{seq}"))
            .timeout(PIECE_TIMEOUT)
            .header("content-type", "application/octet-stream")
            .header("content-length", data.len())
            .header("x-capture-sha256", sum)
            .body(reqwest::Body::wrap_stream(ReceiverStream::new(body)));
        let feed = async move {
            for chunk in data.chunks(CHUNK) {
                // Only counts as sent once the connection takes it
                let Ok(Ok(space)) = timeout(STALLED, chunks.reserve()).await else {
                    return;
                };
                self.pace.wait(chunk.len()).await;
                space.send(Ok(chunk.to_vec()));
            }
            drop(chunks);
            sleep(STALLED).await;
        };
        // A refusal can come before all of it was sent
        tokio::select! {
            answer = answer::<Value>(request) => answer.map(|_| ()),
            () = feed => Err(Failure::Offline(anyhow!("The connection stalled"))),
        }
    }

    async fn ping(&self) -> bool {
        match self.request(Method::GET, "time").send().await {
            Ok(response) => response.bytes().await.is_ok(),
            Err(_) => false,
        }
    }

    /// What to add to this computer's clock to get the server's, in ms
    async fn clock_offset(&self) -> Attempt<i64> {
        let mut best: Option<(Duration, i64)> = None;
        for _ in 0..5 {
            let (asked, at) = (Instant::now(), now_ms() as i64);
            let Time { now } = self.get("time").await?;
            let trip = asked.elapsed();
            if best.is_none_or(|(b, _)| trip < b) {
                best = Some((trip, now - at - trip.as_millis() as i64 / 2));
            }
        }
        Ok(best.map_or(0, |(_, offset)| offset))
    }
}

async fn answer<T: DeserializeOwned>(request: reqwest::RequestBuilder) -> Attempt<T> {
    let offline = |e: reqwest::Error| Failure::Offline(e.into());
    let response = request.send().await.map_err(offline)?;
    let status = response.status();
    let body = response.bytes().await.map_err(offline)?;
    if status.is_success() {
        return serde_json::from_slice(&body).map_err(|e| Failure::Later(e.into()));
    }
    let message = serde_json::from_slice::<Value>(&body)
        .ok()
        .and_then(|v| Some(v.get("error")?.as_str()?.to_string()))
        .unwrap_or_else(|| format!("The server answered {status}"));
    let error = anyhow!(message.clone());
    Err(match status {
        StatusCode::UNAUTHORIZED => Failure::All(error),
        _ if message == "Checksum mismatch" => Failure::Later(error),
        StatusCode::BAD_REQUEST | StatusCode::CONFLICT => Failure::Track(error),
        _ => Failure::Later(error),
    })
}

/// Adds this device to the project and finds the recording that's running
pub fn pair(server: &str, code: &str, device_key: &str, label: &str) -> Result<Target> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Paired {
        source_id: String,
        secret: String,
    }
    let label = shorten(label);
    let body = json!({
        "code": code, "deviceKey": device_key, "label": label, "kind": "audio",
    });
    let paired: Paired = runtime()?.block_on(async {
        Ok::<_, anyhow::Error>(Api::new(server, "")?.post("pair", body).await?)
    })?;
    join(server, &format!("{}:{}", paired.source_id, paired.secret))
}

/// The recording that's running, for a device already added to the project
pub fn join(server: &str, credential: &str) -> Result<Target> {
    #[derive(Deserialize)]
    struct Device {
        take: Option<Take>,
    }
    #[derive(Deserialize)]
    struct Take {
        id: String,
    }
    runtime()?.block_on(async {
        let device: Device = Api::new(server, credential)?.get("device").await?;
        let take = device
            .take
            .context("The project isn't recording, or this device is turned off there")?;
        Ok(Target {
            server: server.to_string(),
            credential: credential.to_string(),
            take_id: take.id,
        })
    })
}

/// The server takes 100 characters, and counts an emoji as two
fn shorten(label: &str) -> String {
    let mut length = 0;
    let fits = |c: &char| {
        length += c.len_utf16();
        length <= 100
    };
    label.chars().take_while(fits).collect()
}

/// Pairing gives a new secret, which older unsent recordings need too
pub fn renew_credential(out: &Path, target: &Target) -> Result<()> {
    let source = |credential: &str| credential.split(':').next().map(str::to_string);
    for dir in std::fs::read_dir(out).into_iter().flatten().flatten() {
        let dir = dir.path();
        let Ok(mut state) = open_state(&dir, None) else {
            continue;
        };
        if state.target.server == target.server
            && source(&state.target.credential) == source(&target.credential)
        {
            state.target.credential = target.credential.clone();
            save_state(&dir, &state)?;
        }
    }
    Ok(())
}

impl From<Failure> for anyhow::Error {
    fn from(failure: Failure) -> Self {
        match failure {
            Failure::Offline(e) | Failure::Later(e) | Failure::Track(e) | Failure::All(e) => e,
        }
    }
}

fn runtime() -> Result<tokio::runtime::Runtime> {
    Ok(tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?)
}

/// Runs until everything is sent, or `stop`. To carry on later, leave out
/// `target`.
pub fn upload(
    dir: &Path,
    target: Option<Target>,
    stop: impl Fn() -> bool,
    on_progress: impl FnMut(Progress),
) -> Result<()> {
    let state = open_state(dir, target)?;
    let uploader = Uploader {
        api: Api::new(&state.target.server, &state.target.credential)?,
        dir: dir.to_path_buf(),
        state,
        live: HashMap::new(),
        resting: HashMap::new(),
        offset: None,
    };
    let api = uploader.api.clone();
    let stopped = async {
        while !stop() {
            sleep(Duration::from_millis(100)).await;
        }
    };
    runtime()?.block_on(async {
        tokio::select! {
            result = uploader.run(on_progress) => result,
            () = stopped => Ok(()),
            () = api.pace.watch(|| api.ping()) => Ok(()),
        }
    })
}

/// Keeps anything that wasn't sent. Returns whether nothing is left.
pub fn clean_up(dir: &Path) -> Result<bool> {
    let state = open_state(dir, None)?;
    let manifest = session::read(dir)?;
    if !manifest.finished {
        return Ok(false);
    }
    let mut empty = true;
    for part in &manifest.parts {
        let folder = dir.join(&part.folder);
        let tracks = state.parts.get(&part.folder).map(|p| &p.tracks);
        for file in &part.files {
            let sent = tracks
                .and_then(|t| t.get(&file.name))
                .is_some_and(|t| t.done);
            let path = folder.join(&file.name);
            if sent || std::fs::metadata(&path).is_ok_and(|m| no_audio(m.len())) {
                let _ = std::fs::remove_file(path);
            }
        }
        let _ = std::fs::remove_dir(&folder);
        empty &= !folder.exists();
    }
    if empty {
        // Last, so a crash here leaves nothing that looks unsent
        for name in [session::LOCK, session::MANIFEST, STATE] {
            let _ = std::fs::remove_file(dir.join(name));
        }
        let _ = std::fs::remove_dir(dir);
    }
    Ok(empty)
}

fn open_state(dir: &Path, target: Option<Target>) -> Result<State> {
    let path = dir.join(STATE);
    let saved = match std::fs::read(&path) {
        Ok(text) => Some(
            serde_json::from_slice::<State>(&text)
                .with_context(|| format!("Can't read {}", path.display()))?,
        ),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e).with_context(|| format!("Can't read {}", path.display())),
    };
    let state = match (saved, target) {
        (Some(saved), None) => return Ok(saved),
        (None, None) => bail!("{} was never sent anywhere", dir.display()),
        (None, Some(target)) => State {
            target,
            parts: BTreeMap::new(),
        },
        (Some(saved), Some(target)) => {
            if (&saved.target.server, &saved.target.take_id) != (&target.server, &target.take_id) {
                bail!("{} already belongs to another recording", dir.display());
            }
            State { target, ..saved }
        }
    };
    save_state(dir, &state)?;
    Ok(state)
}

fn save_state(dir: &Path, state: &State) -> Result<()> {
    // It holds a secret
    session::write_json(&dir.join(STATE), state, true)
}

struct Uploader {
    api: Api,
    dir: PathBuf,
    state: State,
    live: HashMap<String, Live>,
    /// When to try a track again, and how long that wait is
    resting: HashMap<String, (Instant, Duration)>,
    offset: Option<i64>,
}

struct Live {
    sent: HashSet<u64>,
    heartbeat: Option<Instant>,
}

struct Round {
    progress: Progress,
    busy: bool,
    finished: bool,
}

impl Uploader {
    async fn run(mut self, mut on_progress: impl FnMut(Progress)) -> Result<()> {
        let mut backoff = POLL;
        loop {
            let wait = match self.round().await {
                Ok(round) => {
                    backoff = POLL;
                    on_progress(round.progress);
                    if round.finished {
                        return self.outcome();
                    }
                    if round.busy {
                        Duration::ZERO
                    } else {
                        POLL
                    }
                }
                Err(Failure::Offline(e) | Failure::Later(e)) => {
                    tracing::warn!("Upload: {e:#}. Trying again in {} s", backoff.as_secs());
                    let wait = backoff;
                    backoff = (backoff * 2).min(MAX_BACKOFF);
                    wait
                }
                Err(Failure::Track(e) | Failure::All(e)) => return Err(e),
            };
            sleep(wait).await;
        }
    }

    fn outcome(&self) -> Result<()> {
        let mut errors = Vec::new();
        for (folder, part) in &self.state.parts {
            for (name, track) in &part.tracks {
                if let Some(error) = &track.error {
                    errors.push(format!("{folder}/{name}: {error}"));
                }
            }
        }
        if errors.is_empty() {
            Ok(())
        } else {
            Err(anyhow!(errors.join("\n")))
        }
    }

    /// At most one piece per track, so none waits long behind the others
    async fn round(&mut self) -> Attempt<Round> {
        let offset = match self.offset {
            Some(offset) => offset,
            None => *self.offset.insert(self.api.clock_offset().await?),
        };
        let manifest = session::read(&self.dir).map_err(Failure::Later)?;
        let mut finished = manifest.finished;
        let mut progress = Progress::default();
        let mut jobs = Vec::new();

        for part in &manifest.parts {
            let over = part.end_reason.is_some();
            let Some(started_at) = part.started_at else {
                continue;
            };
            let known = self.state.parts.contains_key(&part.folder);
            if over && part.frames == 0 && !known {
                continue;
            }
            if !over && now_ms() < started_at + START_SETTLES {
                continue;
            }
            self.add_part(part).map_err(Failure::Later)?;
            for index in 0..part.files.len() {
                let name = &part.files[index].name;
                let track = &self.state.parts[&part.folder].tracks[name];
                let path = self.dir.join(&part.folder).join(name);
                let length = std::fs::metadata(&path).map(|m| m.len());
                progress.recorded += length.as_ref().map_or(0, |length| *length);
                if track.error.is_some() {
                    continue;
                }
                if track.done {
                    progress.sent += length.unwrap_or(0);
                    continue;
                }
                let id = track.id.clone();
                let resting = |(until, _): &(Instant, Duration)| Instant::now() < *until;
                let step = if self.resting.get(&id).is_some_and(resting) {
                    Ok(Step::Waiting)
                } else {
                    match &length {
                        Ok(length) if over && part.frames > 0 && no_audio(*length) => {
                            Err(Failure::Track(anyhow!("The audio was lost")))
                        }
                        Ok(length) => self.track(part, index, &id, &path, *length, offset).await,
                        Err(e) => Err(unreadable(e)),
                    }
                };
                let length = length.unwrap_or(0);
                match step {
                    Ok(Step::Done) => {
                        self.change(&id, |track| track.done = true)?;
                        if let Err(e) = std::fs::remove_file(&path) {
                            tracing::warn!("Couldn't delete {}: {e}", path.display());
                        }
                        progress.sent += length;
                        continue;
                    }
                    Ok(Step::Waiting) => {}
                    Ok(Step::Send(seq)) => jobs.push((id.clone(), seq, path)),
                    Err(e) => self.set_back(&id, e)?,
                }
                finished = false;
                let sent = self.live.get(&id).map_or(0, |live| live.sent.len());
                progress.sent += (sent as u64 * PIECE).min(length);
            }
        }

        // A round can end before all had a turn, so the oldest go first
        jobs.sort_by_key(|(_, seq, _)| *seq);
        let busy = self.send(jobs).await?;
        Ok(Round {
            progress,
            busy,
            finished,
        })
    }

    fn add_part(&mut self, part: &Part) -> Result<()> {
        if self.state.parts.contains_key(&part.folder) {
            return Ok(());
        }
        let new_id = || uuid::Uuid::new_v4().to_string();
        let tracks = part.files.iter().map(|file| {
            let track = TrackState {
                id: new_id(),
                done: false,
                error: None,
            };
            (file.name.clone(), track)
        });
        let added = PartState {
            group_id: new_id(),
            tracks: tracks.collect(),
        };
        self.state.parts.insert(part.folder.clone(), added);
        save_state(&self.dir, &self.state).inspect_err(|_| {
            self.state.parts.remove(&part.folder);
        })
    }

    fn change(&mut self, id: &str, change: impl FnOnce(&mut TrackState)) -> Attempt<()> {
        let parts = self.state.parts.values_mut();
        if let Some(track) = parts
            .flat_map(|p| p.tracks.values_mut())
            .find(|t| t.id == id)
        {
            change(track);
        }
        save_state(&self.dir, &self.state).map_err(Failure::Later)
    }

    /// Only this track waits or is given up on, unless nothing can be sent
    fn set_back(&mut self, id: &str, failure: Failure) -> Attempt<()> {
        match failure {
            Failure::Later(e) => {
                let last = self.resting.get(id).map(|(_, wait)| *wait * 2);
                let wait = last.unwrap_or(POLL).min(MAX_BACKOFF);
                tracing::warn!(
                    "Upload: {e:#}. Trying it again in {} s, the others carry on",
                    wait.as_secs()
                );
                self.resting
                    .insert(id.to_string(), (Instant::now() + wait, wait));
                // The server may have lost it: start over, with what it has
                self.live.remove(id);
                Ok(())
            }
            Failure::Track(e) => self.change(id, |track| track.error = Some(format!("{e:#}"))),
            e => Err(e),
        }
    }

    async fn track(
        &mut self,
        part: &Part,
        index: usize,
        id: &str,
        path: &Path,
        length: u64,
        offset: i64,
    ) -> Attempt<Step> {
        if !self.live.contains_key(id) {
            self.register(part, index, id, offset).await?;
            let pieces: Pieces = self.api.get(&format!("tracks/{id}/pieces")).await?;
            if pieces.ended {
                return Ok(Step::Done);
            }
            let live = Live {
                sent: pieces.seqs.into_iter().collect(),
                heartbeat: None,
            };
            self.live.insert(id.to_string(), live);
        }
        let over = part.end_reason.is_some();
        let pieces = match over {
            true if part.frames == 0 => 0,
            true => length.div_ceil(PIECE),
            // The last one is still growing
            false => length / PIECE,
        };
        let Some(live) = self.live.get_mut(id) else {
            return Ok(Step::Waiting);
        };
        if live
            .heartbeat
            .is_none_or(|at| at.elapsed() >= HEARTBEAT_EVERY)
        {
            let body = json!({ "piecesRecorded": pieces, "bytesRecorded": length });
            let path = format!("tracks/{id}/heartbeat");
            self.api.post::<Value>(&path, body).await?;
            live.heartbeat = Some(Instant::now());
        }
        if let Some(seq) = (0..pieces).find(|seq| !live.sent.contains(seq)) {
            return Ok(Step::Send(seq));
        }
        if !over {
            return Ok(Step::Waiting);
        }
        // After a power cut the server can have more than the disk kept
        let count = live.sent.iter().max().map_or(0, |last| last + 1);
        let body = end_request(part, count.max(pieces), offset);
        tracing::debug!("Upload: ending {}", path.display());
        self.api
            .post::<Value>(&format!("tracks/{id}/end"), body)
            .await?;
        Ok(Step::Done)
    }

    async fn register(&self, part: &Part, index: usize, id: &str, offset: i64) -> Attempt<()> {
        let file = &part.files[index];
        let label = file.label.as_deref().map(shorten);
        let body = json!({
            "id": id,
            "takeId": self.state.target.take_id,
            "mimeType": "audio/flac",
            "startedAt": part.started_at.unwrap_or_default() as i64 + offset,
            "clockOffsetMs": offset,
            "audio": {
                "groupId": self.state.parts[&part.folder].group_id,
                "channels": file.channels,
                "label": label,
                "sampleRate": part.sample_rate,
            },
        });
        self.api.post::<Value>("tracks", body).await.map(|_| ())
    }

    async fn send(&mut self, jobs: Vec<(String, u64, PathBuf)>) -> Attempt<bool> {
        let mut jobs = jobs.into_iter();
        let mut running = JoinSet::new();
        let mut failed = None;
        let mut arrived = false;
        let began = Instant::now();
        loop {
            let extra = self.api.pace.rate() / PER_CONNECTION;
            let at_once = (1 + extra as usize).min(AT_ONCE);
            while running.len() < at_once && failed.is_none() && began.elapsed() < ROUND {
                let Some((id, seq, path)) = jobs.next() else {
                    break;
                };
                let api = self.api.clone();
                running.spawn(async move {
                    let sent = match read_piece(&path, seq) {
                        Ok(data) => api.put_piece(&id, seq, data).await,
                        Err(e) => Err(unreadable(&e)),
                    };
                    (id, seq, sent)
                });
            }
            let Some(done) = running.join_next().await else {
                break;
            };
            let (id, seq, sent) = done.map_err(|e| Failure::Later(e.into()))?;
            match sent {
                Ok(()) => {
                    arrived = true;
                    self.resting.remove(&id);
                    if let Some(live) = self.live.get_mut(&id) {
                        live.sent.insert(seq);
                    }
                }
                Err(e) => {
                    if let Err(e) = self.set_back(&id, e) {
                        failed = Some(e);
                    }
                }
            }
        }
        failed.map_or(Ok(arrived), Err)
    }
}

enum Step {
    Send(u64),
    Waiting,
    Done,
}

fn end_request(part: &Part, count: u64, offset: i64) -> Value {
    let duration = part.frames * 1000 / u64::from(part.sample_rate.max(1));
    let ended_at = part
        .ended_at
        .unwrap_or(part.started_at.unwrap_or_default() + duration);
    let reason = match part.end_reason.as_deref() {
        Some("stopped") => "stopped",
        Some("interrupted") => "interrupted",
        _ => "track_ended",
    };
    let dropouts = &part.dropouts[..part.dropouts.len().min(MAX_DROPOUTS)];
    json!({
        "pieceCount": count,
        "reason": reason,
        "durationMs": duration,
        "endedAt": ended_at as i64 + offset,
        "audio": { "frameCount": part.frames, "dropouts": dropouts },
    })
}

fn no_audio(length: u64) -> bool {
    length <= flac::HEADER_LEN as u64
}

/// A file that's gone won't come back; one that's only locked will
fn unreadable(error: &std::io::Error) -> Failure {
    let message = anyhow!("Can't read the file: {error}");
    match error.kind() {
        std::io::ErrorKind::NotFound => Failure::Track(message),
        _ => Failure::Later(message),
    }
}

fn read_piece(path: &Path, seq: u64) -> std::io::Result<Vec<u8>> {
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(seq * PIECE))?;
    let mut data = Vec::with_capacity(PIECE as usize);
    file.take(PIECE).read_to_end(&mut data)?;
    if seq == 0 {
        flac::clear_length(&mut data);
    }
    Ok(data)
}

fn now_ms() -> u64 {
    session::millis(SystemTime::now())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::{Arc, Mutex};

    #[derive(Default)]
    struct Server {
        pieces: BTreeMap<(String, u64), Vec<u8>>,
        registered: Vec<Value>,
        ended: BTreeMap<String, Value>,
        requests: usize,
        fail_every: Option<usize>,
        refuse: Option<String>,
        broken: Option<String>,
        forgotten: HashSet<String>,
        take: Option<String>,
    }

    impl Server {
        fn answer(&mut self, method: &str, path: &str, body: Vec<u8>) -> (u16, Value) {
            self.requests += 1;
            if self
                .fail_every
                .is_some_and(|n| self.requests.is_multiple_of(n))
            {
                return (500, json!({ "error": "down" }));
            }
            let ok = (200, json!({ "ok": true }));
            let json = || serde_json::from_slice::<Value>(&body).unwrap();
            let parts: Vec<&str> = path.trim_start_matches("/capture/").split('/').collect();
            match (method, &parts[..]) {
                ("GET", ["time"]) => (200, json!({ "now": now_ms() + 60_000 })),
                ("GET", ["device"]) => (
                    200,
                    json!({ "take": self.take.as_ref().map(|id| json!({ "id": id })) }),
                ),
                (_, ["tracks", id, ..]) if self.broken.as_deref() == Some(*id) => {
                    (500, json!({ "error": "broken" }))
                }
                (_, ["tracks", id, ..]) if self.forgotten.contains(*id) => {
                    (404, json!({ "error": "Not found" }))
                }
                ("POST", ["tracks"]) => {
                    let track = json();
                    self.forgotten.remove(track["id"].as_str().unwrap());
                    self.registered.push(track);
                    ok
                }
                ("GET", ["tracks", id, "pieces"]) => {
                    let of_track = self.pieces.keys().filter(|(t, _)| t == id);
                    let seqs: Vec<u64> = of_track.map(|(_, seq)| *seq).collect();
                    let ended = self.ended.contains_key(*id);
                    (200, json!({ "seqs": seqs, "ended": ended }))
                }
                ("PUT", ["tracks", id, "pieces", seq]) => {
                    if self.refuse.as_deref() == Some(*id) {
                        return (409, json!({ "error": "This recording was closed" }));
                    }
                    let key = (id.to_string(), seq.parse().unwrap());
                    let old = self.pieces.insert(key, body.clone());
                    assert!(old.is_none_or(|old| old == body), "a piece changed");
                    ok
                }
                ("POST", ["tracks", id, "end"]) => {
                    self.ended.insert(id.to_string(), json());
                    ok
                }
                _ => ok,
            }
        }
    }

    fn serve(server: Arc<Mutex<Server>>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let server = server.clone();
                std::thread::spawn(move || handle(stream, &server));
            }
        });
        url
    }

    fn handle(mut stream: TcpStream, server: &Mutex<Server>) -> Option<()> {
        let mut reader = BufReader::new(stream.try_clone().ok()?);
        let mut first = String::new();
        reader.read_line(&mut first).ok()?;
        let mut length = 0;
        loop {
            let mut line = String::new();
            reader.read_line(&mut line).ok()?;
            let Some((name, value)) = line.split_once(':') else {
                break;
            };
            if name.eq_ignore_ascii_case("content-length") {
                length = value.trim().parse().ok()?;
            }
        }
        let mut body = vec![0; length];
        reader.read_exact(&mut body).ok()?;
        let mut words = first.split(' ');
        let (method, path) = (words.next()?, words.next()?);
        let (status, body) = server.lock().unwrap().answer(method, path, body);
        let body = body.to_string();
        let length = body.len();
        write!(
            stream,
            "HTTP/1.1 {status} X\r\ncontent-length: {length}\r\nconnection: close\r\n\r\n{body}"
        )
        .ok()
    }

    const NAMES: [&str; 2] = ["01-Vocals.flac", "02+03.flac"];

    /// Two files: one of two and a bit pieces, one under one
    fn recording(finished: bool) -> (tempfile::TempDir, [Vec<u8>; 2]) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("part-1")).unwrap();
        let data = [PIECE * 2 + 1000, 5000].map(|length| {
            let bytes = (0..length).map(|i| (i * 31 % 251) as u8);
            bytes.collect::<Vec<u8>>()
        });
        for (name, data) in NAMES.iter().zip(&data) {
            std::fs::write(dir.path().join("part-1").join(name), data).unwrap();
        }
        write_manifest(dir.path(), finished);
        (dir, data)
    }

    fn write_manifest(dir: &Path, finished: bool) {
        let end_reason = finished.then_some("stopped");
        let manifest = json!({
            "deviceId": "x", "deviceName": "XR18", "finished": finished,
            "parts": [{
                "folder": "part-1", "sampleRate": 48000, "bits": 24,
                "startedAt": now_ms() - 60_000, "endedAt": now_ms(), "frames": 48000,
                "files": [
                    { "name": NAMES[0], "channels": [1], "label": "Vocals" },
                    { "name": NAMES[1], "channels": [2, 3], "label": null },
                ],
                "dropouts": [{ "atFrame": 5, "frames": 10, "cause": "device" }],
                "driverDropouts": 0, "bufferPeakPercent": 11, "endReason": end_reason,
            }],
        });
        std::fs::write(dir.join("recording.json"), manifest.to_string()).unwrap();
    }

    fn target(server: &str) -> Option<Target> {
        Some(Target {
            server: server.into(),
            credential: "id:secret".into(),
            take_id: "take".into(),
        })
    }

    fn ids(dir: &Path) -> [String; 2] {
        let state = open_state(dir, None).unwrap();
        NAMES.map(|name| state.parts["part-1"].tracks[name].id.clone())
    }

    fn received(server: &Mutex<Server>, id: &str) -> Vec<u8> {
        let server = server.lock().unwrap();
        let of_track = server.pieces.iter().filter(|((t, _), _)| t == id);
        of_track.flat_map(|(_, data)| data.clone()).collect()
    }

    fn without_length(mut data: Vec<u8>) -> Vec<u8> {
        flac::clear_length(&mut data);
        data
    }

    #[test]
    fn a_device_the_project_has_joins_its_recording() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let error = join(&url, "source:secret").unwrap_err();
        assert!(format!("{error:#}").contains("isn't recording"));
        server.lock().unwrap().take = Some("take-1".into());
        let target = join(&url, "source:secret").unwrap();
        assert_eq!(
            target,
            Target {
                server: url,
                credential: "source:secret".into(),
                take_id: "take-1".into()
            }
        );
    }

    #[test]
    fn everything_arrives_though_the_server_keeps_failing() {
        let server = Arc::new(Mutex::new(Server {
            fail_every: Some(7),
            ..Default::default()
        }));
        let url = serve(server.clone());
        let (dir, data) = recording(true);
        upload(dir.path(), target(&url), || false, |_| {}).unwrap();

        for (id, data) in ids(dir.path()).iter().zip(data) {
            assert!(received(&server, id) == without_length(data));
        }
        let server = server.lock().unwrap();
        let [first, _] = ids(dir.path());
        let end = &server.ended[&first];
        assert_eq!(end["pieceCount"], 3);
        assert_eq!(end["audio"]["frameCount"], 48000);
        assert_eq!(end["audio"]["dropouts"][0]["cause"], "device");
        let track = server.registered.iter().find(|t| t["id"] == *first);
        let track = track.unwrap();
        assert_eq!(track["audio"]["channels"], json!([1]));
        assert_eq!(track["audio"]["label"], "Vocals");
        let offset = track["clockOffsetMs"].as_i64().unwrap();
        assert!((59_000..61_000).contains(&offset), "{offset}");
    }

    #[test]
    fn stopping_doesnt_wait_for_the_server() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(true);
        let _stuck = server.lock().unwrap();
        let began = Instant::now();
        let stop = || began.elapsed() > Duration::from_millis(500);
        upload(dir.path(), target(&url), stop, |_| {}).unwrap();
        assert!(began.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn a_dead_connection_is_given_up_on() {
        // Too much to buffer, and all sent but never answered
        for length in [64 * PIECE as usize, 1000] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let url = format!("http://{}", listener.local_addr().unwrap());
            let began = Instant::now();
            let sent = runtime().unwrap().block_on(async {
                let api = Api::new(&url, "id:secret").unwrap();
                api.put_piece("a", 0, vec![0; length]).await
            });
            assert!(matches!(sent, Err(Failure::Offline(_))));
            assert!(began.elapsed() < Duration::from_secs(10));
        }
    }

    #[test]
    fn only_whole_pieces_are_sent_while_recording() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, data) = recording(false);
        let until = Instant::now() + Duration::from_secs(3);
        upload(dir.path(), target(&url), || Instant::now() > until, |_| {}).unwrap();
        let [first, second] = ids(dir.path());
        let sent = received(&server, &first);
        assert!(sent == without_length(data[0].clone())[..PIECE as usize * 2]);
        assert!(received(&server, &second).is_empty());
        assert!(server.lock().unwrap().ended.is_empty());

        write_manifest(dir.path(), true);
        upload(dir.path(), None, || false, |_| {}).unwrap();
        assert_eq!(ids(dir.path()), [first.clone(), second]);
        assert!(received(&server, &first) == without_length(data[0].clone()));
        assert_eq!(server.lock().unwrap().ended.len(), 2);
    }

    #[test]
    fn pieces_the_disk_lost_are_kept() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, data) = recording(false);
        let until = Instant::now() + Duration::from_secs(3);
        upload(dir.path(), target(&url), || Instant::now() > until, |_| {}).unwrap();
        // A power cut took the second piece's end and what followed
        let file = dir.path().join("part-1").join(NAMES[0]);
        std::fs::write(&file, &data[0][..PIECE as usize + 500]).unwrap();
        write_manifest(dir.path(), true);
        upload(dir.path(), None, || false, |_| {}).unwrap();
        let [first, _] = ids(dir.path());
        assert_eq!(received(&server, &first).len(), PIECE as usize * 2);
        assert_eq!(server.lock().unwrap().ended[&first]["pieceCount"], 2);
    }

    #[test]
    fn a_refused_track_is_reported_and_the_others_still_sent() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(false);
        upload(
            dir.path(),
            target(&url),
            || !server.lock().unwrap().registered.is_empty(),
            |_| {},
        )
        .unwrap();
        let [first, second] = ids(dir.path());
        server.lock().unwrap().refuse = Some(second.clone());
        write_manifest(dir.path(), true);
        for _ in 0..2 {
            let error = upload(dir.path(), None, || false, |_| {}).unwrap_err();
            assert!(error
                .to_string()
                .contains("02+03.flac: This recording was closed"));
        }
        let server = server.lock().unwrap();
        assert!(server.ended.contains_key(&first) && !server.ended.contains_key(&second));
    }

    #[test]
    fn a_missing_file_is_reported_and_the_others_still_sent() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(true);
        std::fs::remove_file(dir.path().join("part-1").join(NAMES[0])).unwrap();
        let error = upload(dir.path(), target(&url), || false, |_| {}).unwrap_err();
        assert!(error.to_string().contains("01-Vocals.flac: Can't read"));
        let [_, second] = ids(dir.path());
        assert!(server.lock().unwrap().ended.contains_key(&second));
    }

    #[test]
    fn a_track_in_trouble_doesnt_hold_up_the_others() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(false);
        let registered = || server.lock().unwrap().registered.len() == 2;
        upload(dir.path(), target(&url), registered, |_| {}).unwrap();
        let [first, second] = ids(dir.path());
        server.lock().unwrap().broken = Some(second.clone());
        write_manifest(dir.path(), true);

        let until = Instant::now() + Duration::from_secs(20);
        let first_ended =
            || server.lock().unwrap().ended.contains_key(&first) || Instant::now() > until;
        upload(dir.path(), None, first_ended, |_| {}).unwrap();
        assert!(server.lock().unwrap().ended.contains_key(&first));

        server.lock().unwrap().broken = None;
        upload(dir.path(), None, || false, |_| {}).unwrap();
        assert!(server.lock().unwrap().ended.contains_key(&second));
    }

    #[test]
    fn a_track_the_server_forgot_is_sent_again() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, data) = recording(false);
        let until = Instant::now() + Duration::from_secs(3);
        let finish = || {
            let late = Instant::now() > until;
            let mut server = server.lock().unwrap();
            if late && server.registered.len() == 2 {
                server.pieces.clear();
                let ids = ids(dir.path());
                server.forgotten.extend(ids);
                write_manifest(dir.path(), true);
            }
            false
        };
        upload(dir.path(), target(&url), finish, |_| {}).unwrap();
        for (id, data) in ids(dir.path()).iter().zip(data) {
            assert!(received(&server, id) == without_length(data));
        }
    }

    #[test]
    fn older_recordings_get_the_devices_new_secret() {
        let out = tempfile::tempdir().unwrap();
        let older = |name: &str, credential: &str| {
            let dir = out.path().join(name);
            std::fs::create_dir(&dir).unwrap();
            let target = Target {
                credential: credential.into(),
                ..target("http://a").unwrap()
            };
            open_state(&dir, Some(target)).unwrap();
            dir
        };
        let same = older("same", "mixer:old");
        let other = older("other", "webcam:old");
        std::fs::create_dir(out.path().join("never-sent")).unwrap();
        let now = Target {
            credential: "mixer:new".into(),
            ..target("http://a").unwrap()
        };
        renew_credential(out.path(), &now).unwrap();
        let secret = |dir: &Path| open_state(dir, None).unwrap().target.credential;
        assert_eq!(secret(&same), "mixer:new");
        assert_eq!(secret(&other), "webcam:old");
        assert!(!out.path().join("never-sent").join(STATE).exists());
    }

    #[test]
    fn only_what_was_sent_is_deleted() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(true);
        upload(dir.path(), target(&url), || false, |_| {}).unwrap();
        clean_up(dir.path()).unwrap();
        assert!(!dir.path().exists());

        let (dir, _) = recording(false);
        let registered = || server.lock().unwrap().registered.len() == 4;
        upload(dir.path(), target(&url), registered, |_| {}).unwrap();
        clean_up(dir.path()).unwrap();
        server.lock().unwrap().refuse = Some(ids(dir.path())[1].clone());
        write_manifest(dir.path(), true);
        upload(dir.path(), None, || false, |_| {}).unwrap_err();
        clean_up(dir.path()).unwrap();
        let part = dir.path().join("part-1");
        assert!(!part.join(NAMES[0]).exists() && part.join(NAMES[1]).exists());
        assert!(dir.path().join("recording.json").exists());
    }

    #[test]
    fn one_damaged_file_doesnt_cost_the_others() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(false);
        let good = dir.path().join("part-1").join(NAMES[0]);
        for name in NAMES {
            std::fs::remove_file(dir.path().join("part-1").join(name)).unwrap();
        }
        let mut file = flac::FlacWriter::create(&good, 48_000, 24, 1).unwrap();
        for i in 0..48_000 {
            file.push([i % 1000].into_iter()).unwrap();
        }
        file.finish().unwrap();
        let audio = std::fs::read(&good).unwrap();
        // A power cut left only zeros in the other
        let bad = dir.path().join("part-1").join(NAMES[1]);
        drop(flac::FlacWriter::create(&bad, 48_000, 24, 2).unwrap());
        let mut zeros = std::fs::read(&bad).unwrap();
        zeros.resize(5000, 0);
        std::fs::write(&bad, zeros).unwrap();
        let manifest = dir.path().join("recording.json");
        let text = std::fs::read_to_string(&manifest).unwrap();
        let ended = format!(
            "\"endedAt\":{}",
            session::read(dir.path()).unwrap().parts[0]
                .ended_at
                .unwrap()
        );
        std::fs::write(&manifest, text.replace(&ended, "\"endedAt\":null")).unwrap();

        let out = tempfile::tempdir().unwrap();
        let moved = out.path().join("rec");
        std::fs::rename(dir.path(), &moved).unwrap();
        assert_eq!(session::recover(out.path()).unwrap().len(), 1);
        assert!(session::read(&moved).unwrap().parts[0].frames > 40_000);
        let error = upload(&moved, target(&url), || false, |_| {}).unwrap_err();
        assert!(error.to_string().contains("The audio was lost"));
        let [first, _] = ids(&moved);
        assert!(received(&server, &first) == without_length(audio));
    }

    #[test]
    fn audio_that_was_never_sent_isnt_deleted() {
        let server = Arc::new(Mutex::new(Server::default()));
        let url = serve(server.clone());
        let (dir, _) = recording(true);
        let manifest = dir.path().join("recording.json");
        let mut text: Value = serde_json::from_slice(&std::fs::read(&manifest).unwrap()).unwrap();
        text["parts"][0]["frames"] = json!(0);
        std::fs::write(&manifest, text.to_string()).unwrap();
        upload(dir.path(), target(&url), || false, |_| {}).unwrap();
        assert!(!clean_up(dir.path()).unwrap());
        for name in NAMES {
            assert!(dir.path().join("part-1").join(name).exists());
        }
    }

    #[test]
    fn names_are_as_long_as_the_server_counts() {
        assert_eq!(shorten("Vocals"), "Vocals");
        assert_eq!(shorten(&"é".repeat(120)).chars().count(), 100);
        assert_eq!(shorten(&"🎤".repeat(60)).chars().count(), 50);
    }

    #[test]
    fn a_recording_belongs_to_one_take() {
        let (dir, _) = recording(true);
        assert!(open_state(dir.path(), None).is_err());
        open_state(dir.path(), target("http://a")).unwrap();
        assert!(open_state(dir.path(), target("http://b")).is_err());
        open_state(dir.path(), target("http://a")).unwrap();
    }

    #[test]
    fn clearing_the_length_undoes_finishing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.flac");
        let mut file = flac::FlacWriter::create(&path, 96_000, 24, 2).unwrap();
        let before = std::fs::read(&path).unwrap();
        for i in 0..5000 {
            file.push([i, -i].into_iter()).unwrap();
        }
        file.finish().unwrap();
        let after = std::fs::read(&path).unwrap();
        assert_ne!(before[..], after[..before.len()]);
        assert_eq!(before[..], without_length(after)[..before.len()]);
    }
}
