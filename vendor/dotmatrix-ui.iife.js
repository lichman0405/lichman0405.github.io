/*! DotMatrix UI v1.0.0 | MIT License | Zero-dependency dot-matrix UI & motion framework */
(function (global) {
'use strict';
/* --- core/ticker.js --- */
/**
 * Single shared requestAnimationFrame scheduler with automatic idle-sleep
 * and tab-visibility suspension.
 *
 * Subscribers provide a tick(now, dt) callback returning:
 *   - true  => keep running on next frame
 *   - false => subscriber is idle (sleeps until wake() is called)
 *
 * When zero subscribers need the next frame, rAF stops completely (0% CPU).
 */

class SharedTicker {
  constructor() {
    this._tasks = new Map();
    this._rafId = null;
    this._lastTime = 0;
    this._boundFrame = this._frame.bind(this);
    this._hidden = typeof document !== 'undefined' ? document.hidden : false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this._hidden = document.hidden;
        if (this._hidden) {
          this._stop();
        } else {
          this._lastTime = performance.now();
          this._ensureRunning();
        }
      });
    }
  }

  /**
   * Register an animation callback.
   * @param {(now: number, dt: number) => boolean} fn
   * @returns {{ wake: () => void, pause: () => void, dispose: () => void }}
   */
  add(fn) {
    const entry = { fn, active: true, visible: true };
    this._tasks.set(fn, entry);
    this._ensureRunning();

    return {
      wake: () => {
        entry.active = true;
        if (entry.visible) this._ensureRunning();
      },
      setVisible: (visible) => {
        entry.visible = Boolean(visible);
        if (entry.visible && entry.active) this._ensureRunning();
      },
      pause: () => {
        entry.active = false;
      },
      dispose: () => {
        this._tasks.delete(fn);
        if (this._tasks.size === 0) this._stop();
      },
    };
  }

  /** Wake all visible subscribers (e.g. after theme change). */
  wakeAll() {
    for (const entry of this._tasks.values()) {
      entry.active = true;
    }
    this._ensureRunning();
  }

  _ensureRunning() {
    if (this._hidden || this._rafId !== null || typeof requestAnimationFrame === 'undefined') {
      return;
    }
    let anyReady = false;
    for (const entry of this._tasks.values()) {
      if (entry.active && entry.visible) {
        anyReady = true;
        break;
      }
    }
    if (!anyReady) return;
    this._lastTime = performance.now();
    this._rafId = requestAnimationFrame(this._boundFrame);
  }

  _stop() {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _frame(now) {
    this._rafId = null;
    const dt = Math.min(50, Math.max(0, now - this._lastTime));
    this._lastTime = now;

    let keepGoing = false;
    for (const entry of this._tasks.values()) {
      if (!entry.active || !entry.visible) continue;
      let stillNeedsFrames = false;
      try {
        stillNeedsFrames = entry.fn(now, dt) === true;
      } catch {
        stillNeedsFrames = false;
      }
      entry.active = stillNeedsFrames;
      if (stillNeedsFrames) keepGoing = true;
    }

    if (keepGoing && !this._hidden) {
      this._rafId = requestAnimationFrame(this._boundFrame);
    }
  }
}
const ticker = new SharedTicker();

/* --- core/motion.js --- */
/**
 * Reduced-motion awareness, global config, and easing curves.
 */

const listeners = new Set();
const config = {
  maxDpr: 2,
  reducedMotion: null, // null = follow OS prefers-reduced-motion; true/false = explicit override
};

let mediaQuery = null;
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onChange = () => {
    for (const fn of listeners) fn(prefersReducedMotion());
  };
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onChange);
  }
}
function prefersReducedMotion() {
  if (typeof config.reducedMotion === 'boolean') return config.reducedMotion;
  return Boolean(mediaQuery && mediaQuery.matches);
}
function setConfig(partial) {
  if (!partial || typeof partial !== 'object') return;
  if (typeof partial.maxDpr === 'number' && partial.maxDpr > 0) {
    config.maxDpr = partial.maxDpr;
  }
  if (partial.reducedMotion === null || typeof partial.reducedMotion === 'boolean') {
    config.reducedMotion = partial.reducedMotion;
    for (const fn of listeners) fn(prefersReducedMotion());
  }
}
function subscribeMotion(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}
function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/* --- core/theme.js --- */
/**
 * Multi-theme system: 8 curated built-in palettes (dark + light), custom theme
 * registration, one-line brand accent color override, and live reactive repainting.
 */
const BUILTIN_THEMES = {
  'obsidian-lime': {
    label: '暗黑酸绿',
    scheme: 'dark',
    bg: '#10100f',
    surface: '#171715',
    surfaceElevated: '#1e1e1b',
    fg: '#f3f3ef',
    muted: '#8a8a84',
    border: 'rgba(243, 243, 239, 0.14)',
    dotFg: '#f3f3ef',
    dotMuted: 'rgba(243, 243, 239, 0.24)',
    accent: '#4ade80',
    accentFg: '#0b140d',
    accent2: '#a3e635',
    wipeColor: '#f3f3ef',
  },
  'swiss-paper': {
    label: '瑞士纸白',
    scheme: 'light',
    bg: '#f5f4ef',
    surface: '#ffffff',
    surfaceElevated: '#eceae2',
    fg: '#141413',
    muted: '#6c6b65',
    border: 'rgba(20, 20, 19, 0.14)',
    dotFg: '#141413',
    dotMuted: 'rgba(20, 20, 19, 0.22)',
    accent: '#ea580c',
    accentFg: '#ffffff',
    accent2: '#141413',
    wipeColor: '#141413',
  },
  'cobalt-tech': {
    label: '深海科技蓝',
    scheme: 'dark',
    bg: '#090e1a',
    surface: '#0f172a',
    surfaceElevated: '#16223a',
    fg: '#eef2ff',
    muted: '#8496b5',
    border: 'rgba(148, 163, 184, 0.18)',
    dotFg: '#e2e8f0',
    dotMuted: 'rgba(148, 163, 184, 0.28)',
    accent: '#38bdf8',
    accentFg: '#06131f',
    accent2: '#818cf8',
    wipeColor: '#38bdf8',
  },
  'ivory-cobalt': {
    label: '企业纯白蓝',
    scheme: 'light',
    bg: '#f7f9fc',
    surface: '#ffffff',
    surfaceElevated: '#edf2f9',
    fg: '#0f172a',
    muted: '#5a6a85',
    border: 'rgba(15, 23, 42, 0.12)',
    dotFg: '#0f172a',
    dotMuted: 'rgba(15, 23, 42, 0.2)',
    accent: '#2563eb',
    accentFg: '#ffffff',
    accent2: '#06b6d4',
    wipeColor: '#0f172a',
  },
  'amber-terminal': {
    label: '复古琥珀金',
    scheme: 'dark',
    bg: '#110f0c',
    surface: '#191611',
    surfaceElevated: '#231f17',
    fg: '#fef3c7',
    muted: '#a19070',
    border: 'rgba(245, 158, 11, 0.22)',
    dotFg: '#fcd34d',
    dotMuted: 'rgba(245, 158, 11, 0.24)',
    accent: '#f59e0b',
    accentFg: '#140f05',
    accent2: '#fb923c',
    wipeColor: '#f59e0b',
  },
  'signal-red': {
    label: '先锋信号红',
    scheme: 'dark',
    bg: '#0c0c0c',
    surface: '#141414',
    surfaceElevated: '#1c1c1c',
    fg: '#fafafa',
    muted: '#8a8a8a',
    border: 'rgba(255, 255, 255, 0.14)',
    dotFg: '#fafafa',
    dotMuted: 'rgba(255, 255, 255, 0.22)',
    accent: '#ff2e2e',
    accentFg: '#ffffff',
    accent2: '#fafafa',
    wipeColor: '#ff2e2e',
  },
  'cyber-violet': {
    label: '星云紫罗兰',
    scheme: 'dark',
    bg: '#0d0a15',
    surface: '#151024',
    surfaceElevated: '#1f1735',
    fg: '#f5efff',
    muted: '#988ab5',
    border: 'rgba(192, 132, 252, 0.2)',
    dotFg: '#f3e8ff',
    dotMuted: 'rgba(192, 132, 252, 0.25)',
    accent: '#c084fc',
    accentFg: '#13091f',
    accent2: '#f472b6',
    wipeColor: '#c084fc',
  },
  'emerald-mint': {
    label: '清新翡翠绿',
    scheme: 'light',
    bg: '#f1f7f5',
    surface: '#ffffff',
    surfaceElevated: '#e3f0eb',
    fg: '#0b241d',
    muted: '#4b6b61',
    border: 'rgba(11, 36, 29, 0.14)',
    dotFg: '#0b241d',
    dotMuted: 'rgba(11, 36, 29, 0.2)',
    accent: '#059669',
    accentFg: '#ffffff',
    accent2: '#0d9488',
    wipeColor: '#0b241d',
  },
};

const customThemes = new Map();
const themeListeners = new Set();

const TOKEN_TO_CSS = {
  scheme: '--dm-scheme',
  bg: '--dm-bg',
  surface: '--dm-surface',
  surfaceElevated: '--dm-surface-elevated',
  fg: '--dm-fg',
  muted: '--dm-muted',
  border: '--dm-border',
  dotFg: '--dm-dot-fg',
  dotMuted: '--dm-dot-muted',
  accent: '--dm-accent',
  accentFg: '--dm-accent-fg',
  accent2: '--dm-accent-2',
  warn: '--dm-warn',
  danger: '--dm-danger',
  wipeColor: '--dm-wipe-color',
  dotShape: '--dm-dot-shape',
};

