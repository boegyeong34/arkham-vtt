import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';

/* ============================================================================
   INLINE SVG ICON SET (REACT 18 SAFE, ZERO EXTERNAL SYMBOL MISMATCH)
   ============================================================================ */
const IconBase = ({ children, className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {children}
  </svg>
);

const Crown = ({ className }) => (
  <IconBase className={className}>
    <path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z" />
    <path d="M5 20h14" />
  </IconBase>
);
const Eye = ({ className }) => (
  <IconBase className={className}>
    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </IconBase>
);
const EyeOff = ({ className }) => (
  <IconBase className={className}>
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
    <line x1="2" y1="2" x2="22" y2="22" />
  </IconBase>
);
const FileText = ({ className }) => (
  <IconBase className={className}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </IconBase>
);
const FolderOpen = ({ className }) => (
  <IconBase className={className}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </IconBase>
);
const Palette = ({ className }) => (
  <IconBase className={className}>
    <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
    <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
    <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
  </IconBase>
);
const Volume2 = ({ className }) => (
  <IconBase className={className}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </IconBase>
);
const VolumeX = ({ className }) => (
  <IconBase className={className}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="23" y1="9" x2="17" y2="15" />
    <line x1="17" y1="9" x2="23" y2="15" />
  </IconBase>
);
const Download = ({ className }) => (
  <IconBase className={className}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </IconBase>
);
const LogOut = ({ className }) => (
  <IconBase className={className}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </IconBase>
);
const Bell = ({ className }) => (
  <IconBase className={className}>
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </IconBase>
);
const Check = ({ className }) => (
  <IconBase className={className}>
    <polyline points="20 6 9 17 4 12" />
  </IconBase>
);
const X = ({ className }) => (
  <IconBase className={className}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </IconBase>
);
const Pin = ({ className }) => (
  <IconBase className={className}>
    <path d="M12 17v5" />
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
  </IconBase>
);
const Layers = ({ className }) => (
  <IconBase className={className}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </IconBase>
);
const Film = ({ className }) => (
  <IconBase className={className}>
    <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
    <line x1="7" y1="2" x2="7" y2="22" />
    <line x1="17" y1="2" x2="17" y2="22" />
    <line x1="2" y1="12" x2="22" y2="12" />
  </IconBase>
);
const ImageIcon = ({ className }) => (
  <IconBase className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <polyline points="21 15 16 10 5 21" />
  </IconBase>
);
const ChevronLeft = ({ className }) => (
  <IconBase className={className}>
    <polyline points="15 18 9 12 15 6" />
  </IconBase>
);
const ChevronRight = ({ className }) => (
  <IconBase className={className}>
    <polyline points="9 18 15 12 9 6" />
  </IconBase>
);
const BookOpen = ({ className }) => (
  <IconBase className={className}>
    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
  </IconBase>
);
const Plus = ({ className }) => (
  <IconBase className={className}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </IconBase>
);
const Edit3 = ({ className }) => (
  <IconBase className={className}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </IconBase>
);
const Trash2 = ({ className }) => (
  <IconBase className={className}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </IconBase>
);
const Search = ({ className }) => (
  <IconBase className={className}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </IconBase>
);
const Lock = ({ className }) => (
  <IconBase className={className}>
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </IconBase>
);
const Unlock = ({ className }) => (
  <IconBase className={className}>
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 9.9-1" />
  </IconBase>
);
const Minus = ({ className }) => (
  <IconBase className={className}>
    <line x1="5" y1="12" x2="19" y2="12" />
  </IconBase>
);
const Maximize2 = ({ className }) => (
  <IconBase className={className}>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </IconBase>
);
const Send = ({ className }) => (
  <IconBase className={className}>
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </IconBase>
);
const GridIcon = ({ className }) => (
  <IconBase className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
  </IconBase>
);
const RulerIcon = ({ className }) => (
  <IconBase className={className}>
    <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
    <path d="m14.5 12.5 2-2" />
    <path d="m11.5 9.5 2-2" />
    <path d="m8.5 6.5 2-2" />
    <path d="m17.5 15.5 2-2" />
  </IconBase>
);
const ScrollIcon = ({ className }) => (
  <IconBase className={className}>
    <path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" />
    <path d="M19 17V5a2 2 0 0 0-2-2H4" />
  </IconBase>
);
const ClockIcon = ({ className }) => (
  <IconBase className={className}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </IconBase>
);

/* ============================================================================
   FIREBASE + MULTI-TAB + LOCAL STORAGE PERSISTENCE LAYER
   ============================================================================ */
let firebaseApp = null;
let auth = null;
let db = null;
try {
  const rawConfig =
    typeof window !== 'undefined' && window.__firebase_config
      ? JSON.parse(window.__firebase_config)
      : null;
  if (rawConfig && rawConfig.apiKey) {
    firebaseApp = getApps().length ? getApps()[0] : initializeApp(rawConfig);
    auth = getAuth(firebaseApp);
    db = getFirestore(firebaseApp);
  }
} catch {
  firebaseApp = null;
  auth = null;
  db = null;
}

const APP_NAMESPACE =
  (typeof window !== 'undefined' && window.__app_id) || 'arkham-cross-verify-v7';
const SESSION_USER_STORAGE_KEY = 'arkham_vtt_desktop_session_v7';
const PERSONAL_THEME_STORAGE_KEY = 'arkham_vtt_personal_ui_theme_v7';
const ROOM_CACHE_PREFIX = 'arkham_vtt_room_cache_v7_';

function loadRoomCache(targetRoomId) {
  if (!targetRoomId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${ROOM_CACHE_PREFIX}${targetRoomId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveRoomCache(targetRoomId, stateSnapshot) {
  if (!targetRoomId || typeof localStorage === 'undefined') return;
  const key = `${ROOM_CACHE_PREFIX}${targetRoomId}`;
  try {
    localStorage.setItem(key, JSON.stringify(stateSnapshot));
  } catch {
    // 용량 초과 시 대용량 로컬 이미지 필드를 제외하고 핵심 세션 데이터만 안전 저장
    try {
      const compact = {
        ...stateSnapshot,
        personalStandings: {},
        personalSceneMaps: {},
      };
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      // Ignore storage quota error
    }
  }
}

function escapeHtml(unsafe) {
  return String(unsafe ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function extractYouTubeVideoId(urlOrId) {
  if (!urlOrId) return '';
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
  ];
  for (const pat of patterns) {
    const m = trimmed.match(pat);
    if (m && m[1]) return m[1];
  }
  return '';
}

function compressImageForSync(file, maxDim = 1280, quality = 0.78) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', quality));
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
   PERSONAL INDEXED-DB ASSET VAULT (ISOLATED PER ACCOUNT, NEVER SHARED)
   ============================================================================ */
const VAULT_DB_NAME = 'ArkhamPersonalAssetVaultDB';
const VAULT_STORE_NAME = 'assets';

function openVaultDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(VAULT_STORE_NAME)) {
        idb.createObjectStore(VAULT_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadPersonalAssets(ownerKey) {
  try {
    const idb = await openVaultDB();
    return await new Promise((resolve) => {
      const tx = idb.transaction(VAULT_STORE_NAME, 'readonly');
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        resolve(all.filter((item) => item.ownerKey === ownerKey));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function savePersonalAsset(asset) {
  try {
    const idb = await openVaultDB();
    await new Promise((resolve) => {
      const tx = idb.transaction(VAULT_STORE_NAME, 'readwrite');
      tx.objectStore(VAULT_STORE_NAME).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota issues gracefully
  }
}

async function deletePersonalAssets(ids) {
  try {
    const idb = await openVaultDB();
    await new Promise((resolve) => {
      const tx = idb.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      ids.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/* ============================================================================
   COC 7TH EDITION DERIVED STATS, DICE ENGINE & MADNESS TABLES
   ============================================================================ */
const BOUT_OF_MADNESS_TABLE = [
  '1) 기억상실: 최근 몇 시간 동안 벌어진 사건을 전혀 기억하지 못합니다 (1d10 라운드).',
  '2) 심인성 신체 장애: 극심한 공포로 일시적인 실명 또는 청각 상실에 빠집니다 (1d10 라운드).',
  '3) 폭력적 충동: 주변의 적과 아군을 가리지 않고 가장 가까운 대상을 공격하려 합니다 (1d10 라운드).',
  '4) 편집증: 모든 동료가 자신을 배신하고 함정에 빠뜨리려 한다고 확신합니다 (1d10 라운드).',
  '5) 의미 있는 사람에 대한 집착: 소중한 인연이 위험에 처했다고 믿으며 모든 행동을 멈추고 보호하려 합니다.',
  '6) 기절: 정신적 충격을 이기지 못하고 그 자리에 실신합니다 (1d10 라운드).',
  '7) 공황 도주: 이성을 잃고 위협으로부터 최대한 멀리 도망칩니다 (1d10 라운드).',
  '8) 히스테리성 감정 폭발: 통제 불능의 웃음이나 울음, 비명을 터뜨려 모든 판정에 페널티를 받습니다.',
  '9) 공포증 발현: 눈앞의 사물이나 현상에 대한 새로운 극심한 공포증이 각인됩니다.',
  '10) 집착증 발현: 특정 의식이나 숫자 세기, 단서 배열에 강박적으로 매달립니다.',
];

function computeCoc7Derived(stats = {}) {
  const STR = Number(stats.STR) || 50;
  const CON = Number(stats.CON) || 50;
  const SIZ = Number(stats.SIZ) || 50;
  const DEX = Number(stats.DEX) || 50;
  const POW = Number(stats.POW) || 50;

  const maxHp = Math.max(1, Math.floor((CON + SIZ) / 10));
  const maxMp = Math.max(1, Math.floor(POW / 5));
  const startSan = POW;

  let mov = 8;
  if (DEX < SIZ && STR < SIZ) mov = 7;
  else if (DEX > SIZ && STR > SIZ) mov = 9;

  const sumStrSiz = STR + SIZ;
  let db = '0';
  let build = 0;
  if (sumStrSiz <= 64) {
    db = '-2';
    build = -2;
  } else if (sumStrSiz <= 84) {
    db = '-1';
    build = -1;
  } else if (sumStrSiz <= 124) {
    db = '0';
    build = 0;
  } else if (sumStrSiz <= 164) {
    db = '+1d4';
    build = 1;
  } else if (sumStrSiz <= 204) {
    db = '+1d6';
    build = 2;
  } else {
    db = '+2d6';
    build = 3;
  }

  return { maxHp, maxMp, startSan, mov, db, build };
}

function classifyCocRoll(roll, target) {
  const hardTarget = Math.floor(target / 2);
  const extremeTarget = Math.floor(target / 5);
  const fumbleThreshold = target < 50 ? 96 : 100;

  if (roll === 1) {
    return { tier: 'crit', outcome: '대성공 (01)', rank: 5, luckNeeded: null };
  }
  if (roll >= fumbleThreshold) {
    return { tier: 'fumble', outcome: `대실패 (${roll})`, rank: 0, luckNeeded: null };
  }
  if (roll <= extremeTarget) {
    return { tier: 'extreme', outcome: '극단적 성공', rank: 4, luckNeeded: null };
  }
  if (roll <= hardTarget) {
    return {
      tier: 'hard',
      outcome: '어려운 성공',
      rank: 3,
      luckNeeded: roll - extremeTarget,
    };
  }
  if (roll <= target) {
    return {
      tier: 'regular',
      outcome: '보통 성공',
      rank: 2,
      luckNeeded: roll - hardTarget,
    };
  }
  return {
    tier: 'fail',
    outcome: '실패',
    rank: 1,
    luckNeeded: roll - target,
  };
}

function rollDiceSum(expr) {
  const clean = String(expr || '0').replace(/\s+/g, '');
  if (/^\d+$/.test(clean)) {
    return { total: parseInt(clean, 10), detail: clean, sides: 6, count: 0 };
  }
  const m = clean.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!m) return { total: 0, detail: clean, sides: 6, count: 0 };
  const count = Math.min(20, Math.max(1, parseInt(m[1], 10)));
  const sides = Math.min(100, Math.max(2, parseInt(m[2], 10)));
  const mod = m[3] ? parseInt(m[3], 10) : 0;
  const rolls = [];
  for (let i = 0; i < count; i++) {
    rolls.push(Math.floor(Math.random() * sides) + 1);
  }
  const sum = rolls.reduce((a, b) => a + b, 0) + mod;
  const detail = `${rolls.join('+')}${mod !== 0 ? (mod > 0 ? `+${mod}` : `${mod}`) : ''}`;
  return { total: Math.max(0, sum), detail, sides, count };
}

function evaluateCocCommand(rawInput, charVars = {}) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { isDice: false };

  let missingVar = null;
  const resolved = trimmed.replace(/\{([^}]+)\}/g, (_, key) => {
    const k = key.trim();
    if (charVars[k] === undefined) {
      missingVar = k;
      return '0';
    }
    return String(charVars[k]);
  });

  if (missingVar !== null) {
    return {
      isDice: false,
      error: `'${missingVar}' 항목이 현재 탐사자 시트에 존재하지 않습니다.`,
    };
  }

  // 1. Opposed Roll: CCV<=65 근접전 vs 45 회피
  const opposedMatch = resolved.match(
    /^CCV\s*<=\s*(\d+)\s*([^v]*?)\s+vs\s+(\d+)\s*(.*)$/i
  );
  if (opposedMatch) {
    const t1 = parseInt(opposedMatch[1], 10);
    const l1 = opposedMatch[2].trim() || '판정 A';
    const t2 = parseInt(opposedMatch[3], 10);
    const l2 = opposedMatch[4].trim() || '판정 B';
    const r1 = Math.floor(Math.random() * 100) + 1;
    const r2 = Math.floor(Math.random() * 100) + 1;
    const c1 = classifyCocRoll(r1, t1);
    const c2 = classifyCocRoll(r2, t2);
    let winner = '무승부';
    if (c1.rank > c2.rank) winner = `${l1} 승리!`;
    else if (c2.rank > c1.rank) winner = `${l2} 승리!`;
    else if (c1.rank >= 2) winner = t1 >= t2 ? `${l1} 우세 (동등급 기능치 우위)` : `${l2} 우세`;
    return {
      isDice: true,
      visualDice: [10, 10, 10, 10],
      diceResult: {
        type: 'opposed_roll',
        label: `대항 판정 (${l1} vs ${l2})`,
        winner,
        side1: { label: l1, target: t1, chosen: r1, outcome: c1.outcome },
        side2: { label: l2, target: t2, chosen: r2, outcome: c2.outcome },
      },
    };
  }

  // 2. Combined Roll: CCC<=70 듣기 + 60 관찰력
  const combinedMatch = resolved.match(
    /^CCC\s*<=\s*(\d+)\s*([^+]*?)\s*\+\s*(\d+)\s*(.*)$/i
  );
  if (combinedMatch) {
    const t1 = parseInt(combinedMatch[1], 10);
    const l1 = combinedMatch[2].trim() || '기능 1';
    const t2 = parseInt(combinedMatch[3], 10);
    const l2 = combinedMatch[4].trim() || '기능 2';
    const roll = Math.floor(Math.random() * 100) + 1;
    const s1 = roll <= t1 && roll < 96;
    const s2 = roll <= t2 && roll < 96;
    return {
      isDice: true,
      visualDice: [10, 10],
      diceResult: {
        type: 'combined_roll',
        label: `합동 판정 (${l1} + ${l2})`,
        roll,
        bothSuccess: s1 && s2,
        anySuccess: s1 || s2,
        skill1: { label: l1, target: t1, success: s1 },
        skill2: { label: l2, target: t2, success: s2 },
      },
    };
  }

  // 3. SAN Check: SAN 1/1d6, SAN 1/2d6, SAN 0/1d3+1
  const sanMatch = resolved.match(
    /^SAN\s+(\d+(?:d\d+)?(?:[+-]\d+)?)\s*\/\s*(\d+(?:d\d+)?(?:[+-]\d+)?)(?:\s+(.*))?$/i
  );
  if (sanMatch) {
    const target = Number(charVars.SAN ?? 50);
    const roll = Math.floor(Math.random() * 100) + 1;
    const success = roll <= target && roll < 96;
    const lossExpr = success ? sanMatch[1] : sanMatch[2];
    const lossRes = rollDiceSum(lossExpr);
    return {
      isDice: true,
      visualDice: [10, 10],
      diceResult: {
        type: 'san_check',
        label: sanMatch[3]?.trim() || `이성 체크 (${sanMatch[1]}/${sanMatch[2]})`,
        target,
        roll,
        success,
        lossVal: lossRes.total,
      },
    };
  }

  // 4. CoC 7e Skill Check (with optional Bonus/Penalty dice): CC<=70 관찰력, CC(1)<=70, CC(-2)<=50
  const ccMatch = resolved.match(
    /^CC(?:\(([+-]?\d+)\))?\s*<=\s*(\d+)(?:\s+(.*))?$/i
  );
  if (ccMatch) {
    const bpCount = ccMatch[1] ? Math.max(-3, Math.min(3, parseInt(ccMatch[1], 10))) : 0;
    const target = parseInt(ccMatch[2], 10);
    const labelText = ccMatch[3]?.trim() || '기능 판정';
    const isPushed = /\[강행\]/.test(labelText);

    const units = Math.floor(Math.random() * 10); // 0..9
    const tensRolls = [];
    const totalTensDice = 1 + Math.abs(bpCount);
    for (let i = 0; i < totalTensDice; i++) {
      tensRolls.push(Math.floor(Math.random() * 10) * 10);
    }
    const candidates = tensRolls.map((t) => (t === 0 && units === 0 ? 100 : t + units));
    const chosen =
      bpCount > 0
        ? Math.min(...candidates)
        : bpCount < 0
        ? Math.max(...candidates)
        : candidates[0];

    const grade = classifyCocRoll(chosen, target);
    const visualDice = Array.from({ length: totalTensDice + 1 }, () => 10);

    return {
      isDice: true,
      visualDice,
      diceResult: {
        type: 'coc_skill',
        formula: resolved,
        label: labelText,
        target,
        hardTarget: Math.floor(target / 2),
        extremeTarget: Math.floor(target / 5),
        chosen,
        candidates,
        tier: grade.tier,
        outcome: grade.outcome,
        luckNeeded: grade.luckNeeded,
        isPushed,
      },
    };
  }

  // 5. Standard / Damage Dice: 1d6, 2d6+1d4, 1d100
  const stdMatch = resolved.match(
    /^(\d+d\d+(?:[+-]\d+d\d+|[+-]\d+)*)(?:\s+(.*))?$/i
  );
  if (stdMatch) {
    const expr = stdMatch[1];
    const label = stdMatch[2]?.trim() || expr;
    const parts = expr.split(/(?=[+-])/);
    let total = 0;
    const details = [];
    const visualDice = [];

    for (const part of parts) {
      const sign = part.startsWith('-') ? -1 : 1;
      const cleanPart = part.replace(/^[+-]/, '');
      const res = rollDiceSum(cleanPart);
      total += sign * res.total;
      details.push(`${sign < 0 ? '-' : ''}${res.detail}`);
      for (let i = 0; i < Math.min(6, res.count); i++) {
        visualDice.push(res.sides);
      }
    }

    return {
      isDice: true,
      visualDice: visualDice.length ? visualDice : [6],
      diceResult: {
        type: 'standard',
        label,
        total,
        detail: details.join(' '),
      },
    };
  }

  return { isDice: false };
}

/* ============================================================================
   REALISTIC 3D QUATERNION WIREFRAME TOP-DOWN DICE PHYSICS OVERLAY
   ============================================================================ */
function qMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

function qNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

function qRotateVec(q, v) {
  const qv = [0, v[0], v[1], v[2]];
  const qi = [q[0], -q[1], -q[2], -q[3]];
  const res = qMul(qMul(q, qv), qi);
  return [res[1], res[2], res[3]];
}

function buildPolyhedronGeometry(sides) {
  if (sides === 4) {
    const s = 1 / Math.sqrt(3);
    const vertices = [
      [s, s, s],
      [s, -s, -s],
      [-s, s, -s],
      [-s, -s, s],
    ];
    const edges = [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ];
    return { vertices, edges };
  }
  if (sides === 6) {
    const s = 0.65;
    const vertices = [
      [-s, -s, -s],
      [s, -s, -s],
      [s, s, -s],
      [-s, s, -s],
      [-s, -s, s],
      [s, -s, s],
      [s, s, s],
      [-s, s, s],
    ];
    const edges = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    return { vertices, edges };
  }
  if (sides === 8) {
    const r = 0.92;
    const vertices = [
      [r, 0, 0],
      [-r, 0, 0],
      [0, r, 0],
      [0, -r, 0],
      [0, 0, r],
      [0, 0, -r],
    ];
    const edges = [
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [1, 2],
      [1, 3],
      [1, 4],
      [1, 5],
      [2, 4],
      [4, 3],
      [3, 5],
      [5, 2],
    ];
    return { vertices, edges };
  }
  if (sides === 20) {
    const t = (1 + Math.sqrt(5)) / 2;
    const norm = 0.56;
    const vertices = [
      [-1, t, 0],
      [1, t, 0],
      [-1, -t, 0],
      [1, -t, 0],
      [0, -1, t],
      [0, 1, t],
      [0, -1, -t],
      [0, 1, -t],
      [t, 0, -1],
      [t, 0, 1],
      [-t, 0, -1],
      [-t, 0, 1],
    ].map((v) => [v[0] * norm, v[1] * norm, v[2] * norm]);
    const edges = [];
    for (let i = 0; i < vertices.length; i++) {
      for (let j = i + 1; j < vertices.length; j++) {
        const d = Math.hypot(
          vertices[i][0] - vertices[j][0],
          vertices[i][1] - vertices[j][1],
          vertices[i][2] - vertices[j][2]
        );
        if (d < 2.1 * norm) edges.push([i, j]);
      }
    }
    return { vertices, edges };
  }
  // Default: Pentagonal Trapezohedron (D10 / D100)
  const vertices = [
    [0, 0, 1.05], // 0: top apex
    [0, 0, -1.05], // 1: bottom apex
  ];
  const eqR = 0.88;
  const zOff = 0.14;
  for (let i = 0; i < 10; i++) {
    const ang = (i * Math.PI) / 5;
    vertices.push([
      Math.cos(ang) * eqR,
      Math.sin(ang) * eqR,
      i % 2 === 0 ? zOff : -zOff,
    ]);
  }
  const edges = [];
  for (let i = 0; i < 10; i++) {
    const curr = 2 + i;
    const next = 2 + ((i + 1) % 10);
    edges.push([curr, next]);
    edges.push([i % 2 === 0 ? 0 : 1, curr]);
  }
  return { vertices, edges };
}

const MemoTopDownBoardDiceOverlay = memo(function TopDownBoardDiceOverlay({ rollEvent }) {
  const canvasRef = useRef(null);
  const lastPlayedIdRef = useRef(null);

  useEffect(() => {
    if (!rollEvent || !rollEvent.id || rollEvent.id === lastPlayedIdRef.current) return;
    lastPlayedIdRef.current = rollEvent.id;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : 900;
    const height = parent ? parent.clientHeight : 650;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const diceSpecs = (rollEvent.dice || [10, 10]).slice(0, 8);
    const bodies = diceSpecs.map((sides, idx) => ({
      geom: buildPolyhedronGeometry(sides),
      x: 70 + idx * 24 + Math.random() * 35,
      y: 75 + (idx % 2) * 32 + Math.random() * 25,
      z: 95 + idx * 18,
      vx: 260 + Math.random() * 190,
      vy: 150 + Math.random() * 140,
      vz: -60 - Math.random() * 70,
      q: qNorm([
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
      ]),
      wx: (Math.random() - 0.5) * 18,
      wy: (Math.random() - 0.5) * 18,
      wz: (Math.random() - 0.5) * 18,
      radius: 28,
    }));

    let rafId = null;
    let startTs = performance.now();
    let prevTs = startTs;

    const step = (now) => {
      const elapsed = now - startTs;
      const dt = Math.min(0.032, (now - prevTs) / 1000);
      prevTs = now;

      if (elapsed > 2700) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const fadeAlpha = elapsed > 2150 ? Math.max(0, 1 - (elapsed - 2150) / 550) : 1;

      for (const b of bodies) {
        b.vz -= 780 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;

        if (b.z <= 0) {
          b.z = 0;
          if (Math.abs(b.vz) > 38) {
            b.vz = -b.vz * 0.48;
            b.vx *= 0.78;
            b.vy *= 0.78;
            b.wy = b.vx * 0.045;
            b.wx = -b.vy * 0.045;
          } else {
            b.vz = 0;
            b.vx *= Math.pow(0.06, dt);
            b.vy *= Math.pow(0.06, dt);
            b.wx *= Math.pow(0.04, dt);
            b.wy *= Math.pow(0.04, dt);
            b.wz *= Math.pow(0.04, dt);
          }
        }

        const margin = 48;
        if (b.x < margin) {
          b.x = margin;
          b.vx = Math.abs(b.vx) * 0.65;
        } else if (b.x > width - margin) {
          b.x = width - margin;
          b.vx = -Math.abs(b.vx) * 0.65;
        }
        if (b.y < margin) {
          b.y = margin;
          b.vy = Math.abs(b.vy) * 0.65;
        } else if (b.y > height - margin) {
          b.y = height - margin;
          b.vy = -Math.abs(b.vy) * 0.65;
        }

        const dq = [1, 0.5 * b.wx * dt, 0.5 * b.wy * dt, 0.5 * b.wz * dt];
        b.q = qNorm(qMul(dq, b.q));
      }

      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i];
          const c = bodies[j];
          if (Math.abs(a.z - c.z) > 34) continue;
          const dx = c.x - a.x;
          const dy = c.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const minDist = a.radius + c.radius;
          if (dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            c.x += nx * overlap;
            c.y += ny * overlap;
            const rvx = c.vx - a.vx;
            const rvy = c.vy - a.vy;
            const sepVel = rvx * nx + rvy * ny;
            if (sepVel < 0) {
              const imp = -sepVel * 0.72;
              a.vx -= nx * imp;
              a.vy -= ny * imp;
              c.vx += nx * imp;
              c.vy += ny * imp;
            }
          }
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = fadeAlpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const b of bodies) {
        const scale = 30 * (1 + b.z / 380);
        const shadowOffset = 8 + b.z * 0.24;
        const shadowScale = Math.max(0.55, 1 - b.z / 420);
        const rotated = b.geom.vertices.map((v) => qRotateVec(b.q, v));

        ctx.beginPath();
        for (const [i1, i2] of b.geom.edges) {
          const p1 = rotated[i1];
          const p2 = rotated[i2];
          ctx.moveTo(
            b.x + shadowOffset + p1[0] * scale * shadowScale,
            b.y + shadowOffset + p1[1] * scale * shadowScale
          );
          ctx.lineTo(
            b.x + shadowOffset + p2[0] * scale * shadowScale,
            b.y + shadowOffset + p2[1] * scale * shadowScale
          );
        }
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        for (const [i1, i2] of b.geom.edges) {
          const p1 = rotated[i1];
          const p2 = rotated[i2];
          const avgZ = (p1[2] + p2[2]) * 0.5;
          ctx.beginPath();
          ctx.moveTo(b.x + p1[0] * scale, b.y + p1[1] * scale);
          ctx.lineTo(b.x + p2[0] * scale, b.y + p2[1] * scale);
          if (avgZ >= 0) {
            ctx.strokeStyle = 'rgba(2, 132, 199, 0.96)';
            ctx.lineWidth = 2.1;
          } else {
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
            ctx.lineWidth = 1.2;
          }
          ctx.stroke();
        }

        for (const p of rotated) {
          if (p[2] > 0.1) {
            ctx.beginPath();
            ctx.arc(b.x + p[0] * scale, b.y + p[1] * scale, 2.0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(29, 78, 216, 0.98)';
            ctx.fill();
          }
        }
      }
      ctx.restore();
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [rollEvent]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 w-full h-full z-20"
    />
  );
});

/* ============================================================================
   MOVABLE, LOCKABLE, MINIMIZABLE, RESIZABLE IN-MAP SUB-WINDOW
   ============================================================================ */
function MapFloatingWindow({
  title,
  icon,
  initialPos = { x: 320, y: 90 },
  initialWidth = 340,
  onClose,
  headerExtra,
  children,
}) {
  const [pos, setPos] = useState(initialPos);
  const [winWidth, setWinWidth] = useState(initialWidth);
  const [locked, setLocked] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const winRef = useRef(null);

  useEffect(() => {
    const clampToStage = () => {
      const parent = winRef.current?.offsetParent;
      if (!parent) return;
      const stageW = parent.clientWidth;
      const stageH = parent.clientHeight;
      if (stageW <= 0 || stageH <= 0) return;

      const safeWidth = Math.max(240, Math.min(winWidth, stageW - 24));
      if (safeWidth !== winWidth) {
        setWinWidth(safeWidth);
      }
      setPos((prev) => ({
        x: Math.max(12, Math.min(prev.x, Math.max(12, stageW - safeWidth - 12))),
        y: Math.max(12, Math.min(prev.y, Math.max(12, stageH - 180))),
      }));
    };

    clampToStage();
    window.addEventListener('resize', clampToStage);
    return () => window.removeEventListener('resize', clampToStage);
  }, [winWidth]);

  const handlePointerDown = (e) => {
    e.stopPropagation();
    if (locked || e.target.closest('button, input, select, textarea')) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...pos };
    const parent = winRef.current?.offsetParent;
    const maxW = parent ? Math.max(120, parent.clientWidth - 160) : 900;
    const maxH = parent ? Math.max(120, parent.clientHeight - 60) : 700;

    const onMove = (mv) => {
      const nx = Math.max(8, Math.min(maxW, orig.x + (mv.clientX - startX)));
      const ny = Math.max(8, Math.min(maxH, orig.y + (mv.clientY - startY)));
      setPos({ x: nx, y: ny });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizePointerDown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const origW = winWidth;
    const onMove = (mv) => {
      const nextW = Math.max(260, Math.min(720, origW + (mv.clientX - startX)));
      setWinWidth(nextW);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={winRef}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: minimized ? '256px' : `${winWidth}px`,
      }}
      className="floating-win no-board-zoom absolute z-30 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl shadow-[0_18px_48px_rgba(15,23,42,0.18)] text-xs text-slate-900 overflow-hidden"
    >
      <div
        onPointerDown={handlePointerDown}
        className={`px-3 py-2 bg-slate-100 border-b border-slate-300 flex items-center justify-between gap-2 select-none ${
          locked ? 'cursor-default' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 font-extrabold text-slate-900">
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!minimized && headerExtra}
          <button
            type="button"
            onClick={() => setLocked((v) => !v)}
            title={locked ? '위치 잠금 해제' : '창 위치 잠금'}
            className={`p-1 rounded hover:bg-slate-200 ${
              locked ? 'text-sky-600' : 'text-slate-500'
            }`}
          >
            {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            title={minimized ? '창 펼치기' : '창 작게 줄이기'}
            className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900"
          >
            {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="닫기"
            className="p-1 rounded hover:bg-rose-100 text-slate-500 hover:text-rose-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {!minimized && (
        <div className="p-3 relative">
          {children}
          <div
            onPointerDown={handleResizePointerDown}
            title="드래그하여 창 가로 너비 조절"
            className="absolute right-0.5 bottom-0.5 w-3.5 h-3.5 cursor-ew-resize flex items-end justify-end text-slate-400 hover:text-sky-600"
          >
            <span className="text-[10px] leading-none">◢</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   CHARACTER STANDING ART RENDERER (CUSTOM IMAGE OR VECTOR SILHOUETTE)
   ============================================================================ */
function CharacterStandingArt({
  char,
  expressionOverride,
  personalStandings,
  large = false,
}) {
  const expr = expressionOverride || char?.expression || 'normal';
  const customUrl = personalStandings?.[char?.id]?.[expr];
  const color = char?.color || '#0284c7';

  if (customUrl) {
    return (
      <img
        src={customUrl}
        alt={char?.name || '캐릭터'}
        draggable={false}
        className={
          large
            ? 'h-[430px] sm:h-[510px] max-h-[68vh] w-auto object-contain object-bottom'
            : 'w-20 h-28 object-contain select-none pointer-events-none'
        }
      />
    );
  }

  return (
    <svg
      viewBox="0 0 120 180"
      className={
        large
          ? 'h-[360px] sm:h-[430px] w-auto pointer-events-none'
          : 'w-20 h-28 pointer-events-none'
      }
    >
      <defs>
        <linearGradient id={`coat-${char?.id || 'def'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.92" />
          <stop offset="100%" stopColor="#1e293b" stopOpacity="0.96" />
        </linearGradient>
      </defs>
      {/* Shoulders & Trenchcoat */}
      <path
        d="M32 68 Q60 56 88 68 L98 164 L22 164 Z"
        fill={`url(#coat-${char?.id || 'def'})`}
        stroke="#ffffff"
        strokeWidth="2"
      />
      {/* Tie / Collar */}
      <polygon points="54,66 66,66 60,108" fill="#f8fafc" />
      <polygon points="57,68 63,68 60,96" fill={color} />
      {/* Head */}
      <circle cx="60" cy="40" r="20" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
      {/* Hair */}
      <path
        d="M40 38 Q42 16 60 16 Q78 16 80 38 Q72 26 60 28 Q48 26 40 38 Z"
        fill="#1e293b"
      />
      {/* Expression Eyes & Mouth */}
      {expr === 'panic' ? (
        <>
          <circle cx="53" cy="39" r="3" fill="#0f172a" />
          <circle cx="67" cy="39" r="3" fill="#0f172a" />
          <ellipse cx="60" cy="49" rx="4" ry="3" fill="#0f172a" />
        </>
      ) : expr === 'fear' ? (
        <>
          <line x1="49" y1="36" x2="56" y2="39" stroke="#0f172a" strokeWidth="2" />
          <line x1="71" y1="36" x2="64" y2="39" stroke="#0f172a" strokeWidth="2" />
          <circle cx="53" cy="40" r="2.2" fill="#0f172a" />
          <circle cx="67" cy="40" r="2.2" fill="#0f172a" />
          <path d="M54 50 Q60 46 66 50" stroke="#0f172a" strokeWidth="2" fill="none" />
        </>
      ) : expr === 'injured' ? (
        <>
          <line x1="50" y1="37" x2="56" y2="41" stroke="#0f172a" strokeWidth="2" />
          <line x1="56" y1="37" x2="50" y2="41" stroke="#0f172a" strokeWidth="2" />
          <circle cx="67" cy="39" r="2.2" fill="#0f172a" />
          <path d="M70 44 L73 51" stroke="#e11d48" strokeWidth="2" />
          <path d="M55 49 L65 48" stroke="#0f172a" strokeWidth="2" />
        </>
      ) : expr === 'madness' ? (
        <>
          <circle cx="53" cy="39" r="4" fill="#e11d48" />
          <circle cx="67" cy="39" r="4" fill="#e11d48" />
          <path d="M51 48 Q60 56 69 48" stroke="#0f172a" strokeWidth="2.2" fill="none" />
        </>
      ) : (
        <>
          <circle cx="53" cy="39" r="2.3" fill="#0f172a" />
          <circle cx="67" cy="39" r="2.3" fill="#0f172a" />
          <path d="M55 48 Q60 51 65 48" stroke="#0f172a" strokeWidth="2" fill="none" />
        </>
      )}
    </svg>
  );
}

/* ============================================================================
   INITIAL SEED DATA (SCENES, CHARACTERS, CHANNELS, MESSAGES, HANDOUTS)
   ============================================================================ */
const SEAT_OPTIONS = [
  { id: 'gm', label: 'GM (키퍼 · 마스터)', color: '#0284c7' },
  { id: 'ho1', label: 'HO1 (탐사자 1좌석)', color: '#0ea5e9' },
  { id: 'ho2', label: 'HO2 (탐사자 2좌석)', color: '#2563eb' },
  { id: 'ho3', label: 'HO3 (탐사자 3좌석)', color: '#0891b2' },
  { id: 'ho4', label: 'HO4 (탐사자 4좌석)', color: '#4f46e5' },
];

const UI_SKIN_SPECS = {
  topBarBg: {
    label: '상단 네비게이션 바',
    size: '1920 × 48 px',
    ratio: '40 : 1',
    tip: '높이 48px 고정 가로형 프레임/배너 권장',
  },
  handoutDockBg: {
    label: '좌측 단서 · 교차 검증함',
    size: '288 × 900 px',
    ratio: '1 : 3.1',
    tip: '세로형 패널. 어둡거나 은은한 질감 권장',
  },
  chatBg: {
    label: '우측 채팅 로그 창',
    size: '384 × 720 px',
    ratio: '8 : 15',
    tip: '채팅 가독성을 위해 밝고 깔끔한 톤 권장',
  },
  composerBg: {
    label: '우측 채팅 입력 영역',
    size: '384 × 210 px',
    ratio: '16 : 9',
    tip: '일반 16:9 가로형 카드 규격과 동일',
  },
  bottomBarBg: {
    label: '하단 연출 · 툴바',
    size: '640 × 44 px',
    ratio: '14.5 : 1',
    tip: '버튼 시인성을 위해 단순한 가로 바 권장',
  },
  dialogueBoxBg: {
    label: '하단 캐릭터 대사창',
    size: '760 × 138 px',
    ratio: '5.5 : 1',
    tip: '배경 투명 PNG 장식 프레임 저장 권장',
  },
};

const INITIAL_SCENES = [
  {
    id: 'scene-1',
    name: '1장: 코버스 저택 응접실',
    tint: '#e9eef5',
    bgImage: '',
    bgOpacity: 0.45,
    bgBlur: 6,
    fgImage: '',
    fgWidth: 960,
    fgHeight: 620,
    fgOpacity: 1,
  },
  {
    id: 'scene-2',
    name: '2장: 봉인된 2층 서재',
    tint: '#e4ecf7',
    bgImage: '',
    bgOpacity: 0.45,
    bgBlur: 6,
    fgImage: '',
    fgWidth: 960,
    fgHeight: 620,
    fgOpacity: 1,
  },
  {
    id: 'scene-3',
    name: '3장: 지하 예배당 제단',
    tint: '#e6eaf2',
    bgImage: '',
    bgOpacity: 0.45,
    bgBlur: 6,
    fgImage: '',
    fgWidth: 960,
    fgHeight: 620,
    fgOpacity: 1,
  },
];

const INITIAL_CHARACTERS = {
  'char-gm': {
    id: 'char-gm',
    name: '키퍼 (GM)',
    ownerSeat: 'gm',
    isExplorer: false,
    color: '#0284c7',
    x: 240,
    y: 160,
    scale: 1,
    expression: 'normal',
    showCutinStanding: true,
    thumbZoom: 1,
    thumbOffsetY: 0,
    expressions: [
      { id: 'normal', label: '@기본' },
      { id: 'panic', label: '@당황' },
      { id: 'fear', label: '@공포' },
      { id: 'injured', label: '@부상' },
      { id: 'madness', label: '@광기' },
    ],
    hp: { cur: 12, max: 12 },
    mp: { cur: 14, max: 14 },
    san: { cur: 70, max: 99 },
    luck: { cur: 65, max: 99 },
    statuses: [],
    stats: { STR: 50, CON: 55, SIZ: 60, DEX: 65, APP: 60, INT: 75, POW: 70, EDU: 80 },
    skills: { 관찰력: 75, 자료조사: 80, 심리학: 70, 신화지식: 35, 회피: 45, 근접전: 50 },
    checkedSkills: {},
    paletteText:
      '────────── 판정\nCC<={관찰력} 관찰력\nCC<={자료조사} 자료조사\nCC<={심리학} 심리학\n────────── 광기 · 피해\n1d10 발작 광기표\n1d6 피해 굴림',
  },
  'char-ho1': {
    id: 'char-ho1',
    name: '아서 펜들턴 (사립탐정)',
    ownerSeat: 'ho1',
    isExplorer: true,
    color: '#0ea5e9',
    x: 410,
    y: 250,
    scale: 1,
    expression: 'normal',
    showCutinStanding: true,
    thumbZoom: 1,
    thumbOffsetY: 0,
    expressions: [
      { id: 'normal', label: '@기본' },
      { id: 'panic', label: '@당황' },
      { id: 'fear', label: '@공포' },
      { id: 'injured', label: '@부상' },
      { id: 'madness', label: '@광기' },
    ],
    hp: { cur: 11, max: 12 },
    mp: { cur: 12, max: 12 },
    san: { cur: 58, max: 99 },
    luck: { cur: 60, max: 99 },
    statuses: [],
    stats: { STR: 60, CON: 60, SIZ: 60, DEX: 70, APP: 55, INT: 75, POW: 60, EDU: 70 },
    skills: {
      관찰력: 75,
      듣기: 65,
      자료조사: 70,
      심리학: 60,
      사격: 65,
      회피: 50,
      근접전: 55,
    },
    checkedSkills: { 관찰력: true },
    paletteText:
      '────────── 조사 판정\nCC<={관찰력} 관찰력\nCC<={듣기} 듣기\nCC<={자료조사} 자료조사\nCC<={심리학} 심리학\n────────── 전투 · 이성\nCC<={사격} 권총 사격\n1d10 권총 피해\nSAN 1/1d6 이성 체크',
  },
  'char-ho2': {
    id: 'char-ho2',
    name: '엘레나 보몬트 (외과의)',
    ownerSeat: 'ho2',
    isExplorer: true,
    color: '#2563eb',
    x: 540,
    y: 270,
    scale: 1,
    expression: 'normal',
    showCutinStanding: true,
    thumbZoom: 1,
    thumbOffsetY: 0,
    expressions: [
      { id: 'normal', label: '@기본' },
      { id: 'panic', label: '@당황' },
      { id: 'fear', label: '@공포' },
      { id: 'injured', label: '@부상' },
      { id: 'madness', label: '@광기' },
    ],
    hp: { cur: 10, max: 11 },
    mp: { cur: 14, max: 14 },
    san: { cur: 66, max: 99 },
    luck: { cur: 55, max: 99 },
    statuses: [],
    stats: { STR: 45, CON: 55, SIZ: 55, DEX: 65, APP: 70, INT: 80, POW: 70, EDU: 85 },
    skills: {
      의료: 80,
      응급처치: 75,
      과학: 70,
      관찰력: 65,
      설득: 60,
      회피: 45,
      근접전: 40,
    },
    checkedSkills: {},
    paletteText:
      '────────── 의료 · 과학\nCC<={의료} 의료\nCC<={응급처치} 응급처치\nCC<={과학} 법의학/과학\nCC<={관찰력} 관찰력\n────────── 이성 체크\nSAN 1/1d6 이성 체크',
  },
};

const INITIAL_CHANNELS = [
  { id: 'main', label: '메인 (RP/판정)', type: 'public' },
  { id: 'ooc', label: '잡담 (OOC)', type: 'public' },
  { id: 'whisper-ho1', label: '비밀(HO1)', type: 'whisper', targetSeats: ['ho1'] },
];

const INITIAL_MESSAGES = [
  {
    id: 'msg-1',
    channelId: 'main',
    senderId: 'system',
    senderName: 'SYSTEM // ARCHIVE',
    senderColor: '#0284c7',
    text: '코버스 저택 수사 세션이 시작되었습니다. 좌측 [단서 · 교차 검증함]에서 공개 단서와 비밀 HO를 확인하고 연관성을 대조하세요.',
    time: '18:00',
    isSecret: false,
  },
  {
    id: 'msg-2',
    channelId: 'main',
    senderId: 'char-ho1',
    senderName: '아서 펜들턴 (사립탐정)',
    senderColor: '#0ea5e9',
    text: '벽난로 위의 낡은 신문 스크랩과 검시 소견서를 대조해 볼 필요가 있겠군.',
    time: '18:02',
    isSecret: false,
  },
];

const INITIAL_HANDOUTS = [
  {
    id: 'ho-public-1',
    title: '1924년 아컴 애드버타이저 신문 스크랩',
    category: '신문기사DB',
    visibility: ['all'],
    fontFamily: 'serif',
    fontSize: 13,
    isBold: false,
    isItalic: false,
    imageUrl: '',
    tags: '1924년, 코버스저택, 화재사건',
    paragraphs: [
      '1924년 10월 31일 밤, 코버스 저택 지하실에서 원인을 알 수 없는 푸른 화염이 목격되었다.',
      '당시 저택의 주인이었던 월터 코버스는 실종되었으며, 현장에선 붉은 왁스로 봉인된 삼각형 석판만이 발견되었다.',
      '경찰은 단순 가스 폭발로 종결했으나, 인근 주민들은 매월 그믐날마다 저택 지하에서 낮은 오르간 연주 소리가 들린다고 증언했다.',
    ],
    highlights: [
      {
        paragraphIdx: 1,
        text: '붉은 왁스로 봉인된 삼각형 석판',
        color: 'sky',
      },
    ],
    acknowledgedBy: ['ho1'],
  },
  {
    id: 'ho-secret-1',
    title: '[비밀 HO 1] 의뢰인의 은밀한 편지',
    category: '비밀설정DB',
    visibility: ['ho1'],
    fontFamily: 'sans',
    fontSize: 13,
    isBold: false,
    isItalic: false,
    imageUrl: '',
    tags: 'HO1, 실종자, 의뢰인',
    paragraphs: [
      '당신은 실종된 저택 관리인의 여동생으로부터 은밀히 수사를 의뢰받았습니다.',
      '다른 탐사자들에게는 단순 골동품 감정 의뢰라고 둘러댔지만, 당신의 진짜 목적은 지하 제단의 석판을 회수하는 것입니다.',
    ],
    highlights: [],
    acknowledgedBy: [],
  },
  {
    id: 'ho-secret-2',
    title: '[비밀 HO 2] 성모 병원의 비공개 검시 소견서',
    category: '검시소견DB',
    visibility: ['ho2'],
    fontFamily: 'mono',
    fontSize: 13,
    isBold: false,
    isItalic: false,
    imageUrl: '',
    tags: 'HO2, 검시소견, 검은결정체',
    paragraphs: [
      '보몬트 선생에게만 전달되는 기밀 기록입니다. 저택 인근에서 발견된 변사체의 혈액에서 알 수 없는 검은 결정체가 검출되었습니다.',
      '이 결정체는 달빛이나 붉은 거울에 노출될 때 살아있는 세포처럼 맥동합니다.',
    ],
    highlights: [],
    acknowledgedBy: [],
  },
  {
    id: 'ho-gm-1',
    title: '[GM 비공개] 지하 제단 봉인 해제 조건',
    category: '고문서DB',
    visibility: ['gm'],
    fontFamily: 'sans',
    fontSize: 13,
    isBold: false,
    isItalic: false,
    imageUrl: '',
    tags: 'GM전용, 진상, 봉인해제',
    paragraphs: [
      '붉은 왁스 석판과 검은 결정체가 동시에 제단 홈에 놓이면 차원 균열이 열리며, 모든 탐사자는 SAN 1d3/1d10 판정을 수행합니다.',
    ],
    highlights: [],
    acknowledgedBy: [],
  },
];

const INITIAL_CUTIN_PRESETS = [
  {
    id: 'cutin-1',
    title: 'SAN CHECK // 이성 판정 발생',
    subtitle: '기이한 기하학적 파동과 함께 현실의 경계가 일그러집니다.',
    accentColor: '#0284c7',
    imageUrl: '',
  },
  {
    id: 'cutin-2',
    title: 'CROSS-VERIFY // 결정적 단서 일치',
    subtitle: '두 기록 사이의 모순이 해소되며 숨겨진 진실이 드러납니다.',
    accentColor: '#2563eb',
    imageUrl: '',
  },
];

/* ============================================================================
   MEMOIZED CHAT MESSAGE CARD (SF WHITE / SKY-BLUE / COOL-GREY)
   ============================================================================ */
const MemoChatMessageItem = memo(function ChatMessageItem({
  msg,
  characters,
  currentUserId,
  isGm,
  adjustCharacterVital,
  executeChatOrCommand,
  onEditMessage,
  onDeleteMessage,
}) {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(msg.text);

  const speakerChar = characters[msg.senderId];
  const canModify = isGm || (msg.authorUserId && msg.authorUserId === currentUserId);
  const dr = msg.diceResult;

  const tierBadgeMap = {
    crit: 'bg-sky-100 border-sky-500 text-sky-900',
    extreme: 'bg-cyan-100 border-cyan-500 text-cyan-900',
    hard: 'bg-blue-100 border-blue-500 text-blue-900',
    regular: 'bg-emerald-100 border-emerald-500 text-emerald-900',
    fail: 'bg-slate-200 border-slate-400 text-slate-700',
    fumble: 'bg-rose-100 border-rose-500 text-rose-800',
  };

  const nextTierLabel =
    dr?.tier === 'fail'
      ? '보통 성공으로 전환'
      : dr?.tier === 'regular'
      ? '어려운 성공으로 상승'
      : dr?.tier === 'hard'
      ? '극단적 성공으로 상승'
      : '';

  return (
    <div
      className={`group p-2.5 rounded-lg border transition shadow-sm ${
        msg.isSecret
          ? 'bg-rose-50/95 border-rose-300'
          : 'bg-white/95 border-slate-200/90'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            style={{ backgroundColor: msg.senderColor || '#0284c7' }}
            className="w-2 h-2 rounded-full shrink-0"
          />
          <span
            style={{ color: msg.senderColor || '#0369a1' }}
            className="font-extrabold truncate"
          >
            {msg.senderName}
          </span>
          {msg.isSecret && (
            <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px] font-extrabold">
              시크릿
            </span>
          )}
          {msg.edited && <span className="text-[9px] text-slate-400">(수정됨)</span>}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canModify && !editing && (
            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition">
              <button
                type="button"
                onClick={() => {
                  setEditDraft(msg.text);
                  setEditing(true);
                }}
                title="메시지 수정"
                className="p-0.5 rounded hover:bg-slate-200 text-slate-500 hover:text-sky-600"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteMessage(msg.id)}
                title="메시지 삭제"
                className="p-0.5 rounded hover:bg-rose-100 text-slate-500 hover:text-rose-600"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
          <span className="text-[10px] font-mono text-slate-400">{msg.time}</span>
        </div>
      </div>

      {editing ? (
        <div className="space-y-1.5 mt-1">
          <textarea
            rows={2}
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            className="w-full bg-slate-50 border border-sky-500 rounded p-1.5 text-xs text-slate-900 focus:outline-none"
          />
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                if (editDraft.trim()) {
                  onEditMessage(msg.id, editDraft.trim());
                }
                setEditing(false);
              }}
              className="px-2 py-0.5 rounded bg-sky-600 text-white font-bold text-[10px]"
            >
              저장
            </button>
          </div>
        </div>
      ) : (
        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed break-words">{msg.text}</p>
      )}

      {dr && dr.type === 'coc_skill' && (
        <div className="mt-2 p-2 rounded bg-slate-100 border border-slate-300 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-700">
              {dr.label} (목표 {dr.target} / 어려움 {dr.hardTarget} / 극단 {dr.extremeTarget})
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                tierBadgeMap[dr.tier] || tierBadgeMap.fail
              }`}
            >
              {dr.chosen} → {dr.outcome}
            </span>
          </div>

          {dr.candidates && dr.candidates.length > 1 && (
            <div className="text-[10px] text-slate-500">
              보너스/페널티 후보: [{dr.candidates.join(', ')}]
            </div>
          )}

          {speakerChar && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {dr.luckNeeded !== null &&
                nextTierLabel &&
                (speakerChar.luck?.cur ?? 0) >= dr.luckNeeded && (
                  <button
                    type="button"
                    onClick={() => {
                      adjustCharacterVital(speakerChar.id, 'luck', -dr.luckNeeded);
                      executeChatOrCommand(
                        `행운 ${dr.luckNeeded}점을 소비하여 [${dr.label}] 판정을 ${nextTierLabel}시켰습니다!`
                      );
                    }}
                    className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold"
                  >
                    행운 -{dr.luckNeeded} 소비 → {nextTierLabel}
                  </button>
                )}

              {dr.tier === 'fail' && !dr.isPushed && (
                <button
                  type="button"
                  onClick={() =>
                    executeChatOrCommand(
                      `${dr.formula.replace(/\[강행\]/g, '').trim()} [강행]`
                    )
                  }
                  className="px-2 py-0.5 rounded bg-white hover:bg-slate-50 border border-sky-400 text-sky-700 text-[10px] font-bold"
                >
                  판정 밀어붙이기 (Pushed Roll)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {dr && dr.type === 'opposed_roll' && (
        <div className="mt-2 p-2 rounded bg-slate-100 border border-slate-300 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-sky-700">
            <span>{dr.label}</span>
            <span>{dr.winner}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="p-1.5 rounded bg-white border border-slate-200">
              <div className="font-bold text-slate-700">
                {dr.side1.label} ({dr.side1.target})
              </div>
              <div className="text-sky-700 font-extrabold">
                {dr.side1.chosen} → {dr.side1.outcome}
              </div>
            </div>
            <div className="p-1.5 rounded bg-white border border-slate-200">
              <div className="font-bold text-slate-700">
                {dr.side2.label} ({dr.side2.target})
              </div>
              <div className="text-blue-700 font-extrabold">
                {dr.side2.chosen} → {dr.side2.outcome}
              </div>
            </div>
          </div>
        </div>
      )}

      {dr && dr.type === 'combined_roll' && (
        <div className="mt-2 p-2 rounded bg-slate-100 border border-slate-300 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-extrabold">
            <span className="text-slate-800">
              {dr.label} · 1d100 = <span className="text-sky-600">{dr.roll}</span>
            </span>
            <span className={dr.bothSuccess ? 'text-emerald-600' : 'text-slate-500'}>
              {dr.bothSuccess ? '동시 성공!' : dr.anySuccess ? '부분 성공' : '모두 실패'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span className={dr.skill1.success ? 'text-emerald-700 font-bold' : 'text-rose-600'}>
              {dr.skill1.label}({dr.skill1.target}): {dr.skill1.success ? '성공' : '실패'}
            </span>
            <span>/</span>
            <span className={dr.skill2.success ? 'text-emerald-700 font-bold' : 'text-rose-600'}>
              {dr.skill2.label}({dr.skill2.target}): {dr.skill2.success ? '성공' : '실패'}
            </span>
          </div>
        </div>
      )}

      {dr && dr.type === 'san_check' && (
        <div className="mt-2 p-2 rounded bg-slate-100 border border-slate-300 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-700">
              {dr.label} (현재 SAN {dr.target})
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                dr.success
                  ? 'bg-emerald-100 border-emerald-500 text-emerald-800'
                  : 'bg-rose-100 border-rose-500 text-rose-800'
              }`}
            >
              {dr.roll} → {dr.success ? '성공' : '실패'} (손실 {dr.lossVal})
            </span>
          </div>

          {speakerChar && dr.lossVal > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  adjustCharacterVital(speakerChar.id, 'san', -dr.lossVal);
                  executeChatOrCommand(
                    `${speakerChar.name}의 이성(SAN)이 ${dr.lossVal} 감소했습니다.`
                  );
                }}
                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold"
              >
                이성 -{dr.lossVal} 즉시 차감
              </button>
              {dr.lossVal >= 5 && (
                <button
                  type="button"
                  onClick={() => {
                    const entry =
                      BOUT_OF_MADNESS_TABLE[
                        Math.floor(Math.random() * BOUT_OF_MADNESS_TABLE.length)
                      ];
                    executeChatOrCommand(`[일시적 광기 · 발작 표 굴림] ${entry}`);
                  }}
                  className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold"
                >
                  발작! 일시적 광기표 굴림
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {dr && dr.type === 'standard' && (
        <div className="mt-2 p-2 rounded bg-slate-100 border border-slate-300 flex items-center justify-between gap-2">
          <span className="text-slate-700 font-semibold">
            {dr.label} {dr.detail ? `[${dr.detail}]` : ''}
          </span>
          <span className="px-2 py-0.5 rounded bg-sky-100 border border-sky-400 text-sky-900 font-extrabold">
            합계 {dr.total}
          </span>
        </div>
      )}
    </div>
  );
});

/* ============================================================================
   MAIN VIRTUAL TABLETOP APPLICATION
   ============================================================================ */
export default function App() {
  // Authentication & Room Seat Gate State
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_USER_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [firestoreSyncStatus, setFirestoreSyncStatus] = useState(
    db ? 'connecting' : 'no-config'
  );
  const [firestoreErrorMsg, setFirestoreErrorMsg] = useState('');
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [roomId, setRoomId] = useState(() => currentUser?.roomId || 'arkham-mansion-01');
  const initialRoomCache = useMemo(
    () => loadRoomCache(currentUser?.roomId || 'arkham-mansion-01'),
    []
  );
  const [roomTitle, setRoomTitle] = useState(
    () => initialRoomCache?.roomTitle || '코버스 저택의 붉은 거울 // ARCHIVE-07'
  );
  const [gmPasscode, setGmPasscode] = useState('keeper7');
  const [authNickname, setAuthNickname] = useState('');
  const [authSeat, setAuthSeat] = useState('ho1');
  const [gmPasscodeInput, setGmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');

  // Online Seat Indicators
  const [loggedInSeats, setLoggedInSeats] = useState({
    gm: false,
    ho1: false,
    ho2: false,
    ho3: false,
    ho4: false,
  });

  // Core Shared Room State (F5 새로고침 시 localStorage 캐시에서 즉시 복원)
  const [scenes, setScenes] = useState(() => initialRoomCache?.scenes || INITIAL_SCENES);
  const [activeSceneId, setActiveSceneId] = useState(
    () => initialRoomCache?.activeSceneId || 'scene-1'
  );
  const [characters, setCharacters] = useState(
    () => initialRoomCache?.characters || INITIAL_CHARACTERS
  );
  const [activeCharId, setActiveCharId] = useState(
    () => initialRoomCache?.activeCharId || 'char-ho1'
  );
  const [channels, setChannels] = useState(
    () => initialRoomCache?.channels || INITIAL_CHANNELS
  );
  const [activeChannelId, setActiveChannelId] = useState(
    () => initialRoomCache?.activeChannelId || 'main'
  );
  const [messages, setMessages] = useState(
    () => initialRoomCache?.messages || INITIAL_MESSAGES
  );
  const [handouts, setHandouts] = useState(
    () => initialRoomCache?.handouts || INITIAL_HANDOUTS
  );
  const [cutinPresets, setCutinPresets] = useState(
    () => initialRoomCache?.cutinPresets || INITIAL_CUTIN_PRESETS
  );
  const [roundCount, setRoundCount] = useState(() => initialRoomCache?.roundCount || 1);

  // Derived Active Scene & Character (Initialized early to avoid TDZ)
  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) || scenes[0],
    [scenes, activeSceneId]
  );
  const activeChar = useMemo(
    () => characters[activeCharId] || Object.values(characters)[0],
    [characters, activeCharId]
  );
  const userRole = currentUser?.seat || 'ho1';
  const isGm = userRole === 'gm';

  // Cockpit Panel Visibility & Resizable Widths
  const [cinemaFocusMode, setCinemaFocusMode] = useState(false);
  const [leftDockOpen, setLeftDockOpen] = useState(true);
  const [leftDockWidth, setLeftDockWidth] = useState(288);
  const [topHudOpen, setTopHudOpen] = useState(true);
  const [bottomDockOpen, setBottomDockOpen] = useState(true);

  // 2D Tabletop Viewport & Tactical Tools
  const [boardPan, setBoardPan] = useState({ x: 0, y: 0 });
  const [boardZoom, setBoardZoom] = useState(1);
  const [selectedTokenId, setSelectedTokenId] = useState(null);
  const [hoveredTokenId, setHoveredTokenId] = useState(null);
  const [draggingTokenId, setDraggingTokenId] = useState(null);
  const lastDragSyncTsRef = useRef(0);
  const [hudPopoverCharId, setHudPopoverCharId] = useState(null);
  const [pingMode, setPingMode] = useState(false);
  const [boardPings, setBoardPings] = useState([]);
  const [showTacticalGrid, setShowTacticalGrid] = useState(false);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerLine, setRulerLine] = useState(null);
  const [turnTrackerOpen, setTurnTrackerOpen] = useState(false);
  const [turnTrackerActive, setTurnTrackerActive] = useState(
    () => Boolean(initialRoomCache?.turnTrackerActive)
  );
  const [turnEntries, setTurnEntries] = useState(
    () =>
      initialRoomCache?.turnEntries || [
        { id: 'char-ho1', charId: 'char-ho1', name: '아서 펜들턴 (사립탐정)', dex: 70, color: '#0ea5e9' },
        { id: 'char-ho2', charId: 'char-ho2', name: '엘레나 보몬트 (외과의)', dex: 65, color: '#2563eb' },
        { id: 'char-gm', charId: 'char-gm', name: '키퍼 (GM)', dex: 65, color: '#0284c7' },
      ]
  );
  const [turnPortraits, setTurnPortraits] = useState(
    () => initialRoomCache?.turnPortraits || {}
  );
  const [activeTurnCharId, setActiveTurnCharId] = useState(
    () => initialRoomCache?.activeTurnCharId || 'char-ho1'
  );
  const [turnConfigOpen, setTurnConfigOpen] = useState(false);
  const [newTurnEntryName, setNewTurnEntryName] = useState('');
  const [newTurnEntryDex, setNewTurnEntryDex] = useState(60);

  // 3D Dice Roll Event & Speaking Character Typewriter Cut-in
  const [diceRollEvent, setDiceRollEvent] = useState(null);
  const lastSyncedDiceIdRef = useRef(null);
  const [speakerCutin, setSpeakerCutin] = useState(null);
  const lastSyncedCutinIdRef = useRef(null);
  const [typedCutinText, setTypedCutinText] = useState('');
  const [isTypingCutin, setIsTypingCutin] = useState(false);
  const [activeCutinBanner, setActiveCutinBanner] = useState(null);
  const cutinBannerTimerRef = useRef(null);
  // Handout Archive, Viewer, Drag-Highlight Confirmation, SmartEditor Composer & Cross-Verification
  const [handoutFilter, setHandoutFilter] = useState('all');
  const [activeHandoutId, setActiveHandoutId] = useState(null);
  const [activeHighlightColor, setActiveHighlightColor] = useState('sky');
  const [pendingHighlightSelection, setPendingHighlightSelection] = useState(null);
  const [pendingHighlightRemoval, setPendingHighlightRemoval] = useState(null);
  const [personalClueMemos, setPersonalClueMemos] = useState(
    () => initialRoomCache?.personalClueMemos || {}
  );
  const [publicClueAlert, setPublicClueAlert] = useState(null);
  const [handoutEditorOpen, setHandoutEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState('write');
  const [newHoTitle, setNewHoTitle] = useState('');
  const [newHoCategory, setNewHoCategory] = useState('신문기사DB');
  const [newHoVisibility, setNewHoVisibility] = useState(['all']);
  const [newHoFont, setNewHoFont] = useState('serif');
  const [newHoFontSize, setNewHoFontSize] = useState(13);
  const [newHoBold, setNewHoBold] = useState(false);
  const [newHoItalic, setNewHoItalic] = useState(false);
  const [newHoImageUrl, setNewHoImageUrl] = useState('');
  const [newHoBody, setNewHoBody] = useState('');
  const [newHoTags, setNewHoTags] = useState('');
  const [zoomedImageUrl, setZoomedImageUrl] = useState('');

  // Cross-Verification (교차 검증) Clue Linker State
  const [crossVerifyMode, setCrossVerifyMode] = useState(false);
  const [crossVerifyPair, setCrossVerifyPair] = useState([]);
  const [verifiedLinks, setVerifiedLinks] = useState(
    () =>
      initialRoomCache?.verifiedLinks || [
        {
          id: 'cv-1',
          clueAId: 'ho-public-1',
          clueBId: 'ho-secret-2',
          summary: '1924년 지하실의 붉은 왁스 석판 ↔ 변사체 혈액 속 검은 결정체 반응 일치',
        },
      ]
  );

  // Chat Composer, Palette & Sheet Window State
  const [chatInput, setChatInput] = useState('');
  const chatScrollRef = useRef(null);
  const [typingUsersMap, setTypingUsersMap] = useState({});
  const typingTimerRef = useRef(null);
  const [autocompleteIndex, setAutocompleteIndex] = useState(0);
  const [secretDiceMode, setSecretDiceMode] = useState(false);
  const [paletteWindowOpen, setPaletteWindowOpen] = useState(false);
  const [paletteEditMode, setPaletteEditMode] = useState(false);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [sheetWindowOpen, setSheetWindowOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState('standing');
  const [cocofoliaJsonInput, setCocofoliaJsonInput] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillVal, setNewSkillVal] = useState(50);
  const [newExprLabel, setNewExprLabel] = useState('');
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [newChannelType, setNewChannelType] = useState('whisper');
  const [newChannelTargets, setNewChannelTargets] = useState(['ho1']);
  const [newChannelName, setNewChannelName] = useState('');

  // YouTube & Direct Audio / Synth BGM Player (Error 153 Resilient + Multi-Sync + Background Keep)
  const [bgmPopoverOpen, setBgmPopoverOpen] = useState(false);
  const [youtubeBgmInput, setYoutubeBgmInput] = useState('');
  const [activeYoutubeId, setActiveYoutubeId] = useState('');
  const [activeYoutubeTitle, setActiveYoutubeTitle] = useState('');
  const [bgmLoop, setBgmLoop] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(70);
  const [bgmMiniVideoVisible, setBgmMiniVideoVisible] = useState(true);
  const [bgmStartedAt, setBgmStartedAt] = useState(0);
  const [editingBgmTrackId, setEditingBgmTrackId] = useState(null);
  const [editingBgmTitleDraft, setEditingBgmTitleDraft] = useState('');
  const youtubeIframeRef = useRef(null);
  const directAudioRef = useRef(null);
  const [directAudioUrl, setDirectAudioUrl] = useState('');
  const [synthBgmActive, setSynthBgmActive] = useState(false);
  const synthAudioCtxRef = useRef(null);
  const synthGainRef = useRef(null);
  const [bgmPlaylist, setBgmPlaylist] = useState([
    { id: 'yt-1', title: 'SF 수사 앰비언트 · 데이터 아카이브', videoId: 'jfKfPfyJRdk' },
    { id: 'yt-2', title: '심야 조사 테마 · 빗소리와 전자음', videoId: '4xDzrJKXOOY' },
  ]);

  // Scene List, Cut-in List, Map Foreground/Background Modal, Log Viewer & GM Scenario Streamer
  const [sceneListOpen, setSceneListOpen] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState(null);
  const [newSceneName, setNewSceneName] = useState('');
  const [cutinListOpen, setCutinListOpen] = useState(false);
  const [editingCutinId, setEditingCutinId] = useState(null);
  const [newCutinTitle, setNewCutinTitle] = useState('');
  const [newCutinSubtitle, setNewCutinSubtitle] = useState('');
  const [newCutinImage, setNewCutinImage] = useState('');
  const [newCutinTrigger, setNewCutinTrigger] = useState('');
  const [newCutinStyle, setNewCutinStyle] = useState('banner'); // 'banner' | 'center' | 'flash'
  const [newCutinDuration, setNewCutinDuration] = useState(4);
  const [newCutinColor, setNewCutinColor] = useState('#0284c7');
  const [mapLayerModalOpen, setMapLayerModalOpen] = useState(false);
  const [mapLayerEditTab, setMapLayerEditTab] = useState('fg');
  const [logViewerOpen, setLogViewerOpen] = useState(false);
  const [uploadedLogEntries, setUploadedLogEntries] = useState([]);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logChannelFilter, setLogChannelFilter] = useState('all');

  // GM Scenario Streamer State
  const [scenarioWindowOpen, setScenarioWindowOpen] = useState(false);
  const [scenarioDocUrl, setScenarioDocUrl] = useState('');
  const [scenarioText, setScenarioText] = useState(
    '코버스 저택의 육중한 참나무 문이 낮은 신음 소리를 내며 열립니다.\n응접실 벽난로 위에는 1924년 날짜가 찍힌 빛바랜 신문 스크랩이 놓여 있습니다.\n달빛이 비치는 창가 근처에서 알 수 없는 금속성 공명음이 들려옵니다.'
  );
  const [scenarioSelectedText, setScenarioSelectedText] = useState('');
  const [streamIntervalSec, setStreamIntervalSec] = useState(3);
  const [streamStatus, setStreamStatus] = useState('idle'); // 'idle' | 'running' | 'paused'
  const [streamQueue, setStreamQueue] = useState([]);
  const [streamIndex, setStreamIndex] = useState(0);

  // Personal Non-Shared Assets (IndexedDB + LocalStorage Theme)
  const [personalAssets, setPersonalAssets] = useState([]);
  const [assetVaultModalOpen, setAssetVaultModalOpen] = useState(false);
  const [vaultScopeTab, setVaultScopeTab] = useState('personal');
  const [vaultCategoryTab, setVaultCategoryTab] = useState('캐릭터');
  const [selectedAssetIds, setSelectedAssetIds] = useState([]);
  const [vaultExternalUrl, setVaultExternalUrl] = useState('');
  const [personalStandings, setPersonalStandings] = useState(
    () => initialRoomCache?.personalStandings || {}
  );
  const [personalSceneMaps, setPersonalSceneMaps] = useState(
    () => initialRoomCache?.personalSceneMaps || {}
  );
  const [personalUiTheme, setPersonalUiTheme] = useState(() => {
    try {
      const raw = localStorage.getItem(PERSONAL_THEME_STORAGE_KEY);
      return raw ? JSON.parse(raw) : { bgFitMode: 'cover' };
    } catch {
      return { bgFitMode: 'cover' };
    }
  });
  const [uiEditMode, setUiEditMode] = useState(false);
  const [hoveredUiSpecKey, setHoveredUiSpecKey] = useState(null);
  const [editingUiSlot, setEditingUiSlot] = useState(null);

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);
  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3200);
  }, []);

  // Save personal UI theme
  useEffect(() => {
    try {
      localStorage.setItem(PERSONAL_THEME_STORAGE_KEY, JSON.stringify(personalUiTheme));
    } catch {
      // Ignore
    }
  }, [personalUiTheme]);

  // F5 새로고침 대비 현재 방의 모든 진행 상태 자동 저장
  useEffect(() => {
    if (!roomId) return;
    const timer = setTimeout(() => {
      saveRoomCache(roomId, {
        roomTitle,
        scenes,
        activeSceneId,
        characters,
        activeCharId,
        channels,
        activeChannelId,
        messages: messages.slice(-400),
        handouts,
        cutinPresets,
        roundCount,
        verifiedLinks,
        personalClueMemos,
        personalStandings,
        personalSceneMaps,
        bgmPlaylist,
        turnTrackerActive,
        turnEntries,
        turnPortraits,
        activeTurnCharId,
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [
    roomId,
    roomTitle,
    scenes,
    activeSceneId,
    characters,
    activeCharId,
    channels,
    activeChannelId,
    messages,
    handouts,
    cutinPresets,
    roundCount,
    verifiedLinks,
    personalClueMemos,
    personalStandings,
    personalSceneMaps,
    bgmPlaylist,
    turnTrackerActive,
    turnEntries,
    turnPortraits,
    activeTurnCharId,
  ]);

  // 동일 브라우저 내 다른 탭의 localStorage 변경 즉시 반영
  useEffect(() => {
    if (!roomId) return;
    const onStorage = (ev) => {
      if (ev.key !== `${ROOM_CACHE_PREFIX}${roomId}` || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed.characters) setCharacters(parsed.characters);
        if (parsed.messages) setMessages(parsed.messages);
        if (parsed.handouts) setHandouts(parsed.handouts);
        if (parsed.scenes) setScenes(parsed.scenes);
        if (parsed.activeSceneId) setActiveSceneId(parsed.activeSceneId);
        if (parsed.channels) setChannels(parsed.channels);
        if (parsed.roundCount !== undefined) setRoundCount(parsed.roundCount);
        if (parsed.verifiedLinks) setVerifiedLinks(parsed.verifiedLinks);
      } catch {
        // Ignore
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [roomId]);

  // Load Personal IndexedDB Assets per user
  useEffect(() => {
    const ownerKey = currentUser?.id || 'guest';
    loadPersonalAssets(ownerKey).then((items) => setPersonalAssets(items));
  }, [currentUser?.id]);

  // Firebase Anonymous Auth
  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) setFirebaseUser(u);
      else signInAnonymously(auth).catch(() => {});
    });
    return () => unsub();
  }, []);

  // Multi-tab BroadcastChannel + Firestore Atomic Document Sync Helpers
  const channelRef = useRef(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      const bc = new BroadcastChannel(`arkham_vtt_bc_${roomId}`);
      channelRef.current = bc;
      bc.onmessage = (ev) => {
        const { type, payload } = ev.data || {};
        if (!type) return;
        if (type === 'UPSERT_CHAR') {
          setCharacters((prev) => ({ ...prev, [payload.id]: payload }));
        } else if (type === 'DELETE_CHAR') {
          setCharacters((prev) => {
            const copy = { ...prev };
            delete copy[payload];
            return copy;
          });
        } else if (type === 'UPSERT_MSG') {
          if (
            payload.allowedSeats &&
            !isGm &&
            !payload.allowedSeats.includes(userRole)
          ) {
            return;
          }
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === payload.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = payload;
              return next;
            }
            return [...prev, payload];
          });
        } else if (type === 'DELETE_MSG') {
          setMessages((prev) => prev.filter((m) => m.id !== payload));
        } else if (type === 'UPSERT_HO') {
          setHandouts((prev) => {
            const idx = prev.findIndex((h) => h.id === payload.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = payload;
              return next;
            }
            return [payload, ...prev];
          });
        } else if (type === 'UPSERT_SCENE') {
          setScenes((prev) => {
            const idx = prev.findIndex((s) => s.id === payload.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = payload;
              return next;
            }
            return [...prev, payload];
          });
        } else if (type === 'META_PATCH') {
          if (payload.loggedInSeats) setLoggedInSeats(payload.loggedInSeats);
          if (payload.activeSceneId) setActiveSceneId(payload.activeSceneId);
          if (payload.roundCount !== undefined) setRoundCount(payload.roundCount);
          if (payload.channels) setChannels(payload.channels);
          if (payload.cutinPresets) setCutinPresets(payload.cutinPresets);
          if (payload.cutinBanner) {
            setActiveCutinBanner(payload.cutinBanner);
            if (cutinBannerTimerRef.current) clearTimeout(cutinBannerTimerRef.current);
            const dur = Math.max(1, Number(payload.cutinBanner.duration) || 4) * 1000;
            cutinBannerTimerRef.current = setTimeout(() => setActiveCutinBanner(null), dur);
          }
          if (
            payload.diceRollEvent &&
            payload.diceRollEvent.id !== lastSyncedDiceIdRef.current
          ) {
            lastSyncedDiceIdRef.current = payload.diceRollEvent.id;
            setDiceRollEvent(payload.diceRollEvent);
          }
          if (
            payload.speakerCutin &&
            payload.speakerCutin.id !== lastSyncedCutinIdRef.current
          ) {
            lastSyncedCutinIdRef.current = payload.speakerCutin.id;
            setSpeakerCutin(payload.speakerCutin);
          }
          if (payload.youtubeBgmSync) {
            setActiveYoutubeId(payload.youtubeBgmSync.videoId || '');
            setActiveYoutubeTitle(payload.youtubeBgmSync.title || '');
            if (payload.youtubeBgmSync.loop !== undefined) {
              setBgmLoop(Boolean(payload.youtubeBgmSync.loop));
            }
            if (payload.youtubeBgmSync.directAudioUrl !== undefined) {
              setDirectAudioUrl(payload.youtubeBgmSync.directAudioUrl || '');
            }
            if (payload.youtubeBgmSync.startedAt !== undefined) {
              setBgmStartedAt(Number(payload.youtubeBgmSync.startedAt) || 0);
            }
          }
          if (payload.turnTracker) {
            if (payload.turnTracker.turnTrackerActive !== undefined) {
              setTurnTrackerActive(Boolean(payload.turnTracker.turnTrackerActive));
            }
            if (payload.turnTracker.turnEntries) {
              setTurnEntries(payload.turnTracker.turnEntries);
            }
            if (payload.turnTracker.activeTurnCharId !== undefined) {
              setActiveTurnCharId(payload.turnTracker.activeTurnCharId);
            }
            if (payload.turnTracker.turnPortraits) {
              setTurnPortraits((prev) => ({
                ...prev,
                ...payload.turnTracker.turnPortraits,
              }));
            }
          }
          if (payload.typing) {
            setTypingUsersMap((prev) => ({
              ...prev,
              [payload.typing.seat]: payload.typing,
            }));
          }
        }
      };
      return () => bc.close();
    } catch {
      // Ignore sandbox BroadcastChannel errors
    }
  }, [roomId, isGm, userRole]);

  const broadcastEvent = useCallback((type, payload) => {
    try {
      channelRef.current?.postMessage({ type, payload });
    } catch {
      // Ignore
    }
  }, []);

  const syncCharacterDoc = useCallback(
    async (charObj) => {
      broadcastEvent('UPSERT_CHAR', charObj);
      if (!db || !roomId) return;
      try {
        await setDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_chars`, charObj.id),
          charObj,
          { merge: true }
        );
      } catch (err) {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 쓰기 오류');
      }
    },
    [broadcastEvent, roomId]
  );

  const syncMessageDoc = useCallback(
    async (msgObj) => {
      broadcastEvent('UPSERT_MSG', msgObj);
      if (!db || !roomId) return;
      try {
        await setDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`, msgObj.id),
          { ...msgObj, updatedAt: serverTimestamp() },
          { merge: true }
        );
      } catch (err) {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 메시지 쓰기 오류');
      }
    },
    [broadcastEvent, roomId]
  );

  const deleteMessageDoc = useCallback(
    async (msgId) => {
      broadcastEvent('DELETE_MSG', msgId);
      if (!db || !roomId) return;
      try {
        await deleteDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`, msgId)
        );
      } catch {
        // Ignore
      }
    },
    [broadcastEvent, roomId]
  );

  const syncHandoutDoc = useCallback(
    async (hoObj, isNewPublic = false) => {
      broadcastEvent('UPSERT_HO', hoObj);
      if (!db || !roomId) return;
      try {
        await setDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_hos`, hoObj.id),
          { ...hoObj, isNewPublic },
          { merge: true }
        );
      } catch {
        // Ignore
      }
    },
    [broadcastEvent, roomId]
  );

  const syncSceneDoc = useCallback(
    async (scObj) => {
      broadcastEvent('UPSERT_SCENE', scObj);
      if (!db || !roomId) return;
      try {
        await setDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_scenes`, scObj.id),
          scObj,
          { merge: true }
        );
      } catch {
        // Ignore
      }
    },
    [broadcastEvent, roomId]
  );

  const syncMetaDoc = useCallback(
    async (subKey, patchObj) => {
      broadcastEvent('META_PATCH', patchObj);
      if (!db || !roomId) return;
      try {
        await setDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_meta`, subKey),
          patchObj,
          { merge: true }
        );
      } catch (err) {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 상태 동기화 오류');
      }
    },
    [broadcastEvent, roomId]
  );

  // Firestore Real-Time Collection Subscriptions
  useEffect(() => {
    if (!db || !roomId) return;
    const baseCol = (suffix) =>
      collection(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_${suffix}`);

    const unsubChars = onSnapshot(
      baseCol('chars'),
      (snap) => {
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        if (snap.empty) return;
        setCharacters((prev) => {
          const next = { ...prev };
          snap.forEach((d) => {
            next[d.id] = d.data();
          });
          return next;
        });
      },
      (err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 캐릭터 구독 오류');
      }
    );

    const unsubMsgs = onSnapshot(
      baseCol('msgs'),
      (snap) => {
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        const remoteMap = new Map();
        snap.forEach((d) => {
          const data = d.data();
          if (data.allowedSeats && !isGm && !data.allowedSeats.includes(userRole)) {
            return;
          }
          remoteMap.set(d.id, data);
        });
        setMessages((prev) => {
          const mergedMap = new Map();
          INITIAL_MESSAGES.forEach((m) => mergedMap.set(m.id, m));
          prev.forEach((m) => mergedMap.set(m.id, m));
          remoteMap.forEach((m, id) => mergedMap.set(id, m));
          const list = Array.from(mergedMap.values());
          list.sort((a, b) => (a.seq || 0) - (b.seq || 0));
          return list;
        });
      },
      (err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 메시지 구독 오류');
      }
    );

    const unsubHos = onSnapshot(baseCol('hos'), (snap) => {
      if (snap.empty) return;
      setHandouts((prev) => {
        const mergedMap = new Map();
        prev.forEach((h) => mergedMap.set(h.id, h));
        snap.forEach((d) => mergedMap.set(d.id, d.data()));
        return Array.from(mergedMap.values());
      });
    });

    const unsubScenes = onSnapshot(baseCol('scenes'), (snap) => {
      if (snap.empty) return;
      setScenes((prev) => {
        const mergedMap = new Map();
        prev.forEach((s) => mergedMap.set(s.id, s));
        snap.forEach((d) => mergedMap.set(d.id, d.data()));
        return Array.from(mergedMap.values());
      });
    });

    const unsubMeta = onSnapshot(baseCol('meta'), (snap) => {
      snap.forEach((d) => {
        const data = d.data();
        if (d.id === 'seats' && data.loggedInSeats) {
          setLoggedInSeats((prev) => ({ ...prev, ...data.loggedInSeats }));
        }
        if (d.id === 'stage') {
          if (data.activeSceneId) setActiveSceneId(data.activeSceneId);
          if (data.roundCount !== undefined) setRoundCount(data.roundCount);
          if (data.channels) setChannels(data.channels);
          if (data.gmPasscode) setGmPasscode(data.gmPasscode);
          if (data.roomTitle) setRoomTitle(data.roomTitle);
          if (data.cutinPresets) setCutinPresets(data.cutinPresets);
          if (data.turnTracker) {
            if (data.turnTracker.turnTrackerActive !== undefined) {
              setTurnTrackerActive(Boolean(data.turnTracker.turnTrackerActive));
            }
            if (data.turnTracker.turnEntries) {
              setTurnEntries(data.turnTracker.turnEntries);
            }
            if (data.turnTracker.activeTurnCharId !== undefined) {
              setActiveTurnCharId(data.turnTracker.activeTurnCharId);
            }
            if (data.turnTracker.turnPortraits) {
              setTurnPortraits((prev) => ({
                ...prev,
                ...data.turnTracker.turnPortraits,
              }));
            }
          }
        }
        if (d.id === 'cutin') {
          if (data.cutinBanner && data.cutinBanner.triggerId) {
            setActiveCutinBanner(data.cutinBanner);
            if (cutinBannerTimerRef.current) clearTimeout(cutinBannerTimerRef.current);
            const dur = Math.max(1, Number(data.cutinBanner.duration) || 4) * 1000;
            cutinBannerTimerRef.current = setTimeout(() => setActiveCutinBanner(null), dur);
          }
          if (
            data.speakerCutin &&
            data.speakerCutin.id &&
            data.speakerCutin.id !== lastSyncedCutinIdRef.current
          ) {
            lastSyncedCutinIdRef.current = data.speakerCutin.id;
            setSpeakerCutin(data.speakerCutin);
          }
        }
        if (
          d.id === 'dice' &&
          data.diceRollEvent &&
          data.diceRollEvent.id &&
          data.diceRollEvent.id !== lastSyncedDiceIdRef.current
        ) {
          lastSyncedDiceIdRef.current = data.diceRollEvent.id;
          setDiceRollEvent(data.diceRollEvent);
        }
        if (d.id === 'bgm' && data.youtubeBgmSync) {
          setActiveYoutubeId(data.youtubeBgmSync.videoId || '');
          setActiveYoutubeTitle(data.youtubeBgmSync.title || '');
          if (data.youtubeBgmSync.loop !== undefined) {
            setBgmLoop(Boolean(data.youtubeBgmSync.loop));
          }
          if (data.youtubeBgmSync.directAudioUrl !== undefined) {
            setDirectAudioUrl(data.youtubeBgmSync.directAudioUrl || '');
          }
          if (data.youtubeBgmSync.startedAt !== undefined) {
            setBgmStartedAt(Number(data.youtubeBgmSync.startedAt) || 0);
          }
        }
      });
    });

    return () => {
      unsubChars();
      unsubMsgs();
      unsubHos();
      unsubScenes();
      unsubMeta();
    };
  }, [roomId, isGm, userRole, syncRetryTick]);

  // Keep seat active character aligned with seat role on initial entry
  useEffect(() => {
    if (!currentUser) return;
    setLoggedInSeats((prev) => ({ ...prev, [currentUser.seat]: true }));
    syncMetaDoc('seats', { loggedInSeats: { [currentUser.seat]: true } });
    const owned = Object.values(characters).find((c) => c.ownerSeat === currentUser.seat);
    if (owned && activeChar?.ownerSeat !== currentUser.seat && currentUser.seat !== 'gm') {
      setActiveCharId(owned.id);
    }
  }, [currentUser]);

  // Typewriter Effect for Bottom Cocofolia-Style Dialogue Box
  useEffect(() => {
    if (!speakerCutin || !speakerCutin.text) {
      setTypedCutinText('');
      setIsTypingCutin(false);
      return;
    }
    const full = speakerCutin.text;
    let idx = 0;
    setTypedCutinText('');
    setIsTypingCutin(true);
    const timer = setInterval(() => {
      idx += 1;
      setTypedCutinText(full.slice(0, idx));
      if (idx >= full.length) {
        clearInterval(timer);
        setIsTypingCutin(false);
      }
    }, 26);
    return () => clearInterval(timer);
  }, [speakerCutin]);

  // Auto-scroll chat feed
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, activeChannelId]);

  // GM Keyboard Shortcuts: Tab for Cinema Focus, Arrow keys for selected token nudge
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (e.key === 'Tab' && isGm) {
        e.preventDefault();
        const next = !cinemaFocusMode;
        setCinemaFocusMode(next);
        setLeftDockOpen(!next);
        setTopHudOpen(!next);
        setBottomDockOpen(!next);
      }
      if (
        selectedTokenId &&
        characters[selectedTokenId] &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const tok = characters[selectedTokenId];
        if (!isGm && tok.ownerSeat !== userRole) return;
        e.preventDefault();
        const step = e.shiftKey ? 25 : 8;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const updated = { ...tok, x: tok.x + dx, y: tok.y + dy };
        setCharacters((prev) => ({ ...prev, [tok.id]: updated }));
        syncCharacterDoc(updated);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGm, cinemaFocusMode, selectedTokenId, characters, userRole, syncCharacterDoc]);

  // GM Scenario Auto-Streamer Interval
  useEffect(() => {
    if (streamStatus !== 'running') return;
    if (streamIndex >= streamQueue.length) {
      setStreamStatus('idle');
      showToast('선택된 시나리오 구간 자동 송출이 완료되었습니다.');
      return;
    }
    const timer = setTimeout(() => {
      const line = streamQueue[streamIndex];
      if (line) {
        const nowStr = new Date().toTimeString().slice(0, 5);
        const msgObj = {
          id: `msg-scn-${Date.now()}-${streamIndex}`,
          seq: Date.now(),
          channelId: activeChannelId,
          senderId: activeChar?.id || 'char-gm',
          senderName: activeChar?.name || '키퍼 (GM)',
          senderColor: activeChar?.color || '#0284c7',
          authorUserId: currentUser?.id,
          text: line,
          time: nowStr,
          isSecret: false,
        };
        setMessages((prev) => [...prev, msgObj]);
        syncMessageDoc(msgObj);
        const cutinPayload = {
          id: `sp-scn-${Date.now()}-${streamIndex}`,
          charId: activeChar?.id || 'char-gm',
          charName: activeChar?.name || '키퍼 (GM)',
          color: activeChar?.color || '#0284c7',
          expression: activeChar?.expression || 'normal',
          showStanding: activeChar?.showCutinStanding !== false,
          text: line,
        };
        lastSyncedCutinIdRef.current = cutinPayload.id;
        setSpeakerCutin(cutinPayload);
        syncMetaDoc('cutin', { speakerCutin: cutinPayload });
      }
      setStreamIndex((i) => i + 1);
    }, Math.max(1, streamIntervalSec) * 1000);
  }, [
    streamStatus,
    streamIndex,
    streamQueue,
    streamIntervalSec,
    activeChannelId,
    activeChar,
    currentUser?.id,
    syncMessageDoc,
    syncMetaDoc,
    showToast,
  ]);

  // Vital Adjustment Helper (with CoC 7e Major Wound Auto-Check)
  const adjustCharacterVital = useCallback(
    (charId, field, delta) => {
      const target = characters[charId];
      if (!target) return;
      const prevCur = target[field]?.cur ?? 0;
      const maxVal = target[field]?.max ?? 99;
      const nextCur = Math.max(0, Math.min(maxVal, prevCur + delta));
      let nextStatuses = [...(target.statuses || [])];

      if (field === 'hp' && delta < 0 && Math.abs(delta) >= Math.ceil(maxVal / 2)) {
        if (!nextStatuses.includes('중상')) {
          nextStatuses.push('중상');
          showToast(`${target.name}이(가) 최대 HP 절반 이상의 피해를 입어 [중상] 상태가 되었습니다!`);
        }
      }

      const updated = {
        ...target,
        [field]: { ...target[field], cur: nextCur },
        statuses: nextStatuses,
      };
      setCharacters((prev) => ({ ...prev, [charId]: updated }));
      syncCharacterDoc(updated);
    },
    [characters, syncCharacterDoc, showToast]
  );

  // Execute Chat Message or CoC 7e Dice / Expression Command
  const executeChatOrCommand = useCallback(
    (rawText) => {
      const trimmed = String(rawText || '').trim();
      if (!trimmed) return;

      const speaker = activeChar || Object.values(characters)[0];
      let cleanText = trimmed;
      let nextExpr = speaker?.expression || 'normal';

      // Check trailing @expression switch (e.g., "대사 @당황" or "@공포")
      const exprMatch = cleanText.match(/(?:^|\s)(@[^\s]+)$/);
      if (exprMatch && speaker) {
        const tag = exprMatch[1];
        const foundExpr = (speaker.expressions || []).find(
          (ex) => ex.label === tag || `@${ex.id}` === tag
        );
        if (foundExpr) {
          nextExpr = foundExpr.id;
          cleanText = cleanText.slice(0, exprMatch.index).trim();
          const updatedSpeaker = { ...speaker, expression: nextExpr };
          setCharacters((prev) => ({ ...prev, [speaker.id]: updatedSpeaker }));
          syncCharacterDoc(updatedSpeaker);
        }
        if (!cleanText) {
          showToast(`${speaker.name}의 표정이 변경되었습니다.`);
          return;
        }
      }

      const charVars = {
        HP: speaker?.hp?.cur ?? 10,
        MP: speaker?.mp?.cur ?? 10,
        SAN: speaker?.san?.cur ?? 50,
        행운: speaker?.luck?.cur ?? 50,
        ...(speaker?.stats || {}),
        ...(speaker?.skills || {}),
      };

      const evalRes = evaluateCocCommand(cleanText, charVars);
      if (evalRes.error) {
        showToast(evalRes.error);
        return;
      }

      const currentChannel = channels.find((c) => c.id === activeChannelId);
      const isWhisperChannel = currentChannel?.type === 'whisper';
      const isSecretRoll = Boolean(isGm && secretDiceMode && evalRes.isDice);
      const allowedSeats = isSecretRoll
        ? ['gm']
        : isWhisperChannel
        ? currentChannel.targetSeats || []
        : null;

      // Trigger 3D Wireframe Dice Physics on Board & Broadcast to All Players (public non-secret rolls)
      if (evalRes.isDice && !isSecretRoll && !isWhisperChannel) {
        const diceEv = {
          id: `dice-${Date.now()}-${Math.random()}`,
          dice: evalRes.visualDice,
        };
        lastSyncedDiceIdRef.current = diceEv.id;
        setDiceRollEvent(diceEv);
        syncMetaDoc('dice', { diceRollEvent: diceEv });
      }

      const nowStr = new Date().toTimeString().slice(0, 5);
      const msgObj = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        seq: Date.now(),
        channelId: activeChannelId,
        senderId: speaker?.id || 'system',
        senderName: speaker?.name || currentUser?.nickname || '탐사자',
        senderColor: speaker?.color || '#0284c7',
        authorUserId: currentUser?.id,
        text: cleanText,
        time: nowStr,
        isSecret: isSecretRoll,
        allowedSeats,
        ...(evalRes.isDice ? { diceResult: evalRes.diceResult } : {}),
      };

      setMessages((prev) => [...prev, msgObj]);
      syncMessageDoc(msgObj);

      // Show & Broadcast Cocofolia-style Standing + Bottom Typewriter Dialogue Box on Main Channel
      if (activeChannelId === 'main' && speaker && !isSecretRoll) {
        const cutinPayload = {
          id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          charId: speaker.id,
          charName: speaker.name,
          color: speaker.color,
          expression: nextExpr,
          showStanding: speaker.showCutinStanding !== false,
          text: cleanText,
        };
        lastSyncedCutinIdRef.current = cutinPayload.id;
        setSpeakerCutin(cutinPayload);
        syncMetaDoc('cutin', { speakerCutin: cutinPayload });
      }

      // Check Cocofolia-style Keyword Triggered Cut-ins (public non-secret)
      if (!isSecretRoll && !isWhisperChannel) {
        const outcomeText = evalRes.diceResult?.outcome || '';
        const matchedCutin = cutinPresets.find((ci) => {
          const trig = (ci.triggerKeyword || '').trim();
          if (!trig) return false;
          return (
            cleanText.toLowerCase().includes(trig.toLowerCase()) ||
            outcomeText.toLowerCase().includes(trig.toLowerCase())
          );
        });
        if (matchedCutin) {
          const bannerPayload = {
            ...matchedCutin,
            triggerId: `ci-trig-${Date.now()}`,
          };
          setActiveCutinBanner(bannerPayload);
          syncMetaDoc('cutin', { cutinBanner: bannerPayload });
          if (cutinBannerTimerRef.current) clearTimeout(cutinBannerTimerRef.current);
          const dur = Math.max(1, Number(bannerPayload.duration) || 4) * 1000;
          cutinBannerTimerRef.current = setTimeout(() => setActiveCutinBanner(null), dur);
        }
      }
    },
    [
      activeChar,
      characters,
      channels,
      activeChannelId,
      isGm,
      secretDiceMode,
      currentUser,
      cutinPresets,
      syncCharacterDoc,
      syncMessageDoc,
      syncMetaDoc,
      showToast,
    ]
  );

  const handleEditMessage = useCallback(
    (msgId, newText) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, text: newText, edited: true } : m))
      );
      const target = messages.find((m) => m.id === msgId);
      if (target) {
        syncMessageDoc({ ...target, text: newText, edited: true });
      }
    },
    [messages, syncMessageDoc]
  );

  const handleDeleteMessage = useCallback(
    (msgId) => {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      deleteMessageDoc(msgId);
    },
    [deleteMessageDoc]
  );

  // Typing indicator broadcast
  const handleChatInputChange = (val) => {
    setChatInput(val);
    setAutocompleteIndex(0);
    if (!currentUser) return;
    broadcastEvent('META_PATCH', {
      typing: {
        seat: userRole,
        name: activeChar?.name || currentUser.nickname,
        channelId: activeChannelId,
        ts: Date.now(),
      },
    });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      broadcastEvent('META_PATCH', {
        typing: {
          seat: userRole,
          name: activeChar?.name || currentUser.nickname,
          channelId: activeChannelId,
          ts: 0,
        },
      });
    }, 2200);
  };

  // Inline Autocomplete Options when typing `/` or `@`
  const inlineAutocompleteOptions = useMemo(() => {
    const trimmed = chatInput.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('/')) {
      const q = trimmed.slice(1).toLowerCase();
      const pool = [
        ...Object.entries(activeChar?.skills || {}).map(([k, v]) => `CC<=${v} ${k}`),
        'SAN 1/1d6 이성 체크',
        'CCV<=65 근접전 vs 45 회피',
        'CCC<=70 듣기 + 60 관찰력',
        '1d100 판정',
        '1d6 피해',
      ];
      return pool.filter((item) => item.toLowerCase().includes(q)).slice(0, 6);
    }
    const atMatch = trimmed.match(/(@[^\s]*)$/);
    if (atMatch && activeChar?.expressions) {
      const q = atMatch[1].toLowerCase();
      const baseText = trimmed.slice(0, atMatch.index).trim();
      return activeChar.expressions
        .filter((ex) => ex.label.toLowerCase().includes(q))
        .map((ex) => (baseText ? `${baseText} ${ex.label}` : ex.label));
    }
    return [];
  }, [chatInput, activeChar]);

  // Parsed Palette Lines for Floating Palette Window
  const parsedPaletteLines = useMemo(() => {
    const vars = {
      HP: activeChar?.hp?.cur ?? 10,
      MP: activeChar?.mp?.cur ?? 10,
      SAN: activeChar?.san?.cur ?? 50,
      행운: activeChar?.luck?.cur ?? 50,
      ...(activeChar?.stats || {}),
      ...(activeChar?.skills || {}),
    };
    const lines = (activeChar?.paletteText || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) =>
        l.replace(/\{([^}]+)\}/g, (_, k) =>
          vars[k.trim()] !== undefined ? String(vars[k.trim()]) : `{${k}}`
        )
      );
    if (!paletteSearch.trim()) return lines;
    const q = paletteSearch.toLowerCase();
    return lines.filter((l) => l.toLowerCase().includes(q));
  }, [activeChar, paletteSearch]);

  // Explorer Characters for Top-Left HUD & Turn Tracker
  const explorerCharacters = useMemo(
    () => Object.values(characters).filter((c) => c.isExplorer !== false),
    [characters]
  );

  // Visible Channels & Messages
  const visibleChannels = useMemo(
    () =>
      channels.filter(
        (ch) =>
          ch.type !== 'whisper' || isGm || (ch.targetSeats || []).includes(userRole)
      ),
    [channels, isGm, userRole]
  );

  const activeMessages = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.channelId === activeChannelId &&
          (!m.allowedSeats || isGm || m.allowedSeats.includes(userRole))
      ),
    [messages, activeChannelId, isGm, userRole]
  );

  const activeTypingUsersInChannel = useMemo(() => {
    const now = Date.now();
    return Object.values(typingUsersMap)
      .filter(
        (t) =>
          t &&
          t.seat !== userRole &&
          t.channelId === activeChannelId &&
          now - (t.ts || 0) < 2500
      )
      .map((t) => t.name);
  }, [typingUsersMap, userRole, activeChannelId]);

  // Visible Handouts based on Role & Filter Tab
  const visibleHandouts = useMemo(() => {
    return handouts.filter((ho) => {
      const canSee =
        isGm || ho.visibility.includes('all') || ho.visibility.includes(userRole);
      if (!canSee) return false;
      if (handoutFilter === 'public') return ho.visibility.includes('all');
      if (handoutFilter === 'secret')
        return !ho.visibility.includes('all') && !ho.visibility.includes('gm');
      if (handoutFilter === 'gm_all') return isGm;
      return !ho.visibility.includes('gm');
    });
  }, [handouts, isGm, userRole, handoutFilter]);

  const activeHandout = useMemo(
    () => handouts.find((h) => h.id === activeHandoutId) || null,
    [handouts, activeHandoutId]
  );

  // Open or Focus 1:1 Direct Whisper Tab with clicked Top-Bar Seat
  const openDirectWhisperWithSeat = (targetSeat) => {
    if (targetSeat === userRole) return;
    const targets = isGm ? [targetSeat] : [userRole, targetSeat].sort();
    const existing = channels.find(
      (c) =>
        c.type === 'whisper' &&
        (c.targetSeats || []).length === targets.length &&
        targets.every((t) => (c.targetSeats || []).includes(t))
    );
    if (existing) {
      setActiveChannelId(existing.id);
      return;
    }
    const created = {
      id: `ch-dm-${Date.now()}`,
      label: `1:1(${targets.map((t) => t.toUpperCase()).join('·')})`,
      type: 'whisper',
      targetSeats: targets,
    };
    const nextChannels = [...channels, created];
    setChannels(nextChannels);
    syncMetaDoc('stage', { channels: nextChannels });
    setActiveChannelId(created.id);
    showToast(`${targetSeat.toUpperCase()} 좌석과의 1:1 귓속말 채널이 열렸습니다.`);
  };

  // Export XSS-Escaped Session Log HTML
  const exportSessionLogHtml = () => {
    const rows = messages
      .filter((m) => !m.allowedSeats || isGm || m.allowedSeats.includes(userRole))
      .map(
        (m) =>
          `<div class="entry"><span class="time">[${escapeHtml(
            m.time
          )}]</span> <strong style="color:${escapeHtml(
            m.senderColor || '#0284c7'
          )}">${escapeHtml(m.senderName)}</strong>: <span>${escapeHtml(m.text)}</span></div>`
      )
      .join('\n');
    const htmlDoc = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${escapeHtml(
      roomTitle
    )} - 세션 로그</title><style>body{font-family:sans-serif;background:#f8fafc;color:#0f172a;padding:24px;line-height:1.6}.entry{padding:8px 12px;margin-bottom:6px;background:#fff;border:1px solid #cbd5e1;border-radius:8px}.time{color:#64748b;font-size:12px}</style></head><body><h2>${escapeHtml(
      roomTitle
    )} (${escapeHtml(roomId)})</h2>${rows}</body></html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomId}_session_log.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('보안 이스케이프 처리된 HTML 로그가 다운로드되었습니다.');
  };

  // Auth Gate Submit
  const handleAuthSubmit = (e) => {
    e.preventDefault();
    setAuthError('');
    const cleanRoom = roomId.trim() || 'arkham-mansion-01';
    const cleanNick = authNickname.trim() || `${authSeat.toUpperCase()} 수사관`;
    if (authSeat === 'gm') {
      const enteredPass = gmPasscodeInput.trim();
      if (enteredPass && enteredPass !== gmPasscode && gmPasscode === 'keeper7') {
        setGmPasscode(enteredPass);
        syncMetaDoc('stage', { gmPasscode: enteredPass });
      } else if (enteredPass !== gmPasscode) {
        setAuthError('GM 마스터 패스코드가 일치하지 않습니다. (기본값: keeper7)');
        return;
      }
    }
    const userSession = {
      id: `user-${authSeat}-${Date.now()}`,
      nickname: cleanNick,
      seat: authSeat,
      roomId: cleanRoom,
    };
    const cachedForRoom = loadRoomCache(cleanRoom);
    if (cachedForRoom && cleanRoom !== roomId) {
      if (cachedForRoom.roomTitle) setRoomTitle(cachedForRoom.roomTitle);
      if (cachedForRoom.scenes) setScenes(cachedForRoom.scenes);
      if (cachedForRoom.activeSceneId) setActiveSceneId(cachedForRoom.activeSceneId);
      if (cachedForRoom.characters) setCharacters(cachedForRoom.characters);
      if (cachedForRoom.channels) setChannels(cachedForRoom.channels);
      if (cachedForRoom.messages) setMessages(cachedForRoom.messages);
      if (cachedForRoom.handouts) setHandouts(cachedForRoom.handouts);
      if (cachedForRoom.roundCount !== undefined) setRoundCount(cachedForRoom.roundCount);
      if (cachedForRoom.verifiedLinks) setVerifiedLinks(cachedForRoom.verifiedLinks);
    }
    setRoomId(cleanRoom);
    setCurrentUser(userSession);
    try {
      localStorage.setItem(SESSION_USER_STORAGE_KEY, JSON.stringify(userSession));
    } catch {
      // Ignore
    }
    const updatedSeats = { ...loggedInSeats, [authSeat]: true };
    setLoggedInSeats(updatedSeats);
    syncMetaDoc('seats', { loggedInSeats: { [authSeat]: true } });
  };

  const handleResetRoomProgress = () => {
    try {
      localStorage.removeItem(`${ROOM_CACHE_PREFIX}${roomId}`);
    } catch {
      // Ignore
    }
    setScenes(INITIAL_SCENES);
    setActiveSceneId('scene-1');
    setCharacters(INITIAL_CHARACTERS);
    setActiveCharId('char-ho1');
    setChannels(INITIAL_CHANNELS);
    setActiveChannelId('main');
    setMessages(INITIAL_MESSAGES);
    setHandouts(INITIAL_HANDOUTS);
    setCutinPresets(INITIAL_CUTIN_PRESETS);
    setRoundCount(1);
    setVerifiedLinks([
      {
        id: 'cv-1',
        clueAId: 'ho-public-1',
        clueBId: 'ho-secret-2',
        summary: '1924년 지하실의 붉은 왁스 석판 ↔ 변사체 혈액 속 검은 결정체 반응 일치',
      },
    ]);
    setPersonalClueMemos({});
    setResetConfirmOpen(false);
    showToast('현재 방의 진행 데이터가 초기 상태로 리셋되었습니다.');
  };

  // Custom UI Skin Background Helper
  const getCustomBgStyle = useCallback(
    (imgUrl, dimAlpha = 0.86) => {
      if (!imgUrl) return undefined;
      return {
        backgroundImage: `linear-gradient(rgba(255,255,255,${dimAlpha}), rgba(241,245,249,${Math.min(
          0.97,
          dimAlpha + 0.05
        )})), url(${imgUrl})`,
        backgroundSize: personalUiTheme.bgFitMode || 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: personalUiTheme.bgFitMode === 'repeat' ? 'repeat' : 'no-repeat',
      };
    },
    [personalUiTheme.bgFitMode]
  );

  // Built-in Web Audio SF Investigation Ambient Synth (Fallback if YouTube embed is restricted)
  const toggleSynthBgm = useCallback(() => {
    if (synthBgmActive) {
      if (synthAudioCtxRef.current) {
        try {
          synthAudioCtxRef.current.close();
        } catch {
          // Ignore
        }
        synthAudioCtxRef.current = null;
      }
      setSynthBgmActive(false);
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.06;
      master.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = 110;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 164.81;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      master.gain.value = (bgmVolume / 100) * 0.09;
      synthGainRef.current = master;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(master);
      osc1.start();
      osc2.start();
      synthAudioCtxRef.current = ctx;
      setSynthBgmActive(true);
      setActiveYoutubeId('');
      setDirectAudioUrl('');
      setActiveYoutubeTitle('SF 수사 앰비언트 (내장 신스)');
    } catch {
      showToast('브라우저 오디오 컨텍스트를 시작할 수 없습니다.');
    }
  }, [synthBgmActive, bgmVolume, showToast]);

  // Apply BGM Volume across YouTube iframe postMessage, <audio>, and Web Audio Synth
  useEffect(() => {
    if (directAudioRef.current) {
      directAudioRef.current.volume = Math.max(0, Math.min(1, bgmVolume / 100));
    }
    if (synthGainRef.current) {
      synthGainRef.current.gain.value = (bgmVolume / 100) * 0.09;
    }
    if (youtubeIframeRef.current?.contentWindow) {
      try {
        youtubeIframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setVolume',
            args: [bgmVolume],
          }),
          '*'
        );
      } catch {
        // Ignore cross-origin postMessage errors
      }
    }
  }, [bgmVolume, activeYoutubeId, directAudioUrl]);

  useEffect(() => {
    return () => {
      if (synthAudioCtxRef.current) {
        try {
          synthAudioCtxRef.current.close();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  // Safe YouTube embed URL avoiding Error 153 with dynamic loop toggle
  const safeYoutubeEmbedSrc = useMemo(() => {
    if (!activeYoutubeId) return '';
    const params = new URLSearchParams({
      autoplay: '1',
      loop: bgmLoop ? '1' : '0',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      enablejsapi: '1',
    });
    if (bgmLoop) {
      params.set('playlist', activeYoutubeId);
    }
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin.startsWith('http')
    ) {
      params.set('origin', window.location.origin);
    }
    return `https://www.youtube.com/embed/${activeYoutubeId}?${params.toString()}`;
  }, [activeYoutubeId, bgmLoop]);

  /* ==========================================================================
     SEAT & SESSION ENTRY GATE SCREEN
     ========================================================================== */
  if (!currentUser) {
    return (
      <div className="min-h-screen w-screen bg-[#e9eef5] text-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-300 rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-sky-700 via-sky-600 to-blue-700 px-6 py-5 text-white relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 relative z-10">
              <div className="flex items-center gap-2 font-black text-base tracking-tight">
                <Crown className="w-5 h-5 text-sky-200" />
                <span>아컴 테이블탑 // CoC 7e VTT</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-mono font-extrabold">
                {db ? 'SYNC: ONLINE' : 'LOCAL MODE'}
              </span>
            </div>
            <p className="mt-1 text-xs text-sky-100 relative z-10">
              {roomTitle} — 동일 방 코드로 4인 실시간 수사 및 교차 검증을 진행합니다.
            </p>
            <div className="mt-2 flex items-center gap-1 opacity-75">
              <span className="w-2.5 h-2.5 rounded-r-full bg-white" />
              <span className="w-2.5 h-2.5 rounded-r-full bg-white" />
              <span className="w-2.5 h-2.5 rounded-r-full bg-white" />
              <span className="w-2.5 h-2.5 rounded-r-full bg-white" />
              <span className="ml-2 text-[9px] font-mono tracking-widest uppercase">
                INVESTIGATION TERMINAL
              </span>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="p-6 space-y-3.5 text-xs">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                세션 방 코드 (4인 공유 코드)
              </label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="예: arkham-mansion-01"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono font-bold text-sky-700 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                수사관 / 플레이어 닉네임
              </label>
              <input
                type="text"
                value={authNickname}
                onChange={(e) => setAuthNickname(e.target.value)}
                placeholder="예: 아컴수사관"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                입장 좌석 선택 (입장 시 상단 바 로그인 불 점등)
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {SEAT_OPTIONS.map((seat) => {
                  const selected = authSeat === seat.id;
                  const isOnline = Boolean(loggedInSeats[seat.id]);
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      onClick={() => setAuthSeat(seat.id)}
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between transition ${
                        selected
                          ? 'bg-sky-50 border-sky-500 text-sky-950 font-extrabold shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-sky-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          style={{ backgroundColor: seat.color }}
                          className="w-2.5 h-2.5 rounded-full"
                        />
                        <span>{seat.label}</span>
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                          isOnline
                            ? 'bg-sky-600 text-white font-bold shadow-xs'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {isOnline ? '● 접속중' : '○ 대기'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {authSeat === 'gm' && (
              <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-300 space-y-1">
                <label className="block text-[11px] font-extrabold text-sky-800">
                  GM 마스터 패스코드 (권한 탈취 방지)
                </label>
                <input
                  type="password"
                  value={gmPasscodeInput}
                  onChange={(e) => setGmPasscodeInput(e.target.value)}
                  placeholder="기본 방 패스코드: keeper7 (새 방 코드는 첫 GM이 지정)"
                  className="w-full bg-white border border-sky-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            {authError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-400 text-rose-700 text-[11px] font-bold">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs shadow-md transition tracking-wide"
            >
              수사 세션 입장하기 ▶
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     MAIN 3-DOCK COCKPIT VIRTUAL TABLETOP INTERFACE (SF INVESTIGATION THEME)
     ========================================================================== */
  return (
    <div className="h-screen w-screen overflow-hidden bg-[#e9eef5] text-slate-900 flex flex-col select-none">
      {/* ======================================================================
          TOP GLOBAL NAVIGATION BAR (WHITE + SKY-BLUE + COOL-GREY)
          ====================================================================== */}
      <header
        onMouseEnter={() => {
          if (uiEditMode) setHoveredUiSpecKey('topBarBg');
        }}
        onMouseLeave={() => {
          if (uiEditMode) setHoveredUiSpecKey((prev) => (prev === 'topBarBg' ? null : prev));
        }}
        onClick={(e) => {
          if (uiEditMode && !e.target.closest('button, select')) {
            setEditingUiSlot('topBarBg');
          }
        }}
        style={getCustomBgStyle(personalUiTheme.topBarBg, 0.85)}
        className={`h-12 shrink-0 bg-white/95 border-b border-slate-300 px-3 flex items-center justify-between gap-2 z-40 relative shadow-xs ${
          uiEditMode
            ? 'ring-2 ring-inset ring-sky-500 cursor-pointer hover:ring-blue-600'
            : ''
        }`}
      >
        {uiEditMode && (
          <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-0.5 px-2 py-0.2 rounded-b bg-sky-600 text-white font-extrabold text-[10px] shadow z-50">
            클릭하여 상단 바 스킨 변경 ({UI_SKIN_SPECS.topBarBg.size})
          </span>
        )}

        {/* Left: Room Title, Sync Telemetry Badge & Glowing 5-Seat Lights */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm text-slate-900 truncate">
            <span className="w-2.5 h-5 rounded-r-full bg-sky-600 shrink-0" />
            <span className="truncate">{roomTitle}</span>
          </div>

          <span
            title={
              firestoreSyncStatus === 'connected'
                ? `Firebase 실시간 동기화 정상 연결됨 (방 코드: ${roomId})`
                : firestoreSyncStatus === 'error'
                ? `동기화 오류: ${firestoreErrorMsg}`
                : `로컬 모드 (index.html에 Firebase 설정이 연결되지 않음)`
            }
            onClick={() => {
              if (firestoreSyncStatus === 'no-config') {
                showToast(
                  'index.html에 window.__firebase_config 키를 넣고 git push 하면 실시간 동기화됩니다.'
                );
              } else if (firestoreSyncStatus === 'error') {
                setSyncRetryTick((t) => t + 1);
                showToast(`Firebase 재연결 시도 중... (${firestoreErrorMsg})`);
              } else {
                showToast(`실시간 동기화 정상 작동 중 (방 코드: ${roomId})`);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-[10px] font-mono font-extrabold cursor-pointer shrink-0 ${
              firestoreSyncStatus === 'connected'
                ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                : firestoreSyncStatus === 'error'
                ? 'bg-rose-50 border-rose-400 text-rose-700'
                : 'bg-amber-50 border-amber-400 text-amber-800'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                firestoreSyncStatus === 'connected'
                  ? 'bg-emerald-500 animate-pulse'
                  : firestoreSyncStatus === 'error'
                  ? 'bg-rose-500'
                  : 'bg-amber-500'
              }`}
            />
            <span>
              {firestoreSyncStatus === 'connected'
                ? `실시간 ON · ${roomId}`
                : firestoreSyncStatus === 'error'
                ? '동기화 오류 (클릭)'
                : `로컬모드 · ${roomId}`}
            </span>
          </span>

          <div className="hidden md:flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-300">
            {['gm', 'ho1', 'ho2', 'ho3', 'ho4'].map((seatKey) => {
              const online = Boolean(loggedInSeats[seatKey]);
              const isMe = userRole === seatKey;
              return (
                <button
                  key={seatKey}
                  type="button"
                  onClick={() => openDirectWhisperWithSeat(seatKey)}
                  title={`${seatKey.toUpperCase()} (${
                    isMe ? '내 좌석' : '클릭하여 1:1 귓말 방 열기'
                  })`}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 transition ${
                    online
                      ? 'bg-sky-600 text-white border border-sky-700 shadow-[0_0_8px_rgba(2,132,199,0.45)]'
                      : 'bg-white text-slate-400 border border-slate-200'
                  } ${isMe ? 'ring-2 ring-blue-400' : 'hover:border-sky-400'}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      online ? 'bg-cyan-200 shadow-[0_0_6px_#bae6fd]' : 'bg-slate-300'
                    }`}
                  />
                  <span>{seatKey.toUpperCase()}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Scenario, Cinema Focus, Log Viewer, Personal Vault, UI Edit, BGM, Export, Logout */}
        <div className="flex items-center gap-1.5">
          {isGm && (
            <>
              <button
                type="button"
                onClick={() => setScenarioWindowOpen((v) => !v)}
                title="GM 전용 시나리오 연동(구글 문서/PDF) 및 자동 채팅 송출"
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                  scenarioWindowOpen || streamStatus === 'running'
                    ? 'bg-sky-600 text-white border-sky-700 shadow'
                    : 'bg-slate-100 hover:bg-sky-50 text-sky-700 border-slate-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {streamStatus === 'running' ? '송출중...' : '시나리오'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !cinemaFocusMode;
                  setCinemaFocusMode(next);
                  setLeftDockOpen(!next);
                  setTopHudOpen(!next);
                  setBottomDockOpen(!next);
                }}
                title="GM 전용 연출 집중 모드 (단축키: Tab)"
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                  cinemaFocusMode
                    ? 'bg-blue-600 text-white border-blue-700 shadow'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
                }`}
              >
                {cinemaFocusMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">연출 집중</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setLogViewerOpen((v) => !v)}
            title="이전 역극 로그 내부 뷰어 창 (검색 · 채널 필터 · 파일 업로드)"
            className={`px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 ${
              logViewerOpen
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-slate-100 hover:bg-sky-50 border-slate-300 text-slate-700'
            }`}
          >
            <ScrollIcon className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden lg:inline">로그 뷰어</span>
          </button>

          <button
            type="button"
            onClick={() => setBgmPopoverOpen((v) => !v)}
            title="유튜브 & 오디오 BGM 플레이어 (창을 닫아도 음악 유지)"
            className={`px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 ${
              activeYoutubeId || directAudioUrl || synthBgmActive
                ? 'bg-sky-600 border-sky-700 text-white shadow'
                : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-sky-50'
            }`}
          >
            {activeYoutubeId || directAudioUrl || synthBgmActive ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span className="hidden xl:inline max-w-[120px] truncate">
              {activeYoutubeTitle || 'BGM 플레이어'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAssetVaultModalOpen(true)}
            title="개인 전용 이미지 데이터 보관함 (비공유)"
            className="px-2 py-1 rounded-md bg-slate-100 hover:bg-sky-50 border border-slate-300 text-[11px] font-bold text-slate-700 flex items-center gap-1"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden lg:inline">개인 이미지함</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setUiEditMode((v) => {
                const next = !v;
                if (!next) {
                  setEditingUiSlot(null);
                  setHoveredUiSpecKey(null);
                }
                return next;
              });
            }}
            title="UI 디자인 직접 클릭 편집 모드 토글"
            className={`px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 transition ${
              uiEditMode
                ? 'bg-sky-600 text-white border-sky-700 font-extrabold shadow'
                : 'bg-slate-100 hover:bg-sky-50 border-slate-300 text-sky-700'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{uiEditMode ? 'UI 편집 종료' : 'UI 디자인'}</span>
          </button>

          <button
            type="button"
            onClick={exportSessionLogHtml}
            title="XSS 이스케이프 보안 적용 세션 채팅 로그 HTML 다운로드"
            className="p-1.5 rounded-md bg-slate-100 hover:bg-sky-50 border border-slate-300 text-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {isGm && (
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              title="현재 방 데이터 초기화 (F5 저장 데이터 리셋)"
              className="px-2 py-1 rounded-md bg-slate-100 hover:bg-amber-50 border border-slate-300 text-[11px] font-bold text-slate-700"
            >
              초기화
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const leavingRole = userRole;
              try {
                localStorage.removeItem(SESSION_USER_STORAGE_KEY);
              } catch {
                // Ignore
              }
              const updatedSeats = { ...loggedInSeats, [leavingRole]: false };
              setLoggedInSeats(updatedSeats);
              syncMetaDoc('seats', { loggedInSeats: { [leavingRole]: false } });
              setCurrentUser(null);
            }}
            title="로그아웃"
            className="px-2 py-1 rounded-md bg-slate-100 hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-[11px] font-bold text-slate-800 flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-500" />
            <span>{currentUser.nickname}</span>
          </button>
        </div>
      </header>

      {/* ======================================================================
          MAIN WORKSPACE
          ====================================================================== */}
      <div className="flex-1 relative flex overflow-hidden">
        {/* --------------------------------------------------------------------
            CENTER TABLETOP STAGE (SF BLUEPRINT WHITE/GREY + BLURRED BG + SHARP FG)
            -------------------------------------------------------------------- */}
        <main
          onWheel={(e) => {
            if (e.target.closest('.no-board-zoom, aside')) return;
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            setBoardZoom((z) => Math.max(0.55, Math.min(1.8, Number((z + delta).toFixed(2)))));
          }}
          onPointerDown={(e) => {
            if (
              e.target.closest(
                'button, input, select, textarea, .token-item, .floating-win, aside, .no-board-zoom'
              )
            ) {
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();

            if (rulerMode || e.shiftKey) {
              const sx = (e.clientX - rect.left - boardPan.x) / boardZoom;
              const sy = (e.clientY - rect.top - boardPan.y) / boardZoom;
              setRulerLine({ x1: sx, y1: sy, x2: sx, y2: sy });
              const onMove = (mv) => {
                const cx = (mv.clientX - rect.left - boardPan.x) / boardZoom;
                const cy = (mv.clientY - rect.top - boardPan.y) / boardZoom;
                setRulerLine({ x1: sx, y1: sy, x2: cx, y2: cy });
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
              return;
            }

            if (pingMode || e.altKey) {
              const ping = {
                id: `ping-${Date.now()}`,
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                color: activeChar?.color || '#0284c7',
              };
              setBoardPings((prev) => [...prev, ping]);
              setTimeout(() => {
                setBoardPings((prev) => prev.filter((p) => p.id !== ping.id));
              }, 1600);
              return;
            }
            setSelectedTokenId(null);
            setHudPopoverCharId(null);
            setRulerLine(null);
            const startX = e.clientX;
            const startY = e.clientY;
            const origPan = { ...boardPan };
            const onMove = (mv) => {
              setBoardPan({
                x: origPan.x + (mv.clientX - startX),
                y: origPan.y + (mv.clientY - startY),
              });
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
          style={{ backgroundColor: activeScene?.tint || '#e9eef5' }}
          className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
        >
          {/* BLURRED AMBIENT SCENE BACKGROUND LAYER */}
          {(personalSceneMaps[activeSceneId] || activeScene?.bgImage) && (
            <div
              style={{
                backgroundImage: `url(${
                  personalSceneMaps[activeSceneId] || activeScene.bgImage
                })`,
                opacity: activeScene?.bgOpacity ?? 0.45,
                filter: `blur(${activeScene?.bgBlur ?? 6}px)`,
              }}
              className="pointer-events-none absolute -inset-6 bg-cover bg-center transition-all duration-300"
            />
          )}

          {/* HONKAI: STAR RAIL STYLE ACTION ORDER TURN TRACKER HUD (VISIBLE TO ALL WHEN GM ENABLES) */}
          {turnTrackerActive && topHudOpen && (
            <div
              style={{
                left: leftDockOpen ? `${leftDockWidth + 12}px` : '16px',
              }}
              className="no-board-zoom absolute top-3 z-30 w-44 flex flex-col gap-1.5 transition-all duration-200"
            >
              <div className="px-2.5 py-1 rounded-md bg-slate-900/90 border border-sky-400/70 text-white flex items-center justify-between shadow-md">
                <span className="text-[10px] font-mono font-black tracking-wider text-sky-300">
                  ACTION ORDER · {roundCount}R
                </span>
                {isGm && (
                  <button
                    type="button"
                    onClick={() => setTurnTrackerOpen((v) => !v)}
                    title="GM 턴 설정 열기"
                    className="text-[10px] font-bold text-sky-200 hover:text-white underline"
                  >
                    설정
                  </button>
                )}
              </div>

              {(() => {
                const orderedTurns = [...turnEntries].sort(
                  (a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0)
                );
                const activeIdx = orderedTurns.findIndex(
                  (t) => t.id === activeTurnCharId || t.charId === activeTurnCharId
                );
                const rotatedTurns =
                  activeIdx >= 0
                    ? [
                        ...orderedTurns.slice(activeIdx),
                        ...orderedTurns.slice(0, activeIdx),
                      ]
                    : orderedTurns;

                return rotatedTurns.map((entry, idx) => {
                  const isNow = idx === 0;
                  const linkedChar = characters[entry.charId];
                  const portraitSrc =
                    turnPortraits[entry.id] ||
                    turnPortraits[entry.charId] ||
                    personalStandings?.[entry.charId]?.[
                      linkedChar?.expression || 'normal'
                    ] ||
                    '';
                  const accent = entry.color || linkedChar?.color || '#0284c7';

                  return (
                    <div
                      key={entry.id}
                      onClick={() => {
                        if (!isGm) return;
                        setActiveTurnCharId(entry.id);
                        syncMetaDoc('stage', {
                          turnTracker: { activeTurnCharId: entry.id },
                        });
                      }}
                      style={{
                        borderLeftColor: accent,
                      }}
                      className={`relative rounded-r-lg border-l-4 overflow-hidden transition-all shadow-md ${
                        isNow
                          ? 'h-16 bg-gradient-to-r from-slate-900 via-slate-800 to-sky-950 border-y border-r border-sky-400 text-white scale-[1.03] origin-left'
                          : 'h-11 bg-white/95 border-y border-r border-slate-300 text-slate-900 opacity-95 hover:opacity-100'
                      } ${isGm ? 'cursor-pointer' : ''}`}
                    >
                      {portraitSrc && (
                        <img
                          src={portraitSrc}
                          alt={entry.name}
                          className={`absolute inset-y-0 left-0 object-cover object-top pointer-events-none ${
                            isNow ? 'w-20 h-full opacity-95' : 'w-14 h-full opacity-90'
                          }`}
                        />
                      )}
                      <div
                        className={`relative z-10 h-full flex items-center justify-between pr-2.5 ${
                          portraitSrc
                            ? isNow
                              ? 'pl-20 bg-gradient-to-r from-transparent via-slate-900/75 to-slate-900/95'
                              : 'pl-14 bg-gradient-to-r from-transparent via-white/85 to-white/95'
                            : 'pl-2.5'
                        }`}
                      >
                        <div className="min-w-0">
                          {isNow && (
                            <div className="text-[9px] font-mono font-extrabold text-sky-300 tracking-wider">
                              ▶ NOW TURN
                            </div>
                          )}
                          <div
                            className={`truncate font-extrabold ${
                              isNow ? 'text-xs text-white' : 'text-[11px] text-slate-900'
                            }`}
                          >
                            {entry.name}
                          </div>
                        </div>

                        <div className="flex flex-col items-end shrink-0 ml-1">
                          <span
                            className={`px-1.5 py-0.2 rounded font-mono font-black text-[10px] ${
                              isNow
                                ? 'bg-sky-500 text-white'
                                : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {entry.dex}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}

              {isGm && turnEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const orderedTurns = [...turnEntries].sort(
                      (a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0)
                    );
                    const curIdx = orderedTurns.findIndex(
                      (t) => t.id === activeTurnCharId || t.charId === activeTurnCharId
                    );
                    const nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % orderedTurns.length;
                    const nextEntry = orderedTurns[nextIdx];
                    const wrappedRound = curIdx >= 0 && nextIdx === 0 ? roundCount + 1 : roundCount;
                    setActiveTurnCharId(nextEntry.id);
                    if (wrappedRound !== roundCount) {
                      setRoundCount(wrappedRound);
                    }
                    syncMetaDoc('stage', {
                      roundCount: wrappedRound,
                      turnTracker: {
                        activeTurnCharId: nextEntry.id,
                      },
                    });
                  }}
                  className="w-full py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px] shadow-md transition"
                >
                  ▶ 다음 턴 넘기기
                </button>
              )}
            </div>
          )}

          {/* TOP-LEFT COMPACT CHARACTER HUD (WHITE + SKY-BLUE + COOL-GREY) */}
          <div
            style={{
              left: leftDockOpen
                ? `${leftDockWidth + (turnTrackerActive ? 196 : 12)}px`
                : turnTrackerActive
                ? '200px'
                : '16px',
              transform: topHudOpen ? 'translateY(0)' : 'translateY(-130%)',
            }}
            className="no-board-zoom absolute top-3 z-30 flex flex-col gap-2 transition-all duration-200"
          >
            {explorerCharacters.map((ch) => {
              const portraitUrl = personalStandings?.[ch.id]?.[ch.expression || 'normal'] || '';
              const canEdit = isGm || ch.ownerSeat === userRole;
              const isPopoverOpen = hudPopoverCharId === ch.id;

              const statCells = [
                {
                  key: 'hp',
                  label: 'HP',
                  cur: ch.hp.cur,
                  max: ch.hp.max,
                  reduced: ch.hp.cur < ch.hp.max,
                },
                {
                  key: 'san',
                  label: 'SAN',
                  cur: ch.san.cur,
                  max: ch.san.max,
                  reduced: ch.san.cur < ch.san.max,
                },
                {
                  key: 'mp',
                  label: 'MP',
                  cur: ch.mp.cur,
                  max: ch.mp.max,
                  reduced: ch.mp.cur < ch.mp.max,
                },
                {
                  key: 'luck',
                  label: '행운',
                  cur: ch.luck.cur,
                  max: ch.luck.max,
                  reduced: ch.luck.cur < 50,
                },
              ];

              return (
                <div key={ch.id} className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (canEdit) setHudPopoverCharId(isPopoverOpen ? null : ch.id);
                    }}
                    title={`${ch.name} (클릭하여 수치 및 상태 이상 조절)`}
                    className="relative w-11 h-11 rounded-md bg-white/95 border border-slate-300 flex items-center justify-center shrink-0 shadow-sm hover:border-sky-500 transition"
                  >
                    {portraitUrl ? (
                      <img
                        src={portraitUrl}
                        alt={ch.name}
                        className="w-full h-full object-cover rounded-md"
                      />
                    ) : (
                      <span style={{ color: ch.color }} className="font-black text-sm">
                        {ch.name.slice(0, 1)}
                      </span>
                    )}
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-sky-600 text-white font-extrabold text-[10px] flex items-center justify-center shadow border border-white">
                      {Math.floor((ch.stats?.DEX || 50) / 5)}
                    </span>
                  </button>

                  <div className="space-y-1">
                    <div className="grid grid-cols-2 gap-1">
                      {statCells.map((sc) => {
                        const ratio =
                          sc.max > 0 ? Math.max(0, Math.min(100, (sc.cur / sc.max) * 100)) : 0;
                        return (
                          <button
                            key={sc.key}
                            type="button"
                            onClick={() => {
                              if (canEdit) setHudPopoverCharId(isPopoverOpen ? null : ch.id);
                            }}
                            className="w-24 h-5 rounded-sm bg-slate-200/95 border border-slate-300 relative overflow-hidden flex items-center justify-between px-1.5 text-[10px] font-extrabold shadow-xs"
                          >
                            <div
                              style={{ width: `${ratio}%` }}
                              className="absolute inset-y-0 left-0 bg-white transition-all"
                            />
                            <span className="relative z-10 text-slate-800">{sc.label}</span>
                            <span className="relative z-10 font-mono text-slate-900">
                              <span className={sc.reduced ? 'text-rose-600' : 'text-sky-700'}>
                                {sc.cur}
                              </span>
                              /{sc.max}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {(ch.statuses || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {ch.statuses.map((st) => (
                          <span
                            key={st}
                            className="px-1.5 py-0.2 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[9px] font-extrabold"
                          >
                            {st}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {isPopoverOpen && canEdit && (
                    <div className="no-board-zoom absolute left-0 top-12 z-40 w-64 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl p-3 shadow-2xl space-y-2 text-xs text-slate-900">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <span className="font-extrabold text-sky-700">{ch.name} 수치 · 상태 조절</span>
                        <button
                          type="button"
                          onClick={() => setHudPopoverCharId(null)}
                          className="text-slate-400 hover:text-slate-900"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {[
                        { key: 'hp', label: '체력 (HP)', obj: ch.hp },
                        { key: 'san', label: '이성 (SAN)', obj: ch.san },
                        { key: 'mp', label: '마력 (MP)', obj: ch.mp },
                        { key: 'luck', label: '행운 (LUCK)', obj: ch.luck },
                      ].map((row) => (
                        <div key={row.key} className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-700">{row.label}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => adjustCharacterVital(ch.id, row.key, -5)}
                              className="px-1.5 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 text-[10px] font-bold"
                            >
                              -5
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustCharacterVital(ch.id, row.key, -1)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-bold"
                            >
                              -1
                            </button>
                            <span className="w-11 text-center font-mono font-bold text-slate-900 text-[11px]">
                              {row.obj.cur}/{row.obj.max}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustCharacterVital(ch.id, row.key, 1)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-bold"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustCharacterVital(ch.id, row.key, 5)}
                              className="px-1.5 py-0.5 rounded bg-sky-100 hover:bg-sky-200 text-sky-700 text-[10px] font-bold"
                            >
                              +5
                            </button>
                          </div>
                        </div>
                      ))}

                      <div className="pt-1.5 border-t border-slate-200 flex flex-wrap gap-1">
                        {['중상', '일시적 광기', '불확정적 광기', '기절'].map((cond) => {
                          const hasCond = (ch.statuses || []).includes(cond);
                          return (
                            <button
                              key={cond}
                              type="button"
                              onClick={() => {
                                const nextSt = hasCond
                                  ? (ch.statuses || []).filter((s) => s !== cond)
                                  : [...(ch.statuses || []), cond];
                                const updated = { ...ch, statuses: nextSt };
                                setCharacters((prev) => ({ ...prev, [ch.id]: updated }));
                                syncCharacterDoc(updated);
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                hasCond
                                  ? 'bg-rose-600 border-rose-500 text-white'
                                  : 'bg-slate-100 border-slate-300 text-slate-600'
                              }`}
                            >
                              {cond}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 2D STAGE LAYER (TACTICAL GRID + CRISP SHARP FOREGROUND + TOKENS + RULER) */}
          <div
            style={{
              transform: `translate(${boardPan.x}px, ${boardPan.y}px) scale(${boardZoom})`,
              transformOrigin: 'center center',
            }}
            className="w-full h-full relative"
          >
            {showTacticalGrid && (
              <div
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(2,132,199,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(2,132,199,0.18) 1px, transparent 1px)',
                  backgroundSize: '50px 50px',
                }}
                className="pointer-events-none absolute -inset-[1200px]"
              />
            )}

            {/* SHARP CRISP FOREGROUND BOARD LAYER (전경은 흐림 없이 선명하게 표시) */}
            {activeScene?.fgImage && (
              <div
                style={{
                  left: '260px',
                  top: '80px',
                  width: `${activeScene?.fgWidth || 960}px`,
                  height: `${activeScene?.fgHeight || 620}px`,
                  backgroundImage: `url(${activeScene.fgImage})`,
                  backgroundSize: 'contain',
                  backgroundPosition: 'center',
                  backgroundRepeat: 'no-repeat',
                  opacity: activeScene?.fgOpacity ?? 1,
                }}
                className="pointer-events-none absolute rounded-lg transition-all duration-200"
              />
            )}

            {/* Character & NPC Tokens */}
            {Object.values(characters).map((ch) => {
              const canDrag = isGm || ch.ownerSeat === userRole;
              const isSelected = selectedTokenId === ch.id;
              const isHovered = hoveredTokenId === ch.id;
              const isDraggingThis = draggingTokenId === ch.id;
              const isCurrentTurn = activeTurnCharId === ch.id;
              const showAura = isSelected || isHovered || isCurrentTurn;
              const auraColor = ch.color || '#0284c7';
              const hpPct =
                ch.hp?.max > 0 ? Math.max(0, Math.min(100, (ch.hp.cur / ch.hp.max) * 100)) : 100;

              return (
                <div
                  key={ch.id}
                  style={{
                    left: `${ch.x}px`,
                    top: `${ch.y}px`,
                    transform: `scale(${ch.scale || 1})`,
                    transition: isDraggingThis
                      ? 'none'
                      : 'left 0.36s cubic-bezier(0.22, 1, 0.36, 1), top 0.36s cubic-bezier(0.22, 1, 0.36, 1), transform 0.25s ease',
                  }}
                  onMouseEnter={() => setHoveredTokenId(ch.id)}
                  onMouseLeave={() =>
                    setHoveredTokenId((prev) => (prev === ch.id ? null : prev))
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedTokenId(ch.id);
                    if (!canDrag) {
                      showToast('본인 소유 탐사자 토큰만 이동할 수 있습니다.');
                      return;
                    }
                    setDraggingTokenId(ch.id);
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const origX = ch.x;
                    const origY = ch.y;
                    const onMove = (mv) => {
                      const nx = Math.round(origX + (mv.clientX - startX) / boardZoom);
                      const ny = Math.round(origY + (mv.clientY - startY) / boardZoom);
                      const liveTok = { ...ch, x: nx, y: ny };
                      setCharacters((prev) => ({
                        ...prev,
                        [ch.id]: liveTok,
                      }));
                      const now = Date.now();
                      if (now - lastDragSyncTsRef.current > 90) {
                        lastDragSyncTsRef.current = now;
                        syncCharacterDoc(liveTok);
                      }
                    };
                    const onUp = (upEv) => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                      setDraggingTokenId(null);
                      const finalX = Math.round(origX + (upEv.clientX - startX) / boardZoom);
                      const finalY = Math.round(origY + (upEv.clientY - startY) / boardZoom);
                      const updatedTok = { ...ch, x: finalX, y: finalY };
                      setCharacters((prev) => ({ ...prev, [ch.id]: updatedTok }));
                      syncCharacterDoc(updatedTok);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className={`token-item absolute flex flex-col items-center group ${
                    canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed'
                  }`}
                >
                  {isCurrentTurn && (
                    <span className="mb-0.5 px-1.5 py-0.2 rounded bg-sky-600 text-white font-extrabold text-[9px] shadow">
                      ▶ 현재 턴
                    </span>
                  )}

                  <div className="relative flex items-center justify-center">
                    <div
                      style={{
                        opacity: isSelected ? 0.34 : isHovered ? 0.2 : 0,
                        background: `radial-gradient(circle at 50% 50%, ${auraColor}44 0%, transparent 64%)`,
                      }}
                      className="pointer-events-none absolute -inset-2 rounded-full blur-sm transition-opacity duration-200"
                    />

                    <div
                      style={{
                        filter: isSelected
                          ? `drop-shadow(0 0 3px ${auraColor}cc) drop-shadow(0 0 8px ${auraColor}55)`
                          : isHovered
                          ? `drop-shadow(0 0 2px ${auraColor}99) drop-shadow(0 0 6px ${auraColor}38)`
                          : 'none',
                      }}
                      className="relative z-10 transition-all duration-200"
                    >
                      <CharacterStandingArt char={ch} personalStandings={personalStandings} />
                    </div>
                  </div>

                  {/* Token Nameplate & Mini HP Bar */}
                  <div
                    style={{
                      boxShadow: showAura ? `0 0 10px ${auraColor}55` : undefined,
                      borderColor: showAura ? auraColor : undefined,
                    }}
                    className="relative z-10 mt-0.5 px-2.5 py-0.5 rounded-full bg-white/95 border border-slate-300 text-[11px] font-extrabold flex flex-col items-center gap-0.5 shadow-sm transition-all"
                  >
                    <div className="flex items-center gap-1">
                      <span
                        style={{ backgroundColor: auraColor }}
                        className="w-2 h-2 rounded-full"
                      />
                      <span className="text-slate-900">{ch.name}</span>
                    </div>
                    <div className="w-16 h-1 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${hpPct}%` }}
                        className={`h-full transition-all ${
                          hpPct <= 50 ? 'bg-rose-500' : 'bg-sky-500'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Tactical Distance Ruler SVG */}
            {rulerLine && (() => {
              const distPx = Math.hypot(
                rulerLine.x2 - rulerLine.x1,
                rulerLine.y2 - rulerLine.y1
              );
              const meters = ((distPx / 50) * 1.5).toFixed(1);
              const yards = ((distPx / 50) * 1.67).toFixed(1);
              const midX = (rulerLine.x1 + rulerLine.x2) / 2;
              const midY = (rulerLine.y1 + rulerLine.y2) / 2;
              return (
                <svg className="pointer-events-none absolute inset-0 w-full h-full overflow-visible z-30">
                  <line
                    x1={rulerLine.x1}
                    y1={rulerLine.y1}
                    x2={rulerLine.x2}
                    y2={rulerLine.y2}
                    stroke="#0284c7"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                  <circle cx={rulerLine.x1} cy={rulerLine.y1} r="4" fill="#0284c7" />
                  <circle cx={rulerLine.x2} cy={rulerLine.y2} r="4" fill="#1d4ed8" />
                  <g transform={`translate(${midX}, ${midY - 14})`}>
                    <rect
                      x="-48"
                      y="-11"
                      width="96"
                      height="20"
                      rx="6"
                      fill="rgba(255, 255, 255, 0.96)"
                      stroke="#0284c7"
                    />
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fill="#0369a1"
                      fontSize="10"
                      fontWeight="800"
                    >
                      {meters}m ({yards}yd)
                    </text>
                  </g>
                </svg>
              );
            })()}
          </div>

          {/* 3D WIREFRAME TOP-DOWN DICE PHYSICS OVERLAY */}
          <MemoTopDownBoardDiceOverlay rollEvent={diceRollEvent} />

          {/* BOARD PING RIPPLES */}
          {boardPings.map((ping) => (
            <div
              key={ping.id}
              style={{
                left: `${ping.x}px`,
                top: `${ping.y}px`,
                borderColor: ping.color || '#0284c7',
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full border-4 animate-ping z-30"
            />
          ))}

          {/* COCOFOLIA-STYLE SYNCED CUT-IN BANNER / CENTER / FLASH OVERLAY */}
          {activeCutinBanner && (
            <div
              onClick={() => setActiveCutinBanner(null)}
              className={`no-board-zoom absolute inset-0 z-40 flex items-center justify-center p-4 cursor-pointer transition-all ${
                activeCutinBanner.style === 'flash'
                  ? 'bg-slate-950/75 backdrop-blur-sm'
                  : 'pointer-events-none'
              }`}
            >
              {activeCutinBanner.style === 'center' ? (
                <div
                  style={{ borderColor: activeCutinBanner.accentColor || '#0284c7' }}
                  className="pointer-events-auto max-w-lg w-full bg-white/95 backdrop-blur-md border-2 rounded-2xl p-4 shadow-2xl text-center space-y-2"
                >
                  {activeCutinBanner.imageUrl && (
                    <img
                      src={activeCutinBanner.imageUrl}
                      alt={activeCutinBanner.title}
                      className="max-h-64 mx-auto rounded-lg object-contain"
                    />
                  )}
                  <div
                    style={{ color: activeCutinBanner.accentColor || '#0284c7' }}
                    className="text-lg font-black tracking-tight"
                  >
                    {activeCutinBanner.title}
                  </div>
                  {activeCutinBanner.subtitle && (
                    <p className="text-xs text-slate-700 font-medium">
                      {activeCutinBanner.subtitle}
                    </p>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    borderColor: activeCutinBanner.accentColor || '#0284c7',
                    background: `linear-gradient(90deg, rgba(15,23,42,0.94) 0%, ${
                      activeCutinBanner.accentColor || '#0284c7'
                    }ee 50%, rgba(15,23,42,0.94) 100%)`,
                  }}
                  className="pointer-events-auto w-full max-w-4xl border-y-2 py-4 px-6 shadow-2xl flex items-center justify-center gap-4 text-white"
                >
                  {activeCutinBanner.imageUrl && (
                    <img
                      src={activeCutinBanner.imageUrl}
                      alt={activeCutinBanner.title}
                      className="h-20 w-20 rounded-lg object-cover border border-white/40 shrink-0"
                    />
                  )}
                  <div className="text-center">
                    <div className="text-base sm:text-xl font-black tracking-wider">
                      {activeCutinBanner.title}
                    </div>
                    {activeCutinBanner.subtitle && (
                      <div className="text-xs sm:text-sm text-sky-100 mt-1">
                        {activeCutinBanner.subtitle}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PERSISTENT BACKGROUND YOUTUBE & AUDIO ENGINE (DOCKS INTO POPOVER WHEN OPEN FOR AD SKIP, HIDES OFF-SCREEN WHEN CLOSED) */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            style={
              bgmPopoverOpen && activeYoutubeId && bgmMiniVideoVisible
                ? {
                    left: leftDockOpen ? `${leftDockWidth + 24}px` : '28px',
                    top: '52px',
                    width: '296px',
                    height: '166px',
                  }
                : {
                    left: '-9999px',
                    top: '-9999px',
                    width: '256px',
                    height: '144px',
                  }
            }
            className={`no-board-zoom fixed overflow-hidden rounded-lg transition-opacity ${
              bgmPopoverOpen && activeYoutubeId && bgmMiniVideoVisible
                ? 'z-50 opacity-100 pointer-events-auto border border-slate-300 shadow-md bg-black'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            {activeYoutubeId && safeYoutubeEmbedSrc && (
              <iframe
                ref={youtubeIframeRef}
                key={safeYoutubeEmbedSrc}
                title="YouTube Persistent BGM Engine"
                src={safeYoutubeEmbedSrc}
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                onLoad={() => {
                  try {
                    youtubeIframeRef.current?.contentWindow?.postMessage(
                      JSON.stringify({
                        event: 'command',
                        func: 'setVolume',
                        args: [bgmVolume],
                      }),
                      '*'
                    );
                  } catch {
                    // Ignore
                  }
                }}
                className="w-full h-full"
              />
            )}
            {directAudioUrl && (
              <audio
                ref={directAudioRef}
                src={directAudioUrl}
                autoPlay
                loop={bgmLoop}
                onLoadedMetadata={(e) => {
                  e.currentTarget.volume = Math.max(0, Math.min(1, bgmVolume / 100));
                }}
              />
            )}
          </div>

          {/* YOUTUBE & AUDIO BGM FLOATING CONTROLLER (LEFT-ALIGNED, AD-SKIP VIEW, RENAME, LOOP, VOLUME) */}
          {bgmPopoverOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={{
                left: leftDockOpen ? `${leftDockWidth + 12}px` : '16px',
              }}
              className="no-board-zoom absolute top-3 z-40 w-80 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl p-3 shadow-2xl space-y-2.5 text-xs text-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <span className="font-extrabold text-sky-700 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>멀티 BGM 플레이어 (창 닫아도 재생 유지)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setBgmPopoverOpen(false)}
                  title="창 접기 (노래는 계속 재생됩니다)"
                  className="text-slate-400 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Reserved Slot for Docked YouTube Mini-Player (Allows Clicking Skip Ad) */}
              {activeYoutubeId && bgmMiniVideoVisible && (
                <div className="w-full h-[166px] rounded-lg bg-slate-900/5 border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                  유튜브 미니 플레이어 로딩 중...
                </div>
              )}

              {activeYoutubeId && (
                <div className="flex items-center justify-between gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setBgmMiniVideoVisible((v) => !v)}
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold"
                  >
                    {bgmMiniVideoVisible ? '미니화면 접기' : '📺 미니화면 열기 (광고 스킵)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!bgmStartedAt || !youtubeIframeRef.current?.contentWindow) return;
                      const elapsedSec = Math.max(
                        0,
                        Math.floor((Date.now() - bgmStartedAt) / 1000)
                      );
                      try {
                        youtubeIframeRef.current.contentWindow.postMessage(
                          JSON.stringify({
                            event: 'command',
                            func: 'seekTo',
                            args: [elapsedSec, true],
                          }),
                          '*'
                        );
                        showToast(`방 기준 경과 시간(${elapsedSec}초)으로 재생 위치를 맞췄습니다.`);
                      } catch {
                        // Ignore
                      }
                    }}
                    className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 font-extrabold"
                  >
                    ⏱ 박자 재동기화
                  </button>
                </div>
              )}

              {/* Volume Slider & Loop Toggle */}
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-1">
                  <Volume2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={bgmVolume}
                    onChange={(e) => setBgmVolume(parseInt(e.target.value, 10))}
                    className="w-full accent-sky-600"
                  />
                  <span className="font-mono font-bold text-[10px] text-slate-700 w-7 text-right">
                    {bgmVolume}%
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nextLoop = !bgmLoop;
                    setBgmLoop(nextLoop);
                    syncMetaDoc('bgm', {
                      youtubeBgmSync: {
                        videoId: activeYoutubeId,
                        title: activeYoutubeTitle,
                        loop: nextLoop,
                        directAudioUrl,
                        startedAt: bgmStartedAt,
                      },
                    });
                    showToast(nextLoop ? '반복 재생이 켜졌습니다.' : '1회 재생으로 변경되었습니다.');
                  }}
                  className={`px-2 py-1 rounded border text-[10px] font-extrabold shrink-0 ${
                    bgmLoop
                      ? 'bg-sky-600 border-sky-700 text-white'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  {bgmLoop ? '🔁 반복 ON' : '➡ 1회 재생'}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={youtubeBgmInput}
                  onChange={(e) => setYoutubeBgmInput(e.target.value)}
                  placeholder="유튜브 URL 또는 오디오(.mp3) 링크"
                  className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded px-2 py-1.5 text-[11px] text-slate-900 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const raw = youtubeBgmInput.trim();
                    if (!raw) return;
                    const nowTs = Date.now();
                    if (/\.(mp3|ogg|wav|m4a)(\?.*)?$/i.test(raw)) {
                      setActiveYoutubeId('');
                      if (synthBgmActive) toggleSynthBgm();
                      setDirectAudioUrl(raw);
                      setActiveYoutubeTitle('직접 오디오 BGM');
                      setBgmStartedAt(nowTs);
                      syncMetaDoc('bgm', {
                        youtubeBgmSync: {
                          videoId: '',
                          title: '직접 오디오 BGM',
                          loop: bgmLoop,
                          directAudioUrl: raw,
                          startedAt: nowTs,
                        },
                      });
                      setYoutubeBgmInput('');
                      showToast('모든 플레이어에게 오디오 BGM이 동기화 재생됩니다.');
                      return;
                    }
                    const vid = extractYouTubeVideoId(raw);
                    if (!vid) {
                      showToast('유효한 유튜브 링크 또는 오디오 URL을 입력해 주세요.');
                      return;
                    }
                    let fetchedTitle = `유튜브 BGM (${vid})`;
                    try {
                      const res = await fetch(
                        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${vid}&format=json`
                      );
                      if (res.ok) {
                        const info = await res.json();
                        if (info?.title) fetchedTitle = info.title;
                      }
                    } catch {
                      // Ignore oEmbed failure
                    }
                    setDirectAudioUrl('');
                    if (synthBgmActive) toggleSynthBgm();
                    setActiveYoutubeId(vid);
                    setActiveYoutubeTitle(fetchedTitle);
                    setBgmStartedAt(nowTs);
                    setBgmMiniVideoVisible(true);
                    setBgmPlaylist((prev) =>
                      prev.some((item) => item.videoId === vid)
                        ? prev
                        : [{ id: `yt-${nowTs}`, title: fetchedTitle, videoId: vid }, ...prev]
                    );
                    syncMetaDoc('bgm', {
                      youtubeBgmSync: {
                        videoId: vid,
                        title: fetchedTitle,
                        loop: bgmLoop,
                        directAudioUrl: '',
                        startedAt: nowTs,
                      },
                    });
                    setYoutubeBgmInput('');
                    showToast('모든 플레이어에게 유튜브 BGM이 동기화 재생됩니다.');
                  }}
                  className="px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold shrink-0"
                >
                  재생
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={toggleSynthBgm}
                  className={`flex-1 py-1.5 px-2 rounded border text-[11px] font-bold transition ${
                    synthBgmActive
                      ? 'bg-sky-600 border-sky-700 text-white'
                      : 'bg-slate-100 hover:bg-sky-50 border-slate-300 text-sky-800'
                  }`}
                >
                  {synthBgmActive ? '● SF 내장 앰비언트 재생중' : '♪ SF 내장 앰비언트 신스'}
                </button>
                <label className="px-2.5 py-1.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0">
                  파일 선택
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const objUrl = URL.createObjectURL(f);
                      setActiveYoutubeId('');
                      if (synthBgmActive) toggleSynthBgm();
                      setDirectAudioUrl(objUrl);
                      setActiveYoutubeTitle(f.name);
                      showToast(`'${f.name}' 로컬 오디오를 재생합니다.`);
                    }}
                  />
                </label>
              </div>

              <div className="space-y-1 max-h-40 overflow-y-auto">
                {bgmPlaylist.map((track) => {
                  const playing = activeYoutubeId === track.videoId;
                  const isRenaming = editingBgmTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      onClick={() => {
                        if (isRenaming) return;
                        const nowTs = Date.now();
                        setDirectAudioUrl('');
                        if (synthBgmActive) toggleSynthBgm();
                        setActiveYoutubeId(track.videoId);
                        setActiveYoutubeTitle(track.title);
                        setBgmStartedAt(nowTs);
                        setBgmMiniVideoVisible(true);
                        syncMetaDoc('bgm', {
                          youtubeBgmSync: {
                            videoId: track.videoId,
                            title: track.title,
                            loop: bgmLoop,
                            directAudioUrl: '',
                            startedAt: nowTs,
                          },
                        });
                      }}
                      className={`px-2 py-1.5 rounded border cursor-pointer flex items-center justify-between gap-1.5 ${
                        playing
                          ? 'bg-sky-50 border-sky-500 text-sky-900 font-bold'
                          : 'bg-slate-50 border-slate-200 hover:border-sky-300 text-slate-700'
                      }`}
                    >
                      {isRenaming ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex-1 flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={editingBgmTitleDraft}
                            onChange={(e) => setEditingBgmTitleDraft(e.target.value)}
                            className="flex-1 bg-white border border-sky-500 rounded px-1.5 py-0.5 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextName = editingBgmTitleDraft.trim() || track.title;
                              setBgmPlaylist((prev) =>
                                prev.map((t) =>
                                  t.id === track.id ? { ...t, title: nextName } : t
                                )
                              );
                              if (playing) {
                                setActiveYoutubeTitle(nextName);
                                syncMetaDoc('bgm', {
                                  youtubeBgmSync: {
                                    videoId: track.videoId,
                                    title: nextName,
                                    loop: bgmLoop,
                                    directAudioUrl: '',
                                  },
                                });
                              }
                              setEditingBgmTrackId(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold"
                          >
                            저장
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="truncate text-[11px] flex-1">{track.title}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingBgmTrackId(track.id);
                                setEditingBgmTitleDraft(track.title);
                              }}
                              title="곡 이름 수정"
                              className="p-0.5 rounded hover:bg-slate-200 text-slate-500 hover:text-sky-700"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBgmPlaylist((prev) => prev.filter((t) => t.id !== track.id));
                              }}
                              title="목록에서 제거"
                              className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            <span className="text-[10px] text-sky-600 font-bold ml-0.5">
                              {playing ? '● 재생중' : '▶'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {(activeYoutubeId || directAudioUrl || synthBgmActive) && (
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200">
                  {activeYoutubeId && (
                    <a
                      href={`https://www.youtube.com/watch?v=${activeYoutubeId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold text-[10px]"
                    >
                      유튜브 열기 ↗
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveYoutubeId('');
                      setDirectAudioUrl('');
                      setActiveYoutubeTitle('');
                      setBgmStartedAt(0);
                      if (synthBgmActive) toggleSynthBgm();
                      syncMetaDoc('bgm', {
                        youtubeBgmSync: {
                          videoId: '',
                          title: '',
                          loop: bgmLoop,
                          directAudioUrl: '',
                          startedAt: 0,
                        },
                      });
                    }}
                    className="flex-1 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold text-[11px]"
                  >
                    전체 BGM 정지
                  </button>
                </div>
              )}

              <p className="text-[10px] text-slate-500 leading-snug pt-0.5">
                ※ 유튜브 비로그인/비프리미엄 브라우저에서는 유튜브 정책상 광고가 먼저 재생될 수 있습니다. 상단 미니화면에서 <strong>광고 건너뛰기</strong> 후 <strong>박자 재동기화</strong>를 누르거나, <code>.mp3</code> 직링크를 사용하면 광고 없이 동시 재생됩니다.
              </p>
            </div>
          )}

          {/* FIXED-WIDTH COCOFOLIA-STYLE STANDING + TYPEWRITER BOTTOM DIALOGUE BOX */}
          {speakerCutin && characters[speakerCutin.charId] && (() => {
            const speakerChar = characters[speakerCutin.charId];
            const shouldShowStanding =
              speakerCutin.showStanding !== false && speakerChar.showCutinStanding !== false;
            const customPortrait = shouldShowStanding
              ? personalStandings?.[speakerChar.id]?.[speakerCutin.expression || 'normal']
              : '';

            return (
              <div
                style={{
                  bottom: bottomDockOpen ? '52px' : '16px',
                }}
                className="no-board-zoom absolute left-1/2 -translate-x-1/2 w-[760px] max-w-[calc(100%-36px)] z-30 pointer-events-none flex flex-col justify-end"
              >
                {shouldShowStanding && (
                  <div className="relative z-10 ml-2 sm:ml-4 -mb-16 pointer-events-none flex items-end">
                    {customPortrait ? (
                      <img
                        src={customPortrait}
                        alt={speakerCutin.charName}
                        className="h-[430px] sm:h-[510px] max-h-[68vh] w-auto max-w-[460px] sm:max-w-[560px] object-contain object-bottom drop-shadow-[0_14px_28px_rgba(15,23,42,0.28)]"
                      />
                    ) : (
                      <div className="drop-shadow-[0_14px_28px_rgba(15,23,42,0.28)]">
                        <CharacterStandingArt
                          char={speakerChar}
                          expressionOverride={speakerCutin.expression}
                          personalStandings={personalStandings}
                          large
                        />
                      </div>
                    )}
                  </div>
                )}

                <div
                  onMouseEnter={() => {
                    if (uiEditMode) setHoveredUiSpecKey('dialogueBoxBg');
                  }}
                  onMouseLeave={() => {
                    if (uiEditMode)
                      setHoveredUiSpecKey((prev) => (prev === 'dialogueBoxBg' ? null : prev));
                  }}
                  onClick={(e) => {
                    if (uiEditMode) {
                      e.stopPropagation();
                      setEditingUiSlot('dialogueBoxBg');
                    }
                  }}
                  style={getCustomBgStyle(personalUiTheme.dialogueBoxBg, 0.92)}
                  className={`relative z-20 pointer-events-auto w-full h-[138px] bg-white/95 backdrop-blur-md border-2 border-sky-500/85 rounded-xl px-5 py-3.5 shadow-[0_18px_48px_rgba(15,23,42,0.18)] flex flex-col justify-between ${
                    uiEditMode
                      ? 'ring-2 ring-blue-600 cursor-pointer hover:ring-sky-400'
                      : ''
                  }`}
                >
                  {uiEditMode && (
                    <span className="pointer-events-none absolute -top-3 right-3 px-2 py-0.5 rounded bg-sky-600 text-white font-extrabold text-[10px] shadow">
                      클릭하여 대사창 스킨 변경 ({UI_SKIN_SPECS.dialogueBoxBg.size})
                    </span>
                  )}

                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-4 rounded-r-full bg-sky-600" />
                      <span
                        style={{ color: speakerCutin.color || '#0284c7' }}
                        className="text-sm sm:text-base font-black tracking-tight"
                      >
                        {speakerCutin.charName}
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-sky-50 border border-sky-200 text-[10px] font-mono font-bold text-sky-700">
                        {speakerChar.expressions?.find((ex) => ex.id === speakerCutin.expression)
                          ?.label || `@${speakerCutin.expression}`}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-slate-500">
                      <button
                        type="button"
                        onClick={() => {
                          if (isTypingCutin) {
                            setTypedCutinText(speakerCutin.text);
                            setIsTypingCutin(false);
                          } else {
                            setSpeakerCutin(null);
                          }
                        }}
                        title={isTypingCutin ? '대사 즉시 전체 표시' : '다음 / 대사 넘기기'}
                        className="p-1 hover:text-sky-600 transition text-xs font-bold"
                      >
                        ▶
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpeakerCutin(null)}
                        title="대사창 닫기"
                        className="p-1 hover:text-rose-600 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p
                    onClick={() => {
                      if (isTypingCutin) {
                        setTypedCutinText(speakerCutin.text);
                        setIsTypingCutin(false);
                      }
                    }}
                    className="mt-2 text-sm sm:text-[15px] font-medium text-slate-900 leading-relaxed whitespace-pre-wrap overflow-y-auto flex-1"
                  >
                    {typedCutinText}
                    {isTypingCutin && (
                      <span className="inline-block w-1.5 h-4 ml-0.5 bg-sky-600 animate-pulse align-middle" />
                    )}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* ==================================================================
              IN-MAP MOVABLE FLOATING SUB-WINDOWS
              ================================================================== */}

          {/* 1. COCOFOLIA-STYLE FLOATING CHAT PALETTE */}
          {paletteWindowOpen && (
            <MapFloatingWindow
              title="채팅 팔레트"
              icon={<Palette className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 340, y: 110 }}
              initialWidth={320}
              onClose={() => setPaletteWindowOpen(false)}
              headerExtra={
                <button
                  type="button"
                  onClick={() => setPaletteEditMode((v) => !v)}
                  title="채팅 팔레트 편집"
                  className={`p-1 rounded hover:bg-slate-200 ${
                    paletteEditMode ? 'text-sky-600' : 'text-slate-600'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              }
            >
              {paletteEditMode ? (
                <div className="space-y-2">
                  <textarea
                    rows={10}
                    value={activeChar?.paletteText || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const updated = { ...activeChar, paletteText: val };
                      setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                      syncCharacterDoc(updated);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setPaletteEditMode(false)}
                    className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold"
                  >
                    편집 완료
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={paletteSearch}
                      onChange={(e) => setPaletteSearch(e.target.value)}
                      placeholder="기능치 또는 명령어 검색..."
                      className="w-full bg-slate-50 border border-slate-300 rounded pl-8 pr-6 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                    />
                    {paletteSearch && (
                      <button
                        type="button"
                        onClick={() => setPaletteSearch('')}
                        className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-900"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-200 border border-slate-300 rounded bg-white">
                    {parsedPaletteLines.map((line, idx) => {
                      const isDivider = line.startsWith('──') || line.startsWith('--');
                      if (isDivider) {
                        return (
                          <div
                            key={idx}
                            className="px-2.5 py-1.5 text-[11px] font-extrabold text-sky-700 bg-slate-100"
                          >
                            {line}
                          </div>
                        );
                      }
                      return (
                        <div
                          key={idx}
                          onClick={() => setChatInput(line)}
                          onDoubleClick={() => executeChatOrCommand(line)}
                          title="클릭: 입력창 삽입 / 더블클릭: 즉시 판정"
                          className="px-2.5 py-1.5 hover:bg-sky-50 cursor-pointer flex items-center justify-between gap-2 group"
                        >
                          <span className="truncate text-slate-800 font-medium">{line}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              executeChatOrCommand(line);
                            }}
                            className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-sky-600 text-[10px] font-bold text-white"
                          >
                            굴림
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </MapFloatingWindow>
          )}

          {/* 2. HANDOUT VIEWER FLOATING WINDOW (WITH DRAG-TO-HIGHLIGHT CONFIRMATION) */}
          {activeHandout && (
            <MapFloatingWindow
              title={activeHandout.title}
              icon={<BookOpen className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 320, y: 70 }}
              initialWidth={440}
              onClose={() => {
                setActiveHandoutId(null);
                setPendingHighlightSelection(null);
                setPendingHighlightRemoval(null);
              }}
            >
              <div className="space-y-3">
                {/* Format & Highlighter Color Controls */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-1">
                    <select
                      value={activeHandout.fontFamily || 'sans'}
                      onChange={(e) => {
                        const updated = { ...activeHandout, fontFamily: e.target.value };
                        setHandouts((prev) =>
                          prev.map((h) => (h.id === activeHandout.id ? updated : h))
                        );
                      }}
                      className="bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-[11px]"
                    >
                      <option value="sans">고딕체</option>
                      <option value="serif">명조/신문체</option>
                      <option value="mono">타자기체</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = { ...activeHandout, isBold: !activeHandout.isBold };
                        setHandouts((prev) =>
                          prev.map((h) => (h.id === activeHandout.id ? updated : h))
                        );
                      }}
                      className={`px-2 py-1 rounded border font-black text-[11px] ${
                        activeHandout.isBold
                          ? 'bg-sky-600 text-white border-sky-700'
                          : 'bg-slate-50 border-slate-300 text-slate-700'
                      }`}
                    >
                      B
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">형광펜 색:</span>
                    {[
                      { id: 'sky', cls: 'bg-sky-300' },
                      { id: 'yellow', cls: 'bg-amber-300' },
                      { id: 'rose', cls: 'bg-rose-300' },
                    ].map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveHighlightColor(c.id)}
                        className={`w-4 h-4 rounded-full border ${c.cls} ${
                          activeHighlightColor === c.id
                            ? 'ring-2 ring-slate-900 scale-110'
                            : 'border-slate-400'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {activeHandout.imageUrl && (
                  <img
                    src={activeHandout.imageUrl}
                    alt={activeHandout.title}
                    onClick={() => setZoomedImageUrl(activeHandout.imageUrl)}
                    title="클릭하여 원본 크게 보기"
                    className="w-full max-h-48 object-contain rounded-lg border border-slate-300 bg-slate-100 cursor-zoom-in"
                  />
                )}

                {/* Document Paragraphs (Select text to trigger Highlighter Confirmation) */}
                <div
                  onMouseUp={() => {
                    const sel = window.getSelection();
                    const text = sel ? sel.toString().trim() : '';
                    if (text && text.length >= 2) {
                      setPendingHighlightSelection({ text });
                      setPendingHighlightRemoval(null);
                    }
                  }}
                  style={{
                    fontFamily:
                      activeHandout.fontFamily === 'serif'
                        ? 'Georgia, serif'
                        : activeHandout.fontFamily === 'mono'
                        ? 'monospace'
                        : 'inherit',
                    fontSize: `${activeHandout.fontSize || 13}px`,
                    fontWeight: activeHandout.isBold ? 700 : 400,
                  }}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-300 space-y-2 leading-relaxed select-text max-h-56 overflow-y-auto"
                >
                  {(activeHandout.paragraphs || []).map((para, pIdx) => {
                    const matches = (activeHandout.highlights || []).filter((hl) =>
                      para.includes(hl.text)
                    );
                    if (matches.length === 0) {
                      return <p key={pIdx}>{para}</p>;
                    }
                    const firstHl = matches[0];
                    const parts = para.split(firstHl.text);
                    const hlBg =
                      firstHl.color === 'yellow'
                        ? 'bg-amber-200 text-amber-950'
                        : firstHl.color === 'rose'
                        ? 'bg-rose-200 text-rose-950'
                        : 'bg-sky-200 text-sky-950';
                    return (
                      <p key={pIdx}>
                        {parts[0]}
                        <mark
                          onClick={() => setPendingHighlightRemoval(firstHl)}
                          title="클릭하여 형광펜 마킹 제거"
                          className={`${hlBg} px-1 rounded cursor-pointer font-bold`}
                        >
                          {firstHl.text}
                        </mark>
                        {parts.slice(1).join(firstHl.text)}
                      </p>
                    );
                  })}
                </div>

                {/* Drag-to-Highlight Confirmation Box */}
                {pendingHighlightSelection && (
                  <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-400 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-sky-900 truncate">
                      &ldquo;{pendingHighlightSelection.text}&rdquo; 형광펜 마킹 하시겠습니까?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = {
                            ...activeHandout,
                            highlights: [
                              ...(activeHandout.highlights || []),
                              {
                                text: pendingHighlightSelection.text,
                                color: activeHighlightColor,
                              },
                            ],
                          };
                          setHandouts((prev) =>
                            prev.map((h) => (h.id === activeHandout.id ? updated : h))
                          );
                          syncHandoutDoc(updated, false);
                          setPendingHighlightSelection(null);
                          window.getSelection()?.removeAllRanges();
                        }}
                        className="px-2.5 py-1 rounded bg-sky-600 text-white font-extrabold"
                      >
                        예
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingHighlightSelection(null);
                          window.getSelection()?.removeAllRanges();
                        }}
                        className="px-2.5 py-1 rounded bg-slate-200 text-slate-700 font-bold"
                      >
                        아니오
                      </button>
                    </div>
                  </div>
                )}

                {pendingHighlightRemoval && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-rose-800 truncate">
                      선택된 형광펜 마킹을 지우시겠습니까?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = {
                            ...activeHandout,
                            highlights: (activeHandout.highlights || []).filter(
                              (hl) => hl.text !== pendingHighlightRemoval.text
                            ),
                          };
                          setHandouts((prev) =>
                            prev.map((h) => (h.id === activeHandout.id ? updated : h))
                          );
                          syncHandoutDoc(updated, false);
                          setPendingHighlightRemoval(null);
                        }}
                        className="px-2.5 py-1 rounded bg-rose-600 text-white font-extrabold"
                      >
                        예
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingHighlightRemoval(null)}
                        className="px-2.5 py-1 rounded bg-slate-200 text-slate-700 font-bold"
                      >
                        아니오
                      </button>
                    </div>
                  </div>
                )}

                {/* Personal Clue Memo */}
                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                    개인 수사 메모 (본인 화면에만 저장)
                  </label>
                  <textarea
                    rows={2}
                    value={personalClueMemos[activeHandout.id] || ''}
                    onChange={(e) =>
                      setPersonalClueMemos((prev) => ({
                        ...prev,
                        [activeHandout.id]: e.target.value,
                      }))
                    }
                    placeholder="단서 연관성이나 의심스러운 점을 기록하세요..."
                    className="w-full bg-white border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 9. GM SCENARIO AUTO-STREAMER FLOATING WINDOW */}
          {scenarioWindowOpen && isGm && (
            <MapFloatingWindow
              title="GM 시나리오 뷰어 · 문단 자동 송출"
              icon={<FileText className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 80 }}
              initialWidth={430}
              onClose={() => setScenarioWindowOpen(false)}
              headerExtra={
                <label
                  title=".txt / .md 시나리오 파일 불러오기"
                  className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700 font-bold text-[10px] cursor-pointer"
                >
                  파일 열기
                  <input
                    type="file"
                    accept=".txt,.md,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        setScenarioText(String(reader.result || ''));
                        showToast(`'${f.name}' 시나리오 파일을 불러왔습니다.`);
                      };
                      reader.readAsText(f, 'utf-8');
                    }}
                  />
                </label>
              }
            >
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={scenarioDocUrl}
                    onChange={(e) => setScenarioDocUrl(e.target.value)}
                    placeholder="참고 구글 문서 / 시나리오 URL 메모..."
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                  />
                  {scenarioDocUrl.trim() && (
                    <a
                      href={scenarioDocUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded bg-slate-200 text-slate-800 font-bold text-[10px]"
                    >
                      열기 ↗
                    </a>
                  )}
                </div>

                <textarea
                  rows={7}
                  value={scenarioText}
                  onChange={(e) => setScenarioText(e.target.value)}
                  onMouseUp={(e) => {
                    const el = e.currentTarget;
                    const sel = el.value.slice(el.selectionStart, el.selectionEnd).trim();
                    setScenarioSelectedText(sel);
                  }}
                  placeholder="시나리오 본문을 붙여넣으세요 (줄바꿈 단위로 순차 송출됩니다)..."
                  className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs leading-relaxed select-text"
                />

                {streamQueue.length > 0 && (
                  <div className="px-2.5 py-1.5 rounded bg-sky-50 border border-sky-200 flex items-center justify-between text-[11px] font-bold text-sky-900">
                    <span>
                      진행도: {Math.min(streamIndex, streamQueue.length)} / {streamQueue.length} 문단
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const line = streamQueue[streamIndex];
                        if (!line) return;
                        executeChatOrCommand(line);
                        setStreamIndex((i) => i + 1);
                      }}
                      disabled={streamIndex >= streamQueue.length}
                      className="px-2 py-0.5 rounded bg-sky-600 disabled:bg-slate-300 text-white text-[10px] font-extrabold"
                    >
                      ⏭ 1문단 즉시 송출
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-600">송출 간격(초):</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={streamIntervalSec}
                      onChange={(e) => setStreamIntervalSec(parseInt(e.target.value, 10) || 3)}
                      className="w-12 bg-white border border-slate-300 rounded px-1 py-0.5 text-center font-mono"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    {streamStatus === 'running' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setStreamStatus('paused')}
                          className="px-2.5 py-1 rounded bg-amber-500 text-white font-bold"
                        >
                          일시정지
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStreamStatus('idle');
                            setStreamQueue([]);
                            setStreamIndex(0);
                          }}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold"
                        >
                          중지
                        </button>
                      </>
                    ) : streamStatus === 'paused' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setStreamStatus('running')}
                          className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold"
                        >
                          ▶ 재개
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStreamStatus('idle');
                            setStreamQueue([]);
                            setStreamIndex(0);
                          }}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold"
                        >
                          중지
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const src = scenarioSelectedText || scenarioText;
                          const lines = src
                            .split('\n')
                            .map((l) => l.trim())
                            .filter(Boolean);
                          if (!lines.length) return;
                          setStreamQueue(lines);
                          setStreamIndex(0);
                          setStreamStatus('running');
                          setScenarioSelectedText('');
                        }}
                        className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold"
                      >
                        ▶ {scenarioSelectedText ? '선택 구간 송출' : '전체 순차 송출'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 10. HONKAI: STAR RAIL STYLE TURN TRACKER CONTROLLER */}
          {turnTrackerOpen && (
            <MapFloatingWindow
              title="행동순 턴 트래커 설정 (스타레일 스타일 HUD)"
              icon={<ClockIcon className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 300, y: 95 }}
              initialWidth={390}
              onClose={() => setTurnTrackerOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900">좌측 상단 게임 턴 UI 표시</div>
                    <div className="text-[10px] text-slate-500">
                      {isGm
                        ? '켜면 모든 플레이어 화면 좌측 상단에 턴 HUD가 동기화됩니다.'
                        : '현재 세션의 행동 순서를 확인합니다.'}
                    </div>
                  </div>
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextActive = !turnTrackerActive;
                        setTurnTrackerActive(nextActive);
                        syncMetaDoc('stage', {
                          turnTracker: {
                            turnTrackerActive: nextActive,
                            turnEntries,
                            activeTurnCharId,
                          },
                        });
                        showToast(
                          nextActive
                            ? '게임 턴 UI가 모든 플레이어 화면에 활성화되었습니다.'
                            : '게임 턴 UI를 숨겼습니다.'
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg font-extrabold text-[11px] shrink-0 ${
                        turnTrackerActive
                          ? 'bg-sky-600 text-white shadow'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {turnTrackerActive ? '턴 UI ON' : '턴 UI OFF'}
                    </button>
                  )}
                </div>

                {isGm && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const syncedList = Object.values(characters).map((ch) => ({
                          id: ch.id,
                          charId: ch.id,
                          name: ch.name,
                          dex: Number(ch.stats?.DEX) || 50,
                          color: ch.color || '#0284c7',
                        }));
                        syncedList.sort((a, b) => b.dex - a.dex);
                        const firstId = syncedList[0]?.id || '';
                        setTurnEntries(syncedList);
                        setActiveTurnCharId(firstId);
                        syncMetaDoc('stage', {
                          turnTracker: {
                            turnTrackerActive,
                            turnEntries: syncedList,
                            activeTurnCharId: firstId,
                          },
                        });
                        showToast('현재 맵의 모든 캐릭터 DEX 순으로 턴 목록을 갱신했습니다.');
                      }}
                      className="flex-1 py-1.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 font-bold text-[11px]"
                    >
                      맵 캐릭터 DEX 자동 정렬
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const ordered = [...turnEntries].sort(
                          (a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0)
                        );
                        if (!ordered.length) return;
                        const curIdx = ordered.findIndex(
                          (t) => t.id === activeTurnCharId || t.charId === activeTurnCharId
                        );
                        const nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % ordered.length;
                        const nextEntry = ordered[nextIdx];
                        setActiveTurnCharId(nextEntry.id);
                        syncMetaDoc('stage', {
                          turnTracker: { activeTurnCharId: nextEntry.id },
                        });
                      }}
                      className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px]"
                    >
                      ▶ 다음 턴
                    </button>
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {[...turnEntries]
                    .sort((a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0))
                    .map((entry) => {
                      const isCurrent =
                        entry.id === activeTurnCharId || entry.charId === activeTurnCharId;
                      const portrait =
                        turnPortraits[entry.id] ||
                        turnPortraits[entry.charId] ||
                        personalStandings?.[entry.charId]?.normal ||
                        '';
                      return (
                        <div
                          key={entry.id}
                          className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                            isCurrent
                              ? 'bg-sky-50 border-sky-500'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {portrait ? (
                              <img
                                src={portrait}
                                alt={entry.name}
                                className="w-8 h-8 rounded object-cover border border-slate-300 shrink-0"
                              />
                            ) : (
                              <div
                                style={{ backgroundColor: entry.color || '#0284c7' }}
                                className="w-8 h-8 rounded text-white font-black flex items-center justify-center shrink-0"
                              >
                                {entry.name.slice(0, 1)}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-extrabold text-slate-900 truncate">
                                {entry.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                DEX {entry.dex} {isCurrent ? '· ▶ 현재 턴' : ''}
                              </div>
                            </div>
                          </div>

                          {isGm && (
                            <div className="flex items-center gap-1 shrink-0">
                              <label
                                title="턴 카드 캐릭터 초상화 이미지 업로드"
                                className="px-1.5 py-1 rounded bg-slate-100 hover:bg-sky-100 border border-slate-300 text-[10px] font-bold text-slate-700 cursor-pointer"
                              >
                                초상화
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const comp = await compressImageForSync(f, 360, 0.8);
                                    const nextPortraits = {
                                      ...turnPortraits,
                                      [entry.id]: comp,
                                    };
                                    setTurnPortraits(nextPortraits);
                                    syncMetaDoc('stage', {
                                      turnTracker: { turnPortraits: { [entry.id]: comp } },
                                    });
                                    showToast(`'${entry.name}' 턴 초상화가 등록되었습니다.`);
                                  }}
                                />
                              </label>
                              <input
                                type="number"
                                value={entry.dex}
                                onChange={(e) => {
                                  const nextDex = parseInt(e.target.value, 10) || 0;
                                  const nextList = turnEntries.map((item) =>
                                    item.id === entry.id ? { ...item, dex: nextDex } : item
                                  );
                                  setTurnEntries(nextList);
                                  syncMetaDoc('stage', {
                                    turnTracker: { turnEntries: nextList },
                                  });
                                }}
                                className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-center font-mono text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextList = turnEntries.filter(
                                    (item) => item.id !== entry.id
                                  );
                                  setTurnEntries(nextList);
                                  syncMetaDoc('stage', {
                                    turnTracker: { turnEntries: nextList },
                                  });
                                }}
                                className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>

                {isGm && (
                  <div className="pt-2 border-t border-slate-200 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newTurnEntryName}
                      onChange={(e) => setNewTurnEntryName(e.target.value)}
                      placeholder="신화생물 / NPC 이름"
                      className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <input
                      type="number"
                      value={newTurnEntryDex}
                      onChange={(e) => setNewTurnEntryDex(parseInt(e.target.value, 10) || 50)}
                      className="w-14 bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-center font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTurnEntryName.trim()) return;
                        const added = {
                          id: `turn-${Date.now()}`,
                          charId: '',
                          name: newTurnEntryName.trim(),
                          dex: newTurnEntryDex,
                          color: '#e11d48',
                        };
                        const nextList = [...turnEntries, added];
                        setTurnEntries(nextList);
                        syncMetaDoc('stage', {
                          turnTracker: { turnEntries: nextList },
                        });
                        setNewTurnEntryName('');
                      }}
                      className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                    >
                      + 추가
                    </button>
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 11. GM-ONLY SCENE LIST & CONFIGURATION WINDOW */}
          {sceneListOpen && isGm && (
            <MapFloatingWindow
              title="GM 전용 장면 목록 및 환경 설정"
              icon={<Layers className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 110 }}
              initialWidth={390}
              onClose={() => setSceneListOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="max-h-60 overflow-y-auto space-y-1.5">
                  {scenes.map((sc) => {
                    const isCurrent = sc.id === activeSceneId;
                    return (
                      <div
                        key={sc.id}
                        className={`p-2 rounded-lg border space-y-1.5 ${
                          isCurrent
                            ? 'bg-sky-50 border-sky-500'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <input
                            type="text"
                            value={sc.name}
                            onChange={(e) => {
                              const updated = { ...sc, name: e.target.value };
                              setScenes((prev) =>
                                prev.map((item) => (item.id === sc.id ? updated : item))
                              );
                              syncSceneDoc(updated);
                            }}
                            className="flex-1 bg-transparent font-extrabold text-slate-900 border-b border-transparent focus:border-sky-500 focus:outline-none text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSceneId(sc.id);
                              syncMetaDoc('stage', { activeSceneId: sc.id });
                              showToast(`'${sc.name}' 장면으로 전환했습니다.`);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                              isCurrent
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200 hover:bg-sky-100 text-slate-800'
                            }`}
                          >
                            {isCurrent ? '● 현재 장면' : '장면 전환'}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <span>바탕 색조:</span>
                            <input
                              type="color"
                              value={sc.tint || '#e9eef5'}
                              onChange={(e) => {
                                const updated = { ...sc, tint: e.target.value };
                                setScenes((prev) =>
                                  prev.map((item) => (item.id === sc.id ? updated : item))
                                );
                                syncSceneDoc(updated);
                              }}
                              className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                            />
                          </label>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSceneId(sc.id);
                                setMapLayerModalOpen(true);
                              }}
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-sky-100 border border-slate-300 font-bold text-slate-700"
                            >
                              전경/배경 편집
                            </button>
                            {scenes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextScenes = scenes.filter((item) => item.id !== sc.id);
                                  setScenes(nextScenes);
                                  if (isCurrent && nextScenes[0]) {
                                    setActiveSceneId(nextScenes[0].id);
                                    syncMetaDoc('stage', { activeSceneId: nextScenes[0].id });
                                  }
                                }}
                                className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newSceneName}
                    onChange={(e) => setNewSceneName(e.target.value)}
                    placeholder="새 장면 이름 (예: 4장: 지하 통로)"
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const title = newSceneName.trim() || `${scenes.length + 1}장: 새 장면`;
                      const created = {
                        id: `scene-${Date.now()}`,
                        name: title,
                        tint: '#e9eef5',
                        bgImage: '',
                        bgOpacity: 0.45,
                        bgBlur: 6,
                        fgImage: '',
                        fgWidth: 960,
                        fgHeight: 620,
                        fgOpacity: 1,
                      };
                      setScenes((prev) => [...prev, created]);
                      syncSceneDoc(created);
                      setNewSceneName('');
                      showToast(`'${title}' 장면이 추가되었습니다.`);
                    }}
                    className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                  >
                    + 장면 추가
                  </button>
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 12. COCOFOLIA-STYLE CUT-IN PRESET & TRIGGER WINDOW */}
          {cutinListOpen && (
            <MapFloatingWindow
              title="컷인 목록 · 연출 설정 (코코포리아형)"
              icon={<Film className="w-3.5 h-3.5 text-blue-600" />}
              initialPos={{ x: 320, y: 95 }}
              initialWidth={410}
              onClose={() => setCutinListOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {cutinPresets.map((ci) => (
                    <div
                      key={ci.id}
                      className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            style={{ backgroundColor: ci.accentColor || '#0284c7' }}
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                          />
                          <span className="font-extrabold text-slate-900 truncate">{ci.title}</span>
                          {ci.triggerKeyword && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 font-mono text-[9px] font-bold shrink-0">
                              키워드: {ci.triggerKeyword}
                            </span>
                          )}
                        </div>
                        {ci.subtitle && (
                          <div className="text-[10px] text-slate-500 truncate mt-0.5">
                            {ci.subtitle}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const bannerPayload = {
                              ...ci,
                              triggerId: `ci-manual-${Date.now()}`,
                            };
                            setActiveCutinBanner(bannerPayload);
                            syncMetaDoc('cutin', { cutinBanner: bannerPayload });
                            if (cutinBannerTimerRef.current)
                              clearTimeout(cutinBannerTimerRef.current);
                            const dur =
                              Math.max(1, Number(bannerPayload.duration) || 4) * 1000;
                            cutinBannerTimerRef.current = setTimeout(
                              () => setActiveCutinBanner(null),
                              dur
                            );
                          }}
                          className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-[10px]"
                        >
                          ▶ 송출
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextList = cutinPresets.filter((item) => item.id !== ci.id);
                            setCutinPresets(nextList);
                            syncMetaDoc('stage', { cutinPresets: nextList });
                          }}
                          className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-1.5 bg-slate-50/80 p-2 rounded-lg">
                  <div className="font-extrabold text-sky-800 text-[11px]">
                    + 새 컷인 프리셋 등록
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newCutinTitle}
                      onChange={(e) => setNewCutinTitle(e.target.value)}
                      placeholder="컷인 메인 타이틀"
                      className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      value={newCutinTrigger}
                      onChange={(e) => setNewCutinTrigger(e.target.value)}
                      placeholder="자동 발동 키워드 (예: 대성공)"
                      className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                  </div>
                  <input
                    type="text"
                    value={newCutinSubtitle}
                    onChange={(e) => setNewCutinSubtitle(e.target.value)}
                    placeholder="하단 서브 연출 문구..."
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={newCutinStyle}
                      onChange={(e) => setNewCutinStyle(e.target.value)}
                      className="bg-white border border-slate-300 rounded px-1.5 py-1 text-[11px]"
                    >
                      <option value="banner">가로 배너형</option>
                      <option value="center">중앙 일러스트형</option>
                      <option value="flash">전체 화면 플래시</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={newCutinDuration}
                      onChange={(e) => setNewCutinDuration(parseInt(e.target.value, 10) || 4)}
                      title="유지 시간(초)"
                      className="w-12 bg-white border border-slate-300 rounded px-1 py-1 text-center font-mono text-[11px]"
                    />
                    <input
                      type="color"
                      value={newCutinColor}
                      onChange={(e) => setNewCutinColor(e.target.value)}
                      className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                    />
                    <label className="px-2 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 text-[10px] font-bold text-sky-700 cursor-pointer">
                      이미지 첨부
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const comp = await compressImageForSync(f, 960, 0.8);
                          setNewCutinImage(comp);
                          showToast('컷인 이미지가 첨부되었습니다.');
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newCutinTitle.trim()) {
                          showToast('컷인 타이틀을 입력해 주세요.');
                          return;
                        }
                        const created = {
                          id: `cutin-${Date.now()}`,
                          title: newCutinTitle.trim(),
                          subtitle: newCutinSubtitle.trim(),
                          imageUrl: newCutinImage,
                          triggerKeyword: newCutinTrigger.trim(),
                          style: newCutinStyle,
                          duration: newCutinDuration,
                          accentColor: newCutinColor,
                        };
                        const nextList = [created, ...cutinPresets];
                        setCutinPresets(nextList);
                        syncMetaDoc('stage', { cutinPresets: nextList });
                        setNewCutinTitle('');
                        setNewCutinSubtitle('');
                        setNewCutinImage('');
                        setNewCutinTrigger('');
                        showToast('새 컷인이 등록되었습니다.');
                      }}
                      className="ml-auto px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px]"
                    >
                      등록
                    </button>
                  </div>
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 13. INVESTIGATOR CHARACTER SHEET & COCOFOLIA JSON FLOATING WINDOW */}
          {sheetWindowOpen && activeChar && (
            <MapFloatingWindow
              title={`탐사자 시트 — ${activeChar.name}`}
              icon={<FileText className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 75 }}
              initialWidth={440}
              onClose={() => setSheetWindowOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-lg border border-slate-300 font-bold text-[11px]">
                  {[
                    { id: 'standing', label: '표정 · 스탠딩' },
                    { id: 'stats', label: '특성치 · 기능치' },
                    { id: 'json', label: '코코포리아 JSON' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSheetTab(t.id)}
                      className={`py-1 rounded transition ${
                        sheetTab === t.id
                          ? 'bg-sky-600 text-white font-extrabold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {sheetTab === 'standing' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={activeChar.name}
                        onChange={(e) => {
                          const updated = { ...activeChar, name: e.target.value };
                          setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                          syncCharacterDoc(updated);
                        }}
                        className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 font-extrabold text-xs"
                      />
                      <input
                        type="color"
                        value={activeChar.color || '#0284c7'}
                        onChange={(e) => {
                          const updated = { ...activeChar, color: e.target.value };
                          setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                          syncCharacterDoc(updated);
                        }}
                        className="w-7 h-7 border-0 bg-transparent cursor-pointer"
                      />
                      <label className="flex items-center gap-1 text-[10px] font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeChar.showCutinStanding !== false}
                          onChange={(e) => {
                            const updated = {
                              ...activeChar,
                              showCutinStanding: e.target.checked,
                            };
                            setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                            syncCharacterDoc(updated);
                          }}
                        />
                        <span>대사창 스탠딩</span>
                      </label>
                    </div>

                    <div className="max-h-52 overflow-y-auto space-y-1.5">
                      {(activeChar.expressions || []).map((ex) => {
                        const isActiveExpr = activeChar.expression === ex.id;
                        const hasImg = Boolean(personalStandings?.[activeChar.id]?.[ex.id]);
                        return (
                          <div
                            key={ex.id}
                            className={`p-2 rounded border flex items-center justify-between gap-2 ${
                              isActiveExpr
                                ? 'bg-sky-50 border-sky-500'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const updated = { ...activeChar, expression: ex.id };
                                setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                                syncCharacterDoc(updated);
                              }}
                              className="font-extrabold text-sky-800 text-left"
                            >
                              {ex.label} {isActiveExpr ? '(현재 적용)' : ''}
                            </button>
                            <div className="flex items-center gap-1">
                              <label className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold cursor-pointer">
                                {hasImg ? '이미지 교체' : '이미지 등록'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const reader = new FileReader();
                                    reader.onload = () => {
                                      setPersonalStandings((prev) => ({
                                        ...prev,
                                        [activeChar.id]: {
                                          ...(prev[activeChar.id] || {}),
                                          [ex.id]: String(reader.result || ''),
                                        },
                                      }));
                                      showToast(`${ex.label} 스탠딩 이미지가 등록되었습니다.`);
                                    };
                                    reader.readAsDataURL(f);
                                  }}
                                />
                              </label>
                              {hasImg && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPersonalStandings((prev) => ({
                                      ...prev,
                                      [activeChar.id]: {
                                        ...(prev[activeChar.id] || {}),
                                        [ex.id]: '',
                                      },
                                    }));
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]"
                                >
                                  해제
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200">
                      <input
                        type="text"
                        value={newExprLabel}
                        onChange={(e) => setNewExprLabel(e.target.value)}
                        placeholder="새 표정 태그 (예: @미소)"
                        className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const raw = newExprLabel.trim();
                          if (!raw) return;
                          const formatted = raw.startsWith('@') ? raw : `@${raw}`;
                          const id = `expr-${Date.now()}`;
                          const updated = {
                            ...activeChar,
                            expressions: [
                              ...(activeChar.expressions || []),
                              { id, label: formatted },
                            ],
                          };
                          setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                          syncCharacterDoc(updated);
                          setNewExprLabel('');
                        }}
                        className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                      >
                        + 표정 추가
                      </button>
                    </div>
                  </div>
                )}

                {sheetTab === 'stats' && (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    <div className="grid grid-cols-4 gap-1.5">
                      {['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'].map((stKey) => (
                        <div
                          key={stKey}
                          className="p-1.5 rounded bg-slate-50 border border-slate-200 text-center"
                        >
                          <div className="text-[10px] font-extrabold text-slate-500">{stKey}</div>
                          <input
                            type="number"
                            value={activeChar.stats?.[stKey] ?? 50}
                            onChange={(e) => {
                              const nextStats = {
                                ...(activeChar.stats || {}),
                                [stKey]: parseInt(e.target.value, 10) || 0,
                              };
                              const derived = computeCoc7Derived(nextStats);
                              const updated = {
                                ...activeChar,
                                stats: nextStats,
                                hp: { cur: Math.min(activeChar.hp.cur, derived.maxHp), max: derived.maxHp },
                                mp: { cur: Math.min(activeChar.mp.cur, derived.maxMp), max: derived.maxMp },
                              };
                              setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                              syncCharacterDoc(updated);
                            }}
                            className="w-full text-center font-mono font-extrabold text-slate-900 bg-white border border-slate-300 rounded mt-0.5 py-0.5"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <div className="font-extrabold text-sky-800 text-[11px]">
                        기능치 목록 (클릭 시 즉시 판정 · 체크 시 성장 표시)
                      </div>
                      {Object.entries(activeChar.skills || {}).map(([skName, skVal]) => (
                        <div
                          key={skName}
                          className="px-2 py-1 rounded bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(activeChar.checkedSkills?.[skName])}
                              onChange={(e) => {
                                const updated = {
                                  ...activeChar,
                                  checkedSkills: {
                                    ...(activeChar.checkedSkills || {}),
                                    [skName]: e.target.checked,
                                  },
                                };
                                setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                                syncCharacterDoc(updated);
                              }}
                            />
                            <span className="font-bold text-slate-800">{skName}</span>
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              value={skVal}
                              onChange={(e) => {
                                const updated = {
                                  ...activeChar,
                                  skills: {
                                    ...(activeChar.skills || {}),
                                    [skName]: parseInt(e.target.value, 10) || 0,
                                  },
                                };
                                setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                                syncCharacterDoc(updated);
                              }}
                              className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-center font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => executeChatOrCommand(`CC<=${skVal} ${skName}`)}
                              className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold"
                            >
                              판정
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200">
                      <input
                        type="text"
                        value={newSkillName}
                        onChange={(e) => setNewSkillName(e.target.value)}
                        placeholder="새 기능명 (예: 오컬트)"
                        className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                      />
                      <input
                        type="number"
                        value={newSkillVal}
                        onChange={(e) => setNewSkillVal(parseInt(e.target.value, 10) || 50)}
                        className="w-14 bg-slate-50 border border-slate-300 rounded px-1 py-1 text-center font-mono text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSkillName.trim()) return;
                          const updated = {
                            ...activeChar,
                            skills: {
                              ...(activeChar.skills || {}),
                              [newSkillName.trim()]: newSkillVal,
                            },
                          };
                          setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                          syncCharacterDoc(updated);
                          setNewSkillName('');
                        }}
                        className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                      >
                        + 추가
                      </button>
                    </div>
                  </div>
                )}

                {sheetTab === 'json' && (
                  <div className="space-y-2">
                    <textarea
                      rows={6}
                      value={cocofoliaJsonInput}
                      onChange={(e) => setCocofoliaJsonInput(e.target.value)}
                      placeholder='코코포리아 "캐릭터 출력" JSON 텍스트를 붙여넣으세요...'
                      className="w-full bg-slate-50 border border-slate-300 rounded p-2 font-mono text-[11px]"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const exportObj = {
                            kind: 'character',
                            data: {
                              name: activeChar.name,
                              commands: activeChar.paletteText,
                              status: [
                                { label: 'HP', value: activeChar.hp.cur, max: activeChar.hp.max },
                                { label: 'MP', value: activeChar.mp.cur, max: activeChar.mp.max },
                                { label: 'SAN', value: activeChar.san.cur, max: activeChar.san.max },
                                { label: '행운', value: activeChar.luck.cur, max: activeChar.luck.max },
                              ],
                              params: Object.entries({
                                ...(activeChar.stats || {}),
                                ...(activeChar.skills || {}),
                              }).map(([label, value]) => ({ label, value: String(value) })),
                            },
                          };
                          navigator.clipboard?.writeText(JSON.stringify(exportObj));
                          showToast('코코포리아 호환 JSON이 클립보드에 복사되었습니다.');
                        }}
                        className="px-2.5 py-1.5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-800"
                      >
                        현재 시트 JSON 복사
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(cocofoliaJsonInput);
                            const d = parsed.data || parsed;
                            const nextStats = { ...(activeChar.stats || {}) };
                            const nextSkills = { ...(activeChar.skills || {}) };
                            (d.params || []).forEach((p) => {
                              const num = parseInt(p.value, 10);
                              if (Number.isNaN(num)) return;
                              if (nextStats[p.label] !== undefined) nextStats[p.label] = num;
                              else nextSkills[p.label] = num;
                            });
                            const findSt = (lbl, fallback) =>
                              (d.status || []).find((s) => s.label === lbl) || fallback;
                            const hpS = findSt('HP', activeChar.hp);
                            const mpS = findSt('MP', activeChar.mp);
                            const sanS = findSt('SAN', activeChar.san);
                            const luckS = findSt('행운', activeChar.luck);
                            const updated = {
                              ...activeChar,
                              name: d.name || activeChar.name,
                              color: d.color || activeChar.color,
                              paletteText: d.commands || activeChar.paletteText,
                              stats: nextStats,
                              skills: nextSkills,
                              hp: { cur: Number(hpS.value ?? hpS.cur) || 10, max: Number(hpS.max) || 10 },
                              mp: { cur: Number(mpS.value ?? mpS.cur) || 10, max: Number(mpS.max) || 10 },
                              san: { cur: Number(sanS.value ?? sanS.cur) || 50, max: Number(sanS.max) || 99 },
                              luck: { cur: Number(luckS.value ?? luckS.cur) || 50, max: Number(luckS.max) || 99 },
                            };
                            setCharacters((prev) => ({ ...prev, [activeChar.id]: updated }));
                            syncCharacterDoc(updated);
                            setCocofoliaJsonInput('');
                            showToast(`'${updated.name}' 코코포리아 시트를 불러왔습니다.`);
                          } catch {
                            showToast('유효한 코코포리아 JSON 형식이 아닙니다.');
                          }
                        }}
                        className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold"
                      >
                        JSON 불러오기 적용
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 14. INTERNAL SESSION LOG VIEWER FLOATING WINDOW */}
          {logViewerOpen && (
            <MapFloatingWindow
              title="세션 역극 로그 뷰어"
              icon={<ScrollIcon className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 300, y: 85 }}
              initialWidth={460}
              onClose={() => setLogViewerOpen(false)}
              headerExtra={
                <label
                  title="이전 세션 HTML / TXT 로그 파일 불러오기"
                  className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700 font-bold text-[10px] cursor-pointer"
                >
                  로그 파일 열기
                  <input
                    type="file"
                    accept=".html,.htm,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const raw = String(reader.result || '');
                        const docEl = new DOMParser().parseFromString(raw, 'text/html');
                        const lines = (docEl.body?.innerText || raw)
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean)
                          .map((line, i) => ({
                            id: `up-${i}`,
                            channelId: 'uploaded',
                            senderName: '외부 로그',
                            text: line,
                            time: '',
                          }));
                        setUploadedLogEntries(lines);
                        setLogChannelFilter('uploaded');
                        showToast(`'${f.name}' 로그(${lines.length}줄)를 불러왔습니다.`);
                      };
                      reader.readAsText(f, 'utf-8');
                    }}
                  />
                </label>
              }
            >
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    placeholder="대화 내용 또는 캐릭터명 검색..."
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                  />
                  <select
                    value={logChannelFilter}
                    onChange={(e) => setLogChannelFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="all">현재 세션 전체</option>
                    {visibleChannels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                    {uploadedLogEntries.length > 0 && (
                      <option value="uploaded">불러온 외부 로그</option>
                    )}
                  </select>
                </div>

                <div className="max-h-64 overflow-y-auto space-y-1.5 bg-slate-50 p-2 rounded border border-slate-200">
                  {(logChannelFilter === 'uploaded'
                    ? uploadedLogEntries
                    : messages.filter(
                        (m) =>
                          (!m.allowedSeats || isGm || m.allowedSeats.includes(userRole)) &&
                          (logChannelFilter === 'all' || m.channelId === logChannelFilter)
                      )
                  )
                    .filter((entry) => {
                      if (!logSearchQuery.trim()) return true;
                      const q = logSearchQuery.toLowerCase();
                      return (
                        (entry.text || '').toLowerCase().includes(q) ||
                        (entry.senderName || '').toLowerCase().includes(q)
                      );
                    })
                    .map((entry) => (
                      <div
                        key={entry.id}
                        className="p-1.5 rounded bg-white border border-slate-200 text-[11px]"
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="font-extrabold text-sky-800">{entry.senderName}</span>
                          <span>{entry.time}</span>
                        </div>
                        <div className="text-slate-800 whitespace-pre-wrap mt-0.5">
                          {entry.text}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* SLIDING BOTTOM STAGE & GM TOOLBAR (WHITE + SKY-BLUE + COOL-GREY) */}
          <div
            onMouseEnter={() => {
              if (uiEditMode) setHoveredUiSpecKey('bottomBarBg');
            }}
            onMouseLeave={() => {
              if (uiEditMode)
                setHoveredUiSpecKey((prev) => (prev === 'bottomBarBg' ? null : prev));
            }}
            onClick={(e) => {
              if (uiEditMode && !e.target.closest('button')) {
                e.stopPropagation();
                setEditingUiSlot('bottomBarBg');
              }
            }}
            style={{
              left: leftDockOpen ? `${leftDockWidth + 12}px` : '16px',
              transform: bottomDockOpen ? 'translateY(0)' : 'translateY(140%)',
              ...getCustomBgStyle(personalUiTheme.bottomBarBg, 0.9),
            }}
            className={`no-board-zoom absolute bottom-3 z-30 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-1.5 shadow-lg transition-all duration-200 ${
              uiEditMode
                ? 'ring-2 ring-sky-500 cursor-pointer hover:ring-blue-600'
                : ''
            }`}
          >
            {uiEditMode && (
              <span className="pointer-events-none absolute -top-5 left-2 px-1.5 py-0.2 rounded bg-sky-600 text-white font-extrabold text-[9px] shadow">
                하단 바 ({UI_SKIN_SPECS.bottomBarBg.size})
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setBoardPan({ x: 0, y: 0 });
                setBoardZoom(1);
              }}
              className="px-2 py-1 rounded bg-slate-100 hover:bg-sky-50 border border-slate-300 text-[11px] font-bold text-slate-800"
            >
              시점 ({Math.round(boardZoom * 100)}%)
            </button>

            <button
              type="button"
              onClick={() => setPingMode((v) => !v)}
              title="맵 핑 찍기 모드 (또는 Alt + 보드 클릭)"
              className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                pingMode
                  ? 'bg-sky-600 text-white border-sky-700'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-sky-50'
              }`}
            >
              <Pin className="w-3 h-3" />
              <span>핑</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTacticalGrid((v) => !v)}
              title="50px 전술 격자 표시 토글"
              className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                showTacticalGrid
                  ? 'bg-sky-600 text-white border-sky-700'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-sky-50'
              }`}
            >
              <GridIcon className="w-3 h-3" />
              <span>격자</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRulerMode((v) => !v);
                setRulerLine(null);
              }}
              title="거리 측정 자 (또는 Shift + 드래그)"
              className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                rulerMode
                  ? 'bg-blue-600 text-white border-blue-700'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-sky-50'
              }`}
            >
              <RulerIcon className="w-3 h-3" />
              <span>거리</span>
            </button>

            <div className="h-4 w-px bg-slate-300" />

            <button
              type="button"
              onClick={() => setTurnTrackerOpen((v) => !v)}
              title={
                isGm
                  ? 'GM 턴 트래커 설정 및 게임 턴 UI 켜기/끄기'
                  : '현재 행동순 턴 UI 표시 토글'
              }
              className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                turnTrackerOpen || turnTrackerActive
                  ? 'bg-sky-600 text-white border-sky-700'
                  : 'bg-slate-100 hover:bg-sky-50 text-sky-800 border-slate-300'
              }`}
            >
              <ClockIcon className="w-3 h-3" />
              <span>턴 트래커</span>
            </button>

            {isGm && (
              <button
                type="button"
                onClick={() => setSceneListOpen((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                  sceneListOpen
                    ? 'bg-sky-600 text-white border-sky-700 font-extrabold'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-800 border-slate-300'
                }`}
              >
                <Layers className="w-3 h-3 text-sky-600" />
                <span>장면 목록</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCutinListOpen((v) => !v)}
              className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
                cutinListOpen
                  ? 'bg-blue-600 text-white border-blue-700 font-extrabold'
                  : 'bg-slate-100 hover:bg-sky-50 text-slate-800 border-slate-300'
              }`}
            >
              <Film className="w-3 h-3 text-blue-600" />
              <span>컷인 목록</span>
            </button>

            {isGm && (
              <>
                <button
                  type="button"
                  onClick={() => setMapLayerModalOpen(true)}
                  className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-[11px] font-extrabold text-sky-800 flex items-center gap-1"
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>맵 전경/배경</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextR = roundCount + 1;
                    setRoundCount(nextR);
                    syncMetaDoc('stage', { roundCount: nextR });
                  }}
                  className="px-2 py-1 rounded bg-slate-100 hover:bg-sky-50 border border-slate-300 text-[11px] font-extrabold text-blue-700"
                >
                  {roundCount}R (+1)
                </button>
              </>
            )}
          </div>
        </main>

        {/* --------------------------------------------------------------------
            SLIDING & RESIZABLE LEFT DOCK: HANDOUT ARCHIVE & CROSS-VERIFICATION
            -------------------------------------------------------------------- */}
        <aside
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            if (uiEditMode) setHoveredUiSpecKey('handoutDockBg');
          }}
          onMouseLeave={() => {
            if (uiEditMode)
              setHoveredUiSpecKey((prev) => (prev === 'handoutDockBg' ? null : prev));
          }}
          onClick={(e) => {
            if (uiEditMode && !e.target.closest('button')) {
              setEditingUiSlot('handoutDockBg');
            }
          }}
          style={{
            width: `${leftDockWidth}px`,
            transform: leftDockOpen ? 'translateX(0)' : 'translateX(-100%)',
            ...getCustomBgStyle(personalUiTheme.handoutDockBg, 0.92),
          }}
          className={`no-board-zoom absolute left-0 top-0 bottom-0 bg-white/95 backdrop-blur-md border-r border-slate-300 z-30 flex flex-col transition-transform duration-200 shadow-lg ${
            uiEditMode
              ? 'ring-2 ring-inset ring-sky-500 cursor-pointer hover:ring-blue-600'
              : ''
          }`}
        >
          {uiEditMode && (
            <div className="bg-sky-600 text-white text-[10px] font-extrabold text-center py-0.5 shrink-0">
              클릭하여 단서함 스킨 변경 ({UI_SKIN_SPECS.handoutDockBg.size})
            </div>
          )}

          {leftDockOpen && (
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const startX = e.clientX;
                const origW = leftDockWidth;
                const onMove = (mv) => {
                  const nextW = Math.max(220, Math.min(460, origW + (mv.clientX - startX)));
                  setLeftDockWidth(nextW);
                };
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              title="드래그하여 단서 보관함 너비 조절"
              className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-sky-500/50 transition z-40"
            />
          )}

          <button
            type="button"
            onClick={() => setLeftDockOpen((v) => !v)}
            title={leftDockOpen ? '단서 보관함 접기' : '단서 보관함 열기'}
            className="absolute -right-6 top-1/2 -translate-y-1/2 w-6 h-14 bg-white border border-l-0 border-slate-300 rounded-r-lg flex items-center justify-center text-sky-700 hover:bg-sky-50 shadow-md"
          >
            {leftDockOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 font-black text-xs text-sky-800 min-w-0">
              <BookOpen className="w-4 h-4 text-sky-600 shrink-0" />
              <span className="truncate">단서 · 교차 검증함</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCrossVerifyMode((v) => !v);
                  setCrossVerifyPair([]);
                }}
                title="두 단서를 선택하여 연관성 교차 검증"
                className={`px-2 py-1 rounded font-extrabold text-[10px] border transition ${
                  crossVerifyMode
                    ? 'bg-blue-600 text-white border-blue-700'
                    : 'bg-white hover:bg-sky-50 text-sky-700 border-sky-300'
                }`}
              >
                교차검증
              </button>
              {isGm && (
                <button
                  type="button"
                  onClick={() => setHandoutEditorOpen(true)}
                  className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>작성</span>
                </button>
              )}
            </div>
          </div>

          <div className="px-2 pt-2 pb-1.5 border-b border-slate-200 flex flex-wrap gap-1 text-[11px] font-bold bg-white">
            {[
              { id: 'all', label: '전체' },
              { id: 'public', label: '공개 단서' },
              { id: 'secret', label: '비밀 HO' },
              ...(isGm ? [{ id: 'gm_all', label: '비공개 포함 전체' }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHandoutFilter(tab.id)}
                className={`px-2 py-1 rounded transition ${
                  handoutFilter === tab.id
                    ? 'bg-sky-600 text-white font-extrabold'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Cross-Verification Active Bar */}
          {crossVerifyMode && (
            <div className="p-2.5 bg-sky-50 border-b border-sky-200 space-y-1.5 text-[11px]">
              <div className="font-extrabold text-sky-800 flex items-center justify-between">
                <span>🔍 교차 검증 모드 ({crossVerifyPair.length}/2 선택됨)</span>
                <button
                  type="button"
                  onClick={() => {
                    setCrossVerifyMode(false);
                    setCrossVerifyPair([]);
                  }}
                  className="text-slate-500 hover:text-slate-900"
                >
                  닫기
                </button>
              </div>
              <p className="text-[10px] text-slate-600">
                아래 목록에서 비교할 단서 2개를 차례로 클릭하세요.
              </p>
              {crossVerifyPair.length === 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const cA = handouts.find((h) => h.id === crossVerifyPair[0]);
                    const cB = handouts.find((h) => h.id === crossVerifyPair[1]);
                    if (cA && cB) {
                      const entry = {
                        id: `cv-${Date.now()}`,
                        clueAId: cA.id,
                        clueBId: cB.id,
                        summary: `[${cA.title}] ↔ [${cB.title}] 교차 대조 완료`,
                      };
                      const nextLinks = [entry, ...verifiedLinks];
                      setVerifiedLinks(nextLinks);
                      syncMetaDoc('stage', { verifiedLinks: nextLinks });
                      executeChatOrCommand(
                        `[단서 교차 검증 실행] "${cA.title}" ↔ "${cB.title}" 항목을 대조했습니다.`
                      );
                    }
                    setCrossVerifyPair([]);
                    setCrossVerifyMode(false);
                  }}
                  className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-extrabold shadow"
                >
                  선택한 2개 단서 교차 검증 확정 ▶
                </button>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 min-w-0 bg-slate-50/70">
            {visibleHandouts.map((ho) => {
              const isPublic = ho.visibility.includes('all');
              const isGmOnly = ho.visibility.includes('gm');
              const badgeText = isPublic
                ? '전체 공개'
                : isGmOnly
                ? 'GM 비공개'
                : `비밀 ${ho.visibility.map((v) => v.toUpperCase()).join('/')}`;
              const badgeStyle = isPublic
                ? 'bg-sky-100 text-sky-800 border-sky-300'
                : isGmOnly
                ? 'bg-rose-100 text-rose-800 border-rose-300'
                : 'bg-indigo-100 text-indigo-800 border-indigo-300';
              const isSelected = activeHandoutId === ho.id;
              const isCrossPicked = crossVerifyPair.includes(ho.id);
              const isConfirmedByMe = (ho.acknowledgedBy || []).includes(userRole);

              return (
                <button
                  key={ho.id}
                  type="button"
                  onClick={() => {
                    if (crossVerifyMode) {
                      setCrossVerifyPair((prev) =>
                        prev.includes(ho.id)
                          ? prev.filter((id) => id !== ho.id)
                          : prev.length >= 2
                          ? [prev[1], ho.id]
                          : [...prev, ho.id]
                      );
                      return;
                    }
                    setActiveHandoutId(ho.id);
                  }}
                  className={`w-full text-left p-2.5 rounded-lg border transition flex flex-col gap-1.5 min-w-0 shadow-2xs ${
                    isCrossPicked
                      ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-300'
                      : isSelected
                      ? 'bg-sky-50 border-sky-500'
                      : 'bg-white border-slate-200 hover:border-sky-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold shrink-0 ${badgeStyle}`}
                    >
                      {badgeText}
                    </span>
                    {isPublic && (
                      <span className="text-[10px] font-bold text-slate-500 shrink-0">
                        {isGm
                          ? `확인 ${(ho.acknowledgedBy || []).length}/4`
                          : isConfirmedByMe
                          ? '✓ 확인됨'
                          : '미확인'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 truncate w-full">
                    {ho.title}
                  </div>
                </button>
              );
            })}

            {verifiedLinks.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1">
                <div className="text-[10px] font-mono font-extrabold text-sky-700 uppercase">
                  VERIFIED LINKS ({verifiedLinks.length})
                </div>
                {verifiedLinks.slice(0, 4).map((vl) => (
                  <div
                    key={vl.id}
                    className="p-2 rounded bg-white border border-sky-200 text-[10px] text-slate-700 leading-snug"
                  >
                    {vl.summary}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* --------------------------------------------------------------------
            FIXED RIGHT CHAT & DICE DOCK (SF WHITE + SKY-BLUE + COOL-GREY)
            -------------------------------------------------------------------- */}
        <aside
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            if (uiEditMode) setHoveredUiSpecKey('chatBg');
          }}
          onMouseLeave={() => {
            if (uiEditMode) setHoveredUiSpecKey((prev) => (prev === 'chatBg' ? null : prev));
          }}
          onClick={(e) => {
            if (uiEditMode && !e.target.closest('button, input, select, textarea, label')) {
              setEditingUiSlot('chatBg');
            }
          }}
          style={{
            ...getCustomBgStyle(personalUiTheme.chatBg, 0.9),
          }}
          className={`no-board-zoom w-80 sm:w-96 shrink-0 bg-white/95 border-l border-slate-300 z-30 flex flex-col relative shadow-lg ${
            uiEditMode
              ? 'ring-2 ring-inset ring-sky-500 cursor-pointer hover:ring-blue-600'
              : ''
          }`}
        >
          {uiEditMode && (
            <div className="bg-sky-600 text-white text-[10px] font-extrabold text-center py-0.5">
              클릭하여 채팅창 스킨 변경 ({UI_SKIN_SPECS.chatBg.size})
            </div>
          )}

          {/* Channel Tabs + Role-Restricted Add Button */}
          <div className="px-2 pt-2 bg-slate-100 border-b border-slate-300 flex items-center gap-1 overflow-x-auto relative">
            {visibleChannels.map((ch) => {
              const active = activeChannelId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannelId(ch.id)}
                  className={`px-3 py-2 text-xs font-extrabold border-b-2 shrink-0 transition ${
                    active
                      ? 'border-sky-600 text-sky-700 bg-white rounded-t-md'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {ch.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setNewChannelType('whisper');
                setNewChannelTargets(isGm ? ['ho1'] : [userRole]);
                setAddChannelOpen((v) => !v);
              }}
              title={isGm ? '탭 추가 (공용/다중 귓말)' : '귓말 탭 추가'}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Add Channel Popover */}
          {addChannelOpen && (
            <div className="p-2.5 bg-sky-50 border-b border-sky-200 space-y-2 text-xs text-slate-900">
              <div className="flex items-center justify-between font-extrabold text-sky-800">
                <span>
                  {isGm ? '새 채팅 탭 추가 (GM 다중 대상 선택)' : '새 귓속말 탭 추가 (플레이어)'}
                </span>
                <button
                  type="button"
                  onClick={() => setAddChannelOpen(false)}
                  className="text-slate-400 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isGm ? (
                  <select
                    value={newChannelType}
                    onChange={(e) => setNewChannelType(e.target.value)}
                    className="bg-white border border-slate-300 rounded px-2 py-1"
                  >
                    <option value="whisper">비밀/귓말 탭</option>
                    <option value="public">공용 탭</option>
                  </select>
                ) : (
                  <span className="px-2 py-1 rounded bg-white border border-sky-300 text-sky-700 font-bold">
                    귓말 전용
                  </span>
                )}

                {(newChannelType === 'whisper' || !isGm) && (
                  <div className="flex items-center gap-1">
                    {['ho1', 'ho2', 'ho3', 'ho4'].map((hoKey) => {
                      const active = isGm
                        ? newChannelTargets.includes(hoKey)
                        : userRole === hoKey;
                      return (
                        <button
                          key={hoKey}
                          type="button"
                          disabled={!isGm}
                          onClick={() => {
                            if (!isGm) return;
                            setNewChannelTargets((prev) =>
                              prev.includes(hoKey)
                                ? prev.length > 1
                                  ? prev.filter((k) => k !== hoKey)
                                  : prev
                                : [...prev, hoKey]
                            );
                          }}
                          className={`px-2 py-1 rounded border text-[10px] font-extrabold transition ${
                            active
                              ? 'bg-sky-600 border-sky-700 text-white'
                              : 'bg-white border-slate-300 text-slate-500'
                          }`}
                        >
                          {hoKey.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="탭 이름 (미입력 시 자동 생성)"
                  className="flex-1 min-w-0 bg-white border border-slate-300 rounded px-2 py-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    const effectiveType = isGm ? newChannelType : 'whisper';
                    const targets = isGm ? newChannelTargets : [userRole];
                    const label =
                      newChannelName.trim() ||
                      (effectiveType === 'whisper'
                        ? `비밀(${targets.map((t) => t.toUpperCase()).join('·')})`
                        : '서브탭');
                    const created = {
                      id: `ch-${Date.now()}`,
                      label,
                      type: effectiveType,
                      ...(effectiveType === 'whisper' ? { targetSeats: targets } : {}),
                    };
                    const nextChannels = [...channels, created];
                    setChannels(nextChannels);
                    syncMetaDoc('stage', { channels: nextChannels });
                    setActiveChannelId(created.id);
                    setNewChannelName('');
                    setAddChannelOpen(false);
                  }}
                  className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold"
                >
                  추가
                </button>
              </div>
            </div>
          )}

          {/* Chat Message Feed */}
          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50/80">
            {activeMessages.map((msg) => (
              <MemoChatMessageItem
                key={msg.id}
                msg={msg}
                characters={characters}
                currentUserId={currentUser?.id}
                isGm={isGm}
                adjustCharacterVital={adjustCharacterVital}
                executeChatOrCommand={executeChatOrCommand}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
              />
            ))}
          </div>

          {/* Live Typing Indicator Bar */}
          {activeTypingUsersInChannel.length > 0 && (
            <div className="px-3 py-1 bg-sky-50 border-t border-sky-200 text-[10px] text-sky-700 font-bold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
              <span>{activeTypingUsersInChannel.join(', ')}님이 입력 중...</span>
            </div>
          )}

          {/* Cocofolia-Style Speaker Bar + Inline Autocomplete + Taller Multi-Line Composer */}
          <div
            onMouseEnter={() => {
              if (uiEditMode) setHoveredUiSpecKey('composerBg');
            }}
            onMouseLeave={() => {
              if (uiEditMode)
                setHoveredUiSpecKey((prev) => (prev === 'composerBg' ? null : prev));
            }}
            onClick={(e) => {
              if (uiEditMode && !e.target.closest('button, select, textarea, label')) {
                e.stopPropagation();
                setEditingUiSlot('composerBg');
              }
            }}
            style={getCustomBgStyle(personalUiTheme.composerBg, 0.9)}
            className={`p-2.5 bg-slate-100 border-t border-slate-300 space-y-2 relative ${
              uiEditMode
                ? 'ring-2 ring-inset ring-blue-600 cursor-pointer hover:ring-sky-500'
                : ''
            }`}
          >
            {uiEditMode && (
              <div className="bg-blue-600 text-white text-[10px] font-extrabold text-center py-0.5 rounded">
                클릭하여 입력창 스킨 변경 ({UI_SKIN_SPECS.composerBg.size})
              </div>
            )}

            {/* Inline Chat Palette Autocomplete Dropdown */}
            {inlineAutocompleteOptions.length > 0 && (
              <div className="absolute left-2.5 right-2.5 bottom-full mb-1 bg-white border border-sky-500 rounded-lg shadow-2xl overflow-hidden z-40 text-xs">
                <div className="px-2.5 py-1 bg-sky-50 border-b border-sky-200 text-[10px] font-extrabold text-sky-700 flex items-center justify-between">
                  <span>팔레트 · 기능치 자동완성</span>
                  <span className="text-slate-500">클릭하여 입력</span>
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-200">
                  {inlineAutocompleteOptions.map((opt, idx) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setChatInput(opt)}
                      className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between transition ${
                        idx === autocompleteIndex
                          ? 'bg-sky-100 text-sky-900 font-bold'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate font-mono text-[11px]">{opt}</span>
                      <span className="text-[10px] text-sky-600 font-bold shrink-0 ml-2">선택</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={activeCharId}
                  onChange={(e) => setActiveCharId(e.target.value)}
                  className="bg-white border border-slate-300 rounded px-2 py-1 text-xs font-extrabold text-slate-900 max-w-[165px] truncate"
                >
                  {Object.values(characters)
                    .filter((c) => isGm || c.ownerSeat === userRole)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-[10px] font-extrabold text-sky-800">
                  {activeChar?.expressions?.find((ex) => ex.id === activeChar.expression)?.label ||
                    '@기본'}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {isGm && (
                  <label
                    title="GM 시크릿 다이스 (보드에 주사위가 굴러가지 않고 GM만 결과 확인)"
                    className={`px-1.5 py-1 rounded border text-[10px] font-extrabold cursor-pointer ${
                      secretDiceMode
                        ? 'bg-rose-600 border-rose-700 text-white'
                        : 'bg-white border-slate-300 text-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={secretDiceMode}
                      onChange={(e) => setSecretDiceMode(e.target.checked)}
                      className="hidden"
                    />
                    시크릿
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => setSheetWindowOpen((v) => !v)}
                  title="탐사자 시트 · 성장 · 코코포리아 JSON 창 열기"
                  className={`p-1.5 rounded border ${
                    sheetWindowOpen
                      ? 'bg-sky-600 text-white border-sky-700'
                      : 'bg-white hover:bg-sky-50 text-slate-700 border-slate-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setPaletteWindowOpen((v) => !v)}
                  title="코코포리아형 채팅 팔레트 열기"
                  className={`p-1.5 rounded border ${
                    paletteWindowOpen
                      ? 'bg-sky-600 text-white border-sky-700'
                      : 'bg-white hover:bg-sky-50 text-sky-700 border-slate-300'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeChatOrCommand(chatInput);
                setChatInput('');
              }}
              className="flex flex-col gap-1.5"
            >
              <textarea
                rows={5}
                value={chatInput}
                onChange={(e) => handleChatInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    executeChatOrCommand(chatInput);
                    setChatInput('');
                  }
                }}
                placeholder="대사 또는 판정식 입력 (/, @ 입력 시 자동완성 · Enter 전송)"
                className="w-full min-h-[124px] bg-white border border-slate-300 rounded-md p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 resize-y leading-relaxed"
              />
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500">Enter 전송 · Shift+Enter 줄바꿈</span>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>전송</span>
                </button>
              </div>
            </form>
          </div>
        </aside>
      </div>

      {/* ======================================================================
          MODALS: SMARTEDITOR HANDOUT COMPOSER, PERSONAL VAULT, UI SKIN, MAP LAYER
          ====================================================================== */}

      {/* 1. SMARTEDITOR-STYLE HANDOUT COMPOSER MODAL */}
      {handoutEditorOpen && isGm && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden text-xs text-slate-900">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-sky-800">
                <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px]">
                  SmartEditor
                </span>
                <span>단서 · 핸드아웃 작성 및 배포</span>
              </div>
              <button
                type="button"
                onClick={() => setHandoutEditorOpen(false)}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5 max-h-[82vh] overflow-y-auto">
              {/* Row 1: Category & Visibility */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-600 w-16 shrink-0">카테고리</span>
                  <select
                    value={newHoCategory}
                    onChange={(e) => setNewHoCategory(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1.5"
                  >
                    <option value="신문기사DB">신문기사DB</option>
                    <option value="일기장DB">일기장DB</option>
                    <option value="검시소견DB">검시소견DB</option>
                    <option value="고문서DB">고문서DB</option>
                    <option value="비밀설정DB">비밀설정DB</option>
                  </select>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  <span className="font-bold text-slate-600 mr-1">공개대상:</span>
                  {[
                    { id: 'all', label: '전체공개' },
                    { id: 'ho1', label: 'HO1' },
                    { id: 'ho2', label: 'HO2' },
                    { id: 'ho3', label: 'HO3' },
                    { id: 'ho4', label: 'HO4' },
                    { id: 'gm', label: 'GM비공개' },
                  ].map((opt) => {
                    const active = newHoVisibility.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'all' || opt.id === 'gm') {
                            setNewHoVisibility([opt.id]);
                          } else {
                            const cleaned = newHoVisibility.filter(
                              (v) => v !== 'all' && v !== 'gm'
                            );
                            const next = cleaned.includes(opt.id)
                              ? cleaned.filter((v) => v !== opt.id)
                              : [...cleaned, opt.id];
                            setNewHoVisibility(next.length ? next : ['all']);
                          }
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                          active
                            ? 'bg-sky-600 text-white border-sky-700'
                            : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2: Title */}
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-600 w-16 shrink-0">제목</span>
                <input
                  type="text"
                  value={newHoTitle}
                  onChange={(e) => setNewHoTitle(e.target.value)}
                  placeholder="단서 또는 핸드아웃 제목을 입력하세요..."
                  className="flex-1 bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-bold"
                />
              </div>

              {/* Row 3: File / Image Attachment */}
              <div className="flex flex-wrap items-center gap-2 p-2 rounded bg-slate-50 border border-slate-200">
                <span className="font-bold text-slate-600">파일첨부:</span>
                <label className="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 text-sky-700 font-bold cursor-pointer">
                  📷 사진 업로드
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const comp = await compressImageForSync(f, 1024, 0.78);
                      setNewHoImageUrl(comp);
                      showToast('단서 이미지가 첨부되었습니다.');
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={newHoImageUrl}
                  onChange={(e) => setNewHoImageUrl(e.target.value)}
                  placeholder="또는 이미지 URL 입력..."
                  className="flex-1 min-w-[160px] bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                />
              </div>

              {/* Row 4: Quick DB Template Insertion */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-slate-600">정보첨부:</span>
                {[
                  {
                    label: '신문기사DB',
                    tpl: '[아컴 애드버타이저 특별호]\n사건 발생 일시 및 목격자 진술 요약 내용을 여기에 기록합니다.',
                  },
                  {
                    label: '일기장DB',
                    tpl: '10월 31일.\n그들은 지하실의 거울을 절대 덮지 말라고 경고했다. 하지만 오늘 밤 그 안에서 소리가 들렸다.',
                  },
                  {
                    label: '검시소견DB',
                    tpl: '[법의학 검시 소견서]\n사망 추정 시각: 자정 무렵. 외상은 없으나 혈중에서 미지의 결정체가 검출됨.',
                  },
                  {
                    label: '비밀설정DB',
                    tpl: '[탐사자 개별 비밀 설정 (HO)]\n당신만이 알고 있는 과거의 인연과 이번 사건의 숨겨진 목표입니다.',
                  },
                ].map((dbItem) => (
                  <button
                    key={dbItem.label}
                    type="button"
                    onClick={() => {
                      setNewHoCategory(dbItem.label);
                      setNewHoBody((prev) => (prev ? `${prev}\n\n${dbItem.tpl}` : dbItem.tpl));
                    }}
                    className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold"
                  >
                    + {dbItem.label}
                  </button>
                ))}
              </div>

              {/* Editor Tabs + Formatting Toolbar */}
              <div className="border border-slate-300 rounded-lg overflow-hidden">
                <div className="flex items-center justify-between bg-slate-100 border-b border-slate-300 px-2 pt-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditorTab('write')}
                      className={`px-3 py-1 rounded-t text-xs font-extrabold border-t border-x ${
                        editorTab === 'write'
                          ? 'bg-white border-slate-300 text-sky-700'
                          : 'bg-slate-200 border-transparent text-slate-600'
                      }`}
                    >
                      기본쓰기
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorTab('preview')}
                      className={`px-3 py-1 rounded-t text-xs font-extrabold border-t border-x ${
                        editorTab === 'preview'
                          ? 'bg-white border-slate-300 text-sky-700'
                          : 'bg-slate-200 border-transparent text-slate-600'
                      }`}
                    >
                      미리보기
                    </button>
                  </div>

                  <div className="flex items-center gap-1 pb-1">
                    <select
                      value={newHoFont}
                      onChange={(e) => setNewHoFont(e.target.value)}
                      className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[11px]"
                    >
                      <option value="sans">글꼴: 고딕</option>
                      <option value="serif">글꼴: 명조</option>
                      <option value="mono">글꼴: 타자기</option>
                    </select>
                    <select
                      value={newHoFontSize}
                      onChange={(e) => setNewHoFontSize(Number(e.target.value))}
                      className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[11px]"
                    >
                      <option value={12}>12px</option>
                      <option value={13}>13px</option>
                      <option value={15}>15px</option>
                      <option value={17}>17px</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setNewHoBold((v) => !v)}
                      className={`px-2 py-0.5 rounded border font-black ${
                        newHoBold ? 'bg-sky-600 text-white border-sky-700' : 'bg-white border-slate-300'
                      }`}
                    >
                      가
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewHoItalic((v) => !v)}
                      className={`px-2 py-0.5 rounded border italic ${
                        newHoItalic
                          ? 'bg-sky-600 text-white border-sky-700'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      가
                    </button>
                  </div>
                </div>

                {editorTab === 'write' ? (
                  <textarea
                    rows={8}
                    value={newHoBody}
                    onChange={(e) => setNewHoBody(e.target.value)}
                    placeholder="단서 본문 내용을 입력하세요 (줄바꿈으로 문단 구분)..."
                    className="w-full p-3 bg-white text-xs text-slate-900 focus:outline-none leading-relaxed"
                  />
                ) : (
                  <div
                    style={{
                      fontFamily:
                        newHoFont === 'serif'
                          ? 'Georgia, serif'
                          : newHoFont === 'mono'
                          ? 'monospace'
                          : 'inherit',
                      fontSize: `${newHoFontSize}px`,
                      fontWeight: newHoBold ? 700 : 400,
                      fontStyle: newHoItalic ? 'italic' : 'normal',
                    }}
                    className="p-4 bg-slate-50 min-h-[160px] space-y-2"
                  >
                    {newHoBody
                      .split('\n')
                      .filter(Boolean)
                      .map((line, idx) => (
                        <p key={idx}>{line}</p>
                      ))}
                  </div>
                )}
              </div>

              {/* Row 5: Tags & Publish */}
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-600 w-16 shrink-0">태그달기</span>
                <input
                  type="text"
                  value={newHoTags}
                  onChange={(e) => setNewHoTags(e.target.value)}
                  placeholder="쉼표로 구분하여 태그 입력..."
                  className="flex-1 bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setHandoutEditorOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 font-bold text-slate-800"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!newHoTitle.trim() || !newHoBody.trim()) {
                      showToast('제목과 본문을 모두 입력해 주세요.');
                      return;
                    }
                    const createdHo = {
                      id: `ho-${Date.now()}`,
                      title: newHoTitle.trim(),
                      category: newHoCategory,
                      visibility: newHoVisibility,
                      fontFamily: newHoFont,
                      fontSize: newHoFontSize,
                      isBold: newHoBold,
                      isItalic: newHoItalic,
                      imageUrl: newHoImageUrl.trim(),
                      tags: newHoTags.trim(),
                      paragraphs: newHoBody
                        .split('\n')
                        .map((l) => l.trim())
                        .filter(Boolean),
                      highlights: [],
                      acknowledgedBy: [],
                    };
                    setHandouts((prev) => [createdHo, ...prev]);
                    const isPub = createdHo.visibility.includes('all');
                    syncHandoutDoc(createdHo, isPub);
                    if (isPub) {
                      setPublicClueAlert(createdHo);
                    }
                    setNewHoTitle('');
                    setNewHoBody('');
                    setNewHoImageUrl('');
                    setNewHoTags('');
                    setHandoutEditorOpen(false);
                    showToast('새 단서 · 핸드아웃이 배포되었습니다.');
                  }}
                  className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-extrabold shadow"
                >
                  단서 배포하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. PERSONAL ISOLATED IMAGE VAULT MODAL (INDEXED-DB) */}
      {assetVaultModalOpen && (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden text-xs text-slate-900">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg overflow-hidden border border-slate-300 font-extrabold text-[11px]">
                  {[
                    { id: 'personal', label: '개인 DB' },
                    { id: 'all', label: 'ALL' },
                    { id: 'url', label: '외부 URL' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setVaultScopeTab(t.id)}
                      className={`px-2.5 py-1 ${
                        vaultScopeTab === t.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-slate-600">
                  {personalAssets.length} files /{' '}
                  {Math.round(
                    personalAssets.reduce((acc, a) => acc + (a.sizeBytes || 0), 0) / 1024
                  )}{' '}
                  KB (비공유 개인 전용)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {selectedAssetIds.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deletePersonalAssets(selectedAssetIds);
                      setPersonalAssets((prev) =>
                        prev.filter((a) => !selectedAssetIds.includes(a.id))
                      );
                      setSelectedAssetIds([]);
                      showToast('선택한 개인 이미지가 삭제되었습니다.');
                    }}
                    className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold"
                  >
                    선택 삭제 ({selectedAssetIds.length})
                  </button>
                )}

                <label className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold cursor-pointer">
                  + 이미지 추가
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      files.forEach((f) => {
                        const reader = new FileReader();
                        reader.onload = async () => {
                          const item = {
                            id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            ownerKey: currentUser?.id || 'guest',
                            category: vaultCategoryTab,
                            name: f.name,
                            dataUrl: String(reader.result || ''),
                            sizeBytes: f.size,
                          };
                          await savePersonalAsset(item);
                          setPersonalAssets((prev) => [item, ...prev]);
                        };
                        reader.readAsDataURL(f);
                      });
                      showToast('개인 전용 IndexedDB 보관함에 저장되었습니다.');
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setAssetVaultModalOpen(false)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Category Tabs */}
            <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-2 overflow-x-auto font-bold">
              {['전경', '배경', '캐릭터', '스크린', '스크린 뒷면', '마커', '컷인', 'UI 스킨'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setVaultCategoryTab(cat)}
                    className={`px-2.5 py-1 rounded-md text-[11px] shrink-0 transition ${
                      vaultCategoryTab === cat
                        ? 'bg-sky-100 text-sky-800 border border-sky-400 font-extrabold'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>

            {vaultScopeTab === 'url' && (
              <div className="p-3 bg-sky-50 border-b border-sky-200 flex items-center gap-2">
                <input
                  type="text"
                  value={vaultExternalUrl}
                  onChange={(e) => setVaultExternalUrl(e.target.value)}
                  placeholder="외부 이미지 URL을 입력해 개인 보관함에 등록..."
                  className="flex-1 bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!vaultExternalUrl.trim()) return;
                    const item = {
                      id: `asset-url-${Date.now()}`,
                      ownerKey: currentUser?.id || 'guest',
                      category: vaultCategoryTab,
                      name: '외부 URL 이미지',
                      dataUrl: vaultExternalUrl.trim(),
                      sizeBytes: 0,
                    };
                    await savePersonalAsset(item);
                    setPersonalAssets((prev) => [item, ...prev]);
                    setVaultExternalUrl('');
                    setVaultScopeTab('personal');
                  }}
                  className="px-3 py-1.5 rounded bg-sky-600 text-white font-bold"
                >
                  등록
                </button>
              </div>
            )}

            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 max-h-[55vh] overflow-y-auto bg-slate-50">
              {/* NO IMAGE Reset Tile */}
              <button
                type="button"
                onClick={() => {
                  if (vaultCategoryTab === '캐릭터' && activeChar) {
                    setPersonalStandings((prev) => ({
                      ...prev,
                      [activeChar.id]: {
                        ...(prev[activeChar.id] || {}),
                        [activeChar.expression || 'normal']: '',
                      },
                    }));
                    showToast('현재 캐릭터 표정 이미지를 초기화했습니다.');
                  } else if (vaultCategoryTab === '배경') {
                    setPersonalSceneMaps((prev) => ({ ...prev, [activeSceneId]: '' }));
                    showToast('개인 장면 배경을 초기화했습니다.');
                  }
                }}
                className="aspect-square rounded-lg border-2 border-dashed border-slate-300 bg-white hover:border-sky-500 flex flex-col items-center justify-center text-slate-400 hover:text-sky-700 font-extrabold"
              >
                <span>NO IMAGE</span>
                <span className="text-[10px] font-normal mt-1">적용 해제</span>
              </button>

              {personalAssets
                .filter(
                  (a) => vaultScopeTab === 'all' || a.category === vaultCategoryTab
                )
                .map((asset) => {
                  const isChecked = selectedAssetIds.includes(asset.id);
                  return (
                    <div
                      key={asset.id}
                      className={`group aspect-square rounded-lg border-2 bg-white relative overflow-hidden flex flex-col justify-between ${
                        isChecked ? 'border-rose-500' : 'border-slate-300 hover:border-sky-500'
                      }`}
                    >
                      <img
                        src={asset.dataUrl}
                        alt={asset.name}
                        className="absolute inset-0 w-full h-full object-contain p-1"
                      />
                      <div className="relative z-10 p-1 flex justify-between">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setSelectedAssetIds((prev) =>
                              prev.includes(asset.id)
                                ? prev.filter((id) => id !== asset.id)
                                : [...prev, asset.id]
                            )
                          }
                          className="accent-rose-600 cursor-pointer"
                        />
                      </div>

                      <div className="relative z-10 bg-slate-900/80 p-1 flex items-center justify-around gap-1 opacity-0 group-hover:opacity-100 transition">
                        <button
                          type="button"
                          onClick={() => {
                            if (!activeChar) return;
                            setPersonalStandings((prev) => ({
                              ...prev,
                              [activeChar.id]: {
                                ...(prev[activeChar.id] || {}),
                                [activeChar.expression || 'normal']: asset.dataUrl,
                              },
                            }));
                            showToast(`${activeChar.name}의 현재 표정 스탠딩에 적용했습니다.`);
                          }}
                          className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9px] font-bold"
                        >
                          스탠딩
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPersonalSceneMaps((prev) => ({
                              ...prev,
                              [activeSceneId]: asset.dataUrl,
                            }));
                            showToast('현재 장면의 개인 배경에 적용했습니다.');
                          }}
                          className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold"
                        >
                          배경
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* 3. CLICK-TO-EDIT UI SKIN SLOT MODAL */}
      {editingUiSlot && UI_SKIN_SPECS[editingUiSlot] && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-300 rounded-xl shadow-2xl p-4 space-y-3 text-xs text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-extrabold text-sky-800">
                🎨 {UI_SKIN_SPECS[editingUiSlot].label} 스킨 커스텀
              </span>
              <button
                type="button"
                onClick={() => setEditingUiSlot(null)}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200 space-y-1 text-[11px]">
              <div className="font-extrabold text-sky-900">
                권장 작업 규격: {UI_SKIN_SPECS[editingUiSlot].size} ({UI_SKIN_SPECS[editingUiSlot].ratio})
              </div>
              <div className="text-slate-600">{UI_SKIN_SPECS[editingUiSlot].tip}</div>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-center cursor-pointer shadow">
                이미지 파일 선택 및 실시간 적용
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const dataUrl = String(reader.result || '');
                      setPersonalUiTheme((prev) => ({ ...prev, [editingUiSlot]: dataUrl }));
                      setEditingUiSlot(null);
                      showToast('UI 디자인 이미지가 실시간으로 적용되었습니다.');
                    };
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setPersonalUiTheme((prev) => ({ ...prev, [editingUiSlot]: '' }));
                  setEditingUiSlot(null);
                  showToast('기본 디자인으로 초기화했습니다.');
                }}
                className="px-3 py-2 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold"
              >
                기본값 복원
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MAP FOREGROUND & BACKGROUND LAYER MODAL (FOREGROUND SHARP / BACKGROUND BLURRED) */}
      {mapLayerModalOpen && isGm && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden text-xs text-slate-900">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-extrabold text-sky-800">
                <ImageIcon className="w-4 h-4 text-sky-600" />
                <span>맵 전경(선명) · 배경(흐림) 설정 — {activeScene?.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMapLayerModalOpen(false)}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-lg border border-slate-300 font-bold">
                <button
                  type="button"
                  onClick={() => setMapLayerEditTab('fg')}
                  className={`py-1.5 rounded transition ${
                    mapLayerEditTab === 'fg'
                      ? 'bg-sky-600 text-white font-extrabold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  전경 (테이블 보드 맵 · 선명)
                </button>
                <button
                  type="button"
                  onClick={() => setMapLayerEditTab('bg')}
                  className={`py-1.5 rounded transition ${
                    mapLayerEditTab === 'bg'
                      ? 'bg-blue-600 text-white font-extrabold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  배경 (전체 바탕 화면 · 흐림)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-center cursor-pointer shadow">
                  PC에서 {mapLayerEditTab === 'fg' ? '전경' : '배경'} 이미지 선택 (자동 압축 동기화)
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const compressed = await compressImageForSync(file, 1280, 0.76);
                      const updatedScene = {
                        ...activeScene,
                        [mapLayerEditTab === 'fg' ? 'fgImage' : 'bgImage']: compressed,
                      };
                      setScenes((prev) =>
                        prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                      );
                      syncSceneDoc(updatedScene);
                      showToast(
                        `${mapLayerEditTab === 'fg' ? '전경' : '배경'} 이미지가 경량 압축되어 동기화되었습니다.`
                      );
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const updatedScene = {
                      ...activeScene,
                      [mapLayerEditTab === 'fg' ? 'fgImage' : 'bgImage']: '',
                    };
                    setScenes((prev) =>
                      prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                    );
                    syncSceneDoc(updatedScene);
                    showToast(
                      `${mapLayerEditTab === 'fg' ? '전경' : '배경'} 이미지를 초기화했습니다.`
                    );
                  }}
                  className="px-3 py-2 rounded-lg bg-rose-100 hover:bg-rose-200 border border-rose-300 text-rose-700 font-bold"
                >
                  초기화
                </button>
              </div>

              {mapLayerEditTab === 'fg' ? (
                <div className="space-y-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-600 font-bold mb-1">
                        전경 가로 (px)
                      </label>
                      <input
                        type="number"
                        value={activeScene?.fgWidth || 960}
                        onChange={(e) => {
                          const w = Math.max(300, parseInt(e.target.value, 10) || 960);
                          const updatedScene = { ...activeScene, fgWidth: w };
                          setScenes((prev) =>
                            prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                          );
                          syncSceneDoc(updatedScene);
                        }}
                        className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 font-bold mb-1">
                        전경 세로 (px)
                      </label>
                      <input
                        type="number"
                        value={activeScene?.fgHeight || 620}
                        onChange={(e) => {
                          const h = Math.max(200, parseInt(e.target.value, 10) || 620);
                          const updatedScene = { ...activeScene, fgHeight: h };
                          setScenes((prev) =>
                            prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                          );
                          syncSceneDoc(updatedScene);
                        }}
                        className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 font-bold mb-1">
                        전경 불투명 ({Math.round((activeScene?.fgOpacity ?? 1) * 100)}%)
                      </label>
                      <input
                        type="range"
                        min="0.2"
                        max="1"
                        step="0.05"
                        value={activeScene?.fgOpacity ?? 1}
                        onChange={(e) => {
                          const opVal = parseFloat(e.target.value);
                          const updatedScene = { ...activeScene, fgOpacity: opVal };
                          setScenes((prev) =>
                            prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                          );
                          syncSceneDoc(updatedScene);
                        }}
                        className="w-full accent-sky-600 mt-1"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div>
                    <label className="block text-[10px] text-slate-600 font-bold mb-1">
                      배경 흐림 강도 ({activeScene?.bgBlur ?? 6}px)
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="16"
                      step="1"
                      value={activeScene?.bgBlur ?? 6}
                      onChange={(e) => {
                        const blurVal = parseInt(e.target.value, 10);
                        const updatedScene = { ...activeScene, bgBlur: blurVal };
                        setScenes((prev) =>
                          prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                        );
                        syncSceneDoc(updatedScene);
                      }}
                      className="w-full accent-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600 font-bold mb-1">
                      배경 선명도 ({Math.round((activeScene?.bgOpacity ?? 0.45) * 100)}%)
                    </label>
                    <input
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      value={activeScene?.bgOpacity ?? 0.45}
                      onChange={(e) => {
                        const opVal = parseFloat(e.target.value);
                        const updatedScene = { ...activeScene, bgOpacity: opVal };
                        setScenes((prev) =>
                          prev.map((sc) => (sc.id === activeSceneId ? updatedScene : sc))
                        );
                        syncSceneDoc(updatedScene);
                      }}
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOAST FEEDBACK */}
      {toastMsg && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-white/95 border-2 border-sky-500 text-xs font-extrabold text-sky-900 shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* GM ROOM RESET CONFIRMATION MODAL */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-300 rounded-xl shadow-2xl p-4 space-y-3 text-xs text-slate-900">
            <div className="font-extrabold text-sm text-rose-700">
              현재 방 진행 데이터 초기화
            </div>
            <p className="text-slate-600 leading-relaxed">
              캐릭터 위치, 체력·이성 수치, 채팅 로그, 작성한 단서를 모두 처음 상태로 되돌립니다. 계속하시겠습니까?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 font-bold text-slate-800"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleResetRoomProgress}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 font-extrabold text-white"
              >
                초기화 실행
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATTACHED HANDOUT IMAGE LIGHTBOX */}
      {zoomedImageUrl && (
        <div
          onClick={() => setZoomedImageUrl('')}
          className="fixed inset-0 bg-slate-900/80 z-50 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={zoomedImageUrl}
            alt="확대 단서 이미지"
            className="max-w-full max-h-full rounded-lg border-2 border-white shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}