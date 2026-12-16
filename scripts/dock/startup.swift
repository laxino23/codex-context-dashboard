import AppKit
import Security

// Opt-in companion to the existing, confirmation-only dashboard service.
let bundleID = "com.openai.codex"
let target = "/Applications/ChatGPT.app"
let executable = target + "/Contents/MacOS/ChatGPT"
let home = FileManager.default.homeDirectoryForCurrentUser
let helper = home.appendingPathComponent("Applications/Codex Dashboard.app/Contents/Resources/launch-codex-dashboard.command")
let state = home.appendingPathComponent("Library/Application Support/Codex Dashboard/startup.json")
let deadline: TimeInterval = 8

func output(_ path: String, _ args: [String]) -> String? {
    let task = Process()
    let pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: path)
    task.arguments = args
    task.standardOutput = pipe
    task.standardError = FileHandle.nullDevice
    do { try task.run() } catch { return nil }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard task.terminationStatus == 0 else { return nil }
    return String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
}

struct Session: Codable {
    let id: String
    var lastAttempt: Date?

    func save() throws {
        try JSONEncoder().encode(self).write(to: state, options: .atomic)
    }
}

func currentSession() throws -> (Session, Bool) {
    var id: SecuritySessionId = 0
    guard SessionGetInfo(callerSecuritySession, &id, nil) == 0, id != 0,
          let boot = output("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"]), !boot.isEmpty
    else { throw CocoaError(.fileReadUnknown) }
    let key = "\(boot)/\(id)"
    if FileManager.default.fileExists(atPath: state.path) {
        let saved = try JSONDecoder().decode(Session.self, from: Data(contentsOf: state))
        if saved.id == key { return (saved, false) }
    }
    let session = Session(id: key)
    try session.save() // Consume login before opening anything, including after a crash.
    return (session, true)
}

func running() -> [NSRunningApplication] {
    NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).filter { !$0.isTerminated }
}

func eligible(_ app: NSRunningApplication) -> Bool {
    let apps = running()
    guard apps.count == 1, apps.first == app, !app.isTerminated,
          app.bundleURL?.standardizedFileURL.path == URL(fileURLWithPath: target).standardizedFileURL.path,
          app.executableURL?.standardizedFileURL.path == URL(fileURLWithPath: executable).standardizedFileURL.path,
          let start = app.launchDate else { return false }
    return (0...deadline).contains(Date().timeIntervalSince(start))
}

func missingFlags(_ app: NSRunningApplication) -> Bool {
    // Only inspect this process. Never persist its arguments or relaunch with a URL.
    guard let command = output("/bin/ps", ["-ww", "-p", String(app.processIdentifier), "-o", "command="]),
          command == executable || command.hasPrefix(executable + " ") else { return false }
    return !command.contains("--remote-debugging")
}

func check() -> String? {
    output("/bin/bash", [helper.path, "--check"])
}

func openDashboard() {
    guard running().isEmpty else { return }
    // --dock checks service and port ownership and cannot quit a running app.
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/bin/bash")
    task.arguments = [helper.path, "--dock"]
    task.standardOutput = FileHandle.nullDevice
    task.standardError = FileHandle.nullDevice
    task.terminationHandler = { process in
        if process.terminationStatus != 0 { NSLog("Dashboard launch returned %d", process.terminationStatus) }
    }
    do { try task.run() } catch { NSLog("Dashboard launcher unavailable") }
}

func later(_ delay: TimeInterval, _ action: @escaping () -> Void) {
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: action)
}

final class Startup {
    var session: Session
    var loginPending: Bool
    var observed: NSRunningApplication?

    init(_ session: Session, login: Bool) {
        self.session = session
        loginPending = login
    }

    func login(_ tries: Int = 20) {
        guard loginPending, running().isEmpty, tries > 0 else { return }
        if check() == nil {
            later(1) { self.login(tries - 1) }
            return
        }
        loginPending = false
        openDashboard()
    }

    func launched(_ app: NSRunningApplication) {
        guard app.bundleIdentifier == bundleID else { return }
        loginPending = false
        // Workspace can publish the notification before its running list updates.
        guard observed != app else { return }
        observed = app
        // Give the normal listener time to bind before the first preflight.
        later(1) { self.inspect(app, confirmed: false) }
    }

    func inspect(_ app: NSRunningApplication, confirmed: Bool) {
        guard observed == app, eligible(app),
              session.lastAttempt.map({ Date().timeIntervalSince($0) >= 60 }) ?? true,
              missingFlags(app) else { return }
        let missing = check()?.hasSuffix("restart required.") == true
        if !missing || !confirmed || !app.isFinishedLaunching {
            later(0.6) { self.inspect(app, confirmed: missing) }
            return
        }
        guard eligible(app), missingFlags(app) else { return }
        session.lastAttempt = Date()
        do { try session.save() } catch { return }
        guard eligible(app), app.terminate() else { return }
        NSLog("Requested one normal restart during dashboard startup")
        waitForExit(app, until: Date().addingTimeInterval(8))
    }

    func waitForExit(_ app: NSRunningApplication, until limit: Date) {
        guard observed == app, Date() < limit else { return }
        if app.isTerminated { openDashboard(); return }
        later(0.2) { self.waitForExit(app, until: limit) }
    }
}

let enrolling = CommandLine.arguments.dropFirst() == ["--enroll"]
guard enrolling || CommandLine.arguments.count == 1 else { exit(2) }
guard let (session, login) = try? currentSession() else {
    // An unreadable marker must not trigger a crash loop or unexpected relaunch.
    NSLog("Dashboard startup could not verify the login session")
    exit(enrolling ? 1 : 0)
}
if enrolling { exit(0) }
let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
let startup = Startup(session, login: login)
let observer = NSWorkspace.shared.notificationCenter.addObserver(
    forName: NSWorkspace.didLaunchApplicationNotification, object: nil, queue: .main
) { event in
    if let app = event.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication {
        startup.launched(app)
    }
}
for app in running() { startup.launched(app) }
startup.login()
application.run()