/** Compute high-contrast foreground (#ffffff or #0f172a) for a hex background color. */
function contrastForeground(hex) {
  if (typeof hex !== 'string') return '#ffffff';
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#ffffff';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.56 ? '#0f172a' : '#ffffff';
}
function notifyThemeChange() {
  for (const fn of themeListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
  ticker.wakeAll();
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dm:themechange'));
  }
}
function subscribeTheme(fn) {
  themeListeners.add(fn);
  return () => themeListeners.delete(fn);
}

/** Register a named custom company theme for reuse across pages. */
function registerTheme(name, tokens) {
  if (!name || typeof tokens !== 'object') {
    throw new Error('registerTheme(name, tokens) requires a name and token object.');
  }
  customThemes.set(name, { ...tokens });
}
function getThemes() {
  return { ...BUILTIN_THEMES, ...Object.fromEntries(customThemes.entries()) };
}

function clearInlineThemeTokens(el) {
  for (const cssVar of Object.values(TOKEN_TO_CSS)) {
    el.style.removeProperty(cssVar);
  }
}

function applyTokenObject(el, tokens) {
  for (const [key, val] of Object.entries(tokens)) {
    const cssVar = TOKEN_TO_CSS[key] || (key.startsWith('--dm-') ? key : null);
    if (cssVar && val !== undefined && val !== null) {
      el.style.setProperty(cssVar, String(val));
    }
  }
  if (tokens.accent && !tokens.accentFg) {
    el.style.setProperty('--dm-accent-fg', contrastForeground(tokens.accent));
  }
}

/**
 * Switch theme globally (default: document.documentElement) or on a specific section element.
 * Accepts a built-in/custom theme name OR an ad-hoc token object.
 */
function setTheme(themeOrTokens, target = null) {
  if (typeof document === 'undefined') return;
  const el = target || document.documentElement;

  if (typeof themeOrTokens === 'string') {
    clearInlineThemeTokens(el);
    el.setAttribute('data-dm-theme', themeOrTokens);
    if (customThemes.has(themeOrTokens)) {
      applyTokenObject(el, customThemes.get(themeOrTokens));
    }
  } else if (themeOrTokens && typeof themeOrTokens === 'object') {
    applyTokenObject(el, themeOrTokens);
  }
  notifyThemeChange();
}

/**
 * Quickly apply a company brand accent hex color on top of any active theme.
 * Automatically adjusts --dm-accent-fg for readable contrast.
 */
function setAccent(hexColor, target = null) {
  if (typeof document === 'undefined') return;
  const el = target || document.documentElement;
  if (!hexColor) {
    el.style.removeProperty('--dm-accent');
    el.style.removeProperty('--dm-accent-fg');
    el.style.removeProperty('--dm-wipe-color');
  } else {
    el.style.setProperty('--dm-accent', hexColor);
    el.style.setProperty('--dm-accent-fg', contrastForeground(hexColor));
  }
  notifyThemeChange();
}

/** Set global or scoped dot shape ('circle' | 'square' | 'diamond' | 'cross'). */
function setDotShape(shape, target = null) {
  if (typeof document === 'undefined') return;
  const el = target || document.documentElement;
  el.style.setProperty('--dm-dot-shape', shape);
  notifyThemeChange();
}

/** Read computed DotMatrix tokens for a specific DOM element (supports nested section themes). */
function readTokens(el) {
  const fallback = BUILTIN_THEMES['obsidian-lime'];
  if (typeof getComputedStyle === 'undefined' || !el) {
    return {
      fg: fallback.fg,
      dotFg: fallback.dotFg,
      dotMuted: fallback.dotMuted,
      muted: fallback.muted,
      accent: fallback.accent,
      accent2: fallback.accent2,
      bg: fallback.bg,
      surface: fallback.surface,
      wipeColor: fallback.wipeColor,
      dotShape: 'circle',
      fontSans: 'sans-serif',
      fontMono: 'monospace',
    };
  }
  const cs = getComputedStyle(el);
  const pick = (name, fb) => (cs.getPropertyValue(name) || '').trim() || fb;
  return {
    fg: pick('--dm-fg', fallback.fg),
    dotFg: pick('--dm-dot-fg', pick('--dm-fg', fallback.dotFg)),
    dotMuted: pick('--dm-dot-muted', fallback.dotMuted),
    muted: pick('--dm-muted', fallback.muted),
    accent: pick('--dm-accent', fallback.accent),
    accent2: pick('--dm-accent-2', fallback.accent2),
    bg: pick('--dm-bg', fallback.bg),
    surface: pick('--dm-surface', fallback.surface),
    wipeColor: pick('--dm-wipe-color', pick('--dm-fg', fallback.wipeColor)),
    dotShape: pick('--dm-dot-shape', 'circle'),
    fontSans: pick('--dm-font-sans', 'system-ui, sans-serif'),
    fontMono: pick('--dm-font-mono', 'monospace'),
  };
}

// Automatically observe data-dm-theme changes on <html> / <body>
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  const obs = new MutationObserver(() => notifyThemeChange());
  obs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-dm-theme', 'class', 'style'],
  });
}

/* --- core/canvas.js --- */
/**
 * HiDPI Canvas utilities, multi-shape dot drawing, and rounded-rect perimeter sampling.
 */
function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, config.maxDpr);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h, dpr };
}

/**
 * Draw a single dot at (x, y) with radius r and shape:
 *   'circle' | 'square' | 'diamond' | 'cross'
 */
function drawDot(ctx, x, y, r, shape = 'circle') {
  if (r <= 0.05) return;
  if (shape === 'square') {
    const s = r * 1.75;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
  } else if (shape === 'diamond') {
    const d = r * 1.28;
    ctx.beginPath();
    ctx.moveTo(x, y - d);
    ctx.lineTo(x + d, y);
    ctx.lineTo(x, y + d);
    ctx.lineTo(x - d, y);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'cross') {
    const arm = r * 1.35;
    const thick = Math.max(0.9, r * 0.58);
    ctx.fillRect(x - arm, y - thick / 2, arm * 2, thick);
    ctx.fillRect(x - thick / 2, y - arm, thick, arm * 2);
  } else {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Sample evenly-spaced points along a rounded rectangle perimeter.
 * Supports variants: 'full' | 'corners' | 'top-bottom'
 */
function sampleRoundedRect(w, h, radius, spacing, variant = 'full') {
  const pad = Math.max(2, spacing * 0.35);
  const x0 = pad;
  const y0 = pad;
  const x1 = Math.max(pad + 2, w - pad);
  const y1 = Math.max(pad + 2, h - pad);
  const r = Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2);
  const pts = [];

  const addLine = (ax, ay, bx, by, keep = true) => {
    if (!keep) return;
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      pts.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
    }
  };

  const addArc = (cx, cy, a0, a1) => {
    if (r < 1) return;
    const len = Math.abs(a1 - a0) * r;
    const n = Math.max(2, Math.round(len / spacing));
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  };

  if (variant === 'corners') {
    const leg = Math.min(28, (x1 - x0) * 0.22, (y1 - y0) * 0.25);
    // Top-left
    addLine(x0, y0 + r + leg, x0, y0 + r);
    addArc(x0 + r, y0 + r, Math.PI, Math.PI * 1.5);
    addLine(x0 + r, y0, x0 + r + leg, y0);
    // Top-right
    addLine(x1 - r - leg, y0, x1 - r, y0);
    addArc(x1 - r, y0 + r, -Math.PI / 2, 0);
    addLine(x1, y0 + r, x1, y0 + r + leg);
    // Bottom-right
    addLine(x1, y1 - r - leg, x1, y1 - r);
    addArc(x1 - r, y1 - r, 0, Math.PI / 2);
    addLine(x1 - r, y1, x1 - r - leg, y1);
    // Bottom-left
    addLine(x0 + r + leg, y1, x0 + r, y1);
    addArc(x0 + r, y1 - r, Math.PI / 2, Math.PI);
    addLine(x0, y1 - r, x0, y1 - r - leg);
    return pts;
  }

  const drawSides = variant !== 'top-bottom';
  addLine(x0 + r, y0, x1 - r, y0, true);
  if (drawSides) addArc(x1 - r, y0 + r, -Math.PI / 2, 0);
  addLine(x1, y0 + r, x1, y1 - r, drawSides);
  if (drawSides) addArc(x1 - r, y1 - r, 0, Math.PI / 2);
  addLine(x1 - r, y1, x0 + r, y1, true);
  if (drawSides) addArc(x0 + r, y1 - r, Math.PI / 2, Math.PI);
  addLine(x0, y1 - r, x0, y0 + r, drawSides);
  if (drawSides) addArc(x0 + r, y0 + r, Math.PI, Math.PI * 1.5);

  return pts;
}

