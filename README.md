# Codex Dashboard for ChatGPT Desktop

[Codex Dashboard](https://github.com/laxino23/codex-context-dashboard) adds usage, quota and Git controls to the ChatGPT Desktop composer on macOS. The GitHub icons on dashboard cards open this repository. The GitHub section of the Code menu opens the current project. Use [Issues](https://github.com/laxino23/codex-context-dashboard/issues) for feedback. No ChatGPT application files are modified.

## Language

Open the context chip in the composer, then use the language menu at the bottom of the card. Select **English**, **简体中文**, or **Follow ChatGPT**. New installations follow the host language. The companion uses the page language, falling back to the browser locale. Chinese locales select Simplified Chinese and other locales select English. Existing manual choices are preserved. The standalone preview follows the browser and does not change the desktop preference.

The setting applies to dashboard cards, turn reports, Git and GitHub actions, prompt templates (including both new-chat options), and new side chat questions. Existing drafts and messages stay intact. Other dashboard translations remain available. The companion tools use Simplified Chinese for Chinese selections and English for the rest. In automatic mode the Dock launcher uses the macOS language because it runs outside ChatGPT.

## Automatic updates

If you already use the macOS login service and Dock launcher, enable updates once from a clean, signed main checkout. This requires Node 22+, Git with SSH signature support and the Apple command line tools. Finish any temporary side chats, Next requests and prompt edits first. The one-time upgrade replaces the companion and launcher, keeps backups beside the installation and restarts only the companion.

```sh
git clone https://github.com/laxino23/codex-context-dashboard.git
cd codex-context-dashboard
bash scripts/enable-updates.command
```

While the desktop toolbar is mounted, the installed service checks GitHub on startup and every 6 hours. The **Update** button appears to the left of **Next** only after a new build has downloaded and passed verification. A one-time notice appears when the toolbar is idle. Installation starts automatically after eight seconds, or you can click **Update** to skip the wait. Hiding the button in Settings also suppresses the notice. Use **Usage → Diagnostics → Check for updates** to check manually or see the last check time. Checks within 30 seconds reuse the last result. Preview and development runs do not check for updates. Only the public dashboard repository is queried. The service does not upload chats, preferences or project files.

A verified build waits for Settings, Usage, menus, temporary side chats (including hidden chats), prompt previews, pending prompt undo and Next requests to clear. The toolbar briefly disappears while macOS restarts its background service. ChatGPT stays open and the native draft remains in place. The previous version stays active if the download or preflight fails. A new build must complete three mounted refreshes within 45 seconds. If it crashes or times out, the login service returns to the last working build and skips the failed commit.

### Publishing

Push a descendant of the installed commit to **main**. The tip must have an SSH commit signature from the publisher key pinned in `src/updates.js`. A version bump or GitHub Release is optional. The build ID includes the short commit hash. Unsigned commits, GitHub web merges signed by a different key, and rewritten history that omits the installed commit are rejected. Keep the private signing key outside the repository and back it up securely. Review the entire change before signing.

Hot updates cover the 1.x Node service and composer UI. The bootstrap (`src/index.js` and `src/release.js`), installed launcher, diagnostic scripts and vendor files stay in place. Changes to those components or the vendor manifest require an installer upgrade. Runtime files must be regular files directly under `src/`. Updates never run package installation scripts or modify a user's Git checkout.

## Local checkout

This repository tracks the source snapshot. The running LaunchAgent and launcher scripts use the installed copy at `~/.gemini/antigravity/scratch/codex-context-dashboard`. Editing the checkout does not update that installation.

The renderer modules and their MIT licenses are included in `vendor/`. Verify them with:

```sh
shasum -a 256 -c vendor.sha256
```

The installed service remains separate from this checkout. The signed hot updater keeps the installed renderer files and checks their hashes. Changing these files requires an installer upgrade.

## Optional login launch and automatic recovery

On Apple Silicon Macs with the existing Dashboard service and Dock launcher, run `bash scripts/enable-startup.command` once to opt in. This installs a separate per-user LaunchAgent. Installation leaves the current session open. At the next macOS login it waits for the service and starts ChatGPT through the Dashboard helper. Quitting ChatGPT later leaves it closed until you open it again or log back in.

The agent listens for desktop launches, including updater relaunches. During the first eight seconds it can request one normal quit if the only matching ChatGPT process lacks debugging flags, two checks confirm the missing port and the desktop reports that its startup critical path has completed. The agent checks the beginning of the current process's local desktop log for this event. Missing, stale or late events leave the app open. The agent waits up to 30 seconds for the main process to exit before reopening through the Dashboard launcher. It never force quits. Wait for the toolbar before typing or starting a task, as a restart can interrupt early work and the agent does not replay deep links. A 60-second cooldown survives agent restarts. Older sessions and unsuccessful recoveries retain the standard restart prompt.

To disable both features without affecting the toolbar or the Dock launcher, run the following in Terminal.

```sh
launchctl disable "gui/$(id -u)/local.codex.dashboard.startup"
launchctl bootout "gui/$(id -u)/local.codex.dashboard.startup"
```

To re-enable them, run `launchctl enable "gui/$(id -u)/local.codex.dashboard.startup"` and log in again.

## Using the dashboard

The login service checks for an ordinary ChatGPT launch when disconnected. Two consecutive 12-second checks with one matching desktop process trigger a read-only preflight. If the port is absent, Codex Dashboard offers a restart once per app launch. Cancelling leaves all sessions running. Clicking the Dock launcher can request the choice again. The app checks the process and connection again after confirmation. The service does not automatically quit ChatGPT or open it after the user has closed it.

The dashboard checks the active composer row and its inner bar. Three consecutive missing-bar checks on the same visible row trigger a local strip rebuild, rate-limited to once every 30 seconds. The usage dialog is left intact. Connection and mount transitions are logged separately.

- Use the pinned Codex Dashboard launcher in ~/Applications. A cold launch starts the original ChatGPT with local debugging enabled and the per-user LaunchAgent attaches the dashboard. A connected instance is reused. Starting the original app from Finder, login restoration, or a deep link can omit the flags. In that case the launcher offers a normal restart with cancellation selected by default. It never force quits the app.
- Run `scripts/launch-codex-dashboard.command --check` to distinguish a running service from an attached dashboard without changing the session. The standalone command without flags requests a normal restart directly.
- The signed launcher contains a copy of the script. Build into an empty directory with `bash scripts/dock/build.sh /absolute/output/directory` when updating it. Use `swift scripts/dock/pin.swift --upgrade` to update a previously pinned launcher after installing `~/Applications/Codex Dashboard.app`. Use `swift scripts/dock/pin.swift --verify` to check the Dock entry. To restore the original pin use `swift scripts/dock/pin.swift --restore` and refresh the Dock. The backup holds only the replaced tile.
- The connection check requires a loopback-only listener belonging to the expected app. The local debugging port gives other local processes control over the desktop app. Keep the port on loopback and only use this with trusted local software.
- Hover over the rate, token and cache, quota, or context chip. The context card contains display settings. The compact control only stages /compact in an empty, idle composer. Review and send it yourself.
- Completed assistant turns have reports above their action buttons. Hover for detail. No report is created for a user message, a cancelled turn, or a reply without a matching completed turn ID.

### Dot

In the main desktop window, Dot shows a single row above its native composer. The quota ring shows the signed-in **Codex** account limits. **Usage** opens local Codex statistics across accounts. Neither measures the cost of the current Dot conversation. The desktop messages inspected for this integration provided no verified context size, token counts or generation timings, so Dot omits those figures.

Use **Optimize prompt** to preview a rewrite, **Prompts** to edit a draft, and the gear to open shared dashboard settings. On narrow panes the tools collapse to icons. Switching Dot rooms discards pending rewrites and undo history. Dot keeps room identifiers in the renderer and leaves project actions, Next, handoffs and side chats to Codex.

## Usage and diagnostics

Choose **Usage** (用量) beside Code. The five sections show the overview, chats, requests, models and diagnostics. **Layout** switches between tabs and a scrollable view. Multiple sections can stay open. The layout and open sections persist across launches. The original cache card still opens its historical charts.

- Filter by today, the last seven calendar days, this month or all time (UTC+8). The daily chart displays up to seven days. The account quota always refers to the current account and current limit window.
- Select a session for its requests. Session aliases change when the service restarts. Tables show ten rows per page. Input includes cache reads. Request records use per-request usage, never the cumulative turn counter. Logs with only a cumulative total count on their last activity date and have no individual request rows.
- Detailed statistics refresh about every ten seconds while visible. They are excluded from the HTTP preview. The companion only returns the requested page and omits message bodies, thread IDs, filenames and project paths from these tables.
- **Diagnostics** checks the service, ChatGPT connection, composer mount, quota age, log index and active chat match. **Check now** rechecks the current state without issuing another quota request. For a quota refresh, use the quota card.
- If the widget is missing, run `bash scripts/doctor.command` from this checkout or double-click the installed diagnostic command. It checks the LaunchAgent, service version, connection, mount, component hashes, log directory and quota API. The API check makes a separate read using the signed-in CLI. It does not restart apps, send chat messages, or change preferences. A failed check exits with status 1.

## Quick controls

**Auto-expand work details** opens the collapsed work summary for Codex turns. It starts off and respects manual collapses. The other Pulse block types are specific to Antigravity.

Open **Settings** from the context card. **Quick tools** lets you recolor, hide or reorder Code, Usage, Update, Next, Optimize prompt and Prompts. Drag a row or use the arrow buttons. These choices are separate from the status bar layout. Both bars share the appearance and button style. **Reset** restores both layouts and their colors.

**Weekly quota** follows the quota color until you choose a separate color. Low quota and high context use retain their warning colors. **Tokens & cache** can show either value or both. The hit rate supports a fixed color or automatic thresholds.

In new chats, the native location, project and more controls share the toolbar with quick tools. The location and project menus follow the dashboard colors and use Chinese or English for standard labels. The app still handles search, keyboard navigation and selection. Project names and paths stay as entered. Narrow windows place the controls on a separate row. Existing chats keep their original composer layout.

In a new local project chat, the dashboard matches the selected project ID to a single registered folder in the desktop app's local settings database. Git and GitHub details are read locally before the first message. Branch changes and side chats still require an established chat with a matching session log. Remote, missing and ambiguous project selections stay unrecognized. The dashboard never guesses from a display name or the last chat.

When the floating summary is visible, the dashboard keeps the transcript and composer centered together while there is room for both the conversation and the summary. Narrow panes retain the space needed for the summary. Opening a file panel is unnecessary.

**Code** (代码) combines Git and GitHub on the left. The toolbar shows the changed file count and, when space permits, the current branch. Open the menu for branch details and GitHub actions. Missing integrations offer setup prompts. The branch section copies the active branch name, refreshes local data, switches a clean checkout, or creates a branch. Never force-switch, auto-stash, fetch or push. Repositories with custom local conversion filters require a manual check. Counts refresh every ten seconds. The Git count includes untracked files and counts a staged file with further edits once. The GitHub count compares files in HEAD and the locally cached upstream commit. Its menu shows commit divergence.

**Prompts → Open a side chat** (指令 → 临时侧聊) opens a temporary read-only panel on the right. Only pressing Send or Enter in that panel runs the bundled Codex CLI with --ephemeral and the matched local working directory. It uses the signed-in account and consumes quota. The CLI receives only the new question and up to six earlier questions and answers from this panel, subject to a size limit. It can read project files. Switching chats hides the panel. Returning to that chat restores its messages, draft and pending answer without stealing focus. Questions can finish in the background. Different chats have separate panels even in the same project. Closing or stopping a panel clears only that panel. Side chats live in memory only. A change of project directory clears the affected panel. A desktop connection loss or restart clears the service sessions. Git actions still require the original active project connection. No question is submitted from the HTTP preview.

**Next** (下一步) accepts a visible gray suggestion as an editable draft without requesting another generation. With an empty composer, it drafts a follow-up in the dashboard language based on the latest completed reply. Review or edit the text and press Enter to send it yourself.

Generation continues when you switch chats or apps. Each chat keeps its own request. The dashboard fills the original empty composer without bringing the app to the front. If the editor is unavailable, the draft waits until you return. Clicking Cancel, typing, adding an attachment, receiving a suggestion or starting a new turn in that chat discards its pending result. Requests stay in memory and are cleared when the desktop connection closes.

Each generation uses the signed-in Codex account and consumes quota. Cancellation may still incur usage. The dashboard sends the latest completed assistant reply from the matched local session to Codex with drafting instructions. Long replies are limited to the first 1,500 and last 4,500 characters. It runs the ephemeral CLI from an empty temporary directory with low reasoning effort, read-only access and shell tools disabled. No generation runs on hover, in the HTTP preview or without a matching completed reply.

**Optimize prompt** (优化提示词) accepts typed and pasted text in new and existing chats. **Generate preview** uses the bundled Codex CLI with GPT-6.3 Astra and low reasoning effort. It leaves the main chat model unchanged. This uses account quota, even if cancelled. The optimizer receives the draft and rewriting instructions, without chat history or project files. Remove sensitive data first. The toolbar blocks some common key formats, commands, drafts over 12,000 characters, attachments and unsupported rich content.

The dashboard keeps recognized paths, inline code and balanced parenthetical remarks in place, rewriting the surrounding text. Quote paths containing spaces. Typed paths are part of the text sent to Codex. Native @file references use placeholders, and the dashboard restores the original file chips when applying the rewrite.

The optimizer asks Codex to keep the original language, intent and permissions while clarifying the goal, constraints, safeguards and checks. Review the result for changes in meaning. **Replace draft** inserts it for editing without sending. The arrow to the right of the divider restores the previous draft once. Editing the draft, switching chats or reloading the toolbar clears the preview and undo state. The two controls move and hide together in Settings.

**Prompts** (指令) offers two ways to continue in a new chat. **Start fresh from the plan** (按计划另开对话) keeps the original chat open. **Continue in a new chat** (新对话交接) asks Codex to archive the original only after confirming that the new chat has the same title and project and has started work. Both options insert instructions for review. The dashboard never archives a conversation itself.

## Metrics

The bundled Codex app-server provides account limits every minute and on refresh. The dashboard uses the local unarchived Codex session logs to update numerical metrics approximately once per second. Usage totals count locally recorded requests from all accounts by date (UTC+8). The dashboard does not infer an account from a model name. Archived sessions and other devices are excluded. Metrics exclude message text. Use scripts/preview-link.command for a private 15-minute local link. Generating a new link revokes the previous one. The preview shows numerical metrics and the latest completed report with sample Git controls. It excludes repository details, preferences, and side questions and answers.

Speed is an estimate from local token and time records. Completed turn rate divides output including reasoning by elapsed time after first token, which also includes tool waits. The context chart uses the most recent request's cached input, new input, output, and available space. The dashboard only shows reported 5-hour and weekly quota windows.

## Attribution

The inline widgets are adapted from `wycocoyu/agy-context-dashboard` v1.0.34. The unmodified modules and MIT notice live in `vendor/agy-1.0.34`. The dashboard applies its labels and links when assembling the renderer.

## Verification

Use Node 22 or newer. Run `node --test test/*.test.js test/*.test.cjs`. The public loopback endpoint /api/status reports only the version and attachment state. The metrics, preview and refresh endpoints require a short-lived bearer token. The old single-chip renderer and the older AGY compatibility files are dormant and retained for rollback.

## Syncing the AGY renderer

Open **Usage → Diagnostics** to compare the installed AGY renderer with Codex. The separate Antigravity UI companion writes a local receipt after three live checks of the toolbar, four metric cards, usage and update dialogs. This confirms the interface is present. Review behavior separately before releasing a new version. The receipt at `~/Library/Application Support/Antigravity UI/pulse-ready.json` holds the version and four file hashes. Only renderer upgrades depend on this file. Ordinary Codex toolbar updates remain independent.

```sh
node scripts/sync-agy-renderer.mjs
node scripts/sync-agy-renderer.mjs --version X.Y.Z --apply
```

The default is a dry run. Apply updates the checkout after checking hashes and building the adapter. Review the diff, confirm the upstream license, and run the tests before committing. The script uses the existing MIT notice. A renderer change requires an installer upgrade because the signed hot updater retains the installed vendor files.

### Installing a signed renderer upgrade

For an installation with updates already enabled, first sync the accepted AGY renderer into the checkout, review the changes, and commit them with the dashboard publisher's SSH signing key. The checkout must contain the installed revision in its history. From the clean main checkout, run the explicit installer when ready to restart the dashboard service.

```sh
bash scripts/upgrade-renderer.command
```

The installer verifies the signed commit and renderer version, checks the staged files and bundle, then restarts the service. It keeps the previous installation in the printed backup directory and restores it if the dashboard fails to mount. The existing Dock launcher and preferences are preserved. Automatic updates continue to require unchanged renderer hashes.
