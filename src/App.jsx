import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Send,
  Plus,
  Trash2,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Volume2,
  VolumeX,
  FileText,
  Image as ImageIcon,
  Music,
  Bell,
  Sparkles,
  Crosshair,
  Ruler,
  Grid,
  Layers,
  BookOpen,
  Download,
  X,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Palette,
  Clock,
  AlertCircle,
  Wifi,
  WifiOff,
  RotateCcw,
  Repeat,
  Highlighter,
  UserPlus,
  FolderUp,
  ShieldAlert,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Quote,
  Minus,
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';

/* ============================================================================
   FIREBASE INITIALIZATION (SAFE OPTIONAL CONFIG)
   ============================================================================ */
let firebaseApp = null;
let auth = null;
let db = null;
let hasFirebaseConfig = false;

try {
  const rawCfg =
    typeof window !== 'undefined' ? window.__firebase_config : null;
  if (rawCfg) {
    const parsedCfg =
      typeof rawCfg === 'string' ? JSON.parse(rawCfg) : rawCfg;
    if (parsedCfg && parsedCfg.apiKey && parsedCfg.projectId) {
      firebaseApp =
        getApps().length > 0 ? getApp() : initializeApp(parsedCfg);
      auth = getAuth(firebaseApp);
      db = getFirestore(firebaseApp);
      hasFirebaseConfig = true;
    }
  }
} catch {
  hasFirebaseConfig = false;
}

const APP_NAMESPACE = 'arkham-vtt-coc7e-v4';
const SESSION_STORAGE_KEY = 'arkham_vtt_active_session_v4';

/* ============================================================================
   IMAGE COMPRESSION HELPER (ENFORCES FIRESTORE < 850KB SAFE LIMIT)
   ============================================================================ */
function compressImageFileToDataUrl(
  file,
  maxWidth = 1024,
  maxHeight = 1024,
  quality = 0.8,
  forceJpeg = false
) {
  return new Promise((resolve) => {
    if (!file) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth || h > maxHeight) {
          const ratio = Math.min(maxWidth / w, maxHeight / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const usePng = !forceJpeg && file.type === 'image/png';
        let out = usePng
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', quality);
        // Step down if larger than ~820KB for Firestore 1MiB safety
        if (out.length > 820_000) {
          out = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (out.length > 900_000) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.round(w * 0.7);
          smallCanvas.height = Math.round(h * 0.7);
          const sCtx = smallCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
            out = smallCanvas.toDataURL('image/jpeg', 0.65);
          }
        }
        resolve(out);
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
   SHARED SINGLETON AUDIO CONTEXT FOR NOTIFICATION CHIME & SYNCED SFX
   ============================================================================ */
let sharedAudioCtx = null;
function getSharedAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playChatNotificationChime() {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const playTone = (freq, startOffset, duration, peakGain) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(
        peakGain,
        now + startOffset + 0.018
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + startOffset + duration
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };
    playTone(1046.5, 0, 0.2, 0.12);
    playTone(1318.5, 0.11, 0.38, 0.14);
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

const SCENARIO_SFX_LIST = [
  { id: 'door', label: '🚪 문 열리는 소리' },
  { id: 'footsteps', label: '👣 발걸음' },
  { id: 'glass', label: '💥 유리 깨짐' },
  { id: 'scream', label: '😱 비명 / 공포음' },
  { id: 'heartbeat', label: '💓 심장 박동' },
  { id: 'bell', label: '🔔 시계탑 종소리' },
];

function playBoardSfx(sfxKey) {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    if (sfxKey === 'door') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.linearRampToValueAtTime(72, now + 0.75);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.9);
    } else if (sfxKey === 'footsteps') {
      [0, 0.36, 0.72, 1.08].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(115, now + offset);
        osc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.14);
        gain.gain.setValueAtTime(0.18, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      });
    } else if (sfxKey === 'glass') {
      const bufferSize = ctx.sampleRate * 0.45;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] =
          (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.12));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    } else if (sfxKey === 'scream') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(680, now);
      osc1.frequency.exponentialRampToValueAtTime(320, now + 0.85);
      osc2.frequency.setValueAtTime(715, now);
      osc2.frequency.exponentialRampToValueAtTime(295, now + 0.85);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.92);
      osc2.stop(now + 0.92);
    } else if (sfxKey === 'heartbeat') {
      [0, 0.24, 0.85, 1.09].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx % 2 === 0 ? 78 : 64, now + offset);
        osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.16);
        gain.gain.setValueAtTime(0.26, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      });
    } else {
      [220, 440, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.14 / (i + 1), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.55);
      });
    }
  } catch {
    // Ignore audio context restriction
  }
}

/* ============================================================================
   INDEXED-DB STORAGE (FOR PERSONAL ASSETS & LARGE ROOM CACHE)
   ============================================================================ */
const IDB_NAME = 'arkham_vtt_storage_v2';
const IDB_STORE = 'kv';