/* --- core/bitmap-font.js --- */
/**
 * Complete crisp 5x7 dot-matrix LED bitmap font (uppercase A-Z, 0-9, metrics & currency symbols).
 */
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  '%': ['11001', '11010', '00100', '00100', '01011', '10011', '00000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '¥': ['10001', '01010', '11111', '00100', '11111', '00100', '00100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
  '>': ['10000', '01000', '00100', '00010', '00100', '01000', '10000'],
  '<': ['00001', '00010', '00100', '01000', '00100', '00010', '00001'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};
function getGlyph(char) {
  const key = String(char || ' ').toUpperCase();
  return FONT_5X7[key] || FONT_5X7[' '];
}

/* --- effects/dm-wipe.js --- */
/**
 * DotWipe — Full-screen or container-scoped dot-matrix screen-wipe transition engine.
 * Patterns: 'diagonal' | 'radial' | 'origin' | 'scanline'
 *
 * Usage:
 *   await DotWipe.transition(() => router.push('/about'), { pattern: 'diagonal', duration: 640 });
 */



let activeTransition = null;

function createOverlayCanvas(container) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  if (container) {
    const cs = getComputedStyle(container);
    if (cs.position === 'static') container.style.position = 'relative';
    Object.assign(canvas.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '9999',
    });
    container.appendChild(canvas);
  } else {
    Object.assign(canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      pointerEvents: 'none',
      zIndex: '2147483640',
    });
    document.body.appendChild(canvas);
  }
  return canvas;
}
const DotWipe = {
  /**
   * Run a dot-matrix wipe transition, invoking onMidpoint at full coverage.
   * @param {(() => void | Promise<void>) | null} onMidpoint
   * @param {{
   *   pattern?: 'diagonal' | 'radial' | 'origin' | 'scanline',
   *   duration?: number,
   *   spacing?: number,
   *   shape?: 'circle' | 'square' | 'diamond' | 'cross',
   *   color?: string,
   *   originX?: number,
   *   originY?: number,
   *   container?: HTMLElement | null
   * }} [options]
   * @returns {Promise<void>}
   */
  async transition(onMidpoint = null, options = {}) {
    if (typeof document === 'undefined' || prefersReducedMotion()) {
      if (typeof onMidpoint === 'function') await onMidpoint();
      return;
    }

    if (activeTransition) {
      await activeTransition;
    }

    const pattern = (options.pattern || 'diagonal').toLowerCase();
    const duration = Math.max(240, Number(options.duration) || 640);
    const spacing = Math.max(10, Number(options.spacing) || 18);
    const container = options.container || null;
    const tokens = readTokens(container || document.documentElement);
    const shape = options.shape || tokens.dotShape || 'circle';
    const color = options.color || tokens.wipeColor;

    const canvas = createOverlayCanvas(container);
    const maxR = spacing * 0.78;

    const run = new Promise((resolve) => {
      const start = performance.now();
      let swapped = false;

      const step = (now) => {
        const { ctx, w, h } = setupCanvas(canvas);
        const progress = Math.min(1, (now - start) / duration);

        if (progress >= 0.48 && !swapped) {
          swapped = true;
          if (typeof onMidpoint === 'function') {
            Promise.resolve(onMidpoint()).catch(() => {});
          }
        }

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.96;

        const ox =
          typeof options.originX === 'number' ? options.originX : w / 2;
        const oy =
          typeof options.originY === 'number' ? options.originY : h / 2;
        const maxDist = Math.max(
          Math.hypot(ox, oy),
          Math.hypot(w - ox, oy),
          Math.hypot(ox, h - oy),
          Math.hypot(w - ox, h - oy)
        ) || 1;

        for (let y = spacing / 2; y < h + spacing; y += spacing) {
          for (let x = spacing / 2; x < w + spacing; x += spacing) {
            let order = 0;
            if (pattern === 'radial') {
              order = Math.hypot(x - w / 2, y - h / 2) / (Math.hypot(w / 2, h / 2) || 1);
            } else if (pattern === 'origin') {
              order = Math.hypot(x - ox, y - oy) / maxDist;
            } else if (pattern === 'scanline') {
              order = y / h;
            } else {
              order = (x / w) * 0.68 + (y / h) * 0.32;
            }

            const wavePos = progress * 1.92 - order * 0.92;
            if (wavePos > 0 && wavePos < 1) {
              const k = Math.sin(wavePos * Math.PI);
              if (k > 0.03) {
                drawDot(ctx, x, y, maxR * k, shape);
              }
            }
          }
        }

        ctx.globalAlpha = 1;

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          canvas.remove();
          resolve();
        }
      };

      requestAnimationFrame(step);
    });

    activeTransition = run.finally(() => {
      activeTransition = null;
    });
    return activeTransition;
  },

  /**
   * Bind click-triggered dot-wipe navigation to matching internal links (e.g. [data-dm-wipe]).
   */
  bindLinks(selector = 'a[data-dm-wipe]', defaultOptions = {}) {
    if (typeof document === 'undefined') return () => {};
    const handler = (e) => {
      const link = e.target?.closest?.(selector);
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#') || link.target === '_blank' || e.metaKey || e.ctrlKey) {
        return;
      }
      e.preventDefault();
      const pattern = link.getAttribute('data-dm-wipe') || defaultOptions.pattern || 'origin';
      DotWipe.transition(() => {
        window.location.href = href;
      }, {
        ...defaultOptions,
        pattern,
        originX: e.clientX,
        originY: e.clientY,
      });
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  },
};

/* --- components/dm-led.js --- */
/**
 * <dm-led> — Hardware-style pulsing dot-matrix LED status indicator (1x1, 2x2, 3x3).
 */

const BaseElement_components_dm_led_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmLed extends BaseElement_components_dm_led_js {
  static get observedAttributes() {
    return ['status', 'grid'];
  }

  connectedCallback() {
    this.setAttribute('aria-hidden', 'true');
    this._render();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal !== newVal) this._render();
  }

  _render() {
    const grid = this.getAttribute('grid') || '2x2';
    const dim = grid === '3x3' ? 3 : grid === '1x1' ? 1 : 2;
    this.style.gridTemplateColumns = `repeat(${dim}, 4px)`;

    const total = dim * dim;
    const dots = [];
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('i');
      dot.style.animationDelay = `${(i * 0.22).toFixed(2)}s`;
      dots.push(dot);
    }
    this.replaceChildren(...dots);
  }
}
function registerLed() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-led')) {
    customElements.define('dm-led', DmLed);
  }
}

/* --- components/dm-icon.js --- */
/**
 * <dm-icon> — Staggered-animation SVG circle-grid icon set.
 * Names: arrow-right | arrow-left | arrow-up | arrow-down | arrow-up-right | menu | close | check | play | sparkles
 */

const BaseElement_components_dm_icon_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
const SVG_NS = 'http://www.w3.org/2000/svg';

// Each icon is an array of [cx, cy, delayIndex] on an 18x18 coordinate grid
const ICONS = {
  'arrow-right': {
    tx: '2.2px',
    ty: '0px',
    dots: [
      [3, 9, 0], [6, 9, 1], [9, 9, 2], [12, 9, 3], [15, 9, 4],
      [12, 6, 3], [12, 12, 3], [9, 3, 2], [9, 15, 2],
    ],
  },
  'arrow-left': {
    tx: '-2.2px',
    ty: '0px',
    dots: [
      [15, 9, 0], [12, 9, 1], [9, 9, 2], [6, 9, 3], [3, 9, 4],
      [6, 6, 3], [6, 12, 3], [9, 3, 2], [9, 15, 2],
    ],
  },
  'arrow-up': {
    tx: '0px',
    ty: '-2.2px',
    dots: [
      [9, 15, 0], [9, 12, 1], [9, 9, 2], [9, 6, 3], [9, 3, 4],
      [6, 6, 3], [12, 6, 3], [3, 9, 2], [15, 9, 2],
    ],
  },
  'arrow-down': {
    tx: '0px',
    ty: '2.2px',
    dots: [
      [9, 3, 0], [9, 6, 1], [9, 9, 2], [9, 12, 3], [9, 15, 4],
      [6, 12, 3], [12, 12, 3], [3, 9, 2], [15, 9, 2],
    ],
  },
  'arrow-up-right': {
    tx: '1.8px',
    ty: '-1.8px',
    dots: [
      [4, 14, 0], [6.5, 11.5, 1], [9, 9, 2], [11.5, 6.5, 3], [14, 4, 4],
      [10.5, 4, 3], [7, 4, 2], [14, 7.5, 3], [14, 11, 2],
    ],
  },
  menu: {
    tx: '0px',
    ty: '0px',
    dots: [
      [4, 5, 0], [9, 5, 1], [14, 5, 2],
      [4, 9, 1], [9, 9, 2], [14, 9, 3],
      [4, 13, 2], [9, 13, 3], [14, 13, 4],
    ],
  },
  close: {
    tx: '0px',
    ty: '0px',
    dots: [
      [4, 4, 0], [6.5, 6.5, 1], [9, 9, 2], [11.5, 11.5, 3], [14, 14, 4],
      [14, 4, 0], [11.5, 6.5, 1], [6.5, 11.5, 3], [4, 14, 4],
    ],
  },
  check: {
    tx: '0px',
    ty: '-1px',
    dots: [
      [3.5, 9.5, 0], [5.8, 11.8, 1], [7.8, 13.5, 2],
      [10.2, 11, 3], [12.5, 8.5, 4], [14.8, 6, 5],
    ],
  },
  play: {
    tx: '1.5px',
    ty: '0px',
    dots: [
      [5, 4, 0], [5, 7.3, 0], [5, 10.6, 0], [5, 14, 0],
      [8.5, 5.7, 1], [8.5, 9, 1], [8.5, 12.3, 1],
      [12, 7.4, 2], [12, 10.6, 2],
      [15, 9, 3],
    ],
  },
  sparkles: {
    tx: '0px',
    ty: '0px',
    dots: [
      [9, 2.5, 0], [9, 5.8, 1], [9, 9, 2], [9, 12.2, 1], [9, 15.5, 0],
      [2.5, 9, 0], [5.8, 9, 1], [12.2, 9, 1], [15.5, 9, 0],
      [6.5, 6.5, 3], [11.5, 6.5, 3], [6.5, 11.5, 3], [11.5, 11.5, 3],
    ],
  },
};
class DmIcon extends BaseElement_components_dm_icon_js {
  static get observedAttributes() {
    return ['name', 'size'];
  }

