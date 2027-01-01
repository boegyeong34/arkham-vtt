/* ============================================================================
   SiteEditor.jsx — "홈페이지 편집" 창
   - 화면의 어떤 요소든 클릭해서 고르고 → 색/글자/배경(이미지)/테두리/그림자/위치/크기/문구/숨김을 바꿉니다.
   - 테마(색 · 글꼴 · UI 크기), 규칙 목록, 프리셋, 백업(JSON), 직접 CSS, 되돌리기(Ctrl+Z) 포함.
   - 이 브라우저에만 저장됩니다(localStorage + IndexedDB). 다른 플레이어 화면에는 영향 없음.
   - 안전장치: 주소 뒤에 ?noedit 를 붙이면 모든 편집이 꺼진 채로 열립니다(화면이 망가졌을 때 복구용).
   - 단축키: Ctrl+Shift+E 로 열기/닫기, 요소 선택 중 Esc 로 취소.
   ============================================================================ */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const LS_KEY = 'vtt_site_editor_v1';
const IDB_NAME = 'vtt_site_editor';
const IDB_STORE = 'images';
const STYLE_ID = 'vtt-site-editor-style';
const FONT_LINK_ID = 'vtt-site-editor-font';
const ED = 'data-site-editor';
const Z = 2147483000;

/* 밝은 수사국 테마(.gamefx)의 기본 색 — App.jsx의 GAME_THEME_CSS 값과 같게 유지 */
const DEF = {
  accent: '#1f4bff',
  line: '#0b0d12',
  lineAlpha: 0.3,
  panel: '#f7f8fb',
  panelAlpha: 0.96,
  text: '#0b0d12',
  muted: '#5a6478',
  mapTop: '#f3f5f9',
  mapBottom: '#e2e6ee',
};

const THEME_PRESETS = [
  { name: '수사국 블루 (기본)', theme: {} },
  { name: '인외 레드 라벨', theme: { accent: '#e5173f', line: '#140a0c', mapTop: '#f7efec', mapBottom: '#e9dcd6', muted: '#7a6468' } },
  { name: '증거 테이프 옐로', theme: { accent: '#e0a800', line: '#14130a', mapTop: '#f6f4e4', mapBottom: '#e8e4c8', muted: '#6f6c52' } },
  { name: '감식반 청록', theme: { accent: '#008f8f', line: '#07191a', mapTop: '#eaf5f4', mapBottom: '#d6e8e6', muted: '#4f6f70' } },
  { name: '공조 모노', theme: { accent: '#2b2f3a', line: '#0b0d12', mapTop: '#efefef', mapBottom: '#dcdcdc', muted: '#666b75' } },
  { name: '보랏빛 단서', theme: { accent: '#6d3df0', line: '#120c24', mapTop: '#f1eefc', mapBottom: '#e0daf6', muted: '#6b6485' } },
];
const THEME_COLOR_KEYS = ['accent', 'line', 'lineAlpha', 'panel', 'panelAlpha', 'text', 'muted', 'mapTop', 'mapBottom'];

const WEB_FONTS = [
  'Noto Sans KR', 'Noto Serif KR', 'Nanum Gothic', 'Nanum Myeongjo', 'Gothic A1', 'IBM Plex Sans KR',
  'Gowun Dodum', 'Gowun Batang', 'Black Han Sans', 'Do Hyeon', 'Jua', 'Rajdhani', 'Orbitron',
];

const BAD_CLASS = /(:|^ring|^cursor-|^animate-|^transition|^duration|^ease-|^group|^peer|^select-|^pointer-events|^se-)/;

/* ───────────────────────── 앱 ↔ 편집기 연결(브리지) ─────────────────────────
   App.jsx가 이 객체로 "GM인지 / 방에 공유된 꾸밈 / 공유 저장 함수"를 알려 줍니다.
   (SiteEditor를 App 바깥에 두어도 값을 주고받을 수 있게 하려는 장치)             */
const bridgeState = {
  ctx: { isGm: false, canPublish: false, publish: null, roomThemeJson: '' },
  subs: new Set(),
};
export const SiteEditorBridge = {
  set(patch) {
    bridgeState.ctx = { ...bridgeState.ctx, ...patch };
    bridgeState.subs.forEach((f) => f());
  },
};
function useBridge() {
  const [ctx, setCtx] = useState(bridgeState.ctx);
  useEffect(() => {
    const f = () => setCtx(bridgeState.ctx);
    bridgeState.subs.add(f);
    f();
    return () => {
      bridgeState.subs.delete(f);
    };
  }, []);
  return ctx;
}
const SHARE_MAX = 780000; // Firestore 문서 1MiB 한도보다 넉넉히 작게

/* ───────────────────────── 작은 유틸 ───────────────────────── */
const uid =() => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const cssEsc = (s) =>
  typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : String(s).replace(/([^\w-])/g, '\\$1');
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
function hexToRgba(hex, a = 1) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function toHex(css) {
  const m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(css || '');
  if (!m) return '#000000';
  return '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('');
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const safeUrl = (u) => String(u || '').replace(/["()\s\\]/g, (c) => encodeURIComponent(c));

/* ───────────────────────── IndexedDB (이미지 보관) ───────────────────────── */
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbPut(k, v) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(v, k);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    /* 사생활 보호 모드 등: 이미지는 이번 방문 동안만 유지 */
  }
}
async function idbAll() {
  try {
    const db = await idbOpen();
    return await new Promise((res, rej) => {
      const out = {};
      const rq = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).openCursor();
      rq.onsuccess = () => {
        const c = rq.result;
        if (c) {
          out[c.key] = c.value;
          c.continue();
        } else res(out);
      };
      rq.onerror = () => rej(rq.error);
    });
  } catch {
    return {};
  }
}

/* 움직이는 이미지(APNG · GIF · 애니메이션 WebP)인지 파일 머리말로 확인 */
export async function isAnimatedImageFile(file) {
  try {
    if (!file || !/^image\/(png|apng|gif|webp)/i.test(file.type || '')) return false;
    const buf = new Uint8Array(await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer());
    // PNG: IDAT 앞에 acTL 조각이 있으면 APNG
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      let p = 8;
      while (p + 8 <= buf.length) {
        const len = ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) >>> 0;
        const type = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
        if (type === 'acTL') return true;
        if (type === 'IDAT' || type === 'IEND') return false;
        p += 12 + len;
      }
      return false;
    }
    // GIF: 그림 제어 블록이 2개 이상이면 움직이는 GIF
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
      let n = 0;
      for (let i = 0; i < buf.length - 2; i++) {
        if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04 && ++n > 1) return true;
      }
      return false;
    }
    // WebP: ANIM 조각이 있으면 애니메이션
    if (buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) {
      for (let i = 12; i < buf.length - 4; i++) {
        if (buf[i] === 0x41 && buf[i + 1] === 0x4e && buf[i + 2] === 0x49 && buf[i + 3] === 0x4d) return true;
      }
    }
  } catch {
    /* 판별 실패 시 일반 이미지로 처리 */
  }
  return false;
}

function fileToDataUrl(file, maxSide = 1600) {
  // 움직이는 이미지는 원본 그대로 (3MB 이하)
  return isAnimatedImageFile(file).then((anim) => {
    if (anim && file.size <= 3 * 1024 * 1024) {
      return new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onerror = rej;
        fr.onload = () => res(String(fr.result || ''));
        fr.readAsDataURL(file);
      });
    }
    return fileToDataUrlStatic(file, maxSide);
  });
}
function fileToDataUrlStatic(file, maxSide = 1600) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * k));
        const h = Math.max(1, Math.round(img.height * k));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const keepAlpha = /png|gif|svg/.test(file.type);
        const want = keepAlpha ? 'image/png' : 'image/webp';
        let out = c.toDataURL(want, 0.85);
        if (!out.startsWith('data:' + want)) out = c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.85);
        res(out);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/* ───────────────────────── 선택자 만들기 ───────────────────────── */
