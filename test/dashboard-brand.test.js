import test from 'node:test';
import assert from 'node:assert/strict';
import { installDesktop } from '../src/pulse-desktop.js';
import { buildPulseBundle } from '../src/pulse-bundle.js';
import { buildAgyBundle } from '../src/agy-bundle.js';

const repo = 'laxino23/codex-context-dashboard';
const home = 'https://github.com/' + repo;

test('desktop, preview and fallback use only dashboard destinations for static links', () => {
  for (const bundle of [buildPulseBundle('test', {}), buildAgyBundle()]) {
    const urls = new Set([...bundle.matchAll(/https:\/\/[^'"\s]+/g)].map(m => m[0]));
    // The separate project menu appends the active project's remote at runtime.
    urls.delete('https://github.com/');
    const expected = new Set([home, home + '#metrics']);
    if (bundle.includes('feedback-link')) expected.add(home + '/issues');
    assert.deepEqual(urls, expected);
    assert.equal(/wycocoyu|agy-context-dashboard|#191|LONG_CONVERSATIONS|Antigravity Dashboard/.test(bundle), false);
  }
});

test('the generated widget uses the same project for icons, hover text and feedback in every locale', () => {
  const code = buildPulseBundle('test', {});
  // Read the actual factories without mounting a desktop or touching preferences.
  const factories = new Function('return ' + code.replace(installDesktop.toString(),
    '(version, factories) => factories'))();
  const ui = factories.install.toString();
  for (const link of ['a','repoLink','cardGithubPopLink']) assert.ok(ui.includes(link + ".href='" + home + "'"));
  assert.ok(ui.includes("cardGithubPopLink.textContent='" + repo + "'"));
  assert.ok(ui.includes("feedbackLink.href='" + home + "/issues'"));
  const languages = factories.i18n('en').languages;
  assert.ok(languages.length >= 12);
  for (const {code} of languages) {
    const language = factories.i18n(code);
    for (const key of ['barGithubTitle','settingsGithubTitle']) assert.ok(language.t(key).includes(repo), code);
    for (const key of ['strip','pulseSettingsTitle','live','offline']) assert.ok(language.t(key).includes('Codex Dashboard'), code);
    assert.match(language.t('feedbackTitle'), /GitHub/);
    assert.doesNotMatch(language.t('feedbackTitle'), /#\d+/);
  }
  assert.equal(factories.usage.toString().includes('modelPool(model)'), false);
});
