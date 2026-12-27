import UIKit
import AVFoundation
import AVKit
import MobileVLCKit

struct PlayItem: Codable { let id: String; let title: String; let subtitle: String?; let url: String; let fallback: String?; let startAt: Double? }
struct AltFeed: Codable { let id: String; let url: String; let fallback: String? }
struct PlayPayload: Codable { let kind: String; let live: Bool; let artwork: String?; let items: [PlayItem]; let alts: [AltFeed]?; let autoplayNext: Bool?; let buffer: String?; let audioLang: String?
    /// For live TV: where to ask the provider about the login, and which stream formats it says it offers.
    var accountUrl: String? = nil; var formats: [String]? = nil }

enum EngineState: Equatable { case loading, playing, paused, ended, failed(String) }

/// One way of playing video. AVPlayer handles HLS/MP4 (with AirPlay and picture-in-picture);
/// VLC handles everything else (MKV, AVI, raw MPEG-TS).
protocol PlayerEngine: AnyObject {
    var view: UIView { get }
    var onState: ((EngineState) -> Void)? { get set }
    var time: Double { get }
    var duration: Double { get }
    var isPlaying: Bool { get }
    /// Something is arriving, even if it isn't enough to start yet.
    var receiving: Bool { get }
    /// Playing, but there's sound and no picture (AVPlayer can't show HEVC or MPEG-2 inside an HLS live stream).
    var noPicture: Bool { get }
    /// Start with whatever has arrived rather than waiting for a comfortable buffer.
    func nudge()
    var pip: AVPictureInPictureController? { get }
    func load(_ url: URL, startAt: Double)
    func play()
    func pause()
    func stop()
    func seek(_ t: Double)
    func setFill(_ fill: Bool)
    func trackMenu(refresh: @escaping () -> Void) -> [UIMenuElement]
}

final class AVPlayerHostView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}

final class AVEngine: NSObject, PlayerEngine {
    let player = AVPlayer()
    private let host = AVPlayerHostView()
    var view: UIView { host }
    var onState: ((EngineState) -> Void)?
    private(set) var pip: AVPictureInPictureController?
    private var tcObs: NSKeyValueObservation?
    private var itemObs: NSKeyValueObservation?
    private var notes: [NSObjectProtocol] = []
    private var startAt: Double = 0
    private var ended = false
    private let forward: Double

