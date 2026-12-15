import { dashboardWidget, dashboardLanguage } from './dashboard-brand.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function extractModuleExport(source) {
  const prefix = 'module.exports = ';
  const idx = source.indexOf(prefix);
  if (idx < 0) throw new Error('Unexpected CommonJS module format in vendored AGY file');
  return source.slice(idx + prefix.length).trim().replace(/;$/, '');
}

/**
 * Assemble the complete vendored AGY UI + Codex surface adapter renderer bundle.
 * @param {string} [version]
 * @param {{ bindingName?: string }} [options]
 * @returns {string}
 */
export function buildAgyBundle(version = '0.3.0', options = {}) {
  const bindingName = options.bindingName || '__codexAgPulseCallV1';
  const i18nSrc = fs.readFileSync(path.join(ROOT_DIR, 'vendor', 'agy', 'i18n.cjs'), 'utf8');
  const themeSrc = fs.readFileSync(path.join(ROOT_DIR, 'vendor', 'agy', 'theme.cjs'), 'utf8');
  const usageSrc = fs.readFileSync(path.join(ROOT_DIR, 'vendor', 'agy', 'usage-ui.cjs'), 'utf8');
  const widgetSrc = fs.readFileSync(path.join(ROOT_DIR, 'vendor', 'agy', 'inline-widget.cjs'), 'utf8');
  const surfaceSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'codex-surface.cjs'), 'utf8');

  const cleanupLegacy = `
    if (typeof window.__CODEX_DASHBOARD_UNMOUNT__ === 'function') {
      try { window.__CODEX_DASHBOARD_UNMOUNT__(); } catch {}
    }
    document.getElementById('codex-context-dashboard-host')?.remove();
    document.getElementById('codex-dashboard-inline-host')?.remove();
  `;

  const bridgeSetup = `
    (function installCodexAgPulseBridge(binding) {
      if (window.__agPulseRuntimeVersion === ${JSON.stringify(version)} && window.__agPulseInlineInstalled && window.agPulseHost) {
        return;
      }
      try { window.__agPulseSurface?.dispose?.(); } catch {}
      try { window.__agPulseDispose?.(); } catch {}
      try { window.__agPulseRuntimeBridge?.dispose(); } catch {}
      delete window.agPulseHost;
      window.__agPulseInlineInstalled = false;
      window.__agPulseRuntimeVersion = ${JSON.stringify(version)};
      window.__agPulseVersion = ${JSON.stringify(version)};

      const pending = new Map();
      let seq = 0;
      const offline = () => ({ connection: 'offline', error: '等待 Codex Dashboard 重新连接', speed: null, groups: [], enabled: false });

      const call = (type, input) => {
        if (typeof window[binding] === 'function') {
          return new Promise((resolve) => {
            if (pending.size >= 12) { resolve(offline()); return; }
            const id = ++seq;
            const timer = setTimeout(() => { pending.delete(id); resolve(offline()); }, 15000);
            pending.set(id, { resolve, timer });
            try {
              window[binding](JSON.stringify({ id, type, input }));
            } catch {
              clearTimeout(timer);
              pending.delete(id);
              resolve(offline());
            }
          });
        }
        if (typeof window.__codexAgPulseLocalRpc === 'function') {
          return window.__codexAgPulseLocalRpc(type, input);
        }
        return Promise.resolve(offline());
      };

      window.__agPulseRuntimeBridge = {
        binding,
        resolve(id, result) {
          const item = pending.get(id);
          if (!item) return;
          clearTimeout(item.timer);
          pending.delete(id);
          item.resolve(result);
        },
        dispose() {
          for (const item of pending.values()) {
            clearTimeout(item.timer);
            item.resolve(offline());
          }
          pending.clear();
          delete window.__agPulseRuntimeBridge;
        },
      };

      window.agPulseHost = {
        getMetrics: (input = {}) => {
          const domTelemetry = typeof window.__agPulseSurface?.readDomTelemetry === 'function'
            ? window.__agPulseSurface.readDomTelemetry()
            : null;
          return call('metrics', { ...input, ...(domTelemetry ? { domTelemetry } : {}) });
        },
        getPreferences: () => call('preferences', {}),
        setPreferences: (input = {}) => call('preferences', input),
        compactChat: () => call('compact-chat', {}),
        report: () => {},
      };
    })(${JSON.stringify(bindingName)});
  `;

  return `(() => {
    ${cleanupLegacy}
    ${bridgeSetup}
    if (window.__agPulseInlineInstalled) return;
    window.__agPulseSurface = (${extractModuleExport(surfaceSrc)})();
    window.__agPulseI18nFactory = (${dashboardLanguage(extractModuleExport(i18nSrc))});
    window.__agPulseThemeFactory = (${extractModuleExport(themeSrc)});
    window.__agPulseUsageFactory = (${extractModuleExport(usageSrc).replaceAll('Antigravity', 'Codex')});
    (${dashboardWidget(extractModuleExport(widgetSrc))})();
  })();`;
}