function pathOf(el) {
  const parts = [];
  let n = el;
  while (n && n.nodeType === 1 && n !== document.documentElement) {
    if (n === document.body) {
      parts.unshift('body');
      break;
    }
    if (n.id && /^[A-Za-z][\w-]*$/.test(n.id)) {
      parts.unshift('#' + cssEsc(n.id));
      break;
    }
    const p = n.parentElement;
    const idx = p ? Array.prototype.indexOf.call(p.children, n) + 1 : 1;
    parts.unshift(`${n.tagName.toLowerCase()}:nth-child(${idx})`);
    n = p;
  }
  return parts.join('>');
}
function makeTarget(el) {
  const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  const good = classes.filter((c) => !BAD_CLASS.test(c));
  return {
    mode: 'path',
    path: pathOf(el),
    tag: el.tagName.toLowerCase(),
    classes: good.slice(0, 14),
    chosen: good.slice(0, 3),
  };
}
const NOT_EDITOR = `:not([${ED}]):not([${ED}] *)`;
function selectorOf(t) {
  if (!t) return '';
  const base = t.mode === 'path' ? t.path : `${t.tag}${(t.chosen || []).map((c) => '.' + cssEsc(c)).join('')}`;
  return `html ${base}${NOT_EDITOR}`;
}
function labelOf(el, t) {
  const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return `${t.tag}${txt ? ` "${txt}"` : ''}${t.mode === 'class' ? ' (같은 모양 전체)' : ''}`;
}

/* ───────────────────────── CSS 만들기 ───────────────────────── */
function declsOf(p, images) {
  const d = [];
  const A = (k, v) => d.push(`${k}:${v}!important`);
  if (p.color) A('color', p.color);
  if (p.fontSize) A('font-size', p.fontSize + 'px');
  if (p.fontWeight) A('font-weight', p.fontWeight);
  if (p.fontFamily) A('font-family', p.fontFamily);
  if (p.textAlign) A('text-align', p.textAlign);
  if (p.bgColor) A('background-color', hexToRgba(p.bgColor, (p.bgAlpha ?? 100) / 100));
  const img = p.bgImage && images[p.bgImage] ? images[p.bgImage] : p.bgUrl ? safeUrl(p.bgUrl) : '';
  if (img) {
    A('background-image', `url("${img}")`);
    A('background-size', p.bgSize || 'cover');
    A('background-position', 'center');
    A('background-repeat', 'no-repeat');
  }
  if (p.borderWidth !== undefined || p.borderColor) {
    A('border-style', 'solid');
    A('border-width', (p.borderWidth ?? 1) + 'px');
    if (p.borderColor) A('border-color', p.borderColor);
  }
  if (p.radius !== undefined) A('border-radius', p.radius + 'px');
  if (p.padding !== undefined) A('padding', p.padding + 'px');
  if (p.opacity !== undefined) A('opacity', p.opacity / 100);
  if (p.shadow === 'none') A('box-shadow', 'none');
  if (p.shadow === 'soft') A('box-shadow', '0 6px 20px rgba(0,0,0,.45)');
  if (p.shadow === 'glow') A('box-shadow', `0 0 18px ${p.glowColor || DEF.accent}`);
  if (p.blur) A('backdrop-filter', `blur(${p.blur}px)`);
  if (p.tx || p.ty) A('translate', `${p.tx || 0}px ${p.ty || 0}px`);
  if (p.scale && p.scale !== 100) A('scale', p.scale / 100);
  if (p.width) A('width', p.width + 'px');
  if (p.height) A('height', p.height + 'px');
  if (p.width || p.height) {
    A('flex', 'none');
    A('box-sizing', 'border-box'); // 화면에 보이는 크기와 입력한 크기가 같아지도록
  }
  if (p.zIndex !== undefined) A('z-index', p.zIndex);
  if (p.visible === 'none') A('display', 'none');
  if (p.visible === 'invisible') A('visibility', 'hidden');
  if (p.css) {
    p.css
      .replace(/[{}]/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => d.push(/!important/.test(s) ? s : s + '!important'));
  }
  return d;
}
function themeCss(t) {
  const out = [];
  const v = [];
  if (t.accent) v.push(`--ac:${t.accent}`);
  if (t.line || t.lineAlpha !== undefined) v.push(`--ln:${hexToRgba(t.line || DEF.line, t.lineAlpha ?? DEF.lineAlpha)}`);
  if (t.panel || t.panelAlpha !== undefined) v.push(`--bg:${hexToRgba(t.panel || DEF.panel, t.panelAlpha ?? DEF.panelAlpha)}`);
  if (t.line) v.push(`--ink:${t.line}`);
  if (t.text) v.push(`--tx:${t.text}`);
  if (t.muted) v.push(`--mu:${t.muted}`);
  if (v.length) out.push(`html body .gamefx{${v.map((x) => x + '!important').join(';')}}`);
  if (t.mapTop || t.mapBottom) {
    out.push(
      `html body .gamefx main{background:linear-gradient(180deg,${t.mapTop || DEF.mapTop} 0%,${t.mapBottom || DEF.mapBottom} 100%)!important}`
    );
  }
  if (t.uiScale && t.uiScale !== 100) out.push(`html{font-size:${t.uiScale}%!important}`);
  if (t.webFont || t.fontFamily) {
    const fam = t.webFont ? `"${t.webFont}",'Noto Sans KR',sans-serif` : t.fontFamily;
    out.push(`html body *${NOT_EDITOR}{font-family:${fam}!important}`);
  }
  if (t.radius !== undefined)
    out.push(
      `html body :is(button,input,select,textarea):not(.rounded-full)${NOT_EDITOR}{border-radius:${t.radius}px!important}`
    );
  return out.join('\n');
}
function buildAllCss(d, images) {
  const parts = [themeCss(d.theme || {})];
  (d.rules || []).forEach((r) => {
    if (r.enabled === false) return;
    const ds = declsOf(r.p || {}, images);
    if (ds.length) parts.push(`${selectorOf(r.target)}{${ds.join(';')}}`);
  });
  if (d.custom) parts.push(d.custom);
  return parts.join('\n');
}

/* ───────────────────────── 저장 데이터 ───────────────────────── */
const EMPTY = { theme: {}, rules: [], custom: '', presets: [], ui: {} };
function loadData() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return {
        theme: d.theme || {},
        rules: Array.isArray(d.rules) ? d.rules : [],
        custom: d.custom || '',
        presets: Array.isArray(d.presets) ? d.presets : [],
        ui: d.ui || {},
      };
    }
  } catch {
    /* 깨진 저장값은 무시 */
  }
  return { ...EMPTY };
}
const snapOf = (d) => JSON.stringify({ theme: d.theme, rules: d.rules, custom: d.custom });

