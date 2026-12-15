import { readFileSync } from 'node:fs';

// Apply these changes only to the vendored factories, never to a user's Git remote.
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const repository = /^github:([a-z0-9-]+\/[a-z0-9_.-]+)$/i.exec(manifest.repository)?.[1];
if (!repository) throw Error('Expected a GitHub repository in package.json');
const upstream = 'wycocoyu/agy-context-dashboard';

export function dashboardWidget(source) {
  const widget = source
    .replace(upstream + '/issues/191', repository + '/issues')
    .replace(upstream + '/blob/main/docs/LONG_CONVERSATIONS.md', repository + '#metrics')
    .replaceAll(upstream, repository)
    .replace("repoLink.setAttribute('aria-label','GitHub');repoLink.title='GitHub'",
      `repoLink.setAttribute('aria-label','GitHub · ${repository}');repoLink.title='GitHub · ${repository}'`)
    .replace("usageHostLabel||'Antigravity'", "usageHostLabel||'Codex'");
  if (!widget.includes('https://github.com/' + repository + '#metrics') ||
      !widget.includes('https://github.com/' + repository + "'"))
    throw Error('Dashboard repository or documentation link missing');
  return widget;
}

export function dashboardLanguage(source) {
  return source
    .replaceAll(upstream, repository)
    .replace(/ ?[（(]#191[）)]/g, '')
    // Do not ship the unrelated account manager's policy links or plugin installer.
    .replace(/^ +settingsSectionAccounts:.*$/gm, '')
    .replace(/^ +"(?:settingsSectionAccounts|accounts\w+|update[A-Z]\w+|menuPatch\w+)": .*$/gm, '')
    .replaceAll('Antigravity Dashboard', 'Codex Dashboard')
    .replaceAll('Antigravity', 'ChatGPT')
    .replace(/\bagy\b/gi, 'Codex');
}