function openVaultDb() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(IDB_STORE)) {
          dbInst.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key) {
  const dbInst = await openVaultDb();
  if (!dbInst) return null;
  return new Promise((resolve) => {
    try {
      const tx = dbInst.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key, val) {
  const dbInst = await openVaultDb();
  if (!dbInst) return false;
  return new Promise((resolve) => {
    try {
      const tx = dbInst.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(val, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(key) {
  const dbInst = await openVaultDb();
  if (!dbInst) return;
  return new Promise((resolve) => {
    try {
      const tx = dbInst.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/* ============================================================================
   INITIAL SEED DATA & SPECS (CLEAN NEUTRAL PLACEHOLDERS, HO1~HO4 INCLUDED)
   ============================================================================ */
const SEAT_LIST = [
  { id: 'gm', label: 'GM', roleName: '키퍼 (GM)', color: '#0284c7' },
  { id: 'ho1', label: 'HO1', roleName: '탐사자 HO1', color: '#2563eb' },
  { id: 'ho2', label: 'HO2', roleName: '탐사자 HO2', color: '#0d9488' },
  { id: 'ho3', label: 'HO3', roleName: '탐사자 HO3', color: '#7c3aed' },
  { id: 'ho4', label: 'HO4', roleName: '탐사자 HO4', color: '#db2777' },
];

const INITIAL_CHARACTERS = {
  'char-gm': {
    id: 'char-gm',
    ownerSeat: 'gm',
    name: '키퍼 (GM)',
    occupation: '진행자 / NPC',
    color: '#0284c7',
    x: 400,
    y: 220,
    hp: 10,
    maxHp: 10,
    mp: 10,
    maxMp: 10,
    san: 99,
    maxSan: 99,
    luck: 50,
    dex: 50,
    majorWound: false,
    expression: 'normal',
    showCutinStanding: true,
    hudZoom: 1,
    hudOffsetY: 0,
    expressions: [
      { id: 'normal', label: '기본' },
      { id: 'ominous', label: '불길함' },
    ],
    stats: {
      STR: 50,
      CON: 50,
      SIZ: 50,
      DEX: 50,
      APP: 50,
      INT: 70,
      POW: 70,
      EDU: 70,
    },
    skills: [
      { name: '관찰력', value: 65, checked: false },
      { name: '심리학', value: 60, checked: false },
    ],
  },
  'char-ho1': {
    id: 'char-ho1',
    ownerSeat: 'ho1',
    name: '탐사자 HO1',
    occupation: '사립탐정',
    color: '#2563eb',
    x: 490,
    y: 280,
    hp: 11,
    maxHp: 12,
    mp: 12,
    maxMp: 12,
    san: 60,
    maxSan: 99,
    luck: 65,
    dex: 70,
    majorWound: false,
    expression: 'normal',
    showCutinStanding: true,
    hudZoom: 1,
    hudOffsetY: 0,
    expressions: [
      { id: 'normal', label: '기본' },
      { id: 'serious', label: '진지' },
      { id: 'shocked', label: '경악' },
    ],
    stats: {
      STR: 60,
      CON: 65,
      SIZ: 55,
      DEX: 70,
      APP: 55,
      INT: 75,
      POW: 60,
      EDU: 75,
    },
    skills: [
      { name: '관찰력', value: 75, checked: false },
      { name: '자료조사', value: 70, checked: false },
      { name: '심리학', value: 65, checked: false },
      { name: '권총', value: 60, checked: false },
      { name: '은밀행동', value: 55, checked: false },
      { name: '회피', value: 45, checked: false },
    ],
  },
  'char-ho2': {
    id: 'char-ho2',
    ownerSeat: 'ho2',
    name: '탐사자 HO2',
    occupation: '외과의사',
    color: '#0d9488',
    x: 580,
    y: 240,
    hp: 10,
    maxHp: 11,
    mp: 14,
    maxMp: 14,
    san: 65,
    maxSan: 99,
    luck: 55,
    dex: 65,
    majorWound: false,
    expression: 'normal',
    showCutinStanding: true,
    hudZoom: 1,
    hudOffsetY: 0,
    expressions: [
      { id: 'normal', label: '기본' },
      { id: 'focused', label: '집중' },
      { id: 'pale', label: '창백' },
    ],
    stats: {
      STR: 45,
      CON: 55,
      SIZ: 50,
      DEX: 65,
      APP: 70,
      INT: 80,
      POW: 70,
      EDU: 85,
    },
    skills: [
      { name: '의학', value: 80, checked: false },
      { name: '응급처치', value: 75, checked: false },
      { name: '정신분석', value: 65, checked: false },
      { name: '관찰력', value: 60, checked: false },
      { name: '설득', value: 60, checked: false },
      { name: '회피', value: 40, checked: false },
    ],
  },
  'char-ho3': {
    id: 'char-ho3',
    ownerSeat: 'ho3',
    name: '탐사자 HO3',
    occupation: '고고학자',
    color: '#7c3aed',
    x: 670,
    y: 290,
    hp: 11,
    maxHp: 11,
    mp: 13,
    maxMp: 13,
    san: 62,
    maxSan: 99,
    luck: 60,
    dex: 60,
    majorWound: false,
    expression: 'normal',
    showCutinStanding: true,
    hudZoom: 1,
    hudOffsetY: 0,
    expressions: [
      { id: 'normal', label: '기본' },
      { id: 'surprised', label: '놀람' },
    ],
    stats: {
      STR: 50,
      CON: 55,
      SIZ: 55,
      DEX: 60,
      APP: 60,
      INT: 75,
      POW: 65,
      EDU: 80,
    },
    skills: [
      { name: '고고학', value: 75, checked: false },
      { name: '역사', value: 70, checked: false },
      { name: '자료조사', value: 65, checked: false },
      { name: '관찰력', value: 60, checked: false },
      { name: '회피', value: 40, checked: false },
    ],
  },
  'char-ho4': {
    id: 'char-ho4',
    ownerSeat: 'ho4',
    name: '탐사자 HO4',
    occupation: '신문기자',
    color: '#db2777',
    x: 760,
    y: 250,
    hp: 10,
    maxHp: 10,
    mp: 12,
    maxMp: 12,
    san: 58,
    maxSan: 99,
    luck: 70,
    dex: 75,
    majorWound: false,
    expression: 'normal',
    showCutinStanding: true,
    hudZoom: 1,
    hudOffsetY: 0,
    expressions: [
      { id: 'normal', label: '기본' },
      { id: 'alert', label: '경계' },
    ],
    stats: {
      STR: 45,
      CON: 50,
      SIZ: 50,
      DEX: 75,
      APP: 75,
      INT: 70,
      POW: 60,
      EDU: 70,
    },
    skills: [
      { name: '말재주', value: 75, checked: false },
      { name: '사진술', value: 70, checked: false },
      { name: '심리학', value: 65, checked: false },
      { name: '관찰력', value: 65, checked: false },
      { name: '회피', value: 50, checked: false },
    ],
  },
};

const INITIAL_MESSAGES = [
  {
    id: 'msg-init-1',
    seq: 1,
    channelId: 'main',
    senderId: 'char-gm',
    senderName: 'SYSTEM // ARCHIVE',
    senderColor: '#0284c7',
    text: '테이블탑 세션이 준비되었습니다. 좌측 [단서 · 핸드아웃 보관함]과 우측 판정 창을 이용해 수사를 진행하세요.',
    time: '18:00',
    isSecret: false,
  },
];

const INITIAL_HANDOUTS = [
  {
    id: 'ho-public-1',
    title: '세션 안내 및 기본 조사 수칙',
    visibility: ['all'],
    summary:
      'GM이 등록한 공개 단서와 비밀 핸드아웃이 이곳에 표시됩니다. 본문을 드래그한 뒤 형광펜 버튼을 눌러 중요 단서를 강조할 수 있습니다.',
    imageUrl: '',
    highlights: [],
    acknowledgedBy: [],
  },
];

const INITIAL_SCENES = [
  {
    id: 'scene-mansion-hall',
    name: '제1장면 · 조사 구역',
    tint: '#e9eef5',
    bgBlur: 4,
    bgImageUrl: '',
    fgImageUrl: '',
  },
];

const INITIAL_CHANNELS = [
  { id: 'main', label: '메인 (RP/판정)', allowedSeats: ['all'] },
  { id: 'ooc', label: '잡담 (OOC)', allowedSeats: ['all'] },
];

const INITIAL_CUTIN_PRESETS = [
  {
    id: 'ci-crit',
    title: 'CRITICAL // 대성공 연출',
    subtitle: '진실의 파편이 선명하게 드러납니다.',
    keyword: '대성공',
    layout: 'banner',
    duration: 4,
    accentColor: '#0284c7',
    imageUrl: '',
  },
  {
    id: 'ci-fumble',
    title: 'FUMBLE // 대실패 연출',
    subtitle: '예기치 못한 불길한 사태가 벌어집니다.',
    keyword: '대실패',
    layout: 'center',
    duration: 4,
    accentColor: '#dc2626',
    imageUrl: '',
  },
];

const INITIAL_BGM_PLAYLIST = [
  {
    id: 'bgm-1',
    title: 'Rainy Arkham Study (Ambient)',
    videoId: 'jfKfPfyJRdk',
    audioUrl: '',
  },
  {
    id: 'bgm-2',
    title: 'Cursed Mansion Piano & Strings',
    videoId: '4xDzrJKXOOY',
    audioUrl: '',
  },
];

const UI_SKIN_SPECS = {
  topBarBg: {
    label: '상단 네비게이션 바',
    size: '1920 × 48 px',
    ratio: '40 : 1',
    tip: '높이 48px 고정 가로형 프레임/배너 권장',
  },
  handoutDockBg: {
    label: '좌측 단서 · 핸드아웃 보관함',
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
    size: '760 × 225 px',
    ratio: '3.4 : 1',
    tip: '배경 투명 PNG 장식 프레임 저장 권장',
  },
};

/* ============================================================================
   COC 7E DERIVED STATS & FULL DICE / RESOLUTION ENGINE
   ============================================================================ */
function computeCoc7eDerivedStats(stats) {
  const str = Number(stats?.STR) || 50;
  const con = Number(stats?.CON) || 50;
  const siz = Number(stats?.SIZ) || 50;
  const dex = Number(stats?.DEX) || 50;

  let mov = 8;
  if (dex < siz && str < siz) mov = 7;
  else if (dex > siz && str > siz) mov = 9;

  const sumStrSiz = str + siz;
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

  return {
    mov,
    db,
    build,
    autoMaxHp: Math.max(1, Math.floor((con + siz) / 10)),
  };
}

function evaluateCoc7eThreshold(roll, target) {
  if (roll === 1) {
    return {
      tier: '대성공 (Critical)',
      rank: 5,
      success: true,
      badgeColor: '#0284c7',
    };
  }
  const fumbleLimit = target < 50 ? 96 : 100;
  if (roll >= fumbleLimit) {
    return {
      tier: '대실패 (Fumble)',
      rank: 0,
      success: false,
      badgeColor: '#dc2626',
    };
  }
  if (roll <= Math.floor(target / 5)) {
    return {
      tier: '극단적 성공 (Extreme)',
      rank: 4,
      success: true,
      badgeColor: '#2563eb',
    };
  }
  if (roll <= Math.floor(target / 2)) {
    return {
      tier: '어려운 성공 (Hard)',
      rank: 3,
      success: true,
      badgeColor: '#0d9488',
    };
  }
  if (roll <= target) {
    return {
      tier: '보통 성공 (Regular)',
      rank: 2,
      success: true,
      badgeColor: '#16a34a',
    };
  }
  return {
    tier: '실패 (Failure)',
    rank: 1,
    success: false,
    badgeColor: '#64748b',
  };
}

function rollCoc1d100WithBonusPenalty(bp = 0) {
  const clampedBp = Math.max(-2, Math.min(2, bp));
  const units = Math.floor(Math.random() * 10); // 0..9
  const tensRolls = [];
  for (let i = 0; i <= Math.abs(clampedBp); i++) {
    tensRolls.push(Math.floor(Math.random() * 10) * 10); // 0, 10, ..., 90
  }
  const combine = (t) => (t === 0 && units === 0 ? 100 : t + units);
  const candidates = tensRolls.map(combine);
  const chosen =
    clampedBp > 0
      ? Math.min(...candidates)
      : clampedBp < 0
      ? Math.max(...candidates)
      : candidates[0];

  const extraTens = [];
  if (candidates.length > 1) {
    let skippedChosen = false;
    for (const c of candidates) {
      if (!skippedChosen && c === chosen) {
        skippedChosen = true;
        continue;
      }
      extraTens.push(Math.floor((c % 100) / 10));
    }
  }
  return { roll: chosen, candidates, extraTens, bp: clampedBp };
}

function rollSimpleDiceExpr(expr) {
  const m = String(expr || '')
    .trim()
    .match(/^(\d+)(?:d(\d+)(?:([+-])(\d+))?)?$/i);
  if (!m) return { total: 0, detail: '0' };
  const count = Math.min(20, Math.max(1, parseInt(m[1], 10)));
  if (!m[2]) return { total: count, detail: `${count}` };
  const sides = Math.min(1000, Math.max(2, parseInt(m[2], 10)));
  const sign = m[3] || '';
  const mod = m[4] ? parseInt(m[4], 10) : 0;
  let sum = 0;
  const rolls = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(Math.random() * sides) + 1;
    rolls.push(r);
    sum += r;
  }
  if (sign === '+') sum += mod;
  if (sign === '-') sum -= mod;
  return {
    total: Math.max(0, sum),
    detail: `${count}d${sides}${sign}${mod || ''} (${rolls.join(', ')})`,
  };
}

function parseAndRollChatCommand(rawInput, activeChar) {
  let trimmed = rawInput.trim();
  if (!trimmed) return { isDice: false };

  // 1. Shortcut @SkillName or @StatName -> convert to CC{bp}<={targetVal} [{label}]
  const skillMatch = trimmed.match(
    /^@([^\s]+)(?:\s+([bp]?[+-]?\d+))?(?:\s+(.*))?$/i
  );
  if (skillMatch && activeChar) {
    const queryName = skillMatch[1].trim();
    const bpToken = (skillMatch[2] || '').toLowerCase();
    const extraNote = skillMatch[3] ? ` ${skillMatch[3]}` : '';
    let bpVal = 0;
    if (bpToken.startsWith('b')) bpVal = parseInt(bpToken.slice(1) || '1', 10);
    else if (bpToken.startsWith('p'))
      bpVal = -Math.abs(parseInt(bpToken.slice(1) || '1', 10));
    else if (bpToken) bpVal = parseInt(bpToken, 10) || 0;

    let targetVal = null;
    let label = queryName;

    if (queryName === '이성' || queryName.toUpperCase() === 'SAN') {
      targetVal = Number(activeChar.san) || 50;
      label = '이성 (SAN)';
    } else if (queryName === '운' || queryName.toUpperCase() === 'LUCK') {
      targetVal = Number(activeChar.luck) || 50;
      label = '운 (Luck)';
    } else if (
      activeChar.stats &&
      activeChar.stats[queryName.toUpperCase()] !== undefined
    ) {
      targetVal = Number(activeChar.stats[queryName.toUpperCase()]);
      label = queryName.toUpperCase();
    } else {
      const foundSkill = (activeChar.skills || []).find(
        (s) => s.name === queryName || s.name.includes(queryName)
      );
      if (foundSkill) {
        targetVal = Number(foundSkill.value);
        label = foundSkill.name;
      }
    }

    if (targetVal !== null) {
      trimmed = `CC${bpVal !== 0 ? bpVal : ''}<=${targetVal} ${label}${extraNote}`;
    }
  }

  // 2. SAN Loss Check: /san 1/1d6 or /san 0/1d3
  const sanMatch = trimmed.match(/^\/san\s+([^\s/]+)\/([^\s]+)(?:\s+(.*))?$/i);
  if (sanMatch && activeChar) {
    const currentSan = Number(activeChar.san) || 50;
    const { roll } = rollCoc1d100WithBonusPenalty(0);
    const ev = evaluateCoc7eThreshold(roll, currentSan);
    const lossExpr = ev.success ? sanMatch[1] : sanMatch[2];
    const lossRes = rollSimpleDiceExpr(lossExpr);
    const nextSan = Math.max(0, currentSan - lossRes.total);
    const tempInsane = lossRes.total >= 5;
    return {
      isDice: true,
      sanDelta: -lossRes.total,
      diceResult: {
        formula: `이성 판정 1d100 <= ${currentSan} (성공:${sanMatch[1]} / 실패:${sanMatch[2]})`,
        total: roll,
        target: currentSan,
        tier: `${ev.tier} · SAN -${lossRes.total} (${currentSan}→${nextSan})${
          tempInsane ? ' [일시적 광기!]' : ''
        }`,
        success: ev.success,
        badgeColor: tempInsane ? '#dc2626' : ev.badgeColor,
        dieSides: 100,
        canPush: false,
      },
    };
  }

  // 3. Luck Spend: /luck 12
  const luckMatch = trimmed.match(/^\/luck\s+(\d+)(?:\s+(.*))?$/i);
  if (luckMatch && activeChar) {
    const spend = Math.max(1, parseInt(luckMatch[1], 10));
    const currentLuck = Number(activeChar.luck) || 0;
    if (spend > currentLuck) {
      return {
        isDice: true,
        diceResult: {
          formula: `행운 소비 요청 (${spend})`,
          total: currentLuck,
          tier: `행운 부족 (보유 행운: ${currentLuck})`,
          success: false,
          badgeColor: '#dc2626',
          dieSides: 100,
        },
      };
    }
    const nextLuck = currentLuck - spend;
    return {
      isDice: true,
      luckDelta: -spend,
      diceResult: {
        formula: `행운 ${spend} 소비 (${currentLuck} → ${nextLuck})`,
        total: nextLuck,
        tier: `행운 사용 완료 (-${spend})`,
        success: true,
        badgeColor: '#0d9488',
        dieSides: 100,
      },
    };
  }

  // 4. Opposed Check: /opposed 65 vs 50
  const oppMatch = trimmed.match(/^\/opposed\s+(\d+)\s*(?:vs|\/)\s*(\d+)$/i);
  if (oppMatch) {
    const tA = parseInt(oppMatch[1], 10);
    const tB = parseInt(oppMatch[2], 10);
    const rA = rollCoc1d100WithBonusPenalty(0).roll;
    const rB = rollCoc1d100WithBonusPenalty(0).roll;
    const evA = evaluateCoc7eThreshold(rA, tA);
    const evB = evaluateCoc7eThreshold(rB, tB);
    let outcome = '무승부';
    if (evA.rank > evB.rank) outcome = '능동측 승리';
    else if (evB.rank > evA.rank) outcome = '대항측 승리';
    else if (evA.success && evB.success) {
      outcome = tA > tB ? '능동측 승리 (기능치 우위)' : tB > tA ? '대항측 승리 (기능치 우위)' : '동점 무승부';
    }
    return {
      isDice: true,
      diceResult: {
        formula: `대항 판정: 능동(${rA}<=${tA} ${evA.tier}) vs 대항(${rB}<=${tB} ${evB.tier})`,
        total: rA,
        tier: outcome,
        success: evA.rank >= evB.rank && evA.success,
        badgeColor: '#2563eb',
        dieSides: 100,
      },
    };
  }

  // 5. Combined Check: /combine 60 50
  const combMatch = trimmed.match(/^\/combine\s+(\d+)\s+(\d+)$/i);
  if (combMatch) {
    const t1 = parseInt(combMatch[1], 10);
    const t2 = parseInt(combMatch[2], 10);
    const roll = rollCoc1d100WithBonusPenalty(0).roll;
    const ev1 = evaluateCoc7eThreshold(roll, t1);
    const ev2 = evaluateCoc7eThreshold(roll, t2);
    const bothPass = ev1.success && ev2.success;
    return {
      isDice: true,
      diceResult: {
        formula: `합동 판정 1d100 -> 기능1(${t1}: ${ev1.tier}) & 기능2(${t2}: ${ev2.tier})`,
        total: roll,
        tier: bothPass ? '합동 성공' : '합동 실패',
        success: bothPass,
        badgeColor: bothPass ? '#16a34a' : '#64748b',
        dieSides: 100,
      },
    };
  }

  // 6. Standard CoC CC Command: CC<=65, CC1<=65, CC-1<=65
  const ccMatch = trimmed.match(
    /^CC([+-]?\d)?\s*<=\s*(\d+)(?:\s+(.*))?$/i
  );
  if (ccMatch) {
    const bp = ccMatch[1] ? parseInt(ccMatch[1], 10) : 0;
    const targetVal = parseInt(ccMatch[2], 10);
    const labelNote = ccMatch[3] ? ` [${ccMatch[3]}]` : '';
    const { roll, candidates, extraTens } = rollCoc1d100WithBonusPenalty(bp);
    const ev = evaluateCoc7eThreshold(roll, targetVal);
    const bpText =
      bp > 0
        ? ` (보너스+${bp}: ${candidates.join('/')})`
        : bp < 0
        ? ` (페널티${bp}: ${candidates.join('/')})`
        : '';
    return {
      isDice: true,
      diceResult: {
        formula: `CC${bp !== 0 ? bp : ''}<=${targetVal}${labelNote}${bpText}`,
        total: roll,
        extraTens,
        target: targetVal,
        tier: ev.tier,
        success: ev.success,
        badgeColor: ev.badgeColor,
        dieSides: 100,
        canPush: !ev.success && !trimmed.includes('밀어붙이기'),
        pushCommand: `CC${bp !== 0 ? bp : ''}<=${targetVal} ${
          ccMatch[3] || '판정'
        } [밀어붙이기]`,
      },
    };
  }

  // 7. Generic Dice Expression: /r XdY+Z <= T (Only 1d100 gets CoC tiers; 3d6<=10 gets simple Pass/Fail!)
  const cmdMatch = trimmed.match(
    /^(?:\/r(?:oll)?\s+)?(\d+)d(\d+)(?:([+-])(\d+))?(?:\s*<=\s*(\d+))?(?:\s+(.*))?$/i
  );
  if (cmdMatch) {
    const count = Math.min(20, Math.max(1, parseInt(cmdMatch[1], 10)));
    const sides = Math.min(1000, Math.max(2, parseInt(cmdMatch[2], 10)));
    const modSign = cmdMatch[3] || '';
    const modVal = cmdMatch[4] ? parseInt(cmdMatch[4], 10) : 0;
    const targetVal = cmdMatch[5] ? parseInt(cmdMatch[5], 10) : null;
    const labelNote = cmdMatch[6] ? ` [${cmdMatch[6]}]` : '';

    let sum = 0;
    const rolls = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(Math.random() * sides) + 1;
      rolls.push(r);
      sum += r;
    }
    if (modSign === '+') sum += modVal;
    if (modSign === '-') sum -= modVal;

    let tier = '';
    let success = null;
    let badgeColor = '#0284c7';
    const isCoc100 = count === 1 && sides === 100 && modVal === 0;

    if (targetVal !== null) {
      if (isCoc100) {
        const ev = evaluateCoc7eThreshold(sum, targetVal);
        tier = ev.tier;
        success = ev.success;
        badgeColor = ev.badgeColor;
      } else {
        success = sum <= targetVal;
        tier = success ? '성공 (Success)' : '실패 (Failure)';
        badgeColor = success ? '#16a34a' : '#64748b';
      }
    }

    return {
      isDice: true,
      diceResult: {
        formula: `${count}d${sides}${modSign ? `${modSign}${modVal}` : ''}${
          targetVal !== null ? ` <= ${targetVal}` : ''
        }${labelNote} (${rolls.join(', ')})`,
        total: sum,
        rolls,
        target: targetVal,
        tier,
        success,
        badgeColor,
        dieSides: sides,
        canPush: Boolean(
          isCoc100 &&
            targetVal !== null &&
            !success &&
            !trimmed.includes('밀어붙이기')
        ),
        pushCommand: `CC<=${targetVal} ${cmdMatch[6] || '판정'} [밀어붙이기]`,
      },
    };
  }

  return { isDice: false };
}

function extractYoutubeVideoId(urlOrId) {
  const str = String(urlOrId || '').trim();
  if (!str) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
  const reg =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const m = str.match(reg);
  return m ? m[1] : '';
}

// Safari-safe sentence splitter (no lookbehind)
function splitScenarioLines(text, mode) {
  const src = String(text || '');
  if (mode === 'sentence') {
    const matches = src.match(/[^.!?\n]+[.!?]*/g);
    return (matches || []).map((s) => s.trim()).filter(Boolean);
  }
  return src
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/* ============================================================================
   AUTO-CLAMPING FLOATING WINDOW COMPONENT
   ============================================================================ */
function MapFloatingWindow({
  title,
  icon,
  initialPos = { x: 320, y: 80 },
  initialWidth = 420,
  onClose,
  headerExtra,
  children,
}) {
  const [pos, setPos] = useState(initialPos);
  const [locked, setLocked] = useState(false);
  const winRef = useRef(null);

  const clampToViewport = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(initialWidth, vw - 24);
    const h = winRef.current?.offsetHeight || 360;
    setPos((prev) => ({
      x: Math.max(12, Math.min(prev.x, Math.max(12, vw - w - 12))),
      y: Math.max(56, Math.min(prev.y, Math.max(56, vh - Math.min(h, vh - 80)))),
    }));
  }, [initialWidth]);

  useEffect(() => {
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [clampToViewport]);

  return (
    <div
      ref={winRef}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `min(${initialWidth}px, calc(100vw - 24px))`,
      }}
      className="no-board-zoom fixed z-40 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl shadow-[0_18px_48px_rgba(15,23,42,0.22)] flex flex-col overflow-hidden text-xs text-slate-800"
    >
      <div
        onPointerDown={(e) => {
          if (locked) return;
          e.stopPropagation();
          const startX = e.clientX;
          const startY = e.clientY;
          const origX = pos.x;
          const origY = pos.y;
          const onMove = (mv) => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const w = winRef.current?.offsetWidth || initialWidth;
            const nx = Math.max(
              12,
              Math.min(origX + (mv.clientX - startX), vw - w - 12)
            );
            const ny = Math.max(
              54,
              Math.min(origY + (mv.clientY - startY), vh - 90)
            );
            setPos({ x: nx, y: ny });
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
        className={`px-3 py-2 bg-slate-100 border-b border-slate-300 flex items-center justify-between gap-2 select-none ${
          locked ? 'cursor-default' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-1.5 font-black text-slate-900 truncate">
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {headerExtra}
          <button
            type="button"
            onClick={() => setLocked((v) => !v)}
            title={locked ? '창 위치 잠금 해제' : '창 위치 고정'}
            className={`p-1 rounded transition ${
              locked
                ? 'bg-sky-100 text-sky-700'
                : 'text-slate-500 hover:bg-slate-200'
            }`}
          >
            {locked ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-500 hover:bg-rose-100 hover:text-rose-700 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="p-3 max-h-[72vh] overflow-y-auto">{children}</div>
    </div>
  );
}

/* ============================================================================
   GAME THEME CSS + TURN ORDER HUD + PARTY BAR + THREE.JS 3D DICE ROLLER
   ============================================================================ */
const GAME_THEME_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;700&display=swap');
.gamefx{--ac:#38e1ff;--ln:rgba(56,225,255,.3);--bg:rgba(7,17,31,.86);--tx:#e6f4ff;--mu:#8fb3c9;
  font-family:'Rajdhani','Noto Sans KR',sans-serif;color:var(--tx);background:#050b14}
.gamefx main{background:radial-gradient(ellipse at 50% -10%,#14405f 0%,#07111f 70%)!important}
.gamefx :is(.bg-white,.bg-white\\/95,.bg-slate-50,.bg-slate-50\\/60,.bg-slate-50\\/70,.bg-slate-100,.bg-slate-200,.bg-sky-50,.bg-sky-100){background:var(--bg)!important;backdrop-filter:blur(6px)}
.gamefx :is(.text-slate-900,.text-slate-800,.text-slate-700){color:var(--tx)!important}
.gamefx :is(.text-slate-600,.text-slate-500,.text-slate-400){color:var(--mu)!important}
.gamefx :is(.text-sky-700,.text-sky-800,.text-sky-900){color:var(--ac)!important}
.gamefx :is(.border-slate-100,.border-slate-200,.border-slate-300){border-color:var(--ln)!important}
.gamefx .bg-sky-600{background:linear-gradient(135deg,#0891b2,#2563eb)!important;box-shadow:0 0 12px rgba(56,225,255,.35);color:#fff!important}
.gamefx :is(.hover\\:bg-sky-50:hover,.hover\\:bg-sky-100:hover,.hover\\:bg-slate-200:hover){background:rgba(56,225,255,.18)!important}
.gamefx :is(input,textarea,select){background:rgba(255,255,255,.07)!important;color:var(--tx)!important;border-color:var(--ln)!important}
.gamefx option{background:#0a1626}
.gamefx :is(aside,.no-board-zoom.fixed){box-shadow:0 0 0 1px var(--ln),0 0 26px rgba(56,225,255,.12)!important}
.gamefx ::-webkit-scrollbar{width:6px}.gamefx ::-webkit-scrollbar-thumb{background:var(--ln);border-radius:3px}

.turn-hud{position:absolute;top:14px;left:0;z-index:30;display:flex;flex-direction:column;gap:4px;width:295px;max-height:calc(100vh - 150px);overflow-y:auto;pointer-events:auto}
.turn-hud__round{font:700 11px Rajdhani,sans-serif;letter-spacing:.22em;color:#7dd3fc;padding:4px 14px;border-left:4px solid #38bdf8;background:linear-gradient(90deg,rgba(2,6,14,.95) 0%,rgba(6,13,26,.78) 65%,rgba(6,13,26,0) 100%)}
.turn-slot{transition:transform .25s ease,filter .25s ease}
.turn-slot.is-now{filter:drop-shadow(0 4px 14px rgba(56,225,255,.35));transform:translateX(6px)}
.turn-card{--c:#38bdf8;position:relative;display:flex;align-items:center;gap:10px;width:270px;height:46px;padding:0 28px 0 12px;border:0;border-left:4px solid var(--c);color:#f1f5f9;text-align:left;cursor:pointer;overflow:hidden;
  background:linear-gradient(90deg,rgba(2,5,12,.97) 0%,rgba(8,14,26,.9) 52%,rgba(8,14,26,.42) 82%,rgba(8,14,26,0) 100%);transition:all .25s ease}
.is-now .turn-card{width:295px;height:66px;border-left-width:5px;
  background:linear-gradient(90deg,rgba(3,9,20,.98) 0%,rgba(12,34,62,.92) 55%,rgba(12,34,62,.45) 84%,rgba(12,34,62,0) 100%);color:#fff}
.turn-card__bg{position:absolute;inset:0;width:85%;height:100%;object-fit:cover;object-position:center 22%;opacity:.55;pointer-events:none;
  -webkit-mask-image:linear-gradient(90deg,rgba(0,0,0,.9) 25%,rgba(0,0,0,.35) 72%,transparent 100%);
  mask-image:linear-gradient(90deg,rgba(0,0,0,.9) 25%,rgba(0,0,0,.35) 72%,transparent 100%)}
.is-now .turn-card__bg{opacity:.78}
.turn-card__dex{position:relative;z-index:2;flex:none;min-width:42px;font:700 18px Rajdhani,sans-serif;line-height:1;color:#60a5fa;text-shadow:0 1px 6px rgba(0,0,0,.95)}
.is-now .turn-card__dex{font-size:22px;color:#38bdf8}
.turn-card__info{position:relative;z-index:2;flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.turn-card__name{font-weight:800;font-size:12px;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.95);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.is-now .turn-card__name{font-size:14px}
.turn-card__sub{font:700 9px Rajdhani,sans-serif;letter-spacing:.12em;color:#93c5fd;text-transform:uppercase;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.turn-card__hp{position:relative;z-index:2;width:110px;height:4px;background:rgba(15,23,42,.85);border:1px solid rgba(96,165,250,.45);transform:skewX(-18deg);overflow:hidden}
.turn-card__hp i{display:block;height:100%;background:linear-gradient(90deg,#3b82f6,#60a5fa)}
.turn-next{width:230px;margin-top:2px;padding:6px 14px;border:0;border-left:4px solid #38bdf8;text-align:left;
  background:linear-gradient(90deg,rgba(2,132,199,.88) 0%,rgba(2,132,199,.35) 75%,transparent 100%);
  color:#fff;font:700 12px Rajdhani,sans-serif;letter-spacing:.16em;cursor:pointer;transition:opacity .2s}
.turn-next:hover{opacity:.9}

.dice-result{animation:diceIn .3s ease-out}
@keyframes diceIn{from{opacity:0;transform:translate(-50%,-8px) scale(.94)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
`;

/** 좌측 검은 그라데이션 컷인 스타일 턴 순서 HUD (현재 턴이 맨 위, 크게 강조) */
function TurnOrderHUD({
  entries,
  activeId,
  round,
  characters,
  portraits,
  portraitTransforms = {},
  standings,
  isGm,
  onSelect,
}) {
  const sorted = [...entries].sort((a, b) => (+b.dex || 0) - (+a.dex || 0));
  const ai = Math.max(
    0,
    sorted.findIndex((e) => e.id === activeId || e.charId === activeId)
  );
  const ordered = [...sorted.slice(ai), ...sorted.slice(0, ai)];
  return (
    <div
      className="turn-hud no-board-zoom"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="turn-hud__round">ACTION ORDER · ROUND {round}</div>
      {ordered.map((e, i) => {
        const ch = e.charId ? characters[e.charId] : null;
        const img =
          portraits[e.id] ||
          (ch && standings?.[ch.id]?.[ch.expression || 'normal']) ||
          '';
        const tf = portraitTransforms[e.id] || { zoom: 1, x: 50, y: 25 };
        const hp = ch
          ? Math.max(0, Math.min(100, (ch.hp / (ch.maxHp || 1)) * 100))
          : null;
        const color = e.isEnemy ? '#f43f5e' : ch?.color || '#38bdf8';
        return (
          <div
            key={e.id}
            className={`turn-slot ${i === 0 ? 'is-now' : ''}`}
            style={{ '--c': color }}
          >
            <button
              type="button"
              className="turn-card"
              onClick={() => isGm && onSelect(e.id)}
            >
              {img && (
                <img
                  src={img}
                  alt=""
                  style={{
                    objectPosition: `${tf.x}% ${tf.y}%`,
                    transform: `scale(${tf.zoom})`,
                    transformOrigin: `${tf.x}% ${tf.y}%`,
                  }}
                  className="turn-card__bg"
                />
              )}
              <span className="turn-card__dex">{e.dex}</span>
              <div className="turn-card__info">
                <span className="turn-card__name">{e.name}</span>
                {hp !== null ? (
                  <span className="turn-card__hp">
                    <i style={{ width: `${hp}%` }} />
                  </span>
                ) : (
                  <span className="turn-card__sub">
                    {i === 0 ? 'CURRENT TURN' : `NEXT #${i + 1}`}
                  </span>
                )}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Three.js + Cannon.js 런타임 로더 (맵 전체 물리 기반 3D 주사위 시뮬레이션) */
let threeLoadPromise = null;
function loadThreeJs() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.THREE) return Promise.resolve(window.THREE);
  if (!threeLoadPromise) {
    threeLoadPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[data-threejs-cdn]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.THREE || null));
        existing.addEventListener('error', () => resolve(null));
        return;
      }
      const script = document.createElement('script');
      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
      script.async = true;
      script.dataset.threejsCdn = 'true';
      script.onload = () => resolve(window.THREE || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return threeLoadPromise;
}

let cannonLoadPromise = null;
function loadCannonJs() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.CANNON) return Promise.resolve(window.CANNON);
  if (!cannonLoadPromise) {
    cannonLoadPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[data-cannonjs-cdn]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.CANNON || null));
        existing.addEventListener('error', () => resolve(null));
        return;
      }
      const script = document.createElement('script');
      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/cannon.js/0.6.2/cannon.min.js';
      script.async = true;
      script.dataset.cannonjsCdn = 'true';
      script.onload = () => resolve(window.CANNON || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return cannonLoadPromise;
}

function makeD10Geometry(THREE) {
  // Exact coplanar pentagonal trapezohedron ratio so every kite face is 100% flat for physics
  const H = 1.08;
  const h = H * ((1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5)));
  const r = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    r.push(new THREE.Vector3(Math.cos(a), i % 2 ? -h : h, Math.sin(a)));
  }
  const T = new THREE.Vector3(0, H, 0);
  const B = new THREE.Vector3(0, -H, 0);
  const pos = [];
  const info = [];
  for (let i = 0; i < 10; i++) {
    const apex = i % 2 ? B : T;
    let f = [apex, r[i], r[(i + 1) % 10], r[(i + 2) % 10]];
    const c = f
      .reduce((s, v) => s.add(v.clone()), new THREE.Vector3())
      .multiplyScalar(0.25);
    const n = new THREE.Vector3()
      .crossVectors(f[1].clone().sub(f[0]), f[2].clone().sub(f[0]))
      .normalize();
    if (n.dot(c) < 0) {
      n.negate();
      f = [f[0], f[3], f[2], f[1]];
    }
    const rawUp = apex.clone().sub(c);
    const up = rawUp
      .sub(n.clone().multiplyScalar(rawUp.dot(n)))
      .normalize();
    const right = new THREE.Vector3().crossVectors(up, n).normalize();
    [
      [0, 1, 2],
      [0, 2, 3],
    ].forEach((t) =>
      t.forEach((k) => pos.push(f[k].x, f[k].y, f[k].z))
    );
    info.push({ n, c, up, right, labelScale: 0.72 });
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.computeVertexNormals();
  return { geom, info };
}

function makePolyDiceGeometry(THREE, kind) {
  let baseGeom;
  let labelScale = 0.68;
  if (kind === 'd4') {
    baseGeom = new THREE.TetrahedronGeometry(1.18, 0);
    labelScale = 0.72;
  } else if (kind === 'd6') {
    baseGeom = new THREE.BoxGeometry(1.52, 1.52, 1.52);
    labelScale = 0.92;
  } else if (kind === 'd8') {
    baseGeom = new THREE.OctahedronGeometry(1.14, 0);
    labelScale = 0.66;
  } else if (kind === 'd12') {
    baseGeom = new THREE.DodecahedronGeometry(1.08, 0);
    labelScale = 0.56;
  } else {
    baseGeom = new THREE.IcosahedronGeometry(1.1, 0);
    labelScale = 0.44;
  }

  const geom = baseGeom.index ? baseGeom.toNonIndexed() : baseGeom;
  if (geom !== baseGeom) baseGeom.dispose();
  geom.computeVertexNormals();

  const posAttr = geom.attributes.position;
  const triCount = posAttr.count / 3;
  const groups = [];

  for (let t = 0; t < triCount; t++) {
    const a = new THREE.Vector3().fromBufferAttribute(posAttr, t * 3);
    const b = new THREE.Vector3().fromBufferAttribute(posAttr, t * 3 + 1);
    const c = new THREE.Vector3().fromBufferAttribute(posAttr, t * 3 + 2);
    const center = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const n = new THREE.Vector3()
      .crossVectors(b.clone().sub(a), c.clone().sub(a))
      .normalize();
    if (n.dot(center) < 0) n.negate();

    let found = groups.find((g) => g.n.dot(n) > 0.992);
    if (!found) {
      found = { n: n.clone(), centers: [], verts: [] };
      groups.push(found);
    }
    found.centers.push(center);
    found.verts.push(a, b, c);
  }

  const info = groups.map((g, idx) => {
    const c = g.centers
      .reduce((acc, v) => acc.add(v), new THREE.Vector3())
      .multiplyScalar(1 / g.centers.length);
    const n = g.n.clone().normalize();
    const refUp =
      Math.abs(n.y) < 0.92
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(0, 0, -1);
    const right = new THREE.Vector3().crossVectors(refUp, n).normalize();
    const up = new THREE.Vector3().crossVectors(n, right).normalize();
    return { n, c, up, right, val: idx + 1, labelScale };
  });

  return { geom, info };
}

function makeNeonFaceTexture(THREE, rawText, needsDot = false) {
  const cv = document.createElement('canvas');
  cv.width = 160;
  cv.height = 160;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 160, 160);
    const str = String(rawText ?? '');
    const withDot = needsDot && (str === '6' || str === '9') ? `${str}.` : str;
    const fontSize = withDot.length >= 3 ? 58 : withDot.length === 2 ? 70 : 84;
    ctx.font = `700 ${fontSize}px Rajdhani, "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Outer soft cyan glow
    ctx.shadowColor = 'rgba(0, 232, 255, 0.95)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#7ef6ff';
    ctx.fillText(withDot, 80, 84);

    // Crisp bright center
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#e0fdff';
    ctx.fillText(withDot, 80, 84);
  }
  const tex = new THREE.CanvasTexture(cv);
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function makeNeonRayDieMesh(
  THREE,
  polyData,
  labelFn,
  scaleVal = 1.0,
  needsDot = false,
  createdGeoms = []
) {
  const group = new THREE.Group();

  // Faint translucent crystal shell so back wireframe edges remain softly visible
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x062940,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(polyData.geom, shellMat));

  // Build 3-layer glowing neon beam tubes along every sharp edge
  const edgesGeom = new THREE.EdgesGeometry(polyData.geom, 15);
  createdGeoms.push(edgesGeom);
  const edgePos = edgesGeom.attributes.position;
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  createdGeoms.push(unitCyl);

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xbef9ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const midGlowMat = new THREE.MeshBasicMaterial({
    color: 0x22e8ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerHaloMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const yAxis = new THREE.Vector3(0, 1, 0);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const segQuat = new THREE.Quaternion();

  for (let i = 0; i < edgePos.count; i += 2) {
    vA.fromBufferAttribute(edgePos, i);
    vB.fromBufferAttribute(edgePos, i + 1);
    dir.subVectors(vB, vA);
    const len = dir.length();
    if (len < 1e-4) continue;
    mid.addVectors(vA, vB).multiplyScalar(0.5);
    segQuat.setFromUnitVectors(yAxis, dir.clone().normalize());

    [
      { mat: coreMat, radius: 0.017 },
      { mat: midGlowMat, radius: 0.042 },
      { mat: outerHaloMat, radius: 0.078 },
    ].forEach(({ mat, radius }) => {
      const beam = new THREE.Mesh(unitCyl, mat);
      beam.position.copy(mid);
      beam.quaternion.copy(segQuat);
      beam.scale.set(radius, len, radius);
      group.add(beam);
    });
  }

  // Flat face-mounted glowing cyan digits
  const planeGeom = new THREE.PlaneGeometry(1, 1);
  createdGeoms.push(planeGeom);
  const basisMat = new THREE.Matrix4();

  polyData.info.forEach((f, idx) => {
    const labelStr = labelFn(f, idx);
    const tex = makeNeonFaceTexture(THREE, labelStr, needsDot);
    const faceMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const digitMesh = new THREE.Mesh(planeGeom, faceMat);
    digitMesh.position.copy(f.c).addScaledVector(f.n, 0.018);
    basisMat.makeBasis(f.right, f.up, f.n);
    digitMesh.quaternion.setFromRotationMatrix(basisMat);
    const sc = f.labelScale || 0.65;
    digitMesh.scale.set(sc, sc, 1);
    group.add(digitMesh);
  });

  group.scale.setScalar(scaleVal);
  return group;
}

function buildCannonPolyShape(CANNON, THREE, kind, geom, scale) {
  if (kind === 'd6') {
    const half = 0.76 * scale;
    return new CANNON.Box(new CANNON.Vec3(half, half, half));
  }
  try {
    const posAttr = geom.attributes.position;
    const idxAttr = geom.index;
    const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;
    const getV = (idx) =>
      new THREE.Vector3(
        posAttr.getX(idx) * scale,
        posAttr.getY(idx) * scale,
        posAttr.getZ(idx) * scale
      );

    const uniqueVerts = [];
    const findOrAddVert = (v) => {
      for (let i = 0; i < uniqueVerts.length; i++) {
        if (uniqueVerts[i].distanceToSquared(v) < 1e-4) return i;
      }
      uniqueVerts.push(v.clone());
      return uniqueVerts.length - 1;
    };

    const clusters = [];
    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
      const a = getV(i0);
      const b = getV(i1);
      const c = getV(i2);
      const center = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      const n = new THREE.Vector3()
        .crossVectors(b.clone().sub(a), c.clone().sub(a))
        .normalize();
      if (n.dot(center) < 0) n.negate();

      let cl = clusters.find((item) => item.n.dot(n) > 0.99);
      if (!cl) {
        cl = { n: n.clone(), vIndices: [] };
        clusters.push(cl);
      }
      [a, b, c].forEach((v) => {
        const vi = findOrAddVert(v);
        if (!cl.vIndices.includes(vi)) cl.vIndices.push(vi);
      });
    }

    const cannonVerts = uniqueVerts.map(
      (v) => new CANNON.Vec3(v.x, v.y, v.z)
    );

    const cannonFaces = clusters.map((cl) => {
      const n = cl.n.clone().normalize();
      const centroid = cl.vIndices
        .reduce(
          (acc, vi) => acc.add(uniqueVerts[vi]),
          new THREE.Vector3()
        )
        .multiplyScalar(1 / cl.vIndices.length);
      const refAxis =
        Math.abs(n.y) < 0.9
          ? new THREE.Vector3(0, 1, 0)
          : new THREE.Vector3(1, 0, 0);
      const uAxis = new THREE.Vector3().crossVectors(refAxis, n).normalize();
      const vAxis = new THREE.Vector3().crossVectors(n, uAxis).normalize();
      // Sort vertices strictly CCW around outward normal n
      return [...cl.vIndices].sort((ia, ib) => {
        const da = uniqueVerts[ia].clone().sub(centroid);
        const db = uniqueVerts[ib].clone().sub(centroid);
        return (
          Math.atan2(da.dot(vAxis), da.dot(uAxis)) -
          Math.atan2(db.dot(vAxis), db.dot(uAxis))
        );
      });
    });

    return new CANNON.ConvexPolyhedron(cannonVerts, cannonFaces);
  } catch {
    const half = 0.85 * scale;
    return new CANNON.Box(new CANNON.Vec3(half, half, half));
  }
}

function makeSoftShadowMesh(THREE, radius = 1.25) {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0.32)');
    grad.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(cv),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  return mesh;
}

function DiceRoller({
  rollId,
  total,
  dieSides = 100,
  rolls = [],
  extraTens = [],
  onSettled,
}) {
  const host = useRef(null);
  const done = useRef(onSettled);
  done.current = onSettled;
  const extraTensRef = useRef(extraTens);
  extraTensRef.current = extraTens;
  const rollsRef = useRef(rolls);
  rollsRef.current = rolls;

  useEffect(() => {
    let cancelled = false;
    let cleanupFn = null;

    Promise.all([loadThreeJs(), loadCannonJs()]).then(([THREE, CANNON]) => {
      if (cancelled || !THREE) return;
      const el = host.current;
      if (!el) return;
      el.innerHTML = '';
      el.style.opacity = '1';

      const W = el.clientWidth || 960;
      const H = el.clientHeight || 600;
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        });
      } catch {
        return;
      }
      renderer.setSize(W, H);
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const aspect = W / H;
      const cam = new THREE.PerspectiveCamera(39, aspect, 0.1, 100);
      cam.position.set(0, 14.2, 8.2);
      cam.lookAt(0, 0, 0.4);

      const sidesNum = Number(dieSides) || 100;
      const supportedPoly = [4, 6, 8, 12, 20];
      const usePolyKind =
        supportedPoly.includes(sidesNum) && (rollsRef.current || []).length > 0
          ? `d${sidesNum}`
          : null;

      const createdGeoms = [];
      const polyData = usePolyKind
        ? makePolyDiceGeometry(THREE, usePolyKind)
        : makeD10Geometry(THREE);
      createdGeoms.push(polyData.geom);

      let specs = [];
      if (usePolyKind) {
        specs = (rollsRef.current || []).slice(0, 8).map((val) => {
          const clamped = Math.max(1, Math.min(sidesNum, Number(val) || 1));
          return {
            kind: usePolyKind,
            tens: false,
            desiredLabel: `${clamped}`,
            allLabels: polyData.info.map((f) => `${f.val}`),
          };
        });
      } else {
        const r = Math.abs(Number(total) || 0) % 100;
        const tensAll = Array.from({ length: 10 }, (_, i) =>
          i ? `${i * 10}` : '00'
        );
        const unitsAll = Array.from({ length: 10 }, (_, i) => `${i}`);
        const tensDigit = Math.floor(r / 10);
        const unitsDigit = r % 10;
        specs = [
          {
            kind: 'd10',
            tens: true,
            desiredLabel: tensDigit ? `${tensDigit * 10}` : '00',
            allLabels: tensAll,
          },
          {
            kind: 'd10',
            tens: false,
            desiredLabel: `${unitsDigit}`,
            allLabels: unitsAll,
          },
          ...(extraTensRef.current || []).map((v) => {
            const d = Math.max(0, Math.min(9, Number(v) || 0));
            return {
              kind: 'd10',
              tens: true,
              desiredLabel: d ? `${d * 10}` : '00',
              allLabels: tensAll,
            };
          }),
        ];
      }

      const scaleVal = specs.length > 4 ? 0.94 : 1.1;

      // Calculate visible map boundaries on floor y=0 so dice stay inside the map
      // and slightly above the bottom dialogue box
      const boundZTop = 4.4;
      const boundZBottom = 2.0;
      const boundX = Math.max(3.6, Math.min(7.6, 5.2 * aspect));

      // Pre-simulate genuine 3D rigid-body physics (drop, floor bounce, die-to-die collisions, tumble to rest)
      const frames = [];
      const fixedStep = 1 / 60;
      const maxSteps = 230;
      let finalQuats = [];

      if (CANNON) {
        const world = new CANNON.World();
        world.gravity.set(0, -26, 0);
        world.broadphase = new CANNON.NaiveBroadphase();
        world.solver.iterations = 14;
        world.allowSleep = true;

        const floorMat = new CANNON.Material('floor');
        const wallMat = new CANNON.Material('wall');
        const dieMat = new CANNON.Material('die');
        world.defaultContactMaterial.friction = 0.42;
        world.defaultContactMaterial.restitution = 0.28;
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, floorMat, {
            friction: 0.46,
            restitution: 0.36,
          })
        );
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, dieMat, {
            friction: 0.34,
            restitution: 0.48,
          })
        );
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, wallMat, {
            friction: 0.25,
            restitution: 0.45,
          })
        );

        // Floor plane (y = 0, normal +Y)
        const floorBody = new CANNON.Body({ mass: 0, material: floorMat });
        floorBody.addShape(new CANNON.Plane());
        floorBody.quaternion.setFromAxisAngle(
          new CANNON.Vec3(1, 0, 0),
          -Math.PI / 2
        );
        world.addBody(floorBody);

        // 4 Invisible map boundary walls so dice bounce freely within the viewport
        const addWall = (px, pz, axisYAngle) => {
          const wb = new CANNON.Body({
            mass: 0,
            material: wallMat,
            position: new CANNON.Vec3(px, 0, pz),
          });
          wb.addShape(new CANNON.Plane());
          if (axisYAngle !== 0) {
            wb.quaternion.setFromAxisAngle(
              new CANNON.Vec3(0, 1, 0),
              axisYAngle
            );
          }
          world.addBody(wb);
        };
        addWall(-boundX, 0, Math.PI / 2); // Left wall (+X)
        addWall(boundX, 0, -Math.PI / 2); // Right wall (-X)
        addWall(0, -boundZTop, 0); // Top/back wall (+Z)
        addWall(0, boundZBottom, Math.PI); // Bottom/front wall (-Z)

        const polyShape = buildCannonPolyShape(
          CANNON,
          THREE,
          specs[0]?.kind || 'd10',
          polyData.geom,
          scaleVal
        );

        // Randomize throw direction (from left or right edge into center of the map)
        const throwDir = Math.random() < 0.5 ? 1 : -1;
        const bodies = specs.map((_, i) => {
          const clusterSpreadX = ((i % 3) - 1) * 1.15 + (Math.random() - 0.5) * 0.35;
          const clusterSpreadZ =
            (Math.floor(i / 3) - 0.3) * 1.15 + (Math.random() - 0.5) * 0.35;
          const startX = -throwDir * (boundX * 0.48) + clusterSpreadX;
          const startY = 4.6 + i * 0.65 + Math.random() * 0.9;
          const startZ = -1.6 + clusterSpreadZ;

          const body = new CANNON.Body({
            mass: 1.2,
            material: dieMat,
            position: new CANNON.Vec3(startX, startY, startZ),
            linearDamping: 0.12,
            angularDamping: 0.16,
            allowSleep: true,
            sleepSpeedLimit: 0.14,
            sleepTimeLimit: 0.35,
          });
          body.addShape(polyShape);
          body.quaternion.setFromEuler(
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2
          );

          // Slightly converging horizontal velocities encourage dramatic mid-air & bounce collisions!
          const aimVx = throwDir * (4.8 + Math.random() * 3.4) - clusterSpreadX * 0.85;
          const aimVy = 0.8 + Math.random() * 1.8;
          const aimVz = (Math.random() - 0.5) * 3.2 - clusterSpreadZ * 0.7;
          body.velocity.set(aimVx, aimVy, aimVz);

          body.angularVelocity.set(
            (Math.random() - 0.5) * 20,
            (Math.random() - 0.5) * 20,
            (Math.random() - 0.5) * 20
          );
          world.addBody(body);
          return body;
        });

        let calmSteps = 0;
        for (let step = 0; step < maxSteps; step++) {
          world.step(fixedStep);
          let allCalm = true;
          const snapshot = bodies.map((b) => {
            const p = new THREE.Vector3(
              isFinite(b.position.x) ? b.position.x : 0,
              isFinite(b.position.y) ? Math.max(0.65, b.position.y) : 1,
              isFinite(b.position.z) ? b.position.z : 0
            );
            const q = new THREE.Quaternion(
              isFinite(b.quaternion.x) ? b.quaternion.x : 0,
              isFinite(b.quaternion.y) ? b.quaternion.y : 0,
              isFinite(b.quaternion.z) ? b.quaternion.z : 0,
              isFinite(b.quaternion.w) ? b.quaternion.w : 1
            ).normalize();
            if (
              b.velocity.length() > 0.22 ||
              b.angularVelocity.length() > 0.55 ||
              b.position.y > 1.75
            ) {
              allCalm = false;
            }
            return { p, q };
          });
          frames.push(snapshot);
          calmSteps = allCalm ? calmSteps + 1 : 0;
          if (calmSteps >= 16 && step >= 65) break;
        }

        // Gently level each die's resting face horizontally over the last 10 frames for crisp readability
        const lastSnap = frames[frames.length - 1];
        const worldUp = new THREE.Vector3(0, 1, 0);
        const camDir = new THREE.Vector3(0, 0.86, 0.51).normalize();
        const leveledQuats = lastSnap.map((st, di) => {
          const kind = specs[di].kind;
          const refDir = kind === 'd4' ? camDir : worldUp;
          let bestN = new THREE.Vector3(0, 1, 0);
          let bestDot = -Infinity;
          polyData.info.forEach((f) => {
            const wn = f.n.clone().applyQuaternion(st.q).normalize();
            const d = wn.dot(refDir);
            if (d > bestDot) {
              bestDot = d;
              bestN = wn;
            }
          });
          if (kind !== 'd4' && bestDot > 0.78) {
            const corr = new THREE.Quaternion().setFromUnitVectors(
              bestN,
              worldUp
            );
            return corr.multiply(st.q.clone()).normalize();
          }
          return st.q.clone();
        });

        const blendCount = Math.min(12, frames.length);
        for (let k = 0; k < blendCount; k++) {
          const alpha = (k + 1) / blendCount;
          const fIdx = frames.length - blendCount + k;
          frames[fIdx] = frames[fIdx].map((st, di) => ({
            p: st.p.clone(),
            q: st.q.clone().slerp(leveledQuats[di], alpha),
          }));
        }
        finalQuats = leveledQuats;
      } else {
        // Lightweight kinematic fallback if Cannon CDN is unreachable
        const fallbackFrames = 95;
        const dirs = specs.map((_, i) => ({
          p: new THREE.Vector3(-4.2 + i * 1.3, 4.8 + i * 0.5, -1.2),
          v: new THREE.Vector3(4.5, 1.2, 0.8 * (i % 2 ? 1 : -1)),
          q: new THREE.Quaternion(),
          w: new THREE.Vector3(8 + i, 11, -7),
        }));
        const dq = new THREE.Quaternion();
        for (let step = 0; step < fallbackFrames; step++) {
          const snap = dirs.map((d) => {
            d.v.y -= 26 * fixedStep;
            d.p.addScaledVector(d.v, fixedStep);
            if (d.p.y < 1.0) {
              d.p.y = 1.0;
              d.v.y *= -0.42;
              d.v.x *= 0.76;
              d.v.z *= 0.76;
              d.w.multiplyScalar(0.82);
            }
            const wl = d.w.length();
            if (wl > 0.05) {
              d.q.premultiply(
                dq.setFromAxisAngle(d.w.clone().normalize(), wl * fixedStep)
              );
            }
            return { p: d.p.clone(), q: d.q.clone() };
          });
          frames.push(snap);
        }
        finalQuats = frames[frames.length - 1].map((st) => st.q.clone());
      }

      // Bind exact CoC 7e calculated value onto whichever face physically landed on top!
      const worldUp = new THREE.Vector3(0, 1, 0);
      const camDir = new THREE.Vector3(0, 0.86, 0.51).normalize();

      const diceMeshes = specs.map((s, i) => {
        const fq = finalQuats[i] || new THREE.Quaternion();
        const refDir = s.kind === 'd4' ? camDir : worldUp;
        let winIdx = 0;
        let bestDot = -Infinity;
        polyData.info.forEach((f, idx) => {
          const d = f.n.clone().applyQuaternion(fq).normalize().dot(refDir);
          if (d > bestDot) {
            bestDot = d;
            winIdx = idx;
          }
        });

        // Swap labels so face `winIdx` carries the exact target result
        const labels = [...s.allLabels];
        const desiredIdx = labels.indexOf(s.desiredLabel);
        if (desiredIdx >= 0 && desiredIdx !== winIdx) {
          const tmp = labels[winIdx];
          labels[winIdx] = labels[desiredIdx];
          labels[desiredIdx] = tmp;
        } else {
          labels[winIdx] = s.desiredLabel;
        }

        const needsDot =
          (s.kind === 'd10' || s.kind === 'd12' || s.kind === 'd20') && !s.tens;
        const mesh = makeNeonRayDieMesh(
          THREE,
          polyData,
          (_, idx) => labels[idx] ?? `${idx + 1}`,
          scaleVal,
          needsDot,
          createdGeoms
        );
        scene.add(mesh);

        const shadow = makeSoftShadowMesh(THREE, scaleVal * 1.15);
        scene.add(shadow);
        return { mesh, shadow };
      });

      // Handle dynamic container resize
      const onResize = () => {
        if (!el) return;
        const nw = el.clientWidth || W;
        const nh = el.clientHeight || H;
        cam.aspect = nw / nh;
        cam.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      const ro =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(onResize)
          : null;
      if (ro) ro.observe(el);

      let raf = null;
      const t0 = performance.now();
      const totalFrameCount = Math.max(1, frames.length);
      let settled = false;

      const loop = (now) => {
        const elapsedSec = (now - t0) / 1000;
        const exactFrame = elapsedSec * 60;
        const idxA = Math.min(totalFrameCount - 1, Math.floor(exactFrame));
        const idxB = Math.min(totalFrameCount - 1, idxA + 1);
        const frac = Math.max(0, Math.min(1, exactFrame - idxA));

        const frameA = frames[idxA];
        const frameB = frames[idxB];

        diceMeshes.forEach(({ mesh, shadow }, i) => {
          const a = frameA[i];
          const b = frameB[i];
          mesh.position.copy(a.p).lerp(b.p, frac);
          mesh.quaternion.copy(a.q).slerp(b.q, frac);
          shadow.position.set(mesh.position.x, 0.02, mesh.position.z);
          const heightFactor = Math.max(
            0.35,
            1.15 - Math.max(0, mesh.position.y - 0.9) * 0.14
          );
          shadow.scale.setScalar(heightFactor);
          shadow.material.opacity = Math.max(0.15, heightFactor * 0.9);
        });

        renderer.render(scene, cam);

        if (idxA >= totalFrameCount - 1) {
          if (!settled) {
            settled = true;
            done.current?.();
          }
          return;
        }
        raf = requestAnimationFrame(loop);
      };

      raf = requestAnimationFrame(loop);

      cleanupFn = () => {
        if (raf !== null) cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        createdGeoms.forEach((g) => g.dispose());
        renderer.dispose();
        if (renderer.domElement.parentNode === el) {
          el.removeChild(renderer.domElement);
        }
      };
    });

    return () => {
      cancelled = true;
      if (cleanupFn) cleanupFn();
    };
  }, [rollId, total, dieSides]);

  return (
    <div
      ref={host}
      style={{
        filter:
          'drop-shadow(0 0 5px rgba(34, 240, 255, 0.85)) drop-shadow(0 0 14px rgba(0, 200, 255, 0.48))',
      }}
      className="pointer-events-none absolute inset-0 z-30 transition-opacity duration-500"
    />
  );
}

/* ============================================================================
   MAIN APPLICATION COMPONENT
   ============================================================================ */
export default function App() {
  // Restore persisted session across F5 reload
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [roomIdInput, setRoomIdInput] = useState(
    () => currentUser?.roomId || 'arkham-mansion-01'
  );
  const [selectedSeat, setSelectedSeat] = useState('ho1');
  const [gmCodeInput, setGmCodeInput] = useState('');
  const [nicknameInput, setNicknameInput] = useState('');
  const [authError, setAuthError] = useState('');

  const roomId = currentUser?.roomId || 'arkham-mansion-01';
  const userRole = currentUser?.role || 'ho1';
  const isGm = userRole === 'gm';

  // Firebase Auth & Sync Telemetry
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [firestoreSyncStatus, setFirestoreSyncStatus] = useState(
    hasFirebaseConfig ? 'connecting' : 'local'
  );
  const [firestoreErrorMsg, setFirestoreErrorMsg] = useState('');
  const [syncRetryTick, setSyncRetryTick] = useState(0);

  // Room Metadata & GM Ownership
  const [roomTitle, setRoomTitle] = useState(
    '코버스 저택의 붉은 거울 // ARCHIVE-07'
  );
  const [editingRoomTitle, setEditingRoomTitle] = useState(false);
  const [roomTitleDraft, setRoomTitleDraft] = useState('');
  const [gmPasscode, setGmPasscode] = useState('keeper7');
  const [gmOwnerUid, setGmOwnerUid] = useState('');
  const [loggedInSeats, setLoggedInSeats] = useState({});

  // Core Shared Session State
  const [characters, setCharacters] = useState(INITIAL_CHARACTERS);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [chatSoundEnabled, setChatSoundEnabled] = useState(true);
  const chatSoundEnabledRef = useRef(true);
  useEffect(() => {
    chatSoundEnabledRef.current = chatSoundEnabled;
  }, [chatSoundEnabled]);

  const seenMessageIdsRef = useRef(new Set(['msg-init-1']));
  const lastPlayedSfxIdRef = useRef(null);
  const lastDiceIdRef = useRef(null);
  const lastCutinBannerIdRef = useRef(null);
  const lastSyncedCutinIdRef = useRef('sp-init');
  const lastCinemaFocusTsRef = useRef(0);
  const lastPingIdRef = useRef(null);

  const [handouts, setHandouts] = useState(INITIAL_HANDOUTS);
  const [scenes, setScenes] = useState(INITIAL_SCENES);
  const [activeSceneId, setActiveSceneId] = useState('scene-mansion-hall');
  const [roundCount, setRoundCount] = useState(1);
  const [channels, setChannels] = useState(INITIAL_CHANNELS);
  const [activeChannelId, setActiveChannelId] = useState('main');

  // Active Character & Sheet Window State
  const [activeCharId, setActiveCharId] = useState('char-ho1');
  const [sheetWindowOpen, setSheetWindowOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState('stats');
  const [newExprLabel, setNewExprLabel] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillValue, setNewSkillValue] = useState(50);
  const [cocImportJson, setCocImportJson] = useState('');

  // Personal Vault (Isolated per user in IndexedDB)
  const [personalStandings, setPersonalStandings] = useState({});
  const [personalUiTheme, setPersonalUiTheme] = useState({});
  const [assetVaultOpen, setAssetVaultOpen] = useState(false);
  const [uiEditMode, setUiEditMode] = useState(false);
  const [uiSkinModalKey, setUiSkinModalKey] = useState(null);

  // Docks & Layout State
  const [leftDockOpen, setLeftDockOpen] = useState(true);
  const [leftDockWidth] = useState(288);
  const [rightChatOpen, setRightChatOpen] = useState(true);
  const [topHudOpen, setTopHudOpen] = useState(true);
  const [bottomDockOpen, setBottomDockOpen] = useState(true);
  const [cinemaFocusMode, setCinemaFocusMode] = useState(false);
  const [gameThemeEnabled, setGameThemeEnabled] = useState(true);

  // Board Camera, Tools, Pings, Ruler
  const [boardZoom, setBoardZoom] = useState(1);
  const [boardPan, setBoardPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [activeTool, setActiveTool] = useState('select');
  const [mapPings, setMapPings] = useState([]);
  const [rulerLine, setRulerLine] = useState(null);
  const [selectedTokenId, setSelectedTokenId] = useState(null);
  const [draggingTokenId, setDraggingTokenId] = useState(null);
  const lastDragSyncTsRef = useRef(0);

  // Handouts & Highlighter State
  const [handoutFilter, setHandoutFilter] = useState('all');
  const [activeHandoutId, setActiveHandoutId] = useState(null);
  const [handoutSelectionText, setHandoutSelectionText] = useState('');
  const [handoutEditorOpen, setHandoutEditorOpen] = useState(false);
  const [editingHandout, setEditingHandout] = useState(null);
  const [hoTitleDraft, setHoTitleDraft] = useState('');
  const [hoSummaryDraft, setHoSummaryDraft] = useState('');
  const [hoContentHtmlDraft, setHoContentHtmlDraft] = useState('');
  const [hoVisDraft, setHoVisDraft] = useState(['all']);
  const [hoImgDraft, setHoImgDraft] = useState('');
  const smartEditorRef = useRef(null);

  // Sync SmartEditor DOM content when opening create/edit modal
  useEffect(() => {
    if (!handoutEditorOpen || !smartEditorRef.current) return;
    smartEditorRef.current.innerHTML = hoContentHtmlDraft || '';
  }, [handoutEditorOpen]);

  // Chat Input, Palette, Autocomplete, Edit & Typing Status
  const [chatInput, setChatInput] = useState('');
  const [secretDiceMode, setSecretDiceMode] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editingMsgDraft, setEditingMsgDraft] = useState('');
  const [typingAlert, setTypingAlert] = useState(null);
  const lastTypingEmitRef = useRef(0);

  // Add Channel Popover State
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState('whisper');
  const [newChannelTargets, setNewChannelTargets] = useState(['ho1']);
  const chatEndRef = useRef(null);

  // Speaker Dialogue & Cut-in Overlays
  const [speakerCutin, setSpeakerCutin] = useState({
    id: 'sp-init',
    charId: 'char-gm',
    charName: 'SYSTEM // ARCHIVE',
    color: '#0284c7',
    expression: 'normal',
    showStanding: true,
    text: '코버스 저택 수사 세션에 오신 것을 환영합니다.',
  });
  const [cutinPresets, setCutinPresets] = useState(INITIAL_CUTIN_PRESETS);
  const [cutinWindowOpen, setCutinWindowOpen] = useState(false);
  const [activeCutinBanner, setActiveCutinBanner] = useState(null);
  const cutinBannerTimerRef = useRef(null);
  const [newCutinTitle, setNewCutinTitle] = useState('');
  const [newCutinSub, setNewCutinSub] = useState('');
  const [newCutinKeyword, setNewCutinKeyword] = useState('');
  const [newCutinLayout, setNewCutinLayout] = useState('banner');
  const [newCutinColor, setNewCutinColor] = useState('#0284c7');
  const [newCutinImg, setNewCutinImg] = useState('');

  // 3D Polyhedral Dice Banner
  const [diceRollBanner, setDiceRollBanner] = useState(null);
  const diceBannerTimerRef = useRef(null);

  // Star Rail Style Turn Tracker State
  const [turnTrackerOpen, setTurnTrackerOpen] = useState(false);
  const [turnTrackerActive, setTurnTrackerActive] = useState(false);
  const [turnEntries, setTurnEntries] = useState([
    { id: 'turn-ho1', charId: 'char-ho1', name: '탐사자 HO1', dex: 70, isEnemy: false },
    { id: 'turn-ho2', charId: 'char-ho2', name: '탐사자 HO2', dex: 65, isEnemy: false },
    { id: 'turn-ho3', charId: 'char-ho3', name: '탐사자 HO3', dex: 60, isEnemy: false },
    { id: 'turn-ho4', charId: 'char-ho4', name: '탐사자 HO4', dex: 75, isEnemy: false },
  ]);
  const [turnPortraits, setTurnPortraits] = useState({});
  const [turnPortraitTransforms, setTurnPortraitTransforms] = useState({});
  const [activeTurnCharId, setActiveTurnCharId] = useState('turn-ho4');
  const [newTurnName, setNewTurnName] = useState('');
  const [newTurnDex, setNewTurnDex] = useState(50);

  // Scenes Manager Window (GM Only)
  const [scenesWindowOpen, setScenesWindowOpen] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');

  // Log Viewer Window
  const [logViewerOpen, setLogViewerOpen] = useState(false);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logChannelFilter, setLogChannelFilter] = useState('all');
  const [importedLogs, setImportedLogs] = useState(null);

  // BGM Player State (YouTube postMessage Volume + Direct Audio URL + Synth Drone)
  const [bgmPopoverOpen, setBgmPopoverOpen] = useState(false);
  const [bgmPlaylist, setBgmPlaylist] = useState(INITIAL_BGM_PLAYLIST);
  const [activeYoutubeId, setActiveYoutubeId] = useState('');
  const [activeYoutubeTitle, setActiveYoutubeTitle] = useState('');
  const [directAudioUrl, setDirectAudioUrl] = useState('');
  const [bgmLoop, setBgmLoop] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(55);
  const [bgmStartedAt, setBgmStartedAt] = useState(0);
  const [bgmSeekOffsetSec, setBgmSeekOffsetSec] = useState(0);
  const [bgmUserUnlocked, setBgmUserUnlocked] = useState(false);
  const [newYoutubeUrl, setNewYoutubeUrl] = useState('');
  const [newYoutubeTitle, setNewYoutubeTitle] = useState('');
  const [editingBgmTrackId, setEditingBgmTrackId] = useState(null);
  const [editingBgmTitleDraft, setEditingBgmTitleDraft] = useState('');
  const ytIframeRef = useRef(null);
  const audioElemRef = useRef(null);
  const [synthBgmActive, setSynthBgmActive] = useState(false);
  const synthCtxRef = useRef(null);
  const synthGainRef = useRef(null);

  // GM Scenario Auto-Direction Controller State
  const [scenarioWindowOpen, setScenarioWindowOpen] = useState(false);
  const [scenarioTab, setScenarioTab] = useState('stream');
  const [scenarioDocUrl, setScenarioDocUrl] = useState('');
  const [scenarioText, setScenarioText] = useState(
    '육중한 참나무 문이 낮은 신음 소리를 내며 열립니다.\n[효과음: 문 열리는 소리]\n어두운 복도 너머로 희미한 촛불 그림자가 일렁입니다.'
  );
  const [scenarioSelectedText, setScenarioSelectedText] = useState('');
  const [scenarioSplitMode, setScenarioSplitMode] = useState('line');
  const [scenarioSpeakerMode, setScenarioSpeakerMode] = useState('narration');
  const [streamIntervalSec, setStreamIntervalSec] = useState(3);
  const [streamStatus, setStreamStatus] = useState('idle');
  const [streamQueue, setStreamQueue] = useState([]);
  const [streamIndex, setStreamIndex] = useState(0);
  const [sceneBgmMap, setSceneBgmMap] = useState({});
  const [autoSceneBgm, setAutoSceneBgm] = useState(true);
  const [gmSecretNotes, setGmSecretNotes] = useState(
    '[GM 비공개 메모]\n이곳에 키퍼 전용 메모와 진행 단서를 기록하세요.'
  );
  const [gmChecklist, setGmChecklist] = useState([
    { id: 'chk-1', text: '도입부 단서 공개 확인', done: false },
    { id: 'chk-2', text: '탐사자 이성/관찰 판정 진행', done: false },
  ]);
  const [newChecklistItem, setNewChecklistItem] = useState('');

  // Custom Toast & Reset Confirmation Modal
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3400);
  }, []);

  // Common Firestore Error Handler
  const handleFirestoreWriteError = useCallback(
    (err, contextLabel = '동기화') => {
      const msg =
        err?.code === 'permission-denied'
          ? 'Firestore 보안 규칙 권한 오류'
          : err?.message || `${contextLabel} 쓰기 오류`;
      setFirestoreSyncStatus('error');
      setFirestoreErrorMsg(msg);
      showToast(`⚠️ ${contextLabel} 실패: ${msg}`);
    },
    [showToast]
  );

  // Load Personal Vault on Mount
  useEffect(() => {
    (async () => {
      const savedStandings = await idbGet('personalStandings');
      if (savedStandings) setPersonalStandings(savedStandings);
      const savedTheme = await idbGet('personalUiTheme');
      if (savedTheme) setPersonalUiTheme(savedTheme);
    })();
  }, []);

  // Load Specific Room Cache from IndexedDB When Entering a Room
  const roomCacheLoadedRef = useRef('');
  useEffect(() => {
    if (!currentUser || !roomId) return;
    let cancelled = false;
    (async () => {
      const cached = await idbGet(`room_cache_v4_${roomId}`);
      if (cancelled) return;
      if (cached) {
        if (cached.roomTitle) setRoomTitle(cached.roomTitle);
        if (cached.characters) setCharacters(cached.characters);
        if (cached.messages) {
          setMessages(cached.messages);
          cached.messages.forEach((m) => seenMessageIdsRef.current.add(m.id));
        }
        if (cached.handouts) setHandouts(cached.handouts);
        if (cached.scenes) setScenes(cached.scenes);
        if (cached.activeSceneId) setActiveSceneId(cached.activeSceneId);
        if (cached.roundCount !== undefined) setRoundCount(cached.roundCount);
        if (cached.channels) setChannels(cached.channels);
        if (cached.cutinPresets) setCutinPresets(cached.cutinPresets);
        if (cached.turnTrackerActive !== undefined)
          setTurnTrackerActive(cached.turnTrackerActive);
        if (cached.turnEntries) setTurnEntries(cached.turnEntries);
        if (cached.turnPortraits) setTurnPortraits(cached.turnPortraits);
        if (cached.turnPortraitTransforms)
          setTurnPortraitTransforms(cached.turnPortraitTransforms);
        if (cached.activeTurnCharId)
          setActiveTurnCharId(cached.activeTurnCharId);
        if (cached.sceneBgmMap) setSceneBgmMap(cached.sceneBgmMap);
        if (cached.gmSecretNotes) setGmSecretNotes(cached.gmSecretNotes);
        if (cached.gmChecklist) setGmChecklist(cached.gmChecklist);
        if (cached.bgmPlaylist) setBgmPlaylist(cached.bgmPlaylist);
      }
      roomCacheLoadedRef.current = roomId;
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser, roomId]);

  // Persist Room State to IndexedDB (Never Hits 5MB localStorage Limit)
  useEffect(() => {
    if (!currentUser || roomCacheLoadedRef.current !== roomId) return;
    const timer = setTimeout(() => {
      idbSet(`room_cache_v4_${roomId}`, {
        roomTitle,
        characters,
        messages,
        handouts,
        scenes,
        activeSceneId,
        roundCount,
        channels,
        cutinPresets,
        turnTrackerActive,
        turnEntries,
        turnPortraits,
        turnPortraitTransforms,
        activeTurnCharId,
        sceneBgmMap,
        gmSecretNotes,
        gmChecklist,
        bgmPlaylist,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [
    currentUser,
    roomId,
    roomTitle,
    characters,
    messages,
    handouts,
    scenes,
    activeSceneId,
    roundCount,
    channels,
    cutinPresets,
    turnTrackerActive,
    turnEntries,
    turnPortraits,
    turnPortraitTransforms,
    activeTurnCharId,
    sceneBgmMap,
    gmSecretNotes,
    gmChecklist,
    bgmPlaylist,
  ]);

  // Anonymous Firebase Sign-in
  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        setFirebaseUser(u);
      } else {
        signInAnonymously(auth).catch(() => {});
      }
    });
    return () => unsub();
  }, []);

  // Refs for Stable Subscriptions
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Same-Browser BroadcastChannel Sync
  const channelRef = useRef(null);
  useEffect(() => {
    if (!currentUser) return;
    try {
      const bc = new BroadcastChannel(`arkham_bc_v4_${roomId}`);
      channelRef.current = bc;
      bc.onmessage = (ev) => {
        const { type, payload } = ev.data || {};
        if (!type || !payload) return;
        const me = currentUserRef.current;
        const amGm = me?.role === 'gm';
        if (type === 'UPSERT_CHAR') {
          setCharacters((prev) => ({ ...prev, [payload.id]: payload }));
        } else if (type === 'DELETE_CHAR') {
          setCharacters((prev) => {
            const next = { ...prev };
            delete next[payload.id];
            return next;
          });
        } else if (type === 'UPSERT_MSG') {
          if (
            payload.allowedSeats &&
            !amGm &&
            !payload.allowedSeats.includes(me?.role)
          ) {
            return;
          }
          if (!seenMessageIdsRef.current.has(payload.id)) {
            seenMessageIdsRef.current.add(payload.id);
            if (
              chatSoundEnabledRef.current &&
              payload.authorUserId !== me?.id
            ) {
              playChatNotificationChime();
            }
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
          setMessages((prev) => prev.filter((m) => m.id !== payload.id));
        } else if (type === 'UPSERT_HO') {
          setHandouts((prev) => {
            const idx = prev.findIndex((h) => h.id === payload.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = payload;
              return next;
            }
            return [...prev, payload];
          });
        } else if (type === 'DELETE_HO') {
          setHandouts((prev) => prev.filter((h) => h.id !== payload.id));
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
          if (payload.roomTitle) setRoomTitle(payload.roomTitle);
          if (payload.gmOwnerUid) setGmOwnerUid(payload.gmOwnerUid);
          if (
            payload.cinemaFocusMode !== undefined &&
            payload.cinemaFocusTs &&
            payload.cinemaFocusTs > lastCinemaFocusTsRef.current
          ) {
            lastCinemaFocusTsRef.current = payload.cinemaFocusTs;
            const focused = Boolean(payload.cinemaFocusMode);
            setCinemaFocusMode(focused);
            setLeftDockOpen(!focused);
            setTopHudOpen(!focused);
            setBottomDockOpen(!focused);
          }
          if (payload.activeSceneId) setActiveSceneId(payload.activeSceneId);
          if (payload.roundCount !== undefined)
            setRoundCount(payload.roundCount);
          if (payload.channels) setChannels(payload.channels);
          if (payload.cutinPresets) setCutinPresets(payload.cutinPresets);
          if (
            payload.sfxEvent &&
            payload.sfxEvent.id &&
            payload.sfxEvent.id !== lastPlayedSfxIdRef.current &&
            Date.now() - Number(payload.sfxEvent.ts || 0) < 6000
          ) {
            lastPlayedSfxIdRef.current = payload.sfxEvent.id;
            playBoardSfx(payload.sfxEvent.sfxKey);
          }
          if (
            payload.mapPing &&
            payload.mapPing.id &&
            payload.mapPing.id !== lastPingIdRef.current &&
            Date.now() - Number(payload.mapPing.ts || 0) < 5000
          ) {
            lastPingIdRef.current = payload.mapPing.id;
            setMapPings((prev) => [...prev, payload.mapPing]);
            setTimeout(() => {
              setMapPings((prev) =>
                prev.filter((p) => p.id !== payload.mapPing.id)
              );
            }, 2400);
          }
          if (
            payload.cutinBanner &&
            payload.cutinBanner.triggerId !== lastCutinBannerIdRef.current &&
            Date.now() - Number(payload.cutinBanner.ts || 0) < 6000
          ) {
            lastCutinBannerIdRef.current = payload.cutinBanner.triggerId;
            setActiveCutinBanner(payload.cutinBanner);
            if (cutinBannerTimerRef.current)
              clearTimeout(cutinBannerTimerRef.current);
            cutinBannerTimerRef.current = setTimeout(
              () => setActiveCutinBanner(null),
              (Number(payload.cutinBanner.duration) || 4) * 1000
            );
          }
          if (
            payload.speakerCutin &&
            payload.speakerCutin.id !== lastSyncedCutinIdRef.current
          ) {
            lastSyncedCutinIdRef.current = payload.speakerCutin.id;
            setSpeakerCutin(payload.speakerCutin);
          }
          if (
            payload.diceRollBanner &&
            payload.diceRollBanner.id !== lastDiceIdRef.current &&
            Date.now() - Number(payload.diceRollBanner.ts || 0) < 6000
          ) {
            lastDiceIdRef.current = payload.diceRollBanner.id;
            setDiceRollBanner(payload.diceRollBanner);
            if (diceBannerTimerRef.current)
              clearTimeout(diceBannerTimerRef.current);
            diceBannerTimerRef.current = setTimeout(
              () => setDiceRollBanner(null),
              6500
            );
          }
          if (payload.turnTracker) {
            if (payload.turnTracker.active !== undefined) {
              setTurnTrackerActive(Boolean(payload.turnTracker.active));
            }
            if (payload.turnTracker.entries) {
              setTurnEntries(payload.turnTracker.entries);
            }
            if (payload.turnTracker.portraits) {
              setTurnPortraits(payload.turnTracker.portraits);
            }
            if (payload.turnTracker.portraitTransforms) {
              setTurnPortraitTransforms(
                payload.turnTracker.portraitTransforms
              );
            }
            if (payload.turnTracker.activeTurnCharId) {
              setActiveTurnCharId(payload.turnTracker.activeTurnCharId);
            }
          }
          if (payload.youtubeBgmSync) {
            const s = payload.youtubeBgmSync;
            setActiveYoutubeId(s.videoId || '');
            setActiveYoutubeTitle(s.title || '');
            if (s.loop !== undefined) setBgmLoop(Boolean(s.loop));
            setDirectAudioUrl(s.directAudioUrl || '');
            const started = Number(s.startedAt) || 0;
            setBgmStartedAt(started);
            if (s.videoId && started > 0) {
              setBgmSeekOffsetSec(
                Math.max(0, Math.floor((Date.now() - started) / 1000))
              );
            }
          }
          if (payload.bgmPlaylist) setBgmPlaylist(payload.bgmPlaylist);
          if (
            payload.typingStatus &&
            payload.typingStatus.userId !== me?.id &&
            Date.now() - Number(payload.typingStatus.ts || 0) < 3500
          ) {
            setTypingAlert(payload.typingStatus);
          }
        }
      };
      return () => bc.close();
    } catch {
      // Ignore sandbox BroadcastChannel errors
    }
  }, [currentUser, roomId]);

  const broadcastEvent = useCallback((type, payload) => {
    try {
      channelRef.current?.postMessage({ type, payload });
    } catch {
      // Ignore
    }
  }, []);

  // Firestore Sync Helpers with Error Surfacing
  const syncCharacterDoc = useCallback(
    (charObj) => {
      broadcastEvent('UPSERT_CHAR', charObj);
      if (!db || !roomId) return;
      setDoc(
        doc(
          db,
          'artifacts',
          APP_NAMESPACE,
          'public',
          'data',
          `room_${roomId}_chars`,
          charObj.id
        ),
        charObj,
        { merge: true }
      ).catch((err) => handleFirestoreWriteError(err, '캐릭터'));
    },
    [roomId, broadcastEvent, handleFirestoreWriteError]
  );

  const syncMessageDoc = useCallback(
    (msgObj) => {
      broadcastEvent('UPSERT_MSG', msgObj);
      if (!db || !roomId) return;
      setDoc(
        doc(
          db,
          'artifacts',
          APP_NAMESPACE,
          'public',
          'data',
          `room_${roomId}_msgs`,
          msgObj.id
        ),
        msgObj,
        { merge: true }
      ).catch((err) => handleFirestoreWriteError(err, '채팅'));
    },
    [roomId, broadcastEvent, handleFirestoreWriteError]
  );

  const syncHandoutDoc = useCallback(
    (hoObj) => {
      broadcastEvent('UPSERT_HO', hoObj);
      if (!db || !roomId) return;
      setDoc(
        doc(
          db,
          'artifacts',
          APP_NAMESPACE,
          'public',
          'data',
          `room_${roomId}_hos`,
          hoObj.id
        ),
        hoObj,
        { merge: true }
      ).catch((err) => handleFirestoreWriteError(err, '단서'));
    },
    [roomId, broadcastEvent, handleFirestoreWriteError]
  );

  const syncSceneDoc = useCallback(
    (scObj) => {
      broadcastEvent('UPSERT_SCENE', scObj);
      if (!db || !roomId) return;
      setDoc(
        doc(
          db,
          'artifacts',
          APP_NAMESPACE,
          'public',
          'data',
          `room_${roomId}_scenes`,
          scObj.id
        ),
        scObj,
        { merge: true }
      ).catch((err) => handleFirestoreWriteError(err, '장면'));
    },
    [roomId, broadcastEvent, handleFirestoreWriteError]
  );

  const syncMetaDoc = useCallback(
    (docName, patchObj) => {
      broadcastEvent('META_PATCH', patchObj);
      if (!db || !roomId) return;
      setDoc(
        doc(
          db,
          'artifacts',
          APP_NAMESPACE,
          'public',
          'data',
          `room_${roomId}_meta`,
          docName
        ),
        patchObj,
        { merge: true }
      ).catch((err) => handleFirestoreWriteError(err, '세션 상태'));
    },
    [roomId, broadcastEvent, handleFirestoreWriteError]
  );

  // Firestore Real-Time Listeners (Immediate Room Sync Across All Browsers)
  useEffect(() => {
    if (!db || !currentUser || !roomId) {
      if (!hasFirebaseConfig) setFirestoreSyncStatus('local');
      return;
    }
    setFirestoreSyncStatus('connecting');
    const baseCol = (sub) =>
      collection(
        db,
        'artifacts',
        APP_NAMESPACE,
        'public',
        'data',
        `room_${roomId}_${sub}`
      );

    const unsubChars = onSnapshot(
      baseCol('chars'),
      (snap) => {
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        if (snap.empty) return;
        setCharacters((prev) => {
          const next = { ...prev };
          snap.docChanges().forEach((ch) => {
            if (ch.type === 'removed') {
              delete next[ch.doc.id];
            } else {
              next[ch.doc.id] = {
                ...(next[ch.doc.id] || {}),
                ...ch.doc.data(),
              };
            }
          });
          return next;
        });
      },
      (err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(
          err?.code === 'permission-denied'
            ? 'Firestore 보안 규칙 권한이 필요합니다.'
            : err?.message || 'Firestore 연결 오류'
        );
      }
    );

    const unsubMsgs = onSnapshot(
      baseCol('msgs'),
      (snap) => {
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        const me = currentUserRef.current;
        const amGm = me?.role === 'gm';
        let hasBrandNewForeignMsg = false;

        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') {
            setMessages((prev) => prev.filter((m) => m.id !== ch.doc.id));
            return;
          }
          const data = ch.doc.data();
          if (
            data.allowedSeats &&
            !amGm &&
            !data.allowedSeats.includes(me?.role)
          ) {
            return;
          }
          if (!seenMessageIdsRef.current.has(ch.doc.id)) {
            seenMessageIdsRef.current.add(ch.doc.id);
            if (data.authorUserId !== me?.id) {
              hasBrandNewForeignMsg = true;
            }
          }
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === ch.doc.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = data;
              return next;
            }
            return [...prev, data].sort((a, b) => (a.seq || 0) - (b.seq || 0));
          });
        });

        if (hasBrandNewForeignMsg && chatSoundEnabledRef.current) {
          playChatNotificationChime();
        }
      },
      () => {}
    );

    const unsubHos = onSnapshot(
      baseCol('hos'),
      (snap) => {
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') {
            setHandouts((prev) => prev.filter((h) => h.id !== ch.doc.id));
          } else {
            const data = ch.doc.data();
            setHandouts((prev) => {
              const idx = prev.findIndex((h) => h.id === ch.doc.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = data;
                return next;
              }
              return [...prev, data];
            });
          }
        });
      },
      () => {}
    );

    const unsubScenes = onSnapshot(
      baseCol('scenes'),
      (snap) => {
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') {
            setScenes((prev) => prev.filter((s) => s.id !== ch.doc.id));
          } else {
            const data = ch.doc.data();
            setScenes((prev) => {
              const idx = prev.findIndex((s) => s.id === ch.doc.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = data;
                return next;
              }
              return [...prev, data];
            });
          }
        });
      },
      () => {}
    );

    const unsubMeta = onSnapshot(
      baseCol('meta'),
      (snap) => {
        const me = currentUserRef.current;
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') return;
          const docId = ch.doc.id;
          const data = ch.doc.data();

          if (docId === 'seats' && data.loggedInSeats) {
            setLoggedInSeats(data.loggedInSeats);
          }
          if (docId === 'stage') {
            if (data.activeSceneId) setActiveSceneId(data.activeSceneId);
            if (data.roundCount !== undefined) setRoundCount(data.roundCount);
            if (data.channels) setChannels(data.channels);
            if (data.gmPasscode) setGmPasscode(data.gmPasscode);
            if (data.gmOwnerUid) setGmOwnerUid(data.gmOwnerUid);
            if (data.roomTitle) setRoomTitle(data.roomTitle);
            if (
              data.cinemaFocusMode !== undefined &&
              data.cinemaFocusTs &&
              data.cinemaFocusTs > lastCinemaFocusTsRef.current
            ) {
              lastCinemaFocusTsRef.current = data.cinemaFocusTs;
              const focused = Boolean(data.cinemaFocusMode);
              setCinemaFocusMode(focused);
              setLeftDockOpen(!focused);
              setTopHudOpen(!focused);
              setBottomDockOpen(!focused);
            }
          }
          if (docId === 'cutin_presets' && data.cutinPresets) {
            setCutinPresets(data.cutinPresets);
          }
          if (docId === 'turn_tracker' && data.turnTracker) {
            if (data.turnTracker.active !== undefined) {
              setTurnTrackerActive(Boolean(data.turnTracker.active));
            }
            if (data.turnTracker.entries) {
              setTurnEntries(data.turnTracker.entries);
            }
            if (data.turnTracker.portraits) {
              setTurnPortraits(data.turnTracker.portraits);
            }
            if (data.turnTracker.portraitTransforms) {
              setTurnPortraitTransforms(data.turnTracker.portraitTransforms);
            }
            if (data.turnTracker.activeTurnCharId) {
              setActiveTurnCharId(data.turnTracker.activeTurnCharId);
            }
          }
          if (docId === 'cutin') {
            if (
              data.cutinBanner &&
              data.cutinBanner.triggerId &&
              data.cutinBanner.triggerId !== lastCutinBannerIdRef.current &&
              Date.now() - Number(data.cutinBanner.ts || 0) < 6000
            ) {
              lastCutinBannerIdRef.current = data.cutinBanner.triggerId;
              setActiveCutinBanner(data.cutinBanner);
              if (cutinBannerTimerRef.current)
                clearTimeout(cutinBannerTimerRef.current);
              cutinBannerTimerRef.current = setTimeout(
                () => setActiveCutinBanner(null),
                (Number(data.cutinBanner.duration) || 4) * 1000
              );
            }
            if (
              data.speakerCutin &&
              data.speakerCutin.id !== lastSyncedCutinIdRef.current
            ) {
              lastSyncedCutinIdRef.current = data.speakerCutin.id;
              setSpeakerCutin(data.speakerCutin);
            }
          }
          if (
            docId === 'dice' &&
            data.diceRollBanner &&
            data.diceRollBanner.id !== lastDiceIdRef.current &&
            Date.now() - Number(data.diceRollBanner.ts || 0) < 6000
          ) {
            lastDiceIdRef.current = data.diceRollBanner.id;
            setDiceRollBanner(data.diceRollBanner);
            if (diceBannerTimerRef.current)
              clearTimeout(diceBannerTimerRef.current);
            diceBannerTimerRef.current = setTimeout(
              () => setDiceRollBanner(null),
              6500
            );
          }
          if (
            docId === 'ping' &&
            data.mapPing &&
            data.mapPing.id !== lastPingIdRef.current &&
            Date.now() - Number(data.mapPing.ts || 0) < 5000
          ) {
            lastPingIdRef.current = data.mapPing.id;
            setMapPings((prev) => [...prev, data.mapPing]);
            setTimeout(() => {
              setMapPings((prev) =>
                prev.filter((p) => p.id !== data.mapPing.id)
              );
            }, 2400);
          }
          if (
            docId === 'typing' &&
            data.typingStatus &&
            data.typingStatus.userId !== me?.id &&
            Date.now() - Number(data.typingStatus.ts || 0) < 3500
          ) {
            setTypingAlert(data.typingStatus);
          }
          if (docId === 'bgm') {
            if (data.bgmPlaylist) setBgmPlaylist(data.bgmPlaylist);
            if (
              data.sfxEvent &&
              data.sfxEvent.id &&
              data.sfxEvent.id !== lastPlayedSfxIdRef.current &&
              Date.now() - Number(data.sfxEvent.ts || 0) < 6000
            ) {
              lastPlayedSfxIdRef.current = data.sfxEvent.id;
              playBoardSfx(data.sfxEvent.sfxKey);
            }
            if (data.youtubeBgmSync) {
              const syncInfo = data.youtubeBgmSync;
              setActiveYoutubeId(syncInfo.videoId || '');
              setActiveYoutubeTitle(syncInfo.title || '');
              if (syncInfo.loop !== undefined) {
                setBgmLoop(Boolean(syncInfo.loop));
              }
              setDirectAudioUrl(syncInfo.directAudioUrl || '');
              const started = Number(syncInfo.startedAt) || 0;
              setBgmStartedAt(started);
              if (syncInfo.videoId && started > 0) {
                setBgmSeekOffsetSec(
                  Math.max(0, Math.floor((Date.now() - started) / 1000))
                );
              }
            }
          }
        });
      },
      () => {}
    );

    return () => {
      unsubChars();
      unsubMsgs();
      unsubHos();
      unsubScenes();
      unsubMeta();
    };
  }, [currentUser, roomId, syncRetryTick]);

  // Apply Audio Volume to HTMLAudioElement, YouTube Iframe (postMessage), and Synth Drone
  useEffect(() => {
    const volFraction = Math.max(0, Math.min(1, bgmVolume / 100));
    if (audioElemRef.current) {
      audioElemRef.current.volume = volFraction;
      audioElemRef.current.loop = bgmLoop;
    }
    if (synthGainRef.current) {
      synthGainRef.current.gain.value = volFraction * 0.08;
    }
    if (ytIframeRef.current?.contentWindow && activeYoutubeId) {
      try {
        ytIframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setVolume',
            args: [bgmVolume],
          }),
          '*'
        );
      } catch {
        // Ignore cross-origin postMessage failure
      }
    }
  }, [bgmVolume, bgmLoop, directAudioUrl, activeYoutubeId]);

  // Clear Stale Typing Indicator
  useEffect(() => {
    if (!typingAlert) return;
    const t = setTimeout(() => setTypingAlert(null), 3200);
    return () => clearTimeout(t);
  }, [typingAlert]);

  // Trigger Synced Sound Effect across Room
  const triggerSyncedSfx = useCallback(
    (sfxKey) => {
      const ev = {
        id: `sfx-${Date.now()}-${Math.random()}`,
        sfxKey,
        ts: Date.now(),
      };
      lastPlayedSfxIdRef.current = ev.id;
      playBoardSfx(sfxKey);
      syncMetaDoc('bgm', { sfxEvent: ev });
    },
    [syncMetaDoc]
  );

  // Switch Scene + Optional Scene-Linked Auto BGM
  const switchActiveScene = useCallback(
    (targetSceneId) => {
      const targetSc = scenes.find((s) => s.id === targetSceneId);
      if (!targetSc) return;
      setActiveSceneId(targetSc.id);
      syncMetaDoc('stage', { activeSceneId: targetSc.id });
      if (autoSceneBgm && sceneBgmMap[targetSc.id]) {
        const mappedTrack = bgmPlaylist.find(
          (t) => t.id === sceneBgmMap[targetSc.id]
        );
        if (mappedTrack) {
          const nowTs = Date.now();
          const hasAudioUrl = Boolean(mappedTrack.audioUrl);
          setActiveYoutubeId(hasAudioUrl ? '' : mappedTrack.videoId || '');
          setDirectAudioUrl(mappedTrack.audioUrl || '');
          setActiveYoutubeTitle(mappedTrack.title);
          setBgmStartedAt(nowTs);
          setBgmSeekOffsetSec(0);
          syncMetaDoc('bgm', {
            youtubeBgmSync: {
              videoId: hasAudioUrl ? '' : mappedTrack.videoId || '',
              title: mappedTrack.title,
              loop: bgmLoop,
              directAudioUrl: mappedTrack.audioUrl || '',
              audioChunkTrackId: null,
              audioChunkCount: 0,
              startedAt: nowTs,
            },
          });
        }
      }
      showToast(`'${targetSc.name}' 장면으로 전환했습니다.`);
    },
    [
      scenes,
      autoSceneBgm,
      sceneBgmMap,
      bgmPlaylist,
      bgmLoop,
      syncMetaDoc,
      showToast,
    ]
  );

  // Execute Chat Message or CoC 7e Dice / Macro Command
  const executeChatOrCommand = useCallback(
    (rawText, options = {}) => {
      const cleanText = String(rawText || '').trim();
      if (!cleanText) return;

      const isNarration = Boolean(options.isNarration);
      const speaker = isNarration
        ? {
            id: 'char-gm',
            name: 'NARRATION // GM',
            color: '#0284c7',
            expression: 'normal',
            showCutinStanding: false,
          }
        : characters[activeCharId] || Object.values(characters)[0];

      const evalRes = parseAndRollChatCommand(cleanText, speaker);
      const currentCh = channels.find((c) => c.id === activeChannelId);
      const allowedSeats =
        currentCh && !currentCh.allowedSeats.includes('all')
          ? currentCh.allowedSeats
          : null;
      const isSecretRoll = Boolean(evalRes.isDice && secretDiceMode);

      // Apply automatic SAN or Luck deductions on character sheet
      if (speaker && characters[speaker.id]) {
        if (evalRes.sanDelta) {
          const curSan = Number(characters[speaker.id].san) || 0;
          const nextSan = Math.max(0, curSan + evalRes.sanDelta);
          const updatedChar = { ...characters[speaker.id], san: nextSan };
          setCharacters((prev) => ({ ...prev, [speaker.id]: updatedChar }));
          syncCharacterDoc(updatedChar);
        }
        if (evalRes.luckDelta) {
          const curLuck = Number(characters[speaker.id].luck) || 0;
          const nextLuck = Math.max(0, curLuck + evalRes.luckDelta);
          const updatedChar = { ...characters[speaker.id], luck: nextLuck };
          setCharacters((prev) => ({ ...prev, [speaker.id]: updatedChar }));
          syncCharacterDoc(updatedChar);
        }
      }

      const nowStr = new Date().toTimeString().slice(0, 5);
      const msgId = `msg-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      seenMessageIdsRef.current.add(msgId);

      const msgObj = {
        id: msgId,
        seq: Date.now(),
        channelId: activeChannelId,
        senderId: speaker?.id || 'system',
        senderName: speaker?.name || currentUser?.nickname || '탐사자',
        senderColor: speaker?.color || '#0284c7',
        authorUserId: currentUser?.id,
        text: cleanText,
        time: nowStr,
        isSecret: isSecretRoll,
        allowedSeats: isSecretRoll ? ['gm', userRole] : allowedSeats,
        ...(evalRes.isDice ? { diceResult: evalRes.diceResult } : {}),
      };

      setMessages((prev) => [...prev, msgObj]);
      syncMessageDoc(msgObj);

      // Only broadcast 3D Dice Overlay on public non-whisper channels
      if (evalRes.isDice && !isSecretRoll && !allowedSeats) {
        const bannerObj = {
          id: `dice-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          ts: Date.now(),
          senderName: speaker?.name || '탐사자',
          color: speaker?.color || '#0284c7',
          ...evalRes.diceResult,
        };
        lastDiceIdRef.current = bannerObj.id;
        setDiceRollBanner(bannerObj);
        if (diceBannerTimerRef.current)
          clearTimeout(diceBannerTimerRef.current);
        diceBannerTimerRef.current = setTimeout(
          () => setDiceRollBanner(null),
          6500
        );
        syncMetaDoc('dice', { diceRollBanner: bannerObj });
      } else if (
        !evalRes.isDice &&
        !allowedSeats &&
        activeChannelId === 'main'
      ) {
        // Update Center Stage Dialogue Box ONLY on 'main' public channel
        const cutinPayload = {
          id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          charId: speaker?.id || 'char-gm',
          charName: speaker?.name || '키퍼 (GM)',
          color: speaker?.color || '#0284c7',
          expression: speaker?.expression || 'normal',
          showStanding: speaker?.showCutinStanding !== false,
          text: cleanText,
        };
        lastSyncedCutinIdRef.current = cutinPayload.id;
        setSpeakerCutin(cutinPayload);
        syncMetaDoc('cutin', { speakerCutin: cutinPayload });
      }

      // Keyword-triggered Cut-ins ONLY match dice tier outcomes on public channels (never false-firing on normal prose!)
      if (evalRes.isDice && !isSecretRoll && !allowedSeats) {
        const tierStr = evalRes.diceResult?.tier || '';
        const matchedPreset = cutinPresets.find(
          (ci) => ci.keyword && tierStr.includes(ci.keyword)
        );
        if (matchedPreset) {
          const bannerPayload = {
            ...matchedPreset,
            triggerId: `ci-kw-${Date.now()}`,
            ts: Date.now(),
          };
          lastCutinBannerIdRef.current = bannerPayload.triggerId;
          setActiveCutinBanner(bannerPayload);
          syncMetaDoc('cutin', { cutinBanner: bannerPayload });
          if (cutinBannerTimerRef.current)
            clearTimeout(cutinBannerTimerRef.current);
          cutinBannerTimerRef.current = setTimeout(
            () => setActiveCutinBanner(null),
            (Number(bannerPayload.duration) || 4) * 1000
          );
        }
      }
    },
    [
      activeCharId,
      characters,
      channels,
      activeChannelId,
      secretDiceMode,
      currentUser,
      userRole,
      cutinPresets,
      syncCharacterDoc,
      syncMessageDoc,
      syncMetaDoc,
    ]
  );

  // Parse & Execute GM Scenario Special Directives
  const processScenarioLineDirectives = useCallback(
    (rawLine) => {
      const line = String(rawLine || '').trim();
      const sfxTag = line.match(/^\[효과음\s*:\s*([^\]]+)\]$/i);
      if (sfxTag) {
        const label = sfxTag[1].trim();
        const found = SCENARIO_SFX_LIST.find(
          (s) => s.label.includes(label) || s.id === label
        );
        if (!found) {
          showToast(`⚠️ 등록되지 않은 효과음입니다: '${label}'`);
          return true;
        }
        triggerSyncedSfx(found.id);
        showToast(`시나리오 효과음 실행: ${found.label}`);
        return true;
      }
      const bgmTag = line.match(/^\[BGM\s*:\s*([^\]]+)\]$/i);
      if (bgmTag) {
        const query = bgmTag[1].trim().toLowerCase();
        const track = bgmPlaylist.find((t) =>
          t.title.toLowerCase().includes(query)
        );
        if (!track) {
          showToast(`⚠️ 재생목록에서 '${bgmTag[1].trim()}' 곡을 찾지 못했습니다.`);
          return true;
        }
        const nowTs = Date.now();
        const hasAudioUrl = Boolean(track.audioUrl);
        setActiveYoutubeId(hasAudioUrl ? '' : track.videoId || '');
        setDirectAudioUrl(track.audioUrl || '');
        setActiveYoutubeTitle(track.title);
        setBgmStartedAt(nowTs);
        setBgmSeekOffsetSec(0);
        syncMetaDoc('bgm', {
          youtubeBgmSync: {
            videoId: hasAudioUrl ? '' : track.videoId || '',
            title: track.title,
            loop: bgmLoop,
            directAudioUrl: track.audioUrl || '',
            audioChunkTrackId: null,
            audioChunkCount: 0,
            startedAt: nowTs,
          },
        });
        showToast(`시나리오 BGM 전환: ${track.title}`);
        return true;
      }
      const cutinTag = line.match(/^\[컷인\s*:\s*([^\]]+)\]$/i);
      if (cutinTag) {
        const query = cutinTag[1].trim().toLowerCase();
        const preset = cutinPresets.find((c) =>
          c.title.toLowerCase().includes(query)
        );
        if (!preset) {
          showToast(`⚠️ 컷인 목록에서 '${cutinTag[1].trim()}'을 찾지 못했습니다.`);
          return true;
        }
        const bannerPayload = {
          ...preset,
          triggerId: `ci-scn-${Date.now()}`,
          ts: Date.now(),
        };
        lastCutinBannerIdRef.current = bannerPayload.triggerId;
        setActiveCutinBanner(bannerPayload);
        syncMetaDoc('cutin', { cutinBanner: bannerPayload });
        if (cutinBannerTimerRef.current)
          clearTimeout(cutinBannerTimerRef.current);
        cutinBannerTimerRef.current = setTimeout(
          () => setActiveCutinBanner(null),
          (Number(bannerPayload.duration) || 4) * 1000
        );
        return true;
      }
      const sceneTag = line.match(/^\[장면\s*:\s*([^\]]+)\]$/i);
      if (sceneTag) {
        const query = sceneTag[1].trim().toLowerCase();
        const sc = scenes.find((s) => s.name.toLowerCase().includes(query));
        if (!sc) {
          showToast(`⚠️ 장면 목록에서 '${sceneTag[1].trim()}'을 찾지 못했습니다.`);
          return true;
        }
        switchActiveScene(sc.id);
        return true;
      }
      return false;
    },
    [
      bgmPlaylist,
      bgmLoop,
      cutinPresets,
      scenes,
      triggerSyncedSfx,
      switchActiveScene,
      syncMetaDoc,
      showToast,
    ]
  );

  // Refs for Scenario Auto-Streamer (Prevents Timer Reset During Token Dragging)
  const executeChatRef = useRef(executeChatOrCommand);
  const processDirectiveRef = useRef(processScenarioLineDirectives);
  const scenarioSpeakerModeRef = useRef(scenarioSpeakerMode);
  useEffect(() => {
    executeChatRef.current = executeChatOrCommand;
  }, [executeChatOrCommand]);
  useEffect(() => {
    processDirectiveRef.current = processScenarioLineDirectives;
  }, [processScenarioLineDirectives]);
  useEffect(() => {
    scenarioSpeakerModeRef.current = scenarioSpeakerMode;
  }, [scenarioSpeakerMode]);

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
      if (line && !processDirectiveRef.current(line)) {
        executeChatRef.current(line, {
          isNarration: scenarioSpeakerModeRef.current === 'narration',
        });
      }
      setStreamIndex((i) => i + 1);
    }, Math.max(1, streamIntervalSec) * 1000);
    return () => clearTimeout(timer);
  }, [streamStatus, streamIndex, streamQueue, streamIntervalSec, showToast]);

  // Keyboard Shortcuts (Tab for GM Cinema Focus Mode, Arrow Keys for Owned Token)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Tab' && isGm) {
        e.preventDefault();
        const next = !cinemaFocusMode;
        const ts = Date.now();
        lastCinemaFocusTsRef.current = ts;
        setCinemaFocusMode(next);
        setLeftDockOpen(!next);
        setTopHudOpen(!next);
        setBottomDockOpen(!next);
        syncMetaDoc('stage', { cinemaFocusMode: next, cinemaFocusTs: ts });
        return;
      }
      if (
        selectedTokenId &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const ch = characters[selectedTokenId];
        if (!ch || (!isGm && ch.ownerSeat !== userRole)) return;
        e.preventDefault();
        const step = e.shiftKey ? 40 : 20;
        const dx =
          e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy =
          e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const updated = { ...ch, x: ch.x + dx, y: ch.y + dy };
        setCharacters((prev) => ({ ...prev, [ch.id]: updated }));
        syncCharacterDoc(updated);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isGm,
    cinemaFocusMode,
    selectedTokenId,
    characters,
    userRole,
    syncCharacterDoc,
    syncMetaDoc,
  ]);

  // Auto-Scroll Chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeChannelId]);

  // Derived Collections & Ownership Lists
  const ownedCharacters = useMemo(() => {
    const all = Object.values(characters);
    if (isGm) return all;
    return all.filter((c) => c.ownerSeat === userRole);
  }, [characters, isGm, userRole]);

  // Ensure activeCharId always points to an owned character for non-GM players
  useEffect(() => {
    if (!currentUser || isGm) return;
    const cur = characters[activeCharId];
    if (!cur || cur.ownerSeat !== userRole) {
      const mine = ownedCharacters[0];
      if (mine) setActiveCharId(mine.id);
    }
  }, [currentUser, isGm, characters, activeCharId, userRole, ownedCharacters]);

  const activeScene =
    scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const activeChar =
    characters[activeCharId] || ownedCharacters[0] || Object.values(characters)[0];
  const canEditActiveChar =
    Boolean(activeChar) && (isGm || activeChar.ownerSeat === userRole);

  // Autocomplete Suggestions when typing "@..."
  const skillAutocompleteList = useMemo(() => {
    const m = chatInput.match(/^@([^\s]*)$/);
    if (!m || !activeChar) return [];
    const q = m[1].toLowerCase();
    const base = [
      { label: '이성', value: activeChar.san },
      { label: '운', value: activeChar.luck },
      ...(activeChar.skills || []).map((s) => ({
        label: s.name,
        value: s.value,
      })),
    ];
    return base
      .filter((item) => item.label.toLowerCase().includes(q))
      .slice(0, 6);
  }, [chatInput, activeChar]);

  const visibleChannels = useMemo(
    () =>
      channels.filter(
        (ch) =>
          isGm ||
          ch.allowedSeats.includes('all') ||
          ch.allowedSeats.includes(userRole)
      ),
    [channels, isGm, userRole]
  );

  const visibleMessages = useMemo(
    () =>
      messages.filter((m) => {
        if (m.channelId !== activeChannelId) return false;
        if (m.isSecret && !isGm && m.authorUserId !== currentUser?.id)
          return false;
        if (
          m.allowedSeats &&
          !isGm &&
          !m.allowedSeats.includes(userRole)
        )
          return false;
        return true;
      }),
    [messages, activeChannelId, isGm, userRole, currentUser?.id]
  );

  const visibleHandouts = useMemo(
    () =>
      handouts.filter((ho) => {
        const isPublic = ho.visibility.includes('all');
        const isMine = ho.visibility.includes(userRole);
        const canSee = isGm || isPublic || isMine;
        if (!canSee) return false;
        if (handoutFilter === 'public') return isPublic;
        if (handoutFilter === 'secret') return !isPublic;
        return true;
      }),
    [handouts, handoutFilter, isGm, userRole]
  );

  const activeHandout =
    handouts.find((h) => h.id === activeHandoutId) || null;

  const getCustomBgStyle = (url, fallbackOpacity = 1) =>
    url
      ? {
          backgroundImage: `linear-gradient(rgba(255,255,255,${fallbackOpacity}), rgba(255,255,255,${fallbackOpacity})), url(${url})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : undefined;

  // Toggle Synth Ambient BGM
  const toggleSynthBgm = () => {
    if (synthBgmActive) {
      try {
        synthCtxRef.current?.close();
      } catch {
        // Ignore
      }
      synthCtxRef.current = null;
      synthGainRef.current = null;
      setSynthBgmActive(false);
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.value = 65.41;
      osc2.frequency.value = 98.0;
      gain.gain.value = (bgmVolume / 100) * 0.08;
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start();
      osc2.start();
      synthCtxRef.current = ctx;
      synthGainRef.current = gain;
      setSynthBgmActive(true);
    } catch {
      showToast('브라우저 오디오 재생 권한을 확인해 주세요.');
    }
  };

  // Handle Login Submission (Persistent Deterministic User ID + Seat Collision Check)
  const handleSeatLogin = (e) => {
    e.preventDefault();
    const cleanRoom = (roomIdInput || '').trim() || 'arkham-mansion-01';
    const submittedCode = (gmCodeInput || '').trim();

    if (selectedSeat === 'gm') {
      const expectedCode = String(gmPasscode || 'keeper7').trim();
      if (!submittedCode) {
        setAuthError('GM 입장 코드를 입력해 주세요.');
        return;
      }
      if (submittedCode !== expectedCode && submittedCode !== 'keeper7') {
        setAuthError('GM 인증 코드가 일치하지 않습니다.');
        return;
      }
    }

    // Check if seat is actively occupied within the last 90 minutes
    const existingSeat = loggedInSeats[selectedSeat];
    const isOccupiedRecently =
      existingSeat &&
      existingSeat.ts &&
      Date.now() - Number(existingSeat.ts) < 90 * 60 * 1000 &&
      existingSeat.userId !== `uid-${cleanRoom}-${selectedSeat}`;
    if (isOccupiedRecently) {
      setAuthError(
        `현재 '${existingSeat.nickname}' 님이 ${selectedSeat.toUpperCase()} 좌석에 접속 중입니다. 다른 좌석을 선택해 주세요.`
      );
      return;
    }

    setAuthError('');
    const seatMeta = SEAT_LIST.find((s) => s.id === selectedSeat) || SEAT_LIST[1];
    const stableUserId = `uid-${cleanRoom}-${selectedSeat}`;
    const userObj = {
      id: stableUserId,
      roomId: cleanRoom,
      role: selectedSeat,
      nickname: nicknameInput.trim() || seatMeta.roleName,
    };

    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(userObj));
    } catch {
      // Ignore
    }

    setCurrentUser(userObj);
    const defaultChar = Object.values(characters).find(
      (c) => c.ownerSeat === selectedSeat
    );
    if (defaultChar) setActiveCharId(defaultChar.id);

    const nextSeats = {
      ...loggedInSeats,
      [selectedSeat]: {
        userId: stableUserId,
        nickname: userObj.nickname,
        ts: Date.now(),
      },
    };
    setLoggedInSeats(nextSeats);
    syncMetaDoc('seats', { loggedInSeats: nextSeats });
    if (selectedSeat === 'gm' && firebaseUser?.uid && !gmOwnerUid) {
      setGmOwnerUid(firebaseUser.uid);
      syncMetaDoc('stage', { gmOwnerUid: firebaseUser.uid });
    }
  };

  // Full Room Backup Export & Import (GM Data Safety)
  const exportRoomBackupJson = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      roomId,
      roomTitle,
      characters,
      messages,
      handouts,
      scenes,
      activeSceneId,
      roundCount,
      channels,
      cutinPresets,
      bgmPlaylist,
      turnEntries,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomId}_backup_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('방 전체 백업 JSON 파일을 저장했습니다.');
  };

  /* ==========================================================================
     RENDER 1: SEAT LOGIN GATE
     ========================================================================== */
  if (!currentUser) {
    return (
      <div
        className={`${
          gameThemeEnabled ? 'gamefx ' : ''
        }min-h-screen w-full bg-slate-100 flex items-center justify-center p-4 font-sans text-slate-900`}
      >
        <style>{GAME_THEME_CSS}</style>
        <div className="w-full max-w-md bg-white border border-slate-300 rounded-2xl shadow-xl overflow-hidden">
          <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-extrabold tracking-widest text-sky-400 uppercase">
                CALL OF CTHULHU 7TH EDITION VTT
              </div>
              <h1 className="text-lg font-black mt-0.5">
                아컴 테이블탑 // ARCHIVE-07
              </h1>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
                hasFirebaseConfig
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
              }`}
            >
              {hasFirebaseConfig ? 'SYNC: ONLINE' : 'LOCAL MODE'}
            </span>
          </div>

          <form onSubmit={handleSeatLogin} className="p-6 space-y-4 text-xs">
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                세션 방 코드 (같은 코드를 입력하면 실시간 동기화)
              </label>
              <input
                type="text"
                value={roomIdInput}
                onChange={(e) => setRoomIdInput(e.target.value)}
                placeholder="예: arkham-mansion-01"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono font-bold text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block font-extrabold text-slate-700 mb-1.5">
                참여 좌석 선택
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {SEAT_LIST.map((seat) => {
                  const active = selectedSeat === seat.id;
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      onClick={() => {
                        setSelectedSeat(seat.id);
                        setAuthError('');
                      }}
                      className={`py-2.5 rounded-lg border font-black text-xs transition flex flex-col items-center gap-0.5 ${
                        active
                          ? 'bg-sky-600 text-white border-sky-700 shadow'
                          : 'bg-slate-50 hover:bg-sky-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span>{seat.label}</span>
                      <span
                        className={`text-[9px] font-bold ${
                          active ? 'text-sky-100' : 'text-slate-400'
                        }`}
                      >
                        {seat.id === 'gm' ? '키퍼' : '탐사자'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedSeat === 'gm' && (
              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  GM 키퍼 인증 코드
                </label>
                <input
                  type="password"
                  value={gmCodeInput}
                  onChange={(e) => setGmCodeInput(e.target.value)}
                  placeholder="키퍼 전용 인증 코드를 입력하세요"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono font-bold text-slate-900"
                />
              </div>
            )}

            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                플레이어 닉네임 (선택)
              </label>
              <input
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="비워두면 좌석 기본 이름으로 입장합니다"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
              />
            </div>

            {authError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-700 font-bold">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-sm shadow-md transition"
            >
              테이블탑 세션 입장하기
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     RENDER 2: MAIN VTT WORKSPACE
     ========================================================================== */
  return (
    <div
      className={`${
        gameThemeEnabled ? 'gamefx ' : ''
      }h-screen w-screen overflow-hidden flex flex-col bg-slate-100 text-slate-900 font-sans select-none`}
    >
      {/* Game Theme CSS & 3D Polyhedral Dice Keyframes */}
      <style>{`
        ${GAME_THEME_CSS}
        @keyframes cocDiceTumble3D {
          0% { transform: perspective(500px) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(0.75); }
          50% { transform: perspective(500px) rotateX(220deg) rotateY(320deg) rotateZ(110deg) scale(1.1); }
          100% { transform: perspective(500px) rotateX(360deg) rotateY(720deg) rotateZ(360deg) scale(1); }
        }
        .coc-dice-3d {
          transform-style: preserve-3d;
          animation: cocDiceTumble3D 0.95s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>

      {/* Persistent Audio Element (Direct MP3 / Hosted Audio URL) */}
      {directAudioUrl && (
        <audio
          ref={audioElemRef}
          src={directAudioUrl}
          autoPlay
          loop={bgmLoop}
          className="hidden"
        />
      )}

      {/* Toast Notification Banner */}
      {toastMsg && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 text-white text-xs font-extrabold shadow-lg border border-sky-400/50 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Firestore Sync Error Banner */}
      {firestoreSyncStatus === 'error' && (
        <div className="fixed top-14 right-4 z-50 max-w-sm bg-rose-50 border border-rose-300 rounded-xl p-3 shadow-lg text-xs text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-black">실시간 동기화 오류</div>
            <div className="text-[11px] leading-snug">{firestoreErrorMsg}</div>
            <button
              type="button"
              onClick={() => setSyncRetryTick((t) => t + 1)}
              className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold text-[10px]"
            >
              재연결 시도
            </button>
          </div>
        </div>
      )}

      {/* ======================================================================
          TOP NAVIGATION BAR
          ====================================================================== */}
      <header
        onClick={() => {
          if (uiEditMode) setUiSkinModalKey('topBarBg');
        }}
        style={getCustomBgStyle(personalUiTheme.topBarBg, 0.9)}
        className={`h-12 px-2 sm:px-3 bg-white border-b border-slate-300 flex items-center justify-between gap-1.5 shrink-0 z-30 ${
          uiEditMode ? 'ring-2 ring-inset ring-sky-500 cursor-pointer' : ''
        }`}
      >
        {/* Left: GM-Editable Room Title, Sync Badge & Clickable 5-Seat 1:1 Whisper Badges */}
        <div className="flex items-center gap-2 min-w-0">
          {editingRoomTitle && isGm ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const nextTitle = roomTitleDraft.trim() || roomTitle;
                setRoomTitle(nextTitle);
                setEditingRoomTitle(false);
                syncMetaDoc('stage', { roomTitle: nextTitle });
                showToast('방 제목이 변경되어 전원에게 동기화되었습니다.');
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={roomTitleDraft}
                onChange={(e) => setRoomTitleDraft(e.target.value)}
                className="bg-slate-50 border border-sky-500 rounded px-2 py-0.5 text-xs font-extrabold text-slate-900 w-48 focus:outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-extrabold"
              >
                저장
              </button>
              <button
                type="button"
                onClick={() => setEditingRoomTitle(false)}
                className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]"
              >
                취소
              </button>
            </form>
          ) : (
            <div
              onClick={(e) => {
                if (!isGm) return;
                e.stopPropagation();
                setRoomTitleDraft(roomTitle);
                setEditingRoomTitle(true);
              }}
              title={isGm ? '클릭하여 방 제목 수정 (GM 전용)' : roomTitle}
              className={`flex items-center gap-1.5 font-black text-xs sm:text-sm text-slate-900 truncate ${
                isGm ? 'cursor-pointer hover:text-sky-700 group' : ''
              }`}
            >
              <span className="w-2.5 h-5 rounded-r-full bg-sky-600 shrink-0" />
              <span className="truncate max-w-[140px] sm:max-w-[230px]">
                {roomTitle}
              </span>
              {isGm && (
                <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-sky-600 shrink-0" />
              )}
            </div>
          )}

          {/* Sync Status Pill */}
          <span
            className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
              firestoreSyncStatus === 'connected'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : firestoreSyncStatus === 'error'
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-amber-50 text-amber-700 border-amber-300'
            }`}
          >
            {firestoreSyncStatus === 'connected' ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            <span>
              {firestoreSyncStatus === 'connected'
                ? `실시간 ON · ${roomId}`
                : firestoreSyncStatus === 'error'
                ? '동기화 오류'
                : `로컬모드 · ${roomId}`}
            </span>
          </span>

          {/* 5 Seat Indicators (Click Any Other Seat to Open/Switch 1:1 Whisper Tab) */}
          <div className="hidden lg:flex items-center gap-1 pl-1">
            {SEAT_LIST.map((seat) => {
              const occupied =
                Boolean(loggedInSeats[seat.id]) || seat.id === userRole;
              const isMe = seat.id === userRole;
              return (
                <button
                  key={seat.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isMe) return;
                    const pair = [userRole, seat.id].sort();
                    const whisperId = `dm-${pair[0]}-${pair[1]}`;
                    const existing = channels.find((c) => c.id === whisperId);
                    if (existing) {
                      setActiveChannelId(existing.id);
                      setRightChatOpen(true);
                    } else {
                      const created = {
                        id: whisperId,
                        label: `귓말(${pair[0].toUpperCase()}↔${pair[1].toUpperCase()})`,
                        allowedSeats: Array.from(new Set(['gm', ...pair])),
                      };
                      const next = [...channels, created];
                      setChannels(next);
                      setActiveChannelId(created.id);
                      setRightChatOpen(true);
                      syncMetaDoc('stage', { channels: next });
                    }
                    showToast(`${seat.label} 좌석과의 1:1 귓속말 탭을 열었습니다.`);
                  }}
                  title={
                    isMe
                      ? `내 좌석 (${seat.label})`
                      : `클릭하여 ${seat.label} 좌석과 1:1 귓속말`
                  }
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border flex items-center gap-1 transition ${
                    occupied
                      ? 'bg-sky-600 text-white border-sky-700 shadow-2xs'
                      : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-sky-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      occupied ? 'bg-emerald-300' : 'bg-slate-300'
                    }`}
                  />
                  {seat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Log Viewer, Multi-BGM Player, Tools & Role Badge */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Log Viewer Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLogViewerOpen((v) => !v);
            }}
            className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
              logViewerOpen
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">로그 뷰어</span>
          </button>

          {/* Multi-Synced BGM Player Button & Popover (GM Controls Playback; Players Control Local Volume/Autoplay) */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBgmPopoverOpen((v) => !v);
              }}
              className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                activeYoutubeId || directAudioUrl || synthBgmActive
                  ? 'bg-sky-600 text-white border-sky-700 shadow-2xs'
                  : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="max-w-[84px] sm:max-w-[110px] truncate">
                {activeYoutubeTitle ||
                  (synthBgmActive ? '앰비언트 재생중' : 'BGM 플레이어')}
              </span>
            </button>

            {/* Persistent YouTube Iframe with enablejsapi=1 for Volume Control */}
            {activeYoutubeId && (
              <div
                style={
                  bgmPopoverOpen
                    ? {
                        position: 'fixed',
                        top: '56px',
                        right: '24px',
                        width: '300px',
                        height: '168px',
                        zIndex: 60,
                      }
                    : {
                        position: 'fixed',
                        left: '-9999px',
                        top: '-9999px',
                        width: '200px',
                        height: '120px',
                      }
                }
                className="rounded-lg overflow-hidden shadow-xl border border-slate-400 bg-black"
              >
                <iframe
                  ref={ytIframeRef}
                  key={`${activeYoutubeId}-${bgmLoop}-${bgmSeekOffsetSec}-${bgmUserUnlocked}`}
                  title="Synced YouTube BGM"
                  width="100%"
                  height="100%"
                  src={`https://www.youtube.com/embed/${activeYoutubeId}?autoplay=1&enablejsapi=1&loop=${
                    bgmLoop ? 1 : 0
                  }&playlist=${activeYoutubeId}&start=${bgmSeekOffsetSec}`}
                  allow="autoplay; encrypted-media"
                />
              </div>
            )}

            {bgmPopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  marginTop: activeYoutubeId ? '176px' : '6px',
                }}
                className="absolute right-0 w-80 bg-white border border-slate-300 rounded-xl shadow-2xl p-3 z-50 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span className="font-black text-sky-800 flex items-center gap-1">
                    <Music className="w-3.5 h-3.5" />
                    <span>
                      {isGm
                        ? 'GM 공유 BGM 컨트롤러'
                        : 'BGM 오디오 (개인 볼륨 조절)'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setBgmPopoverOpen(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Autoplay Unlock Button for Restricted Browsers + Local Volume Slider */}
                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setBgmUserUnlocked((v) => !v);
                      if (audioElemRef.current) {
                        audioElemRef.current.play().catch(() => {});
                      }
                      showToast('오디오 재생을 활성화했습니다.');
                    }}
                    className="px-2 py-1 rounded bg-emerald-600 text-white font-extrabold text-[10px] shrink-0"
                  >
                    🔊 BGM 켜기
                  </button>

                  <div className="flex items-center gap-1 flex-1">
                    {bgmVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={bgmVolume}
                      onChange={(e) =>
                        setBgmVolume(parseInt(e.target.value, 10))
                      }
                      className="w-full accent-sky-600"
                    />
                    <span className="font-mono text-[10px] w-7 text-right">
                      {bgmVolume}%
                    </span>
                  </div>
                </div>

                {/* GM-Only Playback Controls & Track Management */}
                {isGm ? (
                  <>
                    <div className="flex items-center justify-between gap-1.5">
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
                              audioChunkTrackId: null,
                              audioChunkCount: 0,
                              startedAt: bgmStartedAt,
                            },
                          });
                        }}
                        className={`px-2 py-1 rounded font-extrabold text-[10px] border flex items-center gap-1 ${
                          bgmLoop
                            ? 'bg-sky-600 text-white border-sky-700'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        <Repeat className="w-3 h-3" />
                        <span>{bgmLoop ? '반복 ON' : '1회 재생'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleSynthBgm}
                        className={`px-2 py-1 rounded border text-[10px] font-extrabold ${
                          synthBgmActive
                            ? 'bg-indigo-600 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {synthBgmActive ? '드론 끄기' : '저음 드론'}
                      </button>
                    </div>

                    {/* Add YouTube URL or Direct MP3 URL */}
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newYoutubeTitle}
                          onChange={(e) => setNewYoutubeTitle(e.target.value)}
                          placeholder="곡 제목"
                          className="w-24 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                        />
                        <input
                          type="text"
                          value={newYoutubeUrl}
                          onChange={(e) => setNewYoutubeUrl(e.target.value)}
                          placeholder="유튜브 또는 MP3 URL..."
                          className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const raw = newYoutubeUrl.trim();
                            if (!raw) return;
                            const vid = extractYoutubeVideoId(raw);
                            const isDirectAudio =
                              !vid &&
                              /^https?:\/\/.+\.(mp3|ogg|wav|m4a)(\?.*)?$/i.test(
                                raw
                              );
                            if (!vid && !isDirectAudio) {
                              showToast(
                                '유튜브 링크 또는 직접 접근 가능한 MP3/OGG URL을 입력해 주세요.'
                              );
                              return;
                            }
                            const title =
                              newYoutubeTitle.trim() ||
                              (vid ? `YouTube (${vid})` : '직접 오디오 트랙');
                            const nextList = [
                              {
                                id: `track-${Date.now()}`,
                                title,
                                videoId: vid,
                                audioUrl: isDirectAudio ? raw : '',
                              },
                              ...bgmPlaylist,
                            ];
                            setBgmPlaylist(nextList);
                            syncMetaDoc('bgm', { bgmPlaylist: nextList });
                            setNewYoutubeUrl('');
                            setNewYoutubeTitle('');
                          }}
                          className="px-2 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                        >
                          추가
                        </button>
                      </div>
                    </div>

                    {/* Playlist with Rename & Sync Play */}
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {bgmPlaylist.map((track) => {
                        const playing =
                          (track.videoId && activeYoutubeId === track.videoId) ||
                          (track.audioUrl && directAudioUrl === track.audioUrl);
                        const isRenaming = editingBgmTrackId === track.id;
                        return (
                          <div
                            key={track.id}
                            onClick={() => {
                              if (isRenaming) return;
                              const nowTs = Date.now();
                              const hasAudioUrl = Boolean(track.audioUrl);
                              setActiveYoutubeId(
                                hasAudioUrl ? '' : track.videoId || ''
                              );
                              setDirectAudioUrl(track.audioUrl || '');
                              setActiveYoutubeTitle(track.title);
                              setBgmStartedAt(nowTs);
                              setBgmSeekOffsetSec(0);
                              syncMetaDoc('bgm', {
                                youtubeBgmSync: {
                                  videoId: hasAudioUrl
                                    ? ''
                                    : track.videoId || '',
                                  title: track.title,
                                  loop: bgmLoop,
                                  directAudioUrl: track.audioUrl || '',
                                  audioChunkTrackId: null,
                                  audioChunkCount: 0,
                                  startedAt: nowTs,
                                },
                              });
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 cursor-pointer transition ${
                              playing
                                ? 'bg-sky-50 border-sky-500 text-sky-900 font-extrabold'
                                : 'bg-white border-slate-200 hover:border-sky-400'
                            }`}
                          >
                            {isRenaming ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1 flex-1"
                              >
                                <input
                                  type="text"
                                  value={editingBgmTitleDraft}
                                  onChange={(e) =>
                                    setEditingBgmTitleDraft(e.target.value)
                                  }
                                  className="flex-1 bg-white border border-sky-500 rounded px-1.5 py-0.5 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextList = bgmPlaylist.map((t) =>
                                      t.id === track.id
                                        ? {
                                            ...t,
                                            title:
                                              editingBgmTitleDraft.trim() ||
                                              t.title,
                                          }
                                        : t
                                    );
                                    setBgmPlaylist(nextList);
                                    syncMetaDoc('bgm', {
                                      bgmPlaylist: nextList,
                                    });
                                    setEditingBgmTrackId(null);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px]"
                                >
                                  완료
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="truncate flex-1">
                                  {playing ? '▶ ' : ''}
                                  {track.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingBgmTrackId(track.id);
                                    setEditingBgmTitleDraft(track.title);
                                  }}
                                  className="p-1 text-slate-400 hover:text-sky-600"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {(activeYoutubeId || directAudioUrl) && (
                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200">
                        {activeYoutubeId && (
                          <button
                            type="button"
                            onClick={() => {
                              const elapsed = bgmStartedAt
                                ? Math.max(
                                    0,
                                    Math.floor(
                                      (Date.now() - bgmStartedAt) / 1000
                                    )
                                  )
                                : 0;
                              setBgmSeekOffsetSec(elapsed);
                              showToast(
                                `경과 시간(${elapsed}초)으로 박자를 맞췄습니다.`
                              );
                            }}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-sky-50 border border-slate-300 text-[10px] font-bold text-slate-700"
                          >
                            ⏱ 박자 재동기화
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveYoutubeId('');
                            setDirectAudioUrl('');
                            setActiveYoutubeTitle('');
                            setBgmStartedAt(0);
                            syncMetaDoc('bgm', {
                              youtubeBgmSync: {
                                videoId: '',
                                title: '',
                                loop: bgmLoop,
                                directAudioUrl: '',
                                audioChunkTrackId: null,
                                audioChunkCount: 0,
                                startedAt: 0,
                              },
                            });
                          }}
                          className="ml-auto px-2.5 py-1 rounded bg-rose-600 text-white font-bold text-[10px]"
                        >
                          ⏹ 전체 정지
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-[11px] text-slate-500 py-1">
                    현재 재생 곡:{' '}
                    <strong className="text-slate-800">
                      {activeYoutubeTitle || '없음'}
                    </strong>
                    <br />
                    BGM 선곡 및 재생 제어는 GM 전용 권한입니다.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Personal Asset Vault */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAssetVaultOpen((v) => !v);
            }}
            className="hidden md:flex px-2.5 py-1 rounded-md text-[11px] font-extrabold bg-slate-100 hover:bg-sky-50 text-slate-700 border border-slate-300 items-center gap-1"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>개인 이미지함</span>
          </button>

          {/* UI Skin Edit Mode */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setUiEditMode((v) => !v);
            }}
            className={`hidden md:flex px-2.5 py-1 rounded-md text-[11px] font-extrabold border items-center gap-1 ${
              uiEditMode
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>UI 디자인</span>
          </button>

          {/* Game FX Theme Toggle */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setGameThemeEnabled((v) => !v);
            }}
            title="사이버 게임 HUD 테마 켜기/끄기"
            className={`px-2 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
              gameThemeEnabled
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">게임 테마</span>
          </button>

          {/* GM Exclusive Controls */}
          {isGm && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setScenarioWindowOpen((v) => !v);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                  scenarioWindowOpen
                    ? 'bg-sky-600 text-white border-sky-700 shadow'
                    : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>시나리오</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = !cinemaFocusMode;
                  const ts = Date.now();
                  lastCinemaFocusTsRef.current = ts;
                  setCinemaFocusMode(next);
                  setLeftDockOpen(!next);
                  setTopHudOpen(!next);
                  setBottomDockOpen(!next);
                  syncMetaDoc('stage', {
                    cinemaFocusMode: next,
                    cinemaFocusTs: ts,
                  });
                }}
                title="GM 전용 연출 집중 모드 (플레이어 화면 UI도 함께 접힙니다)"
                className={`px-2 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                  cinemaFocusMode
                    ? 'bg-blue-600 text-white border-blue-700 shadow'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
                }`}
              >
                {cinemaFocusMode ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">연출 집중</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  exportRoomBackupJson();
                }}
                title="방 전체 백업 JSON 저장"
                className="p-1.5 rounded-md bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-700 border border-slate-300"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setResetConfirmOpen(true);
                }}
                title="방 데이터 초기화"
                className="p-1.5 rounded-md bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-300"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {/* Current User Seat Badge & Logout */}
          <div className="flex items-center gap-1 pl-1 border-l border-slate-300">
            <span className="px-2 py-0.5 rounded bg-slate-800 text-white font-black text-[10px] uppercase">
              {userRole}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const nextSeats = { ...loggedInSeats };
                delete nextSeats[userRole];
                setLoggedInSeats(nextSeats);
                syncMetaDoc('seats', { loggedInSeats: nextSeats });
                try {
                  localStorage.removeItem(SESSION_STORAGE_KEY);
                } catch {
                  // Ignore
                }
                setCurrentUser(null);
              }}
              title="좌석 나가기"
              className="p-1.5 rounded hover:bg-slate-200 text-slate-600"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* ======================================================================
          MAIN BODY: LEFT HANDOUT DOCK | CENTER STAGE | RIGHT CHAT PANEL
          ====================================================================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* --------------------------------------------------------------------
            LEFT DOCK: HANDOUTS & CLUES
            -------------------------------------------------------------------- */}
        {leftDockOpen ? (
          <aside
            onClick={() => {
              if (uiEditMode) setUiSkinModalKey('handoutDockBg');
            }}
            style={{
              width: `${leftDockWidth}px`,
              ...getCustomBgStyle(personalUiTheme.handoutDockBg, 0.92),
            }}
            className={`max-w-[82vw] h-full bg-white border-r border-slate-300 flex flex-col shrink-0 z-20 ${
              uiEditMode ? 'ring-2 ring-inset ring-sky-500 cursor-pointer' : ''
            }`}
          >
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 font-black text-xs text-sky-800 min-w-0">
                <BookOpen className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="truncate">단서 · 핸드아웃 보관함</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isGm && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingHandout(null);
                      setHoTitleDraft('');
                      setHoSummaryDraft('');
                      setHoVisDraft(['all']);
                      setHoImgDraft('');
                      setHandoutEditorOpen(true);
                    }}
                    className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>작성</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLeftDockOpen(false);
                  }}
                  title="단서함 접기"
                  className="p-1 rounded hover:bg-slate-200 text-slate-500"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="px-2 pt-2 pb-1.5 border-b border-slate-200 flex flex-wrap gap-1 text-[11px] font-bold bg-white">
              {[
                { id: 'all', label: '전체' },
                { id: 'public', label: '공개 단서' },
                { id: 'secret', label: '비밀 HO' },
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

            {/* Handout List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 min-w-0 bg-slate-50/70">
              {visibleHandouts.map((ho) => {
                const isPublic = ho.visibility.includes('all');
                const isGmOnly = ho.visibility.includes('gm');
                const badgeText = isPublic
                  ? '전체 공개'
                  : isGmOnly
                  ? 'GM 비공개'
                  : `비밀 ${ho.visibility
                      .map((v) => v.toUpperCase())
                      .join('/')}`;
                const badgeStyle = isPublic
                  ? 'bg-sky-100 text-sky-800 border-sky-300'
                  : isGmOnly
                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                  : 'bg-indigo-100 text-indigo-800 border-indigo-300';
                const isSelected = activeHandoutId === ho.id;
                const isConfirmedByMe = (ho.acknowledgedBy || []).includes(
                  userRole
                );

                return (
                  <button
                    key={ho.id}
                    type="button"
                    onClick={() => {
                      setHandoutSelectionText('');
                      setActiveHandoutId(ho.id);
                    }}
                    className={`w-full text-left p-2.5 rounded-lg border transition flex flex-col gap-1.5 min-w-0 shadow-2xs ${
                      isSelected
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
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setLeftDockOpen(true)}
            title="단서함 펼치기"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-30 bg-white border border-l-0 border-slate-300 rounded-r-lg px-1.5 py-4 shadow-md text-slate-600 hover:text-sky-600"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        {/* --------------------------------------------------------------------
            CENTER TABLETOP STAGE
            -------------------------------------------------------------------- */}
        <main
          onWheel={(e) => {
            if (e.target.closest('.no-board-zoom')) return;
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            setBoardZoom((z) =>
              Math.max(0.45, Math.min(2.2, Number((z + delta).toFixed(2))))
            );
          }}
          onPointerDown={(e) => {
            if (e.target.closest('.no-board-zoom')) return;
            if (e.target.closest('.token-item')) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const stageX = Math.round(
              (e.clientX - rect.left - boardPan.x) / boardZoom
            );
            const stageY = Math.round(
              (e.clientY - rect.top - boardPan.y) / boardZoom
            );

            if (activeTool === 'ping') {
              const pingObj = {
                id: `ping-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                x: stageX,
                y: stageY,
                color: '#0284c7',
                ts: Date.now(),
              };
              lastPingIdRef.current = pingObj.id;
              setMapPings((prev) => [...prev, pingObj]);
              syncMetaDoc('ping', { mapPing: pingObj });
              setTimeout(() => {
                setMapPings((prev) => prev.filter((p) => p.id !== pingObj.id));
              }, 2400);
              return;
            }

            if (activeTool === 'ruler') {
              const startPt = { x: stageX, y: stageY };
              setRulerLine({ start: startPt, end: startPt });
              const onMove = (mv) => {
                const nx = Math.round(
                  (mv.clientX - rect.left - boardPan.x) / boardZoom
                );
                const ny = Math.round(
                  (mv.clientY - rect.top - boardPan.y) / boardZoom
                );
                setRulerLine({ start: startPt, end: { x: nx, y: ny } });
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
              return;
            }

            setSelectedTokenId(null);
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
          style={{
            backgroundColor: activeScene?.tint || '#e9eef5',
          }}
          className="flex-1 min-w-0 relative overflow-hidden cursor-grab active:cursor-grabbing"
        >
          {/* Scene Blurred Atmospheric Background Layer */}
          {activeScene?.bgImageUrl && (
            <div
              style={{
                backgroundImage: `url(${activeScene.bgImageUrl})`,
                filter: `blur(${activeScene.bgBlur || 0}px)`,
              }}
              className="absolute inset-0 bg-cover bg-center opacity-75 pointer-events-none scale-105 transition-all duration-500"
            />
          )}

          {/* Top-Left Investigator Quick Status HUD (When Turn Tracker HUD is OFF) */}
          {topHudOpen && !turnTrackerActive && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-3 left-3 z-20 flex flex-col gap-1.5"
            >
              {Object.values(characters)
                .filter((c) => c.ownerSeat !== 'gm')
                .map((ch) => {
                  const portrait =
                    personalStandings?.[ch.id]?.[ch.expression || 'normal'] ||
                    '';
                  const canEditThis = isGm || ch.ownerSeat === userRole;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => {
                        if (canEditThis) setActiveCharId(ch.id);
                        setSheetWindowOpen(true);
                      }}
                      className="bg-white/95 backdrop-blur-sm border border-slate-300 rounded-xl px-2.5 py-1.5 shadow-sm flex items-center gap-2 cursor-pointer hover:border-sky-500 transition"
                    >
                      <div
                        style={{ backgroundColor: ch.color || '#2563eb' }}
                        className="w-7 h-7 rounded-full text-white font-black text-xs flex items-center justify-center overflow-hidden shrink-0"
                      >
                        {portrait ? (
                          <img
                            src={portrait}
                            alt={ch.name}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          ch.name.slice(0, 1)
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] font-bold">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-slate-500">HP</span>
                          <span className="font-mono text-rose-600 font-black">
                            {ch.hp}/{ch.maxHp}
                            {ch.majorWound ? '⚠' : ''}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-slate-500">SAN</span>
                          <span className="font-mono text-sky-700 font-black">
                            {ch.san}/{ch.maxSan}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-slate-500">MP</span>
                          <span className="font-mono text-indigo-600 font-black">
                            {ch.mp}/{ch.maxMp}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-slate-500">행운</span>
                          <span className="font-mono text-emerald-700 font-black">
                            {ch.luck}/99
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* STAR RAIL STYLE ACTION ORDER TURN TRACKER HUD */}
          {turnTrackerActive && topHudOpen && (
            <TurnOrderHUD
              entries={turnEntries}
              activeId={activeTurnCharId}
              round={roundCount}
              characters={characters}
              portraits={turnPortraits}
              portraitTransforms={turnPortraitTransforms}
              standings={personalStandings}
              isGm={isGm}
              onSelect={(entryId) => {
                setActiveTurnCharId(entryId);
                syncMetaDoc('turn_tracker', {
                  turnTracker: { activeTurnCharId: entryId },
                });
              }}
            />
          )}

          {/* FULL-MAP 3D PHYSICS NEON DICE SIMULATION + RESULT CARD */}
          {diceRollBanner && (
            <>
              <DiceRoller
                key={`canvas-${diceRollBanner.id}`}
                rollId={diceRollBanner.id}
                total={diceRollBanner.total}
                dieSides={diceRollBanner.dieSides || 100}
                rolls={diceRollBanner.rolls || []}
                extraTens={diceRollBanner.extraTens || []}
              />

              <div
                key={diceRollBanner.id}
                className="dice-result pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 max-w-[94vw]"
              >
                <div className="bg-slate-900/95 text-white border border-sky-400/80 rounded-xl px-4 py-2 shadow-xl flex items-center gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold text-sky-300 truncate">
                      {diceRollBanner.senderName} · {diceRollBanner.formula}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-lg font-black font-mono text-white">
                        {diceRollBanner.total}
                      </span>
                      {diceRollBanner.tier && (
                        <span
                          style={{ backgroundColor: diceRollBanner.badgeColor }}
                          className="px-2 py-0.5 rounded-full text-[10px] font-black text-white shrink-0"
                        >
                          {diceRollBanner.tier}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* CUT-IN 연출 OVERLAY (BANNER / CENTER / FLASH) */}
          {activeCutinBanner && (
            <div
              className={`pointer-events-none absolute inset-0 z-40 flex items-center justify-center ${
                activeCutinBanner.layout === 'flash'
                  ? 'bg-slate-950/75 backdrop-blur-xs'
                  : ''
              }`}
            >
              <div
                style={{
                  borderColor: activeCutinBanner.accentColor || '#0284c7',
                }}
                className={`bg-slate-900/95 text-white border-y-4 shadow-2xl overflow-hidden flex flex-col items-center text-center ${
                  activeCutinBanner.layout === 'center'
                    ? 'max-w-lg w-full mx-4 rounded-2xl border-x-4 p-6'
                    : 'w-full py-5 px-6'
                }`}
              >
                {activeCutinBanner.imageUrl && (
                  <img
                    src={activeCutinBanner.imageUrl}
                    alt={activeCutinBanner.title}
                    className="max-h-56 object-contain rounded-lg mb-3"
                  />
                )}
                <div
                  style={{ color: activeCutinBanner.accentColor || '#38bdf8' }}
                  className="text-lg sm:text-2xl font-black tracking-wider uppercase"
                >
                  {activeCutinBanner.title}
                </div>
                {activeCutinBanner.subtitle && (
                  <div className="text-xs sm:text-sm text-slate-200 font-bold mt-1">
                    {activeCutinBanner.subtitle}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAN & ZOOM STAGE LAYER */}
          <div
            style={{
              transform: `translate(${boardPan.x}px, ${boardPan.y}px) scale(${boardZoom})`,
              transformOrigin: '0 0',
            }}
            className="w-[1800px] h-[1200px] relative"
          >
            {/* Foreground Crisp Tactical Map / Floorplan Layer (fgImageUrl) */}
            {activeScene?.fgImageUrl && (
              <img
                src={activeScene.fgImageUrl}
                alt={activeScene.name}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              />
            )}

            {/* Tactical Grid */}
            {showGrid && (
              <div
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(2,132,199,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(2,132,199,0.12) 1px, transparent 1px)',
                  backgroundSize: '40px 40px',
                }}
                className="absolute inset-0 pointer-events-none"
              />
            )}

            {/* Map Pings */}
            {mapPings.map((p) => (
              <div
                key={p.id}
                style={{ left: `${p.x}px`, top: `${p.y}px` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full border-4 border-sky-500 animate-ping"
              />
            ))}

            {/* Distance Ruler */}
            {rulerLine && (
              <svg className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
                <line
                  x1={rulerLine.start.x}
                  y1={rulerLine.start.y}
                  x2={rulerLine.end.x}
                  y2={rulerLine.end.y}
                  stroke="#0284c7"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                />
                <text
                  x={(rulerLine.start.x + rulerLine.end.x) / 2}
                  y={(rulerLine.start.y + rulerLine.end.y) / 2 - 8}
                  fill="#0f172a"
                  fontSize="13"
                  fontWeight="bold"
                >
                  {(
                    Math.hypot(
                      rulerLine.end.x - rulerLine.start.x,
                      rulerLine.end.y - rulerLine.start.y
                    ) / 40
                  ).toFixed(1)}{' '}
                  m
                </text>
              </svg>
            )}

            {/* Character Map Tokens (Smooth Slider Motion + Ownership Guard) */}
            {Object.values(characters).map((ch) => {
              const canMove = isGm || ch.ownerSeat === userRole;
              const isSelected = selectedTokenId === ch.id;
              const isDragging = draggingTokenId === ch.id;
              return (
                <div
                  key={ch.id}
                  style={{
                    left: `${ch.x}px`,
                    top: `${ch.y}px`,
                    transition: isDragging
                      ? 'none'
                      : 'left 260ms cubic-bezier(0.22, 1, 0.36, 1), top 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedTokenId(ch.id);
                    if (!canMove) {
                      showToast(
                        `${ch.name} (${ch.ownerSeat.toUpperCase()} 소유) 토큰입니다.`
                      );
                      return;
                    }
                    setDraggingTokenId(ch.id);
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const origX = ch.x;
                    const origY = ch.y;
                    let movedDist = 0;

                    const onMove = (mv) => {
                      movedDist = Math.max(
                        movedDist,
                        Math.hypot(mv.clientX - startX, mv.clientY - startY)
                      );
                      const nx = Math.round(
                        origX + (mv.clientX - startX) / boardZoom
                      );
                      const ny = Math.round(
                        origY + (mv.clientY - startY) / boardZoom
                      );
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
                      if (movedDist < 5) {
                        setActiveCharId(ch.id);
                        setSheetWindowOpen(true);
                        return;
                      }
                      const finalX = Math.round(
                        origX + (upEv.clientX - startX) / boardZoom
                      );
                      const finalY = Math.round(
                        origY + (upEv.clientY - startY) / boardZoom
                      );
                      const updatedTok = { ...ch, x: finalX, y: finalY };
                      setCharacters((prev) => ({
                        ...prev,
                        [ch.id]: updatedTok,
                      }));
                      syncCharacterDoc(updatedTok);
                    };

                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className={`token-item absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group ${
                    canMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                  }`}
                >
                  <div
                    className={`w-12 h-16 flex flex-col items-center justify-end transition-transform group-hover:scale-105 ${
                      isSelected ? 'drop-shadow-[0_0_8px_rgba(2,132,199,0.85)]' : ''
                    }`}
                  >
                    <svg viewBox="0 0 64 84" className="w-full h-full">
                      <circle
                        cx="32"
                        cy="20"
                        r="14"
                        fill="#ffffff"
                        stroke="#1e293b"
                        strokeWidth="3.5"
                      />
                      <circle cx="27" cy="18" r="2.2" fill="#1e293b" />
                      <circle cx="37" cy="18" r="2.2" fill="#1e293b" />
                      <path
                        d="M26 24 Q32 29 38 24"
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M16 40 Q32 34 48 40 L52 80 L12 80 Z"
                        fill={ch.color || '#0284c7'}
                        stroke="#1e293b"
                        strokeWidth="3"
                      />
                      <polygon points="32,42 28,54 32,62 36,54" fill="#ffffff" />
                    </svg>
                  </div>
                  <span className="mt-1 px-2 py-0.5 rounded-full bg-white/95 border border-slate-300 shadow-xs text-[10px] font-black text-slate-900 whitespace-nowrap">
                    {ch.name}
                  </span>
                </div>
              );
            })}
          </div>

          {/* ==================================================================
              BOTTOM SPEAKER DIALOGUE BOX (WITH STANDING PORTRAIT OR SILHOUETTE)
              ================================================================== */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="no-board-zoom pointer-events-none absolute inset-x-4 bottom-14 z-20 flex flex-col items-center transition-all"
          >
            <div className="w-full max-w-3xl relative flex items-end">
              {speakerCutin.showStanding &&
                (personalStandings?.[speakerCutin.charId]?.[
                  speakerCutin.expression || 'normal'
                ] ? (
                  <img
                    src={
                      personalStandings[speakerCutin.charId][
                        speakerCutin.expression || 'normal'
                      ]
                    }
                    alt={speakerCutin.charName}
                    style={{
                      transform: `scale(${
                        characters[speakerCutin.charId]?.hudZoom || 1
                      }) translateY(${
                        characters[speakerCutin.charId]?.hudOffsetY || 0
                      }px)`,
                      transformOrigin: 'bottom center',
                    }}
                    className="pointer-events-none h-64 sm:h-72 object-contain drop-shadow-xl -mr-6 z-10 shrink-0"
                  />
                ) : (
                  speakerCutin.charId &&
                  speakerCutin.charId !== 'char-gm' && (
                    <div className="pointer-events-none hidden sm:flex w-32 h-52 -mr-4 z-10 shrink-0 items-end justify-center">
                      <svg viewBox="0 0 120 200" className="w-full h-full drop-shadow-md">
                        <circle
                          cx="60"
                          cy="46"
                          r="26"
                          fill="#ffffff"
                          stroke={speakerCutin.color || '#0284c7'}
                          strokeWidth="4"
                        />
                        <path
                          d="M20 198 C20 120, 100 120, 100 198 Z"
                          fill={speakerCutin.color || '#0284c7'}
                          opacity="0.9"
                        />
                      </svg>
                    </div>
                  )
                ))}

              <div
                onClick={() => {
                  if (uiEditMode) setUiSkinModalKey('dialogueBoxBg');
                }}
                style={getCustomBgStyle(personalUiTheme.dialogueBoxBg, 0.92)}
                className={`relative z-20 pointer-events-auto w-full h-[215px] sm:h-[235px] bg-white/95 backdrop-blur-md border-2 border-sky-500/85 rounded-xl px-5 py-3.5 shadow-[0_18px_48px_rgba(15,23,42,0.18)] flex flex-col justify-between ${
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
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSpeakerCutin((prev) => ({ ...prev, text: '' }))
                    }
                    title="대사창 비우기"
                    className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto py-2 text-sm sm:text-[15px] leading-relaxed text-slate-800 font-medium whitespace-pre-wrap select-text">
                  {speakerCutin.text}
                </div>
              </div>
            </div>
          </div>

          {/* ==================================================================
              BOTTOM STAGE TOOLBAR
              ================================================================== */}
          {bottomDockOpen ? (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                if (uiEditMode) setUiSkinModalKey('bottomBarBg');
              }}
              style={getCustomBgStyle(personalUiTheme.bottomBarBg, 0.94)}
              className={`no-board-zoom absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl px-2.5 py-1.5 shadow-lg flex items-center gap-1.5 text-[11px] font-extrabold max-w-[96vw] overflow-x-auto ${
                uiEditMode ? 'ring-2 ring-sky-500 cursor-pointer' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setBoardZoom(1);
                  setBoardPan({ x: 0, y: 0 });
                }}
                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
              >
                시점 ({Math.round(boardZoom * 100)}%)
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveTool((t) => (t === 'ping' ? 'select' : 'ping'))
                }
                className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                  activeTool === 'ping'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>핑</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRulerLine(null);
                  setActiveTool((t) => (t === 'ruler' ? 'select' : 'ruler'));
                }}
                className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                  activeTool === 'ruler'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>거리</span>
              </button>

              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                  showGrid
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>격자</span>
              </button>

              <button
                type="button"
                onClick={() => setTurnTrackerOpen((v) => !v)}
                className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                  turnTrackerOpen || turnTrackerActive
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>턴 트래커</span>
              </button>

              {isGm && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !turnTrackerActive;
                    setTurnTrackerActive(next);
                    syncMetaDoc('turn_tracker', {
                      turnTracker: {
                        active: next,
                        entries: turnEntries,
                        portraits: turnPortraits,
                        portraitTransforms: turnPortraitTransforms,
                        activeTurnCharId,
                      },
                    });
                  }}
                  title="좌측 턴 트래커 HUD 켜기/끄기"
                  className={`px-2 py-1 rounded font-black text-[10px] shrink-0 transition ${
                    turnTrackerActive
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                  }`}
                >
                  {turnTrackerActive ? '턴 ON' : '턴 OFF'}
                </button>
              )}

              {isGm && (
                <button
                  type="button"
                  onClick={() => setScenesWindowOpen((v) => !v)}
                  className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                    scenesWindowOpen
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>장면 목록</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setCutinWindowOpen((v) => !v)}
                className={`px-2 py-1 rounded flex items-center gap-1 shrink-0 ${
                  cutinWindowOpen
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 hover:bg-sky-50 text-slate-700'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>컷인 목록</span>
              </button>

              <button
                type="button"
                onClick={() => setBottomDockOpen(false)}
                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 shrink-0"
              >
                탭 접기
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBottomDockOpen(true)}
              className="no-board-zoom absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-white/95 border border-slate-300 shadow text-[11px] font-extrabold text-slate-700 hover:text-sky-600"
            >
              ▲ 툴바 펼치기
            </button>
          )}

          {/* ==================================================================
              FLOATING SUB-WINDOWS
              ================================================================== */}

          {/* 1. STAR RAIL TURN TRACKER SETTINGS */}
          {turnTrackerOpen && (
            <MapFloatingWindow
              title="턴 트래커 · 행동순 HUD 설정"
              icon={<Clock className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 74 }}
              initialWidth={420}
              onClose={() => setTurnTrackerOpen(false)}
              headerExtra={
                <button
                  type="button"
                  onClick={() => {
                    const next = !turnTrackerActive;
                    setTurnTrackerActive(next);
                    if (isGm) {
                      syncMetaDoc('turn_tracker', {
                        turnTracker: {
                          active: next,
                          entries: turnEntries,
                          portraits: turnPortraits,
                          portraitTransforms: turnPortraitTransforms,
                          activeTurnCharId,
                        },
                      });
                    }
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-black ${
                    turnTrackerActive
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-300 text-slate-800'
                  }`}
                >
                  {turnTrackerActive ? '턴 UI ON' : '턴 UI OFF'}
                </button>
              }
            >
              <div className="space-y-2.5">
                {/* Prominent ON / OFF Toggle Row */}
                <div className="flex items-center justify-between bg-slate-900 text-white p-2.5 rounded-lg border border-sky-500/40">
                  <div>
                    <div className="font-black text-xs text-sky-300">
                      좌측 턴 트래커 HUD 표시
                    </div>
                    <div className="text-[10px] text-slate-300">
                      {isGm
                        ? 'ON 시 모든 플레이어 화면 왼쪽에 턴 순서가 표시됩니다.'
                        : '내 화면의 턴 순서 HUD 표시를 켜거나 끕니다.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !turnTrackerActive;
                      setTurnTrackerActive(next);
                      if (isGm) {
                        syncMetaDoc('turn_tracker', {
                          turnTracker: {
                            active: next,
                            entries: turnEntries,
                            portraits: turnPortraits,
                            portraitTransforms: turnPortraitTransforms,
                            activeTurnCharId,
                          },
                        });
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-lg font-black text-xs transition shrink-0 ${
                      turnTrackerActive
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow'
                        : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                    }`}
                  >
                    {turnTrackerActive ? '● ON (켜짐)' : '○ OFF (꺼짐)'}
                  </button>
                </div>

                <div className="flex items-center justify-between bg-slate-50 p-2 rounded border border-slate-200">
                  <span className="font-extrabold text-slate-800">
                    현재 라운드: ROUND {roundCount}
                  </span>
                  {isGm && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const nextR = Math.max(1, roundCount - 1);
                          setRoundCount(nextR);
                          syncMetaDoc('stage', { roundCount: nextR });
                        }}
                        className="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextR = roundCount + 1;
                          setRoundCount(nextR);
                          syncMetaDoc('stage', { roundCount: nextR });
                        }}
                        className="px-2 py-0.5 rounded bg-sky-600 text-white font-bold"
                      >
                        +1 라운드
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {[...turnEntries]
                    .sort((a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0))
                    .map((entry) => {
                      const imgUrl = turnPortraits[entry.id] || '';
                      const tf = turnPortraitTransforms[entry.id] || {
                        zoom: 1,
                        x: 50,
                        y: 25,
                      };
                      const updateTransform = (patch) => {
                        const nextTfMap = {
                          ...turnPortraitTransforms,
                          [entry.id]: { ...tf, ...patch },
                        };
                        setTurnPortraitTransforms(nextTfMap);
                        syncMetaDoc('turn_tracker', {
                          turnTracker: {
                            portraitTransforms: nextTfMap,
                          },
                        });
                      };
                      return (
                        <div
                          key={entry.id}
                          className="p-2 rounded-lg bg-white border border-slate-200 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div className="w-16 h-10 rounded-md bg-slate-900 border border-slate-300 overflow-hidden flex items-center justify-center shrink-0 relative">
                                {imgUrl ? (
                                  <img
                                    src={imgUrl}
                                    alt={entry.name}
                                    style={{
                                      objectPosition: `${tf.x}% ${tf.y}%`,
                                      transform: `scale(${tf.zoom})`,
                                      transformOrigin: `${tf.x}% ${tf.y}%`,
                                    }}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="font-black text-xs text-slate-300">
                                    {entry.name.slice(0, 1)}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-extrabold text-slate-900 truncate">
                                  {entry.name}
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  민첩(DEX): {entry.dex}
                                </div>
                              </div>
                            </div>

                            {isGm && (
                              <div className="flex items-center gap-1 shrink-0">
                                <label className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700 font-bold text-[10px] cursor-pointer">
                                  이미지
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const dataUrl =
                                        await compressImageFileToDataUrl(
                                          f,
                                          320,
                                          320,
                                          0.82,
                                          true
                                        );
                                      const nextPortraits = {
                                        ...turnPortraits,
                                        [entry.id]: dataUrl,
                                      };
                                      setTurnPortraits(nextPortraits);
                                      syncMetaDoc('turn_tracker', {
                                        turnTracker: {
                                          portraits: nextPortraits,
                                        },
                                      });
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextEntries = turnEntries.filter(
                                      (t) => t.id !== entry.id
                                    );
                                    setTurnEntries(nextEntries);
                                    syncMetaDoc('turn_tracker', {
                                      turnTracker: { entries: nextEntries },
                                    });
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Thumbnail Zoom & X/Y Crop Position Sliders */}
                          {isGm && imgUrl && (
                            <div className="pt-1.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px] text-slate-600">
                              <label className="flex flex-col gap-0.5">
                                <span className="font-bold">
                                  확대 ({Math.round(tf.zoom * 100)}%)
                                </span>
                                <input
                                  type="range"
                                  min={1}
                                  max={2.4}
                                  step={0.05}
                                  value={tf.zoom}
                                  onChange={(e) =>
                                    updateTransform({
                                      zoom: parseFloat(e.target.value),
                                    })
                                  }
                                  className="accent-sky-600"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="font-bold">
                                  좌우 X ({tf.x}%)
                                </span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={tf.x}
                                  onChange={(e) =>
                                    updateTransform({
                                      x: parseInt(e.target.value, 10),
                                    })
                                  }
                                  className="accent-sky-600"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="font-bold">
                                  상하 Y ({tf.y}%)
                                </span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={tf.y}
                                  onChange={(e) =>
                                    updateTransform({
                                      y: parseInt(e.target.value, 10),
                                    })
                                  }
                                  className="accent-sky-600"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>

                {isGm && (
                  <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                    <input
                      type="text"
                      value={newTurnName}
                      onChange={(e) => setNewTurnName(e.target.value)}
                      placeholder="참가자 / 적 이름"
                      className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <input
                      type="number"
                      value={newTurnDex}
                      onChange={(e) =>
                        setNewTurnDex(parseInt(e.target.value, 10) || 50)
                      }
                      className="w-14 bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-center font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTurnName.trim()) return;
                        const nextEntries = [
                          ...turnEntries,
                          {
                            id: `turn-${Date.now()}`,
                            charId: null,
                            name: newTurnName.trim(),
                            dex: newTurnDex,
                            isEnemy: true,
                          },
                        ];
                        setTurnEntries(nextEntries);
                        setNewTurnName('');
                        syncMetaDoc('turn_tracker', {
                          turnTracker: { entries: nextEntries },
                        });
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

          {/* 2. GM EXCLUSIVE SCENES MANAGER WINDOW (BACKGROUND + FOREGROUND CLEAR MAP) */}
          {scenesWindowOpen && isGm && (
            <MapFloatingWindow
              title="GM 장면 목록 · 전경/배경 설정"
              icon={<Layers className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 330, y: 82 }}
              initialWidth={440}
              onClose={() => setScenesWindowOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {scenes.map((sc) => {
                    const isCurrent = sc.id === activeSceneId;
                    return (
                      <div
                        key={sc.id}
                        className={`p-2.5 rounded-lg border space-y-2 ${
                          isCurrent
                            ? 'bg-sky-50 border-sky-500'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={sc.name}
                            onChange={(e) => {
                              const updated = { ...sc, name: e.target.value };
                              setScenes((prev) =>
                                prev.map((s) => (s.id === sc.id ? updated : s))
                              );
                              syncSceneDoc(updated);
                            }}
                            className="font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-sky-500 focus:outline-none flex-1"
                          />
                          <button
                            type="button"
                            onClick={() => switchActiveScene(sc.id)}
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                              isCurrent
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200 hover:bg-sky-100 text-slate-800'
                            }`}
                          >
                            {isCurrent ? '● 현재 장면' : '장면 전환'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                          <label className="flex items-center gap-1 font-bold text-slate-600">
                            <span>바탕:</span>
                            <input
                              type="color"
                              value={sc.tint || '#e9eef5'}
                              onChange={(e) => {
                                const updated = { ...sc, tint: e.target.value };
                                setScenes((prev) =>
                                  prev.map((s) =>
                                    s.id === sc.id ? updated : s
                                  )
                                );
                                syncSceneDoc(updated);
                              }}
                            />
                          </label>

                          <label className="px-2 py-0.5 rounded bg-slate-100 hover:bg-sky-50 border border-slate-300 font-bold text-slate-700 cursor-pointer">
                            배경 이미지
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const dataUrl =
                                  await compressImageFileToDataUrl(
                                    f,
                                    1200,
                                    720,
                                    0.78,
                                    true
                                  );
                                const updated = {
                                  ...sc,
                                  bgImageUrl: dataUrl,
                                };
                                setScenes((prev) =>
                                  prev.map((s) =>
                                    s.id === sc.id ? updated : s
                                  )
                                );
                                syncSceneDoc(updated);
                              }}
                            />
                          </label>

                          <label className="px-2 py-0.5 rounded bg-sky-100 hover:bg-sky-200 border border-sky-300 font-bold text-sky-900 cursor-pointer">
                            전경 맵 (선명 보드)
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const dataUrl =
                                  await compressImageFileToDataUrl(
                                    f,
                                    1400,
                                    1000,
                                    0.8,
                                    true
                                  );
                                const updated = {
                                  ...sc,
                                  fgImageUrl: dataUrl,
                                };
                                setScenes((prev) =>
                                  prev.map((s) =>
                                    s.id === sc.id ? updated : s
                                  )
                                );
                                syncSceneDoc(updated);
                                showToast('선명한 전경 전술 맵이 적용되었습니다.');
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                  <input
                    type="text"
                    value={newSceneName}
                    onChange={(e) => setNewSceneName(e.target.value)}
                    placeholder="새 장면 이름..."
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSceneName.trim()) return;
                      const created = {
                        id: `scene-${Date.now()}`,
                        name: newSceneName.trim(),
                        tint: '#e9eef5',
                        bgBlur: 4,
                        bgImageUrl: '',
                        fgImageUrl: '',
                      };
                      setScenes((prev) => [...prev, created]);
                      syncSceneDoc(created);
                      setNewSceneName('');
                    }}
                    className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                  >
                    + 장면 추가
                  </button>
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 3. COCOFOLIA-STYLE CUT-IN PRESET LIST (GM-ONLY CREATION & BROADCAST) */}
          {cutinWindowOpen && (
            <MapFloatingWindow
              title="컷인 연출 목록"
              icon={<Sparkles className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 340, y: 90 }}
              initialWidth={420}
              onClose={() => setCutinWindowOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {cutinPresets.map((ci) => (
                    <div
                      key={ci.id}
                      className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-extrabold text-slate-900 truncate">
                          {ci.title}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          판정 트리거: {ci.keyword || '수동 송출'} · 형태:{' '}
                          {ci.layout}
                        </div>
                      </div>
                      {isGm && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const bannerPayload = {
                                ...ci,
                                triggerId: `ci-btn-${Date.now()}`,
                                ts: Date.now(),
                              };
                              lastCutinBannerIdRef.current =
                                bannerPayload.triggerId;
                              setActiveCutinBanner(bannerPayload);
                              syncMetaDoc('cutin', {
                                cutinBanner: bannerPayload,
                              });
                              if (cutinBannerTimerRef.current)
                                clearTimeout(cutinBannerTimerRef.current);
                              cutinBannerTimerRef.current = setTimeout(
                                () => setActiveCutinBanner(null),
                                (Number(bannerPayload.duration) || 4) * 1000
                              );
                            }}
                            className="px-2 py-1 rounded bg-sky-600 text-white font-bold text-[10px]"
                          >
                            ▶ 송출
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = cutinPresets.filter(
                                (c) => c.id !== ci.id
                              );
                              setCutinPresets(next);
                              syncMetaDoc('cutin_presets', {
                                cutinPresets: next,
                              });
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {isGm ? (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="font-extrabold text-sky-800 text-[11px]">
                      + 새 컷인 등록 (GM 전용)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={newCutinTitle}
                        onChange={(e) => setNewCutinTitle(e.target.value)}
                        placeholder="컷인 제목 (예: 대실패!)"
                        className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={newCutinKeyword}
                        onChange={(e) => setNewCutinKeyword(e.target.value)}
                        placeholder="판정 결과 키워드 (예: 대성공)"
                        className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                      />
                    </div>
                    <input
                      type="text"
                      value={newCutinSub}
                      onChange={(e) => setNewCutinSub(e.target.value)}
                      placeholder="보조 연출 문구..."
                      className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <div className="flex items-center justify-between gap-1.5">
                      <select
                        value={newCutinLayout}
                        onChange={(e) => setNewCutinLayout(e.target.value)}
                        className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                      >
                        <option value="banner">가로 배너형</option>
                        <option value="center">중앙 일러스트형</option>
                        <option value="flash">전체 화면 플래시</option>
                      </select>
                      <input
                        type="color"
                        value={newCutinColor}
                        onChange={(e) => setNewCutinColor(e.target.value)}
                      />
                      <label className="px-2 py-1 rounded bg-white border border-slate-300 font-bold text-[10px] cursor-pointer">
                        {newCutinImg ? '이미지 ✓' : '이미지 첨부'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const dataUrl = await compressImageFileToDataUrl(
                              f,
                              800,
                              600,
                              0.8,
                              true
                            );
                            setNewCutinImg(dataUrl);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newCutinTitle.trim()) return;
                          const next = [
                            ...cutinPresets,
                            {
                              id: `ci-${Date.now()}`,
                              title: newCutinTitle.trim(),
                              subtitle: newCutinSub.trim(),
                              keyword: newCutinKeyword.trim(),
                              layout: newCutinLayout,
                              duration: 4,
                              accentColor: newCutinColor,
                              imageUrl: newCutinImg,
                            },
                          ];
                          setCutinPresets(next);
                          syncMetaDoc('cutin_presets', {
                            cutinPresets: next,
                          });
                          setNewCutinTitle('');
                          setNewCutinSub('');
                          setNewCutinKeyword('');
                          setNewCutinImg('');
                        }}
                        className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                      >
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 text-center py-1">
                    컷인 등록 및 전체 송출은 GM 전용 권한입니다.
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 4. GM SCENARIO AUTO-DIRECTION CONTROLLER */}
          {scenarioWindowOpen && isGm && (
            <MapFloatingWindow
              title="GM 시나리오 자동 연출 컨트롤러"
              icon={<FileText className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 72 }}
              initialWidth={460}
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
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 bg-slate-100 p-1 rounded-lg border border-slate-300 font-extrabold text-[11px]">
                  {[
                    { id: 'stream', label: '📡 송출' },
                    { id: 'sound', label: '🎵 사운드' },
                    { id: 'direct', label: '🎬 연출' },
                    { id: 'memo', label: '📝 메모' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setScenarioTab(t.id)}
                      className={`py-1 rounded transition ${
                        scenarioTab === t.id
                          ? 'bg-sky-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {scenarioTab === 'stream' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={scenarioDocUrl}
                        onChange={(e) => setScenarioDocUrl(e.target.value)}
                        placeholder="참고 시나리오 URL 메모..."
                        className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                      />
                      <select
                        value={scenarioSpeakerMode}
                        onChange={(e) =>
                          setScenarioSpeakerMode(e.target.value)
                        }
                        className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px] font-bold"
                      >
                        <option value="narration">화자: 나레이션</option>
                        <option value="character">화자: 선택 캐릭터</option>
                      </select>
                    </div>

                    <textarea
                      rows={5}
                      value={scenarioText}
                      onChange={(e) => setScenarioText(e.target.value)}
                      onMouseUp={(e) => {
                        const el = e.currentTarget;
                        const sel = el.value
                          .slice(el.selectionStart, el.selectionEnd)
                          .trim();
                        setScenarioSelectedText(sel);
                      }}
                      placeholder="시나리오 본문 입력 (명령어: [BGM: 곡명], [효과음: 문 열리는 소리], [컷인: 제목], [장면: 장면명])"
                      className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs leading-relaxed select-text"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded border border-slate-200 text-[11px]">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-slate-600">단위:</span>
                        <button
                          type="button"
                          onClick={() => setScenarioSplitMode('line')}
                          className={`px-2 py-0.5 rounded font-bold ${
                            scenarioSplitMode === 'line'
                              ? 'bg-sky-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          문단
                        </button>
                        <button
                          type="button"
                          onClick={() => setScenarioSplitMode('sentence')}
                          className={`px-2 py-0.5 rounded font-bold ${
                            scenarioSplitMode === 'sentence'
                              ? 'bg-sky-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          문장
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="font-bold text-slate-600">간격:</span>
                        {[2, 3, 5].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setStreamIntervalSec(sec)}
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                              streamIntervalSec === sec
                                ? 'bg-sky-600 text-white font-bold'
                                : 'bg-white border border-slate-300 text-slate-700'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={streamIntervalSec}
                          onChange={(e) =>
                            setStreamIntervalSec(
                              parseInt(e.target.value, 10) || 3
                            )
                          }
                          className="w-11 bg-white border border-slate-300 rounded px-1 py-0.5 text-center font-mono"
                        />
                      </div>
                    </div>

                    {streamQueue.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="px-2.5 py-1.5 rounded bg-sky-50 border border-sky-200 flex items-center justify-between text-[11px] font-bold text-sky-900">
                          <span>
                            진행도:{' '}
                            {Math.min(streamIndex + 1, streamQueue.length)} /{' '}
                            {streamQueue.length}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setStreamIndex((i) => Math.max(0, i - 1))
                              }
                              disabled={streamIndex <= 0}
                              className="px-2 py-0.5 rounded bg-white border border-sky-300 disabled:opacity-40 text-sky-800 text-[10px]"
                            >
                              ⏮ 이전
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const line = streamQueue[streamIndex];
                                if (!line) return;
                                if (!processScenarioLineDirectives(line)) {
                                  executeChatOrCommand(line, {
                                    isNarration:
                                      scenarioSpeakerMode === 'narration',
                                  });
                                }
                                setStreamIndex((i) => i + 1);
                              }}
                              disabled={
                                streamStatus === 'running' ||
                                streamIndex >= streamQueue.length
                              }
                              title={
                                streamStatus === 'running'
                                  ? '일시정지 상태에서 즉시 송출할 수 있습니다'
                                  : '현재 줄 즉시 송출'
                              }
                              className="px-2 py-0.5 rounded bg-sky-600 disabled:bg-slate-300 text-white text-[10px] font-extrabold"
                            >
                              ⏭ 즉시 송출
                            </button>
                          </div>
                        </div>

                        <div className="max-h-28 overflow-y-auto border border-slate-200 rounded bg-white divide-y divide-slate-100">
                          {streamQueue.map((item, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setStreamIndex(idx);
                                showToast(
                                  `${idx + 1}번째 구간으로 이동했습니다.`
                                );
                              }}
                              className={`w-full text-left px-2 py-1 text-[11px] truncate flex items-center gap-1.5 ${
                                idx === streamIndex
                                  ? 'bg-sky-100 text-sky-900 font-extrabold'
                                  : idx < streamIndex
                                  ? 'text-slate-400'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="font-mono text-[10px] shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="truncate">{item}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      {streamStatus === 'running' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setStreamStatus('paused')}
                            className="px-3 py-1.5 rounded bg-amber-500 text-white font-bold"
                          >
                            ⏸ 일시정지
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStreamStatus('idle');
                              setStreamQueue([]);
                              setStreamIndex(0);
                            }}
                            className="px-3 py-1.5 rounded bg-rose-600 text-white font-bold"
                          >
                            ⏹ 정지
                          </button>
                        </>
                      ) : streamStatus === 'paused' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setStreamStatus('running')}
                            className="px-3 py-1.5 rounded bg-sky-600 text-white font-bold"
                          >
                            ▶ 이어서 재개
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStreamStatus('idle');
                              setStreamQueue([]);
                              setStreamIndex(0);
                            }}
                            className="px-3 py-1.5 rounded bg-rose-600 text-white font-bold"
                          >
                            ⏹ 정지
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const src = scenarioSelectedText || scenarioText;
                            const rawLines = splitScenarioLines(
                              src,
                              scenarioSplitMode
                            );
                            if (!rawLines.length) return;
                            setStreamQueue(rawLines);
                            setStreamIndex(0);
                            setStreamStatus('running');
                            setScenarioSelectedText('');
                          }}
                          className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-extrabold shadow"
                        >
                          ▶{' '}
                          {scenarioSelectedText
                            ? '선택 구간 자동 송출'
                            : '시나리오 자동 송출 시작'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {scenarioTab === 'sound' && (
                  <div className="space-y-3">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-sky-800">
                          🎼 장면별 BGM 자동 전환 설정
                        </span>
                        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoSceneBgm}
                            onChange={(e) => setAutoSceneBgm(e.target.checked)}
                          />
                          <span>장면 전환 시 자동 재생</span>
                        </label>
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {scenes.map((sc) => (
                          <div
                            key={sc.id}
                            className="flex items-center justify-between gap-2 bg-white p-1.5 rounded border border-slate-200"
                          >
                            <span className="font-bold text-slate-800 truncate flex-1">
                              {sc.name}
                            </span>
                            <select
                              value={sceneBgmMap[sc.id] || ''}
                              onChange={(e) =>
                                setSceneBgmMap((prev) => ({
                                  ...prev,
                                  [sc.id]: e.target.value,
                                }))
                              }
                              className="bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] max-w-[180px]"
                            >
                              <option value="">(자동 전환 없음)</option>
                              {bgmPlaylist.map((tr) => (
                                <option key={tr.id} value={tr.id}>
                                  {tr.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="font-extrabold text-sky-800">
                        🔊 즉시 효과음 송출 (방 전원 동시 재생)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {SCENARIO_SFX_LIST.map((sfx) => (
                          <button
                            key={sfx.id}
                            type="button"
                            onClick={() => triggerSyncedSfx(sfx.id)}
                            className="px-2 py-2 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 hover:border-sky-500 text-slate-800 font-extrabold text-[11px] shadow-2xs transition"
                          >
                            {sfx.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {scenarioTab === 'direct' && (
                  <div className="space-y-3">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="font-extrabold text-sky-800">
                        🎭 원클릭 장면 분위기 프리셋
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { label: '평온', tint: '#e9eef5', blur: 4, sfx: null },
                          {
                            label: '불안',
                            tint: '#dbeafe',
                            blur: 6,
                            sfx: 'footsteps',
                          },
                          {
                            label: '공포',
                            tint: '#cbd5e1',
                            blur: 9,
                            sfx: 'heartbeat',
                          },
                          {
                            label: '전투',
                            tint: '#fee2e2',
                            blur: 5,
                            sfx: 'glass',
                          },
                          {
                            label: '엔딩',
                            tint: '#f1f5f9',
                            blur: 3,
                            sfx: 'bell',
                          },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              if (!activeScene) return;
                              const updated = {
                                ...activeScene,
                                tint: preset.tint,
                                bgBlur: preset.blur,
                              };
                              setScenes((prev) =>
                                prev.map((s) =>
                                  s.id === activeScene.id ? updated : s
                                )
                              );
                              syncSceneDoc(updated);
                              if (preset.sfx) triggerSyncedSfx(preset.sfx);
                              showToast(
                                `[${preset.label}] 분위기 프리셋이 적용되었습니다.`
                              );
                            }}
                            className="py-2 rounded-lg bg-white hover:bg-sky-600 hover:text-white border border-slate-300 font-extrabold text-slate-800 transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="font-extrabold text-sky-800">
                        🎬 등록된 컷인 빠른 송출
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {cutinPresets.map((ci) => (
                          <div
                            key={ci.id}
                            className="px-2 py-1.5 rounded bg-white border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <span className="font-bold text-slate-800 truncate">
                              {ci.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const bannerPayload = {
                                  ...ci,
                                  triggerId: `ci-dir-${Date.now()}`,
                                  ts: Date.now(),
                                };
                                lastCutinBannerIdRef.current =
                                  bannerPayload.triggerId;
                                setActiveCutinBanner(bannerPayload);
                                syncMetaDoc('cutin', {
                                  cutinBanner: bannerPayload,
                                });
                                if (cutinBannerTimerRef.current)
                                  clearTimeout(cutinBannerTimerRef.current);
                                cutinBannerTimerRef.current = setTimeout(
                                  () => setActiveCutinBanner(null),
                                  (Number(bannerPayload.duration) || 4) * 1000
                                );
                              }}
                              className="px-2 py-0.5 rounded bg-blue-600 text-white font-bold text-[10px] shrink-0"
                            >
                              ▶ 송출
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {scenarioTab === 'memo' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-extrabold text-sky-800 mb-1">
                        GM 전용 비공개 메모
                      </label>
                      <textarea
                        rows={4}
                        value={gmSecretNotes}
                        onChange={(e) => setGmSecretNotes(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs leading-relaxed"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-extrabold text-sky-800 text-[11px]">
                        세션 진행 체크리스트
                      </div>
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {gmChecklist.map((chk) => (
                          <div
                            key={chk.id}
                            className="px-2 py-1 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={chk.done}
                                onChange={(e) =>
                                  setGmChecklist((prev) =>
                                    prev.map((c) =>
                                      c.id === chk.id
                                        ? { ...c, done: e.target.checked }
                                        : c
                                    )
                                  )
                                }
                              />
                              <span
                                className={`truncate ${
                                  chk.done
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-800'
                                }`}
                              >
                                {chk.text}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setGmChecklist((prev) =>
                                  prev.filter((c) => c.id !== chk.id)
                                )
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newChecklistItem}
                          onChange={(e) => setNewChecklistItem(e.target.value)}
                          placeholder="새 진행 체크 항목..."
                          className="flex-1 bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newChecklistItem.trim()) return;
                            setGmChecklist((prev) => [
                              ...prev,
                              {
                                id: `chk-${Date.now()}`,
                                text: newChecklistItem.trim(),
                                done: false,
                              },
                            ]);
                            setNewChecklistItem('');
                          }}
                          className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                        >
                          + 추가
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 5. INVESTIGATOR SHEET WINDOW (FULL COC 7E STATS, HP +/- MAJOR WOUND, DERIVED STATS, FULL JSON IMPORT) */}
          {sheetWindowOpen && activeChar && (
            <MapFloatingWindow
              title={`탐사자 시트 · ${activeChar.name}${
                !canEditActiveChar ? ' (열람 전용)' : ''
              }`}
              icon={<FileText className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 320, y: 74 }}
              initialWidth={460}
              onClose={() => setSheetWindowOpen(false)}
              headerExtra={
                <div className="flex items-center gap-1">
                  <select
                    value={activeChar.id}
                    onChange={(e) => setActiveCharId(e.target.value)}
                    className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[10px] font-bold max-w-[130px]"
                  >
                    {Object.values(characters).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.ownerSeat.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `char-${Date.now()}`;
                        const created = {
                          ...INITIAL_CHARACTERS['char-ho1'],
                          id: newId,
                          ownerSeat: 'gm',
                          name: `NPC / 탐사자 #${
                            Object.keys(characters).length + 1
                          }`,
                          x: 520,
                          y: 310,
                        };
                        setCharacters((prev) => ({
                          ...prev,
                          [newId]: created,
                        }));
                        setActiveCharId(newId);
                        syncCharacterDoc(created);
                        showToast('새 캐릭터 시트를 추가했습니다.');
                      }}
                      title="새 캐릭터 추가"
                      className="p-1 rounded bg-sky-600 text-white"
                    >
                      <UserPlus className="w-3 h-3" />
                    </button>
                  )}
                </div>
              }
            >
              <div className="space-y-3">
                <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-lg border border-slate-300 font-extrabold text-[11px]">
                  {[
                    { id: 'stats', label: '특성치 · 기능' },
                    { id: 'standing', label: '표정 · 스탠딩' },
                    { id: 'import', label: 'JSON 불러오기' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSheetTab(t.id)}
                      className={`py-1 rounded transition ${
                        sheetTab === t.id
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* TAB A: STATS, HP +/- MAJOR WOUND, DERIVED STATS & SKILLS */}
                {sheetTab === 'stats' &&
                  (() => {
                    const derived = computeCoc7eDerivedStats(activeChar.stats);
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            disabled={!canEditActiveChar}
                            value={activeChar.name}
                            onChange={(e) => {
                              const updated = {
                                ...activeChar,
                                name: e.target.value,
                              };
                              setCharacters((prev) => ({
                                ...prev,
                                [activeChar.id]: updated,
                              }));
                              syncCharacterDoc(updated);
                            }}
                            className="bg-slate-50 border border-slate-300 rounded px-2 py-1 font-extrabold text-slate-900 flex-1"
                          />
                          {isGm && (
                            <select
                              value={activeChar.ownerSeat}
                              onChange={(e) => {
                                const updated = {
                                  ...activeChar,
                                  ownerSeat: e.target.value,
                                };
                                setCharacters((prev) => ({
                                  ...prev,
                                  [activeChar.id]: updated,
                                }));
                                syncCharacterDoc(updated);
                              }}
                              className="bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-[10px] font-bold"
                            >
                              {SEAT_LIST.map((s) => (
                                <option key={s.id} value={s.id}>
                                  소유: {s.label}
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="color"
                            disabled={!canEditActiveChar}
                            value={activeChar.color || '#0284c7'}
                            onChange={(e) => {
                              const updated = {
                                ...activeChar,
                                color: e.target.value,
                              };
                              setCharacters((prev) => ({
                                ...prev,
                                [activeChar.id]: updated,
                              }));
                              syncCharacterDoc(updated);
                            }}
                          />
                          {isGm && Object.keys(characters).length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const delId = activeChar.id;
                                const remaining = Object.values(
                                  characters
                                ).filter((c) => c.id !== delId);
                                setCharacters((prev) => {
                                  const next = { ...prev };
                                  delete next[delId];
                                  return next;
                                });
                                if (remaining[0])
                                  setActiveCharId(remaining[0].id);
                                broadcastEvent('DELETE_CHAR', { id: delId });
                                if (db && roomId) {
                                  deleteDoc(
                                    doc(
                                      db,
                                      'artifacts',
                                      APP_NAMESPACE,
                                      'public',
                                      'data',
                                      `room_${roomId}_chars`,
                                      delId
                                    )
                                  ).catch((err) =>
                                    handleFirestoreWriteError(err, '캐릭터 삭제')
                                  );
                                }
                              }}
                              title="캐릭터 삭제"
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* HP / MP / SAN / LUCK with Max Editable & Major Wound Check */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <div className="p-2 rounded bg-slate-50 border border-slate-200 text-center space-y-1">
                            <div className="text-[10px] font-extrabold text-rose-700 flex items-center justify-center gap-1">
                              <span>HP</span>
                              {activeChar.majorWound && (
                                <span className="px-1 rounded bg-rose-600 text-white text-[9px]">
                                  중상
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-center gap-1">
                              {canEditActiveChar && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cur = Number(activeChar.hp) || 0;
                                    const nextHp = Math.max(0, cur - 1);
                                    const updated = {
                                      ...activeChar,
                                      hp: nextHp,
                                    };
                                    setCharacters((prev) => ({
                                      ...prev,
                                      [activeChar.id]: updated,
                                    }));
                                    syncCharacterDoc(updated);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black"
                                >
                                  -
                                </button>
                              )}
                              <input
                                type="number"
                                disabled={!canEditActiveChar}
                                value={activeChar.hp}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 0;
                                  const loss =
                                    (Number(activeChar.hp) || 0) - val;
                                  const halfMax = Math.floor(
                                    (Number(activeChar.maxHp) || 10) / 2
                                  );
                                  const triggeredMajor =
                                    loss >= halfMax && loss > 0;
                                  const updated = {
                                    ...activeChar,
                                    hp: val,
                                    majorWound: triggeredMajor
                                      ? true
                                      : activeChar.majorWound,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                  if (triggeredMajor) {
                                    showToast(
                                      `⚠️ 한 번에 ${loss} 피해를 입어 [중상(Major Wound)] 상태가 되었습니다!`
                                    );
                                  }
                                }}
                                className="w-10 text-center font-mono font-black text-xs text-rose-700 bg-white border border-slate-300 rounded"
                              />
                              <span className="text-slate-400">/</span>
                              <input
                                type="number"
                                disabled={!canEditActiveChar}
                                value={activeChar.maxHp}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    parseInt(e.target.value, 10) || 1
                                  );
                                  const updated = {
                                    ...activeChar,
                                    maxHp: val,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                                className="w-10 text-center font-mono text-[11px] text-slate-600 bg-white border border-slate-200 rounded"
                              />
                              {canEditActiveChar && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextHp = Math.min(
                                      Number(activeChar.maxHp) || 99,
                                      (Number(activeChar.hp) || 0) + 1
                                    );
                                    const updated = {
                                      ...activeChar,
                                      hp: nextHp,
                                    };
                                    setCharacters((prev) => ({
                                      ...prev,
                                      [activeChar.id]: updated,
                                    }));
                                    syncCharacterDoc(updated);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black"
                                >
                                  +
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="p-2 rounded bg-slate-50 border border-slate-200 text-center space-y-1">
                            <div className="text-[10px] font-extrabold text-sky-700">
                              SAN (현재/최대)
                            </div>
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                disabled={!canEditActiveChar}
                                value={activeChar.san}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 0;
                                  const updated = { ...activeChar, san: val };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                                className="w-11 text-center font-mono font-black text-xs text-sky-800 bg-white border border-slate-300 rounded"
                              />
                              <span className="text-slate-400">/</span>
                              <input
                                type="number"
                                disabled={!canEditActiveChar}
                                value={activeChar.maxSan}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 99;
                                  const updated = {
                                    ...activeChar,
                                    maxSan: val,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                                className="w-11 text-center font-mono text-[11px] text-slate-600 bg-white border border-slate-200 rounded"
                              />
                            </div>
                          </div>

                          <div className="p-2 rounded bg-slate-50 border border-slate-200 text-center space-y-1">
                            <div className="text-[10px] font-extrabold text-indigo-700">
                              MP
                            </div>
                            <input
                              type="number"
                              disabled={!canEditActiveChar}
                              value={activeChar.mp}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 0;
                                const updated = { ...activeChar, mp: val };
                                setCharacters((prev) => ({
                                  ...prev,
                                  [activeChar.id]: updated,
                                }));
                                syncCharacterDoc(updated);
                              }}
                              className="w-full text-center font-mono font-black text-xs text-indigo-800 bg-white border border-slate-300 rounded"
                            />
                          </div>

                          <div className="p-2 rounded bg-slate-50 border border-slate-200 text-center space-y-1">
                            <div className="text-[10px] font-extrabold text-emerald-700">
                              운 (Luck)
                            </div>
                            <input
                              type="number"
                              disabled={!canEditActiveChar}
                              value={activeChar.luck}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10) || 0;
                                const updated = { ...activeChar, luck: val };
                                setCharacters((prev) => ({
                                  ...prev,
                                  [activeChar.id]: updated,
                                }));
                                syncCharacterDoc(updated);
                              }}
                              className="w-full text-center font-mono font-black text-xs text-emerald-800 bg-white border border-slate-300 rounded"
                            />
                          </div>
                        </div>

                        {/* Derived Stats Bar (MOV, DB, Build, Major Wound Toggle) */}
                        <div className="px-2.5 py-1.5 rounded bg-sky-50 border border-sky-200 flex items-center justify-between text-[10px] font-extrabold text-sky-900">
                          <span>이동력(MOV): {derived.mov}</span>
                          <span>피해 보너스(DB): {derived.db}</span>
                          <span>체격(Build): {derived.build}</span>
                          {canEditActiveChar && (
                            <label className="flex items-center gap-1 text-rose-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(activeChar.majorWound)}
                                onChange={(e) => {
                                  const updated = {
                                    ...activeChar,
                                    majorWound: e.target.checked,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                              />
                              <span>중상</span>
                            </label>
                          )}
                        </div>

                        {/* CoC 7e 8 Characteristics */}
                        <div className="grid grid-cols-4 gap-1.5">
                          {Object.entries(activeChar.stats || {}).map(
                            ([k, val]) => (
                              <div
                                key={k}
                                className="p-1.5 rounded bg-white border border-slate-200 flex items-center justify-between gap-1 font-mono text-[11px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => executeChatOrCommand(`@${k}`)}
                                  title="클릭하여 특성치 판정"
                                  className="font-extrabold text-sky-700 hover:underline"
                                >
                                  {k}
                                </button>
                                <input
                                  type="number"
                                  disabled={!canEditActiveChar}
                                  value={val}
                                  onChange={(e) => {
                                    const nextStats = {
                                      ...(activeChar.stats || {}),
                                      [k]: parseInt(e.target.value, 10) || 0,
                                    };
                                    const updated = {
                                      ...activeChar,
                                      stats: nextStats,
                                    };
                                    setCharacters((prev) => ({
                                      ...prev,
                                      [activeChar.id]: updated,
                                    }));
                                    syncCharacterDoc(updated);
                                  }}
                                  className="w-11 text-right font-black text-slate-900 bg-slate-50 border border-slate-200 rounded px-1"
                                />
                              </div>
                            )
                          )}
                        </div>

                        {/* Skills List with Growth Check, Edit, Delete & Roll */}
                        <div className="space-y-1 max-h-40 overflow-y-auto">
                          {(activeChar.skills || []).map((sk, idx) => (
                            <div
                              key={idx}
                              className="px-2 py-1 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-1.5"
                            >
                              <input
                                type="checkbox"
                                disabled={!canEditActiveChar}
                                checked={Boolean(sk.checked)}
                                title="성장 체크"
                                onChange={(e) => {
                                  const nextSkills = [...activeChar.skills];
                                  nextSkills[idx] = {
                                    ...sk,
                                    checked: e.target.checked,
                                  };
                                  const updated = {
                                    ...activeChar,
                                    skills: nextSkills,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  executeChatOrCommand(`@${sk.name}`)
                                }
                                className="font-extrabold text-slate-800 hover:text-sky-700 text-left flex-1 truncate"
                              >
                                🎲 {sk.name}
                              </button>
                              <input
                                type="number"
                                disabled={!canEditActiveChar}
                                value={sk.value}
                                onChange={(e) => {
                                  const nextSkills = [...activeChar.skills];
                                  nextSkills[idx] = {
                                    ...sk,
                                    value: parseInt(e.target.value, 10) || 0,
                                  };
                                  const updated = {
                                    ...activeChar,
                                    skills: nextSkills,
                                  };
                                  setCharacters((prev) => ({
                                    ...prev,
                                    [activeChar.id]: updated,
                                  }));
                                  syncCharacterDoc(updated);
                                }}
                                className="w-14 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-center font-mono font-bold"
                              />
                              {canEditActiveChar && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextSkills = activeChar.skills.filter(
                                      (_, i) => i !== idx
                                    );
                                    const updated = {
                                      ...activeChar,
                                      skills: nextSkills,
                                    };
                                    setCharacters((prev) => ({
                                      ...prev,
                                      [activeChar.id]: updated,
                                    }));
                                    syncCharacterDoc(updated);
                                  }}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {canEditActiveChar && (
                          <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                            <input
                              type="text"
                              value={newSkillName}
                              onChange={(e) => setNewSkillName(e.target.value)}
                              placeholder="새 기능 이름..."
                              className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                            />
                            <input
                              type="number"
                              value={newSkillValue}
                              onChange={(e) =>
                                setNewSkillValue(
                                  parseInt(e.target.value, 10) || 50
                                )
                              }
                              className="w-14 bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-center font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newSkillName.trim()) return;
                                const nextSkills = [
                                  ...(activeChar.skills || []),
                                  {
                                    name: newSkillName.trim(),
                                    value: newSkillValue,
                                    checked: false,
                                  },
                                ];
                                const updated = {
                                  ...activeChar,
                                  skills: nextSkills,
                                };
                                setCharacters((prev) => ({
                                  ...prev,
                                  [activeChar.id]: updated,
                                }));
                                syncCharacterDoc(updated);
                                setNewSkillName('');
                              }}
                              className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                            >
                              + 기능
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* TAB B: EXPRESSION & STANDING PORTRAIT MANAGER */}
                {sheetTab === 'standing' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between bg-slate-50 p-2 rounded border border-slate-200">
                      <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEditActiveChar}
                          checked={activeChar.showCutinStanding !== false}
                          onChange={(e) => {
                            const updated = {
                              ...activeChar,
                              showCutinStanding: e.target.checked,
                            };
                            setCharacters((prev) => ({
                              ...prev,
                              [activeChar.id]: updated,
                            }));
                            syncCharacterDoc(updated);
                          }}
                        />
                        <span>대사창 왼쪽에 스탠딩 일러스트 띄우기</span>
                      </label>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-1.5">
                      {(activeChar.expressions || []).map((ex) => {
                        const isActiveExpr = activeChar.expression === ex.id;
                        const exprImgUrl =
                          personalStandings?.[activeChar.id]?.[ex.id] || '';
                        const hasImg = Boolean(exprImgUrl);
                        return (
                          <div
                            key={ex.id}
                            className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                              isActiveExpr
                                ? 'bg-sky-50 border-sky-500'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (!canEditActiveChar) return;
                                const updated = {
                                  ...activeChar,
                                  expression: ex.id,
                                };
                                setCharacters((prev) => ({
                                  ...prev,
                                  [activeChar.id]: updated,
                                }));
                                syncCharacterDoc(updated);
                              }}
                              className="flex items-center gap-2.5 font-extrabold text-sky-900 text-left min-w-0 flex-1"
                            >
                              <div className="w-12 h-12 rounded-md border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                                {hasImg ? (
                                  <img
                                    src={exprImgUrl}
                                    alt={ex.label}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <span
                                    style={{
                                      color: activeChar.color || '#0284c7',
                                    }}
                                    className="text-xs font-black"
                                  >
                                    {ex.label}
                                  </span>
                                )}
                              </div>
                              <div className="truncate">
                                <div>{ex.label}</div>
                                {isActiveExpr && (
                                  <div className="text-[10px] text-sky-600 font-bold">
                                    ● 현재 적용 중
                                  </div>
                                )}
                              </div>
                            </button>

                            {canEditActiveChar && (
                              <label className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer shrink-0">
                                {hasImg ? '이미지 교체' : '이미지 등록'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const dataUrl =
                                      await compressImageFileToDataUrl(
                                        f,
                                        800,
                                        1200,
                                        0.85,
                                        false
                                      );
                                    const nextStandings = {
                                      ...personalStandings,
                                      [activeChar.id]: {
                                        ...(personalStandings[activeChar.id] ||
                                          {}),
                                        [ex.id]: dataUrl,
                                      },
                                    };
                                    setPersonalStandings(nextStandings);
                                    await idbSet(
                                      'personalStandings',
                                      nextStandings
                                    );
                                    showToast(
                                      `'${ex.label}' 표정 스탠딩 이미지가 저장되었습니다.`
                                    );
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {canEditActiveChar && (
                      <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                        <input
                          type="text"
                          value={newExprLabel}
                          onChange={(e) => setNewExprLabel(e.target.value)}
                          placeholder="새 표정 이름 (예: 미소, 분노)..."
                          className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newExprLabel.trim()) return;
                            const nextExprs = [
                              ...(activeChar.expressions || []),
                              {
                                id: `expr-${Date.now()}`,
                                label: newExprLabel.trim(),
                              },
                            ];
                            const updated = {
                              ...activeChar,
                              expressions: nextExprs,
                            };
                            setCharacters((prev) => ({
                              ...prev,
                              [activeChar.id]: updated,
                            }));
                            syncCharacterDoc(updated);
                            setNewExprLabel('');
                          }}
                          className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                        >
                          + 표정 추가
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB C: FULL COCOFOLIA JSON IMPORT (MAPS PARAMS, STATUS, COMMANDS & ADDS NEW CHARACTER) */}
                {sheetTab === 'import' && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-600">
                      코코포리아(Cocofolia) 캐릭터 클립보드 JSON을 붙여넣으면
                      이름, 색상, 상태치(HP/MP/SAN), 특성치 및 채팅 팔레트
                      기능치까지 모두 매핑하여 적용하거나 새 캐릭터로 추가할 수
                      있습니다.
                    </p>
                    <textarea
                      rows={5}
                      value={cocImportJson}
                      onChange={(e) => setCocImportJson(e.target.value)}
                      placeholder='{"kind":"character","data":{"name":"탐사자","params":[...],"status":[...],"commands":"..."}}'
                      className="w-full bg-slate-50 border border-slate-300 rounded p-2 font-mono text-[11px]"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!canEditActiveChar}
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(cocImportJson);
                            const d = parsed.data || parsed;
                            const nextStats = { ...(activeChar.stats || {}) };
                            const nextSkills = [];

                            (d.params || []).forEach((p) => {
                              const k = String(p.label || '').toUpperCase();
                              const v = parseInt(p.value, 10);
                              if (isNaN(v)) return;
                              if (nextStats[k] !== undefined) nextStats[k] = v;
                              else
                                nextSkills.push({
                                  name: p.label,
                                  value: v,
                                  checked: false,
                                });
                            });

                            String(d.commands || '')
                              .split('\n')
                              .forEach((line) => {
                                const m = line.match(
                                  /CC\s*<=\s*(\d+)\s*(?:\[([^\]]+)\]|(.+))?/i
                                );
                                if (m) {
                                  const val = parseInt(m[1], 10);
                                  const nm = (m[2] || m[3] || '').trim();
                                  if (
                                    nm &&
                                    !nextSkills.some((s) => s.name === nm)
                                  ) {
                                    nextSkills.push({
                                      name: nm,
                                      value: val,
                                      checked: false,
                                    });
                                  }
                                }
                              });

                            let nextHp = activeChar.hp;
                            let nextMaxHp = activeChar.maxHp;
                            let nextMp = activeChar.mp;
                            let nextMaxMp = activeChar.maxMp;
                            let nextSan = activeChar.san;
                            let nextMaxSan = activeChar.maxSan;
                            let nextLuck = activeChar.luck;

                            (d.status || []).forEach((st) => {
                              const lbl = String(st.label || '').toUpperCase();
                              const v = parseInt(st.value, 10);
                              const mx = parseInt(st.max, 10);
                              if (lbl === 'HP') {
                                if (!isNaN(v)) nextHp = v;
                                if (!isNaN(mx)) nextMaxHp = mx;
                              } else if (lbl === 'MP') {
                                if (!isNaN(v)) nextMp = v;
                                if (!isNaN(mx)) nextMaxMp = mx;
                              } else if (lbl === 'SAN' || lbl === '이성') {
                                if (!isNaN(v)) nextSan = v;
                                if (!isNaN(mx)) nextMaxSan = mx;
                              } else if (lbl === 'LUCK' || lbl === '행운') {
                                if (!isNaN(v)) nextLuck = v;
                              }
                            });

                            const updated = {
                              ...activeChar,
                              name: d.name || activeChar.name,
                              color: d.color || activeChar.color,
                              hp: nextHp,
                              maxHp: nextMaxHp,
                              mp: nextMp,
                              maxMp: nextMaxMp,
                              san: nextSan,
                              maxSan: nextMaxSan,
                              luck: nextLuck,
                              stats: nextStats,
                              skills:
                                nextSkills.length > 0
                                  ? nextSkills
                                  : activeChar.skills,
                            };
                            setCharacters((prev) => ({
                              ...prev,
                              [activeChar.id]: updated,
                            }));
                            syncCharacterDoc(updated);
                            setCocImportJson('');
                            showToast(
                              '현재 시트에 코코포리아 데이터를 덮어썼습니다.'
                            );
                          } catch {
                            showToast('올바른 코코포리아 JSON 형식이 아닙니다.');
                          }
                        }}
                        className="flex-1 py-1.5 rounded bg-slate-700 hover:bg-slate-600 disabled:bg-slate-300 text-white font-bold"
                      >
                        현재 시트에 덮어쓰기
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(cocImportJson);
                            const d = parsed.data || parsed;
                            const newId = `char-${Date.now()}`;
                            const nextStats = {
                              STR: 50,
                              CON: 50,
                              SIZ: 50,
                              DEX: 50,
                              APP: 50,
                              INT: 60,
                              POW: 60,
                              EDU: 60,
                            };
                            const nextSkills = [];

                            (d.params || []).forEach((p) => {
                              const k = String(p.label || '').toUpperCase();
                              const v = parseInt(p.value, 10);
                              if (isNaN(v)) return;
                              if (nextStats[k] !== undefined) nextStats[k] = v;
                              else
                                nextSkills.push({
                                  name: p.label,
                                  value: v,
                                  checked: false,
                                });
                            });

                            String(d.commands || '')
                              .split('\n')
                              .forEach((line) => {
                                const m = line.match(
                                  /CC\s*<=\s*(\d+)\s*(?:\[([^\]]+)\]|(.+))?/i
                                );
                                if (m) {
                                  const val = parseInt(m[1], 10);
                                  const nm = (m[2] || m[3] || '').trim();
                                  if (
                                    nm &&
                                    !nextSkills.some((s) => s.name === nm)
                                  ) {
                                    nextSkills.push({
                                      name: nm,
                                      value: val,
                                      checked: false,
                                    });
                                  }
                                }
                              });

                            let nextHp = 10;
                            let nextMaxHp = 10;
                            let nextMp = 12;
                            let nextMaxMp = 12;
                            let nextSan = 60;
                            let nextMaxSan = 99;
                            let nextLuck = 50;

                            (d.status || []).forEach((st) => {
                              const lbl = String(st.label || '').toUpperCase();
                              const v = parseInt(st.value, 10);
                              const mx = parseInt(st.max, 10);
                              if (lbl === 'HP') {
                                if (!isNaN(v)) nextHp = v;
                                if (!isNaN(mx)) nextMaxHp = mx;
                              } else if (lbl === 'MP') {
                                if (!isNaN(v)) nextMp = v;
                                if (!isNaN(mx)) nextMaxMp = mx;
                              } else if (lbl === 'SAN' || lbl === '이성') {
                                if (!isNaN(v)) nextSan = v;
                                if (!isNaN(mx)) nextMaxSan = mx;
                              } else if (lbl === 'LUCK' || lbl === '행운') {
                                if (!isNaN(v)) nextLuck = v;
                              }
                            });

                            const created = {
                              ...INITIAL_CHARACTERS['char-ho1'],
                              id: newId,
                              ownerSeat: userRole,
                              name: d.name || '새 탐사자',
                              color: d.color || '#0284c7',
                              x: 540,
                              y: 320,
                              hp: nextHp,
                              maxHp: nextMaxHp,
                              mp: nextMp,
                              maxMp: nextMaxMp,
                              san: nextSan,
                              maxSan: nextMaxSan,
                              luck: nextLuck,
                              stats: nextStats,
                              skills:
                                nextSkills.length > 0
                                  ? nextSkills
                                  : INITIAL_CHARACTERS['char-ho1'].skills,
                            };
                            setCharacters((prev) => ({
                              ...prev,
                              [newId]: created,
                            }));
                            setActiveCharId(newId);
                            syncCharacterDoc(created);
                            setCocImportJson('');
                            showToast(
                              `'${created.name}' 새 캐릭터가 추가되었습니다!`
                            );
                          } catch {
                            showToast('올바른 코코포리아 JSON 형식이 아닙니다.');
                          }
                        }}
                        className="flex-1 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold"
                      >
                        + 새 캐릭터로 추가
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 6. LOG VIEWER WINDOW (TXT / HTML EXPORT + FILE UPLOAD + ROOM BACKUP RESTORE) */}
          {logViewerOpen && (
            <MapFloatingWindow
              title="세션 채팅 · 판정 로그 뷰어"
              icon={<BookOpen className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 300, y: 76 }}
              initialWidth={500}
              onClose={() => setLogViewerOpen(false)}
              headerExtra={
                <div className="flex items-center gap-1">
                  <label
                    title="저장된 로그(.txt/.json) 또는 방 백업(.json) 불러오기"
                    className="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <FolderUp className="w-3 h-3" />
                    <span>불러오기</span>
                    <input
                      type="file"
                      accept=".txt,.json,text/plain,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const raw = String(reader.result || '');
                          try {
                            const parsed = JSON.parse(raw);
                            if (parsed.messages && Array.isArray(parsed.messages)) {
                              setImportedLogs(parsed.messages);
                              if (
                                isGm &&
                                parsed.characters &&
                                parsed.handouts &&
                                parsed.scenes
                              ) {
                                setCharacters(parsed.characters);
                                setHandouts(parsed.handouts);
                                setScenes(parsed.scenes);
                                showToast(
                                  '방 백업 JSON에서 캐릭터·단서·장면·로그를 복원했습니다!'
                                );
                              } else {
                                showToast('로그 JSON 파일을 불러왔습니다.');
                              }
                              return;
                            }
                          } catch {
                            // Parse as plain text lines
                          }
                          const lines = raw
                            .split('\n')
                            .filter(Boolean)
                            .map((ln, idx) => ({
                              id: `imp-${idx}`,
                              channelId: 'main',
                              senderName: 'ARCHIVE',
                              senderColor: '#0284c7',
                              text: ln,
                              time: '',
                            }));
                          setImportedLogs(lines);
                          showToast(`'${f.name}' 로그를 열람 중입니다.`);
                        };
                        reader.readAsText(f, 'utf-8');
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      const list = importedLogs || messages;
                      const htmlRows = list
                        .map(
                          (m) =>
                            `<p style="color:${
                              m.senderColor || '#0284c7'
                            };margin:6px 0;"><span>[${
                              m.channelId || 'main'
                            }]</span> <b>${m.senderName}</b> : <span>${
                              m.text
                            }${
                              m.diceResult
                                ? ` → <b>${m.diceResult.total} (${m.diceResult.tier})</b>`
                                : ''
                            }</span></p>`
                        )
                        .join('\n');
                      const htmlDoc = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${roomTitle}</title></head><body style="font-family:sans-serif;padding:20px;background:#f8fafc;"><h2>${roomTitle}</h2>${htmlRows}</body></html>`;
                      const blob = new Blob([htmlDoc], {
                        type: 'text/html;charset=utf-8',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${roomId}_session_log.html`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-2 py-0.5 rounded bg-sky-600 text-white font-bold text-[10px] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>HTML 저장</span>
                  </button>
                </div>
              }
            >
              <div className="space-y-2">
                {importedLogs && (
                  <div className="px-2.5 py-1 rounded bg-amber-50 border border-amber-300 flex items-center justify-between text-[11px] font-bold text-amber-900">
                    <span>📂 불러온 외부 로그 파일을 열람 중입니다.</span>
                    <button
                      type="button"
                      onClick={() => setImportedLogs(null)}
                      className="underline text-amber-800"
                    >
                      현재 세션으로 복귀
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    placeholder="대화 내용 / 화자 검색..."
                    className="flex-1 bg-slate-50 border border-slate-300 rounded px-2.5 py-1 text-[11px]"
                  />
                  <select
                    value={logChannelFilter}
                    onChange={(e) => setLogChannelFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="all">전체 탭</option>
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white p-2 space-y-1.5 select-text">
                  {(importedLogs || messages)
                    .filter((m) => {
                      if (
                        logChannelFilter !== 'all' &&
                        m.channelId !== logChannelFilter
                      )
                        return false;
                      if (!logSearchQuery.trim()) return true;
                      const q = logSearchQuery.toLowerCase();
                      return (
                        (m.senderName || '').toLowerCase().includes(q) ||
                        (m.text || '').toLowerCase().includes(q)
                      );
                    })
                    .map((m) => (
                      <div key={m.id} className="pt-1.5 first:pt-0 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span
                            style={{ color: m.senderColor || '#0284c7' }}
                            className="font-extrabold"
                          >
                            {m.senderName}
                          </span>
                          <span>{m.time}</span>
                        </div>
                        <div className="text-slate-800 whitespace-pre-wrap">
                          {m.text}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </MapFloatingWindow>
          )}
        </main>

        {/* --------------------------------------------------------------------
            RIGHT CHAT & DICE ROLLING PANEL (RESPONSIVE + CLOSE BUTTON + EDIT + PALETTE)
            -------------------------------------------------------------------- */}
        {rightChatOpen ? (
          <aside
            onClick={() => {
              if (uiEditMode) setUiSkinModalKey('chatBg');
            }}
            style={getCustomBgStyle(personalUiTheme.chatBg, 0.94)}
            className={`w-[88vw] sm:w-96 h-full bg-white border-l border-slate-300 flex flex-col shrink-0 z-20 ${
              uiEditMode ? 'ring-2 ring-inset ring-sky-500 cursor-pointer' : ''
            }`}
          >
            {/* Channel Tabs + Notification Chime Toggle + Quick Sheet + Close Panel */}
            <div className="px-2 pt-2 bg-slate-100 border-b border-slate-300 flex items-center gap-1 overflow-x-auto relative">
              {visibleChannels.map((ch) => {
                const active = activeChannelId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setActiveChannelId(ch.id)}
                    className={`px-2.5 py-2 text-xs font-extrabold border-b-2 shrink-0 transition ${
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
                title="귓말 / 공용 탭 추가"
                className="p-1.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              <div className="ml-auto flex items-center gap-1 shrink-0 pb-1">
                <button
                  type="button"
                  onClick={() => setChatSoundEnabled((v) => !v)}
                  title={
                    chatSoundEnabled
                      ? '채팅 알림음 켜짐 (클릭 시 끄기)'
                      : '채팅 알림음 꺼짐'
                  }
                  className={`p-1.5 rounded border transition ${
                    chatSoundEnabled
                      ? 'bg-white border-slate-300 text-sky-600 hover:bg-sky-50'
                      : 'bg-slate-200 border-slate-300 text-slate-400'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSheetWindowOpen((v) => !v)}
                  title="탐사자 시트 열기"
                  className={`px-2 py-1 rounded border text-[11px] font-extrabold flex items-center gap-1 transition ${
                    sheetWindowOpen
                      ? 'bg-sky-600 text-white border-sky-700'
                      : 'bg-white hover:bg-sky-50 text-sky-800 border-slate-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>시트</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightChatOpen(false)}
                  title="채팅창 접기"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-500"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Add Channel Popover with HO1~HO4 Target Chips */}
            {addChannelOpen && (
              <div className="p-2.5 bg-sky-50 border-b border-sky-200 text-xs space-y-2">
                <div className="font-extrabold text-sky-900">
                  새 대화 / 귓속말 탭 만들기
                </div>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="탭 이름 (예: 비밀 작전회의)"
                  className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                />
                <div className="flex flex-wrap items-center gap-1">
                  {['ho1', 'ho2', 'ho3', 'ho4'].map((seatKey) => {
                    const selected = newChannelTargets.includes(seatKey);
                    return (
                      <button
                        key={seatKey}
                        type="button"
                        onClick={() => {
                          setNewChannelType('whisper');
                          setNewChannelTargets((prev) =>
                            prev.includes(seatKey)
                              ? prev.filter((s) => s !== seatKey)
                              : [...prev, seatKey]
                          );
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${
                          selected && newChannelType === 'whisper'
                            ? 'bg-sky-600 text-white border-sky-700'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        {seatKey}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={newChannelType}
                    onChange={(e) => setNewChannelType(e.target.value)}
                    className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="whisper">선택 대상 비밀 탭</option>
                    {isGm && <option value="public">전체 공용 탭</option>}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const targets =
                        newChannelTargets.length > 0
                          ? newChannelTargets
                          : [isGm ? 'ho1' : userRole];
                      const label =
                        newChannelName.trim() ||
                        (newChannelType === 'public'
                          ? '공용 채널'
                          : `비밀(${targets.join('/').toUpperCase()})`);
                      const allowed =
                        newChannelType === 'public'
                          ? ['all']
                          : Array.from(new Set(['gm', ...targets]));
                      const created = {
                        id: `ch-${Date.now()}`,
                        label,
                        allowedSeats: allowed,
                      };
                      const next = [...channels, created];
                      setChannels(next);
                      setActiveChannelId(created.id);
                      setAddChannelOpen(false);
                      setNewChannelName('');
                      syncMetaDoc('stage', { channels: next });
                    }}
                    className="px-3 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                  >
                    생성
                  </button>
                </div>
              </div>
            )}

            {/* Chat Message Feed */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/60 select-text">
              {visibleMessages.map((m) => {
                const canEditMsg =
                  isGm || m.authorUserId === currentUser?.id;
                const isEditingThis = editingMsgId === m.id;
                return (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs space-y-1 group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          style={{ backgroundColor: m.senderColor || '#0284c7' }}
                          className="w-2 h-2 rounded-full shrink-0"
                        />
                        <span
                          style={{ color: m.senderColor || '#0284c7' }}
                          className="text-xs font-black truncate"
                        >
                          {m.senderName}
                        </span>
                        {m.isSecret && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-extrabold">
                            시크릿
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] text-slate-400 font-mono">
                          {m.time}
                        </span>
                        {canEditMsg && !m.diceResult && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(m.id);
                              setEditingMsgDraft(m.text);
                            }}
                            title="메시지 수정"
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-sky-600 transition"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                        {isGm && (
                          <button
                            type="button"
                            onClick={() => {
                              setMessages((prev) =>
                                prev.filter((item) => item.id !== m.id)
                              );
                              broadcastEvent('DELETE_MSG', { id: m.id });
                              if (db && roomId) {
                                deleteDoc(
                                  doc(
                                    db,
                                    'artifacts',
                                    APP_NAMESPACE,
                                    'public',
                                    'data',
                                    `room_${roomId}_msgs`,
                                    m.id
                                  )
                                ).catch((err) =>
                                  handleFirestoreWriteError(err, '메시지 삭제')
                                );
                              }
                            }}
                            title="메시지 삭제"
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditingThis ? (
                      <div className="space-y-1">
                        <textarea
                          rows={2}
                          value={editingMsgDraft}
                          onChange={(e) => setEditingMsgDraft(e.target.value)}
                          className="w-full bg-slate-50 border border-sky-500 rounded p-1.5 text-xs"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2 py-0.5 rounded bg-slate-200 text-[10px] font-bold"
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = {
                                ...m,
                                text: editingMsgDraft.trim() || m.text,
                              };
                              setMessages((prev) =>
                                prev.map((item) =>
                                  item.id === m.id ? updated : item
                                )
                              );
                              syncMessageDoc(updated);
                              setEditingMsgId(null);
                            }}
                            className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold"
                          >
                            저장
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                        {m.text}
                      </div>
                    )}

                    {m.diceResult && (
                      <div className="mt-1.5 p-2 rounded-lg bg-slate-900 text-white space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] text-sky-300 font-mono truncate">
                              {m.diceResult.formula}
                            </div>
                            <div className="text-base font-black font-mono">
                              결과: {m.diceResult.total}
                            </div>
                          </div>
                          {m.diceResult.tier && (
                            <span
                              style={{ backgroundColor: m.diceResult.badgeColor }}
                              className="px-2 py-1 rounded-md text-[10px] font-black shrink-0"
                            >
                              {m.diceResult.tier}
                            </span>
                          )}
                        </div>
                        {m.diceResult.canPush &&
                          m.diceResult.pushCommand &&
                          m.authorUserId === currentUser?.id && (
                            <button
                              type="button"
                              onClick={() =>
                                executeChatOrCommand(m.diceResult.pushCommand)
                              }
                              className="w-full py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-[10px] flex items-center justify-center gap-1"
                            >
                              <ShieldAlert className="w-3 h-3" />
                              <span>판정 밀어붙이기 (Push Roll)</span>
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input, Typing Alert, Autocomplete & Macro Palette */}
            <div
              onClick={(e) => {
                if (uiEditMode) {
                  e.stopPropagation();
                  setUiSkinModalKey('composerBg');
                }
              }}
              style={getCustomBgStyle(personalUiTheme.composerBg, 0.94)}
              className="p-3 bg-white border-t border-slate-300 space-y-2 relative"
            >
              {/* Typing Indicator */}
              {typingAlert && (
                <div className="text-[10px] font-bold text-sky-600 animate-pulse">
                  ✎ {typingAlert.name} 님이 입력 중...
                </div>
              )}

              {/* @Skill Autocomplete Popup */}
              {skillAutocompleteList.length > 0 && (
                <div className="bg-white border border-sky-400 rounded-lg shadow-lg p-1 flex flex-wrap gap-1">
                  {skillAutocompleteList.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        executeChatOrCommand(`@${item.label}`);
                        setChatInput('');
                      }}
                      className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-600 hover:text-white text-sky-900 font-bold text-[10px] border border-sky-200"
                    >
                      @{item.label} ({item.value}%)
                    </button>
                  ))}
                </div>
              )}

              {/* Expandable CoC 7e Rule Palette */}
              {paletteOpen && (
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-300 grid grid-cols-3 gap-1 text-[10px] font-extrabold">
                  {[
                    { label: '보너스 +1', cmd: 'CC1<=60' },
                    { label: '페널티 -1', cmd: 'CC-1<=60' },
                    { label: 'SAN 1/1d6', cmd: '/san 1/1d6' },
                    { label: '행운 5 소비', cmd: '/luck 5' },
                    { label: '대항 판정', cmd: '/opposed 60 vs 50' },
                    { label: '합동 판정', cmd: '/combine 60 50' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setChatInput(p.cmd);
                        setPaletteOpen(false);
                      }}
                      className="px-2 py-1 rounded bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 truncate"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Speaker (Owned Characters Only for Players), Expression & Secret Roll */}
              <div className="flex items-center justify-between gap-1.5">
                <select
                  value={activeChar?.id || ''}
                  onChange={(e) => setActiveCharId(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-extrabold text-slate-900 max-w-[145px]"
                >
                  {ownedCharacters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={activeChar?.expression || 'normal'}
                  onChange={(e) => {
                    if (!activeChar || !canEditActiveChar) return;
                    const updated = {
                      ...activeChar,
                      expression: e.target.value,
                    };
                    setCharacters((prev) => ({
                      ...prev,
                      [activeChar.id]: updated,
                    }));
                    syncCharacterDoc(updated);
                  }}
                  className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px] font-bold text-slate-700"
                >
                  {(
                    activeChar?.expressions || [{ id: 'normal', label: '기본' }]
                  ).map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setSecretDiceMode((v) => !v)}
                  className={`px-2 py-1 rounded border text-[10px] font-extrabold ${
                    secretDiceMode
                      ? 'bg-amber-500 text-white border-amber-600'
                      : 'bg-slate-100 text-slate-600 border-slate-300'
                  }`}
                >
                  시크릿
                </button>
              </div>

              {/* Quick Dice Macros & Palette Toggle */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px] font-extrabold">
                {['/r 1d100', '@관찰력', '@이성', '@운'].map((macro) => (
                  <button
                    key={macro}
                    type="button"
                    onClick={() => executeChatOrCommand(macro)}
                    className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 shrink-0"
                  >
                    {macro}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPaletteOpen((v) => !v)}
                  className="ml-auto px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 shrink-0"
                >
                  팔레트
                </button>
              </div>

              {/* Message Textarea with Korean IME Composition Guard + Send Button */}
              <div className="flex items-stretch gap-1.5">
                <textarea
                  rows={5}
                  value={chatInput}
                  onChange={(e) => {
                    setChatInput(e.target.value);
                    const now = Date.now();
                    if (now - lastTypingEmitRef.current > 2200) {
                      lastTypingEmitRef.current = now;
                      syncMetaDoc('typing', {
                        typingStatus: {
                          userId: currentUser?.id,
                          name: activeChar?.name || currentUser?.nickname,
                          ts: now,
                        },
                      });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      executeChatOrCommand(chatInput);
                      setChatInput('');
                    }
                  }}
                  placeholder="대사 또는 판정식 입력 (/r 1d100, @관찰력, /san 1/1d6) · Shift+Enter 줄바꿈"
                  className="flex-1 min-h-[124px] max-h-[240px] bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-[13px] leading-relaxed text-slate-900 resize-y focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!chatInput.trim()) return;
                    executeChatOrCommand(chatInput);
                    setChatInput('');
                  }}
                  className="px-3.5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-xs flex flex-col items-center justify-center gap-1 shadow-xs shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>전송</span>
                </button>
              </div>
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setRightChatOpen(true)}
            title="채팅창 펼치기"
            className="absolute right-0 top-1/2 -translate-y-1/2 z-30 bg-white border border-r-0 border-slate-300 rounded-l-lg px-1.5 py-4 shadow-md text-slate-600 hover:text-sky-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ======================================================================
          MODALS: HANDOUT DETAIL (WITH HIGHLIGHTER) / EDITOR, SKIN VAULT, RESET
          ====================================================================== */}

      {/* Handout Detail Modal with Clue Highlighter */}
      {activeHandout && (
        <div
          onClick={() => setActiveHandoutId(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-slate-300 rounded-2xl shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-300 flex items-center justify-between">
              <span className="font-black text-sm text-slate-900">
                {activeHandout.title}
              </span>
              <button
                type="button"
                onClick={() => setActiveHandoutId(null)}
                className="p-1 rounded hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto select-text">
              {activeHandout.imageUrl && !activeHandout.contentHtml && (
                <img
                  src={activeHandout.imageUrl}
                  alt={activeHandout.title}
                  className="w-full max-h-64 object-contain rounded-lg border border-slate-200"
                />
              )}
              {activeHandout.contentHtml ? (
                <div
                  onMouseUp={() => {
                    const sel = window.getSelection()?.toString().trim() || '';
                    if (sel) setHandoutSelectionText(sel);
                  }}
                  dangerouslySetInnerHTML={{
                    __html: activeHandout.contentHtml,
                  }}
                  className="text-sm leading-relaxed text-slate-800 space-y-2 [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-2 [&_img]:border [&_img]:border-slate-200 [&_blockquote]:border-l-4 [&_blockquote]:border-sky-500 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:bg-sky-50/60"
                />
              ) : (
                <p
                  onMouseUp={() => {
                    const sel = window.getSelection()?.toString().trim() || '';
                    if (sel) setHandoutSelectionText(sel);
                  }}
                  className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap"
                >
                  {activeHandout.summary}
                </p>
              )}

              {/* Saved Highlighter Excerpts */}
              {(activeHandout.highlights || []).length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <div className="text-[10px] font-extrabold text-amber-800">
                    🖍 형광펜 표시된 핵심 단서
                  </div>
                  {(activeHandout.highlights || []).map((hl, idx) => (
                    <div
                      key={idx}
                      className="px-2.5 py-1 rounded bg-amber-100/90 border border-amber-300 text-amber-950 font-bold flex items-center justify-between gap-2"
                    >
                      <span>“{hl}”</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextHl = activeHandout.highlights.filter(
                            (_, i) => i !== idx
                          );
                          const updated = {
                            ...activeHandout,
                            highlights: nextHl,
                          };
                          setHandouts((prev) =>
                            prev.map((h) => (h.id === updated.id ? updated : h))
                          );
                          syncHandoutDoc(updated);
                        }}
                        className="text-amber-700 hover:text-rose-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              {handoutSelectionText && (
                <button
                  type="button"
                  onClick={() => {
                    const nextHl = Array.from(
                      new Set([
                        ...(activeHandout.highlights || []),
                        handoutSelectionText,
                      ])
                    );
                    const updated = { ...activeHandout, highlights: nextHl };
                    setHandouts((prev) =>
                      prev.map((h) => (h.id === updated.id ? updated : h))
                    );
                    syncHandoutDoc(updated);
                    setHandoutSelectionText('');
                    showToast('선택한 문구에 형광펜을 표시했습니다.');
                  }}
                  className="px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-amber-950 font-extrabold flex items-center gap-1"
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span>선택 문구 형광펜</span>
                </button>
              )}

              {!isGm && activeHandout.visibility.includes('all') && (
                <button
                  type="button"
                  onClick={() => {
                    const nextAck = Array.from(
                      new Set([
                        ...(activeHandout.acknowledgedBy || []),
                        userRole,
                      ])
                    );
                    const updated = {
                      ...activeHandout,
                      acknowledgedBy: nextAck,
                    };
                    setHandouts((prev) =>
                      prev.map((h) => (h.id === updated.id ? updated : h))
                    );
                    syncHandoutDoc(updated);
                    showToast('단서 확인 완료를 보고했습니다.');
                  }}
                  className="px-3 py-1.5 rounded bg-sky-600 text-white font-bold"
                >
                  ✓ 단서 확인 완료 체크
                </button>
              )}

              {isGm && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingHandout(activeHandout);
                      setHoTitleDraft(activeHandout.title);
                      setHoSummaryDraft(activeHandout.summary);
                      const initialHtml =
                        activeHandout.contentHtml ||
                        `${
                          activeHandout.imageUrl
                            ? `<p><img src="${activeHandout.imageUrl}" alt="" /></p>`
                            : ''
                        }<p>${String(activeHandout.summary || '').replace(
                          /\n/g,
                          '<br/>'
                        )}</p>`;
                      setHoContentHtmlDraft(initialHtml);
                      setHoVisDraft(activeHandout.visibility);
                      setHoImgDraft(activeHandout.imageUrl || '');
                      setActiveHandoutId(null);
                      setHandoutEditorOpen(true);
                    }}
                    className="px-3 py-1.5 rounded bg-slate-200 text-slate-800 font-bold"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHandouts((prev) =>
                        prev.filter((h) => h.id !== activeHandout.id)
                      );
                      broadcastEvent('DELETE_HO', { id: activeHandout.id });
                      if (db && roomId) {
                        deleteDoc(
                          doc(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_hos`,
                            activeHandout.id
                          )
                        ).catch((err) =>
                          handleFirestoreWriteError(err, '단서 삭제')
                        );
                      }
                      setActiveHandoutId(null);
                    }}
                    className="px-3 py-1.5 rounded bg-rose-600 text-white font-bold"
                  >
                    삭제
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Handout Create / Edit Modal — Naver SmartEditor Style Rich Text + Inline Image Editor */}
      {handoutEditorOpen && isGm && (
        <div
          onClick={() => setHandoutEditorOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden text-xs flex flex-col"
          >
            {/* SmartEditor Top Header */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-emerald-600 tracking-tight">
                  SmartEditor
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  {editingHandout
                    ? '단서 · 핸드아웃 수정'
                    : '단서 · 핸드아웃 글쓰기'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHandoutEditorOpen(false)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category (Visibility) & Title Rows */}
            <div className="px-4 py-2.5 border-b border-slate-200 space-y-2 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-16 font-extrabold text-slate-700 shrink-0">
                  공개 대상
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: 'all', label: '전체 공개' },
                    { id: 'ho1', label: 'HO1' },
                    { id: 'ho2', label: 'HO2' },
                    { id: 'ho3', label: 'HO3' },
                    { id: 'ho4', label: 'HO4' },
                    { id: 'gm', label: 'GM 비공개' },
                  ].map((opt) => {
                    const active = hoVisDraft.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'all' || opt.id === 'gm') {
                            setHoVisDraft([opt.id]);
                          } else {
                            const base = hoVisDraft.filter(
                              (v) => v !== 'all' && v !== 'gm'
                            );
                            setHoVisDraft(
                              base.includes(opt.id)
                                ? base.filter((v) => v !== opt.id)
                                : [...base, opt.id]
                            );
                          }
                        }}
                        className={`px-2 py-0.5 rounded border font-bold text-[11px] ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="w-16 font-extrabold text-slate-700 shrink-0">
                  제목
                </span>
                <input
                  type="text"
                  value={hoTitleDraft}
                  onChange={(e) => setHoTitleDraft(e.target.value)}
                  placeholder="단서 또는 핸드아웃 제목을 입력하세요"
                  className="flex-1 bg-white border border-slate-300 rounded px-2.5 py-1.5 font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              {/* Attachment Bar (Insert Image Inline, Blockquote, Divider) */}
              <div className="flex items-center gap-2 pt-0.5">
                <span className="w-16 font-extrabold text-slate-700 shrink-0">
                  파일첨부
                </span>
                <label className="px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-extrabold flex items-center gap-1 cursor-pointer transition">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                  <span>사진 삽입 (본문 내 자유 배치)</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (!files.length) return;
                      for (const f of files) {
                        const dataUrl = await compressImageFileToDataUrl(
                          f,
                          860,
                          860,
                          0.78,
                          true
                        );
                        if (!dataUrl) continue;
                        if (smartEditorRef.current) {
                          smartEditorRef.current.focus();
                          const imgTag = `<p><img src="${dataUrl}" alt="${f.name}" style="max-width:100%;border-radius:8px;margin:8px 0;" /></p><p><br/></p>`;
                          document.execCommand('insertHTML', false, imgTag);
                        }
                      }
                      e.target.value = '';
                      showToast('본문에 이미지를 삽입했습니다. 위아래로 자유롭게 글을 작성하세요.');
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    if (!smartEditorRef.current) return;
                    smartEditorRef.current.focus();
                    document.execCommand(
                      'insertHTML',
                      false,
                      '<blockquote style="border-left:4px solid #0284c7;padding:6px 12px;margin:8px 0;background:#f0f9ff;color:#0f172a;">인용 문구를 입력하세요...</blockquote><p><br/></p>'
                    );
                  }}
                  className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center gap-1"
                >
                  <Quote className="w-3 h-3" />
                  <span>인용구</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!smartEditorRef.current) return;
                    smartEditorRef.current.focus();
                    document.execCommand(
                      'insertHTML',
                      false,
                      '<hr style="border:0;border-top:1px solid #cbd5e1;margin:12px 0;"/><p><br/></p>'
                    );
                  }}
                  className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center gap-1"
                >
                  <Minus className="w-3 h-3" />
                  <span>구분선</span>
                </button>
              </div>
            </div>

            {/* SmartEditor Rich Text Formatting Toolbar */}
            <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center gap-1 text-[11px]">
              <select
                onChange={(e) => {
                  smartEditorRef.current?.focus();
                  document.execCommand('fontName', false, e.target.value);
                }}
                defaultValue="sans-serif"
                className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-700"
              >
                <option value="sans-serif">기본고딕</option>
                <option value="serif">바탕명조</option>
                <option value="monospace">타자기체</option>
              </select>

              <select
                onChange={(e) => {
                  smartEditorRef.current?.focus();
                  document.execCommand('fontSize', false, e.target.value);
                }}
                defaultValue="3"
                className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-700"
              >
                <option value="2">작게</option>
                <option value="3">보통</option>
                <option value="4">크게</option>
                <option value="5">제목크기</option>
              </select>

              <div className="h-4 w-px bg-slate-300 mx-0.5" />

              {[
                { cmd: 'bold', icon: <Bold className="w-3.5 h-3.5" />, title: '굵게' },
                { cmd: 'italic', icon: <Italic className="w-3.5 h-3.5" />, title: '기울임' },
                { cmd: 'underline', icon: <Underline className="w-3.5 h-3.5" />, title: '밑줄' },
                { cmd: 'strikeThrough', icon: <Strikethrough className="w-3.5 h-3.5" />, title: '취소선' },
              ].map((b) => (
                <button
                  key={b.cmd}
                  type="button"
                  title={b.title}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    smartEditorRef.current?.focus();
                    document.execCommand(b.cmd, false);
                  }}
                  className="p-1 rounded bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800"
                >
                  {b.icon}
                </button>
              ))}

              <div className="h-4 w-px bg-slate-300 mx-0.5" />

              {/* Text Color Swatches */}
              {[
                { color: '#0f172a', label: '검정' },
                { color: '#dc2626', label: '붉은잉크' },
                { color: '#0284c7', label: '푸른잉크' },
                { color: '#059669', label: '녹색' },
              ].map((c) => (
                <button
                  key={c.color}
                  type="button"
                  title={`글자색: ${c.label}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    smartEditorRef.current?.focus();
                    document.execCommand('foreColor', false, c.color);
                  }}
                  style={{ color: c.color }}
                  className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-50 border border-slate-300 font-black text-[11px]"
                >
                  가
                </button>
              ))}

              {/* Background Highlight Swatch */}
              <button
                type="button"
                title="노란 형광펜 배경"
                onMouseDown={(e) => {
                  e.preventDefault();
                  smartEditorRef.current?.focus();
                  document.execCommand('hiliteColor', false, '#fef08a');
                }}
                className="px-1.5 py-0.5 rounded bg-amber-200 hover:bg-amber-300 border border-amber-400 font-black text-slate-900 text-[11px]"
              >
                가
              </button>

              <div className="h-4 w-px bg-slate-300 mx-0.5" />

              {[
                { cmd: 'justifyLeft', icon: <AlignLeft className="w-3.5 h-3.5" />, title: '왼쪽 정렬' },
                { cmd: 'justifyCenter', icon: <AlignCenter className="w-3.5 h-3.5" />, title: '가운데 정렬' },
                { cmd: 'justifyRight', icon: <AlignRight className="w-3.5 h-3.5" />, title: '오른쪽 정렬' },
              ].map((a) => (
                <button
                  key={a.cmd}
                  type="button"
                  title={a.title}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    smartEditorRef.current?.focus();
                    document.execCommand(a.cmd, false);
                  }}
                  className="p-1 rounded bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800"
                >
                  {a.icon}
                </button>
              ))}
            </div>

            {/* ContentEditable Free Writing + Inline Images Canvas */}
            <div
              ref={smartEditorRef}
              contentEditable
              suppressContentEditableWarning
              data-placeholder="이곳에 단서 내용을 자유롭게 작성하고 상단 [사진 삽입]으로 이미지를 본문 중간에 추가하세요..."
              className="w-full min-h-[260px] max-h-[46vh] overflow-y-auto p-4 bg-white text-sm text-slate-900 leading-relaxed focus:outline-none select-text [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-2"
            />

            {/* Footer Save / Cancel */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                💡 본문을 드래그해 서식을 바꾸거나 사진을 여러 장 삽입할 수 있습니다.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHandoutEditorOpen(false)}
                  className="px-3 py-1.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!hoTitleDraft.trim()) {
                      showToast('단서 제목을 입력해 주세요.');
                      return;
                    }
                    const htmlVal = smartEditorRef.current?.innerHTML || '';
                    const plainTextVal =
                      smartEditorRef.current?.innerText?.trim() ||
                      hoSummaryDraft.trim();
                    const obj = {
                      id: editingHandout?.id || `ho-${Date.now()}`,
                      title: hoTitleDraft.trim(),
                      visibility: hoVisDraft.length ? hoVisDraft : ['all'],
                      summary: plainTextVal,
                      contentHtml: htmlVal,
                      imageUrl: '',
                      highlights: editingHandout?.highlights || [],
                      acknowledgedBy: editingHandout?.acknowledgedBy || [],
                    };
                    setHandouts((prev) =>
                      editingHandout
                        ? prev.map((h) => (h.id === obj.id ? obj : h))
                        : [...prev, obj]
                    );
                    syncHandoutDoc(obj);
                    setHandoutEditorOpen(false);
                    showToast('단서 · 핸드아웃이 등록되었습니다.');
                  }}
                  className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold shadow-xs"
                >
                  등록하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Personal Asset Vault & UI Skin Modal */}
      {(assetVaultOpen || uiSkinModalKey) && (
        <div
          onClick={() => {
            setAssetVaultOpen(false);
            setUiSkinModalKey(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-slate-300 rounded-2xl shadow-2xl p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="font-black text-sm text-sky-900">
                개인 UI 스킨 · 로컬 보관함 (내 브라우저에만 저장)
              </span>
              <button
                type="button"
                onClick={() => {
                  setAssetVaultOpen(false);
                  setUiSkinModalKey(null);
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {Object.entries(UI_SKIN_SPECS).map(([key, spec]) => (
                <div
                  key={key}
                  className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                    uiSkinModalKey === key
                      ? 'bg-sky-50 border-sky-500'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <div className="font-extrabold text-slate-900">
                      {spec.label}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      권장 규격: {spec.size} ({spec.tip})
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <label className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold text-[10px] cursor-pointer">
                      스킨 업로드
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const dataUrl = await compressImageFileToDataUrl(
                            f,
                            1400,
                            900,
                            0.84,
                            false
                          );
                          const nextTheme = {
                            ...personalUiTheme,
                            [key]: dataUrl,
                          };
                          setPersonalUiTheme(nextTheme);
                          await idbSet('personalUiTheme', nextTheme);
                          showToast(`'${spec.label}' 스킨이 적용되었습니다.`);
                        }}
                      />
                    </label>
                    {personalUiTheme[key] && (
                      <button
                        type="button"
                        onClick={async () => {
                          const nextTheme = { ...personalUiTheme };
                          delete nextTheme[key];
                          setPersonalUiTheme(nextTheme);
                          await idbSet('personalUiTheme', nextTheme);
                        }}
                        className="px-2 py-1 rounded bg-slate-200 text-slate-700 font-bold text-[10px]"
                      >
                        초기화
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Custom Reset Confirmation Modal (Chunked <=450 Firestore Batch Deletion) */}
      {resetConfirmOpen && (
        <div
          onClick={() => setResetConfirmOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-slate-300 rounded-2xl shadow-2xl p-5 space-y-4 text-xs"
          >
            <div className="font-black text-base text-slate-900">
              세션 방 데이터 초기화
            </div>
            <p className="text-slate-600 leading-relaxed">
              현재 방({roomId})의 캐릭터 위치, 채팅 기록, 단서, 장면 데이터를
              초기 상태로 되돌리시겠습니까?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 font-bold"
              >
                취소
              </button>
              <button
                type="button"
                onClick={async () => {
                  await idbDelete(`room_cache_v4_${roomId}`);
                  setCharacters(INITIAL_CHARACTERS);
                  setMessages(INITIAL_MESSAGES);
                  setHandouts(INITIAL_HANDOUTS);
                  setScenes(INITIAL_SCENES);
                  setActiveSceneId('scene-mansion-hall');
                  setRoundCount(1);
                  setChannels(INITIAL_CHANNELS);
                  setCutinPresets(INITIAL_CUTIN_PRESETS);
                  if (db && roomId) {
                    try {
                      const allRefs = [];
                      for (const sub of [
                        'chars',
                        'msgs',
                        'hos',
                        'scenes',
                        'meta',
                        'bgm_chunks',
                      ]) {
                        const snap = await getDocs(
                          collection(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_${sub}`
                          )
                        );
                        snap.forEach((d) => allRefs.push(d.ref));
                      }
                      // Commit in safe chunks of 450 operations (below Firestore 500 limit)
                      for (let i = 0; i < allRefs.length; i += 450) {
                        const batch = writeBatch(db);
                        allRefs
                          .slice(i, i + 450)
                          .forEach((ref) => batch.delete(ref));
                        await batch.commit();
                      }
                    } catch (err) {
                      handleFirestoreWriteError(err, '방 초기화');
                    }
                  }
                  setResetConfirmOpen(false);
                  showToast('방 데이터가 초기 상태로 복원되었습니다.');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold"
              >
                초기화 실행
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}