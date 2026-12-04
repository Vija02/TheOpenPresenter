import ReplayKit
import WebRTC
import os

private let log = Logger(subsystem: "com.theopenpresenter.broadcast", category: "share")

func footprintMB() -> Int {
  var info = task_vm_info_data_t()
  var count = mach_msg_type_number_t(
    MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
  let result = withUnsafeMutablePointer(to: &info) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
      task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
    }
  }
  return result == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : -1
}

// Server side: plugins/screen-share/src/extensionShare.ts
class SampleHandler: RPBroadcastSampleHandler {
  private var session: ScreenShareSession?
  private var source: RTCVideoSource?
  private var capturer: RTCVideoCapturer?
  private var lastFrameTime: CMTime = .invalid
  private var frameSize = (width: 0, height: 0)

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    guard let config = ScreenShareConfig.take() else {
      finish("Start sharing from TheOpenPresenter.")
      return
    }
    let session = ScreenShareSession(config: config) { [weak self] message in
      self?.finish(message)
    }
    log.notice("started, \(footprintMB()) MB")
    source = session.source
    capturer = RTCVideoCapturer(delegate: session.source)
    self.session = session
    session.start()
  }

  override func broadcastFinished() {
    session?.stop()
    session = nil
  }

  override func processSampleBuffer(
    _ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType
  ) {
    guard sampleBufferType == .video, let source, let capturer else { return }

    let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    if lastFrameTime.isValid, CMTimeGetSeconds(time - lastFrameTime) < 1.0 / 31 { return }
    lastFrameTime = time

    // Otherwise WebRTC's autoreleased frame wrappers pile up past the 50 MB limit
    autoreleasepool {
      deliver(sampleBuffer, time: time, to: source, capturer: capturer)
    }
  }

  private func deliver(
    _ sampleBuffer: CMSampleBuffer, time: CMTime, to source: RTCVideoSource,
    capturer: RTCVideoCapturer
  ) {
    guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    fitOutput(to: pixelBuffer, source: source)

    var rotation = RTCVideoRotation._0
    if let raw = CMGetAttachment(
      sampleBuffer, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil)
      as? NSNumber,
      let orientation = CGImagePropertyOrientation(rawValue: raw.uint32Value)
    {
      switch orientation {
      case .left: rotation = ._90
      case .down: rotation = ._180
      case .right: rotation = ._270
      default: break
      }
    }

    let frame = RTCVideoFrame(
      buffer: RTCCVPixelBuffer(pixelBuffer: pixelBuffer),
      rotation: rotation,
      timeStampNs: Int64(CMTimeGetSeconds(time) * 1_000_000_000))
    source.capturer(capturer, didCapture: frame)
  }

  // About 720p to fit the 50 MB limit, in the screen's shape since WebRTC crops to it
  private func fitOutput(to pixelBuffer: CVPixelBuffer, source: RTCVideoSource) {
    let width = CVPixelBufferGetWidth(pixelBuffer)
    let height = CVPixelBufferGetHeight(pixelBuffer)
    guard width != frameSize.width || height != frameSize.height else { return }
    frameSize = (width, height)
    let scale = min(1, (Double(1280 * 720) / Double(width * height)).squareRoot())
    let even = { (n: Int) in Int32(Double(n) * scale) & ~1 }
    source.adaptOutputFormat(toWidth: even(width), height: even(height), fps: 30)
  }

  private func finish(_ message: String) {
    log.notice("ended: \(message, privacy: .public), \(footprintMB()) MB")
    session = nil
    finishBroadcastWithError(
      NSError(
        domain: "TheOpenPresenter", code: 0,
        userInfo: [NSLocalizedDescriptionKey: message]))
  }
}
