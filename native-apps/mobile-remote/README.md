# TheOpenPresenter (phone app)

Android and iOS app for controlling presentations from a phone. It's a native shell around the web remote: sign in once, pick a project, and the remote opens just like on the website. Nothing is rendered natively.

## What it does

1. **Sign in** (`app/login.tsx`)

   - **Email and password**: calls the `login` GraphQL mutation with `persist-session: 1` and `x-top-csrf-protection: 1`. The session cookie then lasts 400 days and renews whenever it's used.
   - **Sign in with browser**: for Google/GitHub, or if you're already signed in on the website. It reuses the "Login with phone" QR flow:

     1. The app waits on `/qr-auth/request`.
     2. The browser opens `/qr-auth/auth?id=…`, which approves it after signing in.
     3. The app swaps the token for its own session at `/qr-auth/login`.
     4. `/native-app/return` sends the browser back to the app.

     This needs Redis on the server.

2. **Stays signed in** (`lib/session.ts`). The session lives in the platform cookie store, so the WebView shares it, and a copy is kept in the keychain/keystore. If the OS clears the cookies, the copy is put back on launch. The app only signs out when you tap Sign out or the server rejects the session.
3. **Projects** (`app/projects.tsx`)
   - "Coming up" first (soonest first), then past and undated projects.
   - Category filter (remembered per org), pull to refresh, and an org switcher.
   - Remembers your last org, and shows a "Continue" card for the last project you opened.
4. **Remote** (`app/remote/[org]/[project].tsx`): a WebView of `/app/:org/:project`.
   - Links back to the dashboard (`/o/...`) return to the native list.
   - `/login` means the session ended, so the app goes to sign-in.
   - Links to other sites open in the system browser.
   - New-tab links to our own server (eg. Watch a recording) open over the remote in `app/page.tsx`, which shares its sign-in. Links there to other sites go to the browser.
   - Android back closes things in the remote first, then leaves.
   - Keeps the screen on while open (toggle in Settings).
   - Sets `window.__TOP_NATIVE_APP__ = { platform, version }` so the web can adapt later.
   - **Screen share**: WebViews can't capture the screen, so the screen-share plugin asks the app to do it (`lib/screenShare.ts`). The app captures with `react-native-webrtc` and runs the peer connections natively, and the page still handles signaling.
     - Android: `plugins/withScreenShare.js` sets up the foreground service Android needs. Replies to the page go through `modules/top-webview`, because `injectJavaScript` waits while the app is in the background, and sharing often puts it there.
     - iOS: iOS suspends the app in the background, so the Broadcast Upload Extension in `targets/broadcast` (added by `@bacons/apple-targets`) runs WebRTC itself. The app writes the server address and a share token to the App Group `group.<bundle id>` and shows the system broadcast picker. The extension then signals through the server (`plugins/screen-share/src/extensionShare.ts`).
   - **Show on a TV (AirPlay)**: when the phone mirrors to a TV, iOS treats the TV as a second screen. The app puts its own full-screen web view there (`modules/top-external-display`), so the TV shows the presentation and the phone keeps the remote.
     - Starting it: there's no API to start AirPlay mirroring. The user picks the TV under Control Centre → Screen Mirroring. On Android, any second display works (eg. USB-C to HDMI). Chromecast screen casting only mirrors, so it doesn't count.
     - What it shows: `/render/:org/:project?renderer=<output>&tv=<TV name>`, on the same server as the remote (cloud or Studio), with the remote's search params. It's the main output when the TV connects. The `tv` param makes the render page report itself as a TV, so every remote lists it under that output.
     - Choosing: the web remote's Present dialog has an "On a TV" section (`apps/remote/.../PresentButton/nativeDisplay.ts`). The page posts `{ type: "top-external-display", action: "show", outputId }` or `action: "stop"`. "Stop" sends the TV back to mirroring the phone. The app sends the state back as `window.__TOP_EXTERNAL_DISPLAY__`, with a `top-external-display` event.
     - The screen stays on while the TV shows it, since locking the phone ends AirPlay. iOS only shows our view while the app is open. In the background the TV mirrors the phone again. Android keeps it showing.
     - The window closes when you leave the remote or the TV disconnects.
     - The native module handles several screens, each by its own id. The app only uses the first for now, so showing more than one TV later is a JS change that can ship as an update.
   - **Cast to a Chromecast** (`lib/cast.ts`): Present → On a TV → "Cast to a TV" opens the phone's Cast picker. The Chromecast opens our receiver page, `/cast/receiver` (`backend/server/src/middleware/installCastReceiver.ts`), which shows the render page by itself. Casting keeps going when the phone locks or leaves the remote, until it's stopped.
     - Signing in: the app sends the receiver a `/qr-auth/handoff` token once per cast, which the TV swaps for its own session (needs Redis).
     - Only for the default server, since the receiver page has one fixed address. Studio projects cast through the cloud copy.
     - Receiver ID `933BCAA7`, set in `app.config.js` (see "Google Cast" below).
