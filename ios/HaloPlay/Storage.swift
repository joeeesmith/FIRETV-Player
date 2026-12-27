import Foundation
import Security

/// The IPTV login, kept in the iOS Keychain (this device only).
enum Keychain {
    private static let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "HaloPlay", kSecAttrAccount as String: "connection"]
    static func save(_ value: String) {
        SecItemDelete(base as CFDictionary)
        var q = base
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
    static func read() -> String? {
        var q = base
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func clear() { SecItemDelete(base as CFDictionary) }
}

/// JSON files in Application Support/Data (catalogue, library, settings, profiles…).
enum Store {
    static var dir: URL = {
        let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Data", isDirectory: true)
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        var v = u; var rv = URLResourceValues(); rv.isExcludedFromBackup = false; try? v.setResourceValues(rv)
        return u
    }()
    private static func file(_ name: String) -> URL {
        let safe = name.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "_" || $0 == "-" || $0 == "@" }
        return dir.appendingPathComponent(String(String.UnicodeScalarView(safe)) + ".json")
    }
    static func read(_ name: String) -> String? { try? String(contentsOf: file(name), encoding: .utf8) }
    static func write(_ name: String, _ data: String) { try? data.write(to: file(name), atomically: true, encoding: .utf8) }
    static func remove(_ name: String) { try? FileManager.default.removeItem(at: file(name)) }
    static func size() -> Int {
        let files = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }
}

/// Remembers providers whose HLS doesn't work, so their channels open straight away with the plain stream. Forgotten after 3 days.
enum LiveMemory {
    private static let key = "liveTS"
    private static var all: [String: Double] { UserDefaults.standard.dictionary(forKey: key) as? [String: Double] ?? [:] }
    static func prefersTS(_ host: String) -> Bool { Date().timeIntervalSince1970 - (all[host] ?? 0) < 3 * 86400 }
    static func set(_ host: String, ts: Bool) {
        var a = all
        if ts { a[host] = Date().timeIntervalSince1970 } else if a.removeValue(forKey: host) == nil { return }
        UserDefaults.standard.set(a, forKey: key)
    }
}

/// Network jobs the page can't do itself.
enum Net {
    static let ua = "HaloPlay/1.0 (iPhone)"

    /// Device sync (Firestore only).
    static func syncHttp(method: String, url: String, body: String, done: @escaping ([String: Any]) -> Void) {
        guard url.hasPrefix("https://firestore.googleapis.com/"), let u = URL(string: url) else { done(["status": 0, "error": "Not allowed"]); return }
        var r = URLRequest(url: u, timeoutInterval: 20)
        r.httpMethod = method
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if method != "GET" && method != "DELETE" { r.httpBody = body.data(using: .utf8) }
        URLSession.shared.dataTask(with: r) { data, resp, err in
            if let e = err { done(["status": 0, "error": e.localizedDescription]); return }
            done(["status": (resp as? HTTPURLResponse)?.statusCode ?? 0, "body": String(data: data ?? Data(), encoding: .utf8) ?? ""])
        }.resume()
    }

    /// Downloads for ~7 seconds and reports the speed (ignoring the first second while it ramps up).
    static func speedTest(url: String, done: @escaping ([String: Any]) -> Void) {
        guard let u = URL(string: url) else { done(["error": "Bad address"]); return }
        let m = Meter(stopAfter: 7, maxBytes: 120 * 1024 * 1024) { bytes, secs, err in
            if bytes == 0 { done(["error": err ?? "No data received"]); return }
            done(["mbps": secs > 0 ? Double(bytes) * 8 / secs / 1e6 : 0])
        }
        m.start(u)
    }

    /// Checks each copy of a channel in turn (one connection at a time): working = 48 KB arrives within 6 s.
    static func probe(urls: [String], progress: @escaping (Int, Int) -> Void, done: @escaping ([Bool]) -> Void) {
        var out: [Bool] = []
        func next(_ i: Int) {
            if i >= urls.count { DispatchQueue.main.async { done(out) }; return }
            guard let u = URL(string: urls[i]) else { out.append(false); next(i + 1); return }
            let m = Meter(stopAfter: 6, maxBytes: 48 * 1024, measureFrom: 0) { bytes, _, _ in
                out.append(bytes >= 48 * 1024)
                DispatchQueue.main.async { progress(i + 1, urls.count) }
                next(i + 1)
            }
            m.start(u)
        }
        next(0)
    }
}

/// Streams a URL for a while, counting bytes.
final class Meter: NSObject, URLSessionDataDelegate {
    private let stopAfter: TimeInterval, maxBytes: Int, measureFrom: TimeInterval
    private let done: (Int, Double, String?) -> Void
    private var session: URLSession?
    private var t0 = Date(), markAt: Date?, markBytes = 0, total = 0, finished = false
    private static var running = Set<Meter>()

    init(stopAfter: TimeInterval, maxBytes: Int, measureFrom: TimeInterval = 1, done: @escaping (Int, Double, String?) -> Void) {
        self.stopAfter = stopAfter; self.maxBytes = maxBytes; self.measureFrom = measureFrom; self.done = done
    }
    func start(_ url: URL) {
        Meter.running.insert(self)
        let s = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
        session = s
        var r = URLRequest(url: url, timeoutInterval: stopAfter + 2)
        r.setValue(Net.ua, forHTTPHeaderField: "User-Agent")
        t0 = Date()
        s.dataTask(with: r).resume()
        DispatchQueue.global().asyncAfter(deadline: .now() + stopAfter + 0.5) { [weak self] in self?.finish(nil) }
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        total += data.count
        let el = Date().timeIntervalSince(t0)
        if markAt == nil && el >= measureFrom { markAt = Date(); markBytes = total - data.count }
        if el >= stopAfter || total >= maxBytes { finish(nil) }
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) { finish(error?.localizedDescription) }
    private func finish(_ err: String?) {
        objc_sync_enter(self); defer { objc_sync_exit(self) }
        if finished { return }
        finished = true
        session?.invalidateAndCancel()
        let end = Date()
        let secs = markAt.map { end.timeIntervalSince($0) } ?? end.timeIntervalSince(t0)
        let bytes = markAt != nil ? total - markBytes : total
        done(total == 0 ? 0 : (measureFrom == 0 ? total : bytes), secs, err)
        DispatchQueue.main.async { Meter.running.remove(self) }
    }
}
