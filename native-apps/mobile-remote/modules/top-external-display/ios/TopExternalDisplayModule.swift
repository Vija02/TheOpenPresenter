import AVFoundation
import ExpoModulesCore
import UIKit
import WebKit

// A TV on AirPlay mirroring (or a cable) is a second screen, so our own
// window on it replaces the mirror
public class TopExternalDisplayModule: Module {
  private var observers: [NSObjectProtocol] = []
  private var outputs: [String: ExternalOutput] = [:]

  public func definition() -> ModuleDefinition {
    Name("TopExternalDisplay")

    Events("onChange")

    OnCreate {
      DispatchQueue.main.async { self.startObserving() }
    }

    OnDestroy {
      DispatchQueue.main.async {
        self.observers.forEach { NotificationCenter.default.removeObserver($0) }
        self.observers = []
        self.closeAll()
      }
    }

    AsyncFunction("getDisplays") { () -> [[String: Any]] in
      return self.displayInfo()
    }.runOnQueue(.main)

    AsyncFunction("show") { (id: String, url: String, userAgent: String) -> Bool in
      guard let target = URL(string: url),
        let screen = TopExternalDisplayModule.externalScreens().first(where: {
          TopExternalDisplayModule.id(of: $0) == id
        })
      else {
        return false
      }
      if let output = self.outputs[id], output.screen === screen {
        output.load(target)
      } else {
        self.outputs[id]?.close()
        self.outputs[id] = ExternalOutput(screen: screen, userAgent: userAgent, url: target)
      }
      self.changed()
      return true
    }.runOnQueue(.main)

    // No id: all of them
    AsyncFunction("hide") { (id: String?) -> Bool in
      let had: Bool
      if let id {
        had = self.outputs[id] != nil
        self.outputs.removeValue(forKey: id)?.close()
      } else {
        had = !self.outputs.isEmpty
        self.closeAll()
      }
      if had { self.changed() }
      return had
    }.runOnQueue(.main)
  }

  private func closeAll() {
    outputs.values.forEach { $0.close() }
    outputs = [:]
  }

  private func startObserving() {
    let center = NotificationCenter.default
    let names: [Notification.Name] = [
      UIScreen.didConnectNotification,
      UIScreen.modeDidChangeNotification,
      // Only sent if the app ever uses scenes
      UIScene.willConnectNotification,
      UIScene.didDisconnectNotification,
      // The TV's name comes from the audio route, which can arrive later
      AVAudioSession.routeChangeNotification,
    ]
    observers = names.map { name in
      center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        self?.changed()
      }
    }
    observers.append(
      center.addObserver(forName: UIScreen.didDisconnectNotification, object: nil, queue: .main) {
        [weak self] note in
        guard let self else { return }
        if let screen = note.object as? UIScreen {
          self.outputs.removeValue(forKey: TopExternalDisplayModule.id(of: screen))?.close()
        }
        self.changed()
      })
  }

  private func changed() {
    outputs.values.forEach { $0.fitScreen() }
    sendEvent("onChange", ["displays": displayInfo()])
  }

  private static func externalScreens() -> [UIScreen] {
    // The first one is always the phone's own
    return Array(UIScreen.screens.dropFirst())
  }

  // Screens have no id of their own; the object lives as long as the connection
  private static func id(of screen: UIScreen) -> String {
    return String(ObjectIdentifier(screen).hashValue)
  }

  private func displayInfo() -> [[String: Any]] {
    let route = AVAudioSession.sharedInstance().currentRoute.outputs
    let airPlay = route.first { $0.portType == .airPlay }
    let cable = route.first { $0.portType == .HDMI }
    return TopExternalDisplayModule.externalScreens().map { screen in
      let id = TopExternalDisplayModule.id(of: screen)
      let size = screen.currentMode?.size ?? screen.nativeBounds.size
      return [
        "id": id,
        "name": airPlay?.portName ?? cable?.portName ?? "",
        "kind": airPlay != nil ? "airplay" : "cable",
        "width": Int(size.width),
        "height": Int(size.height),
        "showing": outputs[id]?.screen === screen,
      ]
    }
  }
}

private final class ExternalOutput: NSObject, WKNavigationDelegate {
  let screen: UIScreen
  private let window: UIWindow
  private let webView: WKWebView
  private var url: URL
  private var retry: DispatchWorkItem?

  init(screen: UIScreen, userAgent: String, url: URL) {
    self.screen = screen
    self.url = url

    let win: UIWindow
    if let scene = UIApplication.shared.connectedScenes
      .compactMap({ $0 as? UIWindowScene })
      .first(where: { $0.screen === screen })
    {
      win = UIWindow(windowScene: scene)
      win.frame = scene.coordinateSpace.bounds
    } else {
      win = UIWindow(frame: screen.bounds)
      win.screen = screen
    }

    let config = WKWebViewConfiguration()
    // Same store as the remote, so it's signed in
    config.websiteDataStore = .default()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.applicationNameForUserAgent = userAgent

    let web = WKWebView(frame: win.bounds, configuration: config)
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    web.isOpaque = false
    web.backgroundColor = .black
    web.scrollView.backgroundColor = .black
    web.scrollView.isScrollEnabled = false
    web.scrollView.contentInsetAdjustmentBehavior = .never

    let root = UIViewController()
    root.view.backgroundColor = .black
    win.rootViewController = root
    web.frame = root.view.bounds
    root.view.addSubview(web)
    win.isHidden = false

    window = win
    webView = web
    super.init()
    webView.navigationDelegate = self
    load(url, force: true)
  }

  func load(_ next: URL, force: Bool = false) {
    if !force && next == url { return }
    url = next
    retry?.cancel()
    // Like the remote's sharedCookiesEnabled: the session may only be in the app's store
    let cookies = HTTPCookieStorage.shared.cookies(for: next) ?? []
    let store = webView.configuration.websiteDataStore.httpCookieStore
    let group = DispatchGroup()
    for cookie in cookies {
      group.enter()
      store.setCookie(cookie) { group.leave() }
    }
    group.notify(queue: .main) { [weak self] in
      guard let self, self.url == next else { return }
      self.webView.load(URLRequest(url: next))
    }
  }

  // The TV can switch resolution while connected
  func fitScreen() {
    if window.windowScene == nil { window.frame = screen.bounds }
  }

  func close() {
    retry?.cancel()
    webView.navigationDelegate = nil
    webView.stopLoading()
    webView.removeFromSuperview()
    window.isHidden = true
    window.rootViewController = nil
  }

  private func scheduleRetry() {
    retry?.cancel()
    let work = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.load(self.url, force: true)
    }
    retry = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: work)
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    if (error as NSError).code == NSURLErrorCancelled { return }
    scheduleRetry()
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    load(url, force: true)
  }
}