5. **Recordings** (`app/recordings.tsx`): a full-screen WebView of `/o/:org/recordings`, opened from Settings or from a recording link in the remote. The web page drops its own navigation in the app (`isMobileApp()` in `packages/lib`).
   - The page draws its own header and posts `top-header-ready`. The native one only shows until then, on errors, and on other pages or older servers. `top-close` leaves the screen.
   - "Open project" opens the native remote.
   - Settings only shows it when the org has experimental features on, like the website.
6. **Server** (`app/server.tsx`): defaults to `https://theopenpresenter.com`; self-hosters can enter their own address.

Ready for "auto open based on a setting" later: `lib/projects.ts` already stores the last org and project. `app/index.tsx` is where a launch-time redirect would go.

## Running locally

```sh
npm install                      # also applies patches/ (see below)

# Point the app at a local server. Put this in .env.local (gitignored):
#   EXPO_PUBLIC_DEFAULT_SERVER_URL=http://localhost:7678

# Android emulator: make localhost on the phone reach this machine
adb reverse tcp:7678 tcp:7678
adb reverse tcp:8081 tcp:8081

npx expo run:android             # first time, or after native changes
npx expo start --dev-client      # afterwards, just the bundler
```

Use `adb reverse` with `localhost`, not `10.0.2.2`. The server only accepts the session cookie when the page's origin matches `ROOT_URL`.

The server must have Redis (`REDIS_URL`) for "Sign in with browser".

## Building with EAS

App identity: `com.theopenpresenter.mobile` (Android package and iOS bundle ID), scheme `theopenpresenter-mobile`, EAS owner `vija02`.

```sh
eas login
eas init                                          # creates the EAS project, writes projectId into app.json
eas build --profile development --platform all    # dev client
eas build --profile preview --platform android    # installable APK for testing
eas build --profile production --platform all     # store builds
```

## iroh (joining Studio directly)

`modules/top-iroh` is a local Expo module that wraps Studio's own tunnel code (`native-apps/studio-helper`), so the phone joins a Studio host exactly like another Studio does:

- **Join**: connect by ticket or endpoint ID. The host is then served on the phone at `http://localhost:<port>`, ready for the WebView.
- **Find nearby**: list Studio hosts on the same network over mDNS.

The phone never hosts. The JS API is `modules/top-iroh/index.ts`.

**Direct to Studio, with the cloud as backup** (`lib/direct.ts`, `components/RemoteView.tsx`): when a cloud project is also open on a Studio connected to the cloud, the remote talks to that Studio over iroh instead of through the cloud. The user never sees which path is used.

- **Finding it**: the cloud already lists each org's active Studios and their open projects (`organizationActiveDevices`). The app joins that Studio and asks its GraphQL which local project is the copy of this cloud project (`cloudProjectId`). Studio signs the phone in itself (auto-login).
- **Opening**: a direct path gets a 1.5 s head start. Otherwise the cloud opens straight away, and the app keeps looking in the background.
- **Switching**: the other copy loads in a hidden WebView, at the same scene. It's swapped in once the remote has drawn itself, so there's no reload. Studio keeps both copies in sync, so they show the same thing.
  - **Direct → cloud**: when two health checks in a row fail, about 4 s apart, or right away when the tunnel drops.
  - **Cloud → direct**: checked every 20 s and on returning to the app, but not within 30 s of falling back. In dev builds, `theopenpresenter-mobile://dev-iroh` opens a test screen.

How it's built:

- **Rust code**: `modules/top-iroh/rust`, with a JSON-in/JSON-out bridge plus JNI entry points (Android) and C entry points (iOS).
- **Android**: Gradle compiles it with `cargo ndk` before each build, only for the CPU types being built. Needs Rust and `cargo-ndk`: run `bash modules/top-iroh/scripts/setup-rust.sh android` once.
- **iOS**: `npm run build:iroh:ios` builds `ios/TopIrohFFI.xcframework`, on a Mac only. Run it before `pod install` / `expo run:ios`.
- **EAS**: the `eas-build-pre-install` script installs Rust, and on iOS also builds the framework. This adds several minutes to each build.

Platform notes:

