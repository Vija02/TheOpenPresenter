import Foundation
import WebRTC
import os

private let log = Logger(subsystem: "com.theopenpresenter.broadcast", category: "session")

// Written by the app: lib/screenShare.ts
struct ScreenShareConfig: Decodable {
  struct IceServer: Decodable {
    let urls: [String]
    let username: String?
    let credential: String?

    enum CodingKeys: String, CodingKey { case urls, username, credential }

    init(from decoder: Decoder) throws {
      let c = try decoder.container(keyedBy: CodingKeys.self)
      if let list = try? c.decode([String].self, forKey: .urls) {
        urls = list
      } else {
        urls = [try c.decode(String.self, forKey: .urls)]
      }
      username = try c.decodeIfPresent(String.self, forKey: .username)
      credential = try c.decodeIfPresent(String.self, forKey: .credential)
    }
  }

  let serverUrl: String
  let pluginId: String
  let sessionId: String
  let token: String
  let iceServers: [IceServer]

  // Read once, so a later broadcast from Control Center can't reuse it
  static func take() -> ScreenShareConfig? {
    let extensionId = Bundle.main.bundleIdentifier ?? ""
    let appId =
      extensionId.hasSuffix(".broadcast")
      ? String(extensionId.dropLast(".broadcast".count)) : extensionId
    guard
      let container = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: "group.\(appId)")
    else { return nil }
    let url = container.appendingPathComponent("screen-share.json")
    defer { try? FileManager.default.removeItem(at: url) }
    guard let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(ScreenShareConfig.self, from: data)
  }
}

// Shapes match plugins/screen-share/view/signaling.ts
private struct Sdp: Codable {
  let type: String
  let sdp: String?
}

private struct Candidate: Codable {
  let candidate: String?
  let sdpMid: String?
  let sdpMLineIndex: Int32?

  var key: String {
    "\(sdpMid ?? "")|\(sdpMLineIndex.map(String.init) ?? "")|\(candidate ?? "")"
  }
}

private struct PeerSignal: Encodable {
  var offer: Sdp?
  var candidates: [Candidate] = []
}

private struct SenderSignal: Encodable {
  let role = "sender"
  let sessionId: String
  let peers: [String: PeerSignal]
}

private struct Request: Encodable {
  let pluginId: String
  let sessionId: String
  let token: String
  var signal: SenderSignal?
  var stop: Bool?
}

private struct Response: Decodable {
  struct Viewer: Decodable {
    let userId: String
    let answer: Sdp?
    let candidates: [Candidate]
  }
  let active: Bool
  let viewers: [Viewer]?
}

private final class Peer: NSObject, RTCPeerConnectionDelegate {
  var pc: RTCPeerConnection!
  var signal = PeerSignal()
  var hasAnswer = false
  var addedCandidates = Set<String>()
  var onCandidate: ((Candidate) -> Void)?

  func peerConnection(_ pc: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
    onCandidate?(
      Candidate(
        candidate: candidate.sdp, sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex))
  }