    init(buffer: String) {
        forward = buffer == "max" ? 30 : buffer == "low" ? 4 : 12
        super.init()
        host.backgroundColor = .black
        host.playerLayer.player = player
        host.playerLayer.videoGravity = .resizeAspect
        player.allowsExternalPlayback = true
        // Films and series often carry several languages, and the first one isn't always English.
        if let l = AudioPref.lang {
            player.setMediaSelectionCriteria(AVPlayerMediaSelectionCriteria(preferredLanguages: [l], preferredMediaCharacteristics: nil), forMediaCharacteristic: .audible)
        }
        // With AirPlay or Screen Mirroring on, send the video itself to the TV (full screen, full quality).
        player.usesExternalPlaybackWhileExternalScreenIsActive = true
        player.automaticallyWaitsToMinimizeStalling = true
        if AVPictureInPictureController.isPictureInPictureSupported() {
            pip = AVPictureInPictureController(playerLayer: host.playerLayer)
            pip?.canStartPictureInPictureAutomaticallyFromInline = true
        }
        tcObs = player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in DispatchQueue.main.async { self?.statusChanged() } }
    }

    func load(_ url: URL, startAt: Double) {
        self.startAt = startAt; ended = false
        notes.forEach { NotificationCenter.default.removeObserver($0) }; notes = []
        let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": ["User-Agent": Net.ua]])
        let item = AVPlayerItem(asset: asset)
        item.preferredForwardBufferDuration = forward
        itemObs = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if it.status == .readyToPlay, self.startAt > 0 {
                    let t = self.startAt; self.startAt = 0
                    self.player.seek(to: CMTime(seconds: t, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: CMTime(seconds: 2, preferredTimescale: 600))
                }
                if it.status == .failed { self.onState?(.failed(it.error?.localizedDescription ?? "This stream couldn't be played")) }
            }
        }
        notes.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in self?.ended = true; self?.onState?(.ended) })
        notes.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) { [weak self] n in
            let e = n.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
            self?.onState?(.failed(e?.localizedDescription ?? "Playback stopped"))
        })
        player.replaceCurrentItem(with: item)
        onState?(.loading)
        player.play()
    }

    private func statusChanged() {
        if ended { return }
        switch player.timeControlStatus {
        case .playing: onState?(.playing)
        case .paused: if player.currentItem?.status != .failed { onState?(.paused) }
        case .waitingToPlayAtSpecifiedRate: onState?(.loading)
        @unknown default: break
        }
    }

    var time: Double { let t = player.currentTime().seconds; return t.isFinite ? t : 0 }
    var duration: Double { let d = player.currentItem?.duration.seconds ?? 0; return d.isFinite ? d : 0 }
    var isPlaying: Bool { player.timeControlStatus == .playing }
    var receiving: Bool {
        guard let i = player.currentItem else { return false }
        return !i.loadedTimeRanges.isEmpty || (i.accessLog()?.events.contains { $0.numberOfBytesTransferred > 0 } ?? false)
    }
    var noPicture: Bool {
        guard isPlaying, let i = player.currentItem, i.status == .readyToPlay else { return false }
        return i.presentationSize == .zero && !player.isExternalPlaybackActive
    }
    func nudge() {
        guard let i = player.currentItem, i.status == .readyToPlay, !i.loadedTimeRanges.isEmpty, player.timeControlStatus == .waitingToPlayAtSpecifiedRate else { return }
        player.playImmediately(atRate: 1)
    }
    func play() { player.play() }
    func pause() { player.pause() }
    func stop() {
        player.pause(); player.replaceCurrentItem(with: nil)
        notes.forEach { NotificationCenter.default.removeObserver($0) }; notes = []
        itemObs = nil
    }
    func seek(_ t: Double) { player.seek(to: CMTime(seconds: max(0, t), preferredTimescale: 600)) }
    func setFill(_ fill: Bool) { host.playerLayer.videoGravity = fill ? .resizeAspectFill : .resizeAspect }

    func trackMenu(refresh: @escaping () -> Void) -> [UIMenuElement] {
        guard let item = player.currentItem else { return [] }
        var out: [UIMenuElement] = []
        for (ch, title) in [(AVMediaCharacteristic.audible, "Audio"), (AVMediaCharacteristic.legible, "Subtitles")] {
            guard let group = item.asset.mediaSelectionGroup(forMediaCharacteristic: ch), !group.options.isEmpty else { continue }
            let cur = item.currentMediaSelection.selectedMediaOption(in: group)
            var acts: [UIAction] = []
            if ch == .legible {
                acts.append(UIAction(title: "Off", state: cur == nil ? .on : .off) { _ in item.select(nil, in: group); refresh() })
            }
            for o in group.options {
                acts.append(UIAction(title: o.displayName, state: o == cur ? .on : .off) { _ in item.select(o, in: group); refresh() })
            }
            out.append(UIMenu(title: title, options: .displayInline, children: acts))
        }
        return out
    }
}

/// Preferred audio language from Settings ("en" unless changed; nil = whatever the file starts with).
enum AudioPref {
    static var lang: String? = "en"
    static var name: String { lang.flatMap { Locale(identifier: "en").localizedString(forLanguageCode: $0) } ?? "" }
}

final class VLCEngine: NSObject, PlayerEngine, VLCMediaPlayerDelegate {
    private let mp = VLCMediaPlayer()
    private let host = UIView()
    var view: UIView { host }
    var onState: ((EngineState) -> Void)?
    var pip: AVPictureInPictureController? { nil }
    private let caching: Int
    private var langChecked = false

    init(buffer: String) {
        caching = buffer == "max" ? 8000 : buffer == "low" ? 1500 : 3500
        super.init()
        host.backgroundColor = .black
        mp.drawable = host
        mp.delegate = self
    }

