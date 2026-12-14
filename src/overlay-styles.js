/**
 * Stylesheet for the Shadow DOM status strip embedded directly inside the ChatGPT/Codex composer card.
 */
export const INLINE_BAR_CSS = `
:host {
  all: initial;
  display: block;
  width: 100%;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }

.cd-bar {
  --cd-hairline: rgba(255, 255, 255, 0.1);
  --cd-hover: rgba(255, 255, 255, 0.055);
  --cd-pill-bg: rgba(255, 255, 255, 0.06);
  --cd-fg: #e4e4e7;
  --cd-muted: #a1a1aa;
  --cd-dim: #71717a;
  --cd-green: #10b981;
  --cd-amber: #f59e0b;
  --cd-red: #ef4444;
  --cd-blue: #3b82f6;

  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 14px 7px;
  border-top: 1px solid var(--cd-hairline);
  background: transparent;
  color: var(--cd-fg);
  font-size: 11.5px;
  line-height: 1.2;
  user-select: none;
  cursor: pointer;
  transition: background 0.14s ease;
}

.cd-bar:hover {
  background: var(--cd-hover);
}

.cd-bar[data-theme="light"] {
  --cd-hairline: rgba(15, 23, 42, 0.08);
  --cd-hover: rgba(15, 23, 42, 0.035);
  --cd-pill-bg: rgba(15, 23, 42, 0.045);
  --cd-fg: #1f2328;
  --cd-muted: #59636e;
  --cd-dim: #818b98;
}

.cd-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

.cd-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--cd-muted);
}

.cd-item b {
  color: var(--cd-fg);
  font-weight: 600;
}

.cd-sep {
  width: 1px;
  height: 11px;
  background: var(--cd-hairline);
  flex-shrink: 0;
}

.cd-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cd-green);
  flex-shrink: 0;
}
.cd-dot.amber { background: var(--cd-amber); }
.cd-dot.red { background: var(--cd-red); }
.cd-dot.pulse {
  background: var(--cd-blue);
  animation: cd-pulse 1.1s infinite ease-in-out;
}
@keyframes cd-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.72); }
}

.cd-mini-track {
  width: 34px;
  height: 4px;
  border-radius: 999px;
  background: var(--cd-pill-bg);
  overflow: hidden;
  flex-shrink: 0;
}
.cd-mini-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--cd-green);
  transition: width 0.25s ease;
}
.cd-mini-fill.amber { background: var(--cd-amber); }
.cd-mini-fill.red { background: var(--cd-red); }

.cd-model-chip {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--cd-fg);
  font-weight: 600;
}

.cd-compact-btn {
  border: 1px solid rgba(16, 185, 129, 0.32);
  background: rgba(16, 185, 129, 0.11);
  color: var(--cd-green);
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background 0.14s ease, transform 0.1s ease;
}
.cd-compact-btn:hover { background: rgba(16, 185, 129, 0.2); }
.cd-compact-btn:active { transform: scale(0.96); }
`;

/**
 * Stylesheet for the floating detail popover & toast portal attached to document.body.
 */
export const PORTAL_CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
  color: var(--cd-fg);
}
* { box-sizing: border-box; }

