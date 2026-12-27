import UIKit
import AVFoundation

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    /// The player switches this to landscape while it's open.
    static var orientationLock: UIInterfaceOrientationMask = .all

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback, options: [])
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.backgroundColor = Theme.background
        w.rootViewController = WebViewController()
        w.makeKeyAndVisible()
        window = w
        #if DEBUG
        // Tests: -playtest <file with a payload> opens the player by itself and writes what happens to Documents/play.log.
        let a = ProcessInfo.processInfo.arguments
        if let i = a.firstIndex(of: "-playtest"), i + 1 < a.count, let d = Data(base64Encoded: a[i + 1]), let p = try? JSONDecoder().decode(PlayPayload.self, from: d) {
            UserDefaults.standard.removeObject(forKey: a.contains("-keep") ? "none" : "liveTS")
            PlayerViewController.tracing = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                let vc = PlayerViewController(payload: p) { _ in }
                vc.modalPresentationStyle = .fullScreen
                w.rootViewController?.present(vc, animated: false)
            }
        }
        #endif
        return true
    }

    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        AppDelegate.orientationLock
    }
}

enum Theme {
    static let background = UIColor(red: 5 / 255, green: 13 / 255, blue: 24 / 255, alpha: 1)
    static let red = UIColor(red: 199 / 255, green: 0, blue: 0, alpha: 1)
    static let pale = UIColor(red: 208 / 255, green: 211 / 255, blue: 1, alpha: 1)
    static let jade = UIColor(red: 0, green: 224 / 255, blue: 126 / 255, alpha: 1)
    static let glass = UIColor(red: 208 / 255, green: 211 / 255, blue: 1, alpha: 0.16)
}