/* ───────────────────────── UI 조각 ───────────────────────── */
function Sec({ children }) {
  return <div className="se-sec">{children}</div>;
}
function Reset({ show, onClick }) {
  return show ? (
    <button type="button" className="se-x" title="기본값으로" onClick={onClick}>
      ↺
    </button>
  ) : (
    <span className="se-xph" />
  );
}
function ColorRow({ label, value, fallback, onChange, onReset }) {
  const shown = isHex(value) ? value : isHex(fallback) ? fallback : '#000000';
  return (
    <div className="se-row">
      <label>{label}</label>
      <input type="color" value={shown} onChange={(e) => onChange(e.target.value)} />
      <input
        className="se-txt se-mono"
        value={value || ''}
        placeholder={fallback || ''}
        onChange={(e) => onChange(e.target.value)}
      />
      <Reset show={!!value} onClick={onReset} />
    </div>
  );
}
function NumRow({ label, value, placeholder, min, max, step = 1, onChange, onReset }) {
  return (
    <div className="se-row">
      <label>{label}</label>
      <input
        type="number"
        className="se-txt se-mono"
        value={value ?? ''}
        placeholder={placeholder ?? ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => (e.target.value === '' ? onReset() : onChange(Number(e.target.value)))}
      />
      <Reset show={value !== undefined && value !== ''} onClick={onReset} />
    </div>
  );
}
function RangeRow({ label, value, min, max, step = 1, def, onChange, onReset, unit = '' }) {
  const cur = value ?? def;
  return (
    <div className="se-row">
      <label>{label}</label>
      <input type="range" min={min} max={max} step={step} value={cur} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="se-mono se-val">
        {cur}
        {unit}
      </span>
      <Reset show={value !== undefined} onClick={onReset} />
    </div>
  );
}
function SelRow({ label, value, options, onChange, onReset }) {
  return (
    <div className="se-row">
      <label>{label}</label>
      <select className="se-txt" value={value || ''} onChange={(e) => (e.target.value ? onChange(e.target.value) : onReset())}>
        <option value="">(변경 안 함)</option>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <Reset show={!!value} onClick={onReset} />
    </div>
  );
}

const EDITOR_CSS = `
[${ED}],[${ED}] *{box-sizing:border-box;font-family:'Noto Sans KR',system-ui,sans-serif!important;letter-spacing:normal!important;text-transform:none!important;user-select:text}
[${ED}] .se-mono{font-family:ui-monospace,Menlo,Consolas,monospace!important}
[${ED}] button,[${ED}] select,[${ED}] input{font-size:12px;color:#0b0d12}
.se-win{position:fixed;width:372px;height:min(78vh,720px);min-width:300px;min-height:260px;display:flex;flex-direction:column;background:#f7f8fb;border:2px solid #0b0d12;border-radius:0;box-shadow:5px 5px 0 #0b0d12;color:#0b0d12;font-size:12px;line-height:1.4;overflow:hidden;resize:both}
.se-head{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#0b0d12;border-bottom:3px solid #1f4bff;cursor:move;touch-action:none}
.se-head b{flex:1;font-size:13px;color:#fff;letter-spacing:.04em!important}
.se-head b::before{content:'';display:inline-block;width:10px;height:10px;margin-right:6px;background:#1f4bff;clip-path:polygon(50% 0%,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0% 50%,40% 40%)}
.se-ib{background:#fff;border:1px solid #0b0d12;border-radius:0;padding:3px 8px;cursor:pointer}
.se-ib:hover{background:#dfe6ff}.se-ib:disabled{opacity:.35;cursor:default}
.se-tabs{display:flex;border-top:2px solid #0b0d12;background:#0b0d12}
.se-tabs button{flex:1;padding:8px 2px;background:none;border:0;border-top:3px solid transparent;cursor:pointer;color:#c8d0e4;font-weight:700}
.se-tabs button.on{color:#fff;border-top-color:#fff;background:#1f4bff}
.se-body{flex:1;overflow:auto;padding:10px;background:repeating-linear-gradient(0deg,transparent 0 23px,rgba(11,13,18,.035) 23px 24px)}
.se-sec{margin:12px 0 6px;padding-bottom:3px;border-bottom:2px solid #0b0d12;color:#1f4bff;font-weight:800}
.se-row{display:flex;align-items:center;gap:6px;margin:5px 0}
.se-row>label{width:84px;flex:none;color:#5a6478;font-weight:600}
.se-row input[type=color]{width:30px;height:24px;padding:0;border:1px solid #0b0d12;background:none;flex:none}
.se-row input[type=range]{flex:1;min-width:0}
.se-txt{flex:1;min-width:0;background:#fff;border:1px solid #0b0d12;border-radius:0;padding:4px 6px;color:#0b0d12}
.se-val{width:44px;text-align:right;flex:none}
.se-x{width:22px;flex:none;background:none;border:0;color:#e5173f;cursor:pointer;font-weight:900}
.se-xph{width:22px;flex:none}
.se-btn{background:#fff;border:1.5px solid #0b0d12;border-radius:0;padding:6px 10px;cursor:pointer;font-weight:700;box-shadow:2px 2px 0 #0b0d12}
.se-btn:hover{background:#dfe6ff}.se-btn.on{background:#1f4bff;border-color:#0b0d12;color:#fff}.se-btn.on *{color:#fff}
.se-btn.warn{background:#fff0f3;border-color:#e5173f;color:#a0112c}
.se-chip{display:inline-block;margin:2px;padding:2px 7px;border:1px solid #0b0d12;border-radius:0;cursor:pointer;background:#fff}
.se-chip.on{background:#1f4bff;border-color:#0b0d12;color:#fff}
.se-hint{color:#5a6478;font-size:11px;margin:4px 0}
.se-card{border:1px solid #0b0d12;border-left:4px solid #1f4bff;border-radius:0;padding:7px;margin:6px 0;background:#fff}
.se-flex{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.se-launch{position:fixed;left:300px;bottom:12px;width:auto;height:30px;padding:0 12px;font:600 12px 'Noto Sans KR',sans-serif;border-radius:8px;background:#fff;border:1px solid rgba(11,13,18,.18);box-shadow:0 6px 16px -6px rgba(11,13,18,.35);color:#1f4bff;cursor:pointer;opacity:.9;font-size:16px;line-height:1}
.se-launch:hover{opacity:1}
.se-ov{position:fixed;border:2px solid #e5173f;background:rgba(229,23,63,.07);pointer-events:none}
.se-ov.adj{pointer-events:auto;cursor:move}
.se-ov .tag{position:absolute;left:-2px;top:-20px;background:#e5173f;color:#fff;font-size:11px;padding:1px 6px;white-space:nowrap}
.se-ov .grip{position:absolute;right:-9px;bottom:-9px;width:16px;height:16px;background:#e5173f;border:2px solid #fff;cursor:nwse-resize;pointer-events:auto}
.se-hov{position:fixed;border:2px dashed #1f4bff;background:rgba(31,75,255,.1);pointer-events:none}
html.se-picking,html.se-picking *:not([${ED}]):not([${ED}] *){cursor:crosshair!important}
`;

/* ============================================================================
   본체
   ============================================================================ */
