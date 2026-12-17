import { randomUUID } from 'node:crypto';
import createI18n from '../vendor/agy-1.0.34/i18n.cjs';
import createTheme from '../vendor/agy-1.0.34/theme.cjs';
import {extraColors, quickIds} from './composer-settings.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_PREFS_PATH = path.join(os.homedir(), '.codex', 'codex-dashboard-prefs.json');

const DEFAULTS = {
  language: 'auto',
  usageLayout: 'tabs',
  usageExpanded: ['overview','models'],
  languageGuideDismissed: true,
  usageGuideDismissed: true,
  quotaDisplay: 'both',
  usageScope: 'local',
  barPlacement: 'inline',
  stripMode: 'full',
  turnFooter: true,
  revision: 1,
};

const ALLOWED_KEYS = new Set([
  'barVisualStyle', 'barGithub', 'cacheHitTiers', 'barVisualStyleGuideDismissed',
  'language', 'usageLayout', 'usageExpanded',
  'languageGuideDismissed',
  'usageGuideDismissed',
  'speedStyle',
  'quotaDisplay',
  'usageScope',
  'autoRelaunchDebug',
  'autoExpandBlocks',
  'hostUiLocalization',
  'inlineCacheHit',
  'cacheChipMode',
  'barColors',
  'themeMode',
  'cacheHitTone',
  'cacheHitTiers',
  'barOrder',
  'barHidden',
  'quickOrder',
  'quickHidden',
  'contextChipMode',
  'stripMode',
  'barPlacement',
  'turnFooter',
]);

const schema = createI18n('zh-CN');
const palette = createTheme();
palette.BAR_COLOR_KEYS.push(...extraColors);
const booleans = new Set(['barGithub','cacheHitTiers','barVisualStyleGuideDismissed',
  'languageGuideDismissed','usageGuideDismissed','autoRelaunchDebug','hostUiLocalization',
  'inlineCacheHit','turnFooter','autoExpandBlocks']);

function clean(patch) {
  const values = {};
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return values;
  for (const [key,value] of Object.entries(patch)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (booleans.has(key)) {
      if (typeof value === 'boolean') values[key] = value;
    } else if (key === 'usageLayout') {
      if (value === 'tabs' || value === 'scroll') values[key] = value;
    } else if (key === 'usageExpanded') {
      const sections = ['overview','sessions','requests','models','health'];
      if (Array.isArray(value) && value.length <= sections.length && value.every(v => sections.includes(v)))
        values[key] = [...new Set(value)];
    } else if (key === 'language') {
      if (typeof value === 'string' && (value === 'auto' || schema.isLanguage(value))) values.language = value;
    } else if (key === 'quickOrder' || key === 'quickHidden') {
      if (!Array.isArray(value) || new Set(value).size !== value.length || !value.every(id => quickIds.includes(id))) continue;
      const ids = [...value];
      // Keep existing custom layouts from both earlier toolbar versions.
      if (key === 'quickOrder' && ids.includes('next') && !ids.includes('optimize')) {
        if (!ids.includes('update')) ids.splice(ids.indexOf('next'),0,'update');
        ids.splice(ids.indexOf('next')+1,0,'optimize');
      }
      if (key === 'quickHidden' || ids.length === quickIds.length) values[key] = ids;
    } else if (key === 'barColors') {
      if (value && typeof value === 'object' && !Array.isArray(value)) values[key] = palette.normalizeBarColors(value);
    } else {
      const normalize = schema['normalize' + key[0].toUpperCase() + key.slice(1)];
      if (normalize && (typeof value === 'string' || Array.isArray(value)) &&
          JSON.stringify(normalize(value)) === JSON.stringify(value)) values[key] = value;
    }
  }
  return values;
}

export class PrefsStore {
  constructor(filePath = DEFAULT_PREFS_PATH) {
    this.filePath = filePath;
    this.prefs = {...DEFAULTS};
    let fd;
    try {
      fd = fs.openSync(filePath,fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size > 16384 || stat.uid !== process.getuid()) return;
      const raw = JSON.parse(fs.readFileSync(fd,'utf8'));
      Object.assign(this.prefs, clean(raw));
      if (Number.isSafeInteger(raw?.revision) && raw.revision > 0) this.prefs.revision = raw.revision;
    } catch { /* First use or unreadable settings. */ }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }

  get() { return structuredClone(this.prefs); }

  set(patch) {
    const next = {...this.prefs,...clean(patch)};
    if (JSON.stringify(next) === JSON.stringify(this.prefs)) return this.get();
    next.revision++;
    const tmp = this.filePath + '.' + randomUUID();
    try {
      fs.mkdirSync(path.dirname(this.filePath), {recursive:true,mode:0o700});
      const stat = fs.lstatSync(this.filePath,{throwIfNoEntry:false});
      if (stat && (!stat.isFile() || stat.uid !== process.getuid())) return this.get();
      fs.writeFileSync(tmp, JSON.stringify(next,null,2), {flag:'wx',mode:0o600});
      fs.renameSync(tmp,this.filePath);
      this.prefs = structuredClone(next);
    } catch { try { fs.unlinkSync(tmp); } catch {} }
    return this.get();
  }
}
