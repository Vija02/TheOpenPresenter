import ExpoModulesCore

public class TopIrohModule: Module {
  private var initialized = false
  private let lock = NSLock()
  // So a quick stop then start never leaves two event threads running
  private let eventLock = NSLock()
  private var eventGeneration = 0

  public func definition() -> ModuleDefinition {
    Name("TopIroh")

    Events("onEvent")

    Function("isAvailable") { true }

    // Blocks until iroh answers, so it runs off the main thread
    AsyncFunction("call") { (request: String) throws -> String in
      self.lock.lock()
      defer { self.lock.unlock() }
      try self.ensureInit()
      return Self.rawCall(request)
    }

    OnStartObserving {
      self.startEvents()
    }

    OnStopObserving {
      self.stopEvents()
    }

    OnDestroy {
      self.stopEvents()
    }
  }

  private func ensureInit() throws {
    if initialized { return }
    let support = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let dir = support.appendingPathComponent("iroh", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)

    let request = try JSONSerialization.data(withJSONObject: ["cmd": "init", "data_dir": dir.path])
    let reply = Self.rawCall(String(decoding: request, as: UTF8.self))
    guard
      let data = reply.data(using: .utf8),
      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      json["ok"] as? Bool == true
    else {
      throw Exception(name: "ERR_INIT", description: "Couldn't start")
    }
    initialized = true
  }

  private static func rawCall(_ request: String) -> String {
    guard let reply = request.withCString({ top_iroh_call($0) }) else {
      return #"{"ok":false,"error":"No reply"}"#
    }
    defer { top_iroh_free(reply) }
    return String(cString: reply)
  }

  private func isCurrent(_ generation: Int) -> Bool {
    eventLock.lock()
    defer { eventLock.unlock() }
    return generation == eventGeneration
  }

  private func stopEvents() {
    eventLock.lock()
    eventGeneration += 1
    eventLock.unlock()
  }

  private func startEvents() {
    eventLock.lock()
    eventGeneration += 1
    let generation = eventGeneration
    eventLock.unlock()

    Thread.detachNewThread { [weak self] in
      while let self, self.isCurrent(generation) {
        guard let event = top_iroh_next_event(1000) else { continue }
        let json = String(cString: event)
        top_iroh_free(event)
        self.sendEvent("onEvent", ["json": json])
      }
    }
  }
}
