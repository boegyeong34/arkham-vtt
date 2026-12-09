import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Users,
  Shield,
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
  Play,
  Pause,
  Square,
  SkipForward,
  SkipBack,
  RefreshCw,
  FileText,
  Image,
  Music,
  Bell,
  Sparkles,
  Crosshair,
  Ruler,
  Grid,
  Layers,
  MessageSquare,
  BookOpen,
  Sliders,
  Download,
  Upload,
  X,
  Check,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Search,
  Palette,
  Compass,
  Clock,
  AlertCircle,
  Wifi,
  WifiOff,
  RotateCcw,
  Repeat,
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

const APP_NAMESPACE = 'arkham-vtt-coc7e-v3';

/* ============================================================================
   IMAGE COMPRESSION HELPER
   ============================================================================ */
function compressImageFileToDataUrl(
  file,
  maxWidth = 900,
  maxHeight = 1200,
  quality = 0.84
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
        const isPng = file.type === 'image/png';
        resolve(
          isPng
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', quality)
        );
      };
      img.onerror = () => resolve(String(reader.result || ''));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
   WEB AUDIO NOTIFICATION CHIME ("띠롱~") & REAL-TIME SYNCED SOUND EFFECTS
   ============================================================================ */
function playChatNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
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

    // 맑은 2음계 차임벨 ("띠-롱~")
    playTone(1046.5, 0, 0.22, 0.14);
    playTone(1318.5, 0.11, 0.42, 0.16);
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // Ignore
      }
    }, 700);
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
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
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
      // bell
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
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // Ignore
      }
    }, 1800);
  } catch {
    // Ignore audio context restriction
  }
}

/* ============================================================================
   PERSONAL INDEXED-DB ASSET VAULT (ISOLATED PER ACCOUNT, NEVER SHARED)
   ============================================================================ */
const IDB_NAME = 'arkham_vtt_personal_vault_v1';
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
  if (!dbInst) return;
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

/* ============================================================================
   LOCAL STORAGE ROOM CACHE (PRESERVES PROGRESS ACROSS F5 REFRESH)
   ============================================================================ */
function getRoomCacheKey(roomId) {
  return `arkham_room_cache_v3_${roomId || 'arkham-mansion-01'}`;
}