    func load(_ url: URL, startAt: Double) {
        let m = VLCMedia(url: url)
        m.addOption(":network-caching=\(caching)")
        m.addOption(":http-user-agent=\(Net.ua)")
        m.addOption(":http-reconnect")
        if let l = AudioPref.lang { m.addOption(":audio-language=\(l),\(AudioPref.name)") }
        langChecked = false
        if startAt > 0 { m.addOption(":start-time=\(Int(startAt))") }
        mp.media = m
        onState?(.loading)
        mp.play()
    }

    func mediaPlayerStateChanged(_ aNotification: Notification) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            switch self.mp.state {
            // VLC says "playing" as soon as it connects, before any picture. Wait for the clock to move.
            case .playing: self.preferLanguage(); self.onState?(self.mp.time.intValue > 0 ? .playing : .loading)
            case .paused: self.onState?(.paused)
            case .opening, .buffering: if !self.mp.isPlaying { self.onState?(.loading) }
            case .ended: self.onState?(.ended)
            case .error: self.onState?(.failed("This stream couldn't be played"))
            default: break
            }
        }
    }
    func mediaPlayerTimeChanged(_ aNotification: Notification) {
        DispatchQueue.main.async { [weak self] in if self?.mp.isPlaying == true { self?.preferLanguage(); self?.onState?(.playing) } }
    }
    /// Once the tracks are known, switch to the preferred language if VLC started on another one (names look like "Track 2 - [English]").
    private func preferLanguage() {
        guard !langChecked, !AudioPref.name.isEmpty else { return }
        let names = (mp.audioTrackNames as? [String]) ?? [], idx = (mp.audioTrackIndexes as? [NSNumber]) ?? []
        guard names.count > 1, names.count == idx.count else { return } // "Disable" is always listed first
        langChecked = true
        let hits = zip(names, idx).filter { $0.0.localizedCaseInsensitiveContains(AudioPref.name) }.map { $0.1.int32Value }
        if let first = hits.first, !hits.contains(mp.currentAudioTrackIndex) { mp.currentAudioTrackIndex = first }
    }

    var time: Double { Double(mp.time.intValue) / 1000 }
    var duration: Double { Double(mp.media?.length.intValue ?? 0) / 1000 }
    var isPlaying: Bool { mp.isPlaying }
    var receiving: Bool { mp.time.intValue > 0 || (mp.media?.numberOfReadBytesOnInput ?? 0) > 0 }
    var noPicture: Bool { false }
    func nudge() {}
    func play() { mp.play() }
    func pause() { mp.pause() }
    func stop() { mp.stop(); mp.media = nil }
    func seek(_ t: Double) { mp.time = VLCTime(int: Int32(max(0, t) * 1000)) }
    func setFill(_ fill: Bool) { mp.scaleFactor = 0 }

    func trackMenu(refresh: @escaping () -> Void) -> [UIMenuElement] {
        var out: [UIMenuElement] = []
        let aNames = (mp.audioTrackNames as? [String]) ?? [], aIdx = (mp.audioTrackIndexes as? [NSNumber]) ?? []
        if aNames.count > 1 {
            out.append(UIMenu(title: "Audio", options: .displayInline, children: zip(aNames, aIdx).map { name, idx in
                UIAction(title: name, state: idx.int32Value == self.mp.currentAudioTrackIndex ? .on : .off) { _ in self.mp.currentAudioTrackIndex = idx.int32Value; refresh() }
            }))
        }
        let sNames = (mp.videoSubTitlesNames as? [String]) ?? [], sIdx = (mp.videoSubTitlesIndexes as? [NSNumber]) ?? []
        if !sNames.isEmpty {
            out.append(UIMenu(title: "Subtitles", options: .displayInline, children: zip(sNames, sIdx).map { name, idx in
                UIAction(title: idx.int32Value < 0 ? "Off" : name, state: idx.int32Value == self.mp.currentVideoSubTitleIndex ? .on : .off) { _ in self.mp.currentVideoSubTitleIndex = idx.int32Value; refresh() }
            }))
        }
        return out
    }
}
