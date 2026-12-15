import Foundation

typealias Tile = [String:Any]
let domain = "com.apple.dock" as CFString
let key = "persistent-apps" as CFString
let folder = FileManager.default.homeDirectoryForCurrentUser
let original = URL(fileURLWithPath: "/Applications/ChatGPT.app", isDirectory: true)
let launcher = folder.appendingPathComponent("Applications/Codex Dashboard.app", isDirectory: true)
let previous = folder.appendingPathComponent("Applications/ChatGPT AGY.app", isDirectory: true)
let backup = folder.appendingPathComponent("Library/Application Support/Codex Dashboard/original-tile.plist")
let mode = CommandLine.arguments.last
let restore = mode == "--restore" || mode == "--test-restore"
let upgrade = mode == "--upgrade" || mode == "--test-upgrade"
let source = restore ? launcher : (upgrade ? previous : original)
let dest = restore ? original : launcher
func fail(_ text: String) -> Never {
    FileHandle.standardError.write(Data((text+"\n").utf8))
    exit(1)
}
func read() -> [Tile] {
    guard CFPreferencesAppSynchronize(domain), let items = CFPreferencesCopyAppValue(key,domain) as? [Tile] else { fail("Dock is unavailable.") }
    return items
}
func path(_ item: Tile) -> String? {
    guard let data = item["tile-data"] as? Tile, let file = data["file-data"] as? Tile,
          let raw = file["_CFURLString"] as? String else { return nil }
    return URL(string:raw)?.standardizedFileURL.path
}
func verify(_ items: [Tile]) {
    let indexes = items.indices.filter { path(items[$0]) == launcher.path }
    guard indexes.count == 1, let i = indexes.first, !items.contains(where:{path($0)==original.path}) else {fail("Launcher pin unavailable.")}
    print("Verified launcher in Dock slot \(i+1).")
}
let items = read()
if mode == "--verify" { verify(items); exit(0) }
guard upgrade || restore || mode == "--install" || mode == "--test-install" else {fail("Expected --install, --upgrade or --restore.")}
let ids = items.indices.filter { path(items[$0]) == source.path }
guard ids.count == 1, let index = ids.first, !items.contains(where:{path($0)==dest.path}),
      Bundle(url: original)?.bundleIdentifier == "com.openai.codex",
      Bundle(url: launcher)?.bundleIdentifier == "local.codex.dashboard.launcher" || restore
else {fail("Dock selection changed or app missing. Nothing changed.")}
var changed = items
if upgrade {
    guard let data = items[index]["tile-data"] as? Tile,
          data["bundle-identifier"] as? String == "local.codex.dashboard.launcher",
          !items.contains(where:{path($0)==original.path}) else { fail("Unexpected launcher pin.") }
}
if restore {
    let data = try Data(contentsOf: backup)
    guard let tile = try PropertyListSerialization.propertyList(from:data,format:nil) as? Tile,
          path(tile) == original.path else { fail("Invalid backup.") }
    changed[index] = tile
} else {
    var tile = items[index]
    tile["tile-data"] = [
        "file-data":["_CFURLString":launcher.absoluteString,"_CFURLStringType":15],
        "file-label":"Codex Dashboard","file-type":41,"bundle-identifier":"local.codex.dashboard.launcher"
    ] as Tile
    changed[index] = tile
}
guard path(changed[index]) == dest.path else { fail("Invalid Dock tile.") }
print("Dock slot \(index+1) · \(source.lastPathComponent) → \(dest.lastPathComponent)")
if mode?.hasPrefix("--test-") == true { exit(0) }
if !restore && !upgrade {
    try FileManager.default.createDirectory(at:backup.deletingLastPathComponent(),withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    let data = try PropertyListSerialization.data(fromPropertyList:items[index],format:.binary,options:0)
    try data.write(to:backup,options:.atomic)
}
guard (items as NSArray).isEqual(to:read()) else { fail("Dock changed while preparing update.") }
CFPreferencesSetAppValue(key,changed as CFArray,domain)
guard (changed as NSArray).isEqual(to:read()) else {fail("Could not confirm the Dock preference.")}
print("Saved. All other pins unchanged.")
