import AppKit

let target = URL(fileURLWithPath: "/Applications/ChatGPT.app", isDirectory: true)
let helper = Bundle.main.url(forResource: "launch-codex-dashboard", withExtension: "command")!
let options = Array(CommandLine.arguments.dropFirst())
let reminderKey = "lastRestartOffer"

private let useChinese: Bool = {
    let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex/codex-dashboard-prefs.json")
    if let info = try? file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]),
       info.isRegularFile == true, info.isSymbolicLink == false, (info.fileSize ?? 0) <= 16384,
       let data = try? Data(contentsOf: file),
       let values = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
       let language = values["language"] as? String, language != "auto" {
        return language.hasPrefix("zh")
    }
    return Locale.preferredLanguages.first?.hasPrefix("zh") == true
}()

func localized(_ zh: String, _ en: String) -> String { useChinese ? zh : en }

func desktopApp() -> NSRunningApplication? {
    let matches = NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex")
        .filter { $0.bundleURL?.standardizedFileURL == target.standardizedFileURL && !$0.isTerminated }
    return matches.count == 1 ? matches.first : nil
}

func identity(_ app: NSRunningApplication) -> String? {
    guard let started = app.launchDate else { return nil }
    return "\(app.processIdentifier)-\(Int(started.timeIntervalSince1970))"
}

func reminderTarget() -> NSRunningApplication? {
    guard options.count == 2, let pid = Int32(options[1]),
          let app = desktopApp(), app.processIdentifier == pid,
          let key = identity(app) else { return nil }
    guard UserDefaults.standard.string(forKey: reminderKey) != key else { return nil }
    return app
}

func runHelper(_ mode: String) -> (Int32, String) {
    let task = Process()
    let pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: "/bin/bash")
    task.arguments = [helper.path, mode]
    task.standardOutput = pipe
    task.standardError = pipe
    do {
        try task.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        return (task.terminationStatus, String(decoding: data, as: UTF8.self))
    } catch { return (1, error.localizedDescription) }
}

if CommandLine.arguments.dropFirst().contains("--check") {
    let (code, message) = runHelper("--check")
    print(message, terminator: "")
    exit(code)
}
if options.first == "--check-recovery" {
    print(reminderTarget() == nil ? "Skip" : "Candidate")
    exit(0)
}

final class Launcher: NSObject, NSApplicationDelegate {
    var deadline = Date()
    func applicationDidFinishLaunching(_ notification: Notification) {
        if options.first == "--recover" {
            // Background checks are read-only. Never reopen an app that the user closed.
            let (code, message) = runHelper("--check")
            guard code == 0, message.contains("restart required"),
                  let app = reminderTarget() else { NSApp.terminate(nil); return }
            confirm(app)
            return
        }
        deadline = Date().addingTimeInterval(7)
        launch()
    }
    func launch(afterQuit: Bool = false) {
        DispatchQueue.global(qos: .userInitiated).async {
            let (code, message) = runHelper("--dock")
            DispatchQueue.main.async {
                if code == 0 { NSApp.terminate(nil); return }
                if code == 75 && !afterQuit { self.confirm(); return }
                // At login the per-user LaunchAgent can still be starting.
                if code == 1 && Date() < self.deadline &&
                    (message.contains("service is not loaded") || message.contains("Unexpected local service")) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.launch(afterQuit: afterQuit) }
                    return
                }
                self.showError(code == 75 ? localized("ChatGPT 仍在运行，请稍后再试。", "ChatGPT is still running. Try again later.") : message)
            }
        }
    }
    func showError(_ detail: String) {
        let alert = NSAlert()
        alert.messageText = localized("暂时无法连接 Codex 仪表盘", "Unable to connect to Codex Dashboard")
        alert.informativeText = detail
        alert.addButton(withTitle: localized("知道了", "OK"))
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
        NSApp.terminate(nil)
    }
    func confirm(_ candidate: NSRunningApplication? = nil) {
        guard let app = candidate ?? desktopApp() else {
            showError(localized("无法唯一确认正在运行的 ChatGPT。请手动退出后重新点启动器。", "Could not identify a single running ChatGPT window. Quit ChatGPT manually and try the launcher again."))
            return
        }
        if let key = identity(app) { UserDefaults.standard.set(key, forKey: reminderKey) }
        let alert = NSAlert()
        alert.messageText = localized("重启 ChatGPT 并启用仪表盘？", "Restart ChatGPT and enable the dashboard?")
        alert.informativeText = localized("这次启动没有启用仪表盘。重启可能中断正在运行的任务，请先保存草稿。选择暂不重启后，本次运行不再提醒。稍后可点 Dock 的 Codex Dashboard。", "ChatGPT started without the dashboard. Restarting may interrupt active tasks. Save drafts first. If you choose Not now, you will only be asked again if you click Codex Dashboard in the Dock or relaunch ChatGPT.")
        alert.addButton(withTitle: localized("暂不重启", "Not now"))
        alert.addButton(withTitle: localized("重启并启用", "Restart and enable"))
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertSecondButtonReturn else {
            if candidate == nil { app.activate(options: []) }
            NSApp.terminate(nil)
            return
        }
        guard !app.isTerminated, desktopApp()?.processIdentifier == app.processIdentifier else {
            NSApp.terminate(nil)
            return
        }
        let (code, message) = runHelper("--check")
        guard code == 0, message.contains("restart required") else {
            if code != 0 { showError(message) } else { NSApp.terminate(nil) }
            return
        }
        guard app.terminate() else {
            showError(localized("ChatGPT 未退出。请手动退出后再点启动器。", "ChatGPT did not quit. Quit manually and try the launcher again."))
            return
        }
        waitForExit(app, until: Date().addingTimeInterval(30))
    }
    func waitForExit(_ app: NSRunningApplication, until end: Date) {
        if app.isTerminated { launch(afterQuit: true); return }
        if Date() >= end { showError(localized("等待退出超时，未强制关闭 ChatGPT。", "The request timed out. ChatGPT was left running.")); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.waitForExit(app, until: end) }
    }
}

let launcher = Launcher()
let application = NSApplication.shared
application.delegate = launcher
application.run()
