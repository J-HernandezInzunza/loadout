// Records the app's window for `npm run record` (M16.12, S17): ScreenCaptureKit on the window's region of its
// display, which keeps the real window buttons (capturing the window alone swaps them for a sharing pill), so
// the window must be in front and whatever covers it would be recorded. ProRes 4444 at the display's scale, and
// beside it one still of the window alone, whose transparency is the window's exact outline: the film is masked
// with it. film.ts compiles this on demand (swiftc -parse-as-library).
//
//   recorder displays               the displays as JSON: CG global frame (top-left origin), scale
//   recorder record <pid> <out.mov> records that process's window until SIGINT or SIGTERM, then writes the
//                                   outline to <out>.outline.png
//   recorder mouse                  moves the mouse up into the menu bar, printing where it was as x y
//   recorder mouse <x> <y>          moves it there
import AppKit
import AVFoundation
import CoreMedia
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers

func fail(_ message: String, _ code: Int32 = 1) -> Never {
  FileHandle.standardError.write("recorder: \(message)\n".data(using: .utf8)!)
  exit(code)
}

func say(_ message: String) {
  FileHandle.standardError.write("recorder: \(message)\n".data(using: .utf8)!)
}

func scale(of display: SCDisplay) -> Double {
  let screen = NSScreen.screens.first {
    ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == display.displayID
  }
  return Double(screen?.backingScaleFactor ?? 1)
}

/// Writes the stream's frames to a ProRes file. Its state is touched only on `queue`, where frames arrive, which
/// is what makes the unchecked Sendable sound.
final class Writer: NSObject, SCStreamOutput, @unchecked Sendable {
  let queue = DispatchQueue(label: "frames")
  private let url: URL
  private let writer: AVAssetWriter
  private let input: AVAssetWriterInput
  private var started = false
  private var frames = 0
  init(url: URL, width: Int, height: Int) throws {
    self.url = url
    try? FileManager.default.removeItem(at: url)
    writer = try AVAssetWriter(outputURL: url, fileType: .mov)
    input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.proRes4444, AVVideoWidthKey: width, AVVideoHeightKey: height,
    ])
    input.expectsMediaDataInRealTime = true
    writer.add(input)
  }
  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, sb.isValid,
      let attachments = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
      let status = attachments.first?[.status] as? Int, status == SCFrameStatus.complete.rawValue
    else { return }
    if !started {
      // A writer that fails to start is reported by finish(), from its status.
      guard writer.startWriting() else { return }
      writer.startSession(atSourceTime: sb.presentationTimeStamp)
      started = true
      // A capture times its cues from the first frame (on-camera.ts): when it was drawn, not when it got here.
      let delay = CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), sb.presentationTimeStamp).seconds
      say("first frame at \(Int((Date().timeIntervalSince1970 - delay) * 1000))")
    }
    if input.isReadyForMoreMediaData, input.append(sb) { frames += 1 }
  }

  /// Ends the file once the stream has stopped, failing when nothing was written or the writer failed.
  func finish() async -> Int {
    let (started, frames) = queue.sync { (self.started, self.frames) }
    // Finishing a writer that never started raises an Objective-C exception, so it's checked first.
    guard started else {
      fail(writer.status == .failed
        ? "writing \(url.path) failed to start: \(writer.error?.localizedDescription ?? "unknown error")"
        : "no frames were captured: was the window covered, or on another display?", 4)
    }
    input.markAsFinished()
    await writer.finishWriting()
    guard writer.status == .completed else {
      fail("writing \(url.path) failed: \(writer.error?.localizedDescription ?? "unknown error")", 4)
    }
    return frames
  }
}

/** Suspends until SIGINT or SIGTERM. The sources live as long as the wait does. */
func untilStopped() async {
  signal(SIGINT, SIG_IGN)
  signal(SIGTERM, SIG_IGN)
  await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
    let once = DispatchQueue(label: "stop")
    var resumed = false
    var sources: [DispatchSourceSignal] = []
    for sig in [SIGINT, SIGTERM] {
      let source = DispatchSource.makeSignalSource(signal: sig, queue: once)
      source.setEventHandler {
        guard !resumed else { return }
        resumed = true
        sources.forEach { $0.cancel() }
        c.resume()
      }
      source.resume()
      sources.append(source)
    }
  }
}

