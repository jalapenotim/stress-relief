// Stress Relief for macOS: takes a picture of the desktop, then covers the main screen with
// a borderless window running the game (game.html) on top of that picture.
// The same program is used for Stress Relief and Stress Relief Christmas; see build.sh.
//
// Start with --sample to skip the screen picture and play on the built-in sample desktop.
import Cocoa
import WebKit

let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Stress Relief"

/// A borderless window normally refuses the keyboard and stays below the menu bar.
final class GameWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

final class GameView: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

/// Serves the game and the desktop picture from one origin (game://app/), so that the page
/// is allowed to read the picture's pixels.
final class GameFiles: NSObject, WKURLSchemeHandler {
    let page: Data
    let desktop: Data?

    init(page: Data, desktop: Data?) {
        self.page = page
        self.desktop = desktop
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let found: (data: Data, type: String)?
        switch url.path {
        case "/index.html": found = (page, "text/html")
        case "/desktop.png": found = desktop.map { ($0, "image/png") }
        default: found = nil
        }
        guard let file = found else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(URLResponse(url: url, mimeType: file.type, expectedContentLength: file.data.count,
                                    textEncodingName: file.type == "text/html" ? "utf-8" : nil))
        task.didReceive(file.data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var window: GameWindow?
    private var webView: GameView?
    private let gameLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 1)

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let screen = NSScreen.screens.first,          // the screen with the menu bar
              let pageURL = Bundle.main.url(forResource: "game", withExtension: "html"),
              let page = try? Data(contentsOf: pageURL) else {
            NSApp.terminate(nil)
            return
        }
        var desktop: Data?
        if !CommandLine.arguments.contains("--sample") {
            if CGPreflightScreenCaptureAccess() {
                desktop = pictureOfMainScreen()
            } else if !playWithoutPermission() {
                NSApp.terminate(nil)
                return
            }
        }
        openGame(on: screen, files: GameFiles(page: page, desktop: desktop))
    }

    /// Asks for Screen Recording access. Returns true to play on the sample desktop instead.
    private func playWithoutPermission() -> Bool {
        CGRequestScreenCaptureAccess()                      // adds the app to the list in System Settings
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "\(appName) needs a picture of your desktop to smash"
        alert.informativeText = "Turn on \(appName) in System Settings > Privacy & Security > Screen Recording, "
            + "then open it again. The picture stays on this Mac and is thrown away when you quit. "
            + "Your real files and windows are never touched."
        alert.addButton(withTitle: "Open System Settings")
        alert.addButton(withTitle: "Play on a Sample Desktop")
        alert.addButton(withTitle: "Quit")
        switch alert.runModal() {
        case .alertFirstButtonReturn:
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") {
                NSWorkspace.shared.open(url)
            }
            return false
        case .alertSecondButtonReturn:
            return true
        default:
            return false
        }
    }

    private func pictureOfMainScreen() -> Data? {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("stress-relief-\(UUID().uuidString).png")
        defer { try? FileManager.default.removeItem(at: file) }
        let tool = Process()
        tool.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        tool.arguments = ["-x", "-m", "-t", "png", file.path]   // silent, main screen only
        do { try tool.run() } catch { return nil }
        tool.waitUntilExit()
        return try? Data(contentsOf: file)
    }

    private func openGame(on screen: NSScreen, files: GameFiles) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(files, forURLScheme: "game")
        config.userContentController.add(self, name: "app")
        config.mediaTypesRequiringUserActionForPlayback = []

        let view = GameView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: config)
        view.autoresizingMask = [.width, .height]
        view.alphaValue = 0                                  // shown when the page says it is ready

        let win = GameWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        win.isReleasedWhenClosed = false
        win.backgroundColor = NSColor(red: 0.09, green: 0, blue: 0.21, alpha: 1)
        win.level = gameLevel
        win.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        win.contentView?.addSubview(view)
        win.setFrame(screen.frame, display: true)
        window = win
        webView = view

        if let url = URL(string: "game://app/index.html") { view.load(URLRequest(url: url)) }
        NSApp.presentationOptions = [.hideDock, .hideMenuBar]
        NSApp.activate(ignoringOtherApps: true)
        win.makeKeyAndOrderFront(nil)
        win.makeFirstResponder(view)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        switch message.body as? String {
        case "ready": webView?.alphaValue = 1
        case "quit": NSApp.terminate(nil)
        default: break
        }
    }

    // Let other apps come to the front after Cmd-Tab.
    func applicationDidResignActive(_ notification: Notification) { window?.level = .normal }
    func applicationDidBecomeActive(_ notification: Notification) {
        window?.level = gameLevel
        window?.makeKeyAndOrderFront(nil)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)

let appMenu = NSMenu()
appMenu.addItem(withTitle: "Quit \(appName)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
let appMenuItem = NSMenuItem()
appMenuItem.submenu = appMenu
let mainMenu = NSMenu()
mainMenu.addItem(appMenuItem)
app.mainMenu = mainMenu

app.run()