  connectedCallback() {
    this.setAttribute('aria-hidden', 'true');
    this._render();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal !== newVal) this._render();
  }

  _render() {
    const size = this.getAttribute('size');
    if (size) {
      this.style.setProperty('--dm-icon-size', /^\d+$/.test(size) ? `${size}px` : size);
    }

    const name = (this.getAttribute('name') || 'arrow-right').toLowerCase();
    const spec = ICONS[name] || ICONS['arrow-right'];
    this.style.setProperty('--dm-icon-tx', spec.tx);
    this.style.setProperty('--dm-icon-ty', spec.ty);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 18 18');

    for (const [cx, cy, d] of spec.dots) {
      const c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('cx', String(cx));
      c.setAttribute('cy', String(cy));
      c.setAttribute('r', '1.1');
      c.style.setProperty('--d', String(d));
      svg.appendChild(c);
    }

    this.replaceChildren(svg);
  }
}
function registerIcon() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-icon')) {
    customElements.define('dm-icon', DmIcon);
  }
}

/* --- components/dm-divider.js --- */
/**
 * <dm-divider> — Precision hairline ruler / dot-matrix / solid section divider with optional spec labels.
 * Usage:
 *   <dm-divider variant="ruler" label="02 // CAPABILITIES" right-label="SYSTEM SPEC"></dm-divider>
 */

const BaseElement_components_dm_divider_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmDivider extends BaseElement_components_dm_divider_js {
  static get observedAttributes() {
    return ['variant', 'label', 'right-label'];
  }

  connectedCallback() {
    this.setAttribute('role', 'separator');
    this._render();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal !== newVal) this._render();
  }

  _render() {
    const left = this.getAttribute('label');
    const right = this.getAttribute('right-label');
    const nodes = [];

    if (left) {
      const s = document.createElement('span');
      s.textContent = left;
      nodes.push(s);
    }

    const line = document.createElement('span');
    line.className = 'dm-divider__line';
    line.setAttribute('aria-hidden', 'true');
    nodes.push(line);

    if (right) {
      const s = document.createElement('span');
      s.textContent = right;
      nodes.push(s);
    }

    this.replaceChildren(...nodes);
  }
}
function registerDivider() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-divider')) {
    customElements.define('dm-divider', DmDivider);
  }
}

/* --- components/dm-segmented.js --- */
/**
 * <dm-segmented> — Elastic sliding-pill segmented control for tabs, filters, and pricing toggles.
 * Usage:
 *   <dm-segmented items="monthly:按月付费,yearly:按年付费 (-20%)" value="yearly"></dm-segmented>
 * Dispatches CustomEvent('dm-change', { detail: { index, value, label }, bubbles: true })
 */

const BaseElement_components_dm_segmented_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmSegmented extends BaseElement_components_dm_segmented_js {
  static get observedAttributes() {
    return ['items', 'value', 'variant', 'size'];
  }

  constructor() {
    super();
    this._pill = null;
    this._buttons = [];
    this._items = [];
    this._activeIndex = 0;
    this._ro = null;
  }

  connectedCallback() {
    this.setAttribute('role', 'tablist');
    this._renderDom();

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._positionPill());
      this._ro.observe(this);
    }
    requestAnimationFrame(() => this._positionPill());
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'items') {
      this._renderDom();
    } else if (name === 'value') {
      this._syncValueFromAttr();
    } else {
      requestAnimationFrame(() => this._positionPill());
    }
  }

  get value() {
    return this._items[this._activeIndex]?.value ?? '';
  }

  set value(val) {
    this.setAttribute('value', String(val));
  }

  _parseItems() {
    const raw = this.getAttribute('items') || '';
    if (!raw.trim()) return [];
    return raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((entry) => {
        const idx = entry.indexOf(':');
        if (idx > 0) {
          return { value: entry.slice(0, idx).trim(), label: entry.slice(idx + 1).trim() };
        }
        return { value: entry, label: entry };
      });
  }

  _renderDom() {
    this._items = this._parseItems();
    this.replaceChildren();

    this._pill = document.createElement('span');
    this._pill.className = 'dm-seg__pill';
    this._pill.setAttribute('aria-hidden', 'true');
    this.appendChild(this._pill);

    this._buttons = this._items.map((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dm-seg__btn';
      btn.setAttribute('role', 'tab');
      btn.dataset.value = item.value;
      btn.textContent = item.label;
      btn.addEventListener('click', () => this._selectIndex(idx, true));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const next = (idx + 1) % this._items.length;
          this._selectIndex(next, true);
          this._buttons[next]?.focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const prev = (idx - 1 + this._items.length) % this._items.length;
          this._selectIndex(prev, true);
          this._buttons[prev]?.focus();
        }
      });
      this.appendChild(btn);
      return btn;
    });

    this._syncValueFromAttr();
  }

  _syncValueFromAttr() {
    if (this._items.length === 0) return;
    const targetVal = this.getAttribute('value');
    const foundIdx = targetVal
      ? this._items.findIndex((x) => x.value === targetVal || x.label === targetVal)
      : 0;
    this._selectIndex(foundIdx >= 0 ? foundIdx : 0, false);
  }

  _selectIndex(idx, emit) {
    if (idx < 0 || idx >= this._items.length) return;
    const changed = idx !== this._activeIndex;
    this._activeIndex = idx;

    this._buttons.forEach((btn, i) => {
      const active = i === idx;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });

    this._positionPill();

    if (emit && changed) {
      const item = this._items[idx];
      this.dispatchEvent(
        new CustomEvent('dm-change', {
          bubbles: true,
          detail: { index: idx, value: item.value, label: item.label },
        })
      );
    }
  }

  _positionPill() {
    if (!this._pill || this._buttons.length === 0) return;
    const activeBtn = this._buttons[this._activeIndex];
    if (!activeBtn) return;
    const parentRect = this.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (btnRect.width <= 0) return;
    const offset = btnRect.left - parentRect.left + this.scrollLeft;
    this._pill.style.width = `${btnRect.width}px`;
    this._pill.style.transform = `translateX(${offset}px)`;
  }
}
function registerSegmented() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-segmented')) {
    customElements.define('dm-segmented', DmSegmented);
  }
}

/* --- components/dm-button.js --- */
/**
 * <dm-button> — Dot-matrix textured interactive button / CTA link with optional
 * animated dot-grid arrow and pulsing LED status indicator.
 */

const BaseElement_components_dm_button_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmButton extends BaseElement_components_dm_button_js {
  static get observedAttributes() {
    return ['variant', 'size', 'href', 'target', 'arrow', 'led', 'wipe', 'type', 'disabled'];
  }

  constructor() {
    super();
    this._initialNodes = null;
    this._inner = null;
  }

  connectedCallback() {
    if (!this._initialNodes) {
      this._initialNodes = [...this.childNodes].map((n) => n.cloneNode(true));
    }
    this._render();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal || !this._initialNodes) return;
    this._render();
  }

  _render() {
    const href = this.getAttribute('href');
    const isLink = Boolean(href);
    const el = document.createElement(isLink ? 'a' : 'button');
    el.className = 'dm-btn';

    if (isLink) {
      el.href = href;
      const target = this.getAttribute('target');
      if (target) {
        el.target = target;
        if (target === '_blank') el.rel = 'noopener noreferrer';
      }
      const wipe = this.getAttribute('wipe');
      if (wipe && !href.startsWith('#')) {
        el.addEventListener('click', (e) => {
          if (e.metaKey || e.ctrlKey || el.target === '_blank') return;
          e.preventDefault();
          DotWipe.transition(
            () => {
              window.location.href = href;
            },
            { pattern: wipe === '' ? 'origin' : wipe, originX: e.clientX, originY: e.clientY }
          );
        });
      }
    } else {
      el.type = this.getAttribute('type') || 'button';
      if (this.hasAttribute('disabled')) el.disabled = true;
    }

    const led = this.getAttribute('led');
    if (led && led !== 'none') {
      const ledEl = document.createElement('dm-led');
      ledEl.setAttribute('status', led === 'on' ? 'live' : led);
      ledEl.setAttribute('grid', '2x2');
      el.appendChild(ledEl);
    }

    const labelSpan = document.createElement('span');
    for (const node of this._initialNodes) {
      labelSpan.appendChild(node.cloneNode(true));
    }
    el.appendChild(labelSpan);

    const arrow = this.getAttribute('arrow');
    if (arrow && arrow !== 'none') {
      const iconName = arrow.startsWith('arrow-') ? arrow : `arrow-${arrow}`;
      const iconEl = document.createElement('dm-icon');
      iconEl.setAttribute('name', iconName);
      iconEl.style.setProperty('--dm-icon-size', '15px');
      el.appendChild(iconEl);
    }

    this._inner = el;
    this.replaceChildren(el);
  }
}
function registerButton() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-button')) {
    customElements.define('dm-button', DmButton);
  }
}