@main
struct Recorder {
  static func main() async throws {
    // A command-line program has no window-server connection until AppKit opens one.
    _ = await MainActor.run { NSApplication.shared }
    let args = CommandLine.arguments
    switch args.count > 1 ? args[1] : "" {
    case "displays":
      let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
      let displays = content.displays.map { d -> [String: Any] in
        ["id": d.displayID, "x": d.frame.minX, "y": d.frame.minY, "width": d.frame.width, "height": d.frame.height, "scale": scale(of: d)]
      }
      print(String(data: try JSONSerialization.data(withJSONObject: displays), encoding: .utf8)!)

    case "record":
      guard args.count == 4, let pid = Int32(args[2]) else { fail("usage: recorder record <pid> <out.mov>", 2) }
      try await record(pid: pid, to: URL(fileURLWithPath: args[3]))

    case "mouse":
      if args.count == 4, let x = Double(args[2]), let y = Double(args[3]) {
        CGWarpMouseCursorPosition(CGPoint(x: x, y: y))
        return
      }
      guard let was = CGEvent(source: nil)?.location else { fail("can't tell where the mouse is") }
      let main = CGDisplayBounds(CGMainDisplayID())
      CGWarpMouseCursorPosition(CGPoint(x: main.midX, y: main.minY + 2))
      print("\(was.x) \(was.y)")

    default:
      fail("usage: recorder displays | recorder record <pid> <out.mov> | recorder mouse [<x> <y>]", 2)
    }
  }

  static func record(pid: Int32, to url: URL) async throws {
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    // Its biggest window that is actually on screen: a window in another Space or behind a full-screen app isn't.
    guard let window = content.windows.filter({ $0.owningApplication?.processID == pid && $0.windowLayer == 0 })
      .max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height })
    else { fail("process \(pid) has no window on screen: is it in another Space, or behind a full-screen app?", 3) }
    guard let display = content.displays.first(where: { $0.frame.contains(CGPoint(x: window.frame.midX, y: window.frame.midY)) })
    else { fail("no display under the window", 3) }
    let s = scale(of: display)
    let config = SCStreamConfiguration()
    config.sourceRect = window.frame.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
    config.width = Int(window.frame.width * s)
    config.height = Int(window.frame.height * s)
    config.showsCursor = false
    config.pixelFormat = kCVPixelFormatType_32BGRA
    config.minimumFrameInterval = CMTime(value: 1, timescale: 30)
    config.queueDepth = 8
    let writer = try Writer(url: url, width: config.width, height: config.height)
    let stream = SCStream(filter: SCContentFilter(display: display, excludingWindows: []), configuration: config, delegate: nil)
    try stream.addStreamOutput(writer, type: .screen, sampleHandlerQueue: writer.queue)
    try await stream.startCapture()
    say("recording window \(window.windowID) at \(config.width)x\(config.height)")

    await untilStopped()
    try await stream.stopCapture()
    // The file ends at the last change; the commands hold that frame on for the closing pause.
    say("wrote \(await writer.finish()) frames")
    // Taken after the film, so whatever macOS draws while the window alone is captured never shows in it.
    try await writeOutline(of: window, width: config.width, height: config.height, to: url.deletingPathExtension().appendingPathExtension("outline.png"))
  }

  /// The window alone, without its shadow, as a PNG at the film's size: clear outside its rounded corners.
  static func writeOutline(of window: SCWindow, width: Int, height: Int, to url: URL) async throws {
    let config = SCStreamConfiguration()
    config.width = width
    config.height = height
    config.showsCursor = false
    config.ignoreShadowsSingleWindow = true
    config.backgroundColor = .clear
    let image = try await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(desktopIndependentWindow: window), configuration: config)
    guard let png = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else { fail("can't write \(url.path)", 4) }
    CGImageDestinationAddImage(png, image, nil)
    guard CGImageDestinationFinalize(png) else { fail("writing \(url.path) failed", 4) }
  }
}
