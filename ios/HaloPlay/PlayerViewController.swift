import UIKit
import AVKit
import MediaPlayer

/// Full-screen player: custom controls, skip credits / next episode, and automatic recovery
/// (other player → backup format → another copy of the channel).
final class PlayerViewController: UIViewController {
    private let payload: PlayPayload
    private let done: (String) -> Void
    private var index = 0
    private var engine: PlayerEngine?
    private var usingVLC = false, triedOtherEngine = false, triedFallback = false, reconnects = 0
    private var currentURL: URL?
    private var current: PlayItem
    private var alts: [AltFeed]
    private var okIds = Set<String>(), deadIds = Set<String>()
    private var progress: [String: (Double, Double)] = [:]
    private var state: EngineState = .loading
    private var loadingSince = Date()
    private var skipDismissed = Set<Int>()
    private var fill = false
    private var ticker: Timer?
    private var hideTimer: Timer?
    #if DEBUG
    private let keepControls = ProcessInfo.processInfo.arguments.contains("-shot") // App Store pictures show the buttons
    #else
    private let keepControls = false
    #endif
    private var closed = false
    // Screen Mirroring: formats VLC plays are shown full screen on the TV, with the controls staying on the phone.
    private var tvWindow: UIWindow?
    private let onTvLbl = UILabel()
    private let tvBtn = UIButton(type: .system)

    // UI
    private let videoHost = UIView()
    private let controls = UIView()
    private let topShade = CAGradientLayer(), bottomShade = CAGradientLayer()
    private let titleLbl = UILabel(), subLbl = UILabel()
    private let closeBtn = UIButton(type: .system), pipBtn = UIButton(type: .system), route = AVRoutePickerView()
    private let playBtn = UIButton(type: .system), backBtn = UIButton(type: .system), fwdBtn = UIButton(type: .system)
    private let spinner = UIActivityIndicatorView(style: .large)
    private let slider = UISlider(), timeLbl = UILabel(), durLbl = UILabel(), livePill = UILabel(), liveGap = UIView()
    private let tracksBtn = UIButton(type: .system), fillBtn = UIButton(type: .system), nextBtn = UIButton(type: .system)
    private let note = UILabel(), retryBtn = UIButton(type: .system)
    private let skipCard = UIView(), skipLbl = UILabel(), skipBtn = UIButton(type: .system), keepBtn = UIButton(type: .system)
    private var scrubbing = false

    init(payload: PlayPayload, done: @escaping (String) -> Void) {
        self.payload = payload; self.done = done
        self.current = payload.items.first ?? PlayItem(id: "", title: "", subtitle: nil, url: "", fallback: nil, startAt: 0)
        self.alts = payload.alts ?? []
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    private var isPhone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { isPhone ? .landscape : .all }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { isPhone ? .landscapeRight : .unknown }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    // MARK: Lifecycle
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        buildUI()
        UIApplication.shared.isIdleTimerDisabled = true
        try? AVAudioSession.sharedInstance().setActive(true)
        setupRemote()
        start(index: 0)
        ticker = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.tick() }
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: UIScreen.didConnectNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: UIScreen.didDisconnectNotification, object: nil)
        screensChanged()
    }

    /// Mirroring to a TV (AirPlay or a cable): put VLC's picture full screen on the TV. AVPlayer does this by itself.
    @objc private func screensChanged() {
        let ext = UIScreen.screens.count > 1 ? UIScreen.screens.last : nil
        guard let e = engine else { return }
        if let screen = ext, usingVLC {
            if tvWindow == nil {
                let w = UIWindow(frame: screen.bounds)
                w.screen = screen
                w.backgroundColor = .black
                w.rootViewController = UIViewController()
                w.rootViewController?.view.backgroundColor = .black
                w.isHidden = false
                tvWindow = w
            }
            if let host = tvWindow?.rootViewController?.view, e.view.superview !== host {
                e.view.removeFromSuperview(); e.view.frame = host.bounds; host.addSubview(e.view)
            }
            onTvLbl.isHidden = false
        } else {
            if e.view.superview !== videoHost { e.view.removeFromSuperview(); e.view.frame = videoHost.bounds; videoHost.addSubview(e.view) }
            tvWindow?.isHidden = true; tvWindow = nil
            onTvLbl.isHidden = true
        }
        tvBtn.isHidden = !usingVLC
        route.isHidden = usingVLC
    }
    /// VLC formats can't be AirPlayed as a stream, only mirrored: explain how.
    @objc private func doTvHelp() {
        let a = UIAlertController(title: "Watch on your TV", message: "This video's format plays through screen mirroring.\n\nSwipe down from the top-right corner to open Control Centre, tap Screen Mirroring and pick your Apple TV or AirPlay TV. The video will fill the TV and the controls stay on your phone.\n\n(Live channels and MP4 films use AirPlay directly — tap the AirPlay button.)", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        present(a, animated: true)
    }
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        if isPhone {
            AppDelegate.orientationLock = .landscape
            rotate(to: .landscapeRight)
        }
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        topShade.frame = CGRect(x: 0, y: 0, width: view.bounds.width, height: 120)
        bottomShade.frame = CGRect(x: 0, y: view.bounds.height - 150, width: view.bounds.width, height: 150)
    }
    private func rotate(to o: UIInterfaceOrientation) {
        if #available(iOS 16.0, *) {
            setNeedsUpdateOfSupportedInterfaceOrientations()
            view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: o == .portrait ? .portrait : .landscape)) { _ in }
        } else {
            UIDevice.current.setValue(o.rawValue, forKey: "orientation")
            UIViewController.attemptRotationToDeviceOrientation()
        }
    }

    // MARK: Playback
    private func start(index i: Int) {
        index = i
        current = payload.items[i]
        triedOtherEngine = false; triedFallback = false; reconnects = 0
        titleLbl.text = current.title
        subLbl.text = current.subtitle
        nextBtn.isHidden = !hasNext
        skipCard.isHidden = true
        note.isHidden = true; retryBtn.isHidden = true
        load(current.url, startAt: current.startAt ?? 0)
        updateNowPlaying()
    }

    private var hasNext: Bool { payload.kind == "episode" && index + 1 < payload.items.count }

    private func wantsVLC(_ url: URL) -> Bool {
        if url.path.lowercased().hasSuffix(".m3u8") { return false }
        let ext = url.pathExtension.lowercased()
        return !["m3u8", "mp4", "m4v", "mov", "mp3", "aac", "m4a"].contains(ext)
    }

    private func load(_ urlString: String, startAt: Double, forceVLC: Bool? = nil) {
        guard let url = URL(string: urlString) else { fail("This address isn't valid."); return }
        currentURL = url
        let vlc = forceVLC ?? wantsVLC(url)
        if engine == nil || vlc != usingVLC {
            engine?.stop(); engine?.view.removeFromSuperview()
            AudioPref.lang = payload.audioLang.map { $0.isEmpty ? nil : $0 } ?? "en"
            let e: PlayerEngine = vlc ? VLCEngine(buffer: payload.buffer ?? "balanced") : AVEngine(buffer: payload.buffer ?? "balanced")
            e.view.frame = videoHost.bounds
            e.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            videoHost.addSubview(e.view)
            e.onState = { [weak self] s in self?.engineState(s) }
            e.setFill(fill)
            engine = e; usingVLC = vlc
            pipBtn.isHidden = e.pip == nil
            screensChanged()
        }
        loadingSince = Date()
        state = .loading
        spinner.startAnimating()
        engine?.load(url, startAt: startAt)
    }

    private func engineState(_ s: EngineState) {
        if closed { return }
        switch s {
        case .playing:
            if state != .playing { spinner.stopAnimating(); note.isHidden = true; retryBtn.isHidden = true; reconnects = 0 }
            state = .playing
            if payload.live { okIds.insert(current.id) }
            scheduleHide()
        case .paused:
            state = .paused; spinner.stopAnimating()
        case .loading:
            if state != .loading { loadingSince = Date() }
            state = .loading; spinner.startAnimating()
        case .ended:
            if payload.live { recover("The stream dropped — reconnecting…"); return }
            record(completed: true)
            if hasNext && payload.autoplayNext != false { start(index: index + 1) } else { close() }
        case .failed(let msg):
            recover(msg)
        }
        updatePlayIcon()
    }

    /// Something went wrong: try the other player, then the backup format, then another copy of the channel.
    private func recover(_ why: String) {
        let pos = engine?.time ?? 0
        if payload.live && reconnects < 2 && state == .playing {
            reconnects += 1; showNote("Reconnecting…"); load(currentURL?.absoluteString ?? current.url, startAt: 0); return
        }
        if !triedOtherEngine, let u = currentURL {
            triedOtherEngine = true
            load(u.absoluteString, startAt: payload.live ? 0 : max(pos, current.startAt ?? 0), forceVLC: !usingVLC); return
        }
        if !triedFallback, let fb = current.fallback {
            triedFallback = true; triedOtherEngine = false
            load(fb, startAt: 0); return
        }
        if payload.live, !alts.isEmpty {
            deadIds.insert(current.id); okIds.remove(current.id)
            let a = alts.removeFirst()
            current = PlayItem(id: a.id, title: current.title, subtitle: current.subtitle, url: a.url, fallback: a.fallback, startAt: 0)
            triedOtherEngine = false; triedFallback = false; reconnects = 0
            showNote("That feed isn't working — trying another copy of this channel…")
            load(a.url, startAt: 0); return
        }
        if payload.live { deadIds.insert(current.id) }
        fail(why)
    }

    private func fail(_ why: String) {
        spinner.stopAnimating()
        state = .failed(why)
        showNote("This couldn't be played.\n\(why)")
        retryBtn.isHidden = false
        showControls()
    }

    private func showNote(_ s: String) { note.text = s; note.isHidden = false }

    private func tick() {
        guard let e = engine else { return }
        let t = e.time, d = e.duration
        if !scrubbing, d > 0 { slider.value = Float(t / d) }
        timeLbl.text = fmt(t)
        durLbl.text = d > 0 ? "-" + fmt(max(0, d - t)) : ""
        let vod = !payload.live && d > 0
        slider.isHidden = !vod; durLbl.isHidden = !vod; backBtn.isHidden = !vod; fwdBtn.isHidden = !vod
        livePill.isHidden = !payload.live; liveGap.isHidden = !payload.live; timeLbl.isHidden = payload.live
        if t > 0, d > 0, !payload.live { progress[current.id] = (t, d) }
        // Credits: near the end of an episode with another one after it.
        if hasNext, d > 0, t > 60, d - t <= max(120, d / 20), !skipDismissed.contains(index), state == .playing {
            if skipCard.isHidden {
                let nx = payload.items[index + 1]
                skipLbl.text = "Up next · \(nx.subtitle?.components(separatedBy: " · ").last ?? "") · \(nx.title)"
                skipCard.isHidden = false
            }
        } else if !skipCard.isHidden && (d - t > max(120, d / 20) || skipDismissed.contains(index)) { skipCard.isHidden = true }
        // Stuck loading: treat as a failure so the next option gets a go.
        if state == .loading, Date().timeIntervalSince(loadingSince) > (payload.live ? 15 : 30) { loadingSince = Date(); recover("The stream stopped responding") }
    }

    private func record(completed: Bool = false) {
        guard let e = engine, !payload.live else { return }
        let d = e.duration
        if d > 0 { progress[current.id] = (completed ? d : e.time, d) }
    }

    private func close() {
        if closed { return }
        closed = true
        record()
        ticker?.invalidate(); hideTimer?.invalidate()
        engine?.stop()
        tvWindow?.isHidden = true; tvWindow = nil
        NotificationCenter.default.removeObserver(self)
        let rc = MPRemoteCommandCenter.shared()
        [rc.playCommand, rc.pauseCommand, rc.togglePlayPauseCommand].forEach { $0.removeTarget(nil) }
        UIApplication.shared.isIdleTimerDisabled = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        let result: [String: Any] = [
            "index": index,
            "progress": progress.map { ["id": $0.key, "position": $0.value.0, "duration": $0.value.1] },
            "okIds": Array(okIds), "deadIds": Array(deadIds),
        ]
        let json = (try? JSONSerialization.data(withJSONObject: result)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        AppDelegate.orientationLock = .all
        if isPhone { rotate(to: .portrait) }
        dismiss(animated: true) { self.done(json) }
    }

    private func fmt(_ s: Double) -> String {
        let t = Int(max(0, s)); let h = t / 3600, m = (t % 3600) / 60, sec = t % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, sec) : String(format: "%d:%02d", m, sec)
    }

    // MARK: Lock screen / Control Centre
    private func setupRemote() {
        let rc = MPRemoteCommandCenter.shared()
        rc.playCommand.addTarget { [weak self] _ in self?.engine?.play(); return .success }
        rc.pauseCommand.addTarget { [weak self] _ in self?.engine?.pause(); return .success }
        rc.togglePlayPauseCommand.addTarget { [weak self] _ in self?.togglePlay(); return .success }
    }
    private func updateNowPlaying() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [MPMediaItemPropertyTitle: current.title, MPMediaItemPropertyArtist: current.subtitle ?? "Halo Play",
                                                           MPNowPlayingInfoPropertyIsLiveStream: payload.live]
    }

    // MARK: Controls
    @objc private func togglePlay() {
        guard let e = engine else { return }
        if e.isPlaying { e.pause() } else { e.play() }
        updatePlayIcon(); showControls()
    }
    private func updatePlayIcon() {
        let playing = engine?.isPlaying ?? false
        playBtn.setImage(UIImage(systemName: playing ? "pause.fill" : "play.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 34, weight: .bold)), for: .normal)
    }
    @objc private func tapped() { controls.alpha > 0.5 ? hideControls() : showControls() }
    private func showControls() {
        UIView.animate(withDuration: 0.2) { self.controls.alpha = 1 }
        scheduleHide()
    }
    private func hideControls() { if state == .playing, !keepControls { UIView.animate(withDuration: 0.25) { self.controls.alpha = 0 } } }
    private func scheduleHide() {
        hideTimer?.invalidate()
        hideTimer = Timer.scheduledTimer(withTimeInterval: 4, repeats: false) { [weak self] _ in if self?.scrubbing == false { self?.hideControls() } }
    }
    @objc private func doClose() { close() }
    @objc private func doBack() { if let e = engine { e.seek(e.time - 10) }; showControls() }
    @objc private func doFwd() { if let e = engine { e.seek(e.time + 10) }; showControls() }
    @objc private func doNext() { record(completed: true); if hasNext { start(index: index + 1) } }
    @objc private func doKeep() { skipDismissed.insert(index); skipCard.isHidden = true }
    @objc private func doRetry() { retryBtn.isHidden = true; note.isHidden = true; triedOtherEngine = false; triedFallback = false; load(current.url, startAt: progress[current.id]?.0 ?? current.startAt ?? 0) }
    @objc private func doFill() {
        fill.toggle(); engine?.setFill(fill)
        fillBtn.setImage(UIImage(systemName: fill ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right"), for: .normal)
        showControls()
    }
    @objc private func doPip() {
        guard let p = engine?.pip else { return }
        if p.isPictureInPictureActive { p.stopPictureInPicture() } else { p.startPictureInPicture() }
    }
    @objc private func sliderBegan() { scrubbing = true; hideTimer?.invalidate() }
    @objc private func sliderChanged() { let d = engine?.duration ?? 0; timeLbl.text = fmt(Double(slider.value) * d) }
    @objc private func sliderEnded() { scrubbing = false; let d = engine?.duration ?? 0; engine?.seek(Double(slider.value) * d); scheduleHide() }
    @objc private func pinched(_ g: UIPinchGestureRecognizer) { if g.state == .ended && ((g.scale > 1.1 && !fill) || (g.scale < 0.9 && fill)) { doFill() } }
    @objc private func doubleTapped(_ g: UITapGestureRecognizer) {
        // Buttons hidden: a double tap always brings them back first. Buttons showing: it skips 10 s (not on live TV).
        if controls.alpha < 0.5 { showControls(); return }
        guard !payload.live, let e = engine else { return }
        e.seek(e.time + (g.location(in: view).x < view.bounds.midX ? -10 : 10)); showControls()
    }
    private func refreshTracks() { tracksBtn.menu = UIMenu(title: "", children: engine?.trackMenu { [weak self] in self?.refreshTracks() } ?? []) }

    // MARK: Layout
    private func icon(_ b: UIButton, _ name: String, _ size: CGFloat = 20) {
        b.setImage(UIImage(systemName: name, withConfiguration: UIImage.SymbolConfiguration(pointSize: size, weight: .semibold)), for: .normal)
        b.tintColor = .white
    }
    private func round(_ b: UIButton, _ d: CGFloat, _ bg: UIColor) {
        b.backgroundColor = bg; b.layer.cornerRadius = d / 2
        b.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: d), b.heightAnchor.constraint(equalToConstant: d)])
    }
    private func buildUI() {
        videoHost.frame = view.bounds
        videoHost.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(videoHost)

        controls.frame = view.bounds
        controls.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(controls)
        topShade.colors = [UIColor.black.withAlphaComponent(0.75).cgColor, UIColor.clear.cgColor]
        bottomShade.colors = [UIColor.clear.cgColor, UIColor.black.withAlphaComponent(0.8).cgColor]
        controls.layer.addSublayer(topShade); controls.layer.addSublayer(bottomShade)

        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
        let dbl = UITapGestureRecognizer(target: self, action: #selector(doubleTapped(_:))); dbl.numberOfTapsRequired = 2
        tap.require(toFail: dbl)
        // On the screen itself, not on `controls`: iOS ignores touches on a view that has faded out, so taps there
        // could never bring the buttons back. The video view passes its touches through for the same reason.
        videoHost.isUserInteractionEnabled = false
        view.addGestureRecognizer(tap); view.addGestureRecognizer(dbl)
        view.addGestureRecognizer(UIPinchGestureRecognizer(target: self, action: #selector(pinched(_:))))

        icon(closeBtn, "xmark"); round(closeBtn, 40, Theme.glass); closeBtn.addTarget(self, action: #selector(doClose), for: .touchUpInside)
        icon(pipBtn, "pip.enter"); round(pipBtn, 40, Theme.glass); pipBtn.addTarget(self, action: #selector(doPip), for: .touchUpInside)
        route.tintColor = .white; route.activeTintColor = Theme.jade; route.translatesAutoresizingMaskIntoConstraints = false
        route.prioritizesVideoDevices = true
        icon(tvBtn, "tv"); round(tvBtn, 40, Theme.glass); tvBtn.addTarget(self, action: #selector(doTvHelp), for: .touchUpInside); tvBtn.isHidden = true
        onTvLbl.text = "Playing on your TV"; onTvLbl.textColor = Theme.pale; onTvLbl.font = .systemFont(ofSize: 20, weight: .bold)
        onTvLbl.textAlignment = .center; onTvLbl.isHidden = true; onTvLbl.frame = view.bounds; onTvLbl.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        videoHost.addSubview(onTvLbl)
        titleLbl.font = .systemFont(ofSize: 18, weight: .bold); titleLbl.textColor = .white
        subLbl.font = .systemFont(ofSize: 13, weight: .medium); subLbl.textColor = Theme.pale
        let titles = UIStackView(arrangedSubviews: [titleLbl, subLbl]); titles.axis = .vertical; titles.spacing = 2
        let top = UIStackView(arrangedSubviews: [closeBtn, titles, UIView(), tvBtn, route, pipBtn]); top.spacing = 14; top.alignment = .center
        top.translatesAutoresizingMaskIntoConstraints = false
        controls.addSubview(top)

        icon(playBtn, "play.fill", 34); round(playBtn, 78, Theme.red); playBtn.addTarget(self, action: #selector(togglePlay), for: .touchUpInside)
        playBtn.layer.shadowColor = Theme.red.cgColor; playBtn.layer.shadowOpacity = 0.6; playBtn.layer.shadowRadius = 18
        icon(backBtn, "gobackward.10", 24); round(backBtn, 54, Theme.glass); backBtn.addTarget(self, action: #selector(doBack), for: .touchUpInside)
        icon(fwdBtn, "goforward.10", 24); round(fwdBtn, 54, Theme.glass); fwdBtn.addTarget(self, action: #selector(doFwd), for: .touchUpInside)
        let mid = UIStackView(arrangedSubviews: [backBtn, playBtn, fwdBtn]); mid.spacing = 44; mid.alignment = .center
        mid.translatesAutoresizingMaskIntoConstraints = false
        controls.addSubview(mid)

        spinner.color = .white; spinner.hidesWhenStopped = true; spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)

        slider.minimumTrackTintColor = Theme.red; slider.maximumTrackTintColor = UIColor.white.withAlphaComponent(0.3)
        slider.setThumbImage(UIImage(systemName: "circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 14))?.withTintColor(.white, renderingMode: .alwaysOriginal), for: .normal)
        slider.addTarget(self, action: #selector(sliderBegan), for: .touchDown)
        slider.addTarget(self, action: #selector(sliderChanged), for: .valueChanged)
        slider.addTarget(self, action: #selector(sliderEnded), for: [.touchUpInside, .touchUpOutside, .touchCancel])
        for l in [timeLbl, durLbl] { l.font = .monospacedDigitSystemFont(ofSize: 13, weight: .semibold); l.textColor = .white }
        livePill.text = "  LIVE  "; livePill.font = .systemFont(ofSize: 12, weight: .heavy); livePill.textColor = .white
        livePill.backgroundColor = Theme.red; livePill.layer.cornerRadius = 6; livePill.clipsToBounds = true
        livePill.setContentHuggingPriority(.required, for: .horizontal); liveGap.setContentHuggingPriority(.init(1), for: .horizontal)
        icon(tracksBtn, "captions.bubble"); tracksBtn.showsMenuAsPrimaryAction = true
        tracksBtn.menu = UIMenu(title: "", children: [UIDeferredMenuElement.uncached { [weak self] done in done(self?.engine?.trackMenu { self?.refreshTracks() } ?? []) }])
        icon(fillBtn, "arrow.up.left.and.arrow.down.right"); fillBtn.addTarget(self, action: #selector(doFill), for: .touchUpInside)
        nextBtn.setTitle("  Next episode", for: .normal); icon(nextBtn, "forward.end.fill", 15); nextBtn.titleLabel?.font = .systemFont(ofSize: 14, weight: .bold)
        nextBtn.addTarget(self, action: #selector(doNext), for: .touchUpInside)
        let bottom = UIStackView(arrangedSubviews: [livePill, liveGap, timeLbl, slider, durLbl, nextBtn, tracksBtn, fillBtn]); bottom.spacing = 14; bottom.alignment = .center
        bottom.translatesAutoresizingMaskIntoConstraints = false
        slider.setContentHuggingPriority(.defaultLow, for: .horizontal)
        controls.addSubview(bottom)

        note.numberOfLines = 0; note.textAlignment = .center; note.textColor = .white; note.font = .systemFont(ofSize: 15, weight: .semibold)
        note.backgroundColor = UIColor.black.withAlphaComponent(0.6); note.layer.cornerRadius = 12; note.clipsToBounds = true; note.isHidden = true
        note.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(note)
        retryBtn.setTitle("  Try again  ", for: .normal); retryBtn.titleLabel?.font = .systemFont(ofSize: 15, weight: .bold); retryBtn.tintColor = .white
        retryBtn.backgroundColor = Theme.red; retryBtn.layer.cornerRadius = 20; retryBtn.isHidden = true
        retryBtn.translatesAutoresizingMaskIntoConstraints = false; retryBtn.addTarget(self, action: #selector(doRetry), for: .touchUpInside)
        view.addSubview(retryBtn)

        // Skip credits card
        skipCard.backgroundColor = UIColor(red: 8 / 255, green: 24 / 255, blue: 42 / 255, alpha: 0.92); skipCard.layer.cornerRadius = 16
        skipCard.layer.borderWidth = 1; skipCard.layer.borderColor = UIColor.white.withAlphaComponent(0.14).cgColor
        skipCard.translatesAutoresizingMaskIntoConstraints = false; skipCard.isHidden = true
        skipLbl.font = .systemFont(ofSize: 12, weight: .semibold); skipLbl.textColor = Theme.pale
        skipBtn.setTitle("  Skip to next episode  ", for: .normal); icon(skipBtn, "forward.end.fill", 14); skipBtn.titleLabel?.font = .systemFont(ofSize: 15, weight: .bold)
        skipBtn.backgroundColor = Theme.red; skipBtn.layer.cornerRadius = 20; skipBtn.addTarget(self, action: #selector(doNext), for: .touchUpInside)
        keepBtn.setTitle("Keep watching", for: .normal); keepBtn.tintColor = .white; keepBtn.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
        keepBtn.addTarget(self, action: #selector(doKeep), for: .touchUpInside)
        let skipRow = UIStackView(arrangedSubviews: [keepBtn, skipBtn]); skipRow.spacing = 12
        let skipStack = UIStackView(arrangedSubviews: [skipLbl, skipRow]); skipStack.axis = .vertical; skipStack.spacing = 10
        skipStack.translatesAutoresizingMaskIntoConstraints = false
        skipCard.addSubview(skipStack)
        view.addSubview(skipCard)

        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            top.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 16), top.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -16),
            top.topAnchor.constraint(equalTo: g.topAnchor, constant: 12),
            route.widthAnchor.constraint(equalToConstant: 40), route.heightAnchor.constraint(equalToConstant: 40),
            mid.centerXAnchor.constraint(equalTo: controls.centerXAnchor), mid.centerYAnchor.constraint(equalTo: controls.centerYAnchor),
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor), spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            bottom.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 18), bottom.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -18),
            bottom.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -12), bottom.heightAnchor.constraint(equalToConstant: 44),
            note.centerXAnchor.constraint(equalTo: view.centerXAnchor), note.topAnchor.constraint(equalTo: view.centerYAnchor, constant: 54),
            note.widthAnchor.constraint(lessThanOrEqualToConstant: 460),
            retryBtn.centerXAnchor.constraint(equalTo: view.centerXAnchor), retryBtn.topAnchor.constraint(equalTo: note.bottomAnchor, constant: 12),
            retryBtn.heightAnchor.constraint(equalToConstant: 40),
            skipCard.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -20), skipCard.bottomAnchor.constraint(equalTo: bottom.topAnchor, constant: -14),
            skipStack.topAnchor.constraint(equalTo: skipCard.topAnchor, constant: 14), skipStack.bottomAnchor.constraint(equalTo: skipCard.bottomAnchor, constant: -14),
            skipStack.leadingAnchor.constraint(equalTo: skipCard.leadingAnchor, constant: 16), skipStack.trailingAnchor.constraint(equalTo: skipCard.trailingAnchor, constant: -16),
            skipBtn.heightAnchor.constraint(equalToConstant: 40),
        ])
        updatePlayIcon()
    }
}