/* --- components/dm-wordmark.js --- */
/**
 * <dm-wordmark> — Interactive dot-matrix typography & SVG logo renderer.
 * Supports Chinese, English, custom web fonts, SVG rasterization, 5 physics effects,
 * 4 dot shapes, SEO-safe hidden text, IntersectionObserver reveal, and idle-sleep.
 */




const BaseElement_components_dm_wordmark_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmWordmark extends BaseElement_components_dm_wordmark_js {
  static get observedAttributes() {
    return [
      'text',
      'effect',
      'reveal',
      'shape',
      'gap',
      'dot-size',
      'height',
      'align',
      'color',
      'accent',
      'font',
      'font-weight',
      'svg-src',
    ];
  }

  constructor() {
    super();
    this._dots = [];
    this._mouse = { x: -9999, y: -9999, active: false };
    this._ripples = [];
    this._revealStart = 0;
    this._hasRevealed = false;
    this._canvas = null;
    this._srEl = null;
    this._task = null;
    this._ro = null;
    this._io = null;
    this._unsubTheme = null;
    this._unsubMotion = null;
    this._svgImg = null;
    this._dirtySample = true;
  }

  connectedCallback() {
    if (!this._canvas) {
      this._srEl = document.createElement('span');
      this._srEl.className = 'dm-sr-only';
      this._canvas = document.createElement('canvas');
      this._canvas.setAttribute('aria-hidden', 'true');
      this.appendChild(this._srEl);
      this.appendChild(this._canvas);
    }

    this._applySize();
    this._syncSrText();

    this._onMove = (e) => {
      if (this._effect() === 'static' || prefersReducedMotion()) return;
      const r = this._canvas.getBoundingClientRect();
      this._mouse.x = e.clientX - r.left;
      this._mouse.y = e.clientY - r.top;
      this._mouse.active = true;
      this._task?.wake();
    };
    this._onLeave = () => {
      this._mouse.active = false;
      this._task?.wake();
    };
    this._onClick = (e) => {
      if (this._effect() === 'static' || prefersReducedMotion()) return;
      const r = this._canvas.getBoundingClientRect();
      this.burst(e.clientX - r.left, e.clientY - r.top);
    };

    this.addEventListener('pointermove', this._onMove);
    this.addEventListener('pointerleave', this._onLeave);
    this.addEventListener('click', this._onClick);

    this._task = ticker.add((now) => this._render(now));

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => {
        this._dirtySample = true;
        this._task?.wake();
      });
      this._ro.observe(this);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          this._task?.setVisible(vis);
          if (vis && !this._hasRevealed) {
            this._hasRevealed = true;
            this._revealStart = performance.now();
            this._task?.wake();
          }
        },
        { threshold: 0.05 }
      );
      this._io.observe(this);
    } else {
      this._hasRevealed = true;
      this._revealStart = performance.now();
    }

    this._unsubTheme = subscribeTheme(() => this._task?.wake());
    this._unsubMotion = subscribeMotion(() => {
      this._dirtySample = true;
      this._task?.wake();
    });

    if (this.getAttribute('svg-src')) {
      this._loadSvg(this.getAttribute('svg-src'));
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        this._dirtySample = true;
        this._task?.wake();
      });
    }

    this._dirtySample = true;
    this._task.wake();
  }

  disconnectedCallback() {
    this.removeEventListener('pointermove', this._onMove);
    this.removeEventListener('pointerleave', this._onLeave);
    this.removeEventListener('click', this._onClick);
    this._task?.dispose();
    this._ro?.disconnect();
    this._io?.disconnect();
    this._unsubTheme?.();
    this._unsubMotion?.();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'height') this._applySize();
    if (name === 'text') {
      this._syncSrText();
      this._revealStart = performance.now();
      this._hasRevealed = true;
    }
    if (name === 'svg-src' && newVal) {
      this._loadSvg(newVal);
    }
    this._dirtySample = true;
    this._task?.wake();
  }

  /** Replay the entrance scan animation. */
  replay() {
    this._hasRevealed = true;
    this._revealStart = performance.now();
    for (const d of this._dots) {
      d.x = d.tx;
      d.y = d.ty;
      d.vx = 0;
      d.vy = 0;
    }
    this._task?.wake();
  }

  /** Emit a radial physics burst / ripple at local canvas coordinates (x, y). */
  burst(x, y) {
    const eff = this._effect();
    if (eff === 'ripple') {
      this._ripples.push({ x, y, start: performance.now(), maxR: 260 });
    } else {
      for (const d of this._dots) {
        const dx = d.x - x;
        const dy = d.y - y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 150) {
          const f = (1 - dist / 150) * 9.5;
          d.vx += (dx / dist) * f;
          d.vy += (dy / dist) * f;
        }
      }
    }
    this._task?.wake();
  }

  _effect() {
    return (this.getAttribute('effect') || 'repel').toLowerCase();
  }

  _applySize() {
    const h = this.getAttribute('height');
    if (h) {
      this.style.height = /^\d+$/.test(h) ? `${h}px` : h;
    } else if (!this.style.height) {
      this.style.height = '120px';
    }
  }

  _syncSrText() {
    if (this._srEl) {
      this._srEl.textContent = this.getAttribute('text') || this.getAttribute('aria-label') || '';
    }
  }

  _loadSvg(src) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this._svgImg = img;
      this._dirtySample = true;
      this._revealStart = performance.now();
      this._task?.wake();
    };
    img.src = src;
  }

  _sample(w, h, tokens) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, w, h);

    const align = (this.getAttribute('align') || 'center').toLowerCase();
    const svgSrc = this.getAttribute('svg-src');

    if (svgSrc && this._svgImg && this._svgImg.complete && this._svgImg.naturalWidth > 0) {
      const pad = 8;
      const scale = Math.min(
        (w - pad * 2) / this._svgImg.naturalWidth,
        (h - pad * 2) / this._svgImg.naturalHeight
      );
      const dw = this._svgImg.naturalWidth * scale;
      const dh = this._svgImg.naturalHeight * scale;
      const dx = align === 'left' ? pad : align === 'right' ? w - dw - pad : (w - dw) / 2;
      const dy = (h - dh) / 2;
      octx.drawImage(this._svgImg, dx, dy, dw, dh);
    } else {
      const text = this.getAttribute('text') || 'DOTMATRIX';
      const fontFamily = this.getAttribute('font') || tokens.fontSans;
      const fontWeight = this.getAttribute('font-weight') || '900';
      const maxW = w * 0.96;
      let fontSize = Math.max(18, Math.floor(h * 0.82));
      octx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      const measured = octx.measureText(text).width;
      if (measured > maxW && measured > 0) {
        fontSize = Math.max(14, Math.floor(fontSize * (maxW / measured)));
        octx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      }
      octx.textBaseline = 'middle';
      octx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
      octx.fillStyle = '#ffffff';
      const tx = align === 'left' ? 4 : align === 'right' ? w - 4 : w / 2;
      octx.fillText(text, tx, h / 2 + fontSize * 0.04);
    }

    const imgData = octx.getImageData(0, 0, w, h).data;
    const gapAttr = Number(this.getAttribute('gap'));
    const step = Number.isFinite(gapAttr) && gapAttr >= 3 ? gapAttr : w < 480 ? 5 : 6;
    const dotSizeAttr = Number(this.getAttribute('dot-size'));
    const baseR = Number.isFinite(dotSizeAttr) && dotSizeAttr > 0 ? dotSizeAttr : step * 0.36;
    const reveal = (this.getAttribute('reveal') || 'diagonal').toLowerCase();

    const dots = [];
    for (let y = Math.floor(step / 2); y < h; y += step) {
      for (let x = Math.floor(step / 2); x < w; x += step) {
        const a = imgData[(y * w + x) * 4 + 3];
        if (a > 105) {
          let delay = 0;
          if (reveal === 'diagonal') {
            delay = (x / w) * 0.34 + (y / h) * 0.14;
          } else if (reveal === 'center') {
            delay = (Math.hypot(x - w / 2, y - h / 2) / Math.hypot(w / 2, h / 2)) * 0.42;
          } else if (reveal === 'scanline') {
            delay = (y / h) * 0.36;
          } else if (reveal === 'random') {
            delay = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.4;
          }
          dots.push({ tx: x, ty: y, x, y, vx: 0, vy: 0, r: baseR, delay });
        }
      }
    }
    this._dots = dots;
    this._dirtySample = false;
  }

  _render(now) {
    if (!this._canvas) return false;
    const { ctx, w, h } = setupCanvas(this._canvas);
    if (w < 4 || h < 4) return false;

    const tokens = readTokens(this);
    if (this._dirtySample) {
      this._sample(w, h, tokens);
    }

    ctx.clearRect(0, 0, w, h);
    const reduced = prefersReducedMotion();
    const effect = reduced ? 'static' : this._effect();
    const shape = this.getAttribute('shape') || tokens.dotShape || 'circle';
    const fgColor = this.getAttribute('color') || tokens.dotFg;
    const accentColor = this.getAttribute('accent') || tokens.accent;
    const revealMode = (this.getAttribute('reveal') || 'diagonal').toLowerCase();

    const elapsed = (now - this._revealStart) / 1000;
    let needsMoreFrames = false;

    // Prune expired ripples
    if (this._ripples.length > 0) {
      this._ripples = this._ripples.filter((rp) => now - rp.start < 900);
      if (this._ripples.length > 0) needsMoreFrames = true;
    }

    if (effect === 'wave') needsMoreFrames = true;

    for (const d of this._dots) {
      let appear = 1;
      if (!reduced && revealMode !== 'none') {
        appear = clamp((elapsed - d.delay) / 0.28, 0, 1);
        if (appear < 1) needsMoreFrames = true;
      }
      if (appear <= 0.01) continue;

      let extraScale = 1;
      let useAccent = false;

      if (effect === 'repel' || effect === 'attract') {
        if (this._mouse.active) {
          const dx = d.x - this._mouse.x;
          const dy = d.y - this._mouse.y;
          const dist = Math.hypot(dx, dy);
          const influence = 72;
          if (dist < influence && dist > 0.01) {
            const dir = effect === 'attract' ? -1 : 1;
            const force = (1 - dist / influence) * 2.15 * dir;
            d.vx += (dx / dist) * force;
            d.vy += (dy / dist) * force;
            needsMoreFrames = true;
          }
        }
        d.vx += (d.tx - d.x) * 0.14;
        d.vy += (d.ty - d.y) * 0.14;
        d.vx *= 0.78;
        d.vy *= 0.78;
        d.x += d.vx;
        d.y += d.vy;

        const disp = Math.hypot(d.x - d.tx, d.y - d.ty);
        const speed = Math.hypot(d.vx, d.vy);
        if (disp > 0.08 || speed > 0.04) {
          needsMoreFrames = true;
        } else {
          d.x = d.tx;
          d.y = d.ty;
          d.vx = 0;
          d.vy = 0;
        }
        extraScale = 1 + Math.min(0.42, disp * 0.038);
        useAccent = disp > 2.4;
      } else if (effect === 'wave') {
        const wy = Math.sin(d.tx * 0.045 - now * 0.004) * 3.2;
        d.x = d.tx;
        d.y = d.ty + wy;
        if (this._mouse.active) {
          const md = Math.hypot(d.x - this._mouse.x, d.y - this._mouse.y);
          if (md < 80) {
            extraScale = 1 + (1 - md / 80) * 0.45;
            useAccent = md < 54;
          }
        }
      } else if (effect === 'ripple') {
        d.x = d.tx;
        d.y = d.ty;
        for (const rp of this._ripples) {
          const progress = (now - rp.start) / 900;
          const ringR = progress * rp.maxR;
          const dist = Math.hypot(d.tx - rp.x, d.ty - rp.y);
          const band = Math.abs(dist - ringR);
          if (band < 24) {
            const k = (1 - band / 24) * (1 - progress);
            extraScale = Math.max(extraScale, 1 + k * 0.75);
            if (k > 0.25) useAccent = true;
          }
        }
        if (this._mouse.active) {
          const md = Math.hypot(d.tx - this._mouse.x, d.ty - this._mouse.y);
          if (md < 65) {
            extraScale = Math.max(extraScale, 1 + (1 - md / 65) * 0.42);
            useAccent = useAccent || md < 42;
            needsMoreFrames = true;
          }
        }
      } else {
        d.x = d.tx;
        d.y = d.ty;
      }

      ctx.fillStyle = useAccent ? accentColor : fgColor;
      ctx.globalAlpha = appear * (useAccent ? 1 : 0.94);
      drawDot(ctx, d.x, d.y, d.r * appear * extraScale, shape);
    }

    ctx.globalAlpha = 1;
    return needsMoreFrames;
  }
}
function registerWordmark() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-wordmark')) {
    customElements.define('dm-wordmark', DmWordmark);
  }
}