- **Android**: holds a multicast lock while searching, since Android drops mDNS packets otherwise. Hard links aren't allowed in app storage, so the app writes its own iroh key (see `ensure_secret_key`).
- **iOS**: joining by ID works as is, after the user allows "Local Network". "Find nearby" sends raw multicast, which Apple only allows with the `com.apple.developer.networking.multicast` entitlement. You request that from Apple, and add it to the app once granted. Until then, discovery finds nothing on iOS.

## Links that open the app

These `https://theopenpresenter.com` links open the app when it's installed, for example from a QR code scanned with the phone's own camera:

| Link                              | Where it comes from                                                      | In the app                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `/app/:org/:project`              | Share and present QR codes                                               | The project's remote (`app/app/…`)                                                                                             |
| `/o/:org/screens/:screen/control` | The QR code on a screen                                                  | That screen's control page, then into the remote (`app/o/…`)                                                                   |
| `/open/...`                       | App-only actions, e.g. `/open/join?peer=<ticket or id>` to join a Studio | `app/open/[...path].tsx`. For now it only opens the iroh test screen in dev builds; the real join screen can ship as an update |

If the app is set to a different server, these links open in the browser instead.

- **App config**: `app.json` has `associatedDomains` (iOS) and an Android intent filter with `autoVerify`. The intent filter lists exactly these three link shapes. Changing the domain or Android's list needs a new build. The iOS list is served by the server, so keep the two in step.
- **Server**: the site must serve the two verification files. `backend/server/src/middleware/installNativeAppLinks.ts` serves them once these are set in production:
  - `NATIVE_APP_IOS_TEAM_ID`: your Apple team ID.
  - `NATIVE_APP_ANDROID_CERT_SHA256`: the signing certificate fingerprints. The EAS one is on expo.dev, under the project's Credentials. With Play App Signing, also add Google's, from the Play Console's "App signing" page.
- **When the app isn't installed**: `/open/...` shows a short "open this on your phone" page.
- **Custom scheme**: `theopenpresenter-mobile://open/join?peer=…` works too, but some Android camera apps won't offer to open it.

## Google Cast

1. Register at the [Google Cast SDK Developer Console](https://cast.google.com/publish) ($5 once). Add a **Custom Receiver** with the URL `https://theopenpresenter.com/cast/receiver`. Its Application ID, `933BCAA7`, is the default in `app.config.js`. Changing it needs a new build.
2. Until it's published, only devices added under **Cast Receiver Devices** (by serial number) can run it. A new device takes about 15 minutes to work.
3. To test against a dev server, register a second receiver with `http://<your IP>:<port>/cast/receiver`, where the IP matches `ROOT_URL`, and build with `CAST_RECEIVER_APP_ID` set to its ID.

Android's Cast SDK is pinned to 22.3.1 in `app.config.js`: 23+ needs compileSdk 37.

## Analytics

PostHog (`lib/analytics.ts`), off unless `EXPO_PUBLIC_ANALYTICS_KEY` is set at build or update time (`EXPO_PUBLIC_ANALYTICS_HOST` defaults to `https://eu.i.posthog.com`). It's also off in dev builds.

- Sends screens (as route patterns like `/remote/[org]/[project]`), taps, app open/background, JS errors, `user_logged_in` and `project_created`.
- Identifies with the same user id as the website, and groups by organization, so web and app activity land on one person.
- Only sends while the app uses the default server. Switching to a self-hosted server opts out.
- The remote inside the WebView is the website, so it reports through the server's own analytics, not this.

## Over-the-air updates

`expo-updates` is set up with EAS Update (channels: development, preview, production). `runtimeVersion` uses the `fingerprint` policy, which includes the Rust sources (`fingerprint.config.js`). An update only reaches builds with the same native code, so a native change needs a new store build.

The app version isn't part of the fingerprint. Bump the patch for an update (1.3.0 to 1.3.1) and the minor for a store build (1.4.0), in `app.json` and `package.json`.

```sh
eas update --channel production --message "…"
```

## Notes

- `patches/@react-native+gradle-plugin+*.patch` bumps the foojay Gradle plugin to 1.0.0. The version React Native 0.83 ships with fails on Gradle 9 (`JvmVendorSpec IBM_SEMERU`).
- iOS allows plain-HTTP servers (`NSAllowsArbitraryLoads`) for self-hosted setups. Apple may ask about this at review.
- Sign-ins that providers won't run in a WebView (Google Slides and Canva in the slides plugin, Planning Center) ask the app to open the system browser with a `top-open-browser` message. The page gets `browserReturnUrl` in `window.__TOP_NATIVE_APP__` to send the browser back through, and a `top-browser-closed` event when it closes.