.cd-portal {
  --cd-bg-solid: rgba(24, 24, 27, 0.96);
  --cd-surface: rgba(255, 255, 255, 0.06);
  --cd-surface-hover: rgba(255, 255, 255, 0.11);
  --cd-border: rgba(255, 255, 255, 0.13);
  --cd-fg: #f4f4f5;
  --cd-muted: #a1a1aa;
  --cd-dim: #71717a;
  --cd-green: #10b981;
  --cd-amber: #f59e0b;
  --cd-red: #ef4444;
  --cd-blue: #3b82f6;
  --cd-violet: #8b5cf6;
  --cd-shadow: 0 12px 34px rgba(0, 0, 0, 0.34);

  position: fixed;
  z-index: 2147483640;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.cd-portal[data-theme="light"] {
  --cd-bg-solid: rgba(255, 255, 255, 0.98);
  --cd-surface: rgba(15, 23, 42, 0.045);
  --cd-surface-hover: rgba(15, 23, 42, 0.085);
  --cd-border: rgba(15, 23, 42, 0.11);
  --cd-fg: #18181b;
  --cd-muted: #52525b;
  --cd-dim: #71717a;
  --cd-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
}

.cd-popover {
  pointer-events: auto;
  width: 356px;
  max-width: calc(100vw - 24px);
  background: var(--cd-bg-solid);
  border: 1px solid var(--cd-border);
  border-radius: 14px;
  box-shadow: var(--cd-shadow);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  padding: 12px 13px;
  display: none;
  flex-direction: column;
  gap: 10px;
  font-size: 12px;
}
.cd-popover.open { display: flex; }

.cd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--cd-border);
}
.cd-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.cd-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cd-green);
  flex-shrink: 0;
}
.cd-dot.amber { background: var(--cd-amber); }
.cd-dot.red { background: var(--cd-red); }
.cd-dot.pulse {
  background: var(--cd-blue);
  animation: cd-pulse 1.1s infinite ease-in-out;
}
@keyframes cd-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.72); }
}

.cd-model {
  font-weight: 700;
  font-size: 12.5px;
  color: var(--cd-fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cd-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--cd-surface);
  color: var(--cd-muted);
  white-space: nowrap;
}
.cd-head-actions { display: inline-flex; align-items: center; gap: 4px; }
.cd-icon-btn {
  border: none;
  background: var(--cd-surface);
  color: var(--cd-muted);
  width: 22px;
  height: 22px;
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}
.cd-icon-btn:hover { background: var(--cd-surface-hover); color: var(--cd-fg); }

.cd-section {
  background: var(--cd-surface);
  border: 1px solid var(--cd-border);
  border-radius: 10px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.cd-sec-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cd-sec-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--cd-muted);
}
.cd-sec-strong {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--cd-fg);
}

.cd-stack-bar {
  width: 100%;
  height: 7px;
  border-radius: 999px;
  background: rgba(128, 128, 140, 0.18);
  overflow: hidden;
  display: flex;
}
.cd-seg-cached { background: var(--cd-green); height: 100%; }
.cd-seg-uncached { background: var(--cd-blue); height: 100%; }
.cd-seg-output { background: var(--cd-violet); height: 100%; }

.cd-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 10.5px;
  color: var(--cd-muted);
}
.cd-legend span { display: inline-flex; align-items: center; gap: 4px; }
.cd-swatch { width: 7px; height: 7px; border-radius: 2px; display: inline-block; }

.cd-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.cd-kpi {
  background: rgba(128, 128, 140, 0.08);
  border-radius: 8px;
  padding: 6px 7px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cd-kpi-k { font-size: 10px; color: var(--cd-muted); }
.cd-kpi-v { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }

.cd-quota-bar {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: rgba(128, 128, 140, 0.18);
  overflow: hidden;
}
.cd-quota-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--cd-green);
  transition: width 0.25s ease;
}
.cd-quota-fill.amber { background: var(--cd-amber); }
.cd-quota-fill.red { background: var(--cd-red); }

.cd-primary-btn {
  width: 100%;
  border: 1px solid rgba(16, 185, 129, 0.4);
  background: rgba(16, 185, 129, 0.15);
  color: var(--cd-green);
  font-size: 11.5px;
  font-weight: 600;
  padding: 7px 10px;
  border-radius: 8px;
  cursor: pointer;
}
.cd-primary-btn:hover { background: rgba(16, 185, 129, 0.25); }

.cd-toast {
  pointer-events: none;
  font-size: 11px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 999px;
  background: var(--cd-bg-solid);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: var(--cd-fg);
  box-shadow: var(--cd-shadow);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.cd-toast.show { opacity: 1; transform: translateY(0); }
`;