/* --- components/dm-frame.js --- */
/**
 * <dm-frame> — Dot-matrix rounded perimeter card container.
 * Wraps any arbitrary HTML content with discrete dot-matrix border, cursor spotlight,
 * perimeter chase pulse, optional hardware header bar + LED, and automatic idle-sleep.
 */




const BaseElement_components_dm_frame_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmFrame extends BaseElement_components_dm_frame_js {
  static get observedAttributes() {
    return [
      'radius',
      'gap',
      'dot-size',
      'shape',
      'variant',
      'chase',
      'always-chase',
      'spotlight',
      'accent',
      'label',
      'status',
      'led',
    ];
  }

  constructor() {
    super();
    this._canvas = null;
    this._bar = null;
    this._pts = [];
    this._dims = { w: 0, h: 0 };
    this._hover = false;
    this._glow = 0;
    this._pulseStart = -9999;
    this._mx = 0;
    this._my = 0;
    this._phase = Math.random() * 100;
    this._task = null;
    this._ro = null;
    this._io = null;
    this._unsubTheme = null;
    this._unsubMotion = null;
  }

  connectedCallback() {
    if (!this._canvas) {
      this._canvas = document.createElement('canvas');
      this._canvas.className = 'dm-frame__canvas';
      this._canvas.setAttribute('aria-hidden', 'true');
      this.prepend(this._canvas);
    }

    this._syncRadiusVar();
    this._syncHeaderBar();

    this._onEnter = () => {
      this._hover = true;
      this._task?.wake();
    };
    this._onLeave = () => {
      this._hover = false;
      this._task?.wake();
    };
    this._onMove = (e) => {
      const r = this.getBoundingClientRect();
      this._mx = e.clientX - r.left;
      this._my = e.clientY - r.top;
      this._task?.wake();
    };
    this._onClick = () => {
      this._pulseStart = performance.now();
      this._task?.wake();
    };

    this.addEventListener('pointerenter', this._onEnter);
    this.addEventListener('pointerleave', this._onLeave);
    this.addEventListener('pointermove', this._onMove);
    this.addEventListener('click', this._onClick);

    this._task = ticker.add((now) => this._render(now));

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => {
        this._dims = { w: 0, h: 0 };
        this._task?.wake();
      });
      this._ro.observe(this);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          this._task?.setVisible(vis);
          if (vis) this._task?.wake();
        },
        { threshold: 0.02 }
      );
      this._io.observe(this);
    }

    this._unsubTheme = subscribeTheme(() => this._task?.wake());
    this._unsubMotion = subscribeMotion(() => this._task?.wake());
    this._task.wake();
  }

  disconnectedCallback() {
    this.removeEventListener('pointerenter', this._onEnter);
    this.removeEventListener('pointerleave', this._onLeave);
    this.removeEventListener('pointermove', this._onMove);
    this.removeEventListener('click', this._onClick);
    this._task?.dispose();
    this._ro?.disconnect();
    this._io?.disconnect();
    this._unsubTheme?.();
    this._unsubMotion?.();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'radius') this._syncRadiusVar();
    if (name === 'label' || name === 'status' || name === 'led') this._syncHeaderBar();
    this._dims = { w: 0, h: 0 };
    this._task?.wake();
  }

  _syncRadiusVar() {
    const r = Number(this.getAttribute('radius'));
    if (Number.isFinite(r) && r >= 0) {
      this.style.setProperty('--dm-frame-radius', `${r}px`);
    }
  }

  _syncHeaderBar() {
    const label = this.getAttribute('label');
    const status = this.getAttribute('status');
    const led = this.getAttribute('led');

    if (!label && !status && !led) {
      if (this._bar) {
        this._bar.remove();
        this._bar = null;
      }
      return;
    }

    if (!this._bar) {
      this._bar = document.createElement('div');
      this._bar.className = 'dm-frame__bar';
    }
    if (this._canvas && this._bar.parentNode !== this) {
      this._canvas.after(this._bar);
    }

    const leftSpan = document.createElement('span');
    leftSpan.textContent = label || '';

    const rightWrap = document.createElement('span');
    rightWrap.className = 'dm-frame__bar-right';
    if (status) {
      const st = document.createElement('span');
      st.textContent = status;
      rightWrap.appendChild(st);
    }
    if (led) {
      const ledEl = document.createElement('dm-led');
      ledEl.setAttribute('status', led === 'on' ? 'live' : led);
      ledEl.setAttribute('grid', '2x2');
      rightWrap.appendChild(ledEl);
    }

    this._bar.replaceChildren(leftSpan, rightWrap);
  }

  _render(now) {
    if (!this._canvas) return false;
    const { ctx, w, h } = setupCanvas(this._canvas);
    if (w < 6 || h < 6) return false;

    const radius = Number.isFinite(Number(this.getAttribute('radius'))) && this.hasAttribute('radius')
      ? Number(this.getAttribute('radius'))
      : 12;
    const gap = Number(this.getAttribute('gap')) || 6;
    const dotSize = Number(this.getAttribute('dot-size')) || 1.05;
    const variant = (this.getAttribute('variant') || 'full').toLowerCase();

    if (this._dims.w !== w || this._dims.h !== h) {
      this._dims = { w, h };
      this._pts = sampleRoundedRect(w, h, radius, gap, variant);
    }

    const reduced = prefersReducedMotion();
    const tokens = readTokens(this);
    const shape = this.getAttribute('shape') || tokens.dotShape || 'circle';
    const accent = this.getAttribute('accent') || tokens.accent;
    const chaseEnabled = this.getAttribute('chase') !== 'false';
    const alwaysChase = this.hasAttribute('always-chase') && this.getAttribute('always-chase') !== 'false';
    const spotlightEnabled = this.getAttribute('spotlight') !== 'false';

    const targetGlow = this._hover ? 1 : 0;
    this._glow += (targetGlow - this._glow) * (reduced ? 1 : 0.14);
    if (Math.abs(targetGlow - this._glow) < 0.005) this._glow = targetGlow;

    const pulseElapsed = now - this._pulseStart;
    const pulseActive = !reduced && pulseElapsed >= 0 && pulseElapsed < 680;
    const pulseProgress = pulseActive ? pulseElapsed / 680 : 0;

    ctx.clearRect(0, 0, w, h);
    const n = this._pts.length;
    const chaseIdx = ((now * 0.055 + this._phase) % Math.max(1, n));
    const pulseIdx = pulseProgress * n;

    for (let i = 0; i < n; i++) {
      const p = this._pts[i];
      let color = tokens.dotMuted;
      let alpha = 0.85;
      let r = dotSize;

      let mouseBoost = 0;
      if (spotlightEnabled && this._glow > 0.01) {
        const dist = Math.hypot(p.x - this._mx, p.y - this._my);
        mouseBoost = Math.max(0, 1 - dist / 110) * this._glow;
      }

      let chaseBoost = 0;
      const chaseStrength = alwaysChase ? Math.max(0.72, this._glow) : this._glow;
      if (!reduced && chaseEnabled && chaseStrength > 0.02) {
        const ringDist = Math.min(Math.abs(i - chaseIdx), n - Math.abs(i - chaseIdx));
        chaseBoost = Math.max(0, 1 - ringDist / 13) * chaseStrength;
      }

      if (pulseActive) {
        const pDist = Math.min(Math.abs(i - pulseIdx), n - Math.abs(i - pulseIdx));
        const pBoost = Math.max(0, 1 - pDist / 16) * (1 - pulseProgress);
        chaseBoost = Math.max(chaseBoost, pBoost);
      }

      const boost = Math.max(mouseBoost, chaseBoost);
      if (boost > 0.06) {
        color = chaseBoost >= mouseBoost ? accent : tokens.dotFg;
        alpha = Math.min(1, 0.35 + boost * 0.65);
        r = dotSize + boost * 0.9;
      }

      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      drawDot(ctx, p.x, p.y, r, shape);
    }

    ctx.globalAlpha = 1;

    const needsMore =
      (!reduced && alwaysChase && chaseEnabled) ||
      (!reduced && this._hover && chaseEnabled) ||
      pulseActive ||
      Math.abs(targetGlow - this._glow) > 0.005;

    return needsMore;
  }
}
function registerFrame() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-frame')) {
    customElements.define('dm-frame', DmFrame);
  }
}