  func peerConnection(_ pc: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
  func peerConnection(_ pc: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
  func peerConnection(_ pc: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
  func peerConnectionShouldNegotiate(_ pc: RTCPeerConnection) {}
  func peerConnection(_ pc: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
  func peerConnection(_ pc: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
  func peerConnection(_ pc: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
  func peerConnection(_ pc: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}

// Mirrors useScreenShareSender, signaling by polling the server
final class ScreenShareSession {
  let source: RTCVideoSource

  private let config: ScreenShareConfig
  private let onEnd: (String) -> Void
  private let queue = DispatchQueue(label: "screen-share", autoreleaseFrequency: .workItem)
  private let factory: RTCPeerConnectionFactory
  private let track: RTCVideoTrack
  private let http: URLSession
  private var timer: DispatchSourceTimer?
  private var peers: [String: Peer] = [:]
  private var stopped = false
  private var inFlight = false
  private var pollAgain = false
  // Bumped on every signal change; the signal is only sent when it moved
  private var version = 1
  private var sentVersion = 0
  private var lastReached = Date()

  // The server drops the share after 10s without us (STALE_MS)
  private static let lostAfter: TimeInterval = 10

  init(config: ScreenShareConfig, onEnd: @escaping (String) -> Void) {
    self.config = config
    self.onEnd = onEnd
    RTCInitializeSSL()
    // Hardware H.264, to fit the 50 MB limit
    let encoders = RTCDefaultVideoEncoderFactory()
    encoders.preferredCodec = RTCVideoCodecInfo(name: kRTCVideoCodecH264Name)
    factory = RTCPeerConnectionFactory(
      encoderFactory: encoders, decoderFactory: RTCDefaultVideoDecoderFactory())
    source = factory.videoSource(forScreenCast: true)
    track = factory.videoTrack(with: source, trackId: "screen")
    let sessionConfig = URLSessionConfiguration.ephemeral
    sessionConfig.timeoutIntervalForRequest = 10
    http = URLSession(configuration: sessionConfig)
  }

  func start() {
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now(), repeating: 1)
    timer.setEventHandler { [weak self] in self?.poll() }
    timer.resume()
    self.timer = timer
  }

  func stop() {
    let wasRunning = queue.sync { () -> Bool in
      let running = !stopped
      shutDown()
      return running
    }
    guard wasRunning else { return }
    // The extension may be torn down right after, so wait briefly
    let done = DispatchSemaphore(value: 0)
    send(Request(pluginId: config.pluginId, sessionId: config.sessionId, token: config.token, stop: true)) { _ in
      done.signal()
    }
    _ = done.wait(timeout: .now() + 2)
  }

  private func shutDown() {
    stopped = true
    timer?.cancel()
    peers.values.forEach { $0.pc.close() }
    peers.removeAll()
  }

  private func end(_ message: String) {
    guard !stopped else { return }
    shutDown()
    DispatchQueue.main.async { self.onEnd(message) }
  }

  private func poll() {
    guard !stopped else { return }
    if inFlight {
      pollAgain = true
      return
    }
    inFlight = true

    let sending = version
    var request = Request(pluginId: config.pluginId, sessionId: config.sessionId, token: config.token)
    if sending != sentVersion {
      request.signal = SenderSignal(
        sessionId: config.sessionId, peers: peers.mapValues { $0.signal })
    }
    send(request) { [weak self] response in
      guard let self else { return }
      self.queue.async {
        self.inFlight = false
        guard !self.stopped else { return }
        if let response {
          self.lastReached = Date()
          if request.signal != nil { self.sentVersion = max(self.sentVersion, sending) }
          guard response.active else {
            self.end("Screen sharing stopped.")
            return
          }
          self.reconcile(response.viewers ?? [])
        } else if Date().timeIntervalSince(self.lastReached) > Self.lostAfter {
          self.end("Lost connection to the server.")
          return
        }
        if self.pollAgain || self.version != self.sentVersion {
          self.pollAgain = false
          self.poll()
        }
      }
    }
  }

  private func reconcile(_ viewers: [Response.Viewer]) {
    for viewer in viewers {
      let peer = peers[viewer.userId] ?? createPeer(viewer.userId)
      guard let peer else { continue }

      if let answer = viewer.answer, let sdp = answer.sdp, !peer.hasAnswer,
        peer.pc.signalingState == .haveLocalOffer
      {
        peer.hasAnswer = true
        log.notice("answer from \(viewer.userId, privacy: .public), codec \(Self.videoCodec(sdp), privacy: .public), \(footprintMB()) MB")
        peer.pc.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: sdp)) {
          [weak self] error in
          self?.queue.async {
            if error != nil {
              peer.hasAnswer = false
            } else {
              self?.addCandidates(peer, viewer.candidates)
            }
          }
        }
      }
      addCandidates(peer, viewer.candidates)
    }

    let ids = Set(viewers.map(\.userId))
    for (id, peer) in peers where !ids.contains(id) {
      peer.pc.close()
      peers.removeValue(forKey: id)
      version += 1
    }
  }

  private func createPeer(_ viewerId: String) -> Peer? {
    let rtcConfig = RTCConfiguration()
    rtcConfig.sdpSemantics = .unifiedPlan
    rtcConfig.iceServers = config.iceServers.map {
      RTCIceServer(urlStrings: $0.urls, username: $0.username, credential: $0.credential)
    }
    let peer = Peer()
    peer.onCandidate = { [weak self, weak peer] candidate in
      self?.queue.async {
        guard let self, let peer, self.peers[viewerId] === peer else { return }
        peer.signal.candidates.append(candidate)
        self.version += 1
        self.poll()
      }
    }
    guard
      let pc = factory.peerConnection(
        with: rtcConfig,
        constraints: RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil),
        delegate: peer)
    else { return nil }
    peer.pc = pc
    pc.add(track, streamIds: ["screen"])
    peers[viewerId] = peer
    log.notice("peer for \(viewerId, privacy: .public), \(footprintMB()) MB")

    let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
    pc.offer(for: constraints) { [weak self] offer, _ in
      guard let offer else { return }
      pc.setLocalDescription(offer) { error in
        guard error == nil else { return }
        self?.queue.async {
          guard let self, self.peers[viewerId] === peer else { return }
          peer.signal.offer = Sdp(type: "offer", sdp: offer.sdp)
          self.version += 1
          self.poll()
        }
      }
    }
    return peer
  }

  private static func videoCodec(_ sdp: String) -> String {
    let lines = sdp.components(separatedBy: "\r\n")
    guard let media = lines.first(where: { $0.hasPrefix("m=video") }),
      let payload = media.split(separator: " ").dropFirst(3).first,
      let rtpmap = lines.first(where: { $0.hasPrefix("a=rtpmap:\(payload) ") })
    else { return "?" }
    return String(rtpmap.split(separator: " ").last ?? "?")
  }

  private func addCandidates(_ peer: Peer, _ candidates: [Candidate]) {
    guard peer.pc.remoteDescription != nil else { return }
    for c in candidates {
      guard let sdp = c.candidate, !sdp.isEmpty, !peer.addedCandidates.contains(c.key) else {
        continue
      }
      peer.addedCandidates.insert(c.key)
      let key = c.key
      peer.pc.add(
        RTCIceCandidate(sdp: sdp, sdpMLineIndex: c.sdpMLineIndex ?? 0, sdpMid: c.sdpMid)
      ) { [weak self] error in
        guard error != nil else { return }
        self?.queue.async { peer.addedCandidates.remove(key) }
      }
    }
  }

  private func send(_ body: Request, completion: @escaping (Response?) -> Void) {
    guard let url = URL(string: "\(config.serverUrl)/plugin/screen-share/extension") else {
      completion(nil)
      return
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue("1", forHTTPHeaderField: "x-top-csrf-protection")
    request.httpBody = try? JSONEncoder().encode(body)
    http.dataTask(with: request) { data, response, _ in
      guard (response as? HTTPURLResponse)?.statusCode == 200, let data else {
        completion(nil)
        return
      }
      completion(try? JSONDecoder().decode(Response.self, from: data))
    }.resume()
  }
}
