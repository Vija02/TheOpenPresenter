# top-studio-helper

Native pieces of TheOpenPresenter Studio that Electron and Node can't do by
themselves. Ships next to `top-runtime-manager` as a sidecar, but has nothing
to do with installing or running the server runtime.

- **Remote access over iroh.** A dumbpipe-compatible tunnel (ALPN
  `DUMBPIPEV0`) to the local server, so the cloud, or the `dumbpipe` CLI, can
  reach it without port forwarding. The identity lives at
  `<root>/data/iroh_secret_key`, so the endpoint ID survives restarts.
- **Joining another install.** The other half: dial a host by ticket or bare
  endpoint ID and serve its app on a local port. One QUIC connection carries
  a stream per TCP connection, and a dropped connection is dialed again on
  the next request. Needs no runtime on the joining machine.
- **Finding hosts on the network.** mDNS (`_theopenpresenter._udp`),
  advertised only while hosting. Each peer found is asked for its name and
  server port over a small info protocol (ALPN `top/info/0`) and listed only
  if it answers. Joining without a port uses the host's port.
- **Multitrack recording.** Every channel of an audio interface to its own
  FLAC file, which browsers can't do: they stop at stereo.
- **`grab-input`.** `EVIOCGRAB` on an evdev device passed as fd 3 (Linux), so
  clicker presses go only to the app.

## Two ways to run it

**As a sidecar.** With stdin on a pipe it speaks newline-delimited JSON, the
same shape as the runtime manager. Studio starts it on first use.

```
> {"id":1,"cmd":"remote_start"}
< {"id":1,"ok":true,"result":{"enabled":true,"node_id":"…","ticket":"endpoint…"}}
> {"id":2,"cmd":"remote_status"}
> {"id":3,"cmd":"remote_connect","peer":"<ticket or endpoint id>","port":3000}
< {"id":3,"ok":true,"result":{"peer":"…","local_url":"http://localhost:3000","connected":true}}
> {"id":4,"cmd":"remote_disconnect"}
> {"id":5,"cmd":"discover_start"}
< {"id":5,"ok":true,"result":{"hosts":[]}}
< {"event":"host_discovered","host":{"id":"…","name":"Main hall","port":6678}}
< {"event":"host_expired","id":"…"}
> {"cmd":"shutdown"}
```

Closing stdin stops the tunnel and exits.

**As a CLI.**

```sh
top-runtime-manager start        # in one terminal
top-studio-helper remote start          # in another; prints a ticket, Ctrl-C stops

top-studio-helper remote discover                 # on the joining machine: lists hosts
top-studio-helper remote connect <ticket or id>   # then join one
```

`--root` must match the runtime manager's (both default to the same place).
With `start`, `--port` forwards to a fixed port instead of the runtime's. With
`connect`, it's the local port to serve on if it's free.

Both roles share one iroh endpoint and identity. Incoming connections are
refused unless hosting is on.

## Recording audio

```sh
top-studio-helper audio devices
top-studio-helper audio monitor --device XR18   # levels as JSON, for Studio
top-studio-helper audio record --device XR18 --channels "1=Vocals,2-16,17+18=Main"
```

To send it to a project while it records, start the project's recording, then
add `--server` and `--code`. The code is what follows `#` in the project's
camera link, and works for a day:

```sh
top-studio-helper audio record --device XR18 --server https://example.com --code CODE
top-studio-helper audio upload recordings/2026-12-20T100000Z   # carry on later
```

Studio's auto record adds the device itself and passes its credential in
`TOP_CAPTURE_CREDENTIAL` instead of `--code`. With `--json` it reads events
as JSON lines, and a recording or upload stops when stdin closes; a recording
then leaves the rest to `audio upload`.

Each recording is a folder with `recording.json` and a `part-N` folder of FLAC
files. All files in a part start at the same sample and are the same length.

- **Lost audio becomes silence** of the same length, in the same place
  (`audio/clock.rs`). Losses under 10 ms can't be told from timing jitter.
- **`recording.json` says why**: `bufferFull` is this computer or its disk,
  `device` is the device, cable or driver. `bufferPeakPercent` shows how close
  it came to losing audio: about 10 is normal, 100 loses some.
- **`startedAt` allows for the driver's delay**, to line up with video.
- **An unplugged device** ends the part. When it's back, the next one starts.
- **After a crash**, `audio recover` or the next `audio record` with the same
  `--out` finishes the files. About the last second is lost, or up to 10 after
  a power cut. Files may then differ in length; `frames` is the shortest.

- **Uploading** (`audio/upload.rs`) uses the cameras' endpoints, one track per
  file, in 2 MB pieces. It never holds up the recording, and keeps trying while
  the server is away. It slows down when the connection is busy
  (`audio/pace.rs`). `upload.json` remembers what each file is on the server,
  and the device's secret. A file is deleted once the server has all of it.

Windows needs the mixer's ASIO driver and a build with `--features asio`, which
needs LLVM and Steinberg's SDK 2.3.4 unzipped, with `CPAL_ASIO_DIR` set to its
folder (2.3.5 doesn't build; see `.github/workflows/studio.yml`). Without it,
Windows usually offers only some of the channels.

## How it finds the server

It reads the server's port from the runtime manager's lock file
(`<root>/runtime.lock`) on every incoming connection. A runtime that crashes
and comes back on another port keeps working through the same tunnel and
ticket. The helper also records its ticket in that lock, so a second app
sharing the runtime shows the same ticket instead of opening another tunnel.

## Development

```sh
cargo test --all-targets
cargo run --example tunnel_probe -- <ticket>   # HTTP GET through a tunnel
```

Licensed under AGPL-3.0, like the rest of the repository.