/* --- components/dm-display.js --- */
/**
 * <dm-display> — Dot-matrix LED display for metrics/KPIs/codes and live data scopes.
 * Modes:
 *   - text   : 5x7 LED characters with count / scramble / scan reveal + optional hairline ruler
 *   - wave   : live animated dot-matrix oscilloscope wave
 *   - bars   : live dot-matrix equalizer / metric bars
 *   - matrix : ambient twinkling dot-matrix grid
 */





const BaseElement_components_dm_display_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
const SCRAMBLE_POOL = '0123456789ABCDEF#%+-';
class DmDisplay extends BaseElement_components_dm_display_js {
  static get observedAttributes() {
    return ['mode', 'value', 'animate', 'height', 'pitch', 'shape', 'color', 'ruler', 'subtitle', 'speed'];
  }

  constructor() {
    super();
    this._canvas = null;
    this._rulerEl = null;
    this._subEl = null;
    this._animStart = 0;
    this._hasEntered = false;
    this._task = null;
    this._ro = null;
    this._io = null;
    this._unsubTheme = null;
    this._unsubMotion = null;
  }

  connectedCallback() {
    if (!this._canvas) {
      this._canvas = document.createElement('canvas');
      this._canvas.className = 'dm-display__canvas';
      this.appendChild(this._canvas);
    }

    this._syncExtras();
    this._task = ticker.add((now) => this._render(now));

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._task?.wake());
      this._ro.observe(this);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          this._task?.setVisible(vis);
          if (vis && !this._hasEntered) {
            this._hasEntered = true;
            this._animStart = performance.now();
            this._task?.wake();
          } else if (vis) {
            this._task?.wake();
          }
        },
        { threshold: 0.08 }
      );
      this._io.observe(this);
    } else {
      this._hasEntered = true;
      this._animStart = performance.now();
    }

    this._unsubTheme = subscribeTheme(() => this._task?.wake());
    this._unsubMotion = subscribeMotion(() => this._task?.wake());
    this._task.wake();
  }

  disconnectedCallback() {
    this._task?.dispose();
    this._ro?.disconnect();
    this._io?.disconnect();
    this._unsubTheme?.();
    this._unsubMotion?.();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'value' || name === 'mode') {
      this._animStart = performance.now();
      this._hasEntered = true;
    }
    this._syncExtras();
    this._task?.wake();
  }

  replay() {
    this._hasEntered = true;
    this._animStart = performance.now();
    this._task?.wake();
  }

  _syncExtras() {
    if (!this._canvas) return;
    const h = Number(this.getAttribute('height')) || 40;
    this._canvas.style.height = `${h}px`;

    const value = this.getAttribute('value') || '';
    this.setAttribute('aria-label', this.getAttribute('subtitle') ? `${value} ${this.getAttribute('subtitle')}` : value);

    const wantRuler = this.hasAttribute('ruler') && this.getAttribute('ruler') !== 'false';
    if (wantRuler && !this._rulerEl) {
      this._rulerEl = document.createElement('div');
      this._rulerEl.className = 'dm-display__ruler';
      this._rulerEl.setAttribute('aria-hidden', 'true');
      this.appendChild(this._rulerEl);
    } else if (!wantRuler && this._rulerEl) {
      this._rulerEl.remove();
      this._rulerEl = null;
    }

    const sub = this.getAttribute('subtitle');
    if (sub) {
      if (!this._subEl) {
        this._subEl = document.createElement('div');
        this._subEl.className = 'dm-display__sub';
        this.appendChild(this._subEl);
      }
      this._subEl.textContent = sub;
    } else if (this._subEl) {
      this._subEl.remove();
      this._subEl = null;
    }
  }

  _formatAnimatedText(rawValue, progress, animMode) {
    if (progress >= 1 || animMode === 'none' || animMode === 'scan') {
      return rawValue;
    }
    if (animMode === 'count') {
      const m = rawValue.match(/^([^0-9.-]*)(-?\d+(?:\.\d+)?)(.*)$/);
      if (m) {
        const [, prefix, numStr, suffix] = m;
        const target = Number(numStr);
        const decimals = numStr.includes('.') ? numStr.split('.')[1].length : 0;
        const cur = target * easeOutCubic(progress);
        return `${prefix}${cur.toFixed(decimals)}${suffix}`;
      }
    }
    if (animMode === 'scramble') {
      const chars = rawValue.split('');
      const locked = Math.floor(progress * chars.length);
      return chars
        .map((ch, idx) => {
          if (idx < locked || ch === ' ') return ch;
          const pick = Math.floor((progress * 37 + idx * 7) % SCRAMBLE_POOL.length);
          return SCRAMBLE_POOL[pick];
        })
        .join('');
    }
    return rawValue;
  }

  _renderText(ctx, w, h, tokens, shape, now, reduced) {
    const rawValue = (this.getAttribute('value') || '000').toUpperCase();
    const animMode = reduced ? 'none' : (this.getAttribute('animate') || 'scan').toLowerCase();
    const duration = animMode === 'count' ? 900 : 620;
    const progress = reduced || !this._hasEntered ? 1 : clamp((now - this._animStart) / duration, 0, 1);

    const displayValue = this._formatAnimatedText(rawValue, progress, animMode);
    const chars = displayValue.split('');
    const pitchAttr = Number(this.getAttribute('pitch'));
    const maxCols = Math.max(1, chars.length * 6 - 1);
    const autoPitch = Math.min((h - 4) / 7, (w - 4) / Math.max(maxCols, 18));
    const pitch = Number.isFinite(pitchAttr) && pitchAttr > 0 ? Math.min(pitchAttr, (h - 2) / 7) : Math.max(3, autoPitch);
    const dotR = pitch * 0.34;
    const totalGridCols = Math.floor((w - 4) / pitch);
    const startX = 2 + dotR;
    const startY = Math.max(2 + dotR, (h - 6 * pitch) / 2);

    // Background dim LED grid
    ctx.fillStyle = tokens.dotMuted;
    ctx.globalAlpha = 0.45;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < totalGridCols; c++) {
        drawDot(ctx, startX + c * pitch, startY + r * pitch, dotR * 0.72, shape);
      }
    }

    // Active illuminated characters
    const colorAttr = this.getAttribute('color');
    const activeColor = colorAttr === 'accent' ? tokens.accent : colorAttr || tokens.dotFg;
    ctx.fillStyle = activeColor;

    const scanCols = animMode === 'scan' ? progress * (maxCols + 4) : Infinity;

    for (let ci = 0; ci < chars.length; ci++) {
      const glyph = getGlyph(chars[ci]);
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] !== '1') continue;
          const col = ci * 6 + c;
          if (col > scanCols) continue;
          const leadGlow = animMode === 'scan' && progress < 1 && Math.abs(col - scanCols) < 2.2;
          ctx.fillStyle = leadGlow ? tokens.accent : activeColor;
          ctx.globalAlpha = 1;
          drawDot(ctx, startX + col * pitch, startY + r * pitch, dotR * (leadGlow ? 1.15 : 1), shape);
        }
      }
    }
    ctx.globalAlpha = 1;
    return !reduced && progress < 1;
  }

  _renderScope(ctx, w, h, tokens, shape, mode, now, reduced) {
    const pitch = Number(this.getAttribute('pitch')) || 6;
    const cols = Math.max(4, Math.floor((w - 4) / pitch));
    const rows = Math.max(3, Math.floor((h - 4) / pitch));
    const ox = (w - (cols - 1) * pitch) / 2;
    const oy = (h - (rows - 1) * pitch) / 2;
    const dotR = pitch * 0.3;
    const speed = Number(this.getAttribute('speed')) || 1;
    const t = reduced ? 0 : now * 0.003 * speed;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let level = 0;
        if (mode === 'wave') {
          const yWave = Math.sin(c * 0.34 - t) * (rows * 0.38) + (rows - 1) / 2;
          const dist = Math.abs(r - yWave);
          level = clamp(1 - dist / 1.5, 0, 1);
        } else if (mode === 'bars') {
          const barIdx = Math.floor(c / 2);
          const heightVal =
            (Math.sin(barIdx * 1.1 + t * 1.4) * 0.5 + 0.5) * 0.65 +
            (Math.cos(barIdx * 2.3 - t * 0.9) * 0.5 + 0.5) * 0.35;
          const filledRows = Math.round(heightVal * rows);
          level = rows - r <= filledRows ? (rows - r === filledRows ? 1 : 0.72) : 0;
        } else {
          // matrix spark
          const v = Math.sin(c * 12.7 + r * 31.3 + t * 1.1) * Math.cos(c * 5.3 - r * 9.1 - t * 0.7);
          level = v > 0.55 ? (v - 0.55) / 0.45 : 0;
        }

        if (level > 0.08) {
          ctx.fillStyle = level > 0.7 ? tokens.accent : tokens.dotFg;
          ctx.globalAlpha = 0.25 + level * 0.75;
          drawDot(ctx, ox + c * pitch, oy + r * pitch, dotR * (0.85 + level * 0.35), shape);
        } else {
          ctx.fillStyle = tokens.dotMuted;
          ctx.globalAlpha = 0.38;
          drawDot(ctx, ox + c * pitch, oy + r * pitch, dotR * 0.75, shape);
        }
      }
    }
    ctx.globalAlpha = 1;
    return !reduced;
  }

  _render(now) {
    if (!this._canvas) return false;
    const { ctx, w, h } = setupCanvas(this._canvas);
    if (w < 8 || h < 8) return false;

    ctx.clearRect(0, 0, w, h);
    const tokens = readTokens(this);
    const shape = this.getAttribute('shape') || tokens.dotShape || 'circle';
    const mode = (this.getAttribute('mode') || 'text').toLowerCase();
    const reduced = prefersReducedMotion();

    if (mode === 'text') {
      return this._renderText(ctx, w, h, tokens, shape, now, reduced);
    }
    return this._renderScope(ctx, w, h, tokens, shape, mode, now, reduced);
  }
}
function registerDisplay() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-display')) {
    customElements.define('dm-display', DmDisplay);
  }
}