function loadRoomCache(roomId) {
  try {
    const raw = localStorage.getItem(getRoomCacheKey(roomId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveRoomCache(roomId, payload) {
  try {
    localStorage.setItem(getRoomCacheKey(roomId), JSON.stringify(payload));
  } catch {
    // Ignore quota exceeded
  }
}

/* ============================================================================
   INITIAL SEED DATA & SPECS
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
    x: 420,
    y: 230,
    hp: 10,
    maxHp: 10,
    mp: 10,
    maxMp: 10,
    san: 99,
    maxSan: 99,
    luck: 50,
    dex: 50,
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
    name: '아서 펜들턴 (사립탐정)',
    occupation: '사립탐정',
    color: '#2563eb',
    x: 510,
    y: 290,
    hp: 11,
    maxHp: 12,
    mp: 12,
    maxMp: 12,
    san: 58,
    maxSan: 99,
    luck: 65,
    dex: 70,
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
    name: '엘레나 보몬트 (외과의)',
    occupation: '외과의사',
    color: '#0d9488',
    x: 620,
    y: 250,
    hp: 10,
    maxHp: 11,
    mp: 14,
    maxMp: 14,
    san: 64,
    maxSan: 99,
    luck: 55,
    dex: 65,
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
};

const INITIAL_MESSAGES = [
  {
    id: 'msg-init-1',
    seq: 1,
    channelId: 'main',
    senderId: 'char-gm',
    senderName: 'SYSTEM // ARCHIVE',
    senderColor: '#0284c7',
    text: '코버스 저택 수사 세션이 시작되었습니다. 좌측 [단서 · 핸드아웃 보관함]에서 공개 단서와 비밀 HO를 확인하세요.',
    time: '18:00',
    isSecret: false,
  },
  {
    id: 'msg-init-2',
    seq: 2,
    channelId: 'main',
    senderId: 'char-ho1',
    senderName: '아서 펜들턴 (사립탐정)',
    senderColor: '#2563eb',
    text: '벽난로 위의 낡은 신문 스크랩과 검시 소견서를 대조해 볼 필요가 있겠군.',
    time: '18:01',
    isSecret: false,
  },
];

const INITIAL_HANDOUTS = [
  {
    id: 'ho-public-1',
    title: '1924년 아컴 애드버타이저 신문 스크랩',
    visibility: ['all'],
    summary:
      '코버스 저택의 이전 소유주였던 앨리스터 경이 지하 서재에서 실종되었다는 1924년 10월 기사 조각입니다. 기사 여백에는 붉은 잉크로 "거울 뒤의 방을 열지 말 것"이라 적혀 있습니다.',
    imageUrl: '',
    acknowledgedBy: ['ho1'],
  },
  {
    id: 'ho-secret-1',
    title: '[비밀 HO 1] 의뢰인의 은밀한 편지',
    visibility: ['ho1'],
    summary:
      '당신은 실종된 앨리스터 경의 후손으로부터 비밀리에 고용되었습니다. 다른 탐사자들에게 들키지 않고 지하 제단의 "붉은 왁스 석판"을 먼저 확보해야 합니다.',
    imageUrl: '',
    acknowledgedBy: [],
  },
  {
    id: 'ho-secret-2',
    title: '[비밀 HO 2] 성모 병원의 비공개 검시 소견서',
    visibility: ['ho2'],
    summary:
      '저택 정원사 시신의 동공에는 기이한 육각형 결정체가 남아 있었습니다. 당신은 이 증상이 3년 전 실종된 당신의 은사와 동일하다는 사실을 알고 있습니다.',
    imageUrl: '',
    acknowledgedBy: [],
  },
];

const INITIAL_SCENES = [
  {
    id: 'scene-mansion-hall',
    name: '코버스 저택 1층 응접실',
    tint: '#e9eef5',
    bgBlur: 4,
    bgImageUrl: '',
    fgImageUrl: '',
  },
  {
    id: 'scene-underground-altar',
    name: '지하 예배당 · 붉은 거울의 방',
    tint: '#dbeafe',
    bgBlur: 7,
    bgImageUrl: '',
    fgImageUrl: '',
  },
];

const INITIAL_CHANNELS = [
  { id: 'main', label: '메인 (RP/판정)', allowedSeats: ['all'] },
  { id: 'ooc', label: '잡담 (OOC)', allowedSeats: ['all'] },
  { id: 'secret-ho1', label: '비밀(HO1)', allowedSeats: ['gm', 'ho1'] },
  { id: 'secret-ho2', label: '비밀(HO2)', allowedSeats: ['gm', 'ho2'] },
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
    id: 'ci-san',
    title: 'SANITY CHECK // 이성 판정',
    subtitle: '설명할 수 없는 공포가 의식을 잠식합니다.',
    keyword: '이성',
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
    audioDataUrl: '',
  },
  {
    id: 'bgm-2',
    title: 'Cursed Mansion Piano & Strings',
    videoId: '4xDzrJKXOOY',
    audioDataUrl: '',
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
   COC 7E DICE & COMMAND PARSER
   ============================================================================ */
function evaluateCoc7eThreshold(roll, target) {
  if (roll === 1 || (target >= 50 && roll <= 5 && roll === 1)) {
    return { tier: '대성공 (Critical)', success: true, badgeColor: '#0284c7' };
  }
  const fumbleLimit = target < 50 ? 96 : 100;
  if (roll >= fumbleLimit) {
    return { tier: '대실패 (Fumble)', success: false, badgeColor: '#dc2626' };
  }
  if (roll <= Math.floor(target / 5)) {
    return { tier: '극단적 성공 (Extreme)', success: true, badgeColor: '#2563eb' };
  }
  if (roll <= Math.floor(target / 2)) {
    return { tier: '어려운 성공 (Hard)', success: true, badgeColor: '#0d9488' };
  }
  if (roll <= target) {
    return { tier: '보통 성공 (Regular)', success: true, badgeColor: '#16a34a' };
  }
  return { tier: '실패 (Failure)', success: false, badgeColor: '#64748b' };
}

function parseAndRollChatCommand(rawInput, activeChar) {
  const trimmed = rawInput.trim();
  if (!trimmed) return { isDice: false };

  // Check @SkillName or @StatName (e.g., "@관찰력", "@이성", "@운")
  const skillMatch = trimmed.match(/^@([^\s]+)(?:\s+(.*))?$/);
  if (skillMatch && activeChar) {
    const queryName = skillMatch[1].trim();
    const extraNote = skillMatch[2] ? ` (${skillMatch[2]})` : '';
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
      const roll = Math.floor(Math.random() * 100) + 1;
      const evalRes = evaluateCoc7eThreshold(roll, targetVal);
      return {
        isDice: true,
        diceResult: {
          formula: `1d100 <= ${targetVal} [${label}]${extraNote}`,
          total: roll,
          target: targetVal,
          tier: evalRes.tier,
          success: evalRes.success,
          badgeColor: evalRes.badgeColor,
          dieSides: 100,
        },
      };
    }
  }

  // Check /r XdY<=T or XdY+Z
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
    if (targetVal !== null) {
      const ev = evaluateCoc7eThreshold(sum, targetVal);
      tier = ev.tier;
      success = ev.success;
      badgeColor = ev.badgeColor;
    }

    return {
      isDice: true,
      diceResult: {
        formula: `${count}d${sides}${modSign ? `${modSign}${modVal}` : ''}${
          targetVal !== null ? ` <= ${targetVal}` : ''
        }${labelNote} (${rolls.join(', ')})`,
        total: sum,
        target: targetVal,
        tier,
        success,
        badgeColor,
        dieSides: sides,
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

/* ============================================================================
   AUTO-CLAMPING FLOATING WINDOW COMPONENT (NEVER CLIPS OFF SCREEN)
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
   MAIN APPLICATION COMPONENT
   ============================================================================ */
export default function App() {
  // Authentication & Room Identity
  const [currentUser, setCurrentUser] = useState(null);
  const [roomIdInput, setRoomIdInput] = useState('arkham-mansion-01');
  const [selectedSeat, setSelectedSeat] = useState('gm');
  const [gmCodeInput, setGmCodeInput] = useState('keeper7');
  const [nicknameInput, setNicknameInput] = useState('');
  const [authError, setAuthError] = useState('');

  const roomId = currentUser?.roomId || 'arkham-mansion-01';
  const userRole = currentUser?.role || 'ho1';
  const isGm = userRole === 'gm';

  const initialRoomCache = useMemo(() => loadRoomCache(roomId), [roomId]);

  // Firebase Auth & Sync Telemetry
  const [, setFirebaseUser] = useState(null);
  const [firestoreSyncStatus, setFirestoreSyncStatus] = useState(
    hasFirebaseConfig ? 'connecting' : 'local'
  );
  const [firestoreErrorMsg, setFirestoreErrorMsg] = useState('');
  const [syncRetryTick, setSyncRetryTick] = useState(0);

  // Room Metadata & Editable Title
  const [roomTitle, setRoomTitle] = useState(
    () =>
      initialRoomCache?.roomTitle ||
      '코버스 저택의 붉은 거울 // ARCHIVE-07'
  );
  const [editingRoomTitle, setEditingRoomTitle] = useState(false);
  const [roomTitleDraft, setRoomTitleDraft] = useState('');
  const [gmPasscode, setGmPasscode] = useState('keeper7');
  const [loggedInSeats, setLoggedInSeats] = useState({});

  // Core Shared Session State
  const [characters, setCharacters] = useState(
    () => initialRoomCache?.characters || INITIAL_CHARACTERS
  );
  const [messages, setMessages] = useState(
    () => initialRoomCache?.messages || INITIAL_MESSAGES
  );
  const [chatSoundEnabled, setChatSoundEnabled] = useState(true);
  const seenMessageIdsRef = useRef(
    new Set((initialRoomCache?.messages || INITIAL_MESSAGES).map((m) => m.id))
  );
  const lastPlayedSfxIdRef = useRef(null);

  const [handouts, setHandouts] = useState(
    () => initialRoomCache?.handouts || INITIAL_HANDOUTS
  );
  const [scenes, setScenes] = useState(
    () => initialRoomCache?.scenes || INITIAL_SCENES
  );
  const [activeSceneId, setActiveSceneId] = useState(
    () => initialRoomCache?.activeSceneId || 'scene-mansion-hall'
  );
  const [roundCount, setRoundCount] = useState(
    () => initialRoomCache?.roundCount || 1
  );
  const [channels, setChannels] = useState(
    () => initialRoomCache?.channels || INITIAL_CHANNELS
  );
  const [activeChannelId, setActiveChannelId] = useState('main');

  // Active Character & Sheet Window State
  const [activeCharId, setActiveCharId] = useState('char-ho1');
  const [sheetWindowOpen, setSheetWindowOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState('stats'); // 'stats' | 'standing' | 'import'
  const [newExprLabel, setNewExprLabel] = useState('');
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

  // Board Camera, Tools, Pings, Ruler
  const [boardZoom, setBoardZoom] = useState(1);
  const [boardPan, setBoardPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [activeTool, setActiveTool] = useState('select'); // 'select' | 'ping' | 'ruler'
  const [mapPings, setMapPings] = useState([]);
  const [rulerLine, setRulerLine] = useState(null);
  const [selectedTokenId, setSelectedTokenId] = useState(null);
  const [draggingTokenId, setDraggingTokenId] = useState(null);
  const lastDragSyncTsRef = useRef(0);

  // Handouts State
  const [handoutFilter, setHandoutFilter] = useState('all');
  const [activeHandoutId, setActiveHandoutId] = useState(null);
  const [handoutEditorOpen, setHandoutEditorOpen] = useState(false);
  const [editingHandout, setEditingHandout] = useState(null);
  const [hoTitleDraft, setHoTitleDraft] = useState('');
  const [hoSummaryDraft, setHoSummaryDraft] = useState('');
  const [hoVisDraft, setHoVisDraft] = useState(['all']);
  const [hoImgDraft, setHoImgDraft] = useState('');

  // Chat Input & Autocomplete
  const [chatInput, setChatInput] = useState('');
  const [secretDiceMode, setSecretDiceMode] = useState(false);
  const [addChannelOpen, setAddChannelOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState('whisper');
  const [newChannelTargets, setNewChannelTargets] = useState(['ho1']);
  const chatEndRef = useRef(null);

  // Speaker Dialogue & Cut-in Overlays
  const [speakerCutin, setSpeakerCutin] = useState({
    id: 'sp-init',
    charId: 'char-ho1',
    charName: '아서 펜들턴 (사립탐정)',
    color: '#2563eb',
    expression: 'normal',
    showStanding: true,
    text: '벽난로 위의 낡은 신문 스크랩과 검시 소견서를 대조해 볼 필요가 있겠군.',
  });
  const lastSyncedCutinIdRef = useRef('sp-init');
  const [cutinPresets, setCutinPresets] = useState(
    () => initialRoomCache?.cutinPresets || INITIAL_CUTIN_PRESETS
  );
  const [cutinWindowOpen, setCutinWindowOpen] = useState(false);
  const [activeCutinBanner, setActiveCutinBanner] = useState(null);
  const cutinBannerTimerRef = useRef(null);
  const [newCutinTitle, setNewCutinTitle] = useState('');
  const [newCutinSub, setNewCutinSub] = useState('');
  const [newCutinKeyword, setNewCutinKeyword] = useState('');
  const [newCutinLayout, setNewCutinLayout] = useState('banner');
  const [newCutinColor, setNewCutinColor] = useState('#0284c7');
  const [newCutinImg, setNewCutinImg] = useState('');

  // 3D Wireframe Dice Banner
  const [diceRollBanner, setDiceRollBanner] = useState(null);
  const diceBannerTimerRef = useRef(null);

  // Star Rail Style Turn Tracker State
  const [turnTrackerOpen, setTurnTrackerOpen] = useState(false);
  const [turnTrackerActive, setTurnTrackerActive] = useState(
    () => initialRoomCache?.turnTrackerActive ?? false
  );
  const [turnEntries, setTurnEntries] = useState(
    () =>
      initialRoomCache?.turnEntries || [
        { id: 'turn-ho1', charId: 'char-ho1', name: '아서 펜들턴', dex: 70, isEnemy: false },
        { id: 'turn-ho2', charId: 'char-ho2', name: '엘레나 보몬트', dex: 65, isEnemy: false },
        { id: 'turn-gm', charId: 'char-gm', name: '저택의 그림자', dex: 55, isEnemy: true },
      ]
  );
  const [turnPortraits, setTurnPortraits] = useState(
    () => initialRoomCache?.turnPortraits || {}
  );
  const [activeTurnCharId, setActiveTurnCharId] = useState(
    () => initialRoomCache?.activeTurnCharId || 'turn-ho1'
  );
  const [newTurnName, setNewTurnName] = useState('');
  const [newTurnDex, setNewTurnDex] = useState(50);

  // Scenes Manager Window (GM Only)
  const [scenesWindowOpen, setScenesWindowOpen] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');

  // Log Viewer Window
  const [logViewerOpen, setLogViewerOpen] = useState(false);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logChannelFilter, setLogChannelFilter] = useState('all');
  const [importedLogs] = useState(null);

  // BGM Player State (YouTube + Local Synced Audio File + Synth Ambient)
  const [bgmPopoverOpen, setBgmPopoverOpen] = useState(false);
  const [bgmPlaylist, setBgmPlaylist] = useState(
    () => initialRoomCache?.bgmPlaylist || INITIAL_BGM_PLAYLIST
  );
  const [activeYoutubeId, setActiveYoutubeId] = useState('');
  const [activeYoutubeTitle, setActiveYoutubeTitle] = useState('');
  const [directAudioUrl, setDirectAudioUrl] = useState('');
  const [bgmLoop, setBgmLoop] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(55);
  const [bgmStartedAt, setBgmStartedAt] = useState(0);
  const [bgmSeekOffsetSec, setBgmSeekOffsetSec] = useState(0);
  const [bgmMiniVideoVisible, setBgmMiniVideoVisible] = useState(true);
  const [newYoutubeUrl, setNewYoutubeUrl] = useState('');
  const [newYoutubeTitle, setNewYoutubeTitle] = useState('');
  const [editingBgmTrackId, setEditingBgmTrackId] = useState(null);
  const [editingBgmTitleDraft, setEditingBgmTitleDraft] = useState('');
  const audioElemRef = useRef(null);
  const [synthBgmActive, setSynthBgmActive] = useState(false);
  const synthCtxRef = useRef(null);

  // GM Scenario Auto-Direction Controller State (4 Tabs: stream | sound | direct | memo)
  const [scenarioWindowOpen, setScenarioWindowOpen] = useState(false);
  const [scenarioTab, setScenarioTab] = useState('stream');
  const [scenarioDocUrl, setScenarioDocUrl] = useState('');
  const [scenarioText, setScenarioText] = useState(
    '코버스 저택의 육중한 참나무 문이 낮은 신음 소리를 내며 열립니다.\n[효과음: 문 열리는 소리]\n응접실 벽난로 위에는 1924년 날짜가 찍힌 빛바랜 신문 스크랩이 놓여 있습니다.\n달빛이 비치는 창가 근처에서 알 수 없는 금속성 공명음이 들려옵니다.'
  );
  const [scenarioSelectedText, setScenarioSelectedText] = useState('');
  const [scenarioSplitMode, setScenarioSplitMode] = useState('line');
  const [streamIntervalSec, setStreamIntervalSec] = useState(3);
  const [streamStatus, setStreamStatus] = useState('idle');
  const [streamQueue, setStreamQueue] = useState([]);
  const [streamIndex, setStreamIndex] = useState(0);
  const [sceneBgmMap, setSceneBgmMap] = useState(
    () => initialRoomCache?.sceneBgmMap || {}
  );
  const [autoSceneBgm, setAutoSceneBgm] = useState(true);
  const [gmSecretNotes, setGmSecretNotes] = useState(
    () =>
      initialRoomCache?.gmSecretNotes ||
      '[GM 비공개 메모]\n- 저택 지하 제단의 봉인은 붉은 왁스 석판과 검은 결정체가 모두 모여야 해제됩니다.\n- 2라운드 종료 시 복도 끝에서 낮은 발걸음 소리가 들립니다.'
  );
  const [gmChecklist, setGmChecklist] = useState(
    () =>
      initialRoomCache?.gmChecklist || [
        {
          id: 'chk-1',
          text: '응접실 벽난로 위 1924년 신문 스크랩 조사',
          done: false,
        },
        {
          id: 'chk-2',
          text: '비밀 HO1·HO2 단서 공유 여부 확인',
          done: false,
        },
        {
          id: 'chk-3',
          text: '지하 예배당 진입 전 이성 체크(SAN 1/1d6)',
          done: false,
        },
      ]
  );
  const [newChecklistItem, setNewChecklistItem] = useState('');

  // Custom Toast & Reset Confirmation Modal (No window.alert / window.confirm)
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3400);
  }, []);

  // Load Personal Vault on Mount
  useEffect(() => {
    (async () => {
      const savedStandings = await idbGet('personalStandings');
      if (savedStandings) setPersonalStandings(savedStandings);
      const savedTheme = await idbGet('personalUiTheme');
      if (savedTheme) setPersonalUiTheme(savedTheme);
    })();
  }, []);

  // Persist Room State to LocalStorage on Change (F5 Refresh Safety)
  useEffect(() => {
    if (!currentUser) return;
    const timer = setTimeout(() => {
      saveRoomCache(roomId, {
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
        activeTurnCharId,
        sceneBgmMap,
        gmSecretNotes,
        gmChecklist,
        bgmPlaylist,
      });
    }, 250);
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
    activeTurnCharId,
    sceneBgmMap,
    gmSecretNotes,
    gmChecklist,
    bgmPlaylist,
  ]);

  // Anonymous Firebase Sign-in (Non-blocking)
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

  // Same-Browser BroadcastChannel Sync
  const channelRef = useRef(null);
  useEffect(() => {
    try {
      const bc = new BroadcastChannel(`arkham_bc_${roomId}`);
      channelRef.current = bc;
      bc.onmessage = (ev) => {
        const { type, payload } = ev.data || {};
        if (!type || !payload) return;
        if (type === 'UPSERT_CHAR') {
          setCharacters((prev) => ({ ...prev, [payload.id]: payload }));
        } else if (type === 'UPSERT_MSG') {
          if (
            payload.allowedSeats &&
            !isGm &&
            !payload.allowedSeats.includes(userRole)
          ) {
            return;
          }
          if (!seenMessageIdsRef.current.has(payload.id)) {
            seenMessageIdsRef.current.add(payload.id);
            if (chatSoundEnabled) playChatNotificationChime();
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
          if (payload.cinemaFocusMode !== undefined) {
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
            payload.sfxEvent.id !== lastPlayedSfxIdRef.current
          ) {
            lastPlayedSfxIdRef.current = payload.sfxEvent.id;
            playBoardSfx(payload.sfxEvent.sfxKey);
          }
          if (payload.cutinBanner) {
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
          if (payload.diceRollBanner) {
            setDiceRollBanner(payload.diceRollBanner);
            if (diceBannerTimerRef.current)
              clearTimeout(diceBannerTimerRef.current);
            diceBannerTimerRef.current = setTimeout(
              () => setDiceRollBanner(null),
              4500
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
            if (payload.turnTracker.activeTurnCharId) {
              setActiveTurnCharId(payload.turnTracker.activeTurnCharId);
            }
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
        }
      };
      return () => bc.close();
    } catch {
      // Ignore sandbox BroadcastChannel errors
    }
  }, [roomId, isGm, userRole, chatSoundEnabled]);

  const broadcastEvent = useCallback((type, payload) => {
    try {
      channelRef.current?.postMessage({ type, payload });
    } catch {
      // Ignore
    }
  }, []);

  // Firestore Sync Helpers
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
      ).catch((err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || 'Firestore 쓰기 오류');
      });
    },
    [roomId, broadcastEvent]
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
        msgObj
      ).catch((err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(err?.message || '메시지 동기화 오류');
      });
    },
    [roomId, broadcastEvent]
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
      ).catch(() => {});
    },
    [roomId, broadcastEvent]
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
      ).catch(() => {});
    },
    [roomId, broadcastEvent]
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
      ).catch(() => {});
    },
    [roomId, broadcastEvent]
  );

  // Uploaded Local Audio File Chunked Sync Helper (All Players Hear Uploaded File)
  const syncUploadedAudioFileToRoom = useCallback(
    async (fileObj) => {
      if (!fileObj) return;
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(fileObj);
      });
      if (!dataUrl) {
        showToast('오디오 파일을 읽을 수 없습니다.');
        return;
      }
      if (dataUrl.length > 4_800_000) {
        showToast(
          '동기화 안정성을 위해 3.5MB 이하의 오디오 파일(.mp3/.ogg)을 권장합니다.'
        );
        return;
      }

      const nowTs = Date.now();
      const trackId = `file-bgm-${nowTs}`;
      setActiveYoutubeId('');
      if (synthCtxRef.current) {
        try {
          synthCtxRef.current.close();
        } catch {
          // Ignore
        }
        synthCtxRef.current = null;
        setSynthBgmActive(false);
      }
      setDirectAudioUrl(dataUrl);
      setActiveYoutubeTitle(fileObj.name);
      setBgmStartedAt(nowTs);
      setBgmPlaylist((prev) => [
        {
          id: trackId,
          title: `🎵 ${fileObj.name}`,
          videoId: '',
          audioDataUrl: dataUrl,
        },
        ...prev,
      ]);

      broadcastEvent('META_PATCH', {
        youtubeBgmSync: {
          videoId: '',
          title: fileObj.name,
          loop: bgmLoop,
          directAudioUrl: dataUrl,
          startedAt: nowTs,
        },
      });

      if (db && roomId) {
        try {
          const chunkSize = 680_000;
          const totalChunks = Math.ceil(dataUrl.length / chunkSize);
          for (let i = 0; i < totalChunks; i++) {
            const slice = dataUrl.slice(i * chunkSize, (i + 1) * chunkSize);
            await setDoc(
              doc(
                db,
                'artifacts',
                APP_NAMESPACE,
                'public',
                'data',
                `room_${roomId}_bgm_chunks`,
                `${trackId}_${i}`
              ),
              { data: slice }
            );
          }
          await setDoc(
            doc(
              db,
              'artifacts',
              APP_NAMESPACE,
              'public',
              'data',
              `room_${roomId}_meta`,
              'bgm'
            ),
            {
              youtubeBgmSync: {
                videoId: '',
                title: fileObj.name,
                loop: bgmLoop,
                directAudioUrl: dataUrl.length <= 750_000 ? dataUrl : '',
                audioChunkTrackId: trackId,
                audioChunkCount: totalChunks,
                startedAt: nowTs,
              },
            },
            { merge: true }
          );
        } catch {
          // Fallback already played locally
        }
      }
      showToast(
        `'${fileObj.name}' 파일 BGM이 모든 플레이어에게 동기화 재생됩니다!`
      );
    },
    [roomId, bgmLoop, broadcastEvent, showToast]
  );

  // Firestore Real-Time Listeners
  useEffect(() => {
    if (!db || !roomId) {
      setFirestoreSyncStatus('local');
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
          snap.forEach((d) => {
            next[d.id] = { ...(next[d.id] || {}), ...d.data() };
          });
          return next;
        });
      },
      (err) => {
        setFirestoreSyncStatus('error');
        setFirestoreErrorMsg(
          err?.code === 'permission-denied'
            ? 'Firestore 보안 규칙이 잠겨 있습니다 (규칙에서 allow read, write: if true; 설정 필요)'
            : err?.message || 'Firestore 연결 오류'
        );
      }
    );

    const unsubMsgs = onSnapshot(
      baseCol('msgs'),
      (snap) => {
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        const remoteMap = new Map();
        let hasBrandNewMsg = false;
        snap.forEach((d) => {
          const data = d.data();
          if (
            data.allowedSeats &&
            !isGm &&
            !data.allowedSeats.includes(userRole)
          ) {
            return;
          }
          if (!seenMessageIdsRef.current.has(d.id)) {
            seenMessageIdsRef.current.add(d.id);
            hasBrandNewMsg = true;
          }
          remoteMap.set(d.id, data);
        });
        if (hasBrandNewMsg && chatSoundEnabled) {
          playChatNotificationChime();
        }
        setMessages((prev) => {
          if (remoteMap.size === 0) return prev;
          const merged = new Map(prev.map((m) => [m.id, m]));
          remoteMap.forEach((val, key) => merged.set(key, val));
          return Array.from(merged.values()).sort(
            (a, b) => (a.seq || 0) - (b.seq || 0)
          );
        });
      },
      () => {}
    );

    const unsubHos = onSnapshot(
      baseCol('hos'),
      (snap) => {
        if (snap.empty) return;
        setHandouts((prev) => {
          const merged = new Map(prev.map((h) => [h.id, h]));
          snap.forEach((d) => merged.set(d.id, d.data()));
          return Array.from(merged.values());
        });
      },
      () => {}
    );

    const unsubScenes = onSnapshot(
      baseCol('scenes'),
      (snap) => {
        if (snap.empty) return;
        setScenes((prev) => {
          const merged = new Map(prev.map((s) => [s.id, s]));
          snap.forEach((d) => merged.set(d.id, d.data()));
          return Array.from(merged.values());
        });
      },
      () => {}
    );

    const unsubMeta = onSnapshot(
      baseCol('meta'),
      (snap) => {
        snap.forEach((d) => {
          const data = d.data();
          if (d.id === 'seats' && data.loggedInSeats) {
            setLoggedInSeats(data.loggedInSeats);
          }
          if (d.id === 'stage') {
            if (data.activeSceneId) setActiveSceneId(data.activeSceneId);
            if (data.roundCount !== undefined) setRoundCount(data.roundCount);
            if (data.channels) setChannels(data.channels);
            if (data.gmPasscode) setGmPasscode(data.gmPasscode);
            if (data.roomTitle) setRoomTitle(data.roomTitle);
            if (data.cinemaFocusMode !== undefined) {
              const focused = Boolean(data.cinemaFocusMode);
              setCinemaFocusMode(focused);
              setLeftDockOpen(!focused);
              setTopHudOpen(!focused);
              setBottomDockOpen(!focused);
            }
            if (data.cutinPresets) setCutinPresets(data.cutinPresets);
            if (data.turnTracker) {
              if (data.turnTracker.active !== undefined) {
                setTurnTrackerActive(Boolean(data.turnTracker.active));
              }
              if (data.turnTracker.entries) {
                setTurnEntries(data.turnTracker.entries);
              }
              if (data.turnTracker.portraits) {
                setTurnPortraits(data.turnTracker.portraits);
              }
              if (data.turnTracker.activeTurnCharId) {
                setActiveTurnCharId(data.turnTracker.activeTurnCharId);
              }
            }
          }
          if (d.id === 'cutin') {
            if (data.cutinBanner && data.cutinBanner.triggerId) {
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
          if (d.id === 'dice' && data.diceRollBanner) {
            setDiceRollBanner(data.diceRollBanner);
            if (diceBannerTimerRef.current)
              clearTimeout(diceBannerTimerRef.current);
            diceBannerTimerRef.current = setTimeout(
              () => setDiceRollBanner(null),
              4500
            );
          }
          if (d.id === 'bgm') {
            if (
              data.sfxEvent &&
              data.sfxEvent.id &&
              data.sfxEvent.id !== lastPlayedSfxIdRef.current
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
              if (syncInfo.startedAt !== undefined) {
                setBgmStartedAt(Number(syncInfo.startedAt) || 0);
              }
              if (
                syncInfo.audioChunkTrackId &&
                syncInfo.audioChunkCount > 0 &&
                db
              ) {
                (async () => {
                  try {
                    const parts = [];
                    for (let i = 0; i < syncInfo.audioChunkCount; i++) {
                      const snapChunk = await new Promise((res) => {
                        const unsubC = onSnapshot(
                          doc(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_bgm_chunks`,
                            `${syncInfo.audioChunkTrackId}_${i}`
                          ),
                          (s) => {
                            unsubC();
                            res(s.data()?.data || '');
                          },
                          () => {
                            unsubC();
                            res('');
                          }
                        );
                      });
                      parts.push(snapChunk);
                    }
                    const joined = parts.join('');
                    if (joined) setDirectAudioUrl(joined);
                  } catch {
                    // Ignore chunk assembly error
                  }
                })();
              } else if (syncInfo.directAudioUrl !== undefined) {
                setDirectAudioUrl(syncInfo.directAudioUrl || '');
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
  }, [roomId, isGm, userRole, syncRetryTick, chatSoundEnabled]);

  // Apply Audio Volume & Loop to HTMLAudioElement
  useEffect(() => {
    if (!audioElemRef.current) return;
    audioElemRef.current.volume = Math.max(0, Math.min(1, bgmVolume / 100));
    audioElemRef.current.loop = bgmLoop;
  }, [bgmVolume, bgmLoop, directAudioUrl]);

  // Keyboard Shortcuts (Tab for GM Cinema Focus Mode, Arrow Keys for Selected Token)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Tab' && isGm) {
        e.preventDefault();
        const next = !cinemaFocusMode;
        setCinemaFocusMode(next);
        setLeftDockOpen(!next);
        setTopHudOpen(!next);
        setBottomDockOpen(!next);
        syncMetaDoc('stage', { cinemaFocusMode: next });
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

  // Trigger Synced Sound Effect across Room
  const triggerSyncedSfx = useCallback(
    (sfxKey) => {
      const ev = { id: `sfx-${Date.now()}-${Math.random()}`, sfxKey };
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
          if (mappedTrack.audioDataUrl) {
            setActiveYoutubeId('');
            setDirectAudioUrl(mappedTrack.audioDataUrl);
            setActiveYoutubeTitle(mappedTrack.title);
            setBgmStartedAt(nowTs);
            syncMetaDoc('bgm', {
              youtubeBgmSync: {
                videoId: '',
                title: mappedTrack.title,
                loop: bgmLoop,
                directAudioUrl: mappedTrack.audioDataUrl,
                startedAt: nowTs,
              },
            });
          } else if (mappedTrack.videoId) {
            setDirectAudioUrl('');
            setActiveYoutubeId(mappedTrack.videoId);
            setActiveYoutubeTitle(mappedTrack.title);
            setBgmStartedAt(nowTs);
            syncMetaDoc('bgm', {
              youtubeBgmSync: {
                videoId: mappedTrack.videoId,
                title: mappedTrack.title,
                loop: bgmLoop,
                directAudioUrl: '',
                startedAt: nowTs,
              },
            });
          }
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

  // Execute Chat Message or Dice / Macro Command
  const executeChatOrCommand = useCallback(
    (rawText) => {
      const cleanText = String(rawText || '').trim();
      if (!cleanText) return;

      const speaker =
        characters[activeCharId] || Object.values(characters)[0];
      const evalRes = parseAndRollChatCommand(cleanText, speaker);
      const currentCh = channels.find((c) => c.id === activeChannelId);
      const allowedSeats =
        currentCh && !currentCh.allowedSeats.includes('all')
          ? currentCh.allowedSeats
          : null;
      const isSecretRoll = Boolean(evalRes.isDice && secretDiceMode);

      const nowStr = new Date().toTimeString().slice(0, 5);
      const msgId = `msg-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      seenMessageIdsRef.current.add(msgId);
      if (chatSoundEnabled) playChatNotificationChime();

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

      if (evalRes.isDice && !isSecretRoll) {
        const bannerObj = {
          id: `dice-${Date.now()}`,
          senderName: speaker?.name || '탐사자',
          color: speaker?.color || '#0284c7',
          ...evalRes.diceResult,
        };
        setDiceRollBanner(bannerObj);
        if (diceBannerTimerRef.current)
          clearTimeout(diceBannerTimerRef.current);
        diceBannerTimerRef.current = setTimeout(
          () => setDiceRollBanner(null),
          4500
        );
        syncMetaDoc('dice', { diceRollBanner: bannerObj });
      } else if (!evalRes.isDice && !allowedSeats) {
        const cutinPayload = {
          id: `sp-${Date.now()}`,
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

      // Check Keyword-Triggered Cut-in Presets
      const matchedPreset = cutinPresets.find(
        (ci) =>
          ci.keyword &&
          (cleanText.includes(ci.keyword) ||
            (evalRes.diceResult?.tier || '').includes(ci.keyword))
      );
      if (matchedPreset && !isSecretRoll) {
        const bannerPayload = {
          ...matchedPreset,
          triggerId: `ci-kw-${Date.now()}`,
        };
        setActiveCutinBanner(bannerPayload);
        syncMetaDoc('cutin', { cutinBanner: bannerPayload });
        if (cutinBannerTimerRef.current)
          clearTimeout(cutinBannerTimerRef.current);
        cutinBannerTimerRef.current = setTimeout(
          () => setActiveCutinBanner(null),
          (Number(bannerPayload.duration) || 4) * 1000
        );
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
      chatSoundEnabled,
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
        triggerSyncedSfx(found ? found.id : 'door');
        showToast(`시나리오 효과음 실행: ${label}`);
        return true;
      }
      const bgmTag = line.match(/^\[BGM\s*:\s*([^\]]+)\]$/i);
      if (bgmTag) {
        const query = bgmTag[1].trim().toLowerCase();
        const track = bgmPlaylist.find((t) =>
          t.title.toLowerCase().includes(query)
        );
        if (track) {
          const nowTs = Date.now();
          if (track.audioDataUrl) {
            setActiveYoutubeId('');
            setDirectAudioUrl(track.audioDataUrl);
            setActiveYoutubeTitle(track.title);
            syncMetaDoc('bgm', {
              youtubeBgmSync: {
                videoId: '',
                title: track.title,
                loop: bgmLoop,
                directAudioUrl: track.audioDataUrl,
                startedAt: nowTs,
              },
            });
          } else if (track.videoId) {
            setDirectAudioUrl('');
            setActiveYoutubeId(track.videoId);
            setActiveYoutubeTitle(track.title);
            syncMetaDoc('bgm', {
              youtubeBgmSync: {
                videoId: track.videoId,
                title: track.title,
                loop: bgmLoop,
                directAudioUrl: '',
                startedAt: nowTs,
              },
            });
          }
          showToast(`시나리오 BGM 전환: ${track.title}`);
        }
        return true;
      }
      const cutinTag = line.match(/^\[컷인\s*:\s*([^\]]+)\]$/i);
      if (cutinTag) {
        const query = cutinTag[1].trim().toLowerCase();
        const preset =
          cutinPresets.find((c) => c.title.toLowerCase().includes(query)) ||
          cutinPresets[0];
        if (preset) {
          const bannerPayload = {
            ...preset,
            triggerId: `ci-scn-${Date.now()}`,
          };
          setActiveCutinBanner(bannerPayload);
          syncMetaDoc('cutin', { cutinBanner: bannerPayload });
          if (cutinBannerTimerRef.current)
            clearTimeout(cutinBannerTimerRef.current);
          cutinBannerTimerRef.current = setTimeout(
            () => setActiveCutinBanner(null),
            4000
          );
        }
        return true;
      }
      const sceneTag = line.match(/^\[장면\s*:\s*([^\]]+)\]$/i);
      if (sceneTag) {
        const query = sceneTag[1].trim().toLowerCase();
        const sc = scenes.find((s) => s.name.toLowerCase().includes(query));
        if (sc) switchActiveScene(sc.id);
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
      if (line && !processScenarioLineDirectives(line)) {
        executeChatOrCommand(line);
      }
      setStreamIndex((i) => i + 1);
    }, Math.max(1, streamIntervalSec) * 1000);
    return () => clearTimeout(timer);
  }, [
    streamStatus,
    streamIndex,
    streamQueue,
    streamIntervalSec,
    processScenarioLineDirectives,
    executeChatOrCommand,
    showToast,
  ]);

  // Auto-Scroll Chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeChannelId]);

  // Derived Collections
  const activeScene =
    scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const activeChar =
    characters[activeCharId] || Object.values(characters)[0];
  const canEditActiveChar =
    Boolean(activeChar) && (isGm || activeChar.ownerSeat === userRole);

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
      osc1.frequency.value = 65.41; // C2
      osc2.frequency.value = 98.0; // G2
      gain.gain.value = (bgmVolume / 100) * 0.08;
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start();
      osc2.start();
      synthCtxRef.current = ctx;
      setSynthBgmActive(true);
    } catch {
      showToast('브라우저 오디오 재생 권한을 확인해 주세요.');
    }
  };

  // Handle Login Submission
  const handleSeatLogin = (e) => {
    e.preventDefault();
    const cleanRoom = (roomIdInput || '').trim() || 'arkham-mansion-01';
    const submittedCode = (gmCodeInput || '').trim().toLowerCase();
    const expectedCode = String(gmPasscode || 'keeper7').trim().toLowerCase();
    if (
      selectedSeat === 'gm' &&
      submittedCode !== 'keeper7' &&
      submittedCode !== expectedCode
    ) {
      setAuthError('GM 패스워드가 일치하지 않습니다. (기본값: keeper7)');
      return;
    }
    setAuthError('');
    setGmPasscode('keeper7');
    const seatMeta = SEAT_LIST.find((s) => s.id === selectedSeat) || SEAT_LIST[1];
    const userObj = {
      id: `user-${selectedSeat}-${Date.now()}`,
      roomId: cleanRoom,
      role: selectedSeat,
      nickname: nicknameInput.trim() || seatMeta.roleName,
    };
    setCurrentUser(userObj);
    const defaultChar = Object.values(characters).find(
      (c) => c.ownerSeat === selectedSeat
    );
    if (defaultChar) setActiveCharId(defaultChar.id);

    const nextSeats = {
      ...loggedInSeats,
      [selectedSeat]: {
        nickname: userObj.nickname,
        ts: Date.now(),
      },
    };
    setLoggedInSeats(nextSeats);
    syncMetaDoc('seats', { loggedInSeats: nextSeats });
  };

  /* ==========================================================================
     RENDER 1: SEAT LOGIN GATE
     ========================================================================== */
  if (!currentUser) {
    return (
      <div className="min-h-screen w-full bg-slate-100 flex items-center justify-center p-4 font-sans text-slate-900">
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
                      onClick={() => setSelectedSeat(seat.id)}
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
                  GM 키퍼 인증 코드 (기본값: keeper7)
                </label>
                <input
                  type="password"
                  value={gmCodeInput}
                  onChange={(e) => setGmCodeInput(e.target.value)}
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
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-100 text-slate-900 font-sans select-none">
      {/* Persistent Audio Elements (Play in Background Even When BGM Popup Closes) */}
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

      {/* Firestore Sync Error Banner with One-Click Reconnect */}
      {firestoreSyncStatus === 'error' && (
        <div className="fixed top-14 right-4 z-50 max-w-sm bg-rose-50 border border-rose-300 rounded-xl p-3 shadow-lg text-xs text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-black">실시간 동기화 연결 지연</div>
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
        className={`h-12 px-3 bg-white border-b border-slate-300 flex items-center justify-between gap-2 shrink-0 z-30 ${
          uiEditMode ? 'ring-2 ring-inset ring-sky-500 cursor-pointer' : ''
        }`}
      >
        {/* Left: GM-Editable Room Title, Sync Badge & 5-Seat Status Lights */}
        <div className="flex items-center gap-2.5 min-w-0">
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
                className="bg-slate-50 border border-sky-500 rounded px-2 py-0.5 text-xs font-extrabold text-slate-900 w-56 focus:outline-none"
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
              <span className="truncate">{roomTitle}</span>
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

          {/* 5 Seat Indicators */}
          <div className="hidden lg:flex items-center gap-1 pl-1">
            {SEAT_LIST.map((seat) => {
              const occupied =
                Boolean(loggedInSeats[seat.id]) || seat.id === userRole;
              return (
                <span
                  key={seat.id}
                  title={`${seat.label}: ${
                    loggedInSeats[seat.id]?.nickname ||
                    (occupied ? '접속 중' : '대기')
                  }`}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border flex items-center gap-1 ${
                    occupied
                      ? 'bg-sky-600 text-white border-sky-700 shadow-2xs'
                      : 'bg-slate-100 text-slate-400 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      occupied ? 'bg-emerald-300' : 'bg-slate-300'
                    }`}
                  />
                  {seat.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* Right: Log Viewer, Multi-BGM Player (Right Next to Log Viewer), Tools & Role Badge */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Log Viewer Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLogViewerOpen((v) => !v);
            }}
            className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
              logViewerOpen
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">로그 뷰어</span>
          </button>

          {/* Multi-Synced BGM Player Button & Popover (Placed Right Next to Log Viewer) */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBgmPopoverOpen((v) => !v);
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
                activeYoutubeId || directAudioUrl || synthBgmActive
                  ? 'bg-sky-600 text-white border-sky-700 shadow-2xs'
                  : 'bg-slate-100 hover:bg-sky-50 text-slate-700 border-slate-300'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="max-w-[96px] truncate">
                {activeYoutubeTitle ||
                  (synthBgmActive ? '앰비언트 재생중' : 'BGM 플레이어')}
              </span>
            </button>

            {/* Keep YouTube Iframe Mounted Even When Popover Closes So Audio Continues Playing */}
            {activeYoutubeId && (
              <div
                style={
                  bgmPopoverOpen && bgmMiniVideoVisible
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
                  key={`${activeYoutubeId}-${bgmLoop}-${bgmSeekOffsetSec}`}
                  title="Synced YouTube BGM"
                  width="100%"
                  height="100%"
                  src={`https://www.youtube.com/embed/${activeYoutubeId}?autoplay=1&loop=${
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
                  marginTop:
                    activeYoutubeId && bgmMiniVideoVisible ? '176px' : '6px',
                }}
                className="absolute right-0 w-80 bg-white border border-slate-300 rounded-xl shadow-2xl p-3 z-50 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span className="font-black text-sky-800 flex items-center gap-1">
                    <Music className="w-3.5 h-3.5" />
                    <span>공유 BGM 플레이어 (창을 닫아도 재생 유지)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setBgmPopoverOpen(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Loop, Volume & Beat Resync Controls */}
                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200">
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

                  <div className="flex items-center gap-1 flex-1">
                    <Volume2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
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

                {/* YouTube Link Add + Local Audio File Upload */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newYoutubeTitle}
                      onChange={(e) => setNewYoutubeTitle(e.target.value)}
                      placeholder="곡 이름 (선택)"
                      className="w-24 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      value={newYoutubeUrl}
                      onChange={(e) => setNewYoutubeUrl(e.target.value)}
                      placeholder="유튜브 URL 붙여넣기..."
                      className="flex-1 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const vid = extractYoutubeVideoId(newYoutubeUrl);
                        if (!vid) {
                          showToast('유효한 유튜브 링크를 입력해 주세요.');
                          return;
                        }
                        const title =
                          newYoutubeTitle.trim() || `YouTube BGM (${vid})`;
                        setBgmPlaylist((prev) => [
                          {
                            id: `yt-${Date.now()}`,
                            title,
                            videoId: vid,
                            audioDataUrl: '',
                          },
                          ...prev,
                        ]);
                        setNewYoutubeUrl('');
                        setNewYoutubeTitle('');
                      }}
                      className="px-2 py-1 rounded bg-sky-600 text-white font-bold text-[11px]"
                    >
                      추가
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <label className="flex-1 text-center px-2.5 py-1.5 rounded bg-slate-100 hover:bg-sky-50 border border-slate-300 text-[11px] font-extrabold text-slate-700 cursor-pointer">
                      📂 오디오 파일 업로드 (전원 동시 재생)
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          syncUploadedAudioFileToRoom(f);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={toggleSynthBgm}
                      className={`px-2 py-1.5 rounded border text-[10px] font-extrabold ${
                        synthBgmActive
                          ? 'bg-indigo-600 text-white border-indigo-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {synthBgmActive ? '드론 끄기' : '저음 드론'}
                    </button>
                  </div>
                </div>

                {/* Playlist with Inline Rename */}
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {bgmPlaylist.map((track) => {
                    const playing =
                      (track.videoId && activeYoutubeId === track.videoId) ||
                      (track.audioDataUrl &&
                        directAudioUrl === track.audioDataUrl);
                    const isRenaming = editingBgmTrackId === track.id;
                    return (
                      <div
                        key={track.id}
                        onClick={() => {
                          if (isRenaming) return;
                          const nowTs = Date.now();
                          if (track.audioDataUrl) {
                            setActiveYoutubeId('');
                            setDirectAudioUrl(track.audioDataUrl);
                            setActiveYoutubeTitle(track.title);
                            setBgmStartedAt(nowTs);
                            syncMetaDoc('bgm', {
                              youtubeBgmSync: {
                                videoId: '',
                                title: track.title,
                                loop: bgmLoop,
                                directAudioUrl: track.audioDataUrl,
                                startedAt: nowTs,
                              },
                            });
                            return;
                          }
                          setDirectAudioUrl('');
                          setActiveYoutubeId(track.videoId);
                          setActiveYoutubeTitle(track.title);
                          setBgmStartedAt(nowTs);
                          setBgmSeekOffsetSec(0);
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
                                setBgmPlaylist((prev) =>
                                  prev.map((t) =>
                                    t.id === track.id
                                      ? {
                                          ...t,
                                          title:
                                            editingBgmTitleDraft.trim() ||
                                            t.title,
                                        }
                                      : t
                                  )
                                );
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
                              title="곡 이름 수정"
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

                {/* Playback Footer: Resync Beat & Stop */}
                {(activeYoutubeId || directAudioUrl) && (
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200">
                    {activeYoutubeId && (
                      <button
                        type="button"
                        onClick={() => {
                          const elapsed = bgmStartedAt
                            ? Math.max(
                                0,
                                Math.floor((Date.now() - bgmStartedAt) / 1000)
                              )
                            : 0;
                          setBgmSeekOffsetSec(elapsed);
                          showToast(`경과 시간(${elapsed}초)으로 박자를 맞췄습니다.`);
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
                      className="ml-auto px-2.5 py-1 rounded bg-rose-600 text-white font-bold text-[10px]"
                    >
                      ⏹ 전체 정지
                    </button>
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
            <Image className="w-3.5 h-3.5" />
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

          {/* GM Exclusive Controls: Scenario Controller, Cinema Focus Mode, Reset */}
          {isGm && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setScenarioWindowOpen((v) => !v);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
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
                  setCinemaFocusMode(next);
                  setLeftDockOpen(!next);
                  setTopHudOpen(!next);
                  setBottomDockOpen(!next);
                  syncMetaDoc('stage', { cinemaFocusMode: next });
                }}
                title="GM 전용 연출 집중 모드 - 누르면 플레이어 화면 UI도 함께 접힙니다 (단축키: Tab)"
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold border flex items-center gap-1 transition ${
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
            LEFT DOCK: HANDOUTS & CLUES (NO CROSS-VERIFY BUTTON)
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
            className={`h-full bg-white border-r border-slate-300 flex flex-col shrink-0 z-20 ${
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
                    onClick={() => setActiveHandoutId(ho.id)}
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
              const pingId = `ping-${Date.now()}`;
              setMapPings((prev) => [
                ...prev,
                { id: pingId, x: stageX, y: stageY, color: '#0284c7' },
              ]);
              setTimeout(() => {
                setMapPings((prev) => prev.filter((p) => p.id !== pingId));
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
          className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
        >
          {/* Scene Background Image Layer */}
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
                  return (
                    <div
                      key={ch.id}
                      onClick={() => {
                        setActiveCharId(ch.id);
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

          {/* HONKAI: STAR RAIL STYLE ACTION ORDER TURN TRACKER HUD (VISIBLE TO ALL WHEN GM ENABLES) */}
          {turnTrackerActive && topHudOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-3 left-3 z-30 w-44 max-h-[calc(100vh-140px)] overflow-y-auto flex flex-col gap-1.5 transition-all duration-200"
            >
              <div className="px-2.5 py-1 rounded-md bg-slate-900/90 text-white text-[10px] font-black tracking-wider flex items-center justify-between border border-sky-400/50 shadow">
                <span>ACTION ORDER</span>
                <span className="text-sky-300 font-mono">ROUND {roundCount}</span>
              </div>

              {[...turnEntries]
                .sort((a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0))
                .map((entry, idx) => {
                  const isCurrentTurn =
                    activeTurnCharId === entry.id ||
                    activeTurnCharId === entry.charId;
                  const linkedChar = entry.charId
                    ? characters[entry.charId]
                    : null;
                  const portraitImg =
                    turnPortraits[entry.id] ||
                    (linkedChar
                      ? personalStandings?.[linkedChar.id]?.[
                          linkedChar.expression || 'normal'
                        ]
                      : '') ||
                    '';

                  return (
                    <div
                      key={entry.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isGm) return;
                        setActiveTurnCharId(entry.id);
                        syncMetaDoc('stage', {
                          turnTracker: { activeTurnCharId: entry.id },
                        });
                      }}
                      className={`relative rounded-lg overflow-hidden border transition-all flex items-center justify-between ${
                        isCurrentTurn
                          ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white border-white shadow-[0_6px_18px_rgba(2,132,199,0.45)] scale-[1.03] py-2 px-2.5'
                          : 'bg-slate-900/85 text-slate-100 border-slate-600/80 py-1.5 px-2 opacity-90'
                      } ${isGm ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-slate-800 border border-white/25 overflow-hidden flex items-center justify-center shrink-0">
                          {portraitImg ? (
                            <img
                              src={portraitImg}
                              alt={entry.name}
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <span className="font-black text-xs text-sky-300">
                              {entry.name.slice(0, 1)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-black truncate">
                            {entry.name}
                          </div>
                          <div className="text-[9px] font-mono opacity-80">
                            {isCurrentTurn
                              ? '● CURRENT TURN'
                              : `NEXT #${idx + 1}`}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-black/35 shrink-0">
                        {entry.dex}
                      </span>
                    </div>
                  );
                })}

              {isGm && turnEntries.length > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const orderedTurns = [...turnEntries].sort(
                      (a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0)
                    );
                    const curIdx = orderedTurns.findIndex(
                      (t) =>
                        t.id === activeTurnCharId ||
                        t.charId === activeTurnCharId
                    );
                    const nextIdx =
                      curIdx < 0 ? 0 : (curIdx + 1) % orderedTurns.length;
                    const nextEntry = orderedTurns[nextIdx];
                    const wrappedRound =
                      curIdx >= 0 && nextIdx === 0
                        ? roundCount + 1
                        : roundCount;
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
                  className="w-full py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[11px] shadow-md transition shrink-0"
                >
                  ▶ 다음 턴 넘기기
                </button>
              )}
            </div>
          )}

          {/* 3D WIREFRAME DICE ROLL OVERLAY (SYNCED TO ALL PLAYERS) */}
          {diceRollBanner && (
            <div className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 text-white border-2 border-sky-400 rounded-2xl px-5 py-3 shadow-2xl flex items-center gap-4">
              <svg
                viewBox="0 0 64 64"
                className="w-12 h-12 text-sky-400 animate-spin"
                style={{ animationDuration: '6s' }}
              >
                <polygon
                  points="32,4 58,19 58,45 32,60 6,45 6,19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
                <polygon
                  points="32,4 58,45 6,45"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <line
                  x1="32"
                  y1="4"
                  x2="32"
                  y2="60"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
              </svg>
              <div>
                <div className="text-[11px] font-extrabold text-sky-300">
                  {diceRollBanner.senderName} · {diceRollBanner.formula}
                </div>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <span className="text-2xl font-black font-mono text-white">
                    {diceRollBanner.total}
                  </span>
                  {diceRollBanner.tier && (
                    <span
                      style={{ backgroundColor: diceRollBanner.badgeColor }}
                      className="px-2.5 py-0.5 rounded-full text-xs font-black text-white"
                    >
                      {diceRollBanner.tier}
                    </span>
                  )}
                </div>
              </div>
            </div>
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

            {/* Character Map Tokens (Smooth Slider Motion + Click to Open Character Sheet) */}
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
                      setActiveCharId(ch.id);
                      setSheetWindowOpen(true);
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
                    canMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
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
              BOTTOM SPEAKER DIALOGUE BOX (TALLER HEIGHT, NO @기본 TAG)
              ================================================================== */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="no-board-zoom pointer-events-none absolute inset-x-4 bottom-14 z-20 flex flex-col items-center"
          >
            <div className="w-full max-w-3xl relative flex items-end">
              {/* Standing Character Portrait (When Registered in Personal Vault) */}
              {speakerCutin.showStanding &&
                personalStandings?.[speakerCutin.charId]?.[
                  speakerCutin.expression || 'normal'
                ] && (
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
                )}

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

              {/* Scene List Button: Visible ONLY to GM */}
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
              FLOATING SUB-WINDOWS (AUTO-CLAMPED INSIDE VIEWPORT)
              ================================================================== */}

          {/* 1. STAR RAIL TURN TRACKER SETTINGS (GM CONTROLS HUD & PORTRAITS) */}
          {turnTrackerOpen && (
            <MapFloatingWindow
              title="턴 트래커 · 행동순 HUD 설정"
              icon={<Clock className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 310, y: 74 }}
              initialWidth={400}
              onClose={() => setTurnTrackerOpen(false)}
              headerExtra={
                isGm && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !turnTrackerActive;
                      setTurnTrackerActive(next);
                      syncMetaDoc('stage', {
                        turnTracker: {
                          active: next,
                          entries: turnEntries,
                          portraits: turnPortraits,
                          activeTurnCharId,
                        },
                      });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      turnTrackerActive
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-300 text-slate-800'
                    }`}
                  >
                    {turnTrackerActive ? '턴 UI ON' : '턴 UI OFF'}
                  </button>
                )
              }
            >
              <div className="space-y-2.5">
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

                {/* Turn Entry List with Custom Character Image Upload */}
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {[...turnEntries]
                    .sort((a, b) => (Number(b.dex) || 0) - (Number(a.dex) || 0))
                    .map((entry) => {
                      const imgUrl = turnPortraits[entry.id] || '';
                      return (
                        <div
                          key={entry.id}
                          className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-300 overflow-hidden flex items-center justify-center shrink-0">
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt={entry.name}
                                  className="w-full h-full object-cover object-top"
                                />
                              ) : (
                                <span className="font-black text-xs text-slate-500">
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
                                        240,
                                        240,
                                        0.8
                                      );
                                    const nextPortraits = {
                                      ...turnPortraits,
                                      [entry.id]: dataUrl,
                                    };
                                    setTurnPortraits(nextPortraits);
                                    syncMetaDoc('stage', {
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
                                  syncMetaDoc('stage', {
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
                        syncMetaDoc('stage', {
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

          {/* 2. GM EXCLUSIVE SCENES MANAGER WINDOW */}
          {scenesWindowOpen && isGm && (
            <MapFloatingWindow
              title="GM 장면 목록 · 배경 설정"
              icon={<Layers className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 330, y: 82 }}
              initialWidth={420}
              onClose={() => setScenesWindowOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="space-y-2 max-h-60 overflow-y-auto">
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

                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <label className="flex items-center gap-1 font-bold text-slate-600">
                            <span>바탕 색조:</span>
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
                            배경 이미지 업로드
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
                                    1280,
                                    720,
                                    0.78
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

          {/* 3. COCOFOLIA-STYLE CUT-IN PRESET LIST & EDITOR */}
          {cutinWindowOpen && (
            <MapFloatingWindow
              title="컷인 연출 목록 · 설정"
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
                          키워드: {ci.keyword || '없음'} · 형태: {ci.layout}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const bannerPayload = {
                              ...ci,
                              triggerId: `ci-btn-${Date.now()}`,
                            };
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
                        {isGm && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = cutinPresets.filter(
                                (c) => c.id !== ci.id
                              );
                              setCutinPresets(next);
                              syncMetaDoc('stage', { cutinPresets: next });
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add New Cut-in Preset */}
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-extrabold text-sky-800 text-[11px]">
                    + 새 컷인 등록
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
                      placeholder="자동 발동 키워드 (선택)"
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
                            0.82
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
                        syncMetaDoc('stage', { cutinPresets: next });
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
              </div>
            </MapFloatingWindow>
          )}

          {/* 4. GM SCENARIO AUTO-DIRECTION CONTROLLER (송출 · 사운드 · 연출 · 메모) */}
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
                {/* 4-Tab Bar */}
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

                {/* TAB 1: 송출 */}
                {scenarioTab === 'stream' && (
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
                      placeholder="시나리오 본문 입력 (특수 명령어: [BGM: 곡명], [효과음: 문 열리는 소리], [컷인: 제목], [장면: 장면명])"
                      className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs leading-relaxed select-text"
                    />

                    {/* Split Mode & Interval Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded border border-slate-200 text-[11px]">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-slate-600">
                          송출 단위:
                        </span>
                        <button
                          type="button"
                          onClick={() => setScenarioSplitMode('line')}
                          className={`px-2 py-0.5 rounded font-bold ${
                            scenarioSplitMode === 'line'
                              ? 'bg-sky-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          문단 단위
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
                          문장 단위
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

                    {/* Interactive Line List for Jumping to Specific Line */}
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
                                  executeChatOrCommand(line);
                                }
                                setStreamIndex((i) => i + 1);
                              }}
                              disabled={streamIndex >= streamQueue.length}
                              className="px-2 py-0.5 rounded bg-sky-600 disabled:bg-slate-300 text-white text-[10px] font-extrabold"
                            >
                              ⏭ 다음 즉시 송출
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
                            ⏹ 긴급 정지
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
                            const rawLines =
                              scenarioSplitMode === 'sentence'
                                ? src
                                    .split(/(?<=[.!?])\s+|\n+/)
                                    .map((l) => l.trim())
                                    .filter(Boolean)
                                : src
                                    .split('\n')
                                    .map((l) => l.trim())
                                    .filter(Boolean);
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

                {/* TAB 2: 사운드 */}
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

                {/* TAB 3: 연출 */}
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
                                };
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

                {/* TAB 4: 메모 */}
                {scenarioTab === 'memo' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-extrabold text-sky-800 mb-1">
                        GM 전용 비공개 메모 (플레이어에게 보이지 않음)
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

          {/* 5. INVESTIGATOR SHEET WINDOW (WITH EXPRESSION IMAGE THUMBNAILS) */}
          {sheetWindowOpen && activeChar && (
            <MapFloatingWindow
              title={`탐사자 시트 · ${activeChar.name}`}
              icon={<FileText className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 320, y: 74 }}
              initialWidth={440}
              onClose={() => setSheetWindowOpen(false)}
              headerExtra={
                <select
                  value={activeChar.id}
                  onChange={(e) => setActiveCharId(e.target.value)}
                  className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[10px] font-bold"
                >
                  {Object.values(characters).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              }
            >
              <div className="space-y-3">
                {/* Sheet Sub-Tabs */}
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

                {/* TAB A: STATS & SKILLS */}
                {sheetTab === 'stats' && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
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
                        className="bg-slate-50 border border-slate-300 rounded px-2 py-1 font-extrabold text-slate-900"
                      />
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-600">
                          대표 색상:
                        </span>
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
                      </div>
                    </div>

                    {/* HP / MP / SAN / LUCK */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { key: 'hp', maxKey: 'maxHp', label: 'HP' },
                        { key: 'mp', maxKey: 'maxMp', label: 'MP' },
                        { key: 'san', maxKey: 'maxSan', label: 'SAN' },
                        { key: 'luck', maxKey: null, label: '운' },
                      ].map((v) => (
                        <div
                          key={v.key}
                          className="p-2 rounded bg-slate-50 border border-slate-200 text-center"
                        >
                          <div className="text-[10px] font-extrabold text-slate-500">
                            {v.label}
                          </div>
                          <input
                            type="number"
                            disabled={!canEditActiveChar}
                            value={activeChar[v.key]}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              const updated = { ...activeChar, [v.key]: val };
                              setCharacters((prev) => ({
                                ...prev,
                                [activeChar.id]: updated,
                              }));
                              syncCharacterDoc(updated);
                            }}
                            className="w-full text-center font-mono font-black text-sm text-sky-800 bg-white border border-slate-300 rounded mt-1"
                          />
                        </div>
                      ))}
                    </div>

                    {/* CoC 7e 8 Characteristics */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {Object.entries(activeChar.stats || {}).map(
                        ([k, val]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => executeChatOrCommand(`@${k}`)}
                            title="클릭하여 특성치 판정"
                            className="p-1.5 rounded bg-white hover:bg-sky-50 border border-slate-200 flex items-center justify-between font-mono text-[11px]"
                          >
                            <span className="font-extrabold text-slate-600">
                              {k}
                            </span>
                            <span className="font-black text-slate-900">
                              {val}
                            </span>
                          </button>
                        )
                      )}
                    </div>

                    {/* Skills List (Click to Roll) */}
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {(activeChar.skills || []).map((sk, idx) => (
                        <div
                          key={idx}
                          className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => executeChatOrCommand(`@${sk.name}`)}
                            className="font-extrabold text-slate-800 hover:text-sky-700 text-left flex-1"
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
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB B: EXPRESSION & STANDING PORTRAIT MANAGER (WITH THUMBNAIL PREVIEWS) */}
                {sheetTab === 'standing' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between bg-slate-50 p-2 rounded border border-slate-200">
                      <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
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

                    {/* Expression Cards with Live Image Thumbnail Preview */}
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
                              {/* Expression Thumbnail Box */}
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

                            <div className="flex items-center gap-1 shrink-0">
                              <label className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer">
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
                                        0.86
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
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Custom Expression */}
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
                  </div>
                )}

                {/* TAB C: COCOFOLIA JSON IMPORT */}
                {sheetTab === 'import' && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-600">
                      코코포리아(Cocofolia) 캐릭터 클립보드 JSON을 붙여넣으면
                      이름과 기능치가 자동으로 반영됩니다.
                    </p>
                    <textarea
                      rows={5}
                      value={cocImportJson}
                      onChange={(e) => setCocImportJson(e.target.value)}
                      placeholder='{"kind":"character","data":{"name":"탐사자",...}}'
                      className="w-full bg-slate-50 border border-slate-300 rounded p-2 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const parsed = JSON.parse(cocImportJson);
                          const d = parsed.data || parsed;
                          const updated = {
                            ...activeChar,
                            name: d.name || activeChar.name,
                            color: d.color || activeChar.color,
                          };
                          setCharacters((prev) => ({
                            ...prev,
                            [activeChar.id]: updated,
                          }));
                          syncCharacterDoc(updated);
                          setCocImportJson('');
                          showToast('코코포리아 JSON 데이터를 반영했습니다.');
                        } catch {
                          showToast('올바른 JSON 형식이 아닙니다.');
                        }
                      }}
                      className="w-full py-1.5 rounded bg-sky-600 text-white font-bold"
                    >
                      JSON 데이터 적용하기
                    </button>
                  </div>
                )}
              </div>
            </MapFloatingWindow>
          )}

          {/* 6. LOG VIEWER WINDOW */}
          {logViewerOpen && (
            <MapFloatingWindow
              title="세션 채팅 · 판정 로그 뷰어"
              icon={<BookOpen className="w-3.5 h-3.5 text-sky-600" />}
              initialPos={{ x: 300, y: 76 }}
              initialWidth={480}
              onClose={() => setLogViewerOpen(false)}
              headerExtra={
                <button
                  type="button"
                  onClick={() => {
                    const txt = (importedLogs || messages)
                      .map(
                        (m) =>
                          `[${m.time || ''}] ${m.senderName}: ${m.text}${
                            m.diceResult
                              ? ` -> ${m.diceResult.total} (${m.diceResult.tier})`
                              : ''
                          }`
                      )
                      .join('\n');
                    const blob = new Blob([txt], {
                      type: 'text/plain;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${roomId}_session_log.txt`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-2 py-0.5 rounded bg-sky-600 text-white font-bold text-[10px] flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>TXT 저장</span>
                </button>
              }
            >
              <div className="space-y-2">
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
            RIGHT CHAT & DICE ROLLING PANEL
            -------------------------------------------------------------------- */}
        {rightChatOpen ? (
          <aside
            onClick={() => {
              if (uiEditMode) setUiSkinModalKey('chatBg');
            }}
            style={getCustomBgStyle(personalUiTheme.chatBg, 0.94)}
            className={`w-80 sm:w-96 h-full bg-white border-l border-slate-300 flex flex-col shrink-0 z-20 ${
              uiEditMode ? 'ring-2 ring-inset ring-sky-500 cursor-pointer' : ''
            }`}
          >
            {/* Channel Tabs + Notification Chime Toggle + Quick Sheet Icon */}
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
                title="귓말 / 공용 탭 추가"
                className="p-1.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {/* Right Icons: Chime Bell Toggle + Investigator Sheet Quick Button */}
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
                  title="내 탐사자 시트 열기"
                  className={`px-2 py-1 rounded border text-[11px] font-extrabold flex items-center gap-1 transition ${
                    sheetWindowOpen
                      ? 'bg-sky-600 text-white border-sky-700'
                      : 'bg-white hover:bg-sky-50 text-sky-800 border-slate-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>시트</span>
                </button>
              </div>
            </div>

            {/* Add Channel Popover */}
            {addChannelOpen && (
              <div className="p-2.5 bg-sky-50 border-b border-sky-200 text-xs space-y-2">
                <div className="font-extrabold text-sky-900">
                  새 대화 탭 만들기
                </div>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="탭 이름 (예: 비밀 작전회의)"
                  className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={newChannelType}
                    onChange={(e) => setNewChannelType(e.target.value)}
                    className="bg-white border border-slate-300 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="whisper">비밀 귓말 탭</option>
                    {isGm && <option value="public">전체 공용 탭</option>}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const label = newChannelName.trim() || '비밀 귓말';
                      const allowed =
                        newChannelType === 'public'
                          ? ['all']
                          : Array.from(new Set(['gm', ...newChannelTargets]));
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
              {visibleMessages.map((m) => (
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
                              ).catch(() => {});
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                    {m.text}
                  </div>

                  {m.diceResult && (
                    <div className="mt-1.5 p-2 rounded-lg bg-slate-900 text-white flex items-center justify-between gap-2">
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
                  )}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input & Macro Composer */}
            <div
              onClick={(e) => {
                if (uiEditMode) {
                  e.stopPropagation();
                  setUiSkinModalKey('composerBg');
                }
              }}
              style={getCustomBgStyle(personalUiTheme.composerBg, 0.94)}
              className="p-2.5 bg-white border-t border-slate-300 space-y-2"
            >
              {/* Speaker, Expression & Secret Roll Row */}
              <div className="flex items-center justify-between gap-1.5">
                <select
                  value={activeCharId}
                  onChange={(e) => setActiveCharId(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-extrabold text-slate-900 max-w-[145px]"
                >
                  {Object.values(characters).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={activeChar?.expression || 'normal'}
                  onChange={(e) => {
                    if (!activeChar) return;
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
                  {(activeChar?.expressions || [{ id: 'normal', label: '기본' }]).map(
                    (ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.label}
                      </option>
                    )
                  )}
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

              {/* Quick Dice Macros */}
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
              </div>

              {/* Message Textarea + Send Button */}
              <div className="flex items-end gap-1.5">
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      executeChatOrCommand(chatInput);
                      setChatInput('');
                    }
                  }}
                  placeholder="대사 또는 판정식 입력 (/r 1d100, @관찰력)"
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 resize-none focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!chatInput.trim()) return;
                    executeChatOrCommand(chatInput);
                    setChatInput('');
                  }}
                  className="px-3 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-xs flex items-center gap-1 shadow-xs shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>전송</span>
                </button>
              </div>
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setRightChatOpen(true)}
            className="absolute right-0 top-1/2 -translate-y-1/2 z-30 bg-white border border-r-0 border-slate-300 rounded-l-lg px-1.5 py-4 shadow-md text-slate-600 hover:text-sky-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ======================================================================
          MODALS: HANDOUT DETAIL / EDITOR, PERSONAL ASSET VAULT, UI SKIN, RESET
          ====================================================================== */}

      {/* Handout Detail Modal */}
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
              {activeHandout.imageUrl && (
                <img
                  src={activeHandout.imageUrl}
                  alt={activeHandout.title}
                  className="w-full max-h-64 object-contain rounded-lg border border-slate-200"
                />
              )}
              <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {activeHandout.summary}
              </p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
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
                        ).catch(() => {});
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

      {/* Handout Create / Edit Modal (GM) */}
      {handoutEditorOpen && isGm && (
        <div
          onClick={() => setHandoutEditorOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-300 rounded-2xl shadow-2xl p-4 space-y-3 text-xs"
          >
            <div className="font-black text-sm text-slate-900">
              {editingHandout ? '단서 · 핸드아웃 수정' : '새 단서 · 핸드아웃 작성'}
            </div>
            <input
              type="text"
              value={hoTitleDraft}
              onChange={(e) => setHoTitleDraft(e.target.value)}
              placeholder="단서 제목..."
              className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-1.5 font-bold"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-600">공개 대상:</span>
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
                    className={`px-2 py-0.5 rounded border font-bold ${
                      active
                        ? 'bg-sky-600 text-white border-sky-700'
                        : 'bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <textarea
              rows={5}
              value={hoSummaryDraft}
              onChange={(e) => setHoSummaryDraft(e.target.value)}
              placeholder="단서 본문 내용..."
              className="w-full bg-slate-50 border border-slate-300 rounded p-2"
            />
            <div className="flex items-center justify-between">
              <label className="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 font-bold cursor-pointer">
                {hoImgDraft ? '이미지 첨부됨 ✓' : '이미지 첨부'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await compressImageFileToDataUrl(
                      f,
                      900,
                      900,
                      0.82
                    );
                    setHoImgDraft(dataUrl);
                  }}
                />
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHandoutEditorOpen(false)}
                  className="px-3 py-1.5 rounded bg-slate-200 font-bold"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!hoTitleDraft.trim()) return;
                    const obj = {
                      id: editingHandout?.id || `ho-${Date.now()}`,
                      title: hoTitleDraft.trim(),
                      visibility: hoVisDraft.length ? hoVisDraft : ['all'],
                      summary: hoSummaryDraft.trim(),
                      imageUrl: hoImgDraft,
                      acknowledgedBy: editingHandout?.acknowledgedBy || [],
                    };
                    setHandouts((prev) =>
                      editingHandout
                        ? prev.map((h) => (h.id === obj.id ? obj : h))
                        : [...prev, obj]
                    );
                    syncHandoutDoc(obj);
                    setHandoutEditorOpen(false);
                  }}
                  className="px-3 py-1.5 rounded bg-sky-600 text-white font-bold"
                >
                  저장하기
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
                            0.84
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

      {/* Custom Reset Confirmation Modal (Replaces window.confirm) */}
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
                  localStorage.removeItem(getRoomCacheKey(roomId));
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
                      const batch = writeBatch(db);
                      for (const sub of [
                        'chars',
                        'msgs',
                        'hos',
                        'scenes',
                        'meta',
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
                        snap.forEach((d) => batch.delete(d.ref));
                      }
                      await batch.commit();
                    } catch {
                      // Ignore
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