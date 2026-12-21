import UIKit
import WebKit

/// Hosts the shared Halo Play interface (the same one the Mac app uses) and answers its requests.
final class WebViewController: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private let scheme = AppSchemeHandler()
    private var statusStyle: UIStatusBarStyle = .lightContent

    override var preferredStatusBarStyle: UIStatusBarStyle { statusStyle }
    override var prefersHomeIndicatorAutoHidden: Bool { false }

    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(scheme, forURLScheme: "app")
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "bridge")
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        webView = WKWebView(frame: .zero, configuration: cfg)
        webView.isOpaque = false
        webView.backgroundColor = Theme.background
        webView.scrollView.backgroundColor = Theme.background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.scrollView.isScrollEnabled = false
        webView.allowsLinkPreview = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))
    }

    // Only our own pages load in the app; https links open in Safari.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == "app" { decisionHandler(.allow); return }
        if url.scheme == "https", action.navigationType == .linkActivated { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // window.confirm / alert from the interface.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
        present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    /// Sends an event to the page: window.__nativeEvent(channel, payload).
    func emit(_ channel: String, _ payload: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: ["c": channel, "p": payload], options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { self.webView.evaluateJavaScript("(function(m){window.__nativeEvent&&window.__nativeEvent(m.c,m.p)})(\(json))") }
    }

    // MARK: Requests from the page
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { replyHandler(nil, "bad message"); return }
        let reply: (Any?) -> Void = { v in DispatchQueue.main.async { replyHandler(v ?? NSNull(), nil) } }
        switch op {
        case "info":
            var out: [String: Any] = ["version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"]
            if let s = Keychain.read(), let d = s.data(using: .utf8), let obj = try? JSONSerialization.jsonObject(with: d) { out["creds"] = obj }
            #if DEBUG
            if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-shot"), i + 1 < ProcessInfo.processInfo.arguments.count {
                out["shot"] = ProcessInfo.processInfo.arguments[i + 1]
            }
            #endif
            reply(out)
        case "saveCreds":
            Keychain.save(body["creds"] as? String ?? ""); reply(true)
        case "clearCreds":
            Keychain.clear(); reply(true)
        case "read":
            reply(Store.read(body["name"] as? String ?? ""))
        case "write":
            Store.write(body["name"] as? String ?? "", body["data"] as? String ?? "null"); reply(true)
        case "remove":
            Store.remove(body["name"] as? String ?? ""); reply(true)
        case "sizes":
            reply(["data": Store.size(), "cache": URLCache.shared.currentDiskUsage])
        case "clearCache":
            URLCache.shared.removeAllCachedResponses()
            WKWebsiteDataStore.default().removeData(ofTypes: [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache], modifiedSince: .distantPast) { reply(true) }
        case "keepAwake":
            UIApplication.shared.isIdleTimerDisabled = (body["on"] as? Bool) ?? false; reply(true)
        case "theme":
            statusStyle = (body["theme"] as? String) == "light" ? .darkContent : .lightContent
            setNeedsStatusBarAppearanceUpdate(); reply(true)
        case "copy":
            UIPasteboard.general.string = body["text"] as? String; reply(true)
        case "log":
            NSLog("[HaloPlay] %@", (body["msg"] as? String) ?? ""); reply(true)
        case "syncHttp":
            Net.syncHttp(method: body["method"] as? String ?? "GET", url: body["url"] as? String ?? "", body: body["body"] as? String ?? "") { reply($0) }
        case "speedTest":
            Net.speedTest(url: body["url"] as? String ?? "") { reply($0) }
        case "probe":
            let urls = (body["urls"] as? [String]) ?? []
            Net.probe(urls: urls, progress: { done, total in self.emit("probe:progress", ["done": done, "total": total]) }) { reply(["ok": $0]) }
        case "play":
            guard let s = body["payload"] as? String, let d = s.data(using: .utf8),
                  let payload = try? JSONDecoder().decode(PlayPayload.self, from: d) else { reply("{}"); return }
            let vc = PlayerViewController(payload: payload) { result in reply(result) }
            vc.modalPresentationStyle = .fullScreen
            present(vc, animated: true)
        default:
            replyHandler(nil, "unknown op \(op)")
        }
    }
}

/// Serves the interface from the app bundle at app://local/…, and app://local/__proxy?u=… fetches
/// provider URLs for the page without the browser's cross-site (CORS) restrictions.
final class AppSchemeHandler: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 30
        c.timeoutIntervalForResource = 300
        c.httpMaximumConnectionsPerHost = 6
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()
    private var tasks: [Int: WKURLSchemeTask] = [:]
    private var live = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        if url.path == "/__proxy" { proxy(task, url); return }
        serveFile(task, url)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        live.remove(ObjectIdentifier(task))
        for (k, v) in tasks where v === task { tasks[k] = nil; session.getAllTasks { all in all.first { $0.taskIdentifier == k }?.cancel() } }
    }

    private func serveFile(_ task: WKURLSchemeTask, _ url: URL) {
        var path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        path = path.replacingOccurrences(of: "..", with: "")
        guard let base = Bundle.main.resourceURL?.appendingPathComponent("www"),
              let data = try? Data(contentsOf: base.appendingPathComponent(path)) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!)
            task.didFinish(); return
        }
        let ext = (path as NSString).pathExtension.lowercased()
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                     "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg", "json": "application/json", "woff2": "font/woff2"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": types[ext] ?? "application/octet-stream", "Content-Length": "\(data.count)", "Cache-Control": "no-cache"])!)
        task.didReceive(data)
        task.didFinish()
    }

    private func proxy(_ task: WKURLSchemeTask, _ url: URL) {
        let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard let target = q.first(where: { $0.name == "u" })?.value, let tu = URL(string: target),
              tu.scheme == "http" || tu.scheme == "https" else {
            task.didFailWithError(URLError(.badURL)); return
        }
        var req = URLRequest(url: tu)
        req.setValue(q.first(where: { $0.name == "ua" })?.value ?? "HaloPlay/1.0", forHTTPHeaderField: "User-Agent")
        let dt = session.dataTask(with: req)
        tasks[dt.taskIdentifier] = task
        live.insert(ObjectIdentifier(task))
        dt.resume()
    }

    private func alive(_ id: Int) -> WKURLSchemeTask? {
        guard let t = tasks[id], live.contains(ObjectIdentifier(t)) else { return nil }
        return t
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let t = alive(dataTask.taskIdentifier), let reqURL = t.request.url else { completionHandler(.cancel); return }
        let http = response as? HTTPURLResponse
        var h: [String: String] = ["Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"]
        if let ct = http?.value(forHTTPHeaderField: "Content-Type") { h["Content-Type"] = ct }
        t.didReceive(HTTPURLResponse(url: reqURL, statusCode: http?.statusCode ?? 200, httpVersion: "HTTP/1.1", headerFields: h)!)
        completionHandler(.allow)
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        alive(dataTask.taskIdentifier)?.didReceive(data)
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        defer { tasks[task.taskIdentifier] = nil }
        guard let t = alive(task.taskIdentifier) else { return }
        live.remove(ObjectIdentifier(t))
        if let e = error { t.didFailWithError(e) } else { t.didFinish() }
    }
}