/* --- components/dm-bg.js --- */
/**
 * <dm-bg> — Subtle interactive dot-matrix background field for Hero / Section containers.
 * Attaches passive pointer listeners to its parent element so it never intercepts clicks,
 * renders cursor proximity glow + click ripples, and auto-sleeps when idle or off-screen.
 */




const BaseElement_components_dm_bg_js = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
class DmBg extends BaseElement_components_dm_bg_js {
  static get observedAttributes() {
    return ['gap', 'dot-size', 'shape', 'pattern', 'interactive', 'radius', 'opacity'];
  }

  constructor() {
    super();
    this._canvas = null;
    this._mouse = { x: -9999, y: -9999, active: false };
    this._ripples = [];
    this._host = null;
    this._task = null;
    this._ro = null;
    this._io = null;
    this._unsubTheme = null;
    this._unsubMotion = null;
  }

  connectedCallback() {
    if (!this._canvas) {
      this._canvas = document.createElement('canvas');
      this._canvas.setAttribute('aria-hidden', 'true');
      this.appendChild(this._canvas);
    }

    this._host = this.parentElement;
    this._onMove = (e) => {
      if (this.getAttribute('interactive') === 'false' || prefersReducedMotion()) return;
      const r = this._canvas.getBoundingClientRect();
      this._mouse.x = e.clientX - r.left;
      this._mouse.y = e.clientY - r.top;
      this._mouse.active = true;
      this._task?.wake();
    };
    this._onLeave = () => {
      this._mouse.active = false;
      this._task?.wake();
    };
    this._onClick = (e) => {
      if (this.getAttribute('interactive') === 'false' || prefersReducedMotion()) return;
      const r = this._canvas.getBoundingClientRect();
      this._ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, start: performance.now() });
      this._task?.wake();
    };

    if (this._host) {
      this._host.addEventListener('pointermove', this._onMove, { passive: true });
      this._host.addEventListener('pointerleave', this._onLeave, { passive: true });
      this._host.addEventListener('click', this._onClick, { passive: true });
    }

    this._task = ticker.add((now) => this._render(now));

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._task?.wake());
      this._ro.observe(this);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          this._task?.setVisible(vis);
          if (vis) this._task?.wake();
        },
        { threshold: 0.01 }
      );
      this._io.observe(this);
    }

    this._unsubTheme = subscribeTheme(() => this._task?.wake());
    this._unsubMotion = subscribeMotion(() => this._task?.wake());
    this._task.wake();
  }

  disconnectedCallback() {
    if (this._host) {
      this._host.removeEventListener('pointermove', this._onMove);
      this._host.removeEventListener('pointerleave', this._onLeave);
      this._host.removeEventListener('click', this._onClick);
    }
    this._task?.dispose();
    this._ro?.disconnect();
    this._io?.disconnect();
    this._unsubTheme?.();
    this._unsubMotion?.();
  }

  attributeChangedCallback() {
    this._task?.wake();
  }

  _render(now) {
    if (!this._canvas) return false;
    const { ctx, w, h } = setupCanvas(this._canvas);
    if (w < 8 || h < 8) return false;

    const tokens = readTokens(this);
    const gap = Math.max(10, Number(this.getAttribute('gap')) || 22);
    const dotSize = Number(this.getAttribute('dot-size')) || 1.25;
    const radius = Number(this.getAttribute('radius')) || 140;
    const baseOpacity = clamp(Number(this.getAttribute('opacity')) || 0.42, 0.05, 1);
    const pattern = (this.getAttribute('pattern') || 'grid').toLowerCase();
    const shape = this.getAttribute('shape') || tokens.dotShape || 'circle';
    const reduced = prefersReducedMotion();

    this._ripples = this._ripples.filter((rp) => now - rp.start < 950);

    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const maxCenterDist = Math.hypot(cx, cy) || 1;

    for (let y = gap / 2; y < h; y += gap) {
      for (let x = gap / 2; x < w; x += gap) {
        let mask = 1;
        if (pattern === 'radial') {
          mask = clamp(1 - Math.hypot(x - cx, y - cy) / (maxCenterDist * 0.92), 0.05, 1);
        } else if (pattern === 'fade') {
          mask = clamp(1 - (y / h) * 0.85, 0.08, 1);
        }

        let boost = 0;
        if (!reduced && this._mouse.active) {
          const d = Math.hypot(x - this._mouse.x, y - this._mouse.y);
          if (d < radius) {
            boost = Math.max(boost, 1 - d / radius);
          }
        }
        if (!reduced) {
          for (const rp of this._ripples) {
            const prog = (now - rp.start) / 950;
            const ringR = prog * 300;
            const d = Math.hypot(x - rp.x, y - rp.y);
            const band = Math.abs(d - ringR);
            if (band < 32) {
              boost = Math.max(boost, (1 - band / 32) * (1 - prog));
            }
          }
        }

        ctx.fillStyle = boost > 0.22 ? tokens.accent : tokens.dotMuted;
        ctx.globalAlpha = clamp((baseOpacity + boost * 0.65) * mask, 0, 1);
        drawDot(ctx, x, y, dotSize * (1 + boost * 1.1), shape);
      }
    }

    ctx.globalAlpha = 1;
    return !reduced && this._ripples.length > 0;
  }
}
function registerBg() {
  if (typeof customElements !== 'undefined' && !customElements.get('dm-bg')) {
    customElements.define('dm-bg', DmBg);
  }
}

function registerAll() {
  registerLed();
  registerIcon();
  registerDivider();
  registerSegmented();
  registerButton();
  registerWordmark();
  registerFrame();
  registerDisplay();
  registerBg();
}

const DotMatrix = {
  version: "1.0.0",
  registerAll,
  themes: BUILTIN_THEMES,
  getThemes,
  registerTheme,
  setTheme,
  setAccent,
  setDotShape,
  readTokens,
  subscribeTheme,
  contrastForeground,
  config: setConfig,
  prefersReducedMotion,
  wipe: DotWipe.transition.bind(DotWipe),
  bindWipeLinks: DotWipe.bindLinks.bind(DotWipe),
  ticker,
};

if (typeof window !== 'undefined' && typeof customElements !== 'undefined') {
  registerAll();
  window.DotMatrix = DotMatrix;
}

global.DotMatrix = DotMatrix;
global.DotWipe = DotWipe;
})(typeof window !== 'undefined' ? window : globalThis);