export default function SiteEditor({ showLauncher = true }) {
  const [data, setData] = useState(loadData);
  const dataRef = useRef(data);
  const [images, setImages] = useState({});
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('el');
  const [picking, setPicking] = useState(false);
  const [hoverRect, setHoverRect] = useState(null);
  const [target, setTarget] = useState(null);
  const selElRef = useRef(null);
  const [rect, setRect] = useState(null);
  const [adj, setAdj] = useState(false);
  const [resetArm, setResetArm] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [msg, setMsg] = useState('');
  const hist = useRef({ past: [], future: [], key: '', t: 0 });
  const importRef = useRef(null);
  const safeMode = useMemo(
    () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('noedit'),
    []
  );
  const ctx = useBridge();
  const canUse = ctx.canUse !== false; // GM이 막으면(플레이어) 편집기를 쓸 수 없음
  const [forceOpt, setForceOpt] = useState(false);

  /* ── GM이 방에 공유한 꾸밈 + 내 꾸밈 합치기 ── */
  const shared = useMemo(() => {
    try {
      const j = ctx.roomThemeJson ? JSON.parse(ctx.roomThemeJson) : null;
      return j && j.active ? j : null;
    } catch {
      return null;
    }
  }, [ctx.roomThemeJson]);
  const useShared = !!shared && (shared.force || data.ui.useShared !== false);
  const eff = useMemo(() => {
    if (!useShared) return data;
    const sRules = (shared.rules || []).map((r) => ({ ...r, id: 's:' + r.id }));
    /* 고정은 플레이어에게만: GM은 편집 내용이 바로 보이도록 공유본 위에 내 편집을 덮어요 */
    if (shared.force && !ctx.isGm) return { theme: shared.theme || {}, rules: sRules, custom: shared.custom || '' };
    return {
      theme: { ...(shared.theme || {}), ...data.theme },
      rules: [...sRules, ...data.rules],
      custom: [shared.custom || '', data.custom || ''].filter(Boolean).join('\n'),
    };
  }, [data, shared, useShared, ctx.isGm]);
  const effImages = useMemo(() => (useShared ? { ...(shared.images || {}), ...images } : images), [useShared, shared, images]);
  const effRef = useRef(eff);
  effRef.current = eff;

  /* ── 상태 변경(되돌리기 기록 포함) ── */
  const commit = useCallback((mut, mergeKey) => {
    const cur = dataRef.current;
    const next = mut(cur);
    if (next === cur) return;
    const h = hist.current;
    const now = Date.now();
    if (!(mergeKey && h.key === mergeKey && now - h.t < 900)) {
      h.past.push(snapOf(cur));
      if (h.past.length > 80) h.past.shift();
      h.future = [];
    }
    h.key = mergeKey || '';
    h.t = now;
    dataRef.current = next;
    setData(next);
  }, []);
  const restore = useCallback((snap) => {
    const s = JSON.parse(snap);
    const next = { ...dataRef.current, theme: s.theme, rules: s.rules, custom: s.custom };
    dataRef.current = next;
    setData(next);
  }, []);
  const undo = useCallback(() => {
    const h = hist.current;
    if (!h.past.length) return;
    h.future.push(snapOf(dataRef.current));
    h.key = '';
    restore(h.past.pop());
  }, [restore]);
  const redo = useCallback(() => {
    const h = hist.current;
    if (!h.future.length) return;
    h.past.push(snapOf(dataRef.current));
    h.key = '';
    restore(h.future.pop());
  }, [restore]);
  const flash = (t) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 2600);
  };
  const setUi = (patch) => {
    dataRef.current = { ...dataRef.current, ui: { ...dataRef.current.ui, ...patch } };
    setData(dataRef.current);
  };

  /* ── 저장 ── */
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(data));
      } catch {
        /* 용량 초과 시 무시 */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [data]);

  /* ── 이미지 불러오기 ── */
  useEffect(() => {
    idbAll().then((all) => setImages((p) => ({ ...all, ...p })));
  }, []);

  /* ── 스타일 반영 ── */
  const css = useMemo(() => buildAllCss(eff, effImages), [eff, effImages]);
  useEffect(() => {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.body.appendChild(el);
    }
    el.textContent = safeMode ? '' : css;
  }, [css, safeMode]);

  /* ── 웹 폰트 ── */
  useEffect(() => {
    const name = eff.theme.webFont;
    let link = document.getElementById(FONT_LINK_ID);
    if (!name || safeMode) {
      if (link) link.remove();
      return;
    }
    if (!link) {
      link = document.createElement('link');
      link.id = FONT_LINK_ID;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}&display=swap`;
  }, [eff.theme.webFont, safeMode]);

  /* ── 문구 바꾸기 (글자 노드만 바꿔서 React와 충돌 없이) ── */
  const appliedText = useRef(new Map());
  const applyText = useCallback(() => {
    if (safeMode) return;
    const wanted = new Map();
    effRef.current.rules.forEach((r) => {
      if (r.enabled !== false && r.p && r.p.textFrom && r.p.textTo !== undefined && r.p.textTo !== r.p.textFrom)
        wanted.set(r.id, { sel: selectorOf(r.target), from: r.p.textFrom, to: r.p.textTo });
    });
    const swap = (sel, a, b) => {
      let els = [];
      try {
        els = document.querySelectorAll(sel);
      } catch {
        return;
      }
      els.forEach((el) => {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) if (n.nodeValue.trim() === a) n.nodeValue = n.nodeValue.replace(a, b);
      });
    };
    appliedText.current.forEach((old, id) => {
      const now = wanted.get(id);
      if (!now || now.sel !== old.sel || now.from !== old.from || now.to !== old.to) swap(old.sel, old.to, old.from);
    });
    wanted.forEach((w) => swap(w.sel, w.from, w.to));
    appliedText.current = wanted;
  }, [safeMode]);
  useEffect(() => {
    applyText();
  }, [eff.rules, applyText]);
  useEffect(() => {
    let timer = 0;
    const mo = new MutationObserver((list) => {
      if (!appliedText.current.size) return;
      if (list.every((m) => m.target.closest && m.target.closest(`[${ED}]`))) return;
      clearTimeout(timer);
      timer = setTimeout(applyText, 120);
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      mo.disconnect();
      clearTimeout(timer);
    };
  }, [applyText]);

  /* ── 단축키 ── */
  useEffect(() => {
    const k = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (canUse) setOpen((v) => !v);
      }
      if (open && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/input|textarea/i.test(e.target.tagName)) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, undo, canUse]);

  // 관리자 창의 '요소 편집 시작' 버튼에서 열기 / 권한이 없어지면 닫기
  useEffect(() => {
    if (ctx.openTick && canUse) setOpen(true);
  }, [ctx.openTick, canUse]);
  useEffect(() => {
    if (!canUse) setOpen(false);
  }, [canUse]);

  /* ── 요소 선택 ── */
  const chooseEl = useCallback((el, tg) => {
    if (!el || el === document.body || el === document.documentElement) return;
    selElRef.current = el;
    setTarget(tg || makeTarget(el));
    setTab('el');
    setOpen(true);
    setAdj(false);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('se-picking', picking);
    if (!picking) {
      setHoverRect(null);
      return undefined;
    }
    const inEd = (t) => t && t.closest && t.closest(`[${ED}]`);
    const over = (e) => {
      if (inEd(e.target)) return setHoverRect(null);
      const b = e.target.getBoundingClientRect();
      setHoverRect({ x: b.left, y: b.top, w: b.width, h: b.height });
    };
    const block = (e) => {
      if (inEd(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    };
    const click = (e) => {
      if (inEd(e.target)) return;
      block(e);
      chooseEl(e.target);
      setPicking(false);
    };
    const key = (e) => {
      if (e.key === 'Escape') setPicking(false);
    };
    const blocked = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'dblclick', 'contextmenu'];
    document.addEventListener('mouseover', over, true);
    blocked.forEach((n) => document.addEventListener(n, block, true));
    document.addEventListener('click', click, true);
    window.addEventListener('keydown', key, true);
    return () => {
      document.documentElement.classList.remove('se-picking');
      document.removeEventListener('mouseover', over, true);
      blocked.forEach((n) => document.removeEventListener(n, block, true));
      document.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [picking, chooseEl]);

  /* ── 선택한 요소 위치 추적 ── */
  useEffect(() => {
    if (!open || !target) {
      setRect(null);
      return undefined;
    }
    let raf;
    const loop = () => {
      let el = selElRef.current;
      if (el && !el.isConnected) {
        try {
          el = document.querySelector(selectorOf({ ...target, mode: 'path' }));
        } catch {
          el = null;
        }
        selElRef.current = el;
      }
      let r = null;
      if (el) {
        const b = el.getBoundingClientRect();
        if (b.width || b.height) r = { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
      }
      setRect((p) => (p && r && p.x === r.x && p.y === r.y && p.w === r.w && p.h === r.h) || (!p && !r) ? p : r);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [open, target]);

  /* ── 현재 선택의 규칙 ── */
  const selector = selectorOf(target);
  const curRule = target ? data.rules.find((r) => selectorOf(r.target) === selector) : null;
  const P = curRule ? curRule.p : {};
  const matchCount = useMemo(() => {
    try {
      return selector ? document.querySelectorAll(selector).length : 0;
    } catch {
      return 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector, data.rules]);

  const setProps = (obj, mergeKey) =>
    commit((d) => {
      if (!target) return d;
      const rules = d.rules.slice();
      let i = rules.findIndex((r) => selectorOf(r.target) === selector);
      const apply = (p) => {
        const np = { ...p };
        Object.entries(obj).forEach(([k, v]) => {
          if (v === undefined || v === '' || v === null) delete np[k];
          else np[k] = v;
        });
        return np;
      };
      if (i < 0) {
        const np = apply({});
        if (!Object.keys(np).length) return d;
        rules.push({
          id: uid(),
          label: labelOf(selElRef.current || document.body, target),
          target: { ...target, chosen: [...(target.chosen || [])] },
          enabled: true,
          p: np,
        });
      } else {
        const np = apply(rules[i].p);
        if (!Object.keys(np).length) rules.splice(i, 1);
        else rules[i] = { ...rules[i], p: np };
      }
      return { ...d, rules };
    }, mergeKey || Object.keys(obj).join('+'));
  const setProp = (k, v) => setProps({ [k]: v });
  const reset = (...ks) => setProps(Object.fromEntries(ks.map((k) => [k, undefined])));

  const setTheme = (obj, mergeKey) =>
    commit((d) => {
      const t = { ...d.theme };
      Object.entries(obj).forEach(([k, v]) => {
        if (v === undefined || v === '' || v === null) delete t[k];
        else t[k] = v;
      });
      return { ...d, theme: t };
    }, mergeKey || 'theme:' + Object.keys(obj).join('+'));

  const comp = selElRef.current && selElRef.current.isConnected ? getComputedStyle(selElRef.current) : null;
  const cs = (k) => (comp ? comp[k] : '');
  const textNode = (() => {
    const el = selElRef.current;
    if (!el) return '';
    for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) return n.nodeValue.trim();
    return '';
  })();

  /* ── 이미지 올리기 ── */
  const uploadImage = async (file, apply) => {
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      const id = 'img-' + Date.now().toString(36);
      await idbPut(id, url);
      setImages((p) => ({ ...p, [id]: url }));
      apply(id);
    } catch {
      flash('이미지를 읽지 못했습니다.');
    }
  };

  /* ── 드래그: 창 / 이동 / 크기 ── */
  const winPos = data.ui.pos || null;
  const [defPos] = useState(() => ({
    x: Math.max(8, (typeof innerWidth === 'number' ? innerWidth : 1200) - 392),
    y: 56,
  }));
  const pos = winPos || defPos;
  const dragWin = (e) => {
    if (e.target.closest('button')) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = pos.x;
    const oy = pos.y;
    const mv = (m) => {
      const nx = clamp(ox + m.clientX - sx, 0, innerWidth - 80);
      const ny = clamp(oy + m.clientY - sy, 0, innerHeight - 40);
      dataRef.current = { ...dataRef.current, ui: { ...dataRef.current.ui, pos: { x: nx, y: ny } } };
      setData(dataRef.current);
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const dragMove = (e) => {
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    const bx = P.tx || 0;
    const by = P.ty || 0;
    const mv = (m) => setProps({ tx: Math.round(bx + m.clientX - sx), ty: Math.round(by + m.clientY - sy) }, 'move');
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const dragSize = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const bw = rect ? rect.w : 100;
    const bh = rect ? rect.h : 100;
    const mv = (m) => setProps({ width: Math.max(8, Math.round(bw + m.clientX - sx)), height: Math.max(8, Math.round(bh + m.clientY - sy)) }, 'size');
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };

  /* ── 백업 / 프리셋 ── */
  const referencedImages = (rules) => {
    const out = {};
    rules.forEach((r) => {
      const id = r.p && r.p.bgImage;
      if (id && images[id]) out[id] = images[id];
    });
    return out;
  };
  const exportJson = () => {
    const d = dataRef.current;
    const blob = new Blob(
      [JSON.stringify({ app: 'vtt-site-editor', v: 1, theme: d.theme, rules: d.rules, custom: d.custom, images: referencedImages(d.rules) })],
      { type: 'application/json' }
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `홈페이지-편집-백업-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importJson = async (file) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (j.app !== 'vtt-site-editor' || !Array.isArray(j.rules)) throw new Error('형식');
      const imgs = j.images || {};
      for (const [id, url] of Object.entries(imgs)) await idbPut(id, url);
      setImages((p) => ({ ...p, ...imgs }));
      commit((d) => ({ ...d, theme: j.theme || {}, rules: j.rules, custom: j.custom || '' }));
      flash('백업을 불러왔습니다.');
    } catch {
      flash('올바른 백업 파일이 아닙니다.');
    }
  };
  const savePreset = () => {
    const name = presetName.trim();
    if (!name) return flash('프리셋 이름을 입력하세요.');
    const d = dataRef.current;
    const p = { id: uid(), name, theme: d.theme, rules: d.rules, custom: d.custom };
    const next = { ...d, presets: [...d.presets.filter((x) => x.name !== name), p] };
    dataRef.current = next;
    setData(next);
    setPresetName('');
    flash('프리셋을 저장했습니다.');
  };
  const applyPreset = (p) => commit((d) => ({ ...d, theme: p.theme || {}, rules: p.rules || [], custom: p.custom || '' }));
  const delPreset = (id) => {
    const next = { ...dataRef.current, presets: dataRef.current.presets.filter((x) => x.id !== id) };
    dataRef.current = next;
    setData(next);
  };

  const publishTheme = () => {
    if (!ctx.canPublish || !ctx.publish) return flash('서버에 연결되어 있을 때만 공유할 수 있습니다.');
    const d = dataRef.current;
    const imgs = {};
    const rules = d.rules
      .filter((r) => r.enabled !== false)
      .map((r) => {
        const id = r.p && r.p.bgImage;
        if (id && images[id]) {
          const nid = 's-' + id;
          imgs[nid] = images[id];
          return { ...r, p: { ...r.p, bgImage: nid } };
        }
        return r;
      });
    const json = JSON.stringify({ active: true, rev: Date.now(), theme: d.theme, rules, custom: d.custom, images: imgs, force: forceOpt });
    if (json.length > SHARE_MAX) {
      return flash(`공유 용량이 큽니다(${Math.round(json.length / 1024)}KB). 배경 이미지를 작게 줄이거나 개수를 줄여 주세요.`);
    }
    ctx.publish(json);
    flash(`전원에게 적용했습니다. (${Math.round(json.length / 1024)}KB)`);
  };
  const unpublishTheme = () => {
    if (!ctx.canPublish || !ctx.publish) return;
    ctx.publish(JSON.stringify({ active: false, rev: Date.now() }));
    flash('공유 꾸밈을 해제했습니다.');
  };

  const unsel = () => {
    selElRef.current = null;
    setTarget(null);
    setAdj(false);
  };
  const stopAll = () => {
    setPicking(false);
    setAdj(false);
  };

  /* ═════════════ 화면 ═════════════ */
  const ui = (
    <div {...{ [ED]: '' }}>
      <style>{EDITOR_CSS}</style>

      {showLauncher && canUse && ctx.launcher !== false && !open && (
        <button type="button" className="se-launch" title="홈페이지 편집 (Ctrl+Shift+E)" onClick={() => setOpen(true)} style={{ zIndex: Z }}>
          편집
        </button>
      )}

      {open && hoverRect && picking && (
        <div className="se-hov" style={{ left: hoverRect.x, top: hoverRect.y, width: hoverRect.w, height: hoverRect.h, zIndex: Z - 2 }} />
      )}
      {open && rect && target && (
        <div
          className={`se-ov${adj ? ' adj' : ''}`}
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: Z - 3 }}
          onPointerDown={adj ? dragMove : undefined}
        >
          <span className="tag">
            {target.tag} · {rect.w}×{rect.h}
          </span>
          {adj && <span className="grip" onPointerDown={dragSize} />}
        </div>
      )}

      {open && (
        <div className="se-win" style={{ left: pos.x, top: pos.y, zIndex: Z }}>
          <div className="se-head" onPointerDown={dragWin}>
            <b>🎨 홈페이지 편집</b>
            <button type="button" className="se-ib" title="되돌리기 (Ctrl+Z)" disabled={!hist.current.past.length} onClick={undo}>
              ↶
            </button>
            <button type="button" className="se-ib" title="다시 실행" disabled={!hist.current.future.length} onClick={redo}>
              ↷
            </button>
            <button type="button" className="se-ib" title="닫기" onClick={() => { stopAll(); setOpen(false); }}>
              ✕
            </button>
          </div>

          <div className="se-body">
            {msg && <div className="se-card" style={{ borderColor: '#f4c15d' }}>{msg}</div>}
            {safeMode && <div className="se-card" style={{ borderColor: '#a8344f' }}>안전 모드(?noedit): 저장된 편집이 적용되지 않습니다.</div>}
            {!ctx.isGm && shared && shared.force && (
              <div className="se-card" style={{ borderColor: '#f4c15d' }}>GM이 이 방의 꾸밈을 고정했습니다. 내 편집은 이 방에서 보이지 않아요.</div>
            )}

            {/* ───────── 요소 탭 ───────── */}
            {tab === 'el' && (
              <>
                <div className="se-flex">
                  <button type="button" className={`se-btn${picking ? ' on' : ''}`} onClick={() => setPicking((v) => !v)}>
                    🎯 {picking ? '선택 중… (Esc 취소)' : '화면에서 요소 선택'}
                  </button>
                  {target && (
                    <>
                      <button type="button" className="se-btn" title="부모 요소 선택" onClick={() => { const p = selElRef.current && selElRef.current.parentElement; if (p) chooseEl(p); }}>
                        ↑ 부모
                      </button>
                      <button type="button" className="se-btn" title="첫 자식 요소 선택" onClick={() => { const c = selElRef.current && selElRef.current.firstElementChild; if (c && !c.closest(`[${ED}]`)) chooseEl(c); }}>
                        ↓ 자식
                      </button>
                    </>
                  )}
                </div>

                {!target && (
                  <p className="se-hint">
                    위 버튼을 누르고 고치고 싶은 부분(버튼, 패널, 글자, 배경…)을 클릭하세요. 선택 중에는 화면의 버튼이 눌리지 않습니다.
                    너무 작은 글자를 골랐다면 “↑ 부모”로 한 칸씩 넓힐 수 있어요.
                  </p>
                )}

                {target && (
                  <>
                    <div className="se-card">
                      <div className="se-flex">
                        <span className="se-mono" style={{ color: '#1f4bff' }}>
                          {target.tag}
                          {(target.classes || []).slice(0, 2).map((c) => '.' + c).join('')}
                        </span>
                        <span className="se-hint" style={{ margin: 0 }}>현재 화면 {matchCount}곳에 적용</span>
                      </div>
                      <div className="se-flex" style={{ marginTop: 6 }}>
                        <button type="button" className={`se-btn${target.mode === 'path' ? ' on' : ''}`} onClick={() => setTarget({ ...target, mode: 'path' })}>
                          이 요소만
                        </button>
                        <button type="button" className={`se-btn${target.mode === 'class' ? ' on' : ''}`} onClick={() => setTarget({ ...target, mode: 'class' })}>
                          같은 모양 전체
                        </button>
                      </div>
                      {target.mode === 'class' && (
                        <div style={{ marginTop: 6 }}>
                          <div className="se-hint">같은 모양의 기준(클래스)을 고르세요. 적을수록 넓게 적용돼요.</div>
                          {(target.classes || []).map((c) => (
                            <span
                              key={c}
                              className={`se-chip se-mono${(target.chosen || []).includes(c) ? ' on' : ''}`}
                              onClick={() =>
                                setTarget({
                                  ...target,
                                  chosen: (target.chosen || []).includes(c) ? target.chosen.filter((x) => x !== c) : [...(target.chosen || []), c],
                                })
                              }
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <Sec>위치 · 크기</Sec>
                    <div className="se-flex">
                      <button type="button" className={`se-btn${adj ? ' on' : ''}`} onClick={() => setAdj((v) => !v)}>
                        ✥ {adj ? '드래그 모드 켜짐' : '드래그로 이동 / 크기'}
                      </button>
                      <span className="se-hint" style={{ margin: 0 }}>켜면 요소를 끌어서 옮기고, 모서리 노란 칸으로 크기를 바꿔요.</span>
                    </div>
                    <NumRow label="가로 이동(px)" value={P.tx} placeholder="0" onChange={(v) => setProp('tx', v)} onReset={() => reset('tx')} />
                    <NumRow label="세로 이동(px)" value={P.ty} placeholder="0" onChange={(v) => setProp('ty', v)} onReset={() => reset('ty')} />
                    <NumRow label="너비(px)" value={P.width} placeholder={rect ? String(rect.w) : ''} min={8} onChange={(v) => setProp('width', v)} onReset={() => reset('width')} />
                    <NumRow label="높이(px)" value={P.height} placeholder={rect ? String(rect.h) : ''} min={8} onChange={(v) => setProp('height', v)} onReset={() => reset('height')} />
                    <RangeRow label="확대/축소" value={P.scale} def={100} min={30} max={250} unit="%" onChange={(v) => setProp('scale', v)} onReset={() => reset('scale')} />
                    <NumRow label="겹침 순서" value={P.zIndex} placeholder={cs('zIndex')} onChange={(v) => setProp('zIndex', v)} onReset={() => reset('zIndex')} />
                    <SelRow
                      label="표시"
                      value={P.visible}
                      options={[['none', '숨기기 (공간도 없앰)'], ['invisible', '투명하게 (공간 유지)']]}
                      onChange={(v) => setProp('visible', v)}
                      onReset={() => reset('visible')}
                    />

                    {textNode && (
                      <>
                        <Sec>문구</Sec>
                        <div className="se-row">
                          <label>바꿀 문구</label>
                          <input
                            className="se-txt"
                            value={P.textTo !== undefined ? P.textTo : textNode}
                            onChange={(e) => setProps({ textFrom: P.textFrom || textNode, textTo: e.target.value }, 'text')}
                          />
                          <Reset show={P.textFrom !== undefined} onClick={() => reset('textFrom', 'textTo')} />
                        </div>
                        <div className="se-hint">고정된 이름표에 알맞아요. 채팅·이름처럼 계속 바뀌는 글은 되돌아갈 수 있어요.</div>
                      </>
                    )}

                    <Sec>글자</Sec>
                    <ColorRow label="글자색" value={P.color} fallback={toHex(cs('color'))} onChange={(v) => setProp('color', v)} onReset={() => reset('color')} />
                    <NumRow label="크기(px)" value={P.fontSize} placeholder={parseFloat(cs('fontSize')) ? String(Math.round(parseFloat(cs('fontSize')))) : ''} min={6} max={120} onChange={(v) => setProp('fontSize', v)} onReset={() => reset('fontSize')} />
                    <SelRow label="굵기" value={P.fontWeight} options={[['300', '얇게'], ['400', '보통'], ['500', '중간'], ['700', '굵게'], ['900', '아주 굵게']]} onChange={(v) => setProp('fontWeight', v)} onReset={() => reset('fontWeight')} />
                    <SelRow label="정렬" value={P.textAlign} options={[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']]} onChange={(v) => setProp('textAlign', v)} onReset={() => reset('textAlign')} />

                    <Sec>배경</Sec>
                    <ColorRow label="배경색" value={P.bgColor} fallback={toHex(cs('backgroundColor'))} onChange={(v) => setProp('bgColor', v)} onReset={() => reset('bgColor', 'bgAlpha')} />
                    {P.bgColor && <RangeRow label="배경 투명도" value={P.bgAlpha} def={100} min={0} max={100} unit="%" onChange={(v) => setProp('bgAlpha', v)} onReset={() => reset('bgAlpha')} />}
                    <div className="se-row">
                      <label>배경 이미지</label>
                      <label className="se-btn" style={{ width: 'auto', cursor: 'pointer' }}>
                        파일 선택
                        <input type="file" accept="image/*" hidden onChange={(e) => { uploadImage(e.target.files[0], (id) => setProps({ bgImage: id, bgUrl: undefined })); e.target.value = ''; }} />
                      </label>
                      <Reset show={!!(P.bgImage || P.bgUrl)} onClick={() => reset('bgImage', 'bgUrl', 'bgSize')} />
                    </div>
                    {(P.bgImage || P.bgUrl) && (
                      <SelRow label="채우기" value={P.bgSize} options={[['cover', '꽉 채우기'], ['contain', '전체 보이기'], ['100% 100%', '늘리기'], ['auto', '원본 크기']]} onChange={(v) => setProp('bgSize', v)} onReset={() => reset('bgSize')} />
                    )}
                    <NumRow label="흐림 효과(px)" value={P.blur} placeholder="0" min={0} max={40} onChange={(v) => setProp('blur', v)} onReset={() => reset('blur')} />

                    <Sec>테두리 · 그림자</Sec>
                    <ColorRow label="테두리색" value={P.borderColor} fallback={toHex(cs('borderTopColor'))} onChange={(v) => setProp('borderColor', v)} onReset={() => reset('borderColor', 'borderWidth')} />
                    <NumRow label="테두리 두께" value={P.borderWidth} placeholder="1" min={0} max={20} onChange={(v) => setProp('borderWidth', v)} onReset={() => reset('borderWidth')} />
                    <NumRow label="모서리 둥글기" value={P.radius} placeholder={String(parseInt(cs('borderTopLeftRadius'), 10) || 0)} min={0} max={200} onChange={(v) => setProp('radius', v)} onReset={() => reset('radius')} />
                    <SelRow label="그림자" value={P.shadow} options={[['none', '없음'], ['soft', '부드럽게'], ['glow', '네온 빛']]} onChange={(v) => setProp('shadow', v)} onReset={() => reset('shadow', 'glowColor')} />
                    {P.shadow === 'glow' && <ColorRow label="빛 색" value={P.glowColor} fallback={data.theme.accent || DEF.accent} onChange={(v) => setProp('glowColor', v)} onReset={() => reset('glowColor')} />}
                    <NumRow label="안쪽 여백(px)" value={P.padding} placeholder={String(parseInt(cs('paddingTop'), 10) || 0)} min={0} max={200} onChange={(v) => setProp('padding', v)} onReset={() => reset('padding')} />
                    <RangeRow label="전체 투명도" value={P.opacity} def={100} min={0} max={100} unit="%" onChange={(v) => setProp('opacity', v)} onReset={() => reset('opacity')} />

                    <Sec>고급: 이 요소에만 적용할 CSS</Sec>
                    <textarea
                      className="se-txt se-mono"
                      rows={3}
                      style={{ width: '100%' }}
                      placeholder="예) letter-spacing: 2px; text-shadow: 0 0 6px #38e1ff"
                      value={P.css || ''}
                      onChange={(e) => setProp('css', e.target.value)}
                    />
                    <div className="se-flex" style={{ marginTop: 10 }}>
                      <button type="button" className="se-btn warn" onClick={() => { commit((d) => ({ ...d, rules: d.rules.filter((r) => selectorOf(r.target) !== selector) })); }}>
                        이 요소 편집 모두 지우기
                      </button>
                      <button type="button" className="se-btn" onClick={unsel}>선택 해제</button>
                    </div>
                  </>
                )}
              </>
            )}

            {/* ───────── 테마 탭 ───────── */}
            {tab === 'theme' && (
              <>
                <p className="se-hint">색 항목은 상단의 “다크 테마”가 켜져 있을 때 적용됩니다. ↺ 를 누르면 기본값으로 돌아갑니다.</p>
                <Sec>분위기 바로 고르기</Sec>
                <div className="se-flex">
                  {THEME_PRESETS.map((p) => (
                    <button key={p.name} type="button" className="se-btn" onClick={() => commit((d) => {
                      const t = { ...d.theme };
                      THEME_COLOR_KEYS.forEach((k) => delete t[k]);
                      return { ...d, theme: { ...t, ...p.theme } };
                    })}>
                      <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: p.theme.accent || DEF.accent, marginRight: 5 }} />
                      {p.name}
                    </button>
                  ))}
                </div>
                <Sec>색</Sec>
                {[
                  ['accent', '강조색'],
                  ['line', '테두리색'],
                  ['panel', '패널 배경'],
                  ['text', '기본 글자'],
                  ['muted', '흐린 글자'],
                  ['mapTop', '맵 배경 위'],
                  ['mapBottom', '맵 배경 아래'],
                ].map(([k, t]) => (
                  <ColorRow key={k} label={t} value={data.theme[k]} fallback={DEF[k]} onChange={(v) => setTheme({ [k]: v })} onReset={() => setTheme({ [k]: undefined })} />
                ))}
                <RangeRow label="테두리 진하기" value={data.theme.lineAlpha} def={DEF.lineAlpha} min={0} max={1} step={0.02} onChange={(v) => setTheme({ lineAlpha: v })} onReset={() => setTheme({ lineAlpha: undefined })} />
                <RangeRow label="패널 불투명도" value={data.theme.panelAlpha} def={DEF.panelAlpha} min={0.2} max={1} step={0.02} onChange={(v) => setTheme({ panelAlpha: v })} onReset={() => setTheme({ panelAlpha: undefined })} />
                <Sec>크기 · 모양 · 글꼴</Sec>
                <RangeRow label="UI 전체 크기" value={data.theme.uiScale} def={100} min={70} max={140} unit="%" onChange={(v) => setTheme({ uiScale: v })} onReset={() => setTheme({ uiScale: undefined })} />
                <RangeRow label="버튼·입력 모서리" value={data.theme.radius} def={0} min={0} max={24} unit="px" onChange={(v) => setTheme({ radius: v })} onReset={() => setTheme({ radius: undefined })} />
                <div className="se-row">
                  <label>글꼴(구글)</label>
                  <input
                    className="se-txt"
                    list="se-fonts"
                    placeholder="예) Nanum Myeongjo"
                    value={data.theme.webFont || ''}
                    onChange={(e) => setTheme({ webFont: e.target.value.trim() }, 'font')}
                  />
                  <Reset show={!!data.theme.webFont} onClick={() => setTheme({ webFont: undefined })} />
                  <datalist id="se-fonts">{WEB_FONTS.map((f) => <option key={f} value={f} />)}</datalist>
                </div>
                <div className="se-hint">Google Fonts에 있는 이름을 그대로 적으세요. 인터넷 연결이 필요하고, 굵기는 보통 두께만 불러옵니다.</div>
              </>
            )}

            {/* ───────── 규칙 탭 ───────── */}
            {tab === 'rules' && (
              <>
                {!data.rules.length && <p className="se-hint">아직 편집한 요소가 없습니다. “요소” 탭에서 화면을 클릭해 보세요.</p>}
                {data.rules.map((r) => {
                  let n = 0;
                  try { n = document.querySelectorAll(selectorOf(r.target)).length; } catch { /* 선택자 오류 */ }
                  return (
                    <div key={r.id} className="se-card" style={{ opacity: r.enabled === false ? 0.5 : 1 }}>
                      <div className="se-flex">
                        <b style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</b>
                        <span className="se-hint se-mono" style={{ margin: 0 }}>{n}곳</span>
                      </div>
                      <div className="se-hint se-mono">{Object.keys(r.p || {}).join(', ')}</div>
                      <div className="se-flex">
                        <button type="button" className="se-btn" disabled={!n} onClick={() => { try { const el = document.querySelector(selectorOf(r.target)); if (el) { chooseEl(el, { ...r.target }); } } catch { /* 선택자 오류 */ } }}>
                          선택
                        </button>
                        <button type="button" className="se-btn" onClick={() => commit((d) => ({ ...d, rules: d.rules.map((x) => (x.id === r.id ? { ...x, enabled: x.enabled === false } : x)) }))}>
                          {r.enabled === false ? '켜기' : '끄기'}
                        </button>
                        <button type="button" className="se-btn warn" onClick={() => commit((d) => ({ ...d, rules: d.rules.filter((x) => x.id !== r.id) }))}>
                          삭제
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* ───────── 프리셋 / 백업 탭 ───────── */}
            {tab === 'pre' && (
              <>
                <Sec>내 프리셋</Sec>
                <div className="se-flex">
                  <input className="se-txt" placeholder="프리셋 이름" value={presetName} onChange={(e) => setPresetName(e.target.value)} />
                  <button type="button" className="se-btn" onClick={savePreset}>현재 상태 저장</button>
                </div>
                {data.presets.map((p) => (
                  <div key={p.id} className="se-card se-flex">
                    <b style={{ flex: 1 }}>{p.name}</b>
                    <button type="button" className="se-btn" onClick={() => applyPreset(p)}>적용</button>
                    <button type="button" className="se-btn warn" onClick={() => delPreset(p.id)}>삭제</button>
                  </div>
                ))}
                <Sec>백업 파일</Sec>
                <div className="se-flex">
                  <button type="button" className="se-btn" onClick={exportJson}>내보내기 (.json)</button>
                  <button type="button" className="se-btn" onClick={() => importRef.current && importRef.current.click()}>불러오기</button>
                  <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => { importJson(e.target.files[0]); e.target.value = ''; }} />
                </div>
                <div className="se-hint">친구에게 내 화면 꾸밈을 공유하거나, 브라우저를 바꿀 때 사용하세요. 사용한 배경 이미지도 파일에 같이 담깁니다.</div>
                <Sec>초기화</Sec>
                {!resetArm ? (
                  <button type="button" className="se-btn warn" onClick={() => setResetArm(true)}>모든 편집 초기화</button>
                ) : (
                  <div className="se-flex">
                    <span>정말 모두 지울까요?</span>
                    <button type="button" className="se-btn warn" onClick={() => { commit((d) => ({ ...d, theme: {}, rules: [], custom: '' })); unsel(); setResetArm(false); }}>네, 초기화</button>
                    <button type="button" className="se-btn" onClick={() => setResetArm(false)}>취소</button>
                  </div>
                )}
                <div className="se-hint">초기화 후에도 Ctrl+Z 로 되돌릴 수 있습니다. 화면이 완전히 깨졌다면 주소 끝에 ?noedit 를 붙여 여세요.</div>
              </>
            )}

            {/* ───────── 방 공유 탭 ───────── */}
            {tab === 'room' && (
              <>
                <Sec>방 공유 꾸밈</Sec>
                <div className="se-card">
                  {shared
                    ? `GM이 꾸밈을 적용 중입니다 · ${new Date(shared.rev).toLocaleString('ko-KR')}${shared.force ? ' · 고정' : ''}`
                    : '적용 중인 공유 꾸밈이 없습니다.'}
                </div>

                {!ctx.isGm && shared && !shared.force && (
                  <label className="se-flex" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={data.ui.useShared !== false} onChange={(e) => setUi({ useShared: e.target.checked })} />
                    GM이 정한 꾸밈 사용 (끄면 내 꾸밈만 보입니다)
                  </label>
                )}
                {!ctx.isGm && shared && shared.force && <div className="se-hint">GM이 고정해서 끌 수 없습니다.</div>}
                {!ctx.isGm && !shared && <div className="se-hint">GM이 꾸밈을 공유하면 이곳에 표시됩니다.</div>}

                {ctx.isGm && (
                  <>
                    <p className="se-hint">
                      지금 내 화면의 꾸밈(테마 · 요소 편집 · CSS)을 이 방의 모든 접속자에게 입힙니다. 나중에 들어오는 사람에게도 자동으로 적용돼요.
                    </p>
                    <label className="se-flex" style={{ cursor: 'pointer', margin: '6px 0' }}>
                      <input type="checkbox" checked={forceOpt} onChange={(e) => setForceOpt(e.target.checked)} />
                      고정 (플레이어의 개인 편집을 무시하고 모두 똑같이 보이게 · GM 화면은 편집이 바로 보여요)
                    </label>
                    <div className="se-flex">
                      <button type="button" className="se-btn on" disabled={!ctx.canPublish} onClick={publishTheme}>
                        📣 전원에게 적용
                      </button>
                      <button type="button" className="se-btn warn" disabled={!ctx.canPublish || !shared} onClick={unpublishTheme}>
                        적용 해제
                      </button>
                    </div>
                    {!ctx.canPublish && <div className="se-hint">서버(Firebase)에 연결되어 있을 때만 공유할 수 있어요.</div>}
                    <div className="se-hint">
                      주의: GM 전용 버튼이 있는 영역에서는 “이 요소만” 규칙이 플레이어 화면에서 어긋날 수 있어요. 적용한 뒤 플레이어 계정으로 한 번 확인하고,
                      어긋나면 해당 규칙을 “같은 모양 전체”로 다시 만드세요. 배경 이미지는 합쳐서 약 {Math.round(SHARE_MAX / 1024)}KB까지 공유됩니다.
                    </div>
                  </>
                )}
              </>
            )}

            {/* ───────── CSS 탭 ───────── */}
            {tab === 'css' && (
              <>
                <p className="se-hint">페이지 전체에 적용되는 CSS를 직접 쓸 수 있습니다. 기존 스타일을 덮으려면 속성 뒤에 !important 를 붙이세요.</p>
                <textarea
                  className="se-txt se-mono"
                  rows={16}
                  style={{ width: '100%' }}
                  placeholder={'/* 예시 */\n.token-item{ filter: drop-shadow(0 0 6px #38e1ff); }'}
                  value={data.custom}
                  onChange={(e) => commit((d) => ({ ...d, custom: e.target.value }), 'custom')}
                />
              </>
            )}
          </div>

          <div className="se-tabs">
            {[
              ['el', '요소'],
              ['theme', '테마'],
              ['rules', `규칙 ${data.rules.length}`],
              ['pre', '프리셋'],
              ['room', shared ? '공유 ●' : '공유'],
              ['css', 'CSS'],
            ].map(([k, t]) => (
              <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(ui, document.body);
}
