import React, { useState, useEffect, useRef, useMemo, useCallback, useContext, createContext } from 'react';
import { createPortal } from 'react-dom';
import {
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
  ChevronUp,
  ChevronDown,
  List as ListIcon,
  Search,
  Save,
  Copy,
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  orderBy,
  limitToLast,
  collection,
  doc,
  setDoc,
  getDoc,        // ★ 추가: 로그인 전 seats/stage 문서 조회용
  deleteDoc,
  deleteField,   // ★ 추가: 로그아웃 시 좌석 키 삭제용
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import SiteEditor, { SiteEditorBridge, isAnimatedImageFile } from './SiteEditor';

/* ============================================================================
   FIREBASE INITIALIZATION (SAFE OPTIONAL CONFIG)
   ============================================================================ */
let firebaseApp = null;
let auth = null;
let db = null;
let storage = null; // ★ v7: Firebase Storage (이미지 원본 저장)
let hasFirebaseConfig = false;

// Firebase 콘솔 
const MY_FIREBASE_CONFIG = {
  apiKey: "AIzaSyBOiGmSy9OO0rUcOJo6AdAjAh559OvxqTQ",
  authDomain: "trpg-b8fe4.firebaseapp.com",
  databaseURL: "https://trpg-b8fe4-default-rtdb.firebaseio.com",
  projectId: "trpg-b8fe4",
  storageBucket: "trpg-b8fe4.firebasestorage.app",
  messagingSenderId: "283896547622",
  appId: "1:283896547622:web:2d4e0d9dbdd4a2f63099e7",
  measurementId: "G-GLLXJKLQR8"
};

try {
  const rawCfg =
    typeof window !== 'undefined' && window.__firebase_config
      ? window.__firebase_config
      : MY_FIREBASE_CONFIG;
  const parsedCfg =
    typeof rawCfg === 'string' ? JSON.parse(rawCfg) : rawCfg;
  if (
    parsedCfg &&
    parsedCfg.apiKey &&
    !parsedCfg.apiKey.startsWith('여기에_') &&
    parsedCfg.projectId
  ) {
    firebaseApp =
      getApps().length > 0 ? getApp() : initializeApp(parsedCfg);
    auth = getAuth(firebaseApp);
    // 오프라인 캐시: 새로고침/재접속 때 이미 받은 데이터는 다시 읽지 않음 (읽기 비용 절약)
    try {
      db = initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch {
      db = getFirestore(firebaseApp);
    }
    if (parsedCfg.storageBucket) {
      try {
        storage = getStorage(firebaseApp);
      } catch {
        storage = null;
      }
    }
    hasFirebaseConfig = true;
  }
} catch {
  hasFirebaseConfig = false;
}

const APP_NAMESPACE = 'arkham-vtt-coc7e-v4';
const SESSION_STORAGE_KEY = 'arkham_vtt_active_session_v4';
const DEVICE_ID_STORAGE_KEY = 'arkham_vtt_device_id_v4';

function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!id) {
      id = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return `dev-mem-${Math.random().toString(36).slice(2, 9)}`;
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHtmlSafe(dirtyHtml) {
  if (!dirtyHtml) return '';
  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(String(dirtyHtml), 'text/html');
    const allowedTags = new Set([
      'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE',
      'SPAN', 'DIV', 'IMG', 'BLOCKQUOTE', 'HR', 'UL', 'OL', 'LI', 'FONT',
    ]);
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 1) {
          const tag = child.tagName.toUpperCase();
          if (!allowedTags.has(tag)) {
            if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED'].includes(tag)) {
              child.remove();
              return;
            }
            const frag = document.createDocumentFragment();
            while (child.firstChild) frag.appendChild(child.firstChild);
            child.replaceWith(frag);
            walk(node);
            return;
          }
          Array.from(child.attributes).forEach((attr) => {
            const name = attr.name.toLowerCase();
            const val = attr.value || '';
            if (name.startsWith('on')) {
              child.removeAttribute(attr.name);
              return;
            }
            if (tag === 'IMG' && name === 'src') {
              const ok =
                /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val.trim()) ||
                /^https?:\/\//i.test(val.trim());
              if (!ok) child.removeAttribute(attr.name);
              return;
            }
            if (['style', 'alt', 'color', 'face', 'size', 'align'].includes(name)) {
              if (/expression|javascript:|url\s*\(/i.test(val)) {
                child.removeAttribute(attr.name);
              }
              return;
            }
            child.removeAttribute(attr.name);
          });
          walk(child);
        }
      });
    };
    walk(parsed.body);
    return parsed.body.innerHTML;
  } catch {
    return escapeHtml(dirtyHtml);
  }
}


/* ============================================================================
   IMAGE COMPRESSION HELPER (ENFORCES FIRESTORE < 850KB SAFE LIMIT)
   ============================================================================ */
async function hashGmPasscode(roomCode, rawCode) {
    const input = `${String(roomCode || '').trim()}::${String(rawCode || '').trim()}`;
    if (typeof crypto !== 'undefined' && crypto.subtle) {
        const buf = await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(input)
        );
        return Array.from(new Uint8Array(buf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }
    return `plain:${input}`;
}
function compressImageFileToDataUrlStatic(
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
        if (out.length > 820_000) {
          out = usePng
            ? canvas.toDataURL('image/webp', 0.82)
            : canvas.toDataURL('image/jpeg', 0.65);
        }
        if (out.length > 900_000) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.round(w * 0.7);
          smallCanvas.height = Math.round(h * 0.7);
          const sCtx = smallCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
            out = usePng
              ? smallCanvas.toDataURL('image/webp', 0.8)
              : smallCanvas.toDataURL('image/jpeg', 0.65);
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

/* 움직이는 이미지(APNG · GIF · WebP 애니메이션)는 캔버스로 다시 그리면 멈춘 그림이 되므로 원본 그대로 쓴다 */
function rawFileToDataUrl(file) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => resolve('');
    r.readAsDataURL(file);
  });
}
async function compressImageFileToDataUrl(file, ...rest) {
  // 문서 안에 넣는 경우라 용량 제한(700KB) 안쪽일 때만 원본 유지
  if (file && file.size <= 700 * 1024 && (await isAnimatedImageFile(file))) return rawFileToDataUrl(file);
  return compressImageFileToDataUrlStatic(file, ...rest);
}
async function resizeImageFileToBlob(file, ...rest) {
  if (file && file.size <= 9 * 1024 * 1024 && (await isAnimatedImageFile(file))) return file;
  return resizeImageFileToBlobStatic(file, ...rest);
}

/* ============================================================================
   ★ v7: FIREBASE STORAGE 이미지 업로드 (실패하면 예전처럼 문서 안에 저장)
   ============================================================================ */
let storageUnavailableReason = '';

function resizeImageFileToBlobStatic(file, maxW, maxH, quality = 0.9) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxW || h > maxH) {
          const r = Math.min(maxW / w, maxH / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx || !canvas.toBlob) return resolve(file);
        ctx.drawImage(img, 0, 0, w, h);
        const keepAlpha = /png|webp|gif/i.test(file.type || '');
        canvas.toBlob(
          (blob) => resolve(blob || file),
          keepAlpha ? 'image/webp' : 'image/jpeg',
          quality
        );
      };
      img.onerror = () => resolve(file);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

/**
 * 이미지 파일을 Storage에 올리고 주소(https)를 돌려줌.
 * Storage가 꺼져 있거나 권한이 없으면 inlineOpts 크기로 압축한 data URL을 돌려줌.
 */
async function storeImageFile(file, { roomId, kind, inlineOpts = [1024, 1024, 0.8, false], maxEdge = 2400 }) {
  if (!file) return { url: '', where: 'none' };
  if (storage && auth?.currentUser && !storageUnavailableReason) {
    try {
      const animated = await isAnimatedImageFile(file);
      const small = animated
        ? file.size <= 9 * 1024 * 1024
        : file.size <= 3 * 1024 * 1024 && /image\/(png|jpe?g|webp|gif)/i.test(file.type || '');
      const blob = small ? file : await resizeImageFileToBlob(file, maxEdge, maxEdge, 0.9);
      const ext = (blob.type || file.type || 'image/png').split('/')[1].replace('jpeg', 'jpg') || 'png';
      const safeRoom = String(roomId || 'room').replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = `vtt/${APP_NAMESPACE}/${safeRoom}/${kind}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const r = storageRef(storage, path);
      await withTimeout(uploadBytes(r, blob, { contentType: blob.type || file.type || 'image/png' }), 30000);
      const url = await withTimeout(getDownloadURL(r), 15000);
      return { url, where: 'storage' };
    } catch (err) {
      storageUnavailableReason =
        err?.code === 'storage/unauthorized'
          ? 'Storage 보안 규칙 권한이 없어요'
          : err?.code === 'storage/unknown' || err?.code === 'storage/bucket-not-found' || err?.code === 'storage/project-not-found'
          ? 'Storage가 아직 켜져 있지 않아요'
          : err?.message || 'Storage 업로드 실패';
    }
  }
  const [w, h, q, j] = inlineOpts;
  const url = await compressImageFileToDataUrl(file, w, h, q, j);
  return { url, where: 'inline' };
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
  { id: 'gm', label: 'GM', roleName: '키퍼 (GM)', color: '#0047ff' },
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
    color: '#0047ff',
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
    senderName: '시스템',
    senderColor: '#0047ff',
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
    title: '대성공 연출',
    subtitle: '진실의 파편이 선명하게 드러납니다.',
    keyword: '대성공',
    layout: 'banner',
    duration: 4,
    accentColor: '#0047ff',
    imageUrl: '',
  },
  {
    id: 'ci-fumble',
    title: '대실패 연출',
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
      badgeColor: '#0047ff',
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
  const units = Math.floor(Math.random() * 10);
  const tensRolls = [];
  for (let i = 0; i <= Math.abs(clampedBp); i++) {
    tensRolls.push(Math.floor(Math.random() * 10) * 10);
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

/** ★ v21: 피해 보너스 {DB} 를 식 안에서 부호까지 맞춰 바꿔요 (1d3+{DB} → 1d3+1d6 / 1d3-1 / 1d3) */
const CCF_DB_RE = /([+-]?)\s*\{\s*(?:DB|피해\s*보너스|데미지\s*보너스|ダメージボーナス)\s*\}/gi;
function ccfApplyDb(expr, ch) {
  if (!ch || !CCF_DB_RE.test(expr)) return expr;
  CCF_DB_RE.lastIndex = 0;
  const db = String(computeCoc7eDerivedStats(ch.stats).db || '0').trim();
  return expr.replace(CCF_DB_RE, (whole, op) => {
    if (!db || db === '0') return '';
    const neg = db.startsWith('-');
    const body = db.replace(/^[+-]/, '');
    const negative = op === '-' ? !neg : neg; /* '-' 앞에 붙은 {DB}는 부호를 뒤집어요 */
    if (!op && !negative) return body;
    return `${negative ? '-' : '+'}${body}`;
  });
}

function parseAndRollChatCommand(rawInput, activeChar, opts = {}) {
  let trimmed = rawInput.trim();
  if (!trimmed) return { isDice: false };

  // 0-a. 코코포리아식 {관찰력} {SAN} 같은 참조를 현재 값으로 바꾸기
  if (activeChar) trimmed = ccfApplyDb(trimmed, activeChar);
  if (activeChar && /\{[^}]+\}/.test(trimmed)) {
    trimmed = trimmed.replace(/\{([^}]+)\}/g, (whole, key) => {
      const v = resolveCharValue(activeChar, key.trim());
      return v === null ? whole : String(v);
    });
  }

  // 0-b. ★ v7 성장 판정: /성장 (체크된 기능마다 1d100 > 기능치면 +1d10)
  if (/^\/(성장|growth)$/i.test(trimmed) && activeChar) {
    const skills = [...(activeChar.skills || [])];
    const lines = [];
    let improved = 0;
    let sanGain = 0;
    skills.forEach((sk, i) => {
      if (!sk.checked) return;
      const cur = Number(sk.value) || 0;
      const r = Math.floor(Math.random() * 100) + 1;
      if (r > cur || r > 95) {
        const gain = Math.floor(Math.random() * 10) + 1;
        const nv = cur + gain;
        if (cur < 90 && nv >= 90) {
          sanGain += Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1;
        }
        improved += 1;
        lines.push(`${sk.name} ${cur}→${nv} (1d100=${r}, +${gain})`);
        skills[i] = { ...sk, value: nv, checked: false };
      } else {
        lines.push(`${sk.name} 그대로 ${cur} (1d100=${r})`);
        skills[i] = { ...sk, checked: false };
      }
    });
    if (!lines.length) {
      return {
        isDice: false,
        diceResult: {
          formula: '성장 판정',
          total: 0,
          tier: '성장 체크된 기능이 없어요',
          success: false,
          badgeColor: '#64748b',
          dieSides: 100,
        },
      };
    }
    const curSan = Number(activeChar.san) || 0;
    const maxSan = Number(activeChar.maxSan) || 99;
    return {
      isDice: false,
      skillsPatch: skills,
      ...(sanGain ? { resourcePatch: { key: 'san', value: Math.min(maxSan, curSan + sanGain), delta: sanGain } } : {}),
      diceResult: {
        formula: `성장 판정 · ${lines.join(' / ')}`,
        total: improved,
        tier: `${improved}개 성장${sanGain ? ` · 90% 달성 SAN +${sanGain}` : ''}`,
        success: improved > 0,
        badgeColor: improved > 0 ? '#16a34a' : '#64748b',
        dieSides: 100,
      },
    };
  }

  // 0. 코코포리아식 리소스 명령 (:HP-1d3, :SAN-1, :MP+2, :행운=50)
  const resourceCmd = parseResourceCommand(trimmed, activeChar);
  if (resourceCmd) return resourceCmd;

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

    // 3. Luck Spend: /luck 12 (주사위 굴림이 아니므로 isDice: false, 카드만 출력)
    const luckMatch = trimmed.match(/^\/luck\s+(\d+)(?:\s+(.*))?$/i);
    if (luckMatch && activeChar) {
        const spend = Math.max(1, parseInt(luckMatch[1], 10));
        const currentLuck = Number(activeChar.luck) || 0;
        if (spend > currentLuck) {
            return {
                isDice: false,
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
            isDice: false,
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

    // 4. Opposed Check: /opposed 65 vs 50 (양쪽 개별 굴림이므로 3D 생략, 카드만 출력)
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
            outcome =
                tA > tB
                    ? '능동측 승리 (기능치 우위)'
                    : tB > tA
                        ? '대항측 승리 (기능치 우위)'
                        : '동점 무승부';
        }
        return {
            isDice: false,
            diceResult: {
                formula: `대항 판정: 능동(${rA}<=${tA} ${evA.tier}) vs 대항(${rB}<=${tB} ${evB.tier})`,
                total: rA,
                tier: outcome,
                success: evA.rank >= evB.rank && evA.success,
                badgeColor: '#0047ff',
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
        formula: `합동 판정 1d100 <= ${t1} & ${t2} (${ev1.tier} / ${ev2.tier})`,
        total: roll,
        tier: bothPass ? '합동 판정 모두 성공' : '합동 판정 실패',
        success: bothPass,
        badgeColor: bothPass ? '#16a34a' : '#64748b',
        dieSides: 100,
      },
    };
  }

  // 6. Standard CoC CC Command: CC<=65, CC1<=65, CC-1<=65, CCB<=65, CCP<=65
  const ccMatch = trimmed.match(
    /^CC([BP]?[+-]?\d*)?\s*<=\s*(\d+)(?:\s+(.*))?$/i
  );
  if (ccMatch) {
    const bpRaw = (ccMatch[1] || '').toUpperCase();
    let bp = 0;
    if (bpRaw === 'B') bp = 1;
    else if (bpRaw === 'P') bp = -1;
    else if (bpRaw.startsWith('B')) bp = parseInt(bpRaw.slice(1) || '1', 10) || 1;
    else if (bpRaw.startsWith('P'))
      bp = -(Math.abs(parseInt(bpRaw.slice(1) || '1', 10)) || 1);
    else if (bpRaw) bp = parseInt(bpRaw, 10) || 0;

    const targetVal = parseInt(ccMatch[2], 10);
    const labelNote = ccMatch[3] ? ` [${ccMatch[3]}]` : '';
    const rolled = rollCoc1d100WithBonusPenalty(bp);
    // ★ v9: 연출 테스트용 고정 굴림
    const forced = Number(opts.forceRoll) || 0;
    const roll = forced ? forced : rolled.roll;
    const candidates = forced ? [forced] : rolled.candidates;
    const extraTens = forced ? [] : rolled.extraTens;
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

  // 7. Generic Dice Expression: /r XdY+Z <= T or d100
  const cmdMatch = trimmed.match(
    /^(?:\/r(?:oll)?\s+)?(\d*)d(\d+)(?:([+-])(\d+))?(?:\s*<=\s*(\d+))?(?:\s+(.*))?$/i
  );
  if (cmdMatch) {
    const count = cmdMatch[1]
      ? Math.min(20, Math.max(1, parseInt(cmdMatch[1], 10)))
      : 1;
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
    let badgeColor = '#0047ff';
    if (targetVal !== null) {
      if (count === 1 && sides === 100 && !modSign) {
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
      },
    };
  }

  // 8. 여러 항 주사위: /r 1d3+1d4+2
  const multiDice = parseMultiDiceCommand(trimmed);
  if (multiDice) return multiDice;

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
   ★ v10: 시나리오 대본 읽기 — 장(#), 명령([...]), 대사(이름: 말), GM 메모(//)
   ============================================================================ */
const SCENARIO_SAMPLE = `# 1장. 저택 도착
// GM 메모: 이 줄은 채팅에 보내지 않아요.
[BGM: 저택]
육중한 참나무 문이 낮은 신음 소리를 내며 열립니다.
[효과음: 문 열리는 소리]
어두운 복도 너머로 희미한 촛불 그림자가 일렁입니다.
집사: **어서 오십시오.** 주인님께서 기다리고 계십니다.
[조사: 조사 지점 1]
[멈춤]

# 2장. 서재
[장면: 서재]
책장 사이로 오래된 종이 냄새가 풍깁니다.
[핸드아웃: 낡은 일기장]`;

/* ★ v19: 서브 장 — 제목 앞에 [서브] / 서브: 를 붙이면 메인 흐름에서 건너뛰고 분기로만 들어가요 */
const SCN_SUB_RE = /^(?:[\[【(]\s*(?:서브|sub|side)\s*[\]】)]|(?:서브|sub|side)\s*[:：])\s*/i;
function scnSubInfo(title) {
  const t = String(title || '').trim();
  const m = t.match(SCN_SUB_RE);
  return m ? { sub: true, name: t.slice(m[0].length).trim() || t } : { sub: false, name: t };
}
function parseScenarioScript(text) {
  const rows = [];
  const chapters = [];
  String(text || '')
    .split('\n')
    .forEach((rawLine, i) => {
      const raw = rawLine.replace(/\s+$/, '');
      const t = raw.trim();
      let row;
      if (!t) row = { kind: 'blank' };
      else if (/^\/\//.test(t)) row = { kind: 'comment', text: t.replace(/^\/\/\s?/, '') };
      else if (/^#{1,3}\s*/.test(t) || /^■\s*/.test(t)) {
        const title = t.replace(/^#{1,3}\s*|^■\s*/, '').trim() || `장 ${chapters.length + 1}`;
        row = { kind: 'heading', text: title };
        chapters.push({ row: i, title, ...scnSubInfo(title) });
      } else {
        const dm = t.match(/^\[\s*([^:\]：]+?)\s*(?:[:：]\s*([^\]]*))?\]$/);
        if (dm) row = { kind: 'directive', cmd: dm[1].trim(), arg: (dm[2] || '').trim(), text: t };
        else {
          const sm = t.match(/^([^\s:：[\]*]{1,16})\s*[:：]\s+(.+)$/);
          row = sm ? { kind: 'line', speaker: sm[1], body: sm[2], text: t } : { kind: 'line', text: t };
        }
      }
      rows.push({ ...row, i, raw });
    });
  let mainNo = 0;
  let subNo = 0;
  chapters.forEach((c) => {
    if (c.sub) {
      subNo += 1;
      c.no = 0;
      c.subNo = subNo;
      c.parent = mainNo;
    } else {
      mainNo += 1;
      c.no = mainNo;
    }
  });
  const sendable = rows.filter((r) => r.kind === 'line' || r.kind === 'directive').map((r) => r.i);
  return { rows, chapters, sendable, mainCount: mainNo };
}

function scenarioChapterAt(chapters, rowIdx) {
  let idx = -1;
  chapters.forEach((c, k) => {
    if (c.row <= rowIdx) idx = k;
  });
  return idx;
}

/* ============================================================================
   ★ v15: PDF 시나리오 가져오기 — 글 추출(pdf.js) → 대본 형식 변환 → 원문 쪽 추적
   ============================================================================ */
let pdfJsPromise = null;
function loadPdfJs() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfJsPromise) {
    pdfJsPromise = new Promise((resolve) => {
      const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
      const script = document.createElement('script');
      script.src = base + 'pdf.min.js';
      script.async = true;
      script.onload = () => {
        const lib = window.pdfjsLib;
        if (lib) lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
        resolve(lib || null);
      };
      script.onerror = () => {
        pdfJsPromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    });
  }
  return pdfJsPromise;
}

/** PDF 한 쪽의 글자 조각들을 "줄"로 묶어요 (위→아래, 왼→오른) */
function groupPdfLines(items) {
  const src = items
    .filter((it) => it && typeof it.str === 'string' && it.transform)
    .map((it) => ({
      str: it.str,
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
      h: Math.abs(it.height) || Math.abs(it.transform[3]) || 10,
    }))
    .filter((it) => it.str !== '');
  src.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  src.forEach((it) => {
    const last = rows[rows.length - 1];
    if (last && Math.abs(it.y - last.y) <= Math.max(2, 0.45 * Math.min(it.h, last.h))) {
      last.items.push(it);
      last.h = Math.max(last.h, it.h);
    } else rows.push({ y: it.y, h: it.h, items: [it] });
  });
  return rows
    .map((r) => {
      r.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prev = null;
      r.items.forEach((it) => {
        if (prev) {
          const gap = it.x - (prev.x + prev.w);
          if (gap > 0.25 * r.h && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
        }
        text += it.str;
        prev = it;
      });
      const first = r.items[0];
      const lastIt = r.items[r.items.length - 1];
      return { text: text.replace(/\s+/g, ' ').trim(), x: first.x, x2: lastIt.x + lastIt.w, y: r.y, h: r.h };
    })
    .filter((l) => l.text);
}

async function extractPdfPages(file, onProgress) {
  const lib = await loadPdfJs();
  if (!lib) throw new Error('pdfjs-load');
  const buf = await file.arrayBuffer();
  const pdf = await lib.getDocument({ data: buf }).promise;
  const limit = Math.min(pdf.numPages, 400);
  const pages = [];
  let chars = 0;
  for (let p = 1; p <= limit; p += 1) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const lines = groupPdfLines(tc.items);
    chars += lines.reduce((n, l) => n + l.text.length, 0);
    pages.push({ n: p, lines, width: vp.width, height: vp.height });
    if (onProgress) onProgress(p, limit);
  }
  return { pages, total: pdf.numPages, chars, truncated: pdf.numPages > limit };
}

const PDF_HEADING_RE =
  /^(?![^]*[.!?。！？…]["”」』]?$)(?:제\s*\d+\s*[장화막부절](?![가-힣])|\d+\s*[장화막](?![가-힣])|chapter\s*\d+|prologue\b|epilogue\b|프롤로그(?![가-힣])|에필로그(?![가-힣])|막간(?![가-힣])|오프닝(?![가-힣])|엔딩(?![가-힣])|[■◆●▶◼]\s*\S|【[^】]{1,30}】)[^]*$/i;
const PDF_PAGENUM_RE = /^[-–—\s]*\d{1,4}[-–—\s]*$|^\d+\s*\/\s*\d+$|^p\.?\s*\d+$/i;
const PDF_TERM_RE = /[.!?。！？…]["”」』’')）]?$|[다요죠음함][.]?$/;

function joinPdfText(a, b, noSpace) {
  if (noSpace) return a + b;
  if (/[\u3040-\u30ff\u4e00-\u9fff、。]$/.test(a) && /^[\u3040-\u30ff\u4e00-\u9fff]/.test(b)) return a + b;
  return `${a} ${b}`;
}

function splitLongText(text, max) {
  if (!max || text.length <= max) return [text];
  const sentences = text.match(/[^.!?。！？…]+[.!?。！？…]+["”」』’')）]*\s*|[^.!?。！？…]+$/g) || [text];
  const out = [];
  let cur = '';
  sentences.forEach((s) => {
    if (cur && (cur + s).length > max) {
      out.push(cur.trim());
      cur = s;
    } else cur += s;
  });
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** 추출한 쪽들을 시나리오 대본 글로 바꿔요. opts로 머리글 제거·문단 잇기·장 제목·대사 형식·쪽 표시를 고를 수 있어요. */
function pdfPagesToScript(pages, opts) {
  const o = { stripRunning: true, joinWrapped: true, wrapJoin: 'space', headings: true, dialogue: true, pageMarks: true, splitLong: 160, ...(opts || {}) };
  const pageCount = pages.length;
  /* 1) 머리글 · 쪽번호 제거 */
  const keyOf = (t) => t.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const seen = new Map();
  pages.forEach((pg) => {
    const ks = new Set(pg.lines.map((l) => keyOf(l.text)));
    ks.forEach((k) => seen.set(k, (seen.get(k) || 0) + 1));
  });
  const band = (pg, l) => l.y > pg.height * 0.85 || l.y < pg.height * 0.15;
  const cleaned = pages.map((pg) => ({
    ...pg,
    lines: pg.lines.filter((l) => {
      if (!o.stripRunning) return true;
      if (band(pg, l) && PDF_PAGENUM_RE.test(l.text)) return false;
      if (pageCount >= 2 && band(pg, l) && l.text.length < 60 && (seen.get(keyOf(l.text)) || 0) >= Math.max(2, Math.ceil(pageCount * 0.5))) return false;
      return true;
    }),
  }));
  /* 2) 줄 → 문단 */
  const paras = [];
  let prevLine = null;
  cleaned.forEach((pg) => {
    const ls = pg.lines;
    if (!ls.length) return;
    const steps = [];
    for (let i = 1; i < ls.length; i += 1) {
      const d = ls[i - 1].y - ls[i].y;
      if (d > 0) steps.push(d);
    }
    steps.sort((a, b) => a - b);
    const step = steps.length ? steps[Math.floor(steps.length / 2)] : ls[0].h * 1.4;
    const left = Math.min(...ls.map((l) => l.x));
    const right = Math.max(...ls.map((l) => l.x2));
    const width = Math.max(1, right - left);
    ls.forEach((l, i) => {
      const prevSamePage = i > 0 ? ls[i - 1] : null;
      let brk = !prevLine || !o.joinWrapped;
      if (!brk) {
        const pText = paras[paras.length - 1].text;
        if (prevSamePage && prevSamePage.y - l.y > step * 1.5) brk = true;
        else if (prevSamePage && prevSamePage.x2 < right - width * 0.12) brk = true;
        else if (l.x > left + l.h * 0.6 && PDF_TERM_RE.test(pText)) brk = true;
        else if (/^[「『“"'‘]/.test(l.text) && PDF_TERM_RE.test(pText)) brk = true;
        else if (PDF_HEADING_RE.test(l.text) && l.text.length <= 40) brk = true;
        else if (PDF_HEADING_RE.test(pText) && pText.length <= 40) brk = true;
        else if (/^\[.+\]$|^\/\//.test(l.text) || /^\[.+\]$|^\/\//.test(pText)) brk = true;
      }
      if (brk) paras.push({ text: l.text, page: pg.n });
      else {
        const last = paras[paras.length - 1];
        last.text = joinPdfText(last.text, l.text, o.wrapJoin === 'none');
      }
      prevLine = l;
    });
  });
  /* 3) 문단 → 대본 줄 */
  const out = [];
  let lastMark = 0;
  let chapters = 0;
  let count = 0;
  paras.forEach((para) => {
    let t = para.text.replace(/\s+/g, ' ').trim();
    if (!t) return;
    if (o.pageMarks && para.page > lastMark) {
      out.push(`// ── p.${para.page} ──`);
      lastMark = para.page;
    }
    if (o.headings && t.length <= 40 && PDF_HEADING_RE.test(t) && !/^\[/.test(t)) {
      out.push('', `# ${t.replace(/^#+\s*/, '')}`);
      chapters += 1;
      return;
    }
    if (o.dialogue) {
      const dm = t.match(/^([^\s「『“"'\[\]:：]{1,12})\s*[「『“"](.+?)[」』”"]$/);
      if (dm) t = `${dm[1]}: ${dm[2]}`;
    }
    const isSpecial = /^\[.+\]$|^\/\//.test(t) || /^[^\s:：]{1,16}[:：]\s/.test(t);
    (isSpecial ? [t] : splitLongText(t, o.splitLong)).forEach((piece) => {
      out.push(piece);
      count += 1;
    });
  });
  return { text: out.join('\n').replace(/^\n+/, ''), chapters, lines: count };
}

/** 대본 글에서 "// ── p.N ──" 쪽 표시를 찾아요 */
function scenarioPageMarks(rows) {
  const marks = [];
  rows.forEach((r) => {
    if (r.kind !== 'comment') return;
    const m = String(r.text || '').match(/^[─\-–]+\s*p\.(\d+)/);
    if (m) marks.push({ row: r.i, page: Number(m[1]) });
  });
  return marks;
}

/** PDF에서 뽑은 글을 대본으로 바꿔 보고 고친 뒤 불러오는 패널 */
function PdfImportPanel({ info, onApply, onClose }) {
  const [opts, setOpts] = useState({ stripRunning: true, joinWrapped: true, wrapJoin: 'space', headings: true, dialogue: true, pageMarks: true, splitLong: 160 });
  const built = useMemo(() => pdfPagesToScript(info.pages, opts), [info, opts]);
  const [text, setText] = useState(built.text);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    setText(built.text);
    setEdited(false);
  }, [built]);
  const setOpt = (k, v) => setOpts((o) => ({ ...o, [k]: v }));
  const chk = (k, label, hint) => (
    <label className="flex items-start gap-1.5 cursor-pointer" title={hint}>
      <input type="checkbox" className="mt-0.5 accent-[#1f4bff]" checked={!!opts[k]} onChange={(e) => setOpt(k, e.target.checked)} />
      <span>{label}</span>
    </label>
  );
  const empty = info.chars < 20;
  const lineCount = text.split('\n').filter((l) => l.trim() && !/^\/\//.test(l.trim()) && !/^#/.test(l.trim())).length;
  const chapterCount = text.split('\n').filter((l) => /^#{1,3}\s*\S/.test(l.trim())).length;
  return (
    <div className="pdf-import border border-[#1f4bff]/50 bg-white text-slate-800 p-2.5 space-y-2 rounded-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="font-black text-[12px] truncate">📄 {info.name}</div>
        <button type="button" onClick={onClose} className="px-2 py-0.5 border border-slate-300 text-[10px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600">
          닫기
        </button>
      </div>
      <div className="text-[10px] text-slate-500">
        {info.total}쪽{info.truncated ? ' (앞 400쪽만)' : ''} · 글자 {info.chars.toLocaleString()}자 → 장 {chapterCount}개 · 보낼 줄 {lineCount}개
      </div>
      {empty ? (
        <div className="p-2 bg-amber-50 border border-amber-300 text-[11px] text-amber-900 leading-relaxed">
          이 PDF에서 글을 거의 찾지 못했어요. 그림(스캔)으로 된 PDF는 글자로 읽을 수 없어요. 글자를 복사할 수 있는 PDF(또는 txt)를 써 주세요.
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {chk('stripRunning', '머리글 · 쪽번호 지우기', '모든 쪽에 반복되는 머리글과 쪽번호를 빼요')}
        {chk('joinWrapped', '줄바꿈 이어 문단 만들기', 'PDF는 줄마다 끊겨 있어서, 한 문단으로 이어 붙여요')}
        {chk('headings', '장 제목 찾기 (# 장)', '제1장, Chapter 1, ■ 제목 같은 줄을 장으로 만들어요')}
        {chk('dialogue', '이름「말」 → 이름: 말', '대사를 채팅 발언 형식으로 바꿔요')}
        {chk('pageMarks', '원문 쪽 표시 넣기 (// p.N)', '진행 중 원문 몇 쪽인지 따라가고 쪽으로 이동할 수 있어요')}
        <label className="flex items-center gap-1.5" title="한 문단이 너무 길면 문장 단위로 잘라 채팅에 알맞게 보내요">
          <span>긴 문단 나누기</span>
          <select className="border border-slate-300 bg-white text-[11px] px-1 py-0.5" value={opts.splitLong} onChange={(e) => setOpt('splitLong', Number(e.target.value))}>
            <option value={0}>안 나눔</option>
            <option value={100}>100자</option>
            <option value={160}>160자</option>
            <option value={260}>260자</option>
          </select>
        </label>
        {opts.joinWrapped ? (
          <label className="flex items-center gap-1.5 col-span-2" title="줄 끝에서 단어가 끊긴 PDF(글자 단위 줄바꿈)라면 '붙이기'를 고르세요">
            <span>줄이 이어지는 곳</span>
            <select className="border border-slate-300 bg-white text-[11px] px-1 py-0.5" value={opts.wrapJoin} onChange={(e) => setOpt('wrapJoin', e.target.value)}>
              <option value="space">띄어쓰기 넣기 (단어 단위 줄바꿈)</option>
              <option value="none">그냥 붙이기 (글자 단위 줄바꿈)</option>
            </select>
          </label>
        ) : null}
      </div>
      <div>
        <div className="text-[10px] font-bold text-slate-500 mb-0.5">
          변환 결과 — 여기서 바로 고칠 수 있어요{edited ? ' (옵션을 바꾸면 다시 만들어져요)' : ''}
        </div>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setEdited(true);
          }}
          spellCheck={false}
          className="w-full h-52 p-2 text-[11px] leading-relaxed font-mono border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:border-[#1f4bff]"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={!text.trim()} onClick={() => onApply(text, 'replace')} className="px-2.5 py-1 bg-[#0047ff] text-white font-black text-[11px] disabled:opacity-40">
          이 내용으로 시나리오 바꾸기
        </button>
        <button type="button" disabled={!text.trim()} onClick={() => onApply(text, 'append')} className="px-2.5 py-1 border border-[#1f4bff] text-[#1f4bff] font-black text-[11px] disabled:opacity-40">
          지금 시나리오 뒤에 이어 붙이기
        </button>
      </div>
    </div>
  );
}


/* ============================================================================
   ★ v17: 시나리오 편집기 — 장(챕터) 나누기 · 옮기기 · 점검 (글 자체를 다루는 순수 함수들)
   ============================================================================ */
function scnIsHeading(t) {
  return /^#{1,3}\s*/.test(t) || /^■\s*/.test(t);
}
function scnHeadingTitle(t) {
  return t.replace(/^#{1,3}\s*|^■\s*/, '').trim();
}
function scnBlocks(lines) {
  const heads = [];
  lines.forEach((l, i) => {
    if (scnIsHeading(l.trim())) heads.push(i);
  });
  const blocks = heads.map((h, k) => ({
    start: h,
    end: k + 1 < heads.length ? heads[k + 1] : lines.length,
    title: scnHeadingTitle(lines[h].trim()) || `장 ${k + 1}`,
  })).map((b) => ({ ...b, ...scnSubInfo(b.title) }));
  return { preEnd: heads.length ? heads[0] : lines.length, blocks };
}
function scnStat(lines, start, end) {
  let n = 0;
  let chars = 0;
  for (let i = start; i < end; i += 1) {
    const t = lines[i].trim();
    if (!t || /^\/\//.test(t) || scnIsHeading(t)) continue;
    n += 1;
    chars += t.length;
  }
  return { n, chars };
}
function scnTrimEnd(s) {
  return s.replace(/\s+$/, '');
}
function scnMoveBlock(text, k, dir) {
  const lines = text.split('\n');
  const { preEnd, blocks } = scnBlocks(lines);
  const j = k + dir;
  if (k < 0 || j < 0 || j >= blocks.length) return text;
  const segs = blocks.map((b) => {
    const sg = lines.slice(b.start, b.end);
    while (sg.length > 1 && sg[sg.length - 1].trim() === '') sg.pop();
    sg.push('');
    return sg;
  });
  [segs[k], segs[j]] = [segs[j], segs[k]];
  return scnTrimEnd([...lines.slice(0, preEnd), ...segs.flat()].join('\n'));
}
function scnRenameBlock(text, k, title) {
  const lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  if (!blocks[k]) return text;
  lines[blocks[k].start] = `# ${String(title).trim() || blocks[k].title}`;
  return lines.join('\n');
}
function scnMergePrev(text, k) {
  const lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  if (!blocks[k]) return text;
  lines.splice(blocks[k].start, 1);
  return lines.join('\n');
}
function scnDeleteBlock(text, k) {
  const lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  if (!blocks[k]) return text;
  lines.splice(blocks[k].start, blocks[k].end - blocks[k].start);
  return lines.join('\n');
}
function scnInsertHeading(text, lineIdx, title) {
  const lines = text.split('\n');
  const at = Math.max(0, Math.min(lines.length, lineIdx));
  const add = at > 0 && lines[at - 1].trim() !== '' ? ['', `# ${title}`] : [`# ${title}`];
  lines.splice(at, 0, ...add);
  return lines.join('\n');
}
/* 제목 모양(제1장 · Chapter 1 · 프롤로그 …)인 줄을 장으로 */
function scnPlanTitleShape(text) {
  const out = [];
  const titles = [];
  text.split('\n').forEach((l) => {
    const t = l.trim();
    const ok =
      t && t.length <= 40 && !scnIsHeading(t) && !/^\[|^\/\//.test(t) && !/^[^\s:：]{1,16}[:：]\s/.test(t) && PDF_HEADING_RE.test(t);
    if (ok) {
      if (out.length && out[out.length - 1].trim()) out.push('');
      out.push(`# ${t}`);
      titles.push(t);
    } else out.push(l);
  });
  return { text: out.join('\n'), titles };
}
/* --- , *** , ◇◇◇ 같은 구분선을 장으로 */
function scnPlanSeparator(text) {
  const lines = text.split('\n');
  let k = scnBlocks(lines).blocks.length;
  const titles = [];
  const out = lines.map((l) => {
    const t = l.trim();
    if (/^([-–—=_~*]{3,}|(\*\s+){2,}\*|[◇◆□○●]{2,}|#{4,})$/.test(t)) {
      k += 1;
      titles.push(`${k}장`);
      return `# ${k}장`;
    }
    return l;
  });
  return { text: out.join('\n'), titles };
}
/* 너무 긴 장을 비슷한 분량으로 쪼개기 (장당 약 N줄) */
function scnPlanLength(text, N) {
  const lines = text.split('\n');
  const { preEnd, blocks } = scnBlocks(lines);
  const res = [];
  const titles = [];
  const limit = Math.max(5, N);
  const emit = (start, end, title, hasHead) => {
    const n = scnStat(lines, start, end).n;
    if (n <= limit * 1.25) {
      res.push(...lines.slice(start, end));
      return;
    }
    const sIdx = [];
    for (let i = start; i < end; i += 1) {
      const t = lines[i].trim();
      if (t && !/^\/\//.test(t) && !scnIsHeading(t)) sIdx.push(i);
    }
    const parts = Math.ceil(n / limit);
    const per = Math.ceil(n / parts);
    const splits = [];
    for (let p = 1; p < parts; p += 1) {
      const target = sIdx[Math.min(p * per, sIdx.length - 1)];
      let at = target;
      for (let j = target - 1; j >= Math.max(start + 1, target - 6); j -= 1) {
        if (lines[j].trim() === '') {
          at = j + 1;
          break;
        }
      }
      if (splits.length && at <= splits[splits.length - 1] + 1) continue;
      splits.push(at);
    }
    const whole = !hasHead && blocks.length === 0;
    if (whole) {
      res.push('# 1장', '');
      titles.push('1장');
    }
    let cursor = start;
    splits.forEach((at, p) => {
      res.push(...lines.slice(cursor, at));
      if (res.length && res[res.length - 1].trim()) res.push('');
      const nm = whole ? `${p + 2}장` : `${title} (${p + 2})`;
      res.push(`# ${nm}`);
      titles.push(nm);
      cursor = at;
    });
    res.push(...lines.slice(cursor, end));
  };
  if (preEnd > 0 && scnStat(lines, 0, preEnd).n > 0) emit(0, preEnd, '도입', false);
  else res.push(...lines.slice(0, preEnd));
  blocks.forEach((b) => emit(b.start, b.end, b.title, true));
  return { text: res.join('\n'), titles };
}
/* PDF에서 가져온 원문 쪽 표시(p.N) K쪽마다 장으로 */
function scnPlanPage(text, K) {
  const parsed = parseScenarioScript(text);
  const marks = scenarioPageMarks(parsed.rows);
  const lines = text.split('\n');
  const step = Math.max(1, K);
  const picks = [];
  let nextPage = marks.length ? marks[0].page : 1;
  marks.forEach((m) => {
    if (m.page >= nextPage) {
      let hasHead = false;
      for (let i = m.row + 1; i <= m.row + 3 && i < lines.length; i += 1) {
        if (scnIsHeading(lines[i].trim())) hasHead = true;
      }
      picks.push({ ...m, hasHead });
      nextPage = m.page + step;
    }
  });
  const titles = [];
  const todo = picks.filter((p) => !p.hasHead);
  const base = scnBlocks(lines).blocks.length;
  todo.forEach((p, i) => titles.push(`${base + i + 1}장 (p.${p.page}~)`));
  for (let i = todo.length - 1; i >= 0; i -= 1) {
    const at = todo[i].row;
    const add = at > 0 && lines[at - 1].trim() !== '' ? ['', `# ${titles[i]}`] : [`# ${titles[i]}`];
    lines.splice(at, 0, ...add);
  }
  return { text: lines.join('\n'), titles };
}
function scnRenumber(text) {
  let n = 0;
  return text
    .split('\n')
    .map((l) => {
      const t = l.trim();
      if (!scnIsHeading(t)) return l;
      if (scnSubInfo(scnHeadingTitle(t)).sub) return l;
      n += 1;
      const title = scnHeadingTitle(t)
        .replace(/^(?:제\s*)?\d+\s*[장화막부절]\s*[.:·\-]?\s*/, '')
        .replace(/^chapter\s*\d+\s*[.:·\-]?\s*/i, '')
        .trim();
      return title ? `# ${n}장. ${title}` : `# ${n}장`;
    })
    .join('\n');
}
/* k번째 장을 서브 ↔ 메인으로 바꾸기 */
function scnToggleSub(text, k) {
  const lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  const b = blocks[k];
  if (!b) return text;
  const t = lines[b.start].trim();
  const marks = (t.match(/^(#{1,3}\s*|■\s*)/) || ['# '])[0];
  const title = scnHeadingTitle(t);
  lines[b.start] = b.sub ? `${marks}${b.name}` : `${marks}[서브] ${title}`;
  return lines.join('\n');
}
/* 긴 줄(대사 포함)을 문장 단위로 나누기 */
function scnSplitLongLines(text, limit) {
  const parsed = parseScenarioScript(text);
  const lines = text.split('\n');
  let changed = 0;
  const out = lines.map((l, i) => {
    const r = parsed.rows[i];
    if (!r || r.kind !== 'line' || r.text.length <= limit) return l;
    const body = r.speaker ? r.body : r.text;
    const pieces = splitLongText(body, limit);
    if (pieces.length < 2) return l;
    changed += 1;
    return pieces.map((p) => (r.speaker ? `${r.speaker}: ${p}` : p)).join('\n');
  });
  return { text: out.join('\n'), changed };
}
/* ============================================================================
   ★ v18: 분기/이동 · 장별 준비 메모 · 미리 듣기(드라이런) · 버전 기록 · 내보내기
   ============================================================================ */
const SCN_CMD_GROUPS = {
  pause: ['멈춤', '대기', 'pause', 'stop', '정지'],
  sfx: ['효과음', 'se', 'sfx', '소리'],
  ho: ['핸드아웃', '단서', 'handout'],
  spot: ['조사', '조사지점', 'spot'],
  scene: ['장면', '전환', 'scene'],
  branch: ['분기', '선택', 'branch'],
  goto: ['이동', '점프', 'goto', 'jump'],
};
const SCN_CMD_LABEL = { pause: '멈춤', sfx: '효과음', bgm: 'BGM', cutin: '컷인', scene: '장면', ho: '핸드아웃', spot: '조사 지점', branch: '분기', goto: '이동', unknown: '명령' };
function scnCmdType(cmd) {
  const c = String(cmd || '').replace(/\s+/g, '').toLowerCase();
  if (c === 'bgm') return 'bgm';
  if (c === '컷인') return 'cutin';
  const hit = Object.keys(SCN_CMD_GROUPS).find((k) => SCN_CMD_GROUPS[k].includes(c));
  return hit || 'unknown';
}
function scnSplitBranchArg(arg) {
  const m = String(arg || '').split(/\s*(?:->|→|＞|>)\s*/);
  if (m.length < 2) return { label: String(arg || '').trim(), target: '' };
  return { label: m[0].trim(), target: m.slice(1).join('>').trim() };
}
/* 장 이름 · 번호("3장") · "끝" 으로 이동할 장을 찾아요 */
function scnResolveTarget(parsed, q) {
  const s = String(q || '').trim();
  if (!s) return null;
  if (/^(끝|종료|end)$/i.test(s)) return { row: parsed.rows.length, title: '시나리오 끝', k: -1 };
  const low = s.toLowerCase();
  const ch = parsed.chapters;
  let k = ch.findIndex((c) => c.title.toLowerCase() === low || c.name.toLowerCase() === low);
  if (k < 0) {
    const m = s.match(/^(\d+)\s*장?$/);
    if (m) k = ch.findIndex((c) => !c.sub && c.no === Number(m[1]));
    const sm = s.match(/^서브\s*(\d+)$/);
    if (sm) k = ch.findIndex((c) => c.sub && c.subNo === Number(sm[1]));
  }
  if (k < 0) {
    const bare = low.replace(/^(?:서브|sub|side)\s*[:：]?\s+/, '');
    if (bare !== low && bare) k = ch.findIndex((c) => c.sub && (c.name.toLowerCase() === bare || c.name.toLowerCase().includes(bare)));
  }
  if (k < 0) k = ch.findIndex((c) => c.title.toLowerCase().includes(low) || c.name.toLowerCase().includes(low));
  if (k < 0 || !ch[k]) return null;
  return { row: ch[k].row, title: ch[k].title, k };
}
/* 이어진 [분기: …] 줄들을 한 묶음의 선택지로 */
function scnBranchGroup(parsed, rowIdx) {
  const rows = parsed.rows;
  const options = [];
  let last = rowIdx;
  for (let j = rowIdx; j < rows.length; j += 1) {
    const r = rows[j];
    if (r.kind === 'blank' || r.kind === 'comment') continue;
    if (r.kind === 'directive' && scnCmdType(r.cmd) === 'branch') {
      const { label, target } = scnSplitBranchArg(r.arg);
      const t = scnResolveTarget(parsed, target);
      options.push({ label: label || target, target, row: t ? t.row : -1, title: t ? t.title : '', i: r.i });
      last = r.i;
      continue;
    }
    break;
  }
  return { options, last };
}
/* 명령 한 줄이 가리키는 대상이 실제로 있는지 */
function scnDirectiveInfo(r, refs, parsed) {
  const type = scnCmdType(r.cmd);
  const arg = String(r.arg || '').trim();
  const q = arg.toLowerCase();
  const has = (list) => (list || []).some((x) => String(x).toLowerCase().includes(q));
  const base = { type, arg, label: SCN_CMD_LABEL[type] || '명령', ok: null, note: '' };
  if (type === 'pause' || type === 'unknown') return { ...base, ok: type === 'pause' ? null : false, note: type === 'unknown' ? '모르는 명령이에요' : '' };
  if (type === 'branch') {
    const { label, target } = scnSplitBranchArg(arg);
    const t = scnResolveTarget(parsed, target);
    if (!target) return { ...base, ok: false, arg: label, note: "'선택지 > 장 이름' 꼴로 써 주세요" };
    return { ...base, ok: !!t, arg: `${label} → ${target}`, note: t ? `→ ${t.title}` : `장 '${target}'을(를) 찾을 수 없어요` };
  }
  if (type === 'goto') {
    const t = scnResolveTarget(parsed, arg);
    return { ...base, ok: !!t, note: t ? `→ ${t.title}` : `장 '${arg}'을(를) 찾을 수 없어요` };
  }
  const list = { sfx: refs.sfx, bgm: refs.bgm, cutin: refs.cutin, scene: refs.scenes, ho: refs.handouts, spot: refs.spots }[type];
  if (!arg) return { ...base, ok: false, note: `${base.label} 이름이 비어 있어요` };
  return { ...base, ok: has(list), note: has(list) ? '' : `${base.label} '${arg}'을(를) 찾을 수 없어요` };
}
/* 시나리오 점검 */
function scnCheck(parsed, refs, opt) {
  const probs = [];
  const longLimit = (opt && opt.longLimit) || 300;
  let emptyFrom = null;
  parsed.rows.forEach((r) => {
    if (r.kind === 'heading') {
      if (emptyFrom !== null) probs.push({ sev: 'warn', row: emptyFrom, msg: '내용이 없는 장이에요' });
      emptyFrom = r.i;
      return;
    }
    if (r.kind === 'line' || r.kind === 'directive') emptyFrom = null;
    if (r.kind === 'directive') {
      const info = scnDirectiveInfo(r, refs, parsed);
      if (info.type === 'unknown') probs.push({ sev: 'err', row: r.i, msg: `모르는 명령이에요: ${r.text}` });
      else if (info.ok === false) probs.push({ sev: 'err', row: r.i, msg: info.note });
      return;
    }
    if (r.kind === 'line') {
      if (/^\[[^\]]*$/.test(r.text)) probs.push({ sev: 'err', row: r.i, msg: '대괄호가 닫히지 않았어요 ( ] 가 없어요 )' });
      if (r.speaker && !/^(나레이션|내레이션|narration|gm|키퍼)$/i.test(r.speaker)) {
        const okChar = (refs.chars || []).some((c) => String(c).trim() === r.speaker || String(c).split(/\s+/)[0] === r.speaker);
        if (!okChar) probs.push({ sev: 'warn', row: r.i, msg: `캐릭터 '${r.speaker}'이(가) 없어서 '${r.speaker}: …' 글자 그대로 보내져요` });
      }
      if (r.text.length > longLimit) probs.push({ sev: 'info', row: r.i, msg: `한 줄이 ${r.text.length}자로 길어요 (채팅으로 보내기엔 길어요)` });
    }
  });
  if (emptyFrom !== null) probs.push({ sev: 'warn', row: emptyFrom, msg: '내용이 없는 장이에요' });
  const hit = new Set();
  parsed.rows.forEach((r) => {
    if (r.kind !== 'directive') return;
    const ty = scnCmdType(r.cmd);
    if (ty === 'goto') {
      const t = scnResolveTarget(parsed, r.arg);
      if (t) hit.add(t.k);
    } else if (ty === 'branch') {
      const t = scnResolveTarget(parsed, scnSplitBranchArg(r.arg).target);
      if (t) hit.add(t.k);
    }
  });
  parsed.chapters.forEach((c, k) => {
    if (c.sub && !hit.has(k)) probs.push({ sev: 'warn', row: c.row, msg: `서브 장 '${c.name}'으로 가는 분기나 이동이 없어서 진행 중에는 건너뛰어져요` });
  });
  return probs;
}

/* ---------- 장별 준비 체크리스트 · 메모 (// 줄로 글 안에 저장돼서 장을 옮겨도 따라가요) ---------- */
const SCN_TODO_RE = /^\/\/\s*\[( |x|X)\]\s*(.*)$/;
const SCN_MEMO_RE = /^\/\/\s*메모\s*[:：]\s*(.*)$/;
function scnNotes(lines, start, end) {
  const memos = [];
  const todos = [];
  for (let i = start + 1; i < end && i < lines.length; i += 1) {
    const t = lines[i].trim();
    const td = t.match(SCN_TODO_RE);
    if (td) todos.push({ line: i, text: td[2], done: td[1] !== ' ' });
    else {
      const mm = t.match(SCN_MEMO_RE);
      if (mm) memos.push({ line: i, text: mm[1] });
    }
  }
  return { memos, todos };
}
function scnToggleTodo(text, lineIdx) {
  const lines = text.split('\n');
  if (!lines[lineIdx]) return text;
  lines[lineIdx] = lines[lineIdx].replace(/\[( |x|X)\]/, (m, a) => (a === ' ' ? '[x]' : '[ ]'));
  return lines.join('\n');
}
function scnRemoveLine(text, lineIdx) {
  const lines = text.split('\n');
  lines.splice(lineIdx, 1);
  return lines.join('\n');
}
function scnAddNote(text, blockIdx, kind, content) {
  const lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  const b = blocks[blockIdx];
  const c = String(content || '').trim();
  if (!b || !c) return text;
  let k = b.start + 1;
  while (k < b.end && (SCN_TODO_RE.test(lines[k].trim()) || SCN_MEMO_RE.test(lines[k].trim()))) k += 1;
  lines.splice(k, 0, kind === 'todo' ? `// [ ] ${c}` : `// 메모: ${c}`);
  return lines.join('\n');
}
function scnSetMemo(text, blockIdx, memoText) {
  let lines = text.split('\n');
  const { blocks } = scnBlocks(lines);
  const b = blocks[blockIdx];
  if (!b) return text;
  const keep = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > b.start && i < b.end && SCN_MEMO_RE.test(lines[i].trim())) continue;
    keep.push(lines[i]);
  }
  lines = keep;
  const add = String(memoText || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `// 메모: ${s}`);
  lines.splice(b.start + 1, 0, ...add);
  return lines.join('\n');
}
/* 장 안에서 쓰는 BGM · 효과음 · 핸드아웃 등 준비물을 자동으로 모아요 */
function scnNeeds(parsed, refs, start, end) {
  const seen = new Set();
  const items = [];
  for (let i = start; i < end && i < parsed.rows.length; i += 1) {
    const r = parsed.rows[i];
    if (r.kind !== 'directive') continue;
    const info = scnDirectiveInfo(r, refs, parsed);
    if (['pause', 'unknown', 'goto', 'branch'].includes(info.type)) continue;
    const key = `${info.type}|${info.arg}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ ...info, row: i });
  }
  return items;
}

/* ---------- 미리 듣기(드라이런): 채팅에 보내지 않고 연출 순서만 ---------- */
function scnDryRun(parsed, refs, start, end, autoSec) {
  const sec = Math.max(1, autoSec || 4);
  const steps = [];
  let t = 0;
  let run = 0;
  let runFirst = -1;
  let runAt = 0;
  let lineTotal = 0;
  const flush = () => {
    if (run) {
      steps.push({ type: 'lines', count: run, sec: run * sec, row: runFirst, at: runAt });
      run = 0;
    }
  };
  for (let i = start; i < end && i < parsed.rows.length; i += 1) {
    const r = parsed.rows[i];
    if (r.kind === 'line') {
      if (!run) {
        runFirst = i;
        runAt = t;
      }
      run += 1;
      lineTotal += 1;
      t += sec;
    } else if (r.kind === 'directive') {
      flush();
      steps.push({ type: 'cmd', row: i, info: scnDirectiveInfo(r, refs, parsed), at: t });
      t += 0.5;
    }
  }
  flush();
  const cmds = steps.filter((s) => s.type === 'cmd');
  return { steps, total: t, lineTotal, cmdCount: cmds.length, missing: cmds.filter((s) => s.info.ok === false).length };
}
function scnFmtTime(sec) {
  const s = Math.round(sec);
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
}

/* ---------- 내보내기 · 가져오기 ---------- */
function scnSafeName(s) {
  return String(s || '').replace(/[^A-Za-z0-9가-힣ぁ-んァ-ン一-龥 ._-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || '장';
}
function scnBlockTexts(text) {
  const lines = text.split('\n');
  const { preEnd, blocks } = scnBlocks(lines);
  const out = [];
  if (preEnd > 0 && scnStat(lines, 0, preEnd).n > 0) out.push({ title: '도입', text: scnTrimEnd(lines.slice(0, preEnd).join('\n')), pre: true });
  blocks.forEach((b) => out.push({ title: b.title, text: scnTrimEnd(lines.slice(b.start, b.end).join('\n')) }));
  return out;
}
const SCN_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function scnCrc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i += 1) c = SCN_CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** 압축 없이 묶는 간단한 ZIP (한글 파일 이름 지원) */
function scnMakeZip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const cen = [];
  let off = 0;
  const d = new Date();
  const dt = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dd = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  files.forEach((f) => {
    const nb = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = scnCrc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, dt, true);
    lh.setUint16(12, dd, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, dt, true);
    ch.setUint16(14, dd, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, nb.length, true);
    ch.setUint32(42, off, true);
    cen.push(new Uint8Array(ch.buffer), nb);
    off += 30 + nb.length + data.length;
  });
  const cenSize = cen.reduce((n, a) => n + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function scnDownload(doc, name, blob) {
  const win = doc.defaultView || window;
  const a = doc.createElement('a');
  a.href = win.URL.createObjectURL(blob);
  a.download = name;
  doc.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      win.URL.revokeObjectURL(a.href);
      a.remove();
    } catch {
      /* ignore */
    }
  }, 1500);
}
/* 가져온 파일 글을 장으로 (장 제목이 없으면 파일 이름으로) */
function scnAsChapterText(fileName, raw) {
  const body = String(raw || '').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '').replace(/\s+$/, '');
  const first = body.split('\n').find((l) => l.trim());
  if (first && scnIsHeading(first.trim())) return body;
  const title = String(fileName || '').replace(/\.[^.]+$/, '').replace(/^\d+[-_. ]+/, '').trim() || '가져온 장';
  return `# ${title}\n${body}`;
}
function scnInsertChapters(text, atLine, chapterTexts) {
  const lines = text.split('\n');
  const at = Math.max(0, Math.min(lines.length, atLine));
  const add = [];
  chapterTexts.forEach((c, i) => {
    if (i > 0 || (at > 0 && lines[at - 1].trim() !== '')) add.push('');
    add.push(...c.split('\n'));
  });
  if (at < lines.length && lines[at].trim() !== '') add.push('');
  lines.splice(at, 0, ...add);
  return lines.join('\n');
}

/* ---------- 버전 기록 (이 기기에 방별로 보관) ---------- */
async function scnVersionsLoad(roomId) {
  try {
    const v = await idbGet(`scenario_versions_v1_${roomId || 'room'}`);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
async function scnVersionsSave(roomId, list) {
  try {
    await idbSet(`scenario_versions_v1_${roomId || 'room'}`, list);
  } catch {
    /* ignore */
  }
}
async function scnSnapshot(roomId, text, name, auto) {
  let list = await scnVersionsLoad(roomId);
  const last = list[list.length - 1];
  if (last && last.text === text && (auto || last.name === name)) return list;
  list = [...list, { id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, ts: Date.now(), name: name || '', auto: !!auto, text }];
  const autos = list.filter((v) => v.auto);
  if (autos.length > 25) {
    const drop = new Set(autos.slice(0, autos.length - 25).map((v) => v.id));
    list = list.filter((v) => !drop.has(v.id));
  }
  let size = list.reduce((n, v) => n + v.text.length, 0);
  while (size > 8_000_000 && list.length > 2) {
    const i = list.findIndex((v) => v.auto);
    if (i < 0) break;
    size -= list[i].text.length;
    list.splice(i, 1);
  }
  await scnVersionsSave(roomId, list);
  return list;
}
function scnDiffSummary(oldText, newText) {
  const cnt = (s) => {
    const m = new Map();
    s.split('\n').forEach((l) => {
      const t = l.trim();
      if (t) m.set(t, (m.get(t) || 0) + 1);
    });
    return m;
  };
  const a = cnt(oldText);
  const b = cnt(newText);
  let add = 0;
  let del = 0;
  b.forEach((v, k) => {
    const o = a.get(k) || 0;
    if (v > o) add += v - o;
  });
  a.forEach((v, k) => {
    const o = b.get(k) || 0;
    if (v > o) del += v - o;
  });
  return { add, del };
}

/* textarea에서 글자 위치(idx)가 보이도록 스크롤 (줄바꿈된 글도 정확하게) */
function scnScrollToIndex(ta, idx) {
  try {
    const doc = ta.ownerDocument;
    const cs = doc.defaultView.getComputedStyle(ta);
    const m = doc.createElement('div');
    ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'tabSize'].forEach(
      (p) => {
        m.style[p] = cs[p];
      }
    );
    m.style.cssText += ';position:absolute;visibility:hidden;left:-9999px;top:0;box-sizing:border-box;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;';
    m.style.width = `${ta.clientWidth}px`;
    m.textContent = ta.value.slice(0, idx);
    const span = doc.createElement('span');
    span.textContent = '\u200b';
    m.appendChild(span);
    doc.body.appendChild(m);
    const y = span.offsetTop;
    doc.body.removeChild(m);
    ta.scrollTop = Math.max(0, y - ta.clientHeight * 0.3);
  } catch {
    /* ignore */
  }
}

/** 시나리오 편집기 — 별도 창(또는 큰 창)에서 긴 대본을 장 단위로 다뤄요 */
function ScenarioEditorWindow({ text, onChange, refs, pos, nextIdx, autoSec, onSetPos, popupWin, rootStyle, onClose, onToggleMode, roomId, onPreviewSfx, mode }) {
  const hostWin = popupWin || window;
  const inPopup = !!popupWin;
  const taRef = useRef(null);
  const [local, setLocal] = useState(text);
  const lastSent = useRef(text);
  const timer = useRef(null);
  const pending = useRef(null);
  useEffect(() => {
    if (text !== lastSent.current) {
      lastSent.current = text;
      setLocal(text);
    }
  }, [text]);
  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (pending.current !== null) {
      lastSent.current = pending.current;
      onChange(pending.current);
      pending.current = null;
    }
  }, [onChange]);
  useEffect(() => () => flush(), [flush]);
  const update = useCallback(
    (next, immediate) => {
      setLocal(next);
      pending.current = next;
      if (immediate) flush();
      else {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 350);
      }
    },
    [flush]
  );
  /* 도구로 바꾼 것만 되돌리기 (글을 직접 치는 건 브라우저 기본 되돌리기) */
  const hist = useRef({ past: [], future: [] });
  const [histTick, setHistTick] = useState(0);
  const toolSnap = useRef(0);
  const refreshVerRef = useRef(null);
  const applyTool = (next, note) => {
    if (next === local) return;
    if (Date.now() - toolSnap.current > 120000) {
      toolSnap.current = Date.now();
      scnSnapshot(roomId, local, '도구 쓰기 전', true).then(() => refreshVerRef.current && refreshVerRef.current());
    }
    hist.current.past.push(local);
    if (hist.current.past.length > 60) hist.current.past.shift();
    hist.current.future = [];
    setHistTick((n) => n + 1);
    update(next, true);
    if (note) setMsg(note);
  };
  const undo = () => {
    const h = hist.current;
    if (!h.past.length) return;
    h.future.push(local);
    update(h.past.pop(), true);
    setHistTick((n) => n + 1);
  };
  const redo = () => {
    const h = hist.current;
    if (!h.future.length) return;
    h.past.push(local);
    update(h.future.pop(), true);
    setHistTick((n) => n + 1);
  };
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(''), 3200);
    return () => clearTimeout(t);
  }, [msg]);

  const lines = useMemo(() => local.split('\n'), [local]);
  const parsed = useMemo(() => parseScenarioScript(local), [local]);
  const { preEnd, blocks } = useMemo(() => scnBlocks(lines), [lines]);
  const totals = useMemo(() => scnStat(lines, 0, lines.length), [lines]);
  const [caretLine, setCaretLine] = useState(0);
  const trackCaret = () => {
    const ta = taRef.current;
    if (!ta) return;
    const ln = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    setCaretLine((p) => (p === ln ? p : ln));
  };
  const lineStart = (i) => (i <= 0 ? 0 : lines.slice(0, i).join('\n').length + 1);
  const jumpTo = (lineIdx) => {
    const ta = taRef.current;
    if (!ta) return;
    const idx = lineStart(lineIdx);
    ta.focus();
    ta.setSelectionRange(idx, idx + (lines[lineIdx] || '').length);
    scnScrollToIndex(ta, idx);
    setCaretLine(lineIdx);
  };
  const curChapter = useMemo(() => {
    let k = -1;
    blocks.forEach((b, i) => {
      if (b.start <= caretLine) k = i;
    });
    return k;
  }, [blocks, caretLine]);
  const progChapter = useMemo(() => {
    const at = nextIdx === undefined ? lines.length : nextIdx;
    let k = -1;
    blocks.forEach((b, i) => {
      if (b.start <= at) k = i;
    });
    return k;
  }, [blocks, nextIdx, lines.length]);

  /* 캐럿 위치에 끼워 넣기 */
  const insertAtCaret = (ins) => {
    const ta = taRef.current;
    const p = ta ? ta.selectionStart : local.length;
    const before = local.slice(0, p);
    const needNl = before && !before.endsWith('\n') ? '\n' : '';
    const next = `${before}${needNl}${ins}${local.slice(p)}`;
    const caret = before.length + needNl.length + (ins.endsWith(']') && ins.includes(': ') ? ins.length - 1 : ins.length);
    update(next, true);
    requestAnimationFrame(() => {
      try {
        ta && ta.focus();
        ta && ta.setSelectionRange(caret, caret);
      } catch {
        /* ignore */
      }
    });
  };
  const insertLineAfterCaret = (ins) => {
    const ta = taRef.current;
    const ln = ta ? ta.value.slice(0, ta.selectionStart).split('\n').length - 1 : lines.length - 1;
    const copy = [...lines];
    copy.splice(ln + 1, 0, ins);
    const next = copy.join('\n');
    update(next, true);
    requestAnimationFrame(() => jumpTo2(next, ln + 1));
  };
  const jumpTo2 = (nextText, lineIdx) => {
    const ta = taRef.current;
    if (!ta) return;
    const ls = nextText.split('\n');
    const idx = lineIdx <= 0 ? 0 : ls.slice(0, lineIdx).join('\n').length + 1;
    ta.focus();
    ta.setSelectionRange(idx, idx + (ls[lineIdx] || '').length);
    scnScrollToIndex(ta, idx);
  };

  /* 오른쪽 패널 */
  const [rtab, setRtab] = useState('split');
  const [method, setMethod] = useState('title');
  const [lenN, setLenN] = useState(80);
  const [pageK, setPageK] = useState(5);
  const [cursorTitle, setCursorTitle] = useState('');
  const plan = useMemo(() => {
    if (rtab !== 'split') return null;
    if (method === 'title') return scnPlanTitleShape(local);
    if (method === 'sep') return scnPlanSeparator(local);
    if (method === 'length') return scnPlanLength(local, lenN);
    if (method === 'page') return scnPlanPage(local, pageK);
    return null;
  }, [rtab, method, lenN, pageK, local]);
  const [findQ, setFindQ] = useState('');
  const [repQ, setRepQ] = useState('');
  const [speakerOnly, setSpeakerOnly] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const findRe = useMemo(() => {
    if (!findQ) return null;
    const esc = findQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return new RegExp(speakerOnly ? `^${esc}(?=\\s*[:：])` : esc, `g${ignoreCase ? 'i' : ''}${speakerOnly ? 'm' : ''}`);
    } catch {
      return null;
    }
  }, [findQ, speakerOnly, ignoreCase]);
  const findCount = useMemo(() => (findRe ? (local.match(findRe) || []).length : 0), [findRe, local]);
  const findNext = () => {
    const ta = taRef.current;
    if (!ta || !findRe) return;
    const re = new RegExp(findRe.source, findRe.flags);
    re.lastIndex = ta.selectionEnd;
    let m = re.exec(local);
    if (!m) {
      re.lastIndex = 0;
      m = re.exec(local);
    }
    if (!m) return;
    ta.focus();
    ta.setSelectionRange(m.index, m.index + m[0].length);
    scnScrollToIndex(ta, m.index);
    trackCaret();
  };
  const problems = useMemo(() => scnCheck(parsed, refs, { longLimit: 300 }), [parsed, refs]);
  const errCount = problems.filter((p) => p.sev === 'err').length;
  const [editingK, setEditingK] = useState(-1);
  const [editTitle, setEditTitle] = useState('');
  const prepCount = (b) => {
    const n = scnNotes(lines, b.start, b.end);
    return { done: n.todos.filter((t) => t.done).length, total: n.todos.length, memo: n.memos.length };
  };
  const btn = 'px-2 py-1 text-[11px] font-bold border border-slate-300 rounded bg-white hover:border-[#1f4bff] hover:text-[#1f4bff] disabled:opacity-40 disabled:hover:border-slate-300 disabled:hover:text-slate-700';
  const btnOn = 'px-2.5 py-1 text-[11px] font-black rounded bg-[#1f4bff] text-white disabled:opacity-40';
  const card = 'border border-slate-200 bg-white rounded p-2.5';

  const est = Math.round((totals.n * Math.max(1, autoSec || 4)) / 60);
  const longest = blocks.reduce((m, b) => Math.max(m, scnStat(lines, b.start, b.end).n), 0);

  const toolbarInserts = [
    ['# 장 제목', '# '],
    ['대사', '이름: '],
    ['BGM', '[BGM: ]'],
    ['효과음', '[효과음: ]'],
    ['컷인', '[컷인: ]'],
    ['장면', '[장면: ]'],
    ['핸드아웃', '[핸드아웃: ]'],
    ['조사 지점', '[조사: ]'],
    ['멈춤', '[멈춤]'],
    ['분기', '[분기: 선택지 > ]'],
    ['GM 메모', '// '],
  ];

  const outline = (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-3 py-2 border-b border-slate-200 flex items-center gap-2">
        <span className="text-[12px] font-black flex-1">목차 · 장 {blocks.length}개{blocks.some((x) => x.sub) ? ` (서브 ${blocks.filter((x) => x.sub).length})` : ''}</span>
        <button
          type="button"
          className={btn}
          title="커서가 있는 줄 위에 새 장을 끼워 넣어요"
          onClick={() => {
            const ta = taRef.current;
            const ln = ta ? ta.value.slice(0, ta.selectionStart).split('\n').length - 1 : 0;
            const name = `${blocks.filter((x) => !x.sub).length + 1}장`;
            const next = scnInsertHeading(local, ln, name);
            applyTool(next, `'${name}'을(를) 커서 위치에 만들었어요.`);
          }}
        >
          + 여기서 장 나누기
        </button>
        <button
          type="button"
          className={btn}
          title="분기로만 들어가는 서브 장을 커서 위치에 만들어요 (메인 1장·2장 번호에 안 들어가요)"
          onClick={() => {
            const ta = taRef.current;
            const ln = ta ? ta.value.slice(0, ta.selectionStart).split('\n').length - 1 : 0;
            const name = `[서브] 서브 ${blocks.filter((x) => x.sub).length + 1}`;
            applyTool(scnInsertHeading(local, ln, name), `'${name}'을(를) 커서 위치에 만들었어요.`);
          }}
        >
          + 서브 장
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
        {preEnd > 0 && scnStat(lines, 0, preEnd).n > 0 ? (
          <button
            type="button"
            onClick={() => jumpTo(0)}
            className={`w-full text-left border rounded px-2 py-1.5 ${curChapter === -1 ? 'border-[#1f4bff] bg-blue-50' : 'border-slate-200 bg-white'}`}
          >
            <div className="text-[12px] font-bold text-slate-600">도입 (장 제목 앞)</div>
            <div className="text-[10px] text-slate-500">줄 {scnStat(lines, 0, preEnd).n}</div>
          </button>
        ) : null}
        {blocks.length === 0 ? (
          <div className="text-[11px] text-slate-500 leading-relaxed p-2 bg-amber-50 border border-amber-200 rounded">
            아직 장이 없어요. 오른쪽 <b>장 나누기</b> 탭에서 자동으로 나누거나, 글 사이에서 <b>+ 여기서 장 나누기</b>를 눌러 보세요.
          </div>
        ) : null}
        {blocks.map((b, k) => {
          const st = scnStat(lines, b.start, b.end);
          const active = curChapter === k;
          return (
            <div key={`${b.start}-${k}`} className={`border rounded px-2 py-1.5 ${b.sub ? 'ml-3 border-dashed' : ''} ${active ? 'border-[#1f4bff] bg-blue-50' : b.sub ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400 w-5 shrink-0">{b.sub ? '↳' : blocks.slice(0, k + 1).filter((x) => !x.sub).length}</span>
                {editingK === k ? (
                  <input
                    autoFocus
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        applyTool(scnRenameBlock(local, k, editTitle));
                        setEditingK(-1);
                      } else if (e.key === 'Escape') setEditingK(-1);
                    }}
                    onBlur={() => {
                      if (editingK === k) {
                        applyTool(scnRenameBlock(local, k, editTitle));
                        setEditingK(-1);
                      }
                    }}
                    className="flex-1 min-w-0 border border-[#1f4bff] px-1 py-0.5 text-[12px] font-bold"
                  />
                ) : (
                  <button type="button" onClick={() => jumpTo(b.start)} className="flex-1 min-w-0 text-left text-[12px] font-bold truncate" title="눌러서 이 장으로 이동">
                    {b.sub ? b.name : b.title}
                  </button>
                )}
                {b.sub ? <span className="shrink-0 px-1 text-[9px] font-black bg-violet-600 text-white rounded">서브</span> : null}
                {progChapter === k ? <span className="shrink-0 px-1 text-[9px] font-black bg-[#1f4bff] text-white rounded">진행 중</span> : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1">
                <span className="text-[10px] text-slate-500 mr-auto">
                  줄 {st.n} · {st.chars.toLocaleString()}자
                  {(() => {
                    const pc = prepCount(b);
                    return pc.total || pc.memo ? (
                      <span className={`ml-1 px-1 rounded border text-[9px] font-bold ${pc.total && pc.done === pc.total ? 'border-emerald-300 text-emerald-700 bg-emerald-50' : 'border-amber-300 text-amber-800 bg-amber-50'}`} title="장별 준비 체크리스트">
                        {pc.total ? `준비 ${pc.done}/${pc.total}` : '메모'}
                      </span>
                    ) : null;
                  })()}
                </span>
                <button type="button" title="위로" disabled={k === 0} className="px-1.5 text-[11px] border border-slate-300 rounded bg-white disabled:opacity-30" onClick={() => applyTool(scnMoveBlock(local, k, -1), `'${b.title}'을(를) 위로 옮겼어요.`)}>
                  ↑
                </button>
                <button type="button" title="아래로" disabled={k === blocks.length - 1} className="px-1.5 text-[11px] border border-slate-300 rounded bg-white disabled:opacity-30" onClick={() => applyTool(scnMoveBlock(local, k, 1), `'${b.title}'을(를) 아래로 옮겼어요.`)}>
                  ↓
                </button>
                <button
                  type="button"
                  className="px-1.5 text-[10px] font-bold border border-slate-300 rounded bg-white"
                  onClick={() => {
                    setEditTitle(b.title);
                    setEditingK(k);
                  }}
                >
                  이름
                </button>
                <button type="button" title={b.sub ? '분기 전용 서브 장을 메인 장으로 바꿔요' : '메인 흐름에서 빼고 분기로만 들어가는 서브 장으로 바꿔요'} className="px-1.5 text-[10px] font-bold border border-violet-300 text-violet-700 rounded bg-white" onClick={() => applyTool(scnToggleSub(local, k), b.sub ? `'${b.name}'을(를) 메인 장으로 바꿨어요.` : `'${b.title}'을(를) 서브 장으로 바꿨어요.`)}>
                  {b.sub ? '메인으로' : '서브로'}
                </button>
                <button type="button" title="이 장의 제목 줄만 지워 앞 장과 합쳐요" className="px-1.5 text-[10px] font-bold border border-slate-300 rounded bg-white" onClick={() => applyTool(scnMergePrev(local, k), `'${b.title}'을(를) 앞 장과 합쳤어요.`)}>
                  합치기
                </button>
                <button type="button" title="진행 위치를 이 장의 처음으로" className="px-1.5 text-[10px] font-bold border border-[#1f4bff]/50 text-[#1f4bff] rounded bg-white" onClick={() => onSetPos(b.start)}>
                  여기서 진행
                </button>
                <button
                  type="button"
                  className="px-1.5 text-[10px] font-bold border border-rose-200 text-rose-600 rounded bg-white"
                  onClick={() => {
                    if (hostWin.confirm(`'${b.title}' 장을 내용까지 모두 지울까요? (도구 되돌리기로 복구할 수 있어요)`)) applyTool(scnDeleteBlock(local, k), `'${b.title}'을(를) 지웠어요.`);
                  }}
                >
                  삭제
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const editor = (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-3 py-2 border-b border-slate-200 flex flex-wrap items-center gap-1">
        {toolbarInserts.map(([lb, ins]) => (
          <button key={lb} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertAtCaret(ins)} className="px-1.5 py-0.5 text-[11px] font-bold bg-slate-100 border border-slate-300 hover:border-[#1f4bff]">
            + {lb}
          </button>
        ))}
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return;
            const [cmd, ...rest] = v.split('|');
            insertLineAfterCaret(`[${cmd}: ${rest.join('|')}]`);
          }}
          className="ml-auto border border-slate-300 bg-white text-[11px] px-1 py-0.5 max-w-[190px]"
          title="등록된 BGM · 효과음 · 장면 · 핸드아웃을 골라 커서 아래 줄에 넣어요"
        >
          <option value="">명령 고르기 ▾</option>
          {[
            ['BGM', 'BGM', refs.bgm],
            ['효과음', '효과음', (refs.sfxLabels || [])],
            ['컷인', '컷인', refs.cutin],
            ['장면', '장면', refs.scenes],
            ['핸드아웃', '핸드아웃', refs.handouts],
            ['조사', '조사 지점', refs.spots],
            ['분기', '분기 → 장 (선택지 > 장)', blocks.map((b) => `선택지 > ${b.title}`)],
            ['이동', '이동 → 장', blocks.map((b) => b.title)],
          ].map(([cmd, lb, list]) =>
            (list || []).length ? (
              <optgroup key={cmd} label={lb}>
                {list.slice(0, 80).map((n) => (
                  <option key={`${cmd}-${n}`} value={`${cmd}|${n}`}>
                    {n}
                  </option>
                ))}
              </optgroup>
            ) : null
          )}
        </select>
      </div>
      <textarea
        ref={taRef}
        value={local}
        onChange={(e) => {
          update(e.target.value, false);
          trackCaret();
        }}
        onKeyUp={trackCaret}
        onClick={trackCaret}
        onSelect={trackCaret}
        spellCheck={false}
        className="flex-1 min-h-0 w-full resize-none p-4 text-[13px] leading-[1.8] font-mono bg-white text-slate-800 border-0 focus:outline-none"
        placeholder={'# 1장. 제목\n이야기를 여기에 적어요.\n이름: 대사\n[BGM: 곡 이름]'}
      />
      <div className="px-3 py-1.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
        <span>커서 {caretLine + 1}줄{curChapter >= 0 ? ` · ${blocks[curChapter].title}` : ''}</span>
        <button type="button" className="px-1.5 py-0.5 font-bold border border-[#1f4bff]/50 text-[#1f4bff] rounded bg-white" onClick={() => onSetPos(caretLine)} title="진행 위치를 커서가 있는 줄로 옮겨요">
          진행 위치를 커서 줄로
        </button>
        <span className="ml-auto">자동 저장 · 이 기기에 방별로 보관돼요</span>
      </div>
    </div>
  );

  const splitTab = (
    <div className="space-y-2.5">
      <div className={card}>
        <div className="text-[11px] text-slate-600 leading-relaxed">
          지금 장 <b>{blocks.length}</b>개 · 가장 긴 장 <b>{longest}</b>줄{longest > 150 ? <span className="text-amber-700 font-bold"> — 길어요, 분량으로 쪼개기를 추천해요</span> : null}
        </div>
      </div>
      <div className="space-y-1">
        {[
          ['title', '제목 모양 찾기', '제1장 · Chapter 1 · 프롤로그 · ■ 같은 줄을 장으로'],
          ['sep', '구분선으로', '---  ***  ◇◇◇ 같은 줄을 장으로'],
          ['length', '분량으로 쪼개기', '긴 장을 비슷한 길이로 나눠요'],
          ['page', 'PDF 원문 쪽으로', 'p.N 표시가 있는 글을 K쪽마다 나눠요'],
        ].map(([id, lb, ds]) => (
          <label key={id} className={`flex items-start gap-2 border rounded px-2 py-1.5 cursor-pointer ${method === id ? 'border-[#1f4bff] bg-blue-50' : 'border-slate-200 bg-white'}`}>
            <input type="radio" className="mt-0.5 accent-[#1f4bff]" checked={method === id} onChange={() => setMethod(id)} />
            <span className="min-w-0">
              <span className="block text-[12px] font-bold">{lb}</span>
              <span className="block text-[10px] text-slate-500">{ds}</span>
            </span>
          </label>
        ))}
      </div>
      {method === 'length' ? (
        <label className="flex items-center gap-2 text-[11px]">
          장당 약
          <input type="number" min={10} max={400} value={lenN} onChange={(e) => setLenN(Math.max(10, Number(e.target.value) || 80))} className="w-16 border border-slate-300 px-1 py-0.5 font-mono" />줄
        </label>
      ) : null}
      {method === 'page' ? (
        <label className="flex items-center gap-2 text-[11px]">
          <input type="number" min={1} max={60} value={pageK} onChange={(e) => setPageK(Math.max(1, Number(e.target.value) || 5))} className="w-14 border border-slate-300 px-1 py-0.5 font-mono" />쪽마다 한 장
        </label>
      ) : null}
      <div className={card}>
        <div className="text-[11px] font-bold mb-1">미리보기: {plan ? `새 장 ${plan.titles.length}개` : ''}</div>
        {plan && plan.titles.length ? (
          <ul className="text-[11px] text-slate-600 space-y-0.5 max-h-36 overflow-y-auto">
            {plan.titles.slice(0, 12).map((t, i) => (
              <li key={`${t}-${i}`} className="truncate">
                ▸ {t}
              </li>
            ))}
            {plan.titles.length > 12 ? <li className="text-slate-400">… 외 {plan.titles.length - 12}개</li> : null}
          </ul>
        ) : (
          <div className="text-[11px] text-slate-400">이 방법으로 나눌 곳을 찾지 못했어요.</div>
        )}
        <button type="button" disabled={!plan || !plan.titles.length} onClick={() => applyTool(plan.text, `장 ${plan.titles.length}개를 만들었어요. (되돌리기로 취소할 수 있어요)`)} className={`${btnOn} mt-2 w-full`}>
          이대로 나누기
        </button>
      </div>
      <div className={card}>
        <div className="text-[11px] font-bold mb-1">한 장씩 직접 나누기</div>
        <div className="flex gap-1">
          <input value={cursorTitle} onChange={(e) => setCursorTitle(e.target.value)} placeholder={`${blocks.length + 1}장 (제목)`} className="flex-1 min-w-0 border border-slate-300 px-1.5 py-1 text-[11px]" />
          <button
            type="button"
            className={btn}
            onClick={() => {
              const name = cursorTitle.trim() || `${blocks.length + 1}장`;
              applyTool(scnInsertHeading(local, caretLine, name), `'${name}'을(를) ${caretLine + 1}번째 줄 앞에 만들었어요.`);
              setCursorTitle('');
            }}
          >
            커서 줄 앞에
          </button>
        </div>
      </div>
      <button type="button" disabled={!blocks.length} onClick={() => applyTool(scnRenumber(local), '장 번호를 1장부터 다시 매겼어요.')} className={`${btn} w-full`} title="제목 앞의 번호를 지우고 1장, 2장… 으로 새로 붙여요">
        장 번호 다시 매기기 (1장. 제목)
      </button>
    </div>
  );

  const findTab = (
    <div className="space-y-2">
      <input value={findQ} onChange={(e) => setFindQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && findNext()} placeholder="찾을 글" className="w-full border border-slate-300 px-2 py-1.5 text-[12px]" />
      <input value={repQ} onChange={(e) => setRepQ(e.target.value)} placeholder="바꿀 글" className="w-full border border-slate-300 px-2 py-1.5 text-[12px]" />
      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
        <input type="checkbox" className="accent-[#1f4bff]" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
        대소문자 구분 안 함
      </label>
      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer" title="'이름: 대사'의 이름 부분만 찾아 바꿔요 (캐릭터 이름을 한꺼번에 바꿀 때)">
        <input type="checkbox" className="accent-[#1f4bff]" checked={speakerOnly} onChange={(e) => setSpeakerOnly(e.target.checked)} />
        말하는 이름만 (줄 맨 앞 &quot;이름:&quot;)
      </label>
      <div className="text-[11px] text-slate-500">{findQ ? `${findCount}곳 찾았어요` : '글을 입력하면 몇 곳인지 알려줘요'}</div>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={!findCount} onClick={findNext}>
          다음 찾기
        </button>
        <button type="button" className={btnOn} disabled={!findCount} onClick={() => applyTool(local.replace(findRe, () => repQ), `${findCount}곳을 바꿨어요.`)}>
          모두 바꾸기
        </button>
      </div>
    </div>
  );

  const checkTab = (
    <div className="space-y-2">
      <div className="text-[11px] text-slate-600 leading-relaxed">
        보내기 전에 <b>없는 BGM · 효과음 · 장면 · 핸드아웃 · 캐릭터</b>와 형식 오류를 찾아요. 누르면 그 줄로 이동해요.
      </div>
      {problems.length === 0 ? <div className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] font-bold rounded">문제를 찾지 못했어요.</div> : null}
      <div className="space-y-1 max-h-[44vh] overflow-y-auto">
        {problems.slice(0, 150).map((p, i) => (
          <button
            key={`${p.row}-${i}`}
            type="button"
            onClick={() => jumpTo(p.row)}
            className={`w-full text-left border rounded px-2 py-1 text-[11px] leading-snug ${
              p.sev === 'err' ? 'border-rose-200 bg-rose-50 text-rose-800' : p.sev === 'warn' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            <span className="font-mono text-[10px] opacity-70 mr-1">{p.row + 1}줄</span>
            {p.msg}
          </button>
        ))}
        {problems.length > 150 ? <div className="text-[10px] text-slate-400 text-center">… 외 {problems.length - 150}개</div> : null}
      </div>
      {problems.some((p) => p.sev === 'info') ? (
        <button
          type="button"
          className={`${btn} w-full`}
          onClick={() => {
            const r = scnSplitLongLines(local, 160);
            applyTool(r.text, `긴 줄 ${r.changed}개를 문장 단위로 나눴어요.`);
          }}
        >
          긴 줄을 문장 단위로 자동 나누기 (160자)
        </button>
      ) : null}
    </div>
  );

  /* ===== v18: 준비·메모 / 미리 듣기 / 버전 / 파일 ===== */
  const hostDoc = (taRef.current && taRef.current.ownerDocument) || (popupWin && popupWin.document) || document;
  const curBlock = curChapter >= 0 ? blocks[curChapter] : null;
  const notes = useMemo(() => (curBlock ? scnNotes(lines, curBlock.start, curBlock.end) : { memos: [], todos: [] }), [lines, curBlock]);
  const needs = useMemo(() => (curBlock ? scnNeeds(parsed, refs, curBlock.start, curBlock.end) : []), [parsed, refs, curBlock]);
  const [memoDraft, setMemoDraft] = useState(null);
  const [todoInput, setTodoInput] = useState('');
  useEffect(() => {
    setMemoDraft(null);
  }, [curChapter]);
  const memoShown = memoDraft !== null ? memoDraft : notes.memos.map((m) => m.text).join('\n');

  const prepTab = (
    <div className="space-y-2.5">
      {!curBlock ? (
        <div className="text-[11px] text-slate-500 leading-relaxed p-2 bg-amber-50 border border-amber-200 rounded">가운데 글에서 장 안쪽을 한 번 눌러 보세요. 그 장의 준비 메모가 여기에 나와요.</div>
      ) : (
        <>
          <div className="text-[12px] font-black truncate" title={curBlock.title}>
            {curBlock.title}
          </div>
          <div className={card}>
            <div className="text-[11px] font-bold mb-1">GM 메모 (플레이어에게 보내지 않아요)</div>
            <textarea
              value={memoShown}
              onChange={(e) => setMemoDraft(e.target.value)}
              onBlur={() => {
                if (memoDraft !== null) {
                  applyTool(scnSetMemo(local, curChapter, memoDraft));
                  setMemoDraft(null);
                }
              }}
              rows={4}
              placeholder="예) 여기서 정신력 판정. 비 오는 소리 깔기."
              className="w-full border border-slate-300 px-2 py-1 text-[12px] leading-relaxed resize-y"
            />
            <div className="text-[10px] text-slate-400 mt-0.5">글 안에는 &quot;// 메모: …&quot; 줄로 저장돼서 장을 옮겨도 같이 따라가요.</div>
          </div>
          <div className={card}>
            <div className="text-[11px] font-bold mb-1">
              준비 체크리스트 {notes.todos.length ? `(${notes.todos.filter((t) => t.done).length}/${notes.todos.length})` : ''}
            </div>
            <div className="space-y-1">
              {notes.todos.map((t) => (
                <div key={t.line} className="flex items-start gap-1.5 text-[12px]">
                  <input type="checkbox" className="mt-0.5 accent-[#1f4bff]" checked={t.done} onChange={() => applyTool(scnToggleTodo(local, t.line))} />
                  <span className={`flex-1 min-w-0 break-words ${t.done ? 'line-through text-slate-400' : ''}`}>{t.text}</span>
                  <button type="button" title="지우기" className="text-slate-400 hover:text-rose-600 text-[11px]" onClick={() => applyTool(scnRemoveLine(local, t.line))}>
                    ✕
                  </button>
                </div>
              ))}
              {notes.todos.length === 0 ? <div className="text-[11px] text-slate-400">아직 없어요. 필요한 핸드아웃, 판정, 소품을 적어 두세요.</div> : null}
            </div>
            <div className="flex gap-1 mt-1.5">
              <input
                value={todoInput}
                onChange={(e) => setTodoInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && todoInput.trim()) {
                    applyTool(scnAddNote(local, curChapter, 'todo', todoInput));
                    setTodoInput('');
                  }
                }}
                placeholder="할 일 (Enter로 추가)"
                className="flex-1 min-w-0 border border-slate-300 px-1.5 py-1 text-[11px]"
              />
              <button
                type="button"
                className={btn}
                disabled={!todoInput.trim()}
                onClick={() => {
                  applyTool(scnAddNote(local, curChapter, 'todo', todoInput));
                  setTodoInput('');
                }}
              >
                추가
              </button>
            </div>
          </div>
          <div className={card}>
            <div className="text-[11px] font-bold mb-1">이 장에서 쓰는 것 (자동)</div>
            {needs.length === 0 ? (
              <div className="text-[11px] text-slate-400">BGM · 효과음 · 핸드아웃 · 장면 명령이 아직 없어요.</div>
            ) : (
              <ul className="space-y-0.5">
                {needs.map((n) => (
                  <li key={`${n.type}-${n.arg}`}>
                    <button type="button" onClick={() => jumpTo(n.row)} className="w-full text-left text-[11px] flex items-center gap-1.5 hover:text-[#1f4bff]">
                      <span className={`shrink-0 w-3 font-black ${n.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{n.ok ? '✓' : '✗'}</span>
                      <span className="shrink-0 text-slate-500">{n.label}</span>
                      <span className="truncate font-bold">{n.arg}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="text-[10px] text-slate-400 mt-1">✗는 등록되지 않은 이름이에요. 누르면 그 줄로 가요.</div>
          </div>
        </>
      )}
    </div>
  );

  /* ---- 미리 듣기(드라이런) ---- */
  const [dryK, setDryK] = useState(-1);
  const [dryStep, setDryStep] = useState(-1);
  const dryChapter = dryK >= 0 && dryK < blocks.length ? dryK : curChapter >= 0 ? curChapter : 0;
  const dry = useMemo(() => {
    const b = blocks[dryChapter];
    return b ? scnDryRun(parsed, refs, b.start, b.end, autoSec) : null;
  }, [blocks, dryChapter, parsed, refs, autoSec]);
  useEffect(() => {
    setDryStep(-1);
  }, [dryChapter, local]);
  const dryGo = (i) => {
    if (!dry) return;
    const n = Math.max(-1, Math.min(dry.steps.length - 1, i));
    setDryStep(n);
    if (n >= 0) jumpTo(dry.steps[n].row);
  };
  const dryTab = (
    <div className="space-y-2.5">
      <div className="text-[11px] text-slate-600 leading-relaxed">채팅에 <b>아무것도 보내지 않고</b> 이 장의 연출 순서만 훑어봐요. 빠진 BGM · 효과음이나 끊긴 분기를 미리 찾을 수 있어요.</div>
      {blocks.length === 0 ? (
        <div className="text-[11px] text-slate-400">장이 없어요.</div>
      ) : (
        <>
          <select value={dryChapter} onChange={(e) => setDryK(Number(e.target.value))} className="w-full border border-slate-300 bg-white text-[12px] px-1.5 py-1">
            {blocks.map((b, k) => (
              <option key={`${b.start}-${k}`} value={k}>
                {b.sub ? '↳ 서브 · ' : `${blocks.slice(0, k + 1).filter((x) => !x.sub).length}. `}{b.sub ? b.name : b.title}
              </option>
            ))}
          </select>
          {dry ? (
            <>
              <div className={card}>
                <div className="text-[11px] leading-relaxed">
                  대사 <b>{dry.lineTotal}</b>줄 · 명령 <b>{dry.cmdCount}</b>개 · 자동 진행 약 <b>{scnFmtTime(dry.total)}</b>
                  {dry.missing ? <span className="ml-1 font-black text-rose-600">· 문제 {dry.missing}곳</span> : <span className="ml-1 font-black text-emerald-600">· 문제 없음</span>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className={btn} onClick={() => dryGo(dryStep - 1)} disabled={dryStep < 0}>
                  ◀ 이전
                </button>
                <button type="button" className={btnOn} onClick={() => dryGo(dryStep + 1)} disabled={dryStep >= dry.steps.length - 1}>
                  {dryStep < 0 ? '▶ 처음부터' : '다음 ▶'}
                </button>
                <span className="text-[10px] text-slate-500 ml-auto">
                  {dryStep + 1}/{dry.steps.length}
                </span>
              </div>
              <ol className="space-y-1 max-h-[46vh] overflow-y-auto">
                {dry.steps.map((s, i) => {
                  const on = i === dryStep;
                  if (s.type === 'lines')
                    return (
                      <li key={`l-${s.row}`}>
                        <button type="button" onClick={() => dryGo(i)} className={`w-full text-left border rounded px-2 py-1 text-[11px] ${on ? 'border-[#1f4bff] bg-blue-50' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          💬 대사 {s.count}줄 <span className="text-slate-400">· {scnFmtTime(s.sec)}</span>
                        </button>
                      </li>
                    );
                  const inf = s.info;
                  return (
                    <li key={`c-${s.row}`}>
                      <div className={`border rounded px-2 py-1 text-[11px] ${on ? 'border-[#1f4bff] bg-blue-50' : inf.ok === false ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
                        <button type="button" onClick={() => dryGo(i)} className="w-full text-left flex items-center gap-1.5">
                          <span className={`shrink-0 w-3 font-black ${inf.ok === false ? 'text-rose-600' : inf.ok ? 'text-emerald-600' : 'text-slate-400'}`}>{inf.ok === false ? '✗' : inf.ok ? '✓' : '•'}</span>
                          <b className="shrink-0">{inf.label}</b>
                          <span className="truncate">{inf.arg}</span>
                        </button>
                        {inf.note ? <div className={`pl-4 text-[10px] ${inf.ok === false ? 'text-rose-700' : 'text-slate-500'}`}>{inf.note}</div> : null}
                        {inf.type === 'sfx' && inf.ok && onPreviewSfx ? (
                          <button type="button" className="ml-4 mt-0.5 px-1.5 text-[10px] font-bold border border-slate-300 rounded bg-white hover:border-[#1f4bff]" onClick={() => onPreviewSfx(inf.arg)}>
                            🔈 나만 듣기
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : null}
        </>
      )}
    </div>
  );

  /* ---- 버전 기록 ---- */
  const [verList, setVerList] = useState([]);
  const [verName, setVerName] = useState('');
  const refreshVer = useCallback(async () => {
    setVerList(await scnVersionsLoad(roomId));
  }, [roomId]);
  useEffect(() => {
    refreshVer();
  }, [refreshVer]);
  const lastAuto = useRef({ t: Date.now(), text: text });
  const localRef = useRef(local);
  localRef.current = local;
  useEffect(() => {
    /* 열 때 한 번, 그 뒤로는 5분마다 (바뀐 게 있을 때만) */
    scnSnapshot(roomId, localRef.current, '편집기 열 때', true).then(() => refreshVer());
    const iv = setInterval(() => {
      const cur = localRef.current;
      if (cur === lastAuto.current.text) return;
      lastAuto.current = { t: Date.now(), text: cur };
      scnSnapshot(roomId, cur, '', true).then(() => refreshVer());
    }, 300000);
    return () => clearInterval(iv);
  }, [roomId, refreshVer]);
  const verTab = (
    <div className="space-y-2.5">
      <div className="text-[11px] text-slate-600 leading-relaxed">지금 상태를 <b>이름 붙여 저장</b>해 두고 언제든 되돌려요. 5분마다, 그리고 큰 도구를 쓰기 전에 자동으로도 저장돼요. (이 기기에 방별로 보관)</div>
      <div className="flex gap-1">
        <input value={verName} onChange={(e) => setVerName(e.target.value)} placeholder="이름 (예: 3장 수정 전)" className="flex-1 min-w-0 border border-slate-300 px-1.5 py-1 text-[11px]" />
        <button
          type="button"
          className={btnOn}
          onClick={async () => {
            flush();
            await scnSnapshot(roomId, localRef.current, verName.trim() || '직접 저장', false);
            setVerName('');
            await refreshVer();
            setMsg('지금 상태를 저장했어요.');
          }}
        >
          지금 저장
        </button>
      </div>
      <div className="space-y-1 max-h-[52vh] overflow-y-auto">
        {[...verList].reverse().map((v) => {
          const vl = v.text.split('\n');
          const st = scnBlocks(vl);
          const df = scnDiffSummary(v.text, local);
          const same = v.text === local;
          return (
            <div key={v.id} className={`border rounded px-2 py-1.5 ${v.auto ? 'border-slate-200 bg-slate-50' : 'border-[#1f4bff]/40 bg-blue-50/40'}`}>
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-bold truncate flex-1 min-w-0">{v.name || (v.auto ? '자동 저장' : '저장')}</span>
                {v.auto ? <span className="text-[9px] px-1 border border-slate-300 rounded text-slate-500">자동</span> : null}
              </div>
              <div className="text-[10px] text-slate-500">
                {new Date(v.ts).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · 장 {st.blocks.length} · {v.text.length.toLocaleString()}자
                {same ? ' · 지금과 같아요' : ` · 지금과 +${df.add} −${df.del}줄`}
              </div>
              <div className="flex gap-1 mt-1">
                <button
                  type="button"
                  className={btn}
                  disabled={same}
                  onClick={async () => {
                    if (!hostWin.confirm('이 버전으로 되돌릴까요? 지금 글은 "복원 전" 버전으로 자동 보관돼요.')) return;
                    flush();
                    await scnSnapshot(roomId, localRef.current, '복원 전', false);
                    applyTool(v.text, '예전 버전으로 되돌렸어요. (도구 되돌리기로 취소할 수 있어요)');
                    await refreshVer();
                  }}
                >
                  이 버전으로
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={async () => {
                    const nm = hostWin.prompt('버전 이름', v.name || '');
                    if (nm === null || nm === undefined) return;
                    const list = (await scnVersionsLoad(roomId)).map((x) => (x.id === v.id ? { ...x, name: String(nm).trim(), auto: false } : x));
                    await scnVersionsSave(roomId, list);
                    await refreshVer();
                  }}
                >
                  이름
                </button>
                <button
                  type="button"
                  className="px-1.5 text-[10px] font-bold border border-rose-200 text-rose-600 rounded bg-white"
                  onClick={async () => {
                    const list = (await scnVersionsLoad(roomId)).filter((x) => x.id !== v.id);
                    await scnVersionsSave(roomId, list);
                    await refreshVer();
                  }}
                >
                  삭제
                </button>
              </div>
            </div>
          );
        })}
        {verList.length === 0 ? <div className="text-[11px] text-slate-400">아직 저장된 버전이 없어요.</div> : null}
      </div>
    </div>
  );

  /* ---- 내보내기 · 가져오기 ---- */
  const [keepNotes, setKeepNotes] = useState(true);
  const [impFiles, setImpFiles] = useState([]);
  const [impWhere, setImpWhere] = useState('end');
  const stripNotes = (s) => (keepNotes ? s : s.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'));
  const asBlob = (s) => new Blob(['\uFEFF', s], { type: 'text/plain;charset=utf-8' });
  const pad2 = (n) => String(n).padStart(2, '0');
  const fileTab = (
    <div className="space-y-2.5">
      <div className={card}>
        <div className="text-[11px] font-bold mb-1.5">내보내기</div>
        <label className="flex items-center gap-1.5 text-[11px] cursor-pointer mb-1.5">
          <input type="checkbox" className="accent-[#1f4bff]" checked={keepNotes} onChange={(e) => setKeepNotes(e.target.checked)} />
          GM 메모(// 줄)도 같이 저장
        </label>
        <div className="space-y-1">
          <button
            type="button"
            className={`${btn} w-full`}
            disabled={!curBlock}
            onClick={() => {
              const bt = scnBlockTexts(local).filter((x) => !x.pre)[curChapter];
              if (bt) scnDownload(hostDoc, `${pad2(curChapter + 1)}-${scnSafeName(bt.title)}.txt`, asBlob(stripNotes(bt.text)));
            }}
          >
            지금 장만 .txt로 ({curBlock ? curBlock.title : '장을 먼저 고르세요'})
          </button>
          <button type="button" className={`${btn} w-full`} onClick={() => scnDownload(hostDoc, '시나리오 전체.txt', asBlob(stripNotes(local)))}>
            전체를 .txt 하나로
          </button>
          <button
            type="button"
            className={`${btn} w-full`}
            disabled={!blocks.length}
            onClick={() => {
              const list = scnBlockTexts(local);
              let n = 0;
              const files = list.map((b) => {
                const num = b.pre ? 0 : (n += 1);
                return { name: `${pad2(num)}-${scnSafeName(b.title)}.txt`, text: `\uFEFF${stripNotes(b.text)}` };
              });
              scnDownload(hostDoc, '시나리오 장별 파일.zip', scnMakeZip(files));
              setMsg(`장 ${files.length}개를 ZIP으로 저장했어요.`);
            }}
          >
            장마다 파일 하나씩 (.zip)
          </button>
        </div>
      </div>
      <div className={card}>
        <div className="text-[11px] font-bold mb-1.5">가져오기 (.txt · .md)</div>
        <input
          type="file"
          multiple
          accept=".txt,.md,.text,text/plain,text/markdown"
          className="block w-full text-[11px]"
          onChange={async (e) => {
            const fs = Array.from(e.target.files || []).slice(0, 60);
            const out = [];
            for (const f of fs) {
              try {
                out.push({ name: f.name, text: scnAsChapterText(f.name, await f.text()) });
              } catch {
                /* 읽지 못한 파일은 건너뛰어요 */
              }
            }
            out.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
            setImpFiles(out);
            e.target.value = '';
          }}
        />
        {impFiles.length ? (
          <>
            <ul className="mt-1.5 text-[11px] text-slate-600 space-y-0.5 max-h-28 overflow-y-auto">
              {impFiles.map((f) => (
                <li key={f.name} className="truncate">
                  ▸ {f.name} <span className="text-slate-400">({f.text.length.toLocaleString()}자)</span>
                </li>
              ))}
            </ul>
            <div className="mt-1.5 space-y-0.5">
              {[
                ['end', '맨 끝에 붙이기'],
                ['after', '지금 장 바로 뒤에'],
                ['caret', '커서 줄 앞에'],
              ].map(([id, lb]) => (
                <label key={id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input type="radio" className="accent-[#1f4bff]" checked={impWhere === id} onChange={() => setImpWhere(id)} />
                  {lb}
                </label>
              ))}
            </div>
            <div className="flex gap-1 mt-1.5">
              <button
                type="button"
                className={`${btnOn} flex-1`}
                onClick={() => {
                  const at = impWhere === 'end' ? lines.length : impWhere === 'caret' ? caretLine : curBlock ? curBlock.end : lines.length;
                  applyTool(scnInsertChapters(local, at, impFiles.map((f) => f.text)), `파일 ${impFiles.length}개를 장으로 가져왔어요. (되돌리기로 취소할 수 있어요)`);
                  setImpFiles([]);
                }}
              >
                가져오기
              </button>
              <button type="button" className={btn} onClick={() => setImpFiles([])}>
                비우기
              </button>
            </div>
          </>
        ) : (
          <div className="text-[10px] text-slate-400 mt-1">여러 파일을 한꺼번에 고르면 파일 이름 순서대로 장이 돼요. 파일에 장 제목(#)이 없으면 파일 이름이 제목이 돼요.</div>
        )}
      </div>
    </div>
  );

  refreshVerRef.current = refreshVer;

  const right = (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex-1 min-h-0 overflow-y-auto p-3">{rtab === 'split' ? splitTab : rtab === 'find' ? findTab : rtab === 'prep' ? prepTab : rtab === 'dry' ? dryTab : rtab === 'ver' ? verTab : rtab === 'file' ? fileTab : checkTab}</div>
      <div className="admin-tabs grid grid-cols-4 border-t border-slate-200 bg-white">
        {[
          ['split', '장 나누기'],
          ['find', '찾기·바꾸기'],
          ['prep', '준비·메모'],
          ['dry', '미리 듣기'],
          ['check', `점검${problems.length ? ` (${problems.length})` : ''}`],
          ['ver', '버전'],
          ['file', '파일'],
        ].map(([id, lb]) => (
          <button
            key={id}
            type="button"
            onClick={() => setRtab(id)}
            className={`py-2 text-[11px] font-bold border-t-2 ${rtab === id ? 'border-[#1f4bff] text-[#1f4bff]' : 'border-transparent text-slate-500 hover:text-slate-800'} ${id === 'check' && errCount ? 'text-rose-600' : ''}`}
          >
            {lb}
          </button>
        ))}
      </div>
    </div>
  );

  const head = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 border-b border-slate-200 bg-white">
      <span className="text-[13px] font-black">시나리오 편집기</span>
      <span className="text-[11px] text-slate-500">
        장 {blocks.length} · 보낼 줄 {totals.n.toLocaleString()} · {totals.chars.toLocaleString()}자 · 자동 진행 약 {est}분
      </span>
      {msg ? <span className="text-[11px] font-bold text-[#1f4bff]">{msg}</span> : null}
      <span className="ml-auto flex items-center gap-1.5">
        <button type="button" className={btn} disabled={!hist.current.past.length} onClick={undo} title="도구로 바꾼 것 되돌리기" data-tick={histTick}>
          ↶ 도구 되돌리기
        </button>
        <button type="button" className={btn} disabled={!hist.current.future.length} onClick={redo}>
          ↷ 다시
        </button>
        {inPopup ? (
          <>
            <button type="button" onClick={() => onToggleMode(mode === 'tab' ? 'window' : 'tab')} className={btn} title="브라우저 위쪽 탭 줄 ↔ 작은 별도 창">
              {mode === 'tab' ? '별도 창으로' : '탭으로'}
            </button>
            <button type="button" onClick={() => onToggleMode('float')} className={btn}>
              창 안으로 되돌리기
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => onToggleMode('tab')} className={btn}>
              새 탭으로 열기
            </button>
            <button type="button" onClick={() => onToggleMode('window')} className={btn}>
              별도 창으로
            </button>
          </>
        )}
      </span>
    </div>
  );

  const body = (
    <div className="flex flex-col bg-slate-50" style={{ height: inPopup ? '100vh' : '100%', minHeight: inPopup ? undefined : 480 }}>
      {head}
      <div className="flex-1 min-h-0 grid" style={{ gridTemplateColumns: 'minmax(230px, 280px) minmax(0, 1fr) minmax(280px, 340px)' }}>
        <div className="min-h-0 border-r border-slate-200 bg-slate-50">{outline}</div>
        <div className="min-h-0 bg-white">{editor}</div>
        <div className="min-h-0 border-l border-slate-200 bg-white">{right}</div>
      </div>
    </div>
  );

  if (inPopup) {
    return (
      <PopupWindow win={popupWin} title="시나리오 편집기 · 인외 공조 수사국" onClose={onClose} rootStyle={rootStyle}>
        {body}
      </PopupWindow>
    );
  }
  return (
    <MapFloatingWindow title="시나리오 편집기" icon={<FileText className="w-3.5 h-3.5 text-sky-400" />} initialPos={{ x: 120, y: 50 }} initialWidth={1020} initialHeight={660} minWidth={760} onClose={onClose}>
      {body}
    </MapFloatingWindow>
  );
}


/* ---- 효과음: 직접 넣은 소리 파일 재생 ---- */
const playingSfxAudios = new Set();
function playSfxUrl(url, volume = 0.8) {
  if (!url) return;
  try {
    const a = new Audio(url);
    a.volume = Math.max(0, Math.min(1, Number(volume) || 0.8));
    playingSfxAudios.add(a);
    a.addEventListener('ended', () => playingSfxAudios.delete(a));
    const pr = a.play();
    if (pr && pr.catch) pr.catch(() => playingSfxAudios.delete(a));
  } catch {
    /* ignore */
  }
}
function stopAllSfx() {
  playingSfxAudios.forEach((a) => {
    try {
      a.pause();
    } catch {
      /* ignore */
    }
  });
  playingSfxAudios.clear();
}
function playSfxEvent(ev) {
  if (!ev) return;
  if (ev.sfxKey === '__stop') return stopAllSfx();
  if (ev.url) return playSfxUrl(ev.url, ev.volume);
  playBoardSfx(ev.sfxKey);
}

/** 소리 파일을 Storage에 올리고, 안 되면 작은 파일만 문서 안에 넣음 */
async function storeAudioFile(file, roomId) {
  if (!file) return { url: '', where: 'none' };
  if (storage && auth?.currentUser && !storageUnavailableReason) {
    try {
      const ext = (String(file.name || '').split('.').pop() || 'mp3').toLowerCase().slice(0, 5);
      const safeRoom = String(roomId || 'room').replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = `vtt/${APP_NAMESPACE}/${safeRoom}/sfx/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const r = storageRef(storage, path);
      await withTimeout(uploadBytes(r, file, { contentType: file.type || 'audio/mpeg' }), 30000);
      const url = await withTimeout(getDownloadURL(r), 15000);
      return { url, where: 'storage' };
    } catch (err) {
      storageUnavailableReason =
        err?.code === 'storage/unauthorized' ? 'Storage 보안 규칙 권한이 없어요' : err?.message || 'Storage 업로드 실패';
    }
  }
  if (file.size > 300 * 1024) return { url: '', where: 'too-big' };
  const url = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => resolve('');
    fr.readAsDataURL(file);
  });
  return { url, where: 'inline' };
}


/* ============================================================================
   AUTO-CLAMPING FLOATING WINDOW COMPONENT (SWISS-TECH OBSIDIAN & COBALT FRAME)
   ============================================================================ */
let floatingWindowTopZ = 100;
function MapFloatingWindow({
  title,
  icon,
  initialPos = { x: 320, y: 80 },
  initialWidth = 420,
  initialHeight = null,
  resizable = true,
  minWidth = 300,
  minHeight = 180,
  onClose,
  headerExtra,
  children,
  bodyClassName = '',
  embedded = false,
  opacity,
}) {
  const [pos, setPos] = useState(initialPos);
  const [size, setSize] = useState(() => ({ w: initialWidth, h: initialHeight }));
  const [locked, setLocked] = useState(false);
  const [z, setZ] = useState(() => ++floatingWindowTopZ);
  const winRef = useRef(null);

  const bringToFront = () => {
    if (z !== floatingWindowTopZ) setZ(++floatingWindowTopZ);
  };

  const clampToViewport = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(winRef.current?.offsetWidth || initialWidth, vw - 24);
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

  const startResize = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    const ow = winRef.current?.offsetWidth || size.w;
    const oh = winRef.current?.offsetHeight || 400;
    const onMove = (mv) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setSize({
        w: Math.max(minWidth, Math.min(vw - pos.x - 8, ow + (mv.clientX - sx))),
        h: Math.max(minHeight, Math.min(vh - pos.y - 8, oh + (mv.clientY - sy))),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (embedded) return <div className="admin-embed">{children}</div>;

  return (
    <div
      ref={winRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        bringToFront();
      }}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `min(${size.w}px, calc(100vw - 24px))`,
        height: size.h ? `min(${size.h}px, calc(100vh - 64px))` : undefined,
        zIndex: z,
        ...(opacity !== undefined ? { opacity } : {}),
      }}
      className="vtt-window no-board-zoom fixed bg-white/95 backdrop-blur-md border-2 border-[#0a0d14] shadow-[6px_6px_0px_#0047ff] flex flex-col overflow-hidden text-xs text-slate-800"
    >
      <div
        onPointerDown={(e) => {
          bringToFront();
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
        className={`vtt-window__head px-3 py-2 bg-[#0a0d14] text-white border-b-2 border-[#0047ff] flex items-center justify-between gap-2 select-none shrink-0 ${
          locked ? 'cursor-default' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-1.5 font-black text-white truncate min-w-0">
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {headerExtra}
          <button
            type="button"
            onClick={() => setLocked((v) => !v)}
            title={locked ? '창 위치 잠금 해제' : '창 위치 고정'}
            className={`p-1 transition ${
              locked
                ? 'bg-[#0047ff] text-white'
                : 'text-slate-300 hover:bg-white/15'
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
            className="p-1 text-slate-300 hover:bg-rose-600 hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div
        className={`vtt-window__body overflow-y-auto bg-[#f8fafc] ${
          size.h ? 'flex-1 min-h-0' : 'max-h-[74vh]'
        } ${bodyClassName || 'p-3'}`}
      >
        {children}
      </div>
      {resizable && (
        <div
          onPointerDown={startResize}
          title="끌어서 창 크기 조절"
          className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize z-10"
          style={{
            background:
              'linear-gradient(135deg, transparent 50%, rgba(56,189,248,0.9) 50%, rgba(56,189,248,0.9) 62%, transparent 62%, transparent 74%, rgba(56,189,248,0.9) 74%, rgba(56,189,248,0.9) 86%, transparent 86%)',
          }}
        />
      )}
    </div>
  );
}

/** Three.js + Cannon.js 런타임 로더 (사전 로딩 및 실패 시 재시도 지원) */
let threeLoadPromise = null;
function loadThreeJs() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.THREE) return Promise.resolve(window.THREE);
  if (!threeLoadPromise) {
    threeLoadPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[data-threejs-cdn]');
      if (existing) {
        if (window.THREE) {
          resolve(window.THREE);
          return;
        }
        existing.addEventListener('load', () => resolve(window.THREE || null));
        existing.addEventListener('error', () => {
          threeLoadPromise = null;
          resolve(null);
        });
        return;
      }
      const script = document.createElement('script');
      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
      script.async = true;
      script.dataset.threejsCdn = 'true';
      script.onload = () => resolve(window.THREE || null);
      script.onerror = () => {
        threeLoadPromise = null;
        resolve(null);
      };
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
        if (window.CANNON) {
          resolve(window.CANNON);
          return;
        }
        existing.addEventListener('load', () => resolve(window.CANNON || null));
        existing.addEventListener('error', () => {
          cannonLoadPromise = null;
          resolve(null);
        });
        return;
      }
      const script = document.createElement('script');
      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/cannon.js/0.6.2/cannon.min.js';
      script.async = true;
      script.dataset.cannonjsCdn = 'true';
      script.onload = () => resolve(window.CANNON || null);
      script.onerror = () => {
        cannonLoadPromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    });
  }
  return cannonLoadPromise;
}

function makeD10Geometry(THREE) {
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

const polyGeomCache = new Map();
function getCachedPolyDiceGeometry(THREE, kind) {
  if (polyGeomCache.has(kind)) return polyGeomCache.get(kind);
  if (kind === 'd10') {
    const d10 = makeD10Geometry(THREE);
    polyGeomCache.set(kind, d10);
    return d10;
  }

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

  const result = { geom, info };
  polyGeomCache.set(kind, result);
  return result;
}

const neonFaceTextureCache = new Map();
function getNeonFaceTexture(THREE, rawText, needsDot = false) {
  const str = String(rawText ?? '');
  const withDot = needsDot && (str === '6' || str === '9') ? `${str}.` : str;
  const cacheKey = withDot;
  if (neonFaceTextureCache.has(cacheKey)) {
    return neonFaceTextureCache.get(cacheKey);
  }
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const fontSize = withDot.length >= 3 ? 48 : withDot.length === 2 ? 58 : 70;
    ctx.font = `700 ${fontSize}px Rajdhani, "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = 'rgba(0, 232, 255, 0.95)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#7ef6ff';
    ctx.fillText(withDot, 64, 67);

    ctx.shadowBlur = 5;
    ctx.fillStyle = '#e0fdff';
    ctx.fillText(withDot, 64, 67);
  }
  const tex = new THREE.CanvasTexture(cv);
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  neonFaceTextureCache.set(cacheKey, tex);
  return tex;
}

const mergedBeamGeomCache = new Map();
function getMergedEdgeBeams(THREE, kind, polyGeom) {
  if (mergedBeamGeomCache.has(kind)) return mergedBeamGeomCache.get(kind);

  const edgesGeom = new THREE.EdgesGeometry(polyGeom, 15);
  const edgePos = edgesGeom.attributes.position;
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  const uPos = unitCyl.attributes.position;
  const uIdx = unitCyl.index;

  const buildMergedForRadius = (radius) => {
    const positions = [];
    const indices = [];
    const yAxis = new THREE.Vector3(0, 1, 0);
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const segQuat = new THREE.Quaternion();
    const scaleVec = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();
    const tmpV = new THREE.Vector3();

    let vertOffset = 0;
    for (let i = 0; i < edgePos.count; i += 2) {
      vA.fromBufferAttribute(edgePos, i);
      vB.fromBufferAttribute(edgePos, i + 1);
      dir.subVectors(vB, vA);
      const len = dir.length();
      if (len < 1e-4) continue;
      mid.addVectors(vA, vB).multiplyScalar(0.5);
      segQuat.setFromUnitVectors(yAxis, dir.clone().normalize());
      scaleVec.set(radius, len, radius);
      mat4.compose(mid, segQuat, scaleVec);

      for (let v = 0; v < uPos.count; v++) {
        tmpV.fromBufferAttribute(uPos, v).applyMatrix4(mat4);
        positions.push(tmpV.x, tmpV.y, tmpV.z);
      }
      for (let k = 0; k < uIdx.count; k++) {
        indices.push(uIdx.getX(k) + vertOffset);
      }
      vertOffset += uPos.count;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    merged.setIndex(indices);
    return merged;
  };

  const result = {
    coreGeom: buildMergedForRadius(0.018),
    glowGeom: buildMergedForRadius(0.055),
  };
  edgesGeom.dispose();
  unitCyl.dispose();
  mergedBeamGeomCache.set(kind, result);
  return result;
}

let sharedDieMaterials = null;
function getSharedDieMaterials(THREE) {
  if (sharedDieMaterials) return sharedDieMaterials;
  const shadowCv = document.createElement('canvas');
  shadowCv.width = 64;
  shadowCv.height = 64;
  const g = shadowCv.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0.34)');
    grad.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  sharedDieMaterials = {
    shellMat: new THREE.MeshBasicMaterial({
      color: 0x062940,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    coreMat: new THREE.MeshBasicMaterial({
      color: 0xcffafe,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    glowMat: new THREE.MeshBasicMaterial({
      color: 0x22e8ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    planeGeom: new THREE.PlaneGeometry(1, 1),
    shadowPlaneGeom: new THREE.PlaneGeometry(2.4, 2.4),
    shadowTex: new THREE.CanvasTexture(shadowCv),
  };
  return sharedDieMaterials;
}

function makeNeonRayDieMesh(
  THREE,
  kind,
  polyData,
  labelFn,
  scaleVal = 1.0,
  needsDot = false
) {
  const group = new THREE.Group();
  const mats = getSharedDieMaterials(THREE);
  const beams = getMergedEdgeBeams(THREE, kind, polyData.geom);

  group.add(new THREE.Mesh(polyData.geom, mats.shellMat));
  group.add(new THREE.Mesh(beams.coreGeom, mats.coreMat));
  group.add(new THREE.Mesh(beams.glowGeom, mats.glowMat));

  const basisMat = new THREE.Matrix4();
  polyData.info.forEach((f, idx) => {
    const labelStr = labelFn(f, idx);
    const tex = getNeonFaceTexture(THREE, labelStr, needsDot);
    const faceMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const digitMesh = new THREE.Mesh(mats.planeGeom, faceMat);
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

function makeSoftShadowMesh(THREE, radius = 1.25) {
  const mats = getSharedDieMaterials(THREE);
  const mesh = new THREE.Mesh(
    mats.shadowPlaneGeom,
    new THREE.MeshBasicMaterial({
      map: mats.shadowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.scale.setScalar(radius / 1.2);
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
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let cleanupFn = null;
    setFallbackActive(false);

    Promise.all([loadThreeJs(), loadCannonJs()]).then(([THREE, CANNON]) => {
      if (cancelled) return;
      const el = host.current;
      if (!el || !THREE) {
        setFallbackActive(true);
        return;
      }
      el.innerHTML = '';
      el.style.opacity = '1';

      const W = Math.max(320, el.clientWidth || window.innerWidth || 960);
      const H = Math.max(240, el.clientHeight || window.innerHeight || 600);
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        });
      } catch {
        setFallbackActive(true);
        return;
      }
      renderer.setSize(W, H);
      renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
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
          : 'd10';

      const polyData = getCachedPolyDiceGeometry(THREE, usePolyKind);

      let specs = [];
      const singleD10 = sidesNum === 10 && (rollsRef.current || []).length > 0;
      if (singleD10) {
        // ★ v9: 1d10 은 십의 자리 없이 d10 하나씩 (10은 0 면)
        const unitsAll = Array.from({ length: 10 }, (_, i) => `${i}`);
        specs = (rollsRef.current || []).slice(0, 8).map((val) => ({
          kind: 'd10',
          tens: false,
          desiredLabel: `${(Number(val) || 0) % 10}`,
          allLabels: unitsAll,
        }));
      } else if (usePolyKind !== 'd10') {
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

      const scaleVal = specs.length > 4 ? 0.95 : 1.12;
      const boundZTop = 4.3;
      const boundZBottom = 1.9;
      const boundX = Math.max(3.6, Math.min(7.5, 5.1 * aspect));

      const frames = [];
      const fixedStep = 1 / 60;
      const maxSteps = 105;
      let finalQuats = [];

      if (CANNON) {
        const world = new CANNON.World();
        world.gravity.set(0, -46, 0);
        world.broadphase = new CANNON.NaiveBroadphase();
        world.solver.iterations = 7;
        world.allowSleep = true;

        const floorMat = new CANNON.Material('floor');
        const wallMat = new CANNON.Material('wall');
        const dieMat = new CANNON.Material('die');
        world.defaultContactMaterial.friction = 0.45;
        world.defaultContactMaterial.restitution = 0.32;
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, floorMat, {
            friction: 0.48,
            restitution: 0.36,
          })
        );
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, dieMat, {
            friction: 0.34,
            restitution: 0.52,
          })
        );
        world.addContactMaterial(
          new CANNON.ContactMaterial(dieMat, wallMat, {
            friction: 0.25,
            restitution: 0.48,
          })
        );

        const floorBody = new CANNON.Body({ mass: 0, material: floorMat });
        floorBody.addShape(new CANNON.Plane());
        floorBody.quaternion.setFromAxisAngle(
          new CANNON.Vec3(1, 0, 0),
          -Math.PI / 2
        );
        world.addBody(floorBody);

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
        addWall(-boundX, 0, Math.PI / 2);
        addWall(boundX, 0, -Math.PI / 2);
        addWall(0, -boundZTop, 0);
        addWall(0, boundZBottom, Math.PI);

        const halfExt = 0.78 * scaleVal;
        const boxShape = new CANNON.Box(
          new CANNON.Vec3(halfExt, halfExt, halfExt)
        );

        const throwDir = Math.random() < 0.5 ? 1 : -1;
        const bodies = specs.map((_, i) => {
          const spreadX = ((i % 3) - 1) * 1.15 + (Math.random() - 0.5) * 0.3;
          const spreadZ =
            (Math.floor(i / 3) - 0.3) * 1.15 + (Math.random() - 0.5) * 0.3;
          const startX = -throwDir * (boundX * 0.48) + spreadX;
          const startY = 3.8 + i * 0.45 + Math.random() * 0.6;
          const startZ = -1.4 + spreadZ;

          const body = new CANNON.Body({
            mass: 1.2,
            material: dieMat,
            position: new CANNON.Vec3(startX, startY, startZ),
            linearDamping: 0.16,
            angularDamping: 0.22,
            allowSleep: true,
            sleepSpeedLimit: 0.18,
            sleepTimeLimit: 0.25,
          });
          body.addShape(boxShape);
          body.quaternion.setFromEuler(
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2
          );

          const aimVx = throwDir * (6.2 + Math.random() * 3.0) - spreadX * 0.9;
          const aimVy = -1.4 + Math.random() * 1.6;
          const aimVz = (Math.random() - 0.5) * 3.2 - spreadZ * 0.7;
          body.velocity.set(aimVx, aimVy, aimVz);

          body.angularVelocity.set(
            (Math.random() - 0.5) * 26,
            (Math.random() - 0.5) * 26,
            (Math.random() - 0.5) * 26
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
              isFinite(b.position.y) ? Math.max(halfExt, b.position.y) : 1,
              isFinite(b.position.z) ? b.position.z : 0
            );
            const q = new THREE.Quaternion(
              isFinite(b.quaternion.x) ? b.quaternion.x : 0,
              isFinite(b.quaternion.y) ? b.quaternion.y : 0,
              isFinite(b.quaternion.z) ? b.quaternion.z : 0,
              isFinite(b.quaternion.w) ? b.quaternion.w : 1
            ).normalize();
            if (
              b.velocity.length() > 0.28 ||
              b.angularVelocity.length() > 0.7 ||
              b.position.y > halfExt + 0.5
            ) {
              allCalm = false;
            }
            return { p, q };
          });
          frames.push(snapshot);
          calmSteps = allCalm ? calmSteps + 1 : 0;
          if (calmSteps >= 10 && step >= 42) break;
        }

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
          if (kind !== 'd4' && bestDot > 0.7) {
            const corr = new THREE.Quaternion().setFromUnitVectors(
              bestN,
              worldUp
            );
            return corr.multiply(st.q.clone()).normalize();
          }
          return st.q.clone();
        });

        const blendCount = Math.min(8, frames.length);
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
        const fallbackFrames = 65;
        const dirs = specs.map((_, i) => ({
          p: new THREE.Vector3(-4.0 + i * 1.4, 4.0 + i * 0.4, -1.1),
          v: new THREE.Vector3(5.8, -1.0, 0.9 * (i % 2 ? 1 : -1)),
          q: new THREE.Quaternion(),
          w: new THREE.Vector3(12 + i, 15, -10),
        }));
        const dq = new THREE.Quaternion();
        for (let step = 0; step < fallbackFrames; step++) {
          const snap = dirs.map((d) => {
            d.v.y -= 44 * fixedStep;
            d.p.addScaledVector(d.v, fixedStep);
            if (d.p.y < 0.95) {
              d.p.y = 0.95;
              d.v.y *= -0.4;
              d.v.x *= 0.74;
              d.v.z *= 0.74;
              d.w.multiplyScalar(0.78);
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
          s.kind,
          polyData,
          (_, idx) => labels[idx] ?? `${idx + 1}`,
          scaleVal,
          needsDot
        );
        scene.add(mesh);

        const shadow = makeSoftShadowMesh(THREE, scaleVal * 1.15);
        scene.add(shadow);
        return { mesh, shadow };
      });

      const onResize = () => {
        if (!el) return;
        const nw = Math.max(320, el.clientWidth || W);
        const nh = Math.max(240, el.clientHeight || H);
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

      const renderAtFrame = (exactFrame) => {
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
        return idxA >= totalFrameCount - 1;
      };

      renderAtFrame(0);

      const loop = (now) => {
        const elapsedSec = (now - t0) / 1000;
        const finished = renderAtFrame(elapsedSec * 72);
        if (finished) {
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
        diceMeshes.forEach(({ mesh, shadow }) => {
          mesh.children.forEach((child) => {
            if (
              child.material &&
              child.material !== sharedDieMaterials?.shellMat &&
              child.material !== sharedDieMaterials?.coreMat &&
              child.material !== sharedDieMaterials?.glowMat
            ) {  
              child.material.dispose?.();
            }  
          });  
          if (shadow.material) shadow.material.dispose?.();
          scene.remove(mesh);
          scene.remove(shadow);
        });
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
    <>
      <div
        ref={host}
        className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-300"
      />
      {fallbackActive && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="coc-dice-3d w-24 h-24 bg-[#0a0d14]/95 border-2 border-[#0047ff] shadow-[0_0_24px_rgba(0,71,255,0.75)] flex items-center justify-center">
            <span className="text-3xl font-black font-mono text-cyan-200">
              {total}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

/* ============================================================================
   GAME THEME CSS + SWISS-TECH BLUEPRINT DESIGN + TURN ORDER HUD (UNCHANGED)
   ============================================================================ */
const GAME_THEME_CSS = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Rajdhani:wght@500;700&family=Noto+Sans+KR:wght@400;700;900&family=Noto+Serif+KR:wght@400;700&family=Nanum+Pen+Script&display=swap');
.blueprint-cut-br{clip-path:polygon(0 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%)}
.blueprint-cut-tr{clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,0 100%)}
.blueprint-grid-bg{
  background-color:#f4f6fa;
  background-image:
    linear-gradient(to right, rgba(0,71,255,0.06) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(0,71,255,0.06) 1px, transparent 1px);
  background-size:28px 28px;
}
.blueprint-stripes{
  background-image:repeating-linear-gradient(-45deg,#0047ff,#0047ff 3px,transparent 3px,transparent 7px);
}
.blueprint-barcode{
  background-image:repeating-linear-gradient(90deg,currentColor 0,currentColor 1.5px,transparent 1.5px,transparent 3.5px,currentColor 3.5px,currentColor 4.5px,transparent 4.5px,transparent 8px);
}
.blueprint-star-spark{
  clip-path:polygon(50% 0%,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0% 50%,40% 40%);
}
/* ===== 인외 공조 수사국 · 라이트 (밝은 테마 고정) =====
   변수: --ac 강조(코발트) --ink 선/글자 --slab 검은 띠 --paper 바탕 --edge 테두리 --sh 그림자 */
.gamefx{--ac:#1f4bff;--ink:#0b0d12;--slab:#0b0d12;--paper:#eceff4;--edge:2px;--sh:3px;
  --bg:rgba(247,248,251,.96);--tx:#0b0d12;--mu:#5a6478;--ln:rgba(11,13,18,.3);--btn:#1f4bff;
  --grid:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M24 20.5v7M20.5 24h7' stroke='%231f4bff' stroke-opacity='.5' stroke-width='1'/><path d='M0 .5h48M.5 0v48' stroke='%230b0d12' stroke-opacity='.045'/></svg>");
  font-family:'Noto Sans KR',sans-serif;color:var(--tx);background:var(--paper)}
.gamefx main{background:var(--stage-bg, var(--grid) 0 0/48px 48px, var(--paper))!important}
.gamefx .blueprint-grid-bg{background:var(--grid) 0 0/48px 48px, var(--bg)!important}
.gamefx .font-mono{font-family:'IBM Plex Mono',ui-monospace,monospace}

/* 면 · 글자 · 선 */
.gamefx :is(.bg-white,.bg-white\\/95,.bg-white\\/90,.bg-slate-50,.bg-slate-50\\/60,.bg-slate-50\\/70,.bg-slate-100,.bg-sky-50,.bg-sky-100){background:var(--bg)!important}
.gamefx :is(.bg-slate-200,.bg-white\\/80,.bg-white\\/60,.bg-\\[\\#f4f6fa\\],.bg-\\[\\#f8fafc\\]){background:rgba(11,13,18,.06)!important}
.gamefx :is(.text-slate-900,.text-slate-800,.text-slate-700){color:var(--tx)!important}
.gamefx :is(.text-slate-600,.text-slate-500,.text-slate-400){color:var(--mu)!important}
.gamefx :is(.text-sky-700,.text-sky-800,.text-sky-900){color:var(--ac)!important}
.gamefx :is(.border-slate-100,.border-slate-200,.border-slate-300){border-color:var(--ln)!important}
.gamefx :is(.border-\\[\\#0a0d14\\]){border-color:var(--ink)!important}
.gamefx :is(.border-\\[\\#0047ff\\],.border-sky-400){border-color:var(--ac)!important}
.gamefx :is(.hover\\:bg-sky-50:hover,.hover\\:bg-sky-100:hover,.hover\\:bg-slate-200:hover){background:color-mix(in srgb,var(--ac) 12%,transparent)!important}
.gamefx :is(.bg-sky-600,.bg-\\[\\#0047ff\\]){background:var(--btn)!important;color:#fff!important}
.gamefx .bg-\\[\\#0047ff\\]\\/25{background:color-mix(in srgb,var(--btn) 18%,transparent)!important}
.gamefx :is(.text-\\[\\#0047ff\\]){color:var(--ac)!important}
.gamefx .blueprint-stripes{background-image:repeating-linear-gradient(-45deg,var(--ac),var(--ac) 3px,transparent 3px,transparent 7px)}

/* 검은 띠(타이틀 바 · 탭 바) */
.gamefx .bg-\\[\\#0a0d14\\]{background:var(--slab)!important;color:#fff}
.gamefx .bg-\\[\\#0a0d14\\] :is(.text-slate-200,.text-slate-300,.text-slate-400,.text-slate-500){color:#c8d0e4!important}
.gamefx .bg-\\[\\#0a0d14\\] :is(.text-sky-400,.text-sky-300,.text-sky-200){color:#9db6ff!important}
.gamefx .bg-\\[\\#0a0d14\\] :is(.bg-\\[\\#0047ff\\],.bg-sky-600){background:var(--ac)!important}

/* 입력칸 */
.gamefx :is(input,textarea,select):not([type=color]):not([type=range]):not([type=checkbox]):not([type=radio]):not([class*=bg-slate-9]):not([class*=bg-black]){background:#fff!important;color:var(--tx)!important;border-color:var(--ink)!important}
.gamefx :is(input,textarea,select):focus{outline:2px solid var(--ac);outline-offset:-1px}
.gamefx ::-webkit-scrollbar{width:8px;height:8px}
.gamefx ::-webkit-scrollbar-thumb{background:var(--ink);border:2px solid var(--paper)}
.gamefx ::-webkit-scrollbar-track{background:rgba(11,13,18,.06)}

/* 상단 바: 흰 종이 + 잉크 선 + 코발트 밑줄 */
.gamefx header,.gamefx header.bg-\\[\\#0a0d14\\]{background:var(--bg)!important;color:var(--tx);border-bottom:var(--edge) solid var(--ink)!important;box-shadow:0 4px 0 var(--ac);position:relative}
.gamefx header.bg-\\[\\#0a0d14\\] .text-white:not([class*=bg-]){color:var(--tx)!important}
.gamefx header.bg-\\[\\#0a0d14\\] :is(.text-slate-200,.text-slate-300,.text-slate-400){color:var(--tx)!important}
.gamefx header.bg-\\[\\#0a0d14\\] .bg-white\\/5{background:#fff!important;border-color:var(--ink)!important}
.gamefx header.bg-\\[\\#0a0d14\\] :is(.hover\\:bg-white\\/15:hover,.hover\\:bg-white\\/10:hover){background:color-mix(in srgb,var(--ac) 14%,#fff)!important}
.gamefx header.bg-\\[\\#0a0d14\\] .bg-\\[\\#0047ff\\]\\/25{background:color-mix(in srgb,var(--ac) 14%,#fff)!important;color:var(--ac)!important}
.gamefx header.bg-\\[\\#0a0d14\\] .text-sky-200,.gamefx header.bg-\\[\\#0a0d14\\] .text-sky-300{color:var(--ac)!important}
.gamefx header.bg-\\[\\#0a0d14\\] .emblem-img{height:30px;width:auto;object-fit:contain}

/* 패널 · 창 */
.gamefx :is(aside,.no-board-zoom.fixed){box-shadow:none!important}
.gamefx aside{border-color:var(--ink)!important}
.gamefx .vtt-window{background:var(--window-bg, var(--bg))!important;border:var(--edge) solid var(--ink)!important;box-shadow:var(--sh) var(--sh) 0 var(--ink)!important}
.gamefx .vtt-window__head{background:var(--slab)!important;color:#fff;border-bottom:3px solid var(--ac)!important}
.gamefx .vtt-window__head::before{content:'';flex:none;width:11px;height:11px;margin-right:6px;background:var(--ac);clip-path:polygon(50% 0%,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0% 50%,40% 40%)}
.gamefx .vtt-window__body{background:transparent!important}
.gamefx[data-marks="1"] .vtt-window::after{content:'';position:absolute;inset:5px;pointer-events:none;opacity:.55;
  background:
  linear-gradient(var(--ac),var(--ac)) 0 0/10px 1.5px no-repeat,linear-gradient(var(--ac),var(--ac)) 0 0/1.5px 10px no-repeat,
  linear-gradient(var(--ac),var(--ac)) 100% 0/10px 1.5px no-repeat,linear-gradient(var(--ac),var(--ac)) 100% 0/1.5px 10px no-repeat,
  linear-gradient(var(--ac),var(--ac)) 0 100%/10px 1.5px no-repeat,linear-gradient(var(--ac),var(--ac)) 0 100%/1.5px 10px no-repeat,
  linear-gradient(var(--ac),var(--ac)) 100% 100%/10px 1.5px no-repeat,linear-gradient(var(--ac),var(--ac)) 100% 100%/1.5px 10px no-repeat}
.gamefx .coc-sheet-body{background:var(--sheet-bg, transparent)!important}
.gamefx .sheet-section{position:relative;background:var(--bg)!important;border:var(--edge) solid var(--ink)!important}
.gamefx .sheet-section__head{background:var(--slab)!important;color:#fff!important;border-bottom:3px solid var(--ac)!important}
.gamefx .sheet-section__head :is(span){color:inherit!important}
.gamefx[data-deco="1"] .sheet-section__head::after{content:'+ + + +';margin-left:auto;font:700 10px 'IBM Plex Mono',monospace;letter-spacing:.3em;color:var(--ac);opacity:.9}
.gamefx .sheet-num{background:#fff!important;border-color:var(--ink)!important;color:var(--tx)!important}
.gamefx .sheet-num:focus{border-color:var(--ac)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--ac) 30%,transparent)}

/* 채팅 */
.gamefx .ccf-composer{background:var(--bg)!important;border-color:var(--ink)!important;border-top:var(--edge) solid var(--ink)!important}
.gamefx .ccf-composer .ccf-input{background:#fff!important;border-color:var(--ink)!important}
.gamefx .chat-msg{background:#fff!important;border:1px solid var(--ln)!important;border-left:4px solid var(--ac)!important;color:var(--tx)}

/* 탭 바(아래쪽 고정) */
.gamefx .vtt-tabs{border-top:var(--edge) solid var(--ink)!important;border-bottom:0!important}
.gamefx .vtt-tabs button{letter-spacing:.04em}

/* 장식: 별 · 십자 · 바코드 (장식 끄면 숨김) */
.gamefx[data-deco="0"] :is(.blueprint-star-spark,.blueprint-barcode,.blueprint-stripes){display:none!important}

/* 턴 순서 HUD (밝은 버전) */
.turn-hud{position:absolute;top:14px;left:0;z-index:30;display:flex;flex-direction:column;gap:6px;width:295px;max-height:calc(100vh - 150px);overflow-y:auto;pointer-events:auto}
.turn-hud__round{width:fit-content;font:700 11px 'IBM Plex Mono',monospace;letter-spacing:.2em;color:#fff;padding:4px 12px 4px 10px;border-left:6px solid var(--ac,#1f4bff);background:var(--slab,#0b0d12)}
.turn-slot{transition:transform .25s ease}
.turn-slot.is-now{transform:translateX(8px)}
.turn-card{--c:#1f4bff;position:relative;display:flex;align-items:center;gap:10px;width:270px;height:46px;padding:0 28px 0 12px;border:var(--edge,2px) solid var(--ink,#0b0d12);border-left:6px solid var(--c);color:var(--tx,#0b0d12);text-align:left;cursor:pointer;overflow:hidden;
  background:#fff;box-shadow:var(--sh,3px) var(--sh,3px) 0 var(--ink,#0b0d12);transition:all .25s ease}
.is-now .turn-card{width:295px;height:66px;background:var(--ac,#1f4bff);color:#fff;border-left-color:var(--slab,#0b0d12)}
.turn-card__bg{position:absolute;inset:0;width:85%;height:100%;object-fit:cover;object-position:center 22%;opacity:.35;pointer-events:none;filter:grayscale(1) contrast(1.15);mix-blend-mode:multiply;
  -webkit-mask-image:linear-gradient(90deg,#000 25%,rgba(0,0,0,.35) 72%,transparent 100%);mask-image:linear-gradient(90deg,#000 25%,rgba(0,0,0,.35) 72%,transparent 100%)}
.is-now .turn-card__bg{opacity:.55;mix-blend-mode:luminosity}
.turn-card__dex{position:relative;z-index:2;flex:none;min-width:42px;font:700 18px 'IBM Plex Mono',monospace;line-height:1;color:var(--ac,#1f4bff)}
.is-now .turn-card__dex{font-size:24px;color:#fff}
.turn-card__info{position:relative;z-index:2;flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.turn-card__name{font-weight:900;font-size:12px;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.is-now .turn-card__name{font-size:14px}
.turn-card__sub{font:700 9px 'IBM Plex Mono',monospace;letter-spacing:.12em;color:var(--mu,#5a6478);text-transform:uppercase}
.is-now .turn-card__sub{color:#dbe4ff}
.turn-card__hp{position:relative;z-index:2;width:110px;height:5px;background:#fff;border:1px solid var(--ink,#0b0d12);transform:skewX(-18deg);overflow:hidden}
.turn-card__hp i{display:block;height:100%;background:var(--c)}
.turn-next{width:230px;margin-top:2px;padding:6px 14px;border:var(--edge,2px) solid var(--ink,#0b0d12);text-align:left;background:var(--slab,#0b0d12);color:#fff;
  font:700 12px 'IBM Plex Mono',monospace;letter-spacing:.16em;cursor:pointer;transition:background .2s}
.turn-next:hover{background:var(--ac,#1f4bff)}

.dice-result{animation:diceIn .3s ease-out}
.cutin-standing{animation:cutinStandIn .55s cubic-bezier(.2,1,.3,1) both}
.cutin-sweep{animation:cutinSweep .5s ease-out both}
.cutin-text{animation:cutinTextIn .5s .12s cubic-bezier(.2,1,.3,1) both}
@keyframes cutinStandIn{from{opacity:0;transform:translateX(-18%) scale(1.04)}to{opacity:1;transform:translateX(0) scale(1)}}
@keyframes cutinSweep{from{opacity:0;transform:translateX(-30%)}to{opacity:1;transform:translateX(0)}}
@keyframes cutinTextIn{from{opacity:0;transform:translateX(12%)}to{opacity:1;transform:translateX(0)}}
.dlg-collapsed{height:auto!important}
@keyframes diceIn{from{opacity:0;transform:translate(-50%,-8px) scale(.94)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
/* ===== 다듬기 레이어: 얇은 선 · 부드러운 면 · 여백 (위 규칙을 덮어씀) ===== */
.gamefx{--edge:1px;--paper:#f3f5f9;--bg:rgba(255,255,255,.94);--ln:rgba(11,13,18,.14);--soft:0 1px 2px rgba(11,13,18,.06),0 6px 18px -6px rgba(11,13,18,.14);--r:6px;
  --grid:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='56' height='56'><path d='M28 25v6M25 28h6' stroke='%231f4bff' stroke-opacity='.28' stroke-width='1'/></svg>")}
.gamefx main{background:var(--stage-bg, var(--grid) 0 0/56px 56px, var(--paper))!important}
.gamefx .blueprint-grid-bg{background:var(--grid) 0 0/56px 56px, var(--bg)!important}
.gamefx ::-webkit-scrollbar{width:6px;height:6px}
.gamefx ::-webkit-scrollbar-thumb{background:rgba(11,13,18,.28);border:0;border-radius:3px}
.gamefx ::-webkit-scrollbar-track{background:transparent}

/* 상단 바 */
.gamefx header{background:rgba(255,255,255,.92)!important;backdrop-filter:blur(8px);border-bottom:1px solid var(--ln)!important;box-shadow:0 1px 0 var(--ln),0 8px 24px -16px rgba(11,13,18,.25)}
.gamefx header::after{content:'';position:absolute;left:0;bottom:-1px;width:120px;height:2px;background:var(--ac)}
.gamefx header .bg-white\\/5{background:#fff!important;border:1px solid var(--ln)!important;border-radius:var(--r)}
.gamefx header button{border-radius:var(--r)}
.gamefx header button:hover{border-color:var(--ac)!important}

/* 패널 · 창 */
.gamefx aside{border-color:var(--ln)!important;background:var(--bg)!important}
.gamefx .vtt-window{border:1px solid var(--ln)!important;border-radius:8px;box-shadow:0 2px 4px rgba(11,13,18,.05),0 18px 40px -12px rgba(11,13,18,.28)!important;overflow:hidden}
.gamefx .vtt-window__head{background:linear-gradient(#fff,#f4f6fb)!important;color:var(--tx)!important;border-bottom:1px solid var(--ln)!important;border-top:3px solid var(--ac)!important;letter-spacing:.02em}
.gamefx .vtt-window__head :is(span,svg,button){color:inherit}
.gamefx .vtt-window__head::before{background:var(--ac);width:9px;height:9px}
.gamefx[data-marks="1"] .vtt-window::after{inset:7px;opacity:.35}
.gamefx .sheet-section{border:1px solid var(--ln)!important;border-radius:var(--r);overflow:hidden;box-shadow:var(--soft)}
.gamefx .sheet-section__head{background:linear-gradient(#fff,#f1f4fa)!important;color:var(--tx)!important;border-bottom:1px solid var(--ln)!important;border-left:3px solid var(--ac);font-size:12px;letter-spacing:.06em}
.gamefx[data-deco="1"] .sheet-section__head::after{opacity:.6}
.gamefx .sheet-num{border:1px solid var(--ln)!important;border-radius:4px}

/* 입력칸 · 버튼 */
.gamefx :is(input,textarea,select):not([type=color]):not([type=range]):not([type=checkbox]):not([type=radio]):not([class*=bg-slate-9]):not([class*=bg-black]){border:1px solid var(--ln)!important;border-radius:var(--r);transition:border-color .15s,box-shadow .15s}
.gamefx :is(input,textarea,select):focus{outline:0;border-color:var(--ac)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 18%,transparent)}
.gamefx :is(.bg-sky-600,.bg-\\[\\#0047ff\\]){border-radius:var(--r)}
.gamefx button{transition:background .15s,border-color .15s,color .15s,transform .1s}
.gamefx button:active{transform:translateY(1px)}

/* 채팅 */
.gamefx .ccf-composer{border-top:1px solid var(--ln)!important;background:#fff!important}
.gamefx .ccf-composer .ccf-input{border:1px solid var(--ln)!important;border-radius:var(--r)}
.gamefx .chat-msg{border:1px solid var(--ln)!important;border-left:3px solid var(--ac)!important;border-radius:var(--r);box-shadow:var(--soft)}

/* 탭 바 */
.gamefx .vtt-tabs{border-top:1px solid var(--ln)!important;background:#fff}
.gamefx .vtt-tabs button{font-size:12px;border-radius:0}


/* 턴 카드 · 파티 바 */
.turn-card{border:1px solid var(--ln)!important;border-left:4px solid var(--c)!important;border-radius:6px;box-shadow:var(--soft)!important;background:#fff}
.is-now .turn-card{border-color:var(--ac)!important;box-shadow:0 10px 24px -8px color-mix(in srgb,var(--ac) 55%,transparent)!important}
.turn-card__hp{transform:none;border-radius:3px;border-color:var(--ln)}
.turn-next{border:0!important;border-radius:6px;font-size:11px}
.turn-hud__round{border-radius:0 6px 6px 0;font-size:10px}

/* ===== 다듬기 2: 하드 그림자 · 두꺼운 테두리 · 검은 머리띠 정리 ===== */
.gamefx :is([class*="0px_#0047ff]"],[class*="0px_#0a0d14]"]){box-shadow:var(--soft)!important}
.gamefx .border-2:is([class*="border-[#0a0d14]"],.border-slate-300,.border-slate-200){border-width:1px!important;border-color:var(--ln)!important;border-radius:var(--r)}
.gamefx .border-b-2{border-bottom-width:1px!important}
.gamefx .border-r-2{border-right-width:1px!important}
.gamefx .border-l-2{border-left-width:1px!important}
.gamefx :is(.border-r-2,.border-l-2).border-\\[\\#0a0d14\\]{border-color:var(--ln)!important}
.gamefx .blueprint-cut-br{clip-path:none!important;border-radius:var(--r)}
.gamefx .quick-status-card{background:rgba(255,255,255,.96)!important;border-radius:var(--r);transition:transform .15s,box-shadow .15s,border-color .15s}
.gamefx .quick-status-card:hover{transform:translateX(3px);border-color:var(--ac)!important}
.gamefx .quick-status-card > div:first-child{border-radius:4px}

/* 검은 머리띠 → 밝은 머리띠 (패널 · 대화창) */
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2,.gamefx div.bg-\\[\\#0a0d14\\].border-b{background:linear-gradient(#fff,#f2f5fa)!important;color:var(--tx)!important;border-bottom:1px solid var(--ln)!important;box-shadow:inset 3px 0 0 var(--ac)}
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2 :is(.text-white,.text-slate-200,.text-slate-300,.text-slate-400,.text-slate-500),
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2 .text-white{color:var(--tx)!important}
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2 :is(.text-sky-400,.text-sky-300,.text-sky-200,.text-\\[\\#0047ff\\]){color:var(--ac)!important}
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2 :is(button,.bg-white\\/10,.bg-white\\/5){background:#fff!important;border:1px solid var(--ln)!important;color:var(--tx)!important;border-radius:4px}

/* 상단 바 선 */
.gamefx header.border-b-2{border-bottom:1px solid var(--ln)!important;box-shadow:0 8px 24px -16px rgba(11,13,18,.25)}

/* 하단 도구 막대: 흰 알약 */
.gamefx .bottom-toolbar{background:rgba(255,255,255,.94)!important;color:var(--tx)!important;border:1px solid var(--ln)!important;border-radius:12px;box-shadow:0 12px 32px -10px rgba(11,13,18,.35)!important;padding:5px 6px}
.gamefx .bottom-toolbar button:not([class*="bg-yellow"]):not([class*="bg-amber"]){background:rgba(11,13,18,.05)!important;color:var(--tx)!important;border-radius:8px}
.gamefx .bottom-toolbar button:not([class*="bg-yellow"]):not([class*="bg-amber"]):hover{background:color-mix(in srgb,var(--ac) 14%,#fff)!important;color:var(--ac)!important}

/* 토큰 이름표 · 시점 표시 */
.gamefx .bg-\\[\\#0a0d14\\]\\/85{background:rgba(11,13,18,.82)!important;border-radius:4px;border-color:transparent!important;backdrop-filter:blur(4px)}
.gamefx main > div:first-child [class*="blueprint"]{border-radius:var(--r)}

/* 입력부 · 우측 탭 바: 밝게 */
.gamefx div.p-2.bg-\\[\\#0a0d14\\].border-t-2{background:#fff!important;border-top:1px solid var(--ln)!important}
.gamefx .vtt-tabs.bg-\\[\\#0a0d14\\]{background:#fff!important;color:var(--tx)!important;border-top:1px solid var(--ln)!important;box-shadow:inset 0 2px 0 var(--ac)}
.gamefx .vtt-tabs.bg-\\[\\#0a0d14\\] button:not([class*="bg-"]){color:var(--mu)!important}
.gamefx .vtt-tabs.bg-\\[\\#0a0d14\\] button:not([class*="bg-"]):hover{color:var(--ac)!important}
.gamefx .vtt-tabs button.border-t-2{border-top-width:2px}

/* 시트 머리띠 · 어두운 선택칸 */
.gamefx .sheet-section__head :is(.text-white,.text-slate-200,.text-slate-300){color:var(--tx)!important}
.gamefx .sheet-section__head .text-slate-400{color:var(--mu)!important}
.gamefx select.bg-slate-900{background:#fff!important;color:var(--tx)!important;border:1px solid var(--ln)!important;border-radius:4px}
.gamefx .sheet-section{background:#fff!important}
.gamefx .sheet-section__head::after{color:var(--ac)}

/* 동그라미 제거: 패널(핸드아웃 보관함 · 채팅)의 원형 버튼을 각진 모양으로 */
.gamefx aside .rounded-full{border-radius:4px!important}
.gamefx aside button.rounded-full{border:1px solid var(--ln)!important;background:#fff!important;color:var(--mu)!important;box-shadow:none!important}
.gamefx aside button.rounded-full:hover{border-color:var(--ac)!important;color:var(--ac)!important}

/* 시트 +/- 버튼: 작은 사각 스테퍼 */
.gamefx .vtt-window button.rounded-full.w-6.h-6{width:22px!important;height:22px!important;border-radius:4px!important;border:1px solid var(--ln)!important;background:#fff!important;box-shadow:none!important;font-size:15px;font-weight:700;line-height:1;padding:0;transition:background .12s,border-color .12s,color .12s}
.gamefx .vtt-window button.rounded-full.w-6.h-6[class*="bg-rose"]{color:#e0245e!important}
.gamefx .vtt-window button.rounded-full.w-6.h-6[class*="bg-emerald"]{color:#0f9d6e!important}
.gamefx .vtt-window button.rounded-full.w-6.h-6[class*="bg-rose"]:hover{background:#fdecf2!important;border-color:#e0245e!important}
.gamefx .vtt-window button.rounded-full.w-6.h-6[class*="bg-emerald"]:hover{background:#e6f7f0!important;border-color:#0f9d6e!important}
.gamefx .vtt-window button.rounded-full.w-6.h-6.bg-\\\\[\\\\#0047ff\\\\]{background:var(--ac)!important;border-color:var(--ac)!important;color:#fff!important}
.gamefx .vtt-window button.rounded-full.w-6.h-6:disabled{opacity:.35}

/* 시트 ± 버튼: 둥근 빨강/초록 → 얇은 사각 버튼 */
.gamefx button.rounded-full.w-6.h-6{width:24px!important;height:24px!important;border-radius:5px!important;border:1px solid var(--ln)!important;background:#fff!important;box-shadow:none!important;font-weight:700;font-size:15px;transition:background .15s,border-color .15s,color .15s}
.gamefx button.rounded-full.w-6.h-6.bg-rose-500{color:#d6264a!important}
.gamefx button.rounded-full.w-6.h-6.bg-emerald-500{color:#0f9d6b!important}
.gamefx button.rounded-full.w-6.h-6.bg-rose-500:hover{background:#fff1f4!important;border-color:#d6264a!important}
.gamefx button.rounded-full.w-6.h-6.bg-emerald-500:hover{background:#edfbf5!important;border-color:#0f9d6b!important}
.gamefx button.rounded-full.w-6.h-6.bg-\\[\\#0047ff\\]{background:var(--ac)!important;color:#fff!important;border-color:var(--ac)!important;font-size:12px}

/* 핸드아웃 보관함 · 채팅: 동그라미 제거 (점은 숨기고, 나머지는 사각으로) */
.gamefx aside :is(span,i,div).rounded-full:empty{display:none!important}
.gamefx aside .rounded-full{border-radius:4px!important}
.gamefx aside button.rounded-full{background:#fff!important;border:1px solid var(--ln)!important;color:var(--mu)!important}
.gamefx aside button.rounded-full.w-6.h-6.shrink-0.bg-white{display:none!important}

/* ===== 다듬기 3: '디자인한 티'가 나는 장식 제거 ===== */
/* 의미 없는 장식(별·바코드·사선·십자·모서리 표식)은 항상 숨김 */
.gamefx :is(.blueprint-star-spark,.blueprint-barcode,.blueprint-stripes){display:none!important}
.gamefx .vtt-window::after,.gamefx[data-marks] .vtt-window::after{display:none!important}
.gamefx .sheet-section__head::after,.gamefx[data-deco] .sheet-section__head::after{display:none!important}
.gamefx{--grid:none;--soft:0 1px 2px rgba(11,13,18,.06)}
.gamefx main{background:var(--stage-bg, #f4f5f7)!important}
.gamefx .blueprint-grid-bg{background:var(--bg)!important}
.gamefx aside.blueprint-grid-bg{background:#fff!important}

/* 왼쪽 파란 막대 · 파란 밑줄 · 그라데이션 제거 → 평평한 흰 면 + 얇은 선 */
.gamefx header::after{display:none}
.gamefx .vtt-window__head{background:#fff!important;border-top:0!important;box-shadow:none!important}
.gamefx .vtt-window__head::before{display:none}
.gamefx div.bg-\\[\\#0a0d14\\].border-b-2,.gamefx div.bg-\\[\\#0a0d14\\].border-b{background:#fff!important;box-shadow:none!important}
.gamefx .sheet-section__head{background:#f7f8fa!important;border-left:0!important;letter-spacing:0;font-size:12px}
.gamefx .chat-msg{border:1px solid var(--ln)!important;border-radius:8px;box-shadow:none}
.gamefx .vtt-tabs.bg-\\[\\#0a0d14\\]{box-shadow:none}
.gamefx .vtt-tabs button.border-t-2{border-top-width:2px}
.gamefx .vtt-window{box-shadow:0 1px 3px rgba(11,13,18,.08),0 12px 32px -12px rgba(11,13,18,.25)!important}
.gamefx .sheet-section{box-shadow:none}
.gamefx .quick-status-card{box-shadow:none!important}
.gamefx .turn-card{box-shadow:none!important}

/* 과한 굵기 · 자간 · 작은 영문 대문자 느낌 완화 */
.gamefx .font-black{font-weight:700}
.gamefx .font-extrabold{font-weight:600}
.gamefx .font-mono{letter-spacing:0}
.gamefx .uppercase{text-transform:none}
.gamefx .tracking-widest,.gamefx .tracking-wider{letter-spacing:.02em}

/* 토큰 이름표 */
.gamefx .bg-\\[\\#0a0d14\\]\\/85{background:rgba(255,255,255,.92)!important;color:var(--tx)!important;border:1px solid var(--ln)!important}

/* 시스템 메시지 · 진행도 바 */
.gamefx .chat-system{border-radius:6px}
.gamefx .chat-system:hover{background:rgba(11,13,18,.04)}
.gamefx .progress-fill{background:var(--ac)!important}
.gamefx .progress-track{background:rgba(11,13,18,.1)!important}

/* 입력부 래퍼 · 시스템 메시지 · 진행도 */
.gamefx div.p-1\\.5.bg-\\[\\#0a0d14\\].border-t-2{background:#fff!important;border-top:1px solid var(--ln)!important}
.gamefx .ccf-composer{background:#fff!important}
.gamefx .chat-system{border-radius:6px}
.gamefx .chat-system:hover{background:rgba(11,13,18,.04)}
.gamefx .progress-fill{background:var(--ac)!important}
.gamefx .progress-track{background:rgba(11,13,18,.1)!important}

/* 관리자 콘솔 */
.gamefx .admin-console{background:#f7f8fa}
.gamefx .admin-tabs button{border-radius:0}
.gamefx .admin-embed{padding:0}
.gamefx.popup-root{min-height:100vh;background:#f7f8fa;color:#0b0d12}
.gamefx .admin-popup-body{height:100%}
.gamefx .admin-popup-body .admin-pane{overflow-y:auto}
.gamefx .board-context-menu button{color:#0b0d12;background:transparent}
.gamefx .board-context-menu button:hover{background:#eef2ff;color:#1f4bff}
.gamefx .board-context-menu button.\\!text-rose-600{color:#e11d48}

/* v14: 탭 줄 공통 모양 — 흰 띠 + 부드러운 그림자, 선택한 탭만 파랑 */
.gamefx .vtt-tabs,.gamefx .admin-tabs{background:#fff!important;color:var(--tx)!important;border:0!important;border-bottom:1px solid var(--ln)!important;box-shadow:0 7px 14px -9px rgba(15,23,42,.38)!important;position:relative;z-index:3}
.gamefx .vtt-tabs.order-last,.gamefx .vtt-tabs.grid,.gamefx .admin-tabs{border-bottom:0!important;border-top:1px solid var(--ln)!important;box-shadow:0 -7px 14px -9px rgba(15,23,42,.38)!important}
.gamefx .vtt-tabs button.bg-slate-100{background:transparent!important}
.gamefx .vtt-tabs button.bg-slate-100:hover{color:var(--ac)!important}
.gamefx .pal-suggest{background:#fff!important;box-shadow:0 -8px 22px -10px rgba(15,23,42,.35)!important}
.gamefx .pal-suggest button{background:transparent}
.gamefx .pal-suggest button.bg-blue-50{background:#eff4ff!important}

`;

/** 좌측 검은 그라데이션 컷인 스타일 턴 순서 HUD (원본 그대로 유지) */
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
      <div className="turn-hud__round">행동 순서 · {round}라운드</div>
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

/* ============================================================================
   ★ v5 ADDITIONS: CoC 7e SHEET (ROLL20 STYLE), RESOURCE GAUGES, MAP PANELS,
   CCFOLIA JSON HELPERS, CHAT PALETTE HELPERS
   ============================================================================ */
const COC_STAT_KEYS = ['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'];
const COC_STAT_LABELS = {
  STR: '근력',
  CON: '건강',
  SIZ: '크기',
  DEX: '민첩',
  APP: '외모',
  INT: '지능',
  POW: '정신',
  EDU: '교육',
};

// CoC 7판 기본 기능 목록 (기본치). 함수형 기본치는 특성치로 계산
const COC_DEFAULT_SKILLS = [
  ['회계', 5],
  ['인류학', 1],
  ['감정', 5],
  ['고고학', 1],
  ['예술/공예', 5],
  ['매혹', 15],
  ['오르기', 20],
  ['신용', 0],
  ['크툴루 신화', 0],
  ['변장', 5],
  ['회피', (st) => Math.floor((Number(st.DEX) || 0) / 2)],
  ['자동차 운전', 20],
  ['전기 수리', 10],
  ['말재주', 5],
  ['근접전(격투)', 25],
  ['사격(권총)', 20],
  ['사격(라이플/산탄총)', 25],
  ['응급처치', 30],
  ['역사', 5],
  ['위협', 15],
  ['도약', 20],
  ['외국어', 1],
  ['모국어', (st) => Number(st.EDU) || 0],
  ['법률', 5],
  ['자료조사', 20],
  ['듣기', 20],
  ['열쇠공', 1],
  ['기계 수리', 10],
  ['의학', 1],
  ['자연', 10],
  ['항법', 10],
  ['오컬트', 5],
  ['중장비 조작', 1],
  ['설득', 10],
  ['조종', 1],
  ['정신분석', 1],
  ['심리학', 10],
  ['승마', 5],
  ['과학', 1],
  ['손재주', 10],
  ['관찰력', 25],
  ['은밀행동', 20],
  ['생존술', 10],
  ['수영', 20],
  ['투척', 20],
  ['추적', 10],
];

const COC_BACKSTORY_FIELDS = [
  ['description', '외모 묘사'],
  ['ideology', '사상 / 신념'],
  ['people', '중요한 인물'],
  ['locations', '의미 있는 장소'],
  ['possessions', '소중한 소지품'],
  ['traits', '특징'],
  ['injuries', '부상 / 흉터'],
  ['phobias', '공포증 / 집착'],
  ['tomes', '마도서 · 주문 · 아티팩트'],
  ['encounters', '기묘한 존재와의 조우'],
];

const RESOURCE_KEY_MAP = {
  HP: 'hp',
  체력: 'hp',
  내구력: 'hp',
  MP: 'mp',
  마력: 'mp',
  SAN: 'san',
  이성: 'san',
  正気度: 'san',
  SAN値: 'san',
  LUCK: 'luck',
  행운: 'luck',
  운: 'luck',
  幸運: 'luck',
};
const RESOURCE_LABELS = { hp: 'HP', mp: 'MP', san: 'SAN', luck: '행운' };
const RESOURCE_MAX_KEYS = { hp: 'maxHp', mp: 'maxMp', san: 'maxSan' };

/** {관찰력}, {SAN}, {STR}, {DB} 같은 이름으로 캐릭터 값을 찾기 */
function resolveCharValue(ch, key) {
  if (!ch || !key) return null;
  const resKey = RESOURCE_KEY_MAP[key] || RESOURCE_KEY_MAP[key.toUpperCase()];
  if (resKey) return Number(ch[resKey]) || 0;
  const up = key.toUpperCase();
  if (up === '체구' || up === 'BUILD') return computeCoc7eDerivedStats(ch.stats).build;
  if (ch.stats && ch.stats[up] !== undefined) return Number(ch.stats[up]) || 0;
  if (up === 'DB') return computeCoc7eDerivedStats(ch.stats).db.replace(/^\+/, '');
  if (up === 'MOV') return ch.movOverride || computeCoc7eDerivedStats(ch.stats).mov;
  const sk = (ch.skills || []).find((x) => x.name === key);
  if (sk) return Number(sk.value) || 0;
  return null;
}


/** ★ v7: 세션 로그 HTML (탭별 색, 화자 아이콘(https 이미지만), 판정 결과 배지) */
function buildSessionLogHtml({ title, messages, channels, iconFor }) {
  const tabColors = ['#2563eb', '#64748b', '#7c3aed', '#0d9488', '#db2777', '#ea580c', '#16a34a'];
  const chList = channels || [];
  const tabColor = (id) => {
    const idx = Math.max(0, chList.findIndex((c) => c.id === id));
    return tabColors[idx % tabColors.length];
  };
  const tabLabel = (id) => chList.find((c) => c.id === id)?.label || id || 'main';
  const safeColor = (c) => (/^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : '#2563eb');
  const rows = (messages || [])
    .map((m) => {
      const color = safeColor(m.senderColor);
      const icon = iconFor ? iconFor(m) : '';
      const dice = m.diceResult
        ? `<div class="dice"><span class="f">${escapeHtml(m.diceResult.formula || '')}</span><span class="t">${escapeHtml(
            m.diceResult.total
          )}</span>${
            m.diceResult.tier
              ? `<span class="b" style="background:${safeColor(m.diceResult.badgeColor)}">${escapeHtml(m.diceResult.tier)}</span>`
              : ''
          }</div>`
        : '';
      return `<div class="msg" data-tab="${escapeHtml(m.channelId || 'main')}" style="border-left-color:${color}">
<div class="ic">${icon ? `<img src="${escapeHtml(icon)}" alt="">` : `<span style="background:${color}">${escapeHtml(String(m.senderName || '?').slice(0, 1))}</span>`}</div>
<div class="bd"><div class="hd"><span class="tab" style="background:${tabColor(m.channelId)}">${escapeHtml(tabLabel(m.channelId))}</span><b style="color:${color}">${escapeHtml(m.senderName || '')}</b>${m.isSecret ? '<span class="sec">SECRET</span>' : ''}<span class="tm">${escapeHtml(m.time || '')}</span></div>
<div class="tx">${m.diceResult ? escapeHtml(m.text || '') : richTextToHtml(escapeHtml(m.text || ''))}</div>${dice}</div></div>`;
    })
    .join('\n');
  const tabsUsed = Array.from(new Set((messages || []).map((m) => m.channelId || 'main')));
  const filterBtns = tabsUsed
    .map(
      (id) =>
        `<label><input type="checkbox" checked onchange="document.querySelectorAll('[data-tab=&quot;${escapeHtml(
          id
        )}&quot;]').forEach(e=>e.style.display=this.checked?'':'none')"> <span class="tab" style="background:${tabColor(id)}">${escapeHtml(
          tabLabel(id)
        )}</span></label>`
    )
    .join(' ');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(
    title
  )}</title><style>
body{margin:0;background:#0b1220;color:#e5edf7;font-family:'Noto Sans KR',system-ui,sans-serif}
header{position:sticky;top:0;background:#0a0d14;border-bottom:2px solid #2563eb;padding:14px 20px;z-index:2}
h1{margin:0 0 6px;font-size:18px}.filters{font-size:12px;display:flex;gap:10px;flex-wrap:wrap}
main{max-width:860px;margin:0 auto;padding:16px}
.msg{display:flex;gap:10px;padding:10px 12px;margin:6px 0;background:#111a2b;border-left:4px solid #2563eb;border-radius:4px}
.ic img,.ic span{width:40px;height:40px;border-radius:6px;object-fit:cover;object-position:top;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff}
.bd{flex:1;min-width:0}.hd{display:flex;align-items:center;gap:6px;font-size:13px;flex-wrap:wrap}
.tab{font-size:10px;color:#fff;padding:1px 6px;border-radius:3px;font-weight:700}
.sec{font-size:10px;background:#000;color:#fbbf24;padding:1px 5px}.tm{margin-left:auto;font-size:11px;color:#7b8aa3}
.tx{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.6;margin-top:3px}.spoil{background:#334155;color:transparent;cursor:pointer}.spoil.on{background:#e2e8f0;color:inherit}
.dice{margin-top:6px;display:flex;align-items:center;gap:8px;background:#050811;padding:6px 8px;border-radius:4px;font-size:12px;flex-wrap:wrap}
.dice .f{color:#7dd3fc;font-family:monospace}.dice .t{font-size:18px;font-weight:900}.dice .b{color:#fff;font-weight:800;padding:2px 6px;border-radius:3px}
</style></head><body><header><h1>${escapeHtml(title)}</h1><div class="filters">${filterBtns}</div></header><main>
${rows}
</main></body></html>`;
}

/** 1d3+1d4+2 처럼 여러 항이 섞인 주사위 식을 굴림 */
function rollDiceTerms(expr) {
  const clean = String(expr || '').replace(/\s+/g, '');
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(clean)) return null;
  const terms = clean.match(/[+-]?(\d*d\d+|\d+)/gi) || [];
  let total = 0;
  let diceTermCount = 0;
  let firstSides = null;
  let firstRolls = [];
  const parts = [];
  terms.forEach((t, idx) => {
    const sign = t.startsWith('-') ? -1 : 1;
    const body = t.replace(/^[+-]/, '');
    const prefix = sign < 0 ? '-' : idx > 0 ? '+' : '';
    const m = body.match(/^(\d*)d(\d+)$/i);
    if (m) {
      diceTermCount += 1;
      const c = Math.min(20, Math.max(1, parseInt(m[1] || '1', 10)));
      const s = Math.min(1000, Math.max(2, parseInt(m[2], 10)));
      const rs = [];
      for (let i = 0; i < c; i++) rs.push(Math.floor(Math.random() * s) + 1);
      total += sign * rs.reduce((a, b) => a + b, 0);
      parts.push(`${prefix}${c}d${s}(${rs.join(',')})`);
      if (firstSides === null) {
        firstSides = s;
        firstRolls = rs;
      }
    } else {
      const n = parseInt(body, 10) || 0;
      total += sign * n;
      parts.push(`${prefix}${n}`);
    }
  });
  return {
    total,
    detail: parts.join(''),
    diceTermCount,
    termCount: terms.length,
    firstSides,
    firstRolls,
  };
}

/** 코코포리아식 리소스 명령 :HP-1d3 / :SAN-1 / :MP+2 / :행운=50 */
function parseResourceCommand(trimmed, activeChar) {
  const m = trimmed.match(/^[:：]([^\s+\-=]+)\s*([+\-=])\s*([0-9dD+\-]+)(?:\s+(.*))?$/);
  if (!m || !activeChar) return null;
  const rawKey = m[1].trim();
  const key = RESOURCE_KEY_MAP[rawKey] || RESOURCE_KEY_MAP[rawKey.toUpperCase()];
  if (!key) return null;
  const op = m[2];
  const res = rollDiceTerms(m[3]);
  if (!res) return null;
  const cur = Number(activeChar[key]) || 0;
  const maxKey = RESOURCE_MAX_KEYS[key];
  const maxVal = maxKey
    ? Number(activeChar[maxKey]) || (key === 'san' ? 99 : 999)
    : 99;
  let next = op === '=' ? res.total : op === '+' ? cur + res.total : cur - res.total;
  next = Math.max(0, Math.min(maxVal, next));
  const delta = next - cur;
  const label = RESOURCE_LABELS[key];
  const note = m[4] ? ` [${m[4]}]` : '';
  let warn = '';
  if (key === 'san' && delta <= -5) warn = ' [일시적 광기 판정 필요]';
  if (key === 'hp' && delta < 0 && -delta >= Math.floor((Number(activeChar.maxHp) || 10) / 2))
    warn = ' [중상]';
  if (key === 'hp' && next === 0) warn = ' [HP 0]';
  const singleDie = res.diceTermCount === 1 && res.termCount === 1;
  return {
    isDice: singleDie,
    resourcePatch: { key, value: next, delta },
    diceResult: {
      formula: `:${label}${op}${m[3]} → ${res.detail}${note}`,
      total: res.total,
      rolls: singleDie ? res.firstRolls : undefined,
      tier: `${label} ${cur} → ${next}${warn}`,
      success: null,
      badgeColor: delta < 0 ? '#dc2626' : delta > 0 ? '#16a34a' : '#64748b',
      dieSides: res.firstSides || 6,
    },
  };
}

/** /r 1d3+1d4 처럼 여러 항 주사위 (3D 없이 결과 카드만) */
function parseMultiDiceCommand(trimmed) {
  const m = trimmed.match(/^(?:\/r(?:oll)?\s+)?([0-9dD+\-]+)(?:\s+(.*))?$/i);
  if (!m || !/d/i.test(m[1])) return null;
  const res = rollDiceTerms(m[1]);
  if (!res || res.termCount < 2) return null;
  return {
    isDice: false,
    diceResult: {
      formula: `${m[1]}${m[2] ? ` [${m[2]}]` : ''} → ${res.detail}`,
      total: res.total,
      tier: '',
      success: null,
      badgeColor: '#0047ff',
      dieSides: res.firstSides || 6,
    },
  };
}

/** 코코포리아 캐릭터 클립보드 JSON → 시트 데이터 */
/* 값이 빠진 곳("value":,) · 끝 쉼표 · 둥근 따옴표처럼 손으로 고친 JSON도 읽어요 */
function looseJsonParse(text) {
  const raw = String(text || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    const fixed = raw
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/:\s*(?=[,}\]])/g, ': null')
      .replace(/,\s*(?=[}\]])/g, '')
      .replace(/^\uFEFF/, '');
    return JSON.parse(fixed);
  }
}
const CCF_STAT_NAMES = { 근력: 'STR', 건강: 'CON', 크기: 'SIZ', 민첩: 'DEX', 민첩성: 'DEX', 외모: 'APP', 지능: 'INT', '지능(아이디어)': 'INT', 아이디어: 'INT', 정신: 'POW', 정신력: 'POW', 교육: 'EDU' };
function parseCcfoliaCharacterJson(text) {
  const parsed = looseJsonParse(text);
  const d = parsed && parsed.data ? parsed.data : parsed;
  if (!d || typeof d !== 'object') throw new Error('invalid');
  const params = Array.isArray(d.params) ? d.params : [];
  const paramMap = {};
  params.forEach((p) => {
    const lbl = String(p?.label || '').trim();
    if (lbl) paramMap[lbl] = p.value;
  });
  (Array.isArray(d.status) ? d.status : []).forEach((st) => {
    const lbl = String(st?.label || '').trim();
    if (lbl && st.value !== null && st.value !== undefined && st.value !== '') paramMap[lbl] = st.value;
  });
  const stats = {};
  const skills = [];
  params.forEach((p) => {
    const label = String(p?.label || '').trim();
    const v = parseInt(p?.value, 10);
    if (!label || isNaN(v)) return;
    const k = label.toUpperCase();
    if (['이동력', '체구', 'DB', 'MOV', 'BUILD', '빌드'].includes(k) || k === label && ['이동력', '체구'].includes(label)) return;
    if (COC_STAT_KEYS.includes(k)) stats[k] = v;
    else skills.push({ name: label, value: v, checked: false });
  });
  const commands = String(d.commands || '');
  commands.split('\n').forEach((line) => {
    const m = line.match(/CC[BP]?[+-]?\d*\s*<=\s*(\{[^}]+\}|\d+)\s*(.*)$/i);
    if (!m) return;
    let val = parseInt(m[1], 10);
    let nm = '';
    if (m[1].startsWith('{')) {
      const ref = m[1].slice(1, -1).trim();
      val = parseInt(paramMap[ref], 10);
      nm = ref;
    }
    const tail = (m[2] || '').trim();
    const bracket = tail.match(/[【\[]([^】\]]+)[】\]]/);
    if (bracket) nm = bracket[1].trim();
    else if (!nm) nm = tail;
    if (!nm || isNaN(val)) return;
    if (COC_STAT_KEYS.includes(nm.toUpperCase())) return;
    if (RESOURCE_KEY_MAP[nm] || RESOURCE_KEY_MAP[nm.toUpperCase()]) return;
    if (CCF_STAT_NAMES[nm]) {
      if (stats[CCF_STAT_NAMES[nm]] === undefined) stats[CCF_STAT_NAMES[nm]] = val;
      return;
    }
    if (!skills.some((s) => s.name === nm)) skills.push({ name: nm, value: val, checked: false });
  });
  const res = {};
  (Array.isArray(d.status) ? d.status : []).forEach((st) => {
    const raw = String(st?.label || '').trim();
    const key = RESOURCE_KEY_MAP[raw] || RESOURCE_KEY_MAP[raw.toUpperCase()];
    if (!key) return;
    let v = parseInt(st.value, 10);
    const mx = parseInt(st.max, 10);
    if (isNaN(v) && !isNaN(mx)) v = mx; /* 현재 값이 비어 있으면 최대값으로 */
    if (!isNaN(v)) res[key] = v;
    if (!isNaN(mx) && RESOURCE_MAX_KEYS[key]) res[RESOURCE_MAX_KEYS[key]] = mx;
  });
  const iconUrl = /^https?:\/\//i.test(String(d.iconUrl || '')) ? d.iconUrl : '';
  return {
    name: d.name ? String(d.name) : '',
    color: /^#[0-9a-fA-F]{3,8}$/.test(String(d.color || '')) ? d.color : '',
    memo: d.memo ? String(d.memo) : '',
    stats,
    skills,
    res,
    chatPalette: commands,
    iconUrl,
  };
}

/** 시트 → 코코포리아 캐릭터 클립보드 JSON */
function buildCcfoliaCharacterJson(ch) {
  const st = ch.stats || {};
  return JSON.stringify({
    kind: 'character',
    data: {
      name: ch.name || '',
      memo: ch.memo || '',
      initiative: Number(st.DEX) || 0,
      color: ch.color || '#0047ff',
      status: [
        { label: 'HP', value: Number(ch.hp) || 0, max: Number(ch.maxHp) || 0 },
        { label: 'MP', value: Number(ch.mp) || 0, max: Number(ch.maxMp) || 0 },
        { label: 'SAN', value: Number(ch.san) || 0, max: Number(ch.maxSan) || 99 },
        { label: '행운', value: Number(ch.luck) || 0, max: 99 },
      ],
      params: [
        ...COC_STAT_KEYS.map((k) => ({ label: k, value: String(Number(st[k]) || 0) })),
        ...(ch.skills || []).map((s) => ({ label: s.name, value: String(Number(s.value) || 0) })),
      ],
      commands:
        ch.chatPalette ||
        [
          'CC<={SAN} 【SAN 체크】',
          ...(ch.skills || []).map((s) => `CC<={${s.name}} 【${s.name}】`),
        ].join('\n'),
    },
  });
}

/** 캐릭터의 채팅 팔레트 줄 목록 (등록이 없으면 기능치로 자동 생성) */
function getChatPaletteLines(ch) {
  if (!ch) return [];
  const custom = String(ch.chatPalette || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (custom.length > 0) return custom;
  return [
    '1d100',
    '@이성',
    '@운',
    ...COC_STAT_KEYS.map((k) => `@${k}`),
    ...(ch.skills || []).map((s) => `@${s.name}`),
    ':HP-1d3',
    ':SAN-1',
    '/san 0/1d3',
  ];
}

/* ★ v20: 채팅 팔레트를 그룹(탭)으로 나누고, 입력 중 자동완성에 쓰는 함수들 */
const CCF_CMD_RE = /^(?:CC[BP]?[+-]?\d*\s*<=|[@:/]|\d*[dD]\d)|\{[^}]+\}|<=|>=/i;
function ccfPaletteItem(line, ch) {
  const t = String(line || '').trim().replace(/\s{2,}/g, ' ');
  const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
  let m = t.match(/^(CC[BP]?[+-]?\d*)\s*<=\s*(\{[^}]+\}|\d+)\s*(.*)$/i);
  if (m) {
    let val;
    let ref = '';
    if (m[2].startsWith('{')) {
      ref = m[2].slice(1, -1).trim();
      val = resolveCharValue(ch, ref);
    } else val = parseInt(m[2], 10);
    return { line: t, label: (m[3] || '').trim() || ref || t, value: num(val), sub: m[1].toUpperCase() === 'CC' ? '' : m[1].toUpperCase() };
  }
  if (t.startsWith('@') && t.length > 1) return { line: t, label: t.slice(1), value: num(resolveCharValue(ch, t.slice(1))), sub: '' };
  m = t.match(/^(\d*[dD]\d\S*)\s+(\S.*)$/);
  if (m) return { line: t, label: m[2], value: null, sub: m[1] };
  return { line: t, label: t, value: null, sub: '' };
}
/** 팔레트 → [{title, items:[{line,label,value,sub}]}] (빈 줄로 끊고, 제목 줄 · # 제목 · ■ 제목은 탭 이름이 돼요) */
function ccfPaletteGroups(ch) {
  if (!ch) return [];
  const raw = String(ch.chatPalette || '');
  const mk = (l) => ccfPaletteItem(l, ch);
  if (!raw.trim()) {
    const groups = [
      { title: '기본', items: ['1d100', '@이성', '@운', ...COC_STAT_KEYS.map((k) => `@${k}`)].map(mk) },
    ];
    if ((ch.skills || []).length) groups.push({ title: '기능', items: (ch.skills || []).map((x) => mk(`@${x.name}`)) });
    groups.push({ title: '수치 변경', items: [':HP-1d3', ':SAN-1', '/san 0/1d3'].map(mk) });
    return groups;
  }
  const groups = [];
  let cur = null;
  let chunkStart = true;
  const lines = raw.split('\n');
  const nextNonBlank = (i) => {
    for (let j = i + 1; j < lines.length; j += 1) {
      const t = lines[j].trim();
      if (!t) return '';
      return t;
    }
    return '';
  };
  const open = (title) => {
    cur = { title, items: [] };
    groups.push(cur);
  };
  lines.forEach((l, i) => {
    const t = l.trim();
    if (!t) {
      chunkStart = true;
      return;
    }
    const hm = t.match(/^(?:#{1,3}|■)\s*(.+)$/);
    if (hm) {
      open(hm[1].trim());
      chunkStart = false;
      return;
    }
    if (chunkStart && !CCF_CMD_RE.test(t) && CCF_CMD_RE.test(nextNonBlank(i))) {
      open(t);
      chunkStart = false;
      return;
    }
    chunkStart = false;
    if (!cur) open('기본');
    cur.items.push(mk(t));
  });
  const merged = [];
  groups.forEach((g) => {
    if (!g.items.length) return;
    const ex = merged.find((x) => x.title === g.title);
    if (ex) ex.items.push(...g.items);
    else merged.push(g);
  });
  return merged;
}
/** 입력한 글자로 팔레트 명령 찾기 (이름이 그 글자로 시작하는 것 먼저) */
function ccfPaletteSuggest(groups, query, max = 8) {
  const q = String(query || '').trim().replace(/^@/, '').toLowerCase();
  if (!q) return [];
  const seen = new Set();
  const out = [];
  groups.forEach((g) => {
    g.items.forEach((it) => {
      if (seen.has(it.line)) return;
      const lb = it.label.toLowerCase();
      const sc = lb.startsWith(q) ? 0 : lb.includes(q) ? 1 : it.line.toLowerCase().includes(q) ? 2 : -1;
      if (sc < 0) return;
      seen.add(it.line);
      out.push({ ...it, group: g.title, sc });
    });
  });
  out.sort((a, b) => a.sc - b.sc);
  return out.slice(0, max);
}

function mergeCcfoliaSkills(existing, incoming) {
  const next = [...(existing || [])];
  (incoming || []).forEach((sk) => {
    const idx = next.findIndex((s) => s.name === sk.name);
    if (idx >= 0) next[idx] = { ...next[idx], value: sk.value };
    else next.push(sk);
  });
  return next;
}

function upsertById(list, item) {
  if (!item || !item.id) return list;
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx < 0) return [...list, item];
  const next = [...list];
  next[idx] = { ...next[idx], ...item };
  return next;
}

/** 스탠딩 문서 { id: 'charId__exprId', charId, exprId, url } 를 맵에 반영 */
function applyStandingDoc(prev, d, removed) {
  if (!d) return prev;
  let charId = d.charId;
  let exprId = d.exprId;
  if ((!charId || !exprId) && d.id && String(d.id).includes('__')) {
    [charId, exprId] = String(d.id).split('__');
  }
  if (!charId || !exprId) return prev;
  const cur = { ...(prev[charId] || {}) };
  if (removed || !d.url) delete cur[exprId];
  else cur[exprId] = d.url;
  return { ...prev, [charId]: cur };
}

/** ★ v9: 코코포리아 입력창의 주사위 모양 아이콘 */

/* ============================================================================
   ★ v10: 왼쪽 위 탐사자 상태 카드 — 누르면 코코포리아처럼 펼치고 ▲▼로 조절
   ============================================================================ */
const QUICK_STATUS_ROWS = [
  { key: 'hp', maxKey: 'maxHp', label: 'HP', color: '#e11d48' },
  { key: 'san', maxKey: 'maxSan', label: 'SAN', color: '#0047ff', fallbackMax: 99 },
  { key: 'mp', maxKey: 'maxMp', label: 'MP', color: '#6366f1' },
  { key: 'luck', maxKey: null, label: '행운', color: '#059669', fallbackMax: 99 },
];

const QuickStatusCard = React.memo(function QuickStatusCard({
  ch,
  idx,
  portrait,
  canEdit,
  expanded,
  onToggle,
  onOpenSheet,
  onOpenPalette,
  onAdjust,
  onSetValue,
}) {
  const [editingKey, setEditingKey] = useState(null);
  const [draft, setDraft] = useState('');
  const rows = QUICK_STATUS_ROWS.map((r) => {
    const val = Number(ch[r.key]) || 0;
    const max = Number(r.maxKey ? ch[r.maxKey] : 0) || r.fallbackMax || Math.max(val, 1);
    return { ...r, val, max, pct: Math.max(0, Math.min(100, (val / (max || 1)) * 100)) };
  });
  const badge = (
    <div
      style={{ backgroundColor: ch.color || '#0047ff' }}
      className={`${expanded ? 'w-10 h-10' : 'w-8 h-8'} text-white font-mono font-black text-xs flex items-center justify-center overflow-hidden shrink-0 border border-[#0a0d14]`}
    >
      {portrait ? (
        <img src={portrait} alt={ch.name} className="w-full h-full object-cover object-top" />
      ) : (
        `0${idx + 1}`
      )}
    </div>
  );

  if (!expanded) {
    const [hp, san, mp, luck] = rows;
    return (
      <div
        role="button"
        tabIndex={0}
        title="눌러서 펼치기 (HP·SAN·MP·행운 조절)"
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
        className="quick-status-card bg-white/95 backdrop-blur-sm border-2 border-[#0a0d14] shadow-[4px_4px_0px_#0047ff] px-2.5 py-1.5 flex items-center gap-2.5 cursor-pointer hover:border-[#0047ff] transition relative overflow-hidden"
      >
        {badge}
        <div className="space-y-1 min-w-[132px]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-0.5">
            <span className="text-[10px] font-black text-slate-900 truncate max-w-[92px]">{ch.name}</span>
            <span className="flex items-center gap-0.5 font-mono text-[9px] font-black text-[#0047ff]">
              HO{idx + 1}
              <ChevronDown className="w-3 h-3" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10px] font-bold">
            {[hp, san].map((r) => (
              <div key={r.key} className="space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-slate-500">{r.label}</span>
                  <span className="font-mono font-black" style={{ color: r.color }}>
                    {r.val}/{r.max}
                    {r.key === 'hp' && ch.majorWound ? '⚠' : ''}
                  </span>
                </div>
                <div className="h-1 bg-slate-200 overflow-hidden">
                  <div style={{ width: `${r.pct}%`, backgroundColor: r.color }} className="h-full" />
                </div>
              </div>
            ))}
            {[mp, luck].map((r) => (
              <div key={r.key} className="flex items-center justify-between gap-1">
                <span className="text-slate-500">{r.label}</span>
                <span className="font-mono font-black" style={{ color: r.color }}>
                  {r.val}/{r.max}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="quick-status-card quick-status-card--open bg-[#141a26]/95 backdrop-blur-sm border-2 border-[#0a0d14] shadow-[4px_4px_0px_#0047ff] text-slate-100 w-[260px] overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onToggle();
        }}
        title="눌러서 접기"
        className="flex items-center gap-2 px-2 py-1.5 bg-black/30 cursor-pointer"
      >
        {badge}
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-black truncate">{ch.name}</div>
          <div className="text-[9px] font-mono font-bold text-sky-300">
            HO{idx + 1}
            {ch.occupation ? ` · ${ch.occupation}` : ''}
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            title="채팅 팔레트"
            onClick={(e) => {
              e.stopPropagation();
              onOpenPalette();
            }}
            className="p-1 text-slate-300 hover:text-white hover:bg-white/10"
          >
            <ListIcon className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          title={canEdit ? '시트 열기 · 수정' : '시트 보기'}
          onClick={(e) => {
            e.stopPropagation();
            onOpenSheet();
          }}
          className="p-1 text-slate-300 hover:text-white hover:bg-white/10"
        >
          <Edit3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="접기"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          className="p-1 text-slate-300 hover:text-white hover:bg-white/10"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
      <div className="px-2.5 py-2 space-y-1.5">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-2 text-[12px] font-bold">
            <span className="w-9 shrink-0 text-slate-300 truncate">{r.label}</span>
            <div className="flex-1 h-3.5 bg-white/10 overflow-hidden relative">
              <div style={{ width: `${r.pct}%`, backgroundColor: r.color }} className="h-full transition-[width] duration-300" />
            </div>
            {editingKey === r.key ? (
              <input
                autoFocus
                type="number"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => {
                  const n = parseInt(draft, 10);
                  if (!Number.isNaN(n)) onSetValue(r.key, n, r.max);
                  setEditingKey(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setEditingKey(null);
                }}
                className="w-12 bg-black/40 border border-sky-400 px-1 text-right font-mono text-[12px] text-white"
              />
            ) : (
              <button
                type="button"
                disabled={!canEdit}
                title={canEdit ? '눌러서 숫자 직접 입력' : undefined}
                onClick={() => {
                  setDraft(String(r.val));
                  setEditingKey(r.key);
                }}
                className="w-14 text-right font-mono tabular-nums text-white disabled:cursor-default"
              >
                {r.val}
                <span className="text-slate-400">/{r.max}</span>
              </button>
            )}
            {canEdit && (
              <span className="flex items-center shrink-0">
                <button
                  type="button"
                  title={`${r.label} +1 (Shift: +5)`}
                  onClick={(e) => onAdjust(r.key, e.shiftKey ? 5 : 1, r.max)}
                  className="w-6 h-6 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10"
                >
                  ▲
                </button>
                <button
                  type="button"
                  title={`${r.label} -1 (Shift: -5)`}
                  onClick={(e) => onAdjust(r.key, e.shiftKey ? -5 : -1, r.max)}
                  className="w-6 h-6 flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10"
                >
                  ▼
                </button>
              </span>
            )}
          </div>
        ))}
        {ch.majorWound && <div className="text-[10px] font-black text-rose-300">⚠ 중상</div>}
      </div>
    </div>
  );
});

/* ============================================================================
   ★ v10: 채팅 꾸밈 — **굵게** *기울임* __밑줄__ ~~취소선~~ ||가림|| |글자《루비》
   ============================================================================ */
const RICH_TEXT_RE =
  /\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\|\|([\s\S]+?)\|\||\*(?![\s*])([^*\n]+?)\*|\|([^|《\n]{1,40})《([^》\n]{1,40})》|\[#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\]([\s\S]+?)\[\/#\]/g;

function SpoilerText({ children }) {
  const [shown, setShown] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      title={shown ? '' : '눌러서 보기'}
      onClick={() => setShown(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') setShown(true);
      }}
      className={`rich-spoiler px-0.5 ${shown ? 'bg-slate-200/60' : 'bg-slate-700 text-transparent cursor-pointer select-none'}`}
    >
      {children}
    </span>
  );
}

function renderRichText(text, depth = 0) {
  const src = String(text ?? '');
  if (!src || depth > 4 || !/[*_~|《[]/.test(src)) return src;
  const out = [];
  let last = 0;
  let k = 0;
  RICH_TEXT_RE.lastIndex = 0;
  const re = new RegExp(RICH_TEXT_RE.source, 'g');
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const key = `rt${depth}-${k++}`;
    if (m[1] !== undefined) out.push(<strong key={key} className="font-black">{renderRichText(m[1], depth + 1)}</strong>);
    else if (m[2] !== undefined) out.push(<u key={key}>{renderRichText(m[2], depth + 1)}</u>);
    else if (m[3] !== undefined) out.push(<s key={key} className="opacity-70">{renderRichText(m[3], depth + 1)}</s>);
    else if (m[4] !== undefined) out.push(<SpoilerText key={key}>{renderRichText(m[4], depth + 1)}</SpoilerText>);
    else if (m[5] !== undefined) out.push(<em key={key} className="italic">{renderRichText(m[5], depth + 1)}</em>);
    else if (m[6] !== undefined)
      out.push(
        <ruby key={key}>
          {m[6]}
          <rp>(</rp>
          <rt className="text-[0.6em]">{m[7]}</rt>
          <rp>)</rp>
        </ruby>
      );
    else if (m[8] !== undefined)
      out.push(
        <span key={key} style={{ color: `#${m[8]}` }}>
          {renderRichText(m[9], depth + 1)}
        </span>
      );
    last = re.lastIndex;
  }
  if (!out.length) return src;
  if (last < src.length) out.push(src.slice(last));
  return out;
}

function RichText({ text }) {
  return <>{renderRichText(text)}</>;
}

/** 로그 저장용: 이미 escape된 문자열에 같은 꾸밈을 HTML로 */
function richTextToHtml(escaped, depth = 0) {
  if (!escaped || depth > 4) return escaped || '';
  const re = new RegExp(RICH_TEXT_RE.source, 'g');
  return String(escaped).replace(re, (all, b, u, st, sp, it, rb, rt, col, colTx) => {
    if (b !== undefined) return `<b>${richTextToHtml(b, depth + 1)}</b>`;
    if (u !== undefined) return `<u>${richTextToHtml(u, depth + 1)}</u>`;
    if (st !== undefined) return `<s>${richTextToHtml(st, depth + 1)}</s>`;
    if (sp !== undefined) return `<span class="spoil" onclick="this.classList.add('on')">${richTextToHtml(sp, depth + 1)}</span>`;
    if (it !== undefined) return `<i>${richTextToHtml(it, depth + 1)}</i>`;
    if (rb !== undefined) return `<ruby>${rb}<rp>(</rp><rt>${rt}</rt><rp>)</rp></ruby>`;
    if (col !== undefined) return `<span style="color:#${col}">${richTextToHtml(colTx, depth + 1)}</span>`;
    return all;
  });
}

/** 입력칸에서 고른 글자를 꾸밈 기호로 감싸기 */
function wrapTextareaSelection(el, before, after, setValue) {
  if (!el) return;
  const { selectionStart: a, selectionEnd: b, value } = el;
  const picked = value.slice(a, b);
  const next = value.slice(0, a) + before + picked + after + value.slice(b);
  setValue(next);
  requestAnimationFrame(() => {
    try {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + picked.length);
    } catch {
      /* ignore */
    }
  });
}

/* ============================================================================
   ★ v10: 장면 전환 연출
   ============================================================================ */
const SCENE_TRANSITIONS = [
  { id: 'none', label: '바로 바꾸기' },
  { id: 'fade', label: '검게 어두워졌다 밝아짐' },
  { id: 'white', label: '하얗게 번쩍' },
  { id: 'wipe', label: '옆으로 닦아내기' },
  { id: 'shutter', label: '위아래 셔터' },
  { id: 'iris', label: '원으로 닫혔다 열림' },
  { id: 'blur', label: '흐려졌다 선명해짐' },
];

const SCENE_FX_CSS = `
@keyframes sfx-cover{0%{opacity:0}42%{opacity:1}58%{opacity:1}100%{opacity:0}}
@keyframes sfx-wipe{0%{transform:translateX(-102%)}42%{transform:translateX(0)}58%{transform:translateX(0)}100%{transform:translateX(102%)}}
@keyframes sfx-shut-t{0%{transform:translateY(-101%)}42%,58%{transform:translateY(0)}100%{transform:translateY(-101%)}}
@keyframes sfx-shut-b{0%{transform:translateY(101%)}42%,58%{transform:translateY(0)}100%{transform:translateY(101%)}}
@keyframes sfx-iris{0%{clip-path:circle(0% at 50% 50%)}42%,58%{clip-path:circle(75% at 50% 50%)}100%{clip-path:circle(0% at 50% 50%)}}
@keyframes sfx-blur{0%{backdrop-filter:blur(0);background:rgba(10,13,20,0)}42%,58%{backdrop-filter:blur(18px);background:rgba(10,13,20,.55)}100%{backdrop-filter:blur(0);background:rgba(10,13,20,0)}}
@keyframes sfx-title{0%,30%{opacity:0;transform:translateY(8px)}45%,62%{opacity:1;transform:none}80%,100%{opacity:0}}
@keyframes spot-pulse{0%{transform:scale(.7);opacity:.9}100%{transform:scale(2.1);opacity:0}}
@keyframes spot-flash{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,0)}50%{box-shadow:0 0 0 14px rgba(251,191,36,.55)}}
`;

function SceneTransitionOverlay({ fx }) {
  const ms = Math.max(300, Number(fx?.ms) || 1200);
  const anim = (name) => `${name} ${ms}ms cubic-bezier(.65,0,.35,1) forwards`;
  const type = fx?.type || 'fade';
  return (
    <div className="absolute inset-0 z-[66] pointer-events-none overflow-hidden scene-fx">
      <style>{SCENE_FX_CSS}</style>
      {type === 'fade' && <div className="absolute inset-0 bg-black" style={{ animation: anim('sfx-cover') }} />}
      {type === 'white' && <div className="absolute inset-0 bg-white" style={{ animation: anim('sfx-cover') }} />}
      {type === 'wipe' && <div className="absolute inset-0 bg-[#05070c]" style={{ animation: anim('sfx-wipe') }} />}
      {type === 'shutter' && (
        <>
          <div className="absolute inset-x-0 top-0 h-1/2 bg-[#05070c] border-b-2 border-[#0047ff]" style={{ animation: anim('sfx-shut-t') }} />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[#05070c] border-t-2 border-[#0047ff]" style={{ animation: anim('sfx-shut-b') }} />
        </>
      )}
      {type === 'iris' && <div className="absolute inset-0 bg-black" style={{ animation: anim('sfx-iris') }} />}
      {type === 'blur' && <div className="absolute inset-0" style={{ animation: anim('sfx-blur') }} />}
      {fx?.showTitle && fx?.sceneName && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            style={{ animation: anim('sfx-title') }}
            className={`px-6 py-2 text-2xl sm:text-3xl font-black tracking-widest ${
              type === 'white' ? 'text-slate-900' : 'text-white'
            } drop-shadow-[0_2px_8px_rgba(0,0,0,.8)]`}
          >
            {fx.sceneName}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   ★ v10: 조사 지점 — 맵 위에 확실히 보이는 표시
   ============================================================================ */
const InvestigationSpotsLayer = React.memo(function InvestigationSpotsLayer({
  spots,
  isGm,
  boardZoom,
  flashing,
  openId,
  onToggle,
  onMove,
}) {
  if (!spots?.length) return null;
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 4 }}>
      <style>{SCENE_FX_CSS}</style>
      {spots.map((sp) => {
        if (sp.state === 'hidden' && !isGm) return null;
        const sz = Math.round(44 * (Number(sp.size) || 1));
        const hidden = sp.state === 'hidden';
        const done = sp.state === 'done';
        const ring = done ? '#10b981' : hidden ? '#94a3b8' : '#f59e0b';
        return (
          <div
            key={sp.id}
            data-spot-id={sp.id}
            className="investigation-spot token-item absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            style={{ left: sp.x, top: sp.y, pointerEvents: 'auto', opacity: hidden ? 0.6 : 1 }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button === 2) return;
              const sx = e.clientX;
              const sy = e.clientY;
              let moved = false;
              const el = e.currentTarget;
              const mv = (ev) => {
                if (!isGm) return;
                const dx = (ev.clientX - sx) / boardZoom;
                const dy = (ev.clientY - sy) / boardZoom;
                if (!moved && Math.hypot(dx, dy) < 4) return;
                moved = true;
                el.style.left = `${sp.x + dx}px`;
                el.style.top = `${sp.y + dy}px`;
              };
              const up = (ev) => {
                window.removeEventListener('pointermove', mv);
                window.removeEventListener('pointerup', up);
                if (moved) {
                  onMove(sp.id, Math.round(sp.x + (ev.clientX - sx) / boardZoom), Math.round(sp.y + (ev.clientY - sy) / boardZoom));
                } else {
                  onToggle(sp.id);
                }
              };
              window.addEventListener('pointermove', mv);
              window.addEventListener('pointerup', up);
            }}
          >
            <div
              className={`relative rounded-full flex items-center justify-center cursor-pointer ${openId === sp.id ? 'ring-4 ring-sky-400' : ''}`}
              style={{
                width: sz,
                height: sz,
                background: done ? 'rgba(16,185,129,.85)' : hidden ? 'rgba(71,85,105,.75)' : 'rgba(245,158,11,.92)',
                border: `3px ${hidden ? 'dashed' : 'solid'} ${done ? '#d1fae5' : '#fff'}`,
                boxShadow: `0 0 0 2px ${ring}, 0 4px 14px rgba(0,0,0,.45)`,
                animation: flashing && !hidden && !done ? 'spot-flash 0.6s ease-in-out infinite' : undefined,
              }}
            >
              {!hidden && !done && (
                <>
                  <span
                    className="absolute inset-0 rounded-full border-4"
                    style={{ borderColor: ring, animation: 'spot-pulse 1.6s ease-out infinite' }}
                  />
                  <span
                    className="absolute inset-0 rounded-full border-4"
                    style={{ borderColor: ring, animation: 'spot-pulse 1.6s ease-out .8s infinite' }}
                  />
                </>
              )}
              {done ? (
                <span className="text-white font-black" style={{ fontSize: sz * 0.45 }}>✓</span>
              ) : hidden ? (
                <EyeOff className="text-white" style={{ width: sz * 0.45, height: sz * 0.45 }} />
              ) : (
                <Search className="text-white" style={{ width: sz * 0.48, height: sz * 0.48 }} strokeWidth={3} />
              )}
            </div>
            <div
              className={`mt-1 px-2 py-0.5 text-[11px] font-black whitespace-nowrap shadow ${
                done ? 'bg-emerald-900/85 text-emerald-100' : hidden ? 'bg-slate-800/85 text-slate-300' : 'bg-[#0a0d14]/90 text-amber-200'
              }`}
            >
              {hidden ? '(숨김) ' : ''}
              {sp.label || '조사 지점'}
            </div>
          </div>
        );
      })}
    </div>
  );
});

function SpotPopover({ spot, isGm, boardZoom, handouts, canInvestigate, onPatch, onDelete, onClose, onInvestigate, onReveal, onOpenHandout, canSeeHandout }) {
  const [label, setLabel] = useState(spot.label || '');
  const [hint, setHint] = useState(spot.hint || '');
  const [skill, setSkill] = useState(spot.skill || '');
  useEffect(() => {
    setLabel(spot.label || '');
    setHint(spot.hint || '');
    setSkill(spot.skill || '');
  }, [spot.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const linked = handouts.find((h) => h.id === spot.handoutId);
  return (
    <div
      className="no-board-zoom absolute"
      style={{ left: spot.x + 30, top: spot.y - 20, transform: `scale(${1 / boardZoom})`, transformOrigin: '0 0', zIndex: 200 }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="w-64 bg-[#0a0d14] border-2 border-amber-400 shadow-2xl text-slate-100 text-[11px]">
        <div className="flex items-center justify-between px-2 py-1 bg-amber-500/20 border-b border-amber-400/40">
          <span className="font-black text-amber-200 flex items-center gap-1">
            <Search className="w-3.5 h-3.5" /> 조사 지점
          </span>
          <button type="button" onClick={onClose} className="p-0.5 hover:bg-white/10">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        {isGm ? (
          <div className="p-2 space-y-1.5">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onBlur={() => label !== spot.label && onPatch({ label })}
              placeholder="이름 (예: 책상 서랍)"
              className="w-full bg-black/40 border border-white/15 px-2 py-1 font-bold"
            />
            <textarea
              rows={2}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              onBlur={() => hint !== (spot.hint || '') && onPatch({ hint })}
              placeholder="플레이어에게 보일 설명 (예: 먼지가 쌓인 서랍)"
              className="w-full bg-black/40 border border-white/15 px-2 py-1"
            />
            <div className="flex items-center gap-1">
              <span className="text-slate-400 shrink-0">판정</span>
              <input
                list="spot-skill-list"
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
                onBlur={() => skill !== (spot.skill || '') && onPatch({ skill: skill.trim() })}
                placeholder="없음 (말로만)"
                className="flex-1 min-w-0 bg-black/40 border border-white/15 px-2 py-1"
              />
              <datalist id="spot-skill-list">
                {['관찰력', '도서관 이용', '듣기', '심리학', '자물쇠 따기', '의학', '오컬트', '크툴루 신화', '행운', '아이디어', '지식'].map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </div>
            <select
              value={spot.handoutId || ''}
              onChange={(e) => onPatch({ handoutId: e.target.value })}
              className="w-full bg-black/40 border border-white/15 px-1 py-1"
            >
              <option value="">연결된 핸드아웃 없음</option>
              {handouts.map((h) => (
                <option key={h.id} value={h.id}>
                  📄 {h.title}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-1">
              {[
                ['hidden', '숨김'],
                ['open', '조사 가능'],
                ['done', '조사 끝'],
              ].map(([st, lb]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onPatch({ state: st })}
                  className={`py-1 font-black border ${
                    (spot.state || 'open') === st ? 'bg-amber-400 text-slate-900 border-amber-300' : 'border-white/15 hover:bg-white/10'
                  }`}
                >
                  {lb}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <span className="text-slate-400">크기</span>
              {[0.75, 1, 1.5, 2].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => onPatch({ size: z })}
                  className={`px-1.5 py-0.5 border font-mono ${
                    (Number(spot.size) || 1) === z ? 'bg-white text-slate-900' : 'border-white/15'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 pt-1 border-t border-white/10">
              {linked && (
                <button type="button" onClick={onReveal} className="flex-1 py-1 bg-[#0047ff] font-black">
                  핸드아웃 공개하고 띄우기
                </button>
              )}
              <button type="button" onClick={onDelete} className="px-2 py-1 bg-rose-700 font-black">
                삭제
              </button>
            </div>
            <div className="text-[9px] text-slate-500">끌어서 옮길 수 있어요. 숨김은 GM에게만 보여요.</div>
          </div>
        ) : (
          <div className="p-2 space-y-2">
            <div className="text-[13px] font-black text-amber-100">{spot.label || '조사 지점'}</div>
            {spot.hint && <div className="text-slate-300 whitespace-pre-wrap leading-relaxed">{spot.hint}</div>}
            {spot.state === 'done' ? (
              <div className="text-emerald-300 font-bold">✓ 조사를 마친 곳이에요.</div>
            ) : (
              <button
                type="button"
                disabled={!canInvestigate}
                onClick={onInvestigate}
                className="w-full py-1.5 bg-amber-400 text-slate-900 font-black disabled:opacity-40"
              >
                {spot.skill ? `조사하기 (${spot.skill} 판정)` : '조사하기'}
              </button>
            )}
            {linked && canSeeHandout(linked) && (
              <button type="button" onClick={() => onOpenHandout(linked.id)} className="w-full py-1 border border-white/20 font-bold">
                📄 {linked.title} 보기
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   ★ v10: 이미지함 — 패널 · 스크린 · 스탠딩 · 토큰 · 장면 · 내 이미지 한눈에
   ============================================================================ */
const ASSET_TABS = [
  ['all', '전체'],
  ['screen', '스크린'],
  ['panel', '패널'],
  ['scene', '장면 배경'],
  ['standing', '스탠딩'],
  ['token', '말(토큰)'],
  ['mine', '내 이미지'],
];

function AssetLibraryWindow({
  isGm,
  scenes,
  panels,
  characters,
  standings,
  personal,
  canEditChar,
  onClose,
  onPlace,
  onSetScene,
  onNewScene,
  onZoom,
  onUploadPersonal,
  onRemovePersonal,
  onOpenStanding,
  hint,
}) {
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [thumb, setThumb] = useState(() => {
    try {
      return Number(localStorage.getItem('arkham_vtt_asset_thumb_v1')) || 92;
    } catch {
      return 92;
    }
  });
  const items = useMemo(() => {
    const out = [];
    const seen = new Set();
    const push = (it) => {
      if (!it.url) return;
      const key = `${it.kind}|${it.url.length}|${it.url.slice(0, 80)}|${it.url.slice(-40)}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(it);
    };
    const sceneName = (id) => scenes.find((x) => x.id === id)?.name || '';
    panels.forEach((p) =>
      push({
        id: `p-${p.id}`,
        url: p.imageUrl,
        label: p.title || (p.layer === 'front' ? '스크린' : '패널'),
        sub: sceneName(p.sceneId),
        kind: p.layer === 'front' ? 'screen' : 'panel',
      })
    );
    scenes.forEach((sc) => {
      push({ id: `sb-${sc.id}`, url: sc.bgImageUrl, label: sc.name, sub: '배경', kind: 'scene' });
      push({ id: `sf-${sc.id}`, url: sc.fgImageUrl, label: sc.name, sub: '전경 맵', kind: 'scene' });
    });
    Object.values(characters).forEach((ch) => {
      const m = standings[ch.id] || {};
      const exprs = ch.expressions?.length ? ch.expressions : [{ id: 'normal', label: '기본' }];
      exprs.forEach((ex) =>
        push({ id: `st-${ch.id}-${ex.id}`, url: m[ex.id], label: ch.name, sub: ex.label, kind: 'standing', charId: ch.id })
      );
      Object.entries(m).forEach(([k, url]) => {
        if (k === '__token') push({ id: `tk-${ch.id}`, url, label: ch.name, sub: '말', kind: 'token', charId: ch.id });
        else if (!exprs.some((e) => e.id === k)) push({ id: `st-${ch.id}-${k}`, url, label: ch.name, sub: k, kind: 'standing', charId: ch.id });
      });
    });
    (personal || []).forEach((it) => push({ id: `my-${it.id}`, url: it.url, label: it.label, sub: it.tag || '내 이미지', kind: 'mine', myId: it.id }));
    return out;
  }, [scenes, panels, characters, standings, personal]);
  const shown = items.filter(
    (it) => (tab === 'all' || it.kind === tab) && (!q.trim() || `${it.label} ${it.sub}`.toLowerCase().includes(q.trim().toLowerCase()))
  );
  const counts = useMemo(() => {
    const c = { all: items.length };
    items.forEach((it) => (c[it.kind] = (c[it.kind] || 0) + 1));
    return c;
  }, [items]);
  const pick = picked && items.find((x) => x.id === picked);
  const kindLabel = { screen: '스크린', panel: '패널', scene: '장면', standing: '스탠딩', token: '말', mine: '내 이미지' };

  return (
    <MapFloatingWindow
      title="이미지함"
      icon={<ImageIcon className="w-3.5 h-3.5 text-sky-400" />}
      initialPos={{ x: 260, y: 64 }}
      initialWidth={640}
      initialHeight={600}
      minWidth={380}
      bodyClassName="p-0"
      onClose={onClose}
      headerExtra={
        <label className="px-2 py-0.5 bg-[#0047ff] hover:bg-blue-500 text-white font-bold text-[10px] cursor-pointer">
          + 내 이미지 올리기
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              if (files.length) onUploadPersonal(files);
            }}
          />
        </label>
      }
    >
      <div className="asset-library flex flex-col h-full min-h-0 text-[11px]">
        <div className="px-2 pt-2 pb-1.5 space-y-1.5 border-b border-slate-200">
          <div className="flex flex-wrap gap-1">
            {ASSET_TABS.map(([id, lb]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-2 py-1 font-black border ${
                  tab === id ? 'bg-[#0047ff] text-white border-[#0047ff]' : 'bg-white text-slate-700 border-slate-300 hover:border-[#0047ff]'
                }`}
              >
                {lb}
                <span className="ml-1 font-mono text-[9px] opacity-70">{counts[id] || 0}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-1 bg-white border border-slate-300 px-2">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="이름으로 찾기"
                className="flex-1 min-w-0 py-1 bg-transparent focus:outline-none"
              />
            </div>
            <span className="text-slate-500">크기</span>
            <input
              type="range"
              min={64}
              max={160}
              step={8}
              value={thumb}
              onChange={(e) => {
                const v = Number(e.target.value);
                setThumb(v);
                try {
                  localStorage.setItem('arkham_vtt_asset_thumb_v1', String(v));
                } catch {
                  /* ignore */
                }
              }}
              className="w-20"
            />
          </div>
          {hint && <div className="text-[10px] text-[#0047ff] font-bold">{hint}</div>}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-2">
          {shown.length === 0 ? (
            <div className="py-10 text-center text-slate-500">
              {tab === 'mine' ? '위의 + 내 이미지 올리기로 자주 쓰는 그림을 모아 둘 수 있어요.' : '아직 이미지가 없어요.'}
            </div>
          ) : (
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumb}px, 1fr))` }}>
              {shown.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    try {
                      e.dataTransfer.setData('text/x-vtt-image', JSON.stringify({ url: it.url, label: it.label, kind: it.kind }));
                      e.dataTransfer.effectAllowed = 'copy';
                    } catch {
                      /* ignore */
                    }
                  }}
                  onClick={() => setPicked(it.id)}
                  onDoubleClick={() => onZoom(it.url)}
                  title={`${it.label} · ${it.sub}\n한 번: 고르기 · 두 번: 크게 보기${isGm ? ' · 맵으로 끌어서 놓기' : ''}`}
                  className={`asset-thumb text-left border-2 bg-white ${picked === it.id ? 'border-[#0047ff]' : 'border-slate-200 hover:border-slate-400'}`}
                >
                  <div
                    className="w-full aspect-square overflow-hidden flex items-center justify-center"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)',
                      backgroundSize: '12px 12px',
                      backgroundPosition: '0 0,0 6px,6px -6px,-6px 0',
                    }}
                  >
                    <img src={it.url} alt="" loading="lazy" draggable={false} className="max-w-full max-h-full object-contain" />
                  </div>
                  <div className="px-1 pt-0.5 font-black truncate">{it.label}</div>
                  <div className="px-1 pb-0.5 text-[9px] text-slate-500 truncate">
                    {kindLabel[it.kind]} · {it.sub}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        {pick && (
          <div className="border-t-2 border-[#0a0d14] bg-slate-50 p-2 flex gap-2 items-start">
            <img src={pick.url} alt="" className="w-16 h-16 object-contain bg-white border border-slate-200 shrink-0" />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="font-black truncate">
                {pick.label} <span className="text-slate-500 font-bold">· {kindLabel[pick.kind]} · {pick.sub}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {isGm && (
                  <>
                    <button type="button" onClick={() => onPlace(pick.url, 'back', pick.label)} className="px-2 py-1 bg-[#0047ff] text-white font-black">
                      패널로 맵에 놓기
                    </button>
                    <button type="button" onClick={() => onPlace(pick.url, 'front', pick.label)} className="px-2 py-1 bg-[#0a0d14] text-white font-black">
                      스크린(맨 앞)으로 놓기
                    </button>
                    <button type="button" onClick={() => onSetScene(pick.url, 'bgImageUrl')} className="px-2 py-1 bg-white border border-slate-300 font-bold">
                      지금 장면 배경으로
                    </button>
                    <button type="button" onClick={() => onSetScene(pick.url, 'fgImageUrl')} className="px-2 py-1 bg-white border border-slate-300 font-bold">
                      지금 장면 전경 맵으로
                    </button>
                    <button type="button" onClick={() => onNewScene(pick.url, pick.label)} className="px-2 py-1 bg-white border border-slate-300 font-bold">
                      이 그림으로 새 장면
                    </button>
                  </>
                )}
                {pick.charId && canEditChar(pick.charId) && (
                  <button type="button" onClick={() => onOpenStanding(pick.charId)} className="px-2 py-1 bg-white border border-slate-300 font-bold">
                    표정 관리
                  </button>
                )}
                <button type="button" onClick={() => onZoom(pick.url)} className="px-2 py-1 bg-white border border-slate-300 font-bold">
                  크게 보기
                </button>
                {pick.kind === 'mine' && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemovePersonal(pick.myId);
                      setPicked(null);
                    }}
                    className="px-2 py-1 bg-rose-600 text-white font-bold"
                  >
                    내 이미지에서 빼기
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </MapFloatingWindow>
  );
}

function DieShapeIcon({ sides }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' };
  const shapes = {
    4: <path d="M12 3 L21 20 H3 Z M12 3 L12 20" {...common} />,
    6: <rect x="4.5" y="4.5" width="15" height="15" {...common} />,
    8: <path d="M12 2.5 L20.5 12 L12 21.5 L3.5 12 Z M3.5 12 H20.5 M12 2.5 L8.5 12 L12 21.5 M12 2.5 L15.5 12 L12 21.5" {...common} />,
    10: <path d="M12 2.5 L21 10 L12 21.5 L3 10 Z M3 10 L12 13 L21 10 M12 13 V21.5" {...common} />,
    12: <path d="M12 2.5 L21 9 L17.5 20 H6.5 L3 9 Z M12 6.5 L16.5 10 L14.5 15.5 H9.5 L7.5 10 Z M12 2.5 V6.5 M21 9 L16.5 10 M17.5 20 L14.5 15.5 M6.5 20 L9.5 15.5 M3 9 L7.5 10" {...common} />,
    20: <path d="M12 2.5 L20.5 7.25 V16.75 L12 21.5 L3.5 16.75 V7.25 Z M12 7 L17 15.5 H7 Z M12 2.5 V7 M20.5 7.25 L17 15.5 M3.5 7.25 L7 15.5 M12 21.5 L17 15.5 M12 21.5 L7 15.5" {...common} />,
    100: (
      <g {...common}>
        <path d="M8 4 L14 9 L8 20 L2 9 Z M2 9 L8 11 L14 9 M8 11 V20" />
        <path d="M16 4 L22 9 L16 20 L10.5 10" />
      </g>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]">
      {shapes[sides] || shapes[6]}
    </svg>
  );
}

/** 숫자 입력: 입력 중 빈 칸/마이너스 허용, 유효한 숫자일 때만 반영 */
function NumInput({ value, onCommit, disabled, className = '', min, max, title }) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value ?? ''));
  }, [value]);
  return (
    <input
      type="text"
      inputMode="numeric"
      title={title}
      disabled={disabled}
      value={draft}
      onFocus={(e) => {
        focusedRef.current = true;
        e.target.select();
      }}
      onBlur={() => {
        focusedRef.current = false;
        setDraft(String(value ?? ''));
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9-]/g, '');
        setDraft(raw);
        if (/^-?\d+$/.test(raw)) {
          let n = parseInt(raw, 10);
          if (min !== undefined) n = Math.max(min, n);
          if (max !== undefined) n = Math.min(max, n);
          onCommit(n);
        }
      }}
      className={`sheet-num text-center font-mono font-black bg-slate-50 border border-slate-300 focus:outline-none focus:border-[#0047ff] disabled:opacity-80 ${className}`}
    />
  );
}

function RoundStepButton({ children, onClick, tone = 'plus', title }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`w-6 h-6 shrink-0 rounded-full border-2 font-black text-sm leading-none flex items-center justify-center transition active:scale-90 ${
        tone === 'plus'
          ? 'bg-emerald-500 border-emerald-700 text-white hover:bg-emerald-400'
          : 'bg-rose-500 border-rose-700 text-white hover:bg-rose-400'
      }`}
    >
      {children}
    </button>
  );
}

function DiceButton({ onClick, title, disabled }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="w-6 h-6 shrink-0 rounded-full bg-[#0047ff] border-2 border-[#0a0d14] text-white text-[11px] flex items-center justify-center hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed active:scale-90"
    >
      🎲
    </button>
  );
}

/** Roll20 시트식 현재/최대 리소스 칸 (HP · SAN · MP · 행운) */
function ResourceGauge({
  label,
  en,
  accent = '#0047ff',
  value,
  max,
  onSet,
  onSetMax,
  canEdit,
  onRoll,
  rollTitle,
  maxLabel = '최대',
  fixedMax,
  children,
}) {
  const v = Number(value) || 0;
  const m = fixedMax !== undefined ? fixedMax : Number(max) || 0;
  const pct = m > 0 ? Math.max(0, Math.min(100, (v / m) * 100)) : 0;
  const clampSet = (n) => onSet(Math.max(0, m > 0 ? Math.min(m, n) : n));
  return (
    <div className="sheet-section bg-white border-2 border-slate-300 flex flex-col min-w-0">
      <div
        style={{ borderBottomColor: accent }}
        className="sheet-section__head px-2 py-1 bg-[#0a0d14] text-white border-b-2 flex items-center justify-between gap-1"
      >
        <span className="text-[11px] font-black tracking-tight">{label}</span>
      </div>
      <div className="px-2 pt-2 pb-1 flex items-center gap-1.5">
        {canEdit && (
          <RoundStepButton tone="minus" title={`${label} -1`} onClick={() => clampSet(v - 1)}>
            −
          </RoundStepButton>
        )}
        <div className="flex-1 min-w-0 flex items-end justify-center gap-1">
          <div className="flex flex-col items-center min-w-0">
            <NumInput
              value={v}
              disabled={!canEdit}
              onCommit={(n) => onSet(Math.max(0, n))}
              className="w-12 h-8 text-base"
            />
            <span className="text-[9px] font-bold text-slate-400 mt-0.5">현재</span>
          </div>
          <span className="text-slate-400 font-black pb-4">/</span>
          <div className="flex flex-col items-center min-w-0">
            {fixedMax !== undefined || !onSetMax ? (
              <div className="w-11 h-8 flex items-center justify-center font-mono font-black text-[13px] text-slate-500 bg-slate-100 border border-slate-200">
                {m}
              </div>
            ) : (
              <NumInput
                value={m}
                disabled={!canEdit}
                min={1}
                onCommit={(n) => onSetMax(Math.max(1, n))}
                className="w-11 h-8 text-[13px] text-slate-600"
              />
            )}
            <span className="text-[9px] font-bold text-slate-400 mt-0.5">{maxLabel}</span>
          </div>
        </div>
        {canEdit && (
          <RoundStepButton tone="plus" title={`${label} +1`} onClick={() => clampSet(v + 1)}>
            +
          </RoundStepButton>
        )}
        {onRoll && <DiceButton onClick={onRoll} title={rollTitle} disabled={!canEdit} />}
      </div>
      <div className="mx-2 mb-2 h-1.5 bg-slate-200 overflow-hidden">
        <div
          style={{ width: `${pct}%`, backgroundColor: accent }}
          className="h-full transition-all duration-300"
        />
      </div>
      {children}
    </div>
  );
}

function SheetSection({ title, en, right, children, className = '' }) {
  return (
    <section className={`sheet-section bg-white border-2 border-slate-300 min-w-0 ${className}`}>
      <div className="sheet-section__head px-2.5 py-1 bg-[#0a0d14] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-black truncate">{title}</span>
        </div>
        {right}
      </div>
      <div className="p-2">{children}</div>
    </section>
  );
}

function SheetField({ label, value, onChange, disabled, placeholder, className = '' }) {
  return (
    <label className={`flex items-center gap-1.5 min-w-0 ${className}`}>
      <span className="text-[10px] font-extrabold text-slate-500 shrink-0 w-14">{label}</span>
      <input
        type="text"
        disabled={disabled}
        value={value || ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 min-w-0 bg-slate-50 border-b border-slate-300 px-1.5 py-0.5 text-[12px] font-bold text-slate-900 focus:outline-none focus:border-[#0047ff]"
      />
    </label>
  );
}

const SHEET_TABS = [
  { id: 'main', label: '기본' },
  { id: 'skills', label: '기능' },
  { id: 'combat', label: '전투 · 소지품' },
  { id: 'story', label: '배경' },
  { id: 'standing', label: '표정 · 스탠딩' },
  { id: 'palette', label: '채팅 팔레트' },
  { id: 'import', label: '불러오기' },
];

/** ★ v20: 채팅 팔레트 탭 — 그룹 탭으로 보고, 원문은 접어서 고쳐요 */
function SheetPaletteTab({ char, canEdit, onPatch }) {
  const groups = useMemo(() => ccfPaletteGroups(char), [char]);
  const [gi, setGi] = useState(0);
  const [rawOpen, setRawOpen] = useState(false);
  const cur = groups[Math.min(gi, Math.max(0, groups.length - 1))];
  const hasCustom = !!String(char.chatPalette || '').trim();
  const materialize = () => (hasCustom ? String(char.chatPalette) : getChatPaletteLines({ ...char, chatPalette: '' }).join('\n'));
  const removeLine = (line) => {
    const lines = materialize().split('\n');
    const idx = lines.findIndex((l) => l.trim().replace(/\s{2,}/g, ' ') === line);
    if (idx < 0) return;
    lines.splice(idx, 1);
    onPatch({ chatPalette: lines.join('\n') });
  };
  return (
    <div className="space-y-2">
      <div className="text-[11px] text-slate-600 leading-relaxed">
        채팅창에서 <b>글자만 쳐도</b>(예: &quot;관&quot;) 아래 명령이 떠요. ↑↓로 고르고 <b>Space</b>나 클릭하면 입력칸에 들어가요(전송은 안 돼요). 빈 줄로 나누면 <b>그룹 탭</b>이 되고, 그룹의 첫 줄은 탭 이름이 돼요.
      </div>
      <div className="vtt-tabs flex flex-wrap gap-1 p-1 bg-white border border-slate-200 text-[11px] font-bold">
        {groups.map((g, i) => (
          <button key={`${g.title}-${i}`} type="button" onClick={() => setGi(i)} className={`px-2 py-1 ${cur === g ? 'bg-[#1f4bff] text-white' : 'text-slate-600 hover:text-[#1f4bff]'}`}>
            {g.title} <span className="opacity-60 font-mono text-[10px]">{g.items.length}</span>
          </button>
        ))}
        {canEdit && (
          <button
            type="button"
            className="px-2 py-1 text-[#1f4bff]"
            onClick={() => {
              onPatch({ chatPalette: `${materialize().replace(/\s+$/, '')}\n\n# 새 그룹\n1d100` });
              setRawOpen(true);
            }}
          >
            + 그룹
          </button>
        )}
      </div>
      {cur ? (
        <div className="grid grid-cols-2 gap-1 max-h-[42vh] overflow-y-auto pr-0.5">
          {cur.items.map((it, i) => (
            <div key={`${it.line}-${i}`} className="group flex items-center gap-1.5 border border-slate-200 bg-white px-2 py-1 text-[12px]" title={it.line}>
              <span className="flex-1 min-w-0 truncate font-bold">{it.label}</span>
              {it.sub ? <span className="text-[9px] font-mono text-violet-600 border border-violet-200 px-0.5">{it.sub}</span> : null}
              {it.value !== null ? <span className="font-mono text-[11px] text-[#1f4bff] font-black">{it.value}</span> : null}
              {canEdit ? (
                <button type="button" title="이 명령 지우기" onClick={() => removeLine(it.line)} className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 text-[11px]">
                  ✕
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-[11px] text-slate-400">명령이 없어요.</div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setRawOpen((v) => !v)} className="px-2.5 py-1 bg-slate-200 text-slate-800 text-[10px] font-extrabold">
          {rawOpen ? '원문 편집 접기' : '원문 편집'}
        </button>
        {canEdit && (
          <button type="button" onClick={() => onPatch({ chatPalette: getChatPaletteLines({ ...char, chatPalette: '' }).join('\n') })} className="px-2.5 py-1 bg-slate-200 text-slate-800 text-[10px] font-extrabold">
            기능치로 팔레트 다시 만들기
          </button>
        )}
      </div>
      {rawOpen && (
        <>
          <textarea
            rows={12}
            disabled={!canEdit}
            value={char.chatPalette || ''}
            onChange={(e) => onPatch({ chatPalette: e.target.value })}
            placeholder={getChatPaletteLines({ ...char, chatPalette: '' }).slice(0, 12).join('\n')}
            className="w-full bg-white border border-slate-300 p-2 font-mono text-[12px] leading-relaxed"
          />
          <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-slate-600 bg-slate-50 border border-slate-200 p-2">
            <span>@관찰력 · 기능 판정</span>
            <span>CC&lt;=60 관찰력 · 기준치 판정</span>
            <span>:HP-1d3 · HP 감소</span>
            <span>:SAN-1 · 이성 감소</span>
            <span>:MP+2 · MP 회복</span>
            <span>:행운=50 · 값 지정</span>
            <span>/san 1/1d6 · 이성 판정</span>
            <span># 그룹 이름 · 새 탭 시작</span>
          </div>
        </>
      )}
    </div>
  );
}

/** Roll20 CoC 7th Edition 시트 스타일 탐사자 시트 창 */
function CocSheetWindow({
  char,
  characters,
  canEdit,
  isGm,
  onClose,
  onSelectChar,
  onPatch,
  onRoll,
  onSetExpression,
  getStandingUrl,
  getTokenUrl,
  onUploadStanding,
  onUploadExpressionsBulk,
  onRemoveStanding,
  localStandingCount = 0,
  onShareLocalStandings,
  onUploadToken,
  onRemoveToken,
  onDeleteChar,
  onImportCcfolia,
  showToast,
  initialTab = 'main',
}) {
  const [tab, setTab] = useState(initialTab);
  const [skillQuery, setSkillQuery] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillValue, setNewSkillValue] = useState(50);
  const [newExprLabel, setNewExprLabel] = useState('');
  const [importText, setImportText] = useState('');
  const st = char.stats || {};
  const derived = computeCoc7eDerivedStats(st);
  const info = char.info || {};
  const story = char.backstory || {};
  const gear = char.gear || {};
  const mythos =
    Number((char.skills || []).find((s) => s.name === '크툴루 신화')?.value) || 0;
  const dodge = (char.skills || []).find((s) => s.name === '회피');
  const exprList = char.expressions?.length
    ? char.expressions
    : [{ id: 'normal', label: '기본' }];
  const curExpr = char.expression || 'normal';
  const portrait = getStandingUrl(char.id, curExpr);
  const tokenUrl = getTokenUrl(char.id);

  const setStat = (k, n) => onPatch({ stats: { ...st, [k]: n } });
  const setSkills = (next) => onPatch({ skills: next });
  const roll = (cmd) => canEdit && onRoll(cmd);

  const filteredSkills = (char.skills || [])
    .map((sk, idx) => ({ sk, idx }))
    .filter(({ sk }) => !skillQuery.trim() || sk.name.includes(skillQuery.trim()));

  return (
    <MapFloatingWindow
      title={`탐사자 시트 · ${char.name}${!canEdit ? ' (열람 전용)' : ''}`}
      icon={<FileText className="w-3.5 h-3.5 text-sky-400" />}
      initialPos={{ x: 300, y: 64 }}
      initialWidth={820}
      bodyClassName="p-3 coc-sheet-body"
      onClose={onClose}
      headerExtra={
        <div className="flex items-center gap-1">
          <select
            value={char.id}
            onChange={(e) => onSelectChar(e.target.value)}
            className="bg-slate-900 text-white border border-[#0047ff] px-1.5 py-0.5 text-[10px] font-bold max-w-[150px]"
          >
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({String(c.ownerSeat || '').toUpperCase()})
              </option>
            ))}
          </select>
        </div>
      }
    >
      <div className="flex flex-col gap-2.5">
        {/* 헤더: 초상 + 이름 + 직업 */}
        <div className="flex items-stretch gap-2.5">
          <div
            style={{ borderColor: char.color || '#0047ff' }}
            className="w-20 h-24 shrink-0 border-2 bg-slate-100 overflow-hidden flex items-center justify-center"
          >
            {portrait || tokenUrl ? (
              <img
                src={portrait || tokenUrl}
                alt={char.name}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <span
                style={{ color: char.color || '#0047ff' }}
                className="text-2xl font-black"
              >
                {String(char.name || '?').slice(0, 1)}
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                disabled={!canEdit}
                value={char.name || ''}
                onChange={(e) => onPatch({ name: e.target.value })}
                className="flex-1 min-w-0 bg-white border-2 border-slate-300 px-2 py-1 font-black text-base text-slate-900 focus:outline-none focus:border-[#0047ff]"
              />
              <input
                type="color"
                disabled={!canEdit}
                value={char.color || '#0047ff'}
                onChange={(e) => onPatch({ color: e.target.value })}
                title="캐릭터 색"
                className="w-8 h-8 shrink-0"
              />
              {isGm && (
                <select
                  value={char.ownerSeat}
                  onChange={(e) => onPatch({ ownerSeat: e.target.value })}
                  className="bg-white border border-slate-300 px-1.5 py-1 text-[10px] font-bold"
                >
                  {SEAT_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      소유: {s.label}
                    </option>
                  ))}
                </select>
              )}
              {isGm && characters.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`'${char.name}' 캐릭터를 삭제할까요?`)) onDeleteChar();
                  }}
                  title="캐릭터 삭제"
                  className="p-1.5 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {exprList.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onSetExpression(char.id, ex.id)}
                  className={`px-2 py-0.5 text-[10px] font-extrabold border transition ${
                    curExpr === ex.id
                      ? 'bg-[#0047ff] text-white border-[#0047ff]'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-[#0047ff]'
                  }`}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 탭 */}
        <div className="vtt-tabs order-first sticky top-0 z-10 flex flex-wrap bg-[#0a0d14] p-1 gap-0.5 font-extrabold text-[11px]">
          {SHEET_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 transition ${
                tab === t.id ? 'bg-[#0047ff] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'main' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <SheetSection title="탐사자 정보" en="Investigator Info">
                <div className="space-y-1">
                  <SheetField
                    label="플레이어"
                    disabled={!canEdit}
                    value={info.player}
                    onChange={(v) => onPatch({ info: { ...info, player: v } })}
                  />
                  <SheetField
                    label="직업"
                    disabled={!canEdit}
                    value={char.occupation}
                    onChange={(v) => onPatch({ occupation: v })}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <SheetField
                      label="나이"
                      disabled={!canEdit}
                      value={info.age}
                      onChange={(v) => onPatch({ info: { ...info, age: v } })}
                    />
                    <SheetField
                      label="성별"
                      disabled={!canEdit}
                      value={info.sex}
                      onChange={(v) => onPatch({ info: { ...info, sex: v } })}
                    />
                  </div>
                  <SheetField
                    label="거주지"
                    disabled={!canEdit}
                    value={info.residence}
                    onChange={(v) => onPatch({ info: { ...info, residence: v } })}
                  />
                  <SheetField
                    label="출생지"
                    disabled={!canEdit}
                    value={info.birthplace}
                    onChange={(v) => onPatch({ info: { ...info, birthplace: v } })}
                  />
                </div>
              </SheetSection>

              <SheetSection
                title="특성치"
                en="Characteristics"
                right={
                  <span className="text-[10px] font-mono text-sky-300">
                    이동력 {char.movOverride || derived.mov}
                  </span>
                }
              >
                <div className="grid grid-cols-3 gap-1.5">
                  {COC_STAT_KEYS.map((k) => {
                    const val = Number(st[k]) || 0;
                    return (
                      <div
                        key={k}
                        className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-1 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => roll(`@${k}`)}
                          disabled={!canEdit}
                          title={`${COC_STAT_LABELS[k]} 판정`}
                          className="w-9 text-left leading-none disabled:cursor-default"
                        >
                          <span className="block font-mono font-black text-[12px] text-[#0047ff]">
                            {k}
                          </span>
                          <span className="block text-[9px] font-bold text-slate-400">
                            {COC_STAT_LABELS[k]}
                          </span>
                        </button>
                        <NumInput
                          value={val}
                          disabled={!canEdit}
                          min={0}
                          onCommit={(n) => setStat(k, n)}
                          className="w-10 h-7 text-sm"
                        />
                        <div className="flex flex-col text-[9px] font-mono font-bold text-slate-500 leading-tight">
                          <span title="어려운 성공 (1/2)">{Math.floor(val / 2)}</span>
                          <span title="극단적 성공 (1/5)">{Math.floor(val / 5)}</span>
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex items-center gap-1 bg-blue-50 border border-[#0047ff]/40 px-1 py-1">
                    <span className="w-9 leading-none">
                      <span className="block font-mono font-black text-[12px] text-[#0047ff]">MOV</span>
                      <span className="block text-[9px] font-bold text-slate-400">이동력</span>
                    </span>
                    <NumInput
                      value={char.movOverride || derived.mov}
                      disabled={!canEdit}
                      min={1}
                      onCommit={(n) => onPatch({ movOverride: n })}
                      className="w-10 h-7 text-sm"
                    />
                  </div>
                </div>
              </SheetSection>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <ResourceGauge
                label="내구력"
                en="Hit Points"
                accent="#e11d48"
                value={char.hp}
                max={char.maxHp}
                canEdit={canEdit}
                onSet={(n) => {
                  const cur = Number(char.hp) || 0;
                  const loss = cur - n;
                  const half = Math.floor((Number(char.maxHp) || 10) / 2);
                  const major = loss > 0 && loss >= half;
                  onPatch({ hp: n, ...(major ? { majorWound: true } : {}) });
                  if (major) showToast(`⚠️ 한 번에 ${loss} 피해: [중상] 상태가 되었습니다.`);
                }}
                onSetMax={(n) => onPatch({ maxHp: n })}
              >
                <div className="px-2 pb-1.5 flex items-center justify-between text-[10px] font-bold">
                  <label className="flex items-center gap-1 text-rose-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(char.majorWound)}
                      onChange={(e) => onPatch({ majorWound: e.target.checked })}
                    />
                    중상
                  </label>
                  <label className="flex items-center gap-1 text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(char.dying)}
                      onChange={(e) => onPatch({ dying: e.target.checked })}
                    />
                    빈사
                  </label>
                </div>
              </ResourceGauge>

              <ResourceGauge
                label="이성"
                en="Sanity"
                accent="#0047ff"
                value={char.san}
                max={char.maxSan}
                maxLabel="최대"
                canEdit={canEdit}
                onSet={(n) => onPatch({ san: n })}
                onSetMax={(n) => onPatch({ maxSan: n })}
                onRoll={() => roll('@이성')}
                rollTitle="이성 판정"
              >
                <div className="px-2 pb-1.5 space-y-1 text-[10px] font-bold">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>
                      시작 이성{' '}
                      <span className="font-mono text-slate-800">
                        {char.sanStart ?? (Number(st.POW) || 0)}
                      </span>
                    </span>
                    <span title="99 - 크툴루 신화">
                      상한 <span className="font-mono text-slate-800">{99 - mythos}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1 text-amber-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(char.tempInsane)}
                        onChange={(e) => onPatch({ tempInsane: e.target.checked })}
                      />
                      일시적 광기
                    </label>
                    <label className="flex items-center gap-1 text-rose-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(char.indefInsane)}
                        onChange={(e) => onPatch({ indefInsane: e.target.checked })}
                      />
                      장기적 광기
                    </label>
                  </div>
                </div>
              </ResourceGauge>

              <ResourceGauge
                label="마력"
                en="Magic Points"
                accent="#6366f1"
                value={char.mp}
                max={char.maxMp}
                canEdit={canEdit}
                onSet={(n) => onPatch({ mp: n })}
                onSetMax={(n) => onPatch({ maxMp: n })}
              />

              <ResourceGauge
                label="행운"
                en="Luck"
                accent="#059669"
                value={char.luck}
                fixedMax={99}
                canEdit={canEdit}
                onSet={(n) => onPatch({ luck: n })}
                onRoll={() => roll('@운')}
                rollTitle="행운 판정"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
              {[
                ['피해 보너스', 'Damage Bonus', derived.db],
                ['체격', 'Build', derived.build],
                ['회피', 'Dodge', dodge ? `${dodge.value}%` : `${Math.floor((Number(st.DEX) || 0) / 2)}%`],
                ['크툴루 신화', 'Mythos', `${mythos}%`],
              ].map(([lb, en, val]) => (
                <div key={lb} className="sheet-section bg-white border-2 border-slate-300">
                  <div className="sheet-section__head px-1 py-0.5 bg-[#0a0d14] text-white text-[10px] font-black">
                    {lb}
                  </div>
                  <div className="py-1 font-mono font-black text-sm text-slate-900">{val}</div>
                </div>
              ))}
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                <span className="text-slate-500">자동 계산:</span>
                <button
                  type="button"
                  onClick={() => {
                    const mx = derived.autoMaxHp;
                    onPatch({ maxHp: mx, hp: Math.min(Number(char.hp) || mx, mx) });
                  }}
                  className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 border border-slate-300"
                >
                  최대 HP = (CON+SIZ)/10 → {derived.autoMaxHp}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const mx = Math.max(1, Math.floor((Number(st.POW) || 0) / 5));
                    onPatch({ maxMp: mx, mp: Math.min(Number(char.mp) || mx, mx) });
                  }}
                  className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 border border-slate-300"
                >
                  최대 MP = POW/5 → {Math.max(1, Math.floor((Number(st.POW) || 0) / 5))}
                </button>
                <button
                  type="button"
                  onClick={() => onPatch({ sanStart: Number(st.POW) || 0, maxSan: 99 - mythos })}
                  className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 border border-slate-300"
                >
                  시작 이성 = POW, 최대 = 99 − 신화
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'skills' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                placeholder="기능 검색..."
                className="flex-1 min-w-[120px] bg-white border border-slate-300 px-2 py-1 text-[11px]"
              />
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const have = new Set((char.skills || []).map((s) => s.name));
                      const add = COC_DEFAULT_SKILLS.filter(([nm]) => !have.has(nm)).map(
                        ([nm, base]) => ({
                          name: nm,
                          value: typeof base === 'function' ? base(st) : base,
                          checked: false,
                          base: true,
                        })
                      );
                      setSkills([...(char.skills || []), ...add]);
                      showToast(`기본 기능 ${add.length}개를 추가했습니다.`);
                    }}
                    className="px-2 py-1 bg-[#0a0d14] text-white text-[10px] font-extrabold"
                  >
                    기본 기능 목록 채우기
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSkills(
                        [...(char.skills || [])].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
                      )
                    }
                    className="px-2 py-1 bg-slate-200 text-slate-800 text-[10px] font-extrabold"
                  >
                    가나다순
                  </button>
                  <button
                    type="button"
                    disabled={!(char.skills || []).some((x) => x.checked)}
                    onClick={() => onRoll('/성장')}
                    title="체크한 기능마다 1d100을 굴려 기능치보다 높으면 1d10만큼 올리고 체크를 지워요"
                    className="px-2 py-1 bg-emerald-600 text-white text-[10px] font-extrabold disabled:opacity-40"
                  >
                    성장 판정 ({(char.skills || []).filter((x) => x.checked).length})
                  </button>
                </>
              )}
            </div>
            <div className="text-[10px] text-slate-500 font-bold">
              이름을 누르면 판정합니다. 체크는 성장 표시, 오른쪽 숫자는 어려운(½) / 극단적(⅕) 기준치예요.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1 max-h-[46vh] overflow-y-auto pr-1">
              {filteredSkills.map(({ sk, idx }) => {
                const val = Number(sk.value) || 0;
                return (
                  <div
                    key={`${sk.name}-${idx}`}
                    className="group flex items-center gap-1 bg-white border border-slate-200 px-1.5 py-1 min-w-0"
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(sk.checked)}
                      title="성장 체크"
                      onChange={(e) => {
                        const next = [...char.skills];
                        next[idx] = { ...sk, checked: e.target.checked };
                        setSkills(next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => roll(`@${sk.name}`)}
                      disabled={!canEdit}
                      title={`${sk.name} 판정`}
                      className="flex-1 min-w-0 text-left text-[11px] font-extrabold text-slate-800 hover:text-[#0047ff] truncate disabled:cursor-default"
                    >
                      {sk.name}
                    </button>
                    <NumInput
                      value={val}
                      disabled={!canEdit}
                      min={0}
                      onCommit={(n) => {
                        const next = [...char.skills];
                        next[idx] = { ...sk, value: n };
                        setSkills(next);
                      }}
                      className="w-10 h-6 text-[12px]"
                    />
                    <span className="w-9 text-[9px] font-mono text-slate-400 text-right leading-tight">
                      {Math.floor(val / 2)}/{Math.floor(val / 5)}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        title="기능 삭제"
                        onClick={() => setSkills(char.skills.filter((_, i) => i !== idx))}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {canEdit && (
              <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                <input
                  type="text"
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  placeholder="새 기능 이름 (예: 사진술)"
                  className="flex-1 bg-white border border-slate-300 px-2 py-1 text-[11px]"
                />
                <NumInput
                  value={newSkillValue}
                  onCommit={setNewSkillValue}
                  min={0}
                  className="w-14 h-7 text-[12px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nm = newSkillName.trim();
                    if (!nm) return;
                    setSkills([...(char.skills || []), { name: nm, value: newSkillValue, checked: false }]);
                    setNewSkillName('');
                  }}
                  className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
                >
                  + 기능
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'combat' && (
          <div className="space-y-2.5">
            <SheetSection
              title="무기"
              en="Weapons"
              right={
                canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      onPatch({
                        weapons: [
                          ...(char.weapons || []),
                          {
                            id: `wp-${Date.now()}`,
                            name: '새 무기',
                            skill: '근접전(격투)',
                            damage: '1d3+DB',
                            range: '',
                            attacks: '1',
                            ammo: '',
                            malf: '',
                          },
                        ],
                      })
                    }
                    className="px-2 py-0.5 bg-[#0047ff] text-white text-[10px] font-extrabold"
                  >
                    + 무기
                  </button>
                )
              }
            >
              {(char.weapons || []).length === 0 ? (
                <div className="text-[11px] text-slate-400 font-bold py-2 text-center">
                  등록된 무기가 없어요. 맨손 격투는 1d3+DB 로 굴리면 됩니다.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(char.weapons || []).map((wp, wi) => {
                    const skillVal =
                      Number((char.skills || []).find((s) => s.name === wp.skill)?.value) ||
                      Number(wp.skillValue) ||
                      0;
                    const setWp = (patch) => {
                      const next = [...char.weapons];
                      next[wi] = { ...wp, ...patch };
                      onPatch({ weapons: next });
                    };
                    const dmgExpr = String(wp.damage || '1d3')
                      .replace(/\s+/g, '')
                      .replace(/\+?DB/i, () => {
                        const db = String(derived.db);
                        if (db === '0') return '';
                        return db.startsWith('-') || db.startsWith('+') ? db : `+${db}`;
                      });
                    return (
                      <div key={wp.id || wi} className="border border-slate-200 bg-slate-50 p-1.5 space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={wp.name || ''}
                            onChange={(e) => setWp({ name: e.target.value })}
                            className="flex-1 min-w-0 bg-white border border-slate-300 px-1.5 py-0.5 text-[12px] font-black"
                          />
                          <select
                            disabled={!canEdit}
                            value={wp.skill || ''}
                            onChange={(e) => setWp({ skill: e.target.value })}
                            className="bg-white border border-slate-300 px-1 py-0.5 text-[10px] font-bold max-w-[130px]"
                          >
                            <option value="">기능 선택</option>
                            {(char.skills || []).map((s) => (
                              <option key={s.name} value={s.name}>
                                {s.name} ({s.value}%)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => roll(`CC<=${skillVal} ${wp.name} 명중`)}
                            className="px-2 py-0.5 bg-[#0a0d14] text-white text-[10px] font-extrabold disabled:opacity-40"
                          >
                            명중 {skillVal}%
                          </button>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => roll(`/r ${dmgExpr || '1'} ${wp.name} 피해`)}
                            className="px-2 py-0.5 bg-rose-600 text-white text-[10px] font-extrabold disabled:opacity-40"
                          >
                            피해 {dmgExpr}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                onPatch({ weapons: char.weapons.filter((_, i) => i !== wi) })
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-5 gap-1 text-[10px]">
                          {[
                            ['damage', '피해'],
                            ['range', '사거리'],
                            ['attacks', '공격 횟수'],
                            ['ammo', '장탄'],
                            ['malf', '고장'],
                          ].map(([key, lb]) => (
                            <label key={key} className="flex flex-col">
                              <span className="font-bold text-slate-400">{lb}</span>
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={wp[key] || ''}
                                onChange={(e) => setWp({ [key]: e.target.value })}
                                className="bg-white border border-slate-300 px-1 py-0.5 font-mono font-bold"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SheetSection>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <SheetSection title="소지품" en="Gear & Possessions">
                <textarea
                  rows={6}
                  disabled={!canEdit}
                  value={gear.items || ''}
                  onChange={(e) => onPatch({ gear: { ...gear, items: e.target.value } })}
                  placeholder="손전등, 수첩, 만년필..."
                  className="w-full bg-slate-50 border border-slate-300 p-1.5 text-[12px] leading-relaxed"
                />
              </SheetSection>
              <SheetSection title="재산" en="Cash & Assets">
                <div className="space-y-1">
                  <SheetField
                    label="소비 수준"
                    disabled={!canEdit}
                    value={gear.spending}
                    onChange={(v) => onPatch({ gear: { ...gear, spending: v } })}
                  />
                  <SheetField
                    label="현금"
                    disabled={!canEdit}
                    value={gear.cash}
                    onChange={(v) => onPatch({ gear: { ...gear, cash: v } })}
                  />
                  <SheetField
                    label="자산"
                    disabled={!canEdit}
                    value={gear.assets}
                    onChange={(v) => onPatch({ gear: { ...gear, assets: v } })}
                  />
                </div>
              </SheetSection>
            </div>
          </div>
        )}

        {tab === 'story' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {COC_BACKSTORY_FIELDS.map(([key, lb]) => (
              <SheetSection key={key} title={lb}>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={story[key] || ''}
                  onChange={(e) => onPatch({ backstory: { ...story, [key]: e.target.value } })}
                  className="w-full bg-slate-50 border border-slate-300 p-1.5 text-[12px] leading-relaxed"
                />
              </SheetSection>
            ))}
            <SheetSection title="메모" en="Memo" className="md:col-span-2">
              <textarea
                rows={4}
                disabled={!canEdit}
                value={char.memo || ''}
                onChange={(e) => onPatch({ memo: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 p-1.5 text-[12px] leading-relaxed"
              />
            </SheetSection>
          </div>
        )}

        {tab === 'standing' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2 border border-slate-200">
              <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={char.showCutinStanding !== false}
                  onChange={(e) => onPatch({ showCutinStanding: e.target.checked })}
                />
                대사창 옆에 스탠딩 띄우기
              </label>
              {canEdit && (
                <label className="px-2.5 py-1 bg-[#0a0d14] hover:bg-slate-800 text-white text-[10px] font-extrabold cursor-pointer">
                  이미지 여러 장 → 표정 한 번에 추가
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length) onUploadExpressionsBulk(files);
                    }}
                  />
                </label>
              )}
            </div>
            <div className="text-[10px] text-slate-500 font-bold">
              카드를 누르면 바로 그 표정으로 바뀌어요. 등록한 이미지는 방에 있는 모두에게 보입니다. 파일 이름이 표정 이름이 돼요.
            </div>
            {canEdit && localStandingCount > 0 && (
              <div className="p-2 bg-amber-50 border border-amber-300 flex items-center justify-between gap-2 text-[11px] text-amber-900">
                <span>이 기기에만 저장돼 있던 이미지가 {localStandingCount}장 있어요. 다른 사람에게는 보이지 않아요.</span>
                <button
                  type="button"
                  onClick={onShareLocalStandings}
                  className="px-2 py-1 bg-white border border-amber-400 font-bold shrink-0 hover:bg-amber-100"
                >
                  모두에게 공유하기
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[46vh] overflow-y-auto pr-1">
              {exprList.map((ex) => {
                const url = getStandingUrl(char.id, ex.id, true);
                const isCur = curExpr === ex.id;
                return (
                  <div
                    key={ex.id}
                    className={`group relative border-2 bg-white flex flex-col ${
                      isCur ? 'border-[#0047ff] shadow-[3px_3px_0px_#0047ff]' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onSetExpression(char.id, ex.id)}
                      className="aspect-[3/4] bg-slate-100 overflow-hidden flex items-center justify-center"
                    >
                      {url ? (
                        <img src={url} alt={ex.label} className="w-full h-full object-cover object-top" />
                      ) : (
                        <span style={{ color: char.color || '#0047ff' }} className="text-[11px] font-black">
                          이미지 없음
                        </span>
                      )}
                    </button>
                    <div className="px-1 py-1 flex items-center gap-1">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={ex.label}
                        onChange={(e) =>
                          onPatch({
                            expressions: exprList.map((x) =>
                              x.id === ex.id ? { ...x, label: e.target.value } : x
                            ),
                          })
                        }
                        className="flex-1 min-w-0 bg-transparent text-[11px] font-extrabold text-slate-900 focus:outline-none focus:bg-slate-50"
                      />
                      {isCur && <span className="text-[9px] font-black text-[#0047ff]">●</span>}
                    </div>
                    {canEdit && (
                      <div className="absolute top-1 right-1 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition">
                        <label
                          title={url ? '이미지 교체' : '이미지 등록'}
                          className="p-1 bg-[#0047ff] text-white cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) onUploadStanding(char.id, ex.id, f);
                            }}
                          />
                        </label>
                        {exprList.length > 1 && (
                          <button
                            type="button"
                            title="표정 삭제"
                            onClick={() => {
                              const remain = exprList.filter((x) => x.id !== ex.id);
                              onPatch({
                                expressions: remain,
                                ...(isCur ? { expression: remain[0]?.id || 'normal' } : {}),
                              });
                              onRemoveStanding(char.id, ex.id);
                            }}
                            className="p-1 bg-rose-600 text-white"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {canEdit && (
              <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
                <input
                  type="text"
                  value={newExprLabel}
                  onChange={(e) => setNewExprLabel(e.target.value)}
                  placeholder="새 표정 이름 (예: 미소, 분노)"
                  className="flex-1 bg-white border border-slate-300 px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const lb = newExprLabel.trim();
                    if (!lb) return;
                    onPatch({ expressions: [...exprList, { id: `expr-${Date.now()}`, label: lb }] });
                    setNewExprLabel('');
                  }}
                  className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
                >
                  + 표정 추가
                </button>
              </div>
            )}

            <SheetSection title="대사창 스탠딩 위치 · 맵 토큰" en="Display">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] font-bold">
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2">
                    <span className="w-16 text-slate-500" title="이 캐릭터만 (모두에게 적용)">캐릭터 배율</span>
                    <input
                      type="range"
                      min="0.5"
                      max="2"
                      step="0.05"
                      disabled={!canEdit}
                      value={char.hudZoom || 1}
                      onChange={(e) => onPatch({ hudZoom: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <span className="w-10 font-mono">{Math.round((char.hudZoom || 1) * 100)}%</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="w-14 text-slate-500">높이</span>
                    <input
                      type="range"
                      min="-200"
                      max="200"
                      step="2"
                      disabled={!canEdit}
                      value={char.hudOffsetY || 0}
                      onChange={(e) => onPatch({ hudOffsetY: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <span className="w-10 font-mono">{char.hudOffsetY || 0}px</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="w-14 text-slate-500">말 크기</span>
                    <input
                      type="range"
                      min="1"
                      max="10"
                      step="0.5"
                      disabled={!canEdit}
                      value={char.tokenCells || 3}
                      onChange={(e) => onPatch({ tokenCells: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <span className="w-10 font-mono">{char.tokenCells || 3}칸</span>
                  </label>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={!char.hideToken}
                        onChange={(e) => onPatch({ hideToken: !e.target.checked })}
                      />
                      맵에 말 놓기
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={!char.hideTokenName}
                        onChange={(e) => onPatch({ hideTokenName: !e.target.checked })}
                      />
                      이름 표시
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(char.tokenFlip)}
                        onChange={(e) => onPatch({ tokenFlip: e.target.checked })}
                      />
                      좌우 반전
                    </label>
                  </div>
                  <label className="flex items-center gap-2">
                    <span className="w-14 text-slate-500">상태 막대</span>
                    <select
                      disabled={!canEdit}
                      value={char.tokenBars || 'none'}
                      onChange={(e) => onPatch({ tokenBars: e.target.value })}
                      className="flex-1 bg-white border border-slate-300 px-1 py-0.5 text-[11px] font-bold"
                    >
                      <option value="none">표시 안 함</option>
                      <option value="hp">HP만</option>
                      <option value="hpsan">HP · SAN</option>
                    </select>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-16 h-16 border-2 border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                    {tokenUrl ? (
                      <img src={tokenUrl} alt="token" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[9px] text-slate-400 text-center px-1">
                        말 이미지 없음 (지금 표정 스탠딩 사용)
                      </span>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex flex-col gap-1">
                      <label className="px-2 py-1 bg-[#0047ff] text-white text-[10px] font-extrabold cursor-pointer">
                        맵 말 이미지 따로 등록
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) onUploadToken(char.id, f);
                          }}
                        />
                      </label>
                      {tokenUrl && (
                        <button
                          type="button"
                          onClick={() => onRemoveToken(char.id)}
                          className="px-2 py-1 bg-slate-200 text-slate-700 text-[10px] font-extrabold"
                        >
                          토큰 이미지 지우기
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </SheetSection>
          </div>
        )}

        {tab === 'palette' && <SheetPaletteTab char={char} canEdit={canEdit} onPatch={onPatch} />}

        {tab === 'import' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-600 leading-relaxed">
              코코포리아에서 복사한 캐릭터 JSON(<span className="font-mono">kind: character</span>)을 붙여 넣으면 이름, 색, HP·MP·SAN, 특성치, 기능치, 채팅 팔레트까지 채워져요.
            </p>
            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"kind":"character","data":{"name":"탐사자","status":[...],"params":[...],"commands":"..."}}'
              className="w-full bg-white border border-slate-300 p-2 font-mono text-[11px]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const txt = await navigator.clipboard.readText();
                    setImportText(txt || '');
                  } catch {
                    showToast('클립보드를 읽을 수 없어요. 입력칸에 직접 붙여 넣어 주세요.');
                  }
                }}
                className="px-2.5 py-1.5 bg-slate-200 text-slate-800 font-bold text-[11px]"
              >
                클립보드에서 붙여넣기
              </button>
              <button
                type="button"
                disabled={!canEdit || !importText.trim()}
                onClick={() => {
                  if (onImportCcfolia(importText, 'overwrite')) setImportText('');
                }}
                className="flex-1 py-1.5 bg-[#0a0d14] hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-[11px]"
              >
                현재 시트에 덮어쓰기
              </button>
              <button
                type="button"
                disabled={!importText.trim()}
                onClick={() => {
                  if (onImportCcfolia(importText, 'new')) setImportText('');
                }}
                className="flex-1 py-1.5 bg-[#0047ff] hover:bg-blue-600 disabled:bg-slate-300 text-white font-bold text-[11px]"
              >
                + 새 캐릭터로 추가
              </button>
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-600">이 시트를 코코포리아 형식으로 복사할 수도 있어요.</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(buildCcfoliaCharacterJson(char));
                    showToast('코코포리아 캐릭터 JSON을 클립보드에 복사했습니다.');
                  } catch {
                    showToast('클립보드에 복사하지 못했어요.');
                  }
                }}
                className="px-2.5 py-1.5 bg-slate-200 text-slate-800 font-bold text-[11px] shrink-0"
              >
                코코포리아 JSON 복사
              </button>
            </div>
          </div>
        )}
      </div>
    </MapFloatingWindow>
  );
}

/* ----------------------------------------------------------------------------
   MAP PANELS (코코포리아식 스크린 · 마커 패널)
   ---------------------------------------------------------------------------- */
function loadImageSize(src) {
  return new Promise((resolve) => {
    if (!src) return resolve({ w: 400, h: 300 });
    const img = new window.Image();
    img.onload = () => resolve({ w: img.naturalWidth || 400, h: img.naturalHeight || 300 });
    img.onerror = () => resolve({ w: 400, h: 300 });
    img.src = src;
  });
}

const MapPanelsLayer = React.memo(function MapPanelsLayer({
  panels,
  isGm,
  boardZoom,
  snap,
  selectedId,
  onSelect,
  onCommit,
  onOpenManager,
}) {
  const [live, setLive] = useState(null);
  const snapVal = (v, ev) => (snap && !ev.altKey ? Math.round(v / 20) * 20 : Math.round(v));

  const startDrag = (e, p, mode) => {
    e.stopPropagation();
    if (e.button === 2) return;
    e.preventDefault();
    onSelect(p.id);
    const sx = e.clientX;
    const sy = e.clientY;
    const orig = { x: p.x, y: p.y, w: p.w, h: p.h };
    const ratio = orig.w / Math.max(1, orig.h);
    let last = orig;
    let raf = 0;
    const onMove = (mv) => {
      const dx = (mv.clientX - sx) / boardZoom;
      const dy = (mv.clientY - sy) / boardZoom;
      if (mode === 'move') {
        last = { ...orig, x: snapVal(orig.x + dx, mv), y: snapVal(orig.y + dy, mv) };
      } else {
        let w = Math.max(20, snapVal(orig.w + dx, mv));
        let h = Math.max(20, snapVal(orig.h + dy, mv));
        if (mv.shiftKey) h = Math.max(20, Math.round(w / ratio));
        last = { ...orig, w, h };
      }
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          setLive({ id: p.id, ...last });
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (raf) cancelAnimationFrame(raf);
      setLive(null);
      if (last.x !== orig.x || last.y !== orig.y || last.w !== orig.w || last.h !== orig.h) {
        onCommit(p.id, { x: last.x, y: last.y, w: last.w, h: last.h });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      {panels.map((p) => {
        const geo = live && live.id === p.id ? live : p;
        const interactive = isGm && !p.locked;
        const selected = isGm && selectedId === p.id;
        return (
          <div
            key={p.id}
            data-panel-id={p.id}
            onPointerDown={interactive ? (e) => startDrag(e, p, 'move') : undefined}
            onDoubleClick={interactive ? () => onOpenManager(p.id) : undefined}
            style={{
              left: `${geo.x}px`,
              top: `${geo.y}px`,
              width: `${geo.w}px`,
              height: `${geo.h}px`,
              zIndex: p.z || 0,
              opacity: p.hidden ? 0.45 : p.opacity ?? 1,
              pointerEvents: interactive ? 'auto' : 'none',
            }}
            className={`token-item absolute select-none ${
              interactive ? 'cursor-move' : ''
            } ${selected ? 'outline outline-2 outline-[#38bdf8] outline-offset-2' : ''}`}
          >
            {p.imageUrl ? (
              <img
                src={p.imageUrl}
                alt={p.title || ''}
                draggable={false}
                className="w-full h-full object-fill pointer-events-none"
              />
            ) : (
              <div className="w-full h-full bg-slate-900/60 border border-dashed border-sky-300" />
            )}
            {p.hidden && isGm && (
              <span className="absolute top-1 left-1 px-1 bg-[#0a0d14] text-amber-300 text-[9px] font-black">
                GM 전용
              </span>
            )}
            {selected && interactive && (
              <div
                onPointerDown={(e) => startDrag(e, p, 'resize')}
                title="크기 조절 (Shift: 비율 유지, Alt: 자유)"
                style={{ transform: `scale(${1 / boardZoom})`, transformOrigin: 'bottom right' }}
                className="absolute -right-1.5 -bottom-1.5 w-4 h-4 bg-[#38bdf8] border-2 border-[#0a0d14] cursor-nwse-resize"
              />
            )}
          </div>
        );
      })}
    </>
  );
});

/** GM 전용 맵 패널(스크린/마커) 관리 창 */
function PanelManagerWindow({
  panels,
  activeSceneId,
  focusId,
  onClose,
  onCreateFromFiles,
  onCreateFromUrl,
  onPatch,
  onDelete,
  onDuplicate,
  onReplaceImage,
}) {
  const [urlDraft, setUrlDraft] = useState('');
  const [newLayer, setNewLayer] = useState('back');
  const sorted = [...panels].sort((a, b) => {
    if ((a.layer || 'back') !== (b.layer || 'back')) return a.layer === 'front' ? -1 : 1;
    return (b.z || 0) - (a.z || 0);
  });
  return (
    <MapFloatingWindow
      title="맵 패널 · 스크린 관리 (GM)"
      icon={<Layers className="w-3.5 h-3.5 text-sky-400" />}
      initialPos={{ x: 340, y: 80 }}
      initialWidth={480}
      onClose={onClose}
    >
      <div className="space-y-2.5">
        <div className="p-2 bg-white border border-slate-200 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
            <span className="text-slate-500">새 패널 위치</span>
            {[
              ['back', '배경 패널 (토큰 아래)'],
              ['front', '스크린 (토큰 위)'],
            ].map(([id, lb]) => (
              <button
                key={id}
                type="button"
                onClick={() => setNewLayer(id)}
                className={`px-2 py-0.5 border ${
                  newLayer === id
                    ? 'bg-[#0047ff] text-white border-[#0047ff]'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {lb}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <label className="px-2.5 py-1.5 bg-[#0047ff] hover:bg-blue-600 text-white text-[11px] font-extrabold cursor-pointer shrink-0">
              + 이미지 파일로 추가
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length) onCreateFromFiles(files, newLayer);
                }}
              />
            </label>

          </div>
          <div className="text-[10px] text-slate-500 leading-snug">
            맵에서 패널을 끌어 옮기고, 오른쪽 아래 모서리로 크기를 바꿔요 (Shift 비율 유지, Alt 격자 무시). 잠근 패널은 클릭되지 않아서 그 위로 맵을 움직일 수 있어요.
          </div>
        </div>

        <div className="space-y-1.5 max-h-[52vh] overflow-y-auto pr-1">
          {sorted.length === 0 && (
            <div className="text-center text-[11px] text-slate-400 font-bold py-4">
              이 장면에 패널이 없어요.
            </div>
          )}
          {sorted.map((p) => (
            <div
              key={p.id}
              className={`p-1.5 border-2 bg-white flex gap-2 ${
                focusId === p.id ? 'border-[#0047ff]' : 'border-slate-200'
              }`}
            >
              <div className="w-16 h-12 bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                {p.imageUrl && <img src={p.imageUrl} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={p.title || ''}
                    placeholder="패널 이름"
                    onChange={(e) => onPatch(p.id, { title: e.target.value })}
                    className="flex-1 min-w-0 bg-slate-50 border border-slate-200 px-1.5 py-0.5 text-[11px] font-extrabold"
                  />
                  <span
                    className={`px-1 text-[9px] font-black ${
                      p.layer === 'front' ? 'bg-amber-400 text-amber-950' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {p.layer === 'front' ? '스크린' : '배경'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[10px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => onPatch(p.id, { locked: !p.locked })}
                    className={`px-1.5 py-0.5 border flex items-center gap-0.5 ${
                      p.locked ? 'bg-[#0a0d14] text-white border-[#0a0d14]' : 'bg-white border-slate-300'
                    }`}
                  >
                    {p.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {p.locked ? '잠김' : '잠금'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatch(p.id, { hidden: !p.hidden })}
                    className={`px-1.5 py-0.5 border flex items-center gap-0.5 ${
                      p.hidden ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-white border-slate-300'
                    }`}
                  >
                    {p.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {p.hidden ? 'GM만' : '공개'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatch(p.id, { layer: p.layer === 'front' ? 'back' : 'front' })}
                    className="px-1.5 py-0.5 border bg-white border-slate-300"
                  >
                    {p.layer === 'front' ? '배경으로' : '스크린으로'}
                  </button>
                  <button
                    type="button"
                    title="앞으로"
                    onClick={() => onPatch(p.id, { z: (p.z || 0) + 1 })}
                    className="px-1.5 py-0.5 border bg-white border-slate-300"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    title="뒤로"
                    onClick={() => onPatch(p.id, { z: (p.z || 0) - 1 })}
                    className="px-1.5 py-0.5 border bg-white border-slate-300"
                  >
                    ▼
                  </button>
                  <label className="px-1.5 py-0.5 border bg-white border-slate-300 cursor-pointer">
                    교체
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) onReplaceImage(p.id, f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => onPatch(p.id, { x: 0, y: 0, w: 1800, h: 1200 })}
                    className="px-1.5 py-0.5 border bg-white border-slate-300"
                  >
                    맵 전체
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPatch(p.id, { sceneId: p.sceneId === '*' ? activeSceneId : '*' })
                    }
                    className={`px-1.5 py-0.5 border ${
                      p.sceneId === '*' ? 'bg-blue-50 border-[#0047ff] text-[#0047ff]' : 'bg-white border-slate-300'
                    }`}
                  >
                    {p.sceneId === '*' ? '모든 장면' : '이 장면만'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(p)}
                    className="px-1.5 py-0.5 border bg-white border-slate-300"
                  >
                    복제
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(p.id)}
                    className="px-1.5 py-0.5 border bg-rose-50 text-rose-700 border-rose-200"
                  >
                    삭제
                  </button>
                </div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500">
                  투명도
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={p.opacity ?? 1}
                    onChange={(e) => onPatch(p.id, { opacity: Number(e.target.value) })}
                    className="flex-1"
                  />
                  <span className="font-mono w-8">{Math.round((p.opacity ?? 1) * 100)}%</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </MapFloatingWindow>
  );
}

/* ============================================================================
   ★ v11: 관리자 콘솔 (GM 전용) — 화면 꾸미기 · 요소 편집 · 공개/권한 · 백업/복구
   ============================================================================ */

/* ============================================================================
   ★ v6: 시작 페이지(로그인 화면) 설정 + 별도 브라우저 창(팝업) 렌더러
   ============================================================================ */
/* ★ v22: 로딩 화면 설정 (시작 페이지 설정 안에 같이 저장돼요) */
const BOOT_STEPS_DEFAULT = '0|시스템 점검\n18|수사국 서버에 접속\n42|세션 자료 불러오는 중\n66|주사위 · 사운드 준비\n88|탐사자 정보 동기화\n100|접속 완료';
const BOOT_DEFAULT = {
  on: true,
  title: '인외 공조 수사국 · 세션 단말',
  label: 'LOADING',
  done: 'ACCESS GRANTED',
  steps: BOOT_STEPS_DEFAULT,
  accent: '#38bdf8',
  bg: '#020b2a',
  secs: 3.2,
  enter: 'auto',
  bar: 'stripe',
  frame: true,
  scan: true,
  pct: true,
  bgImg: '',
  bgDim: 0.6,
};
const BOOT_PRESETS = [
  ['시안 HUD', '#38bdf8', '#020b2a'],
  ['경보 레드', '#f43f5e', '#1a0208'],
  ['터미널 그린', '#4ade80', '#021a0a'],
  ['수사국 골드', '#fbbf24', '#1a1302'],
  ['심야 보라', '#a78bfa', '#0d0420'],
  ['흑백', '#e5e7eb', '#0a0a0a'],
];
const bootHex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : d);
function normalizeBoot(o) {
  const b = { ...BOOT_DEFAULT, ...(o && typeof o === 'object' ? o : {}) };
  b.on = b.on !== false;
  b.title = String(b.title ?? '').slice(0, 60);
  b.label = String(b.label ?? '').slice(0, 30);
  b.done = String(b.done ?? '').slice(0, 40);
  b.steps = String(b.steps ?? '').slice(0, 800);
  b.accent = bootHex(b.accent, BOOT_DEFAULT.accent);
  b.bg = bootHex(b.bg, BOOT_DEFAULT.bg);
  b.secs = Math.round(clampNum(b.secs, 1, 10, 3.2) * 10) / 10;
  b.enter = b.enter === 'click' ? 'click' : 'auto';
  b.bar = ['stripe', 'block', 'solid'].includes(b.bar) ? b.bar : 'stripe';
  b.frame = b.frame !== false;
  b.scan = b.scan !== false;
  b.pct = b.pct !== false;
  b.bgImg = typeof b.bgImg === 'string' ? b.bgImg : '';
  b.bgDim = clampNum(b.bgDim, 0, 0.95, 0.6);
  return b;
}
const START_PAGE_DEFAULT = {
  kicker: '인외 공조 수사국',
  title: '아컴 테이블탑',
  notice: '',
  buttonLabel: '테이블탑 세션 입장하기',
  bg: '',
  overlay: 0.55,
  align: 'center',
  ar: 16 / 9,
  fit: 'contain',
  stickers: [],
  boot: BOOT_DEFAULT,
};
const clampNum = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
function normalizeSticker(o) {
  if (!o || typeof o !== 'object' || typeof o.url !== 'string' || !o.url) return null;
  return {
    id: String(o.id || `st-${Math.random().toString(36).slice(2, 8)}`),
    url: o.url,
    x: clampNum(o.x, -10, 110, 50),
    y: clampNum(o.y, -10, 110, 20),
    w: clampNum(o.w, 3, 90, 20),
    rot: clampNum(o.rot, -180, 180, 0),
    op: clampNum(o.op, 0.1, 1, 1),
    style: ['plain', 'photo', 'tape'].includes(o.style) ? o.style : 'plain',
    front: Boolean(o.front),
  };
}
function normalizeStickers(list) {
  return (Array.isArray(list) ? list : []).map(normalizeSticker).filter(Boolean).slice(0, 16);
}
function normalizeStartPage(o) {
  const b = { ...START_PAGE_DEFAULT, ...(o && typeof o === 'object' ? o : {}) };
  b.kicker = String(b.kicker ?? '').slice(0, 40);
  b.title = String(b.title ?? '').slice(0, 40) || START_PAGE_DEFAULT.title;
  b.notice = String(b.notice ?? '').slice(0, 400);
  b.buttonLabel = String(b.buttonLabel ?? '').slice(0, 30) || START_PAGE_DEFAULT.buttonLabel;
  b.bg = typeof b.bg === 'string' ? b.bg : '';
  b.overlay = Math.max(0, Math.min(0.9, Number(b.overlay) || 0));
  b.align = ['left', 'center', 'right'].includes(b.align) ? b.align : 'center';
  b.stickers = normalizeStickers(b.stickers);
  b.ar = Math.round(clampNum(b.ar, 1, 3.2, 16 / 9) * 1000) / 1000;
  b.fit = ['off', 'contain', 'cover'].includes(b.fit) ? b.fit : 'contain';
  b.boot = normalizeBoot(b.boot);
  return b;
}
function parseStartPage(json) {
  if (!json) return null;
  try {
    return normalizeStartPage(JSON.parse(json));
  } catch {
    return null;
  }
}
function loadStartPageCache(room) {
  try {
    return parseStartPage(localStorage.getItem(`vtt_startpage_${room}`)) || normalizeStartPage();
  } catch {
    return normalizeStartPage();
  }
}
function saveStartPageCache(room, sp) {
  try {
    localStorage.setItem(`vtt_startpage_${room}`, JSON.stringify(sp));
  } catch {
    /* 용량 초과 등은 무시 */
  }
}

/** 팝업 창 안에서 동작하는 prompt/confirm 이 그 창에 뜨도록 알려주는 컨텍스트 */
const HostWinContext = createContext(null);

/** 별도 브라우저 창에 React 화면을 그려 넣는다. 스타일은 메인 창과 계속 동기화. */
function PopupWindow({ win, title, onClose, rootStyle, children }) {
  const [host, setHost] = useState(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!win || win.closed) {
      closeRef.current && closeRef.current();
      return undefined;
    }
    const doc = win.document;
    doc.title = title;
    if (!doc.head.querySelector('meta[charset]')) {
      const m = doc.createElement('meta');
      m.setAttribute('charset', 'utf-8');
      doc.head.appendChild(m);
    }
    doc.body.style.margin = '0';
    const sync = () => {
      doc.head.querySelectorAll('[data-mirror]').forEach((n) => n.remove());
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
        const c = n.cloneNode(true);
        if (n.tagName === 'LINK') c.href = n.href;
        c.setAttribute('data-mirror', '1');
        doc.head.appendChild(c);
      });
    };
    sync();
    let t = null;
    const mo = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(sync, 250);
    });
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    let mount = doc.getElementById('vtt-popup-root');
    if (!mount) {
      mount = doc.createElement('div');
      mount.id = 'vtt-popup-root';
      doc.body.appendChild(mount);
    }
    setHost(mount);
    const onHide = () => closeRef.current && closeRef.current();
    win.addEventListener('pagehide', onHide);
    const poll = setInterval(() => {
      if (win.closed) {
        clearInterval(poll);
        closeRef.current && closeRef.current();
      }
    }, 800);
    return () => {
      mo.disconnect();
      clearTimeout(t);
      clearInterval(poll);
      try {
        win.removeEventListener('pagehide', onHide);
      } catch {
        /* 이미 닫힘 */
      }
    };
  }, [win, title]);
  if (!host) return null;
  return createPortal(
    <HostWinContext.Provider value={win}>
      <div className="gamefx popup-root font-sans" style={rootStyle}>
        <style>{GAME_THEME_CSS}</style>
        {children}
      </div>
    </HostWinContext.Provider>,
    host
  );
}

const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const STAMP_FONT = "'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";
const STICKER_PRESETS = [
  {
    label: '극비',
    w: 20,
    rot: -8,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="160" viewBox="0 0 360 160"><rect x="8" y="8" width="344" height="144" rx="10" fill="none" stroke="#d62839" stroke-width="10"/><rect x="24" y="24" width="312" height="112" rx="4" fill="none" stroke="#d62839" stroke-width="3"/><text x="188" y="106" font-family="${STAMP_FONT}" font-size="84" font-weight="900" fill="#d62839" text-anchor="middle" letter-spacing="14">극비</text></svg>`
    ),
  },
  {
    label: '수사 중',
    w: 22,
    rot: 6,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="150" viewBox="0 0 420 150"><rect x="8" y="8" width="404" height="134" rx="8" fill="none" stroke="#1f4bff" stroke-width="9"/><text x="210" y="98" font-family="${STAMP_FONT}" font-size="70" font-weight="900" fill="#1f4bff" text-anchor="middle" letter-spacing="8">수사 중</text></svg>`
    ),
  },
  {
    label: '증거물',
    w: 16,
    rot: -4,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="140" viewBox="0 0 300 140"><path d="M30 6 H286 Q294 6 294 14 V126 Q294 134 286 134 H30 L6 70 Z" fill="#f6e27a" stroke="#0b0d12" stroke-width="5"/><circle cx="34" cy="70" r="9" fill="#fff" stroke="#0b0d12" stroke-width="4"/><text x="170" y="90" font-family="${STAMP_FONT}" font-size="56" font-weight="900" fill="#0b0d12" text-anchor="middle">증거물</text></svg>`
    ),
  },
  {
    label: '테이프',
    w: 18,
    rot: -12,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90" viewBox="0 0 320 90"><polygon points="0,8 12,0 22,10 34,0 46,10 58,0 70,10 82,0 94,10 106,0 118,10 130,0 142,10 154,0 166,10 178,0 190,10 202,0 214,10 226,0 238,10 250,0 262,10 274,0 286,10 298,0 310,10 320,2 320,82 310,90 298,80 286,90 274,80 262,90 250,80 238,90 226,80 214,90 202,80 190,90 178,80 166,90 154,80 142,90 130,80 118,90 106,80 94,90 82,80 70,90 58,80 46,90 34,80 22,90 12,80 0,88" fill="rgba(241,226,150,0.85)"/></svg>`
    ),
  },
  {
    label: '클립',
    w: 6,
    rot: 14,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="200" viewBox="0 0 80 200"><path d="M56 70 V150 a24 24 0 0 1 -48 0 V40 a18 18 0 0 1 36 0 V140 a8 8 0 0 1 -16 0 V70" fill="none" stroke="#8a93a6" stroke-width="7" stroke-linecap="round"/></svg>`
    ),
  },
  {
    label: '붉은 동그라미',
    w: 16,
    rot: -6,
    url: svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220" viewBox="0 0 300 220"><path d="M150 20 C 60 14 14 70 22 118 C 32 178 120 204 192 194 C 262 184 292 128 274 80 C 258 36 200 14 120 24" fill="none" stroke="#e11d48" stroke-width="10" stroke-linecap="round"/></svg>`
    ),
  },
];

/** 스티커 한 장. 크기 단위는 cqw(스티커 자기 너비 기준)라 어떤 화면 크기에서도 모양이 같아요. */
function StickerItem({ st, interactive, selected, onPointerDown }) {
  const img = (
    <img src={st.url} alt="" draggable={false} style={{ display: 'block', width: '100%', height: 'auto' }} />
  );
  const framed = st.style === 'photo' || st.style === 'tape';
  return (
    <div
      data-sticker={st.id}
      onPointerDown={onPointerDown}
      style={{
        position: 'absolute',
        left: `${st.x}%`,
        top: `${st.y}%`,
        width: `${st.w}%`,
        transform: `translate(-50%, -50%) rotate(${st.rot}deg)`,
        opacity: st.op,
        containerType: 'inline-size',
        pointerEvents: interactive ? 'auto' : 'none',
        cursor: interactive ? 'move' : undefined,
        touchAction: 'none',
        userSelect: 'none',
        outline: selected ? '2px dashed #1f4bff' : 'none',
        outlineOffset: 4,
      }}
    >
      {framed ? (
        <div
          style={{
            background: '#fff',
            padding: '3cqw 3cqw 9cqw',
            boxShadow: '0 1.2cqw 3.4cqw rgba(0,0,0,.28)',
            position: 'relative',
          }}
        >
          {img}
          {st.style === 'tape' ? (
            <div
              style={{
                position: 'absolute',
                top: '-4cqw',
                left: '50%',
                width: '34cqw',
                height: '9cqw',
                transform: 'translateX(-50%) rotate(-3deg)',
                background: 'rgba(240,226,160,.82)',
                boxShadow: '0 .3cqw 1cqw rgba(0,0,0,.15)',
              }}
            />
          ) : null}
        </div>
      ) : (
        <div style={{ filter: 'drop-shadow(0 .8cqw 1.4cqw rgba(0,0,0,.3))' }}>{img}</div>
      )}
    </div>
  );
}

/** 실제 화면용: 배경과 스티커가 같은 비율(ar)의 무대 위에 올라가 화면을 꽉 채우게(cover) 깔려요. */
function StartStage({ sp, front, bgUrl }) {
  const ar = sp.ar || 16 / 9;
  const hasSt = (sp.stickers || []).some((x) => Boolean(x.front) === Boolean(front));
  if (!hasSt && (front || !bgUrl)) return null;
  const bgStyle =
    !front && bgUrl
      ? {
          backgroundImage: `linear-gradient(rgba(236,239,244,${sp.overlay}), rgba(236,239,244,${sp.overlay})), url("${bgUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {};
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: front ? 20 : 0 }}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          width: `max(100vw, calc(100vh * ${ar}))`,
          height: `max(100vh, calc(100vw / ${ar}))`,
          ...bgStyle,
        }}
      >
        <StickerLayer stickers={sp.stickers} front={front} />
      </div>
    </div>
  );
}

/** 카드 뒤(front=false) 또는 카드 위(front=true)에 깔리는 스티커 층 */
function StickerLayer({ stickers, front, interactive, selectedId, onItemPointerDown }) {
  const list = (stickers || []).filter((s) => Boolean(s.front) === Boolean(front));
  if (!list.length) return null;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: front ? 20 : 5 }}>
      {list.map((st) => (
        <StickerItem
          key={st.id}
          st={st}
          interactive={interactive}
          selected={selectedId === st.id}
          onPointerDown={onItemPointerDown ? (e) => onItemPointerDown(e, st) : undefined}
        />
      ))}
    </div>
  );
}

/** 시작 페이지 미리보기 (실제 화면의 축소판). 스티커는 끌어서 옮길 수 있어요. */
function StartPagePreview({ sp, selectedId, onSelect, onMove }) {
  const ref = useRef(null);
  const bg = sp.bg
    ? {
        backgroundImage: `linear-gradient(rgba(236,239,244,${sp.overlay}), rgba(236,239,244,${sp.overlay})), url("${sp.bg}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : {};
  const place =
    sp.align === 'left' ? 'flex-start' : sp.align === 'right' ? 'flex-end' : 'center';
  const interactive = Boolean(onMove);
  const startDrag = (e, st) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect && onSelect(st.id);
    if (!onMove || !ref.current) return;
    const win = (e.currentTarget.ownerDocument && e.currentTarget.ownerDocument.defaultView) || window;
    const rect = ref.current.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = st.x;
    const oy = st.y;
    const mv = (ev) => {
      onMove(
        st.id,
        Math.max(-5, Math.min(105, ox + ((ev.clientX - sx) / rect.width) * 100)),
        Math.max(-5, Math.min(105, oy + ((ev.clientY - sy) / rect.height) * 100))
      );
    };
    const up = () => {
      win.removeEventListener('pointermove', mv);
      win.removeEventListener('pointerup', up);
    };
    win.addEventListener('pointermove', mv);
    win.addEventListener('pointerup', up);
  };
  return (
    <div
      ref={ref}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && onSelect) onSelect(null);
      }}
      className="blueprint-grid-bg border border-slate-300 rounded-md overflow-hidden flex items-center relative"
      style={{ aspectRatio: `${sp.ar || 16 / 9}`, justifyContent: place, padding: '0 8%', ...bg }}
    >
      <StickerLayer
        stickers={sp.stickers}
        front={false}
        interactive={interactive}
        selectedId={selectedId}
        onItemPointerDown={interactive ? startDrag : undefined}
      />
      <div
        className="bg-white border border-slate-300 rounded-md shadow-lg"
        style={sp.fit === 'off' ? { width: `${Math.min(60, 49.8 / (sp.ar || 16 / 9))}%`, minWidth: 150, position: 'relative', zIndex: 10, pointerEvents: 'none' } : { width: '28%', position: 'relative', zIndex: 10, pointerEvents: 'none' }}
      >
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-200">
          {sp.kicker ? <div className="text-[8px] text-slate-500">{sp.kicker}</div> : null}
          <div className="text-[12px] font-bold tracking-tight">{sp.title}</div>
        </div>
        {sp.notice ? (
          <div className="px-3 pt-2 text-[8px] text-slate-600 whitespace-pre-wrap leading-snug">{sp.notice}</div>
        ) : null}
        <div className="p-3 space-y-1.5">
          <div className="h-3 bg-[#f4f6fa] border border-slate-200" />
          <div className="grid grid-cols-5 gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-3 bg-[#f4f6fa] border border-slate-200" />
            ))}
          </div>
          <div className="h-4 bg-[#0047ff] text-white text-[7px] font-bold flex items-center px-1.5">
            {sp.buttonLabel}
          </div>
        </div>
      </div>
      <StickerLayer
        stickers={sp.stickers}
        front
        interactive={interactive}
        selectedId={selectedId}
        onItemPointerDown={interactive ? startDrag : undefined}
      />
    </div>
  );
}

function AdminStartTab({ startPage, onSave, onUploadBg, onUploadSticker, roomId }) {
  const [draft, setDraft] = useState(startPage);
  const [busy, setBusy] = useState(false);
  const [stBusy, setStBusy] = useState(false);
  const [sel, setSel] = useState(null);
  const [bootPrev, setBootPrev] = useState(false);
  const key = JSON.stringify(startPage);
  useEffect(() => {
    setDraft(startPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const stickers = draft.stickers || [];
  const selSt = stickers.find((x) => x.id === sel) || null;
  const patchSt = (id, patch) =>
    setDraft((d) => ({ ...d, stickers: (d.stickers || []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const moveSt = (id, x, y) => patchSt(id, { x, y });
  const addSt = (url, extra = {}) => {
    const id = `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setDraft((d) => {
      const list = d.stickers || [];
      if (list.length >= 16) return d;
      const st = normalizeSticker({ url, x: 50, y: 20, w: 20, rot: 0, op: 1, style: 'plain', front: false, ...extra, id });
      return st ? { ...d, stickers: [...list, st] } : d;
    });
    setSel(id);
  };
  const removeSt = (id) => {
    setDraft((d) => ({ ...d, stickers: (d.stickers || []).filter((x) => x.id !== id) }));
    setSel(null);
  };
  const reorderSt = (id, toEnd) =>
    setDraft((d) => {
      const list = [...(d.stickers || [])];
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return d;
      const [it] = list.splice(i, 1);
      if (toEnd) list.push(it);
      else list.unshift(it);
      return { ...d, stickers: list };
    });
  const dirty = JSON.stringify(normalizeStartPage(draft)) !== key;
  const card = 'p-3 bg-white border border-slate-200 rounded-md';
  const lab = 'block text-[12px] font-bold text-slate-700 mb-1';
  const inp = 'w-full px-2 py-1.5 text-[12px] border border-slate-300 rounded bg-white focus:outline-none focus:border-[#1f4bff]';
  const btn =
    'px-3 py-1.5 text-[12px] font-bold border border-slate-300 rounded bg-white hover:border-[#1f4bff] hover:text-[#1f4bff]';
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <div className="text-[13px] font-bold text-slate-800 mr-1">미리보기</div>
          <span className="text-[11px] text-slate-500">화면 비율</span>
          {[
            ['16:9', 16 / 9],
            ['16:10', 1.6],
            ['21:9', 21 / 9],
            ['4:3', 4 / 3],
          ].map(([t, v]) => (
            <button
              key={t}
              type="button"
              onClick={() => set('ar', v)}
              className={`px-2 py-0.5 text-[11px] font-bold border rounded ${
                Math.abs((draft.ar || 16 / 9) - v) < 0.005 ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
          <button
            type="button"
            title="지금 이 브라우저 창의 가로세로 비율에 맞춥니다"
            onClick={() => {
              const w = window.innerWidth || 1600;
              const h = window.innerHeight || 900;
              set('ar', Math.round(Math.max(1, Math.min(3.2, w / h)) * 1000) / 1000);
            }}
            className="px-2 py-0.5 text-[11px] font-bold border rounded bg-white text-[#1f4bff] border-[#1f4bff]/50"
          >
            지금 내 화면 비율로 ({((window.innerWidth || 1600) / (window.innerHeight || 900)).toFixed(2)}:1)
          </button>
          <span className="text-[11px] text-slate-400 ml-auto font-mono">{(draft.ar || 16 / 9).toFixed(2)}:1</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <span className="text-[11px] text-slate-500">배치 방식</span>
          {[
            ['contain', '똑같이 · 전체 보이기', '카드·배경·스티커가 한 덩어리로 줄고 늘어요. 어떤 화면에서도 배치가 같고, 남는 곳은 여백이에요.'],
            ['cover', '똑같이 · 꽉 채우기', '같은 배치로 화면을 꽉 채워요. 화면 비율이 다르면 가장자리가 잘려요.'],
            ['off', '카드는 원래 크기', '배경·스티커만 비율을 맞추고, 입장 카드는 화면 가운데 원래 크기로 둬요.'],
          ].map(([v, t, tip]) => (
            <button
              key={v}
              type="button"
              title={tip}
              onClick={() => set('fit', v)}
              className={`px-2 py-0.5 text-[11px] font-bold border rounded ${
                (draft.fit || 'contain') === v ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <StartPagePreview sp={normalizeStartPage(draft)} selectedId={sel} onSelect={setSel} onMove={moveSt} />
        <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
          방 코드 <b>{roomId || '(방 코드)'}</b> 로 들어오는 모든 사람의 시작 페이지에 적용돼요. 입장하기 전 화면이라, 방 코드를
          입력하면 그 방의 꾸밈으로 바뀝니다.
        </p>
      </div>

      <div className={`${card} space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-slate-800">
            스티커 · 사진 <span className="font-normal text-slate-500">{stickers.length} / 16</span>
          </div>
          <label className={`${btn} cursor-pointer`}>
            {stBusy ? '올리는 중…' : '사진 · 이미지 올리기'}
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = Array.from(e.target.files || []);
                e.target.value = '';
                if (!files.length) return;
                setStBusy(true);
                try {
                  let i = 0;
                  for (const f of files) {
                    const url = await onUploadSticker(f);
                    if (url) {
                      addSt(url, {
                        x: 30 + i * 14,
                        y: 22 + i * 8,
                        style: f.type === 'image/jpeg' ? 'photo' : 'plain',
                        rot: i % 2 ? 5 : -5,
                      });
                      i += 1;
                    }
                  }
                } finally {
                  setStBusy(false);
                }
              }}
            />
          </label>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          위 미리보기에서 스티커를 끌어 옮기세요. 배경과 스티커는 정한 화면 비율을 기준으로 어떤 화면에서도 같은 위치에 보여요(화면이 다르면 가장자리만 잘려요). 투명 배경 PNG는 원본 그대로, 사진은 "사진 테두리"나 "테이프"를 고르면 붙인 느낌이 나요.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {STICKER_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              title={`${p.label} 스티커 붙이기`}
              onClick={() => addSt(p.url, { w: p.w, rot: p.rot })}
              className="px-1.5 py-1 border border-slate-300 rounded bg-white hover:border-[#1f4bff] flex items-center gap-1.5"
            >
              <img src={p.url} alt="" draggable={false} style={{ height: 22, width: 'auto', maxWidth: 56 }} />
              <span className="text-[11px] font-bold text-slate-700">{p.label}</span>
            </button>
          ))}
        </div>

        {selSt ? (
          <div className="p-2.5 border border-[#1f4bff]/40 bg-blue-50/40 rounded space-y-2">
            <div className="flex items-center gap-2">
              <img src={selSt.url} alt="" draggable={false} style={{ height: 34, width: 'auto', maxWidth: 70 }} />
              <span className="text-[12px] font-bold text-slate-700 flex-1">선택한 스티커</span>
              <button type="button" className={btn} onClick={() => addSt(selSt.url, { ...selSt, id: undefined, x: selSt.x + 4, y: selSt.y + 4 })}>
                복제
              </button>
              <button
                type="button"
                className={`${btn} !text-rose-600`}
                onClick={() => removeSt(selSt.id)}
              >
                삭제
              </button>
            </div>
            <div className="grid grid-cols-[64px_1fr_40px] items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
              <span>크기</span>
              <input type="range" min={3} max={80} value={Math.round(selSt.w)} onChange={(e) => patchSt(selSt.id, { w: Number(e.target.value) })} className="accent-[#1f4bff]" />
              <span className="text-right font-mono">{Math.round(selSt.w)}%</span>
              <span>회전</span>
              <input type="range" min={-180} max={180} value={Math.round(selSt.rot)} onChange={(e) => patchSt(selSt.id, { rot: Number(e.target.value) })} className="accent-[#1f4bff]" />
              <span className="text-right font-mono">{Math.round(selSt.rot)}°</span>
              <span>투명도</span>
              <input type="range" min={10} max={100} value={Math.round(selSt.op * 100)} onChange={(e) => patchSt(selSt.id, { op: Number(e.target.value) / 100 })} className="accent-[#1f4bff]" />
              <span className="text-right font-mono">{Math.round(selSt.op * 100)}%</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                ['plain', '원본'],
                ['photo', '사진 테두리'],
                ['tape', '테이프'],
              ].map(([v, t]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => patchSt(selSt.id, { style: v })}
                  className={`px-2.5 py-1 text-[11px] font-bold border rounded ${
                    selSt.style === v ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                <input type="checkbox" className="accent-[#1f4bff]" checked={selSt.front} onChange={(e) => patchSt(selSt.id, { front: e.target.checked })} />
                카드 위에 놓기
              </label>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className={btn} onClick={() => reorderSt(selSt.id, true)}>
                맨 앞으로
              </button>
              <button type="button" className={btn} onClick={() => reorderSt(selSt.id, false)}>
                맨 뒤로
              </button>
            </div>
          </div>
        ) : stickers.length ? (
          <p className="text-[11px] text-slate-400">미리보기에서 스티커를 누르면 크기 · 회전 · 삭제를 고를 수 있어요.</p>
        ) : null}
      </div>

      <div className={`${card} space-y-2.5`}>
        <div>
          <label className={lab}>윗줄 글자 (작게)</label>
          <input className={inp} value={draft.kicker} maxLength={40} onChange={(e) => set('kicker', e.target.value)} />
        </div>
        <div>
          <label className={lab}>제목</label>
          <input className={inp} value={draft.title} maxLength={40} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div>
          <label className={lab}>안내문 (여러 줄 가능)</label>
          <textarea
            className={`${inp} resize-none`}
            rows={3}
            maxLength={400}
            value={draft.notice}
            onChange={(e) => set('notice', e.target.value)}
            placeholder="예: 오늘 20시 시작 · 캐릭터 시트는 미리 올려 주세요"
          />
        </div>
        <div>
          <label className={lab}>입장 버튼 글자</label>
          <input
            className={inp}
            value={draft.buttonLabel}
            maxLength={30}
            onChange={(e) => set('buttonLabel', e.target.value)}
          />
        </div>
        <div>
          <label className={lab}>카드 위치</label>
          <div className="flex gap-1.5">
            {[
              ['left', '왼쪽'],
              ['center', '가운데'],
              ['right', '오른쪽'],
            ].map(([v, t]) => (
              <button
                key={v}
                type="button"
                onClick={() => set('align', v)}
                className={`flex-1 py-1.5 text-[12px] font-bold border rounded ${
                  draft.align === v ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`${card} space-y-2.5`}>
        <div className="text-[13px] font-bold text-slate-800">배경 이미지</div>
        <div className="flex items-center gap-2 flex-wrap">
          <label className={`${btn} cursor-pointer`}>
            {busy ? '올리는 중…' : draft.bg ? '이미지 바꾸기' : '이미지 올리기'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files && e.target.files[0];
                e.target.value = '';
                if (!f) return;
                setBusy(true);
                try {
                  const url = await onUploadBg(f);
                  if (url) set('bg', url);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {draft.bg ? (
            <button type="button" className={btn} onClick={() => set('bg', '')}>
              이미지 지우기
            </button>
          ) : null}
          <span className="text-[11px] text-slate-500">움직이는 이미지(APNG·GIF)도 올릴 수 있어요.</span>
        </div>
        <div>
          <label className={lab}>
            배경 흐리게 <span className="font-normal text-slate-500">{Math.round(draft.overlay * 100)}%</span>
          </label>
          <input
            type="range"
            min={0}
            max={90}
            value={Math.round(draft.overlay * 100)}
            onChange={(e) => set('overlay', Number(e.target.value) / 100)}
            className="w-full accent-[#1f4bff]"
          />
        </div>
      </div>

      {(() => {
        const bt = normalizeBoot(draft.boot);
        const setBoot = (k, v) => set('boot', { ...normalizeBoot(draft.boot), [k]: v });
        return (
          <div className={card}>
            <div className="flex items-center gap-2 mb-2">
              <div className="text-[13px] font-bold text-slate-800 flex-1">처음 열 때 나오는 로딩 화면</div>
              <label className="flex items-center gap-1.5 text-[12px] font-bold cursor-pointer">
                <input type="checkbox" className="accent-[#1f4bff]" checked={bt.on} onChange={(e) => setBoot('on', e.target.checked)} />
                사용
              </label>
              <button type="button" className={btn} onClick={() => setBootPrev(true)}>
                ▶ 미리보기
              </button>
            </div>
            <div className="text-[11px] text-slate-500 mb-2">바꾼 내용은 아래 &quot;저장하고 방 전체에 적용&quot;을 눌러야 저장돼요. 로그인 전에 보이는 화면이라 이 기기에 저장된 마지막 설정으로 나와요.</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={lab}>위쪽 제목</label>
                <input className={inp} value={bt.title} onChange={(e) => setBoot('title', e.target.value)} />
              </div>
              <div>
                <label className={lab}>바 아래 글자</label>
                <input className={inp} value={bt.label} onChange={(e) => setBoot('label', e.target.value)} />
              </div>
              <div>
                <label className={lab}>다 찼을 때 문구</label>
                <input className={inp} value={bt.done} onChange={(e) => setBoot('done', e.target.value)} />
              </div>
              <div>
                <label className={lab}>
                  걸리는 시간 <span className="font-normal text-slate-500">{bt.secs}초</span>
                </label>
                <input type="range" min={1} max={10} step={0.5} value={bt.secs} onChange={(e) => setBoot('secs', Number(e.target.value))} className="w-full accent-[#1f4bff]" />
              </div>
            </div>
            <div className="mt-2">
              <label className={lab}>
                단계 문구 <span className="font-normal text-slate-500">한 줄에 하나, 「퍼센트|문구」 (예: 42|자료 불러오는 중)</span>
              </label>
              <textarea rows={6} className={`${inp} font-mono`} value={bt.steps} onChange={(e) => setBoot('steps', e.target.value)} />
            </div>
            <div className="mt-2">
              <label className={lab}>색 꾸러미</label>
              <div className="flex flex-wrap gap-1.5">
                {BOOT_PRESETS.map(([nm, ac, bg]) => (
                  <button
                    key={nm}
                    type="button"
                    className={btn}
                    onClick={() => set('boot', { ...normalizeBoot(draft.boot), accent: ac, bg })}
                    style={{ borderColor: ac, color: '#0f172a' }}
                  >
                    <span className="inline-block w-2.5 h-2.5 mr-1 align-middle" style={{ background: ac }} />
                    {nm}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <label className={lab}>강조색 (선 · 글자 · 바)</label>
                <div className="flex gap-1.5">
                  <input type="color" value={bt.accent} onChange={(e) => setBoot('accent', e.target.value)} className="h-8 w-10 p-0 border border-slate-300 bg-white" />
                  <input className={`${inp} font-mono`} value={bt.accent} onChange={(e) => setBoot('accent', e.target.value)} />
                </div>
              </div>
              <div>
                <label className={lab}>바탕색</label>
                <div className="flex gap-1.5">
                  <input type="color" value={bt.bg} onChange={(e) => setBoot('bg', e.target.value)} className="h-8 w-10 p-0 border border-slate-300 bg-white" />
                  <input className={`${inp} font-mono`} value={bt.bg} onChange={(e) => setBoot('bg', e.target.value)} />
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-bold text-slate-700 mr-1">바 모양</span>
              {[
                ['stripe', '줄무늬'],
                ['block', '칸칸이'],
                ['solid', '매끈하게'],
              ].map(([id, lb]) => (
                <button key={id} type="button" onClick={() => setBoot('bar', id)} className={`px-3 py-1 text-[12px] font-bold border rounded ${bt.bar === id ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white border-slate-300'}`}>
                  {lb}
                </button>
              ))}
              <span className="text-[12px] font-bold text-slate-700 ml-3 mr-1">입장</span>
              {[
                ['auto', '자동'],
                ['click', '클릭해서'],
              ].map(([id, lb]) => (
                <button key={id} type="button" onClick={() => setBoot('enter', id)} className={`px-3 py-1 text-[12px] font-bold border rounded ${bt.enter === id ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-white border-slate-300'}`}>
                  {lb}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {[
                ['frame', 'HUD 테두리'],
                ['scan', '스캔라인 효과'],
                ['pct', '퍼센트 숫자'],
              ].map(([k, lb]) => (
                <label key={k} className="flex items-center gap-1.5 text-[12px] cursor-pointer">
                  <input type="checkbox" className="accent-[#1f4bff]" checked={bt[k]} onChange={(e) => setBoot(k, e.target.checked)} />
                  {lb}
                </label>
              ))}
            </div>
            <div className="mt-2">
              <label className={lab}>배경 이미지 (선택)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${btn} cursor-pointer`}>
                  {busy ? '올리는 중…' : bt.bgImg ? '이미지 바꾸기' : '이미지 올리기'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files && e.target.files[0];
                      e.target.value = '';
                      if (!f) return;
                      setBusy(true);
                      try {
                        const url = await onUploadBg(f);
                        if (url) setBoot('bgImg', url);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                </label>
                {bt.bgImg ? (
                  <button type="button" className={btn} onClick={() => setBoot('bgImg', '')}>
                    이미지 지우기
                  </button>
                ) : null}
                {bt.bgImg ? (
                  <label className="flex items-center gap-1.5 text-[12px]">
                    어둡게 {Math.round(bt.bgDim * 100)}%
                    <input type="range" min={0} max={95} value={Math.round(bt.bgDim * 100)} onChange={(e) => setBoot('bgDim', Number(e.target.value) / 100)} className="w-24 accent-[#1f4bff]" />
                  </label>
                ) : null}
              </div>
            </div>
            <button type="button" className={`${btn} mt-2`} onClick={() => set('boot', normalizeBoot())}>
              로딩 화면만 기본값으로
            </button>
            {bootPrev && <BootScreen config={bt} preview onClose={() => setBootPrev(false)} />}
          </div>
        );
      })()}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!dirty}
          onClick={() => onSave(normalizeStartPage(draft))}
          className={`flex-1 py-2 text-[12px] font-bold rounded border ${
            dirty ? 'bg-[#1f4bff] text-white border-[#1f4bff]' : 'bg-slate-100 text-slate-400 border-slate-200'
          }`}
        >
          {dirty ? '저장하고 방 전체에 적용' : '저장됨'}
        </button>
        <button type="button" className={btn} onClick={() => onSave(normalizeStartPage())}>
          기본값으로
        </button>
      </div>
    </div>
  );
}

function AdminToggle({ checked, onChange, title, desc }) {
  return (
    <label className="flex items-start gap-3 p-3 bg-white border border-slate-200 rounded-md cursor-pointer">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-1 w-4 h-4 accent-[#1f4bff]" />
      <span className="min-w-0">
        <span className="block text-[13px] font-bold text-slate-800">{title}</span>
        <span className="block text-[12px] text-slate-500 mt-0.5 leading-relaxed">{desc}</span>
      </span>
    </label>
  );
}

function AdminConsoleWindow({
  tab,
  onTab,
  onClose,
  popupWin,
  rootStyle,
  onToggleMode,
  designNode,
  allowPlayerEdit,
  onToggleAllowPlayerEdit,
  progressPublic,
  onToggleProgressPublic,
  onOpenSiteEditor,
  onExportBackup,
  lastErrorText,
  onClearLastError,
  startPage,
  onSaveStartPage,
  onUploadStartBg,
  onUploadStartSticker,
  roomId,
}) {
  const tabs = [
    ['design', '디자인'],
    ['start', '시작 페이지'],
    ['element', '요소 편집'],
    ['access', '공개 · 권한'],
    ['safety', '백업 · 복구'],
  ];
  let lastErr = null;
  try {
    lastErr = lastErrorText ? JSON.parse(lastErrorText) : null;
  } catch {
    lastErr = null;
  }
  const card = 'p-3 bg-white border border-slate-200 rounded-md';
  const btn =
    'px-3 py-1.5 text-[12px] font-bold border border-slate-300 rounded bg-white hover:border-[#1f4bff] hover:text-[#1f4bff]';
  const inPopup = Boolean(popupWin);
  const body = (
    <div className={`admin-console flex flex-col ${inPopup ? 'admin-popup-body' : ''}`}>
      <div
        className="admin-pane p-3 overflow-y-auto"
        style={inPopup ? { flex: '1 1 auto', minHeight: 0 } : { maxHeight: '64vh', minHeight: 300 }}
      >
          {tab === 'design' && designNode}

          {tab === 'start' && (
            <AdminStartTab startPage={startPage} onSave={onSaveStartPage} onUploadBg={onUploadStartBg} onUploadSticker={onUploadStartSticker} roomId={roomId} />
          )}

          {tab === 'element' && (
            <div className="space-y-3">
              <div className={card}>
                <div className="text-[13px] font-bold text-slate-800">화면의 요소를 직접 골라서 고치기</div>
                <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">
                  버튼, 패널, 글자를 클릭해서 색 · 글꼴 · 크기 · 위치 · 배경 이미지를 바꿉니다. 바꾼 결과는 편집창의
                  '프리셋' 탭에 저장해 두었다가 다시 불러올 수 있어요.
                </p>
                <button type="button" onClick={onOpenSiteEditor} className={`${btn} mt-3`}>
                  요소 편집 시작
                </button>
              </div>
              <div className={card}>
                <div className="text-[13px] font-bold text-slate-800">모든 접속자에게 적용하기</div>
                <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">
                  편집창의 '공유' 탭에서 "모든 접속자에게 적용"을 누르면 지금 꾸밈이 방 전체에 적용돼요. "고정"을 켜면
                  플레이어가 끌 수 없습니다.
                </p>
              </div>
            </div>
          )}

          {tab === 'access' && (
            <div className="space-y-2">
              <AdminToggle
                checked={Boolean(allowPlayerEdit)}
                onChange={onToggleAllowPlayerEdit}
                title="플레이어도 자기 화면 꾸미기 허용"
                desc="꺼져 있으면 플레이어 화면에는 'UI 디자인'과 '편집' 버튼이 보이지 않아요. 켜도 내 화면에만 적용됩니다."
              />
              <AdminToggle
                checked={Boolean(progressPublic)}
                onChange={onToggleProgressPublic}
                title="시나리오 진행도를 플레이어에게 공개"
                desc="상단 좌석 버튼 오른쪽에 '몇 장 / 몇 %'가 표시됩니다. 시나리오를 불러온 경우에만 나타나요."
              />
            </div>
          )}

          {tab === 'safety' && (
            <div className="space-y-3">
              <div className={card}>
                <div className="text-[13px] font-bold text-slate-800">방 전체 백업</div>
                <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">
                  캐릭터 · 전체 채팅 · 단서 · 장면을 JSON 파일로 저장합니다. 세션 전후로 한 번씩 받아 두세요. 브라우저 데이터를
                  지워도 복구할 수 있어요.
                </p>
                <button type="button" onClick={onExportBackup} className={`${btn} mt-3`}>
                  백업 파일 저장
                </button>
              </div>
              <div className={card}>
                <div className="text-[13px] font-bold text-slate-800">마지막 오류 기록</div>
                {lastErr ? (
                  <>
                    <p className="text-[12px] text-slate-500 mt-1">{lastErr.at}</p>
                    <pre className="text-[11px] mt-1 p-2 bg-slate-50 border border-slate-200 rounded whitespace-pre-wrap break-words max-h-32 overflow-auto">
                      {lastErr.msg}
                    </pre>
                    <button type="button" onClick={onClearLastError} className={`${btn} mt-2`}>
                      기록 지우기
                    </button>
                  </>
                ) : (
                  <p className="text-[12px] text-slate-500 mt-1">기록된 오류가 없어요.</p>
                )}
              </div>
              <div className={card}>
                <div className="text-[13px] font-bold text-slate-800">내 화면 꾸밈 초기화</div>
                <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">
                  편집으로 화면이 이상해졌을 때 이 브라우저의 꾸밈만 지우고 다시 불러옵니다. 주소 끝에 ?noedit를 붙여도
                  꾸밈 없이 열려요.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('vtt_site_editor_v1');
                    } catch {
                      /* 무시 */
                    }
                    window.location.reload();
                  }}
                  className={`${btn} mt-3`}
                >
                  초기화하고 다시 불러오기
                </button>
              </div>
            </div>
          )}
      </div>

      <div className="admin-tabs flex border-t border-slate-200 bg-white">
        {tabs.map(([id, lb]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTab(id)}
            className={`flex-1 py-2 text-[12px] font-bold border-t-2 ${
              tab === id ? 'border-[#1f4bff] text-[#1f4bff]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {lb}
          </button>
        ))}
      </div>
    </div>
  );

  if (inPopup) {
    return (
      <PopupWindow win={popupWin} title="관리자 · 인외 공조 수사국" onClose={onClose} rootStyle={rootStyle}>
        <div className="flex flex-col" style={{ height: '100vh' }}>
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-white">
            <ShieldAlert className="w-4 h-4 text-[#1f4bff]" />
            <span className="text-[13px] font-bold flex-1">관리자</span>
            <button type="button" onClick={onToggleMode} className={btn}>
              창 안으로 되돌리기
            </button>
          </div>
          <div className="flex-1 min-h-0">{body}</div>
        </div>
      </PopupWindow>
    );
  }
  return (
    <MapFloatingWindow
      title="관리자"
      icon={<ShieldAlert className="w-3.5 h-3.5 text-sky-400" />}
      initialPos={{ x: 340, y: 64 }}
      initialWidth={580}
      onClose={onClose}
      headerExtra={
        <button type="button" onClick={onToggleMode} className="px-2 py-0.5 text-[11px] font-bold border border-slate-300 rounded bg-white hover:border-[#1f4bff] hover:text-[#1f4bff]">
          새 창으로 열기
        </button>
      }
    >
      {body}
    </MapFloatingWindow>
  );
}

/* ============================================================================
   ★ v9: UI 디자인 편집 창 (색 · 글꼴 · 영역별 배경 이미지, 내 화면 / 방 전체)
   ============================================================================ */
const THEME_DEFAULTS = {
  ac: '#1f4bff',
  bg: '#f7f8fb',
  bgAlpha: 0.96,
  tx: '#0b0d12',
  mu: '#5a6478',
  ln: '#0b0d12',
  btn: '#1f4bff',
  slab: '#0b0d12',
  paper: '#eceff4',
  font: 'bureau',
  overlay: 0.4,
  edge: 2,
  shadow: 3,
  deco: true,
  marks: true,
};
const THEME_FONTS = {
  bureau: { label: '수사국 (Noto Sans KR 굵게)', css: "'Noto Sans KR','IBM Plex Mono',sans-serif" },
  mono: { label: '기록물 (IBM Plex Mono + 고딕)', css: "'IBM Plex Mono','Noto Sans KR',monospace" },
  sans: { label: '고딕 (Noto Sans KR)', css: "'Noto Sans KR',sans-serif" },
  serif: { label: '명조 (Noto Serif KR)', css: "'Noto Serif KR',serif" },
  pen: { label: '손글씨 (Nanum Pen Script)', css: "'Nanum Pen Script','Noto Sans KR',cursive" },
};
/* 밝은 테마 고정: 모든 프리셋은 밝은 바탕 */
const THEME_PRESETS = [
  { name: '수사국 블루', vars: { ac: '#1f4bff', bg: '#f7f8fb', tx: '#0b0d12', mu: '#5a6478', ln: '#0b0d12', btn: '#1f4bff', slab: '#0b0d12', paper: '#eceff4' } },
  { name: '공조 모노', vars: { ac: '#2b2f3a', bg: '#f6f6f6', tx: '#0b0d12', mu: '#666b75', ln: '#0b0d12', btn: '#2b2f3a', slab: '#0b0d12', paper: '#e7e7e7' } },
  { name: '인외 레드 라벨', vars: { ac: '#e5173f', bg: '#faf7f5', tx: '#140a0c', mu: '#7a6468', ln: '#140a0c', btn: '#e5173f', slab: '#140a0c', paper: '#f1ebe7' } },
  { name: '증거 테이프 옐로', vars: { ac: '#e0a800', bg: '#fbfaf3', tx: '#14130a', mu: '#6f6c52', ln: '#14130a', btn: '#14130a', slab: '#14130a', paper: '#f1efdc' } },
  { name: '감식반 청록', vars: { ac: '#008f8f', bg: '#f4faf9', tx: '#07191a', mu: '#4f6f70', ln: '#07191a', btn: '#007a7a', slab: '#07191a', paper: '#e3efee' } },
];
const THEME_IMAGE_AREAS = [
  ['emblem', '로고 · 엠블럼 (상단 바 왼쪽)', '256 × 256 PNG'],
  ['stampArt', '인장 · 일러스트 (메인 화면 오른쪽 아래)', '600 × 800 PNG'],
  ['loginBg', '시작 화면 배경', '1920 × 1080'],
  ['stageBg', '메인 화면 (맵 바깥 배경)', '1920 × 1080'],
  ['sheetBg', '탐사자 시트', '820 × 900'],
  ['windowBg', '창 (핸드아웃 · 목록 등)', '600 × 600'],
  ['topBarBg', '상단 바', '1920 × 48'],
  ['handoutDockBg', '왼쪽 단서함', '288 × 900'],
  ['chatBg', '채팅 로그', '384 × 720'],
  ['composerBg', '채팅 입력칸', '384 × 210'],
  ['bottomBarBg', '하단 툴바', '640 × 44'],
  ['dialogueBoxBg', '대사창', '760 × 225'],
];

function colorLum(hex) {
  const h = String(hex || '').replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(f.slice(0, 6), 16) || 0;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
/** 밝은 테마 고정: 예전에 저장된 어두운 색 설정은 밝은 기본값으로 되돌려 적용 */
function sanitizeThemeVars(t) {
  const th = { ...THEME_DEFAULTS, ...(t || {}) };
  if (colorLum(th.bg) < 0.6) { th.bg = THEME_DEFAULTS.bg; th.bgAlpha = THEME_DEFAULTS.bgAlpha; }
  if (colorLum(th.tx) > 0.45) th.tx = THEME_DEFAULTS.tx;
  if (colorLum(th.mu) > 0.7) th.mu = THEME_DEFAULTS.mu;
  if (colorLum(th.ln) > 0.5) th.ln = THEME_DEFAULTS.ln;
  if (colorLum(th.paper) < 0.6) th.paper = THEME_DEFAULTS.paper;
  if (colorLum(th.slab) > 0.5) th.slab = THEME_DEFAULTS.slab;
  if (th.font === 'rajdhani') th.font = 'bureau';
  return th;
}

function hexToRgba(hex, a) {
  const h = String(hex || '').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(full.slice(0, 6), 16) || 0;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function buildThemeCssVars(t) {
  const th = sanitizeThemeVars(t);
  return {
    '--ac': th.ac,
    '--bg': hexToRgba(th.bg, th.bgAlpha ?? 0.96),
    '--tx': th.tx,
    '--mu': th.mu,
    '--ln': hexToRgba(th.ln, 0.3),
    '--ink': th.ln,
    '--btn': th.btn,
    '--slab': th.slab,
    '--paper': th.paper,
    '--edge': `${Math.max(0, Math.min(5, Number(th.edge ?? 2)))}px`,
    '--sh': `${Math.max(0, Math.min(10, Number(th.shadow ?? 3)))}px`,
    '--ov': String(th.overlay ?? 0.4),
    '--ov-rgba': hexToRgba(th.paper, th.overlay ?? 0.4),
    fontFamily: (THEME_FONTS[th.font] || THEME_FONTS.bureau).css,
  };
}

function DesignEditorWindow({
  embedded = false,
  isGm,
  personalVars,
  roomVars,
  personalImages,
  roomImages,
  editMode,
  onClose,
  onChangePersonalVars,
  onResetPersonal,
  onSaveRoom,
  onSetImage,
  onToggleEditMode,
  onApplyTemplate,
  onPreviewRoom,
}) {
  const hostWin = useContext(HostWinContext) || window;
  const [scope, setScope] = useState('me');
  const [tab, setTab] = useState('color');
  const [roomDraft, setRoomDraft] = useState(() => ({ vars: { ...(roomVars || {}) } }));
  const [busyKey, setBusyKey] = useState('');
  const [templates, setTemplates] = useState([]);
  const [tplName, setTplName] = useState('');
  const [tplMsg, setTplMsg] = useState('');
  const importRef = useRef(null);
  const isRoom = scope === 'room' && isGm;
  const vars = sanitizeThemeVars(isRoom ? roomDraft.vars : { ...(roomVars || {}), ...(personalVars || {}) });
  const setVar = (k, v) => {
    if (isRoom) setRoomDraft((d) => ({ ...d, vars: { ...d.vars, [k]: v } }));
    else onChangePersonalVars({ ...(personalVars || {}), [k]: v });
  };
  const applyPreset = (p) => {
    if (isRoom) setRoomDraft((d) => ({ ...d, vars: { ...d.vars, ...p.vars } }));
    else onChangePersonalVars({ ...(personalVars || {}), ...p.vars });
  };
  const images = isRoom ? roomImages || {} : personalImages || {};

  /* 방 전체 기본 디자인: 저장 전에도 내 화면에 실시간으로 보여 줘요 */
  useEffect(() => {
    if (onPreviewRoom) onPreviewRoom(isRoom ? { ...roomDraft.vars } : null);
  }, [isRoom, roomDraft, onPreviewRoom]);
  useEffect(() => () => {
    if (onPreviewRoom) onPreviewRoom(null);
  }, [onPreviewRoom]);

  useEffect(() => {
    let alive = true;
    idbGet('uiTemplates_v1').then((v) => {
      if (alive && Array.isArray(v)) setTemplates(v);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const persistTemplates = async (next) => {
    setTemplates(next);
    try { await idbSet('uiTemplates_v1', next); } catch { setTplMsg('이 브라우저에 저장하지 못했어요 (저장 공간 부족).'); }
  };
  const flash = (m) => { setTplMsg(m); setTimeout(() => setTplMsg(''), 3500); };
  const builtIns = THEME_PRESETS.map((p, i) => ({
    id: `builtin-${i}`, name: p.name, builtin: true, vars: { ...THEME_DEFAULTS, ...p.vars }, images: {},
  }));
  const snapshot = () => ({ vars: { ...vars }, images: { ...images } });
  const saveNew = async (nameIn, base) => {
    const name = (nameIn || '').trim() || `내 템플릿 ${templates.length + 1}`;
    const snap = base || snapshot();
    await persistTemplates([...templates, { id: `tpl-${Date.now()}`, name, ts: Date.now(), vars: snap.vars, images: snap.images }]);
    setTplName('');
    flash(`'${name}' 템플릿을 저장했어요.`);
  };
  const overwrite = async (t) => {
    await persistTemplates(templates.map((x) => (x.id === t.id ? { ...x, ts: Date.now(), ...snapshot() } : x)));
    flash(`'${t.name}'에 지금 디자인을 덮어썼어요.`);
  };
  const rename = async (t) => {
    const nm = hostWin.prompt('템플릿 이름', t.name);
    if (!nm || !nm.trim()) return;
    await persistTemplates(templates.map((x) => (x.id === t.id ? { ...x, name: nm.trim() } : x)));
  };
  const remove = async (t) => {
    if (!hostWin.confirm(`'${t.name}' 템플릿을 지울까요?`)) return;
    await persistTemplates(templates.filter((x) => x.id !== t.id));
  };
  const exportTpl = (t) => {
    const blob = new Blob([JSON.stringify({ type: 'vtt-ui-template', version: 1, name: t.name, vars: t.vars, images: t.images || {} })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ui-template-${String(t.name).replace(/[^\w가-힣 -]/g, '')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importTpl = async (file) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (j.type !== 'vtt-ui-template' || typeof j.vars !== 'object') throw new Error('bad');
      await saveNew(j.name || file.name.replace(/\.json$/i, ''), { vars: j.vars, images: j.images || {} });
    } catch { flash('템플릿 파일이 아니에요.'); }
  };
  const tplRow = (t) => (
    <div key={t.id} className="border border-slate-300 bg-white p-1.5 space-y-1">
      <div className="flex items-center gap-1.5">
        <span className="w-4 h-4 shrink-0 border border-slate-400" style={{ background: t.vars.ac }} />
        <span className="w-4 h-4 shrink-0 border border-slate-400" style={{ background: t.vars.slab || '#0b0d12' }} />
        <span className="w-4 h-4 shrink-0 border border-slate-400" style={{ background: t.vars.paper || '#eceff4' }} />
        <div className="flex-1 min-w-0 text-[11px] font-extrabold text-slate-800 truncate">{t.name}</div>
        {t.builtin && <span className="text-[9px] font-mono text-slate-400 shrink-0">기본 제공</span>}
        {!t.builtin && Object.keys(t.images || {}).length > 0 && (
          <span className="text-[9px] font-mono text-slate-400 shrink-0">이미지 {Object.keys(t.images).length}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 text-[10px] font-extrabold">
        <button type="button" onClick={() => { if (isRoom) setRoomDraft((d) => ({ ...d, vars: { ...t.vars } })); onApplyTemplate(t, isRoom ? 'room' : 'me'); }} className="px-2 py-0.5 bg-[#0047ff] text-white">
          {isRoom ? '방 전체에 적용' : '내 화면에 적용'}
        </button>
        {t.builtin ? (
          <button type="button" onClick={() => saveNew(`${t.name} 복사본`, { vars: t.vars, images: {} })} className="px-2 py-0.5 border border-slate-400 text-slate-700">
            내 템플릿으로 복제 (수정 가능)
          </button>
        ) : (
          <>
            <button type="button" onClick={() => overwrite(t)} className="px-2 py-0.5 border border-slate-400 text-slate-700">지금 디자인으로 덮어쓰기</button>
            <button type="button" onClick={() => rename(t)} className="px-2 py-0.5 border border-slate-400 text-slate-700">이름</button>
            <button type="button" onClick={() => exportTpl(t)} className="px-2 py-0.5 border border-slate-400 text-slate-700">파일로 저장</button>
            <button type="button" onClick={() => remove(t)} className="px-1.5 py-0.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-3 h-3" /></button>
          </>
        )}
      </div>
    </div>
  );
  const slide = ({ k, lb, min, max, step, unit }) => (
    <label key={k} className="flex items-center gap-2 bg-white border border-slate-200 px-2 py-1 col-span-2">
      <span className="text-slate-700 w-24">{lb}</span>
      <input type="range" min={min} max={max} step={step} value={vars[k]} onChange={(e) => setVar(k, Number(e.target.value))} className="flex-1" />
      <span className="font-mono w-12 text-right">{unit === '%' ? `${Math.round(vars[k] * 100)}%` : `${vars[k]}${unit || ''}`}</span>
    </label>
  );

  return (
    <MapFloatingWindow
      embedded={embedded}
      title="UI 디자인 편집"
      icon={<Palette className="w-3.5 h-3.5 text-sky-400" />}
      initialPos={{ x: 360, y: 70 }}
      initialWidth={460}
      onClose={onClose}
    >
      <div className="space-y-2.5">
        <div className="flex items-center gap-1 text-[11px] font-extrabold">
          <span className="text-slate-500 mr-1">적용 범위</span>
          {[['me', '내 화면만'], ...(isGm ? [['room', '방 전체 기본값 (GM)']] : [])].map(([id, lb]) => (
            <button
              key={id}
              type="button"
              onClick={() => setScope(id)}
              className={`px-2 py-1 border ${scope === id ? 'bg-[#0047ff] text-white border-[#0047ff]' : 'bg-white text-slate-600 border-slate-300'}`}
            >
              {lb}
            </button>
          ))}
        </div>
        <div className="text-[10px] text-slate-500 leading-snug">
          {isRoom
            ? '방에 들어온 모두의 기본 디자인이 돼요. 아래 [방 전체에 저장]을 눌러야 반영돼요. 각자 "내 화면만"으로 바꾼 설정이 더 우선이에요.'
            : '이 기기(브라우저)에만 저장되고 바로 적용돼요.'}
        </div>

        {tab === 'color' && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {THEME_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  style={{ background: p.vars.bg, color: p.vars.ac, borderColor: p.vars.ac }}
                  className="px-2 py-1 border-2 text-[10px] font-black"
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
              {[
                ['ac', '강조색 (파랑 띠)'],
                ['btn', '버튼 색'],
                ['slab', '어두운 포인트 색'],
                ['paper', '바탕 종이색'],
                ['bg', '패널 색'],
                ['tx', '글자 색'],
                ['mu', '보조 글자 색'],
                ['ln', '선 · 테두리 색'],
              ].map(([k, lb]) => (
                <label key={k} className="flex items-center gap-2 bg-white border border-slate-200 px-2 py-1">
                  <input type="color" value={vars[k]} onChange={(e) => setVar(k, e.target.value)} className="w-7 h-6" />
                  <span className="text-slate-700">{lb}</span>
                  <span className="ml-auto font-mono text-[10px] text-slate-400">{vars[k]}</span>
                </label>
              ))}
              {slide({ k: 'bgAlpha', lb: '패널 불투명도', min: 0.5, max: 1, step: 0.02, unit: '%' })}
              {slide({ k: 'overlay', lb: '이미지 흐리게', min: 0, max: 0.95, step: 0.05, unit: '%' })}
              <label className="flex items-center gap-2 bg-white border border-slate-200 px-2 py-1 col-span-2">
                <span className="text-slate-700 w-24">글꼴</span>
                <select value={vars.font} onChange={(e) => setVar('font', e.target.value)} className="flex-1 bg-white border border-slate-300 px-1 py-0.5">
                  {Object.entries(THEME_FONTS).map(([id, f]) => (
                    <option key={id} value={id}>{f.label}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {tab === 'image' && (
          <div className="space-y-1.5 max-h-[52vh] overflow-y-auto pr-1">
            <div className="text-[10px] text-slate-500 leading-snug">모든 이미지는 파일로 올려요 (주소 입력 없음). PNG를 올리면 투명 배경이 유지돼요.</div>
            {THEME_IMAGE_AREAS.map(([key, lb, size]) => (
              <div key={key} className="flex items-center gap-2 bg-white border border-slate-200 p-1.5">
                <div className="w-14 h-9 bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                  {images[key] && <img src={images[key]} alt="" className="w-full h-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-extrabold text-slate-800 truncate">{lb}</div>
                  <div className="text-[9px] font-mono text-slate-400">권장 {size}</div>
                </div>
                <label className="px-2 py-1 bg-[#0047ff] text-white text-[10px] font-extrabold cursor-pointer shrink-0">
                  {busyKey === key ? '올리는 중' : images[key] ? '교체' : '업로드'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      setBusyKey(key);
                      await onSetImage(key, f, isRoom ? 'room' : 'me');
                      setBusyKey('');
                    }}
                  />
                </label>
                {images[key] && (
                  <button type="button" onClick={() => onSetImage(key, null, isRoom ? 'room' : 'me')} className="px-1.5 py-1 text-slate-400 hover:text-rose-600 shrink-0" title="지우기">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={onToggleEditMode}
              className={`w-full py-1.5 text-[11px] font-extrabold border ${editMode ? 'bg-[#0047ff] text-white border-[#0047ff]' : 'bg-white text-slate-700 border-slate-300'}`}
            >
              {editMode ? '화면에서 영역 눌러 바꾸기: 켜짐' : '화면에서 영역을 직접 눌러 바꾸기'}
            </button>
          </div>
        )}

        {tab === 'tpl' && (
          <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
            <div className="text-[10px] text-slate-500 leading-snug">
              지금 색·글꼴·이미지 설정을 통째로 저장해 두고, 언제든 불러와 고칠 수 있어요. 불러온 뒤 다른 탭에서 바꾸고 [덮어쓰기]를 누르면 그 템플릿이 갱신돼요.
            </div>
            <div className="flex gap-1">
              <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="템플릿 이름 (예: 1회차 사건 파일)" className="flex-1 min-w-0 border border-slate-300 px-2 py-1 text-[11px]" />
              <button type="button" onClick={() => saveNew(tplName)} className="px-2.5 py-1 bg-[#0047ff] text-white text-[11px] font-extrabold shrink-0">지금 디자인 저장</button>
            </div>
            <div className="flex gap-1 text-[10px] font-extrabold">
              <button type="button" onClick={() => importRef.current?.click()} className="px-2 py-1 border border-slate-400 text-slate-700">파일에서 불러오기</button>
              <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { importTpl(e.target.files?.[0]); e.target.value = ''; }} />
              {tplMsg && <span className="py-1 text-[#0047ff]">{tplMsg}</span>}
            </div>
            <div className="text-[10px] font-black text-slate-500 pt-1">내 템플릿 {templates.length}개</div>
            {templates.length === 0 && <div className="text-[11px] text-slate-400 font-bold py-1">아직 저장한 템플릿이 없어요.</div>}
            {templates.map((t) => tplRow(t))}
            <div className="text-[10px] font-black text-slate-500 pt-1">기본 제공 (수정하려면 복제)</div>
            {builtIns.map((t) => tplRow(t))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
          {isRoom ? (
            <>
              <span className="text-[10px] font-bold text-slate-500 leading-tight">
                바꾸는 즉시 내 화면에 보여요.<br />저장해야 다른 사람에게도 적용돼요.
              </span>
              <button type="button" onClick={() => onSaveRoom(roomDraft.vars)} className="flex-1 py-1.5 bg-[#0047ff] text-white font-black text-[11px]">
                방 전체에 저장
              </button>
            </>
          ) : (
            <button type="button" onClick={onResetPersonal} className="px-3 py-1.5 bg-slate-200 text-slate-700 font-bold text-[11px]">
              내 색 · 글꼴 설정 초기화
            </button>
          )}
        </div>

        {/* 탭: 아래쪽 */}
        <div className="vtt-tabs grid grid-cols-3 bg-[#0a0d14] p-1 font-extrabold text-[11px] -mx-1 -mb-1">
          {[['color', '색 · 글꼴'], ['image', '이미지 업로드'], ['tpl', '템플릿']].map(([id, lb]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`py-1.5 ${tab === id ? 'bg-[#0047ff] text-white' : 'text-slate-300 hover:text-white'}`}>
              {lb}
            </button>
          ))}
        </div>
      </div>
    </MapFloatingWindow>
  );
}

/* ============================================================================
   MAIN APPLICATION COMPONENT
   ============================================================================ */
function AppInner() {
  // Restore persisted session across F5 reload
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const enteredRoomRef = useRef('');
  useEffect(() => {
    const rid = currentUser && currentUser.roomId ? String(currentUser.roomId) + '|' + (currentUser.role || '') : '';
    if (rid && enteredRoomRef.current !== rid) {
      enteredRoomRef.current = rid;
      try {
        window.dispatchEvent(new Event('vtt-enter-room'));
      } catch {
        /* 무시 */
      }
    } else if (!rid) {
      enteredRoomRef.current = '';
    }
  }, [currentUser]);

  const [roomIdInput, setRoomIdInput] = useState(() => {
    if (currentUser?.roomId) return currentUser.roomId;
    try {
      return localStorage.getItem('vtt_last_room') || 'arkham-mansion-01';
    } catch {
      return 'arkham-mansion-01';
    }
  });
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
    '새로운 방'
  );
  const [editingRoomTitle, setEditingRoomTitle] = useState(false);
  const [roomTitleDraft, setRoomTitleDraft] = useState('');
  const [gmPasscode, setGmPasscode] = useState('');
  const deviceIdRef = useRef(getOrCreateDeviceId());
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
  // ★ v5: 시트 창은 발언 캐릭터와 따로 (다른 사람 시트 열람 가능)
  const [sheetCharId, setSheetCharId] = useState(null);
  const [sheetOpenNonce, setSheetOpenNonce] = useState(0);
  const [sheetInitialTab, setSheetInitialTab] = useState('main');
  // ★ v5: 방 전체에 공유되는 스탠딩/토큰 이미지 { charId: { exprId: url } }
  const [sharedStandings, setSharedStandings] = useState({});
  // ★ v5: 코코포리아식 맵 패널
  const [panels, setPanels] = useState([]);
  const [panelManagerOpen, setPanelManagerOpen] = useState(false);
  const [selectedPanelId, setSelectedPanelId] = useState(null);
  // ★ v5: 채팅 표시 개수 제한 (긴 세션 최적화)
  const [chatRenderLimit, setChatRenderLimit] = useState(150);
  const [logExcludeSecret, setLogExcludeSecret] = useState(true);
  const [zoomImageUrl, setZoomImageUrl] = useState('');
  // ★ v7: GM 장면 미리보기 (GM 화면에만)
  const [previewSceneId, setPreviewSceneId] = useState(null);
  const [dialogueCollapsed, setDialogueCollapsed] = useState(false);
  const [exprPickerOpen, setExprPickerOpen] = useState(false);
  const chatTextareaRef = useRef(null);
  const [composerHelpOpen, setComposerHelpOpen] = useState(false);
  // ★ v8: 대사창 스탠딩 크기 (내 화면 설정, 이 기기에 저장) — 0이면 숨김
  const [standingViewScale, setStandingViewScale] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('arkham_vtt_standing_scale_v1'));
      return Number.isFinite(v) ? Math.max(0, Math.min(1.6, v)) : 1;
    } catch {
      return 1;
    }
  });
  const changeStandingViewScale = useCallback((next) => {
    const v = Math.max(0, Math.min(1.6, Math.round(next * 10) / 10));
    setStandingViewScale(v);
    try {
      localStorage.setItem('arkham_vtt_standing_scale_v1', String(v));
    } catch {
      // Ignore
    }
  }, []);
  // ★ v5: 핸드아웃 '전원에게 띄우기' 수신 처리 (구독 콜백에서 최신 상태 사용)
  const receiveHandoutPushRef = useRef(() => {});
  const lastHandoutPushIdRef = useRef(null);

  // Personal Vault (Isolated per user in IndexedDB)
  const [personalStandings, setPersonalStandings] = useState({});
  const [personalAssets, setPersonalAssets] = useState([]);
  const [personalUiTheme, setPersonalUiTheme] = useState({});
  // ★ v9: 방 전체 기본 디자인 (GM 저장) + 디자인 편집 창
  const [roomTheme, setRoomTheme] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('arkham_vtt_last_room_theme_v1') || '{}') || {};
    } catch {
      return {};
    }
  });
  const [designEditorOpen, setDesignEditorOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState('design');
  const [adminWin, setAdminWin] = useState(null);
  const adminWinRef = useRef(null);
  const [adminMode, setAdminMode] = useState(() => {
    try {
      return localStorage.getItem('vtt_admin_mode') === 'float' ? 'float' : 'window';
    } catch {
      return 'window';
    }
  });
  const [startPage, setStartPage] = useState(() => {
    let r = 'arkham-mansion-01';
    try {
      r = localStorage.getItem('vtt_last_room') || r;
    } catch {
      /* 무시 */
    }
    return loadStartPageCache(r);
  });
  const [allowPlayerEdit, setAllowPlayerEdit] = useState(false);
  const [lastErrorText, setLastErrorText] = useState(() => {
    try {
      return localStorage.getItem('vtt_last_error') || '';
    } catch {
      return '';
    }
  });
  const [uiEditMode, setUiEditMode] = useState(false);

  // Docks & Layout State
  const [leftDockOpen, setLeftDockOpen] = useState(true);
  const [leftDockWidth] = useState(288);
  const [rightChatOpen, setRightChatOpen] = useState(true);
  const [topHudOpen, setTopHudOpen] = useState(true);
  const [boardMenu, setBoardMenu] = useState(null);
  const applyCinemaFocusLocalRef = useRef(() => {});
  const playSfxEventResolvedRef = useRef(playSfxEvent);
  const pushHandoutToAllRef = useRef(() => {});
  const [sceneFx, setSceneFx] = useState(null);
  const lastSceneFxIdRef = useRef(null);
  const [spotPopId, setSpotPopId] = useState(null);
  const [spotFlashUntil, setSpotFlashUntil] = useState(0);
  const lastSpotFlashTsRef = useRef(0);
  const playSceneFx = useCallback((fx) => {
    if (!fx) return;
    setSceneFx(fx);
    const ms = Math.max(300, Number(fx.ms) || 1200);
    setTimeout(() => setSceneFx((cur) => (cur && cur.id === fx.id ? null : cur)), ms + 120);
  }, []);
  useEffect(() => {
    if (!spotFlashUntil) return;
    const t = setTimeout(() => setSpotFlashUntil(0), Math.max(0, spotFlashUntil - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [spotFlashUntil]);
  useEffect(() => {
    if (!boardMenu) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setBoardMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [boardMenu]);
  const receiveSceneSwitchRef = useRef(() => {});
  receiveSceneSwitchRef.current = (sceneId, tr) => {
    const fresh =
      tr && tr.id && tr.sceneId === sceneId && Date.now() - Number(tr.ts || 0) < 8000;
    if (fresh && tr.id !== lastSceneFxIdRef.current) {
      lastSceneFxIdRef.current = tr.id;
      playSceneFx(tr);
      setTimeout(() => setActiveSceneId(sceneId), Math.max(300, Number(tr.ms) || 1200) * 0.45);
      return;
    }
    if (fresh && tr.id === lastSceneFxIdRef.current && Date.now() - Number(tr.ts || 0) < (Number(tr.ms) || 1200)) return;
    setActiveSceneId(sceneId);
  };
  const boardPanelFileRef = useRef(null);
  const boardDropPosRef = useRef(null);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [hudExpanded, setHudExpanded] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('arkham_vtt_hud_expanded_v1') || '{}') || {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('arkham_vtt_hud_expanded_v1', JSON.stringify(hudExpanded));
    } catch {
      /* ignore */
    }
  }, [hudExpanded]);
  const [bottomDockOpen, setBottomDockOpen] = useState(true);
  // ★ v9: 하단 툴바가 두 줄로 접혀도 대사창이 그 위에 오도록 높이 측정
  const bottomToolbarRef = useRef(null);
  const [bottomToolbarH, setBottomToolbarH] = useState(38);
  useEffect(() => {
    const el = bottomToolbarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setBottomToolbarH(el.offsetHeight || 38));
    ro.observe(el);
    setBottomToolbarH(el.offsetHeight || 38);
    return () => ro.disconnect();
  }, [bottomDockOpen, currentUser]);
  const [cinemaFocusMode, setCinemaFocusMode] = useState(false);
  const gameThemeEnabled = true; // 밝은 '수사국' 테마 고정 (다크 테마 제거)

  // Board Camera, Tools, Pings
  const [boardZoom, setBoardZoom] = useState(1);
  const [boardPan, setBoardPan] = useState({ x: 0, y: 0 });
  const [activeTool, setActiveTool] = useState('select');
  const [mapPings, setMapPings] = useState([]);
  const [selectedTokenId, setSelectedTokenId] = useState(null);
  const [draggingTokenId, setDraggingTokenId] = useState(null);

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

  useEffect(() => {
    if (!handoutEditorOpen || !smartEditorRef.current) return;
    smartEditorRef.current.innerHTML = sanitizeHtmlSafe(hoContentHtmlDraft || '');
  }, [handoutEditorOpen, hoContentHtmlDraft]);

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
    charName: '시스템',
    color: '#0047ff',
    expression: 'normal',
    showStanding: true,
      text: '세션 방에오신 것을 환영합니다.',
  });
  const [cutinPresets, setCutinPresets] = useState(INITIAL_CUTIN_PRESETS);
  const [cutinWindowOpen, setCutinWindowOpen] = useState(false);
  const [activeCutinBanner, setActiveCutinBanner] = useState(null);
  const cutinBannerTimerRef = useRef(null);
  const [newCutinTitle, setNewCutinTitle] = useState('');
  const [newCutinSub, setNewCutinSub] = useState('');
  const [newCutinKeyword, setNewCutinKeyword] = useState('');
  const [newCutinLayout, setNewCutinLayout] = useState('banner');
  const [newCutinColor, setNewCutinColor] = useState('#0047ff');
  const [newCutinImg, setNewCutinImg] = useState('');

  // 3D Polyhedral Dice Banner
    const [diceRollBanner, setDiceRollBanner] = useState(null);
    const [diceSettled, setDiceSettled] = useState(false);
    const diceBannerTimerRef = useRef(null);
    const diceFallbackTimerRef = useRef(null);

    const triggerDiceRollOverlay = useCallback((bannerObj) => {
        setDiceSettled(false);
        setDiceRollBanner(bannerObj);
        if (diceFallbackTimerRef.current) clearTimeout(diceFallbackTimerRef.current);
        // 3D 로드 실패/지연 시에도 5초 뒤에는 반드시 결과 공개
        diceFallbackTimerRef.current = setTimeout(() => setDiceSettled(true), 5000);
        if (diceBannerTimerRef.current) clearTimeout(diceBannerTimerRef.current);
        diceBannerTimerRef.current = setTimeout(() => {
            setDiceRollBanner(null);
            setDiceSettled(false);
        }, 6500);
    }, []);

  // Star Rail Style Turn Tracker State (Preserved)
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
  const [vpSize, setVpSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1600,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  useEffect(() => {
    const on = () => setVpSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const [scenarioWindowOpen, setScenarioWindowOpen] = useState(false);
  const [scenarioTab, setScenarioTab] = useState('stream');
  const [scenarioText, setScenarioText] = useState(SCENARIO_SAMPLE);
  const [scenarioEditMode, setScenarioEditMode] = useState(false);
  const [pdfImport, setPdfImport] = useState(null);
  const [pdfBusy, setPdfBusy] = useState('');
  const [scenarioPos, setScenarioPos] = useState(0);
  const [scenarioSpeakerMode, setScenarioSpeakerMode] = useState('narration');
  const [streamIntervalSec, setStreamIntervalSec] = useState(4);
  const [streamStatus, setStreamStatus] = useState('idle');
  const [scenarioProgressPublic, setScenarioProgressPublic] = useState(true);
  const [scenarioProgressView, setScenarioProgressView] = useState(null);
  const [sfxLibrary, setSfxLibrary] = useState({ list: [], hiddenBuiltins: [] });
  const [newSfxLabel, setNewSfxLabel] = useState('');
  const [newSfxUrl, setNewSfxUrl] = useState('');
  const scenarioEditorRef = useRef(null);
  const scenarioLoadedRef = useRef('');
  const sfxLibraryRef = useRef(sfxLibrary);
  sfxLibraryRef.current = sfxLibrary;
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
  const [resetMode, setResetMode] = useState('chat');
  /* ★ v20: 팔레트 그룹 탭 + 입력 중 자동완성 */
  const [palGroup, setPalGroup] = useState(0);
  const [palOpacity, setPalOpacity] = useState(() => {
    try {
      const v = Number(localStorage.getItem('vtt_pal_opacity'));
      return v >= 30 && v <= 100 ? v : 70;
    } catch {
      return 70;
    }
  });
  const [sugIdx, setSugIdx] = useState(0);
  const [sugDismiss, setSugDismiss] = useState('');
  const [sugOn, setSugOn] = useState(() => {
    try {
      return localStorage.getItem('vtt_palette_suggest') !== 'off';
    } catch {
      return true;
    }
  });

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3400);
  }, []);

  // ★ v7: 이미지 저장 (Storage 우선, 안 되면 문서 안에)
  const storageFallbackWarnedRef = useRef(false);
  const storeImage = useCallback(
    async (file, kind, inlineOpts, maxEdge) => {
      const res = await storeImageFile(file, {
        roomId,
        kind,
        inlineOpts,
        maxEdge,
      });
      if (res.where === 'inline' && storage && storageUnavailableReason && !storageFallbackWarnedRef.current) {
        storageFallbackWarnedRef.current = true;
        showToast(`⚠️ ${storageUnavailableReason}. 이번 이미지는 예전 방식(압축 저장)으로 넣었어요.`);
      }
      return res.url;
    },
    [roomId, showToast]
  );

  // Common Firestore Error Handler
  const handleFirestoreWriteError = useCallback(
    (err, contextLabel = '동기화') => {
      const msg =
        err?.code === 'permission-denied'
          ? 'Firestore 보안 규칙 권한이 필요합니다.'
          : err?.message || `${contextLabel} 쓰기 오류`;
      setFirestoreSyncStatus('error');
      setFirestoreErrorMsg(msg);
      showToast(`⚠️ ${contextLabel} 실패: ${msg}`);
    },
    [showToast]
  );

  // Load Personal Vault & Preload 3D Dice Engines on Mount
  useEffect(() => {
    loadThreeJs();
    loadCannonJs();
    (async () => {
      const savedStandings = await idbGet('personalStandings');
      if (savedStandings) setPersonalStandings(savedStandings);
      const savedTheme = await idbGet('personalUiTheme');
      if (savedTheme) setPersonalUiTheme(savedTheme);
      const savedAssets = await idbGet('personalAssetLibrary');
      if (Array.isArray(savedAssets)) setPersonalAssets(savedAssets);
    })();
  }, []);

  // Load Specific Room Cache from IndexedDB When Entering a Room
    const roomCacheLoadedRef = useRef('');
    const serverSnapshotReceivedRef = useRef(false);

    // 1) 로컬 IndexedDB 캐시 로드 (db 유무와 무관하게 실행, 서버 스냅샷이 이미 왔으면 덮어쓰지 않음)
    useEffect(() => {
        if (!currentUser || !roomId) return;
        let cancelled = false;
        serverSnapshotReceivedRef.current = false;
        (async () => {
            const cached = await idbGet(`room_cache_v4_${roomId}`);
            if (cancelled) return;
            if (cached && !serverSnapshotReceivedRef.current) {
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
                if (Array.isArray(cached.panels)) setPanels(cached.panels);
                if (cached.sharedStandings) setSharedStandings(cached.sharedStandings);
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
        panels,
        sharedStandings,
      });
    }, 1200);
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
    panels,
    sharedStandings,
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
        } else if (type === 'UPSERT_PANEL') {
          setPanels((prev) => upsertById(prev, payload));
        } else if (type === 'DELETE_PANEL') {
          setPanels((prev) => prev.filter((p) => p.id !== payload.id));
        } else if (type === 'UPSERT_STANDING') {
          setSharedStandings((prev) => applyStandingDoc(prev, payload, false));
        } else if (type === 'DELETE_STANDING') {
          setSharedStandings((prev) => applyStandingDoc(prev, payload, true));
        } else if (type === 'META_PATCH') {
          if (payload.handoutPush) receiveHandoutPushRef.current(payload.handoutPush);
          if (payload.roomTheme) setRoomTheme(payload.roomTheme);
                    if (payload.loggedInSeats) {
            setLoggedInSeats((prev) => ({ ...prev, ...payload.loggedInSeats }));
          }
          if (payload.roomTitle) setRoomTitle(payload.roomTitle);
          if (payload.gmOwnerUid) setGmOwnerUid(payload.gmOwnerUid);
          if (
            payload.cinemaFocusMode !== undefined &&
            payload.cinemaFocusTs &&
            payload.cinemaFocusTs > lastCinemaFocusTsRef.current
          ) {
            lastCinemaFocusTsRef.current = payload.cinemaFocusTs;
            applyCinemaFocusLocalRef.current(
              Boolean(payload.cinemaFocusMode),
              payload.cinemaFocusChat === 'close'
            );
          }
          if (payload.activeSceneId)
            receiveSceneSwitchRef.current(payload.activeSceneId, payload.sceneTransition);
          if (payload.spotFlashTs && payload.spotFlashTs > lastSpotFlashTsRef.current) {
            lastSpotFlashTsRef.current = payload.spotFlashTs;
            if (Date.now() - payload.spotFlashTs < 8000) setSpotFlashUntil(Date.now() + 3600);
          }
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
            playSfxEventResolvedRef.current(payload.sfxEvent);
          }
          if (payload.sfxLibrary) setSfxLibrary(payload.sfxLibrary);
          if (payload.scenarioProgress !== undefined) setScenarioProgressView(payload.scenarioProgress);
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
                triggerDiceRollOverlay(payload.diceRollBanner);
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

    // Firestore 공통 안전 쓰기 (900KB 용량 가드 + 오류 토스트)
    const safeWrite = useCallback(
        (subCollection, docId, dataObj, label, broadcastType, targetRoomId = roomId) => {
            try {
                if (JSON.stringify(dataObj).length > 900_000) {
                    showToast(
                        `⚠️ ${label} 용량이 900KB를 초과해 저장을 차단했습니다. 이미지 크기를 줄여 주세요.`
                    );
                    return false;
                }
            } catch {
                return false;
            }
            if (broadcastType) broadcastEvent(broadcastType, dataObj);
            if (!db || !targetRoomId) return true;
            setDoc(
                doc(
                    db,
                    'artifacts',
                    APP_NAMESPACE,
                    'public',
                    'data',
                    `room_${targetRoomId}_${subCollection}`,
                    docId
                ),
                dataObj,
                { merge: true }
            ).catch((err) => handleFirestoreWriteError(err, label));
            return true;
        },
        [roomId, broadcastEvent, handleFirestoreWriteError, showToast]
    );

    // ★ v5: 연속 입력(시트 타이핑, 슬라이더, 토큰 드래그)은 같은 문서 쓰기를 묶어서 한 번만 저장
    const pendingWritesRef = useRef({});
    const debouncedWrite = useCallback(
        (subCollection, docId, dataObj, label, broadcastType, delay = 300) => {
            if (broadcastType) broadcastEvent(broadcastType, dataObj);
            const key = `${subCollection}/${docId}`;
            const prev = pendingWritesRef.current[key];
            if (prev) clearTimeout(prev.timer);
            const run = () => {
                delete pendingWritesRef.current[key];
                safeWrite(subCollection, docId, dataObj, label, null);
            };
            pendingWritesRef.current[key] = { timer: setTimeout(run, delay), run };
            return true;
        },
        [broadcastEvent, safeWrite]
    );
    useEffect(() => {
        const flushAll = () => {
            Object.values(pendingWritesRef.current).forEach((p) => {
                clearTimeout(p.timer);
                p.run();
            });
        };
        window.addEventListener('pagehide', flushAll);
        return () => {
            window.removeEventListener('pagehide', flushAll);
            flushAll();
        };
    }, [roomId]);

    const syncCharacterDoc = useCallback(
        (charObj, immediate = false) =>
            immediate
                ? safeWrite('chars', charObj.id, charObj, '캐릭터', 'UPSERT_CHAR')
                : debouncedWrite('chars', charObj.id, charObj, '캐릭터', 'UPSERT_CHAR', 300),
        [safeWrite, debouncedWrite]
    );
    const syncPanelDoc = useCallback(
        (panelObj) => debouncedWrite('panels', panelObj.id, panelObj, '패널', 'UPSERT_PANEL', 250),
        [debouncedWrite]
    );
    const syncStandingDoc = useCallback(
        (standingObj) =>
            safeWrite('standings', standingObj.id, standingObj, '스탠딩 이미지', 'UPSERT_STANDING'),
        [safeWrite]
    );
    const syncMessageDoc = useCallback(
        (msgObj) =>
            safeWrite('msgs', msgObj.id, msgObj.seq == null ? { ...msgObj, seq: Date.now() } : msgObj, '채팅', 'UPSERT_MSG'),
        [safeWrite]
    );
    const syncHandoutDoc = useCallback(
        (hoObj) => safeWrite('hos', hoObj.id, hoObj, '단서', 'UPSERT_HO'),
        [safeWrite]
    );
    const syncSceneDoc = useCallback(
        (scObj) => safeWrite('scenes', scObj.id, scObj, '장면', 'UPSERT_SCENE'),
        [safeWrite]
    );
    const syncMetaDoc = useCallback(
        (docName, patchObj, targetRoomId) =>
            safeWrite('meta', docName, patchObj, '세션 상태', 'META_PATCH', targetRoomId),
        [safeWrite]
    );

    // 홈페이지 편집 창과 연결 (GM 여부 / 공유 저장 함수)
    useEffect(() => {
        SiteEditorBridge.set({
            isGm,
            canPublish: Boolean(db && roomId && currentUser),
            publish: (json) => syncMetaDoc('uitheme', { uiThemeJson: json }),
            canUse: isGm || allowPlayerEdit,
            launcher: !isGm && allowPlayerEdit, // GM은 관리자 창에서 열고, 허용된 플레이어만 '편집' 버튼이 보임
            ...(currentUser ? {} : { roomThemeJson: '' }), // 로그아웃하면 공유 꾸밈도 비움
        });
    }, [isGm, allowPlayerEdit, roomId, currentUser, syncMetaDoc]);

    // ★ v6: 관리자 콘솔을 별도 브라우저 창(또는 창 안)으로 열기
    const openAdmin = (tab, forceMode) => {
        const mode = forceMode || adminMode;
        if (tab) setAdminTab(tab);
        let w = null;
        if (mode === 'window') {
            try {
                const left = Math.max(0, (window.screenX || 0) + 80);
                w = window.open(
                    '',
                    'vtt_admin_console',
                    `popup=yes,width=860,height=900,left=${left},top=60,resizable=yes,scrollbars=yes`
                );
            } catch {
                w = null;
            }
            if (!w) showToast('새 창이 차단됐어요. 주소창의 팝업 허용을 켜면 새 창으로 열려요. 지금은 창 안에서 열게요.');
        }
        adminWinRef.current = w;
        setAdminWin(w);
        setAdminOpen(true);
        try {
            w && w.focus();
        } catch {
            /* 무시 */
        }
    };
    const closeAdmin = () => {
        const w = adminWinRef.current;
        adminWinRef.current = null;
        setAdminWin(null);
        setAdminOpen(false);
        try {
            if (w && !w.closed) w.close();
        } catch {
            /* 무시 */
        }
    };
    const toggleAdminMode = () => {
        const next = adminMode === 'window' ? 'float' : 'window';
        setAdminMode(next);
        try {
            localStorage.setItem('vtt_admin_mode', next);
        } catch {
            /* 무시 */
        }
        const old = adminWinRef.current;
        adminWinRef.current = null;
        try {
            if (old && !old.closed) old.close();
        } catch {
            /* 무시 */
        }
        openAdmin(undefined, next);
    };
    useEffect(() => {
        if (!isGm && adminOpen) closeAdmin();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isGm]);
    useEffect(
        () => () => {
            try {
                if (adminWinRef.current && !adminWinRef.current.closed) adminWinRef.current.close();
            } catch {
                /* 무시 */
            }
        },
        []
    );

    // ★ v6: 로그인 전 시작 페이지 불러오기 (방 코드를 입력하면 그 방의 꾸밈이 보임)
    useEffect(() => {
        if (currentUser) return undefined;
        const room = (roomIdInput || '').trim() || 'arkham-mansion-01';
        setStartPage(loadStartPageCache(room));
        if (!db || !firebaseUser) return undefined;
        let dead = false;
        const t = setTimeout(async () => {
            try {
                const snap = await getDoc(
                    doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${room}_meta`, 'startpage')
                );
                if (dead || !snap.exists()) return;
                const sp = parseStartPage(snap.data()?.startPageJson);
                if (sp) {
                    setStartPage(sp);
                    saveStartPageCache(room, sp);
                }
            } catch {
                /* 오프라인 등은 캐시로 충분 */
            }
        }, 450);
        return () => {
            dead = true;
            clearTimeout(t);
        };
    }, [currentUser, roomIdInput, firebaseUser]);

    // GM이 다른 경로로 UI 디자인 창을 열려 하면 관리자 창의 '디자인' 탭으로 안내
    useEffect(() => {
        if (isGm && designEditorOpen) {
            setDesignEditorOpen(false);
            setAdminTab('design');
            setAdminOpen(true);
        }
    }, [isGm, designEditorOpen]);


    // Firestore Real-Time Listeners (Immediate Room Sync Across All Browsers)
    useEffect(() => {
        if (!db || !currentUser || !roomId) {
            if (!hasFirebaseConfig) setFirestoreSyncStatus('local');
            return;
        }
        if (auth && !firebaseUser) {
            setFirestoreSyncStatus('connecting');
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
        serverSnapshotReceivedRef.current = true; // ★ 이 줄 추가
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
      query(baseCol('msgs'), orderBy('seq'), limitToLast(300)),
        (snap) => {
        serverSnapshotReceivedRef.current = true;
        setFirestoreSyncStatus('connected');
        setFirestoreErrorMsg('');
        const me = currentUserRef.current;
        const amGm = me?.role === 'gm';
        let hasBrandNewForeignMsg = false;
        // ★ v5: 변경분을 모아서 setState 한 번으로 반영 (첫 로딩 시 수백 번 재렌더 방지)
        const removedIds = new Set();
        const upserts = new Map();
        // 최근 300개 창 밖으로 밀려난 오래된 메시지는 화면에 그대로 둔다 (진짜 삭제만 반영)
        let windowMinSeq = Infinity;
        snap.docs.forEach((d) => {
          const q = Number(d.data().seq) || 0;
          if (q < windowMinSeq) windowMinSeq = q;
        });
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') {
            const oldSeq = Number(ch.doc.data().seq) || 0;
            if (oldSeq && oldSeq < windowMinSeq) return;
            removedIds.add(ch.doc.id);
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
          upserts.set(ch.doc.id, data);
        });
        if (removedIds.size || upserts.size) {
          setMessages((prev) => {
            let changedOrder = false;
            const next = [];
            const seen = new Set();
            prev.forEach((m) => {
              if (removedIds.has(m.id)) return;
              seen.add(m.id);
              next.push(upserts.has(m.id) ? upserts.get(m.id) : m);
            });
            upserts.forEach((data, id) => {
              if (!seen.has(id)) {
                next.push(data);
                changedOrder = true;
              }
            });
            if (changedOrder) next.sort((a, b) => (a.seq || 0) - (b.seq || 0));
            return next;
          });
        }

        if (hasBrandNewForeignMsg && chatSoundEnabledRef.current) {
          playChatNotificationChime();
        }
      },
      () => {}
    );

    const unsubHos = onSnapshot(
      baseCol('hos'),
        (snap) => {
        serverSnapshotReceivedRef.current = true;
        const changes = snap.docChanges();
        if (!changes.length) return;
        setHandouts((prev) => {
          let next = prev;
          changes.forEach((ch) => {
            if (ch.type === 'removed') {
              next = next.filter((h) => h.id !== ch.doc.id);
            } else {
              const data = ch.doc.data();
              const idx = next.findIndex((h) => h.id === ch.doc.id);
              if (idx >= 0) {
                next = [...next];
                next[idx] = data;
              } else {
                next = [...next, data];
              }
            }
          });
          return next;
        });
      },
      () => {}
    );

    const unsubScenes = onSnapshot(
      baseCol('scenes'),
        (snap) => {
        serverSnapshotReceivedRef.current = true;
        const changes = snap.docChanges();
        if (!changes.length) return;
        setScenes((prev) => {
          let next = prev;
          changes.forEach((ch) => {
            if (ch.type === 'removed') {
              next = next.filter((sc) => sc.id !== ch.doc.id);
            } else {
              const data = ch.doc.data();
              const idx = next.findIndex((sc) => sc.id === ch.doc.id);
              if (idx >= 0) {
                next = [...next];
                next[idx] = data;
              } else {
                next = [...next, data];
              }
            }
          });
          return next;
        });
      },
      () => {}
    );

    // ★ v5: 맵 패널 (코코포리아식 스크린/마커)
    const unsubPanels = onSnapshot(
      baseCol('panels'),
      (snap) => {
        const changes = snap.docChanges();
        if (!changes.length) return;
        setPanels((prev) => {
          let next = prev;
          changes.forEach((ch) => {
            if (ch.type === 'removed') next = next.filter((p) => p.id !== ch.doc.id);
            else next = upsertById(next, { ...ch.doc.data(), id: ch.doc.id });
          });
          return next;
        });
      },
      () => {}
    );

    // ★ v5: 방 전체 공유 스탠딩 · 토큰 이미지
    const unsubStandings = onSnapshot(
      baseCol('standings'),
      (snap) => {
        const changes = snap.docChanges();
        if (!changes.length) return;
        setSharedStandings((prev) => {
          let next = prev;
          changes.forEach((ch) => {
            next = applyStandingDoc(
              next,
              { ...ch.doc.data(), id: ch.doc.id },
              ch.type === 'removed'
            );
          });
          return next;
        });
      },
      () => {}
    );

    const unsubMeta = onSnapshot(
      baseCol('meta'),
        (snap) => {
        serverSnapshotReceivedRef.current = true;
        const me = currentUserRef.current;
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') return;
          const docId = ch.doc.id;
          const data = ch.doc.data();

          if (docId === 'seats' && data.loggedInSeats) {
            setLoggedInSeats(data.loggedInSeats);
          }
          if (docId === 'stage') {
            if (data.activeSceneId)
              receiveSceneSwitchRef.current(data.activeSceneId, data.sceneTransition);
            if (data.spotFlashTs && data.spotFlashTs > lastSpotFlashTsRef.current) {
              lastSpotFlashTsRef.current = data.spotFlashTs;
              if (Date.now() - data.spotFlashTs < 8000) setSpotFlashUntil(Date.now() + 3600);
            }
            if (data.roundCount !== undefined) setRoundCount(data.roundCount);
            if (data.channels) setChannels(data.channels);
            if (data.gmPasscodeHash) setGmPasscode(data.gmPasscodeHash);
            else if (data.gmPasscode) setGmPasscode(data.gmPasscode);
            if (data.gmOwnerUid) setGmOwnerUid(data.gmOwnerUid);
            if (data.roomTitle) setRoomTitle(data.roomTitle);
            if (
              data.cinemaFocusMode !== undefined &&
              data.cinemaFocusTs &&
              data.cinemaFocusTs > lastCinemaFocusTsRef.current
            ) {
              lastCinemaFocusTsRef.current = data.cinemaFocusTs;
              applyCinemaFocusLocalRef.current(
                Boolean(data.cinemaFocusMode),
                data.cinemaFocusChat === 'close'
              );
            }
          }
          if (docId === 'theme' && data.roomTheme) {
            setRoomTheme(data.roomTheme);
          }
          if (docId === 'handout_push' && data.handoutPush) {
            receiveHandoutPushRef.current(data.handoutPush);
          }
          if (docId === 'sfx' && data.sfxLibrary) {
            setSfxLibrary(data.sfxLibrary);
          }
          if (docId === 'stage' && data.scenarioProgress !== undefined) {
            setScenarioProgressView(data.scenarioProgress);
          }
          if (docId === 'startpage') {
            const sp = parseStartPage(data.startPageJson);
            if (sp) {
              setStartPage(sp);
              saveStartPageCache(roomId, sp);
            }
          }
          if (docId === 'uitheme') {
            setAllowPlayerEdit(Boolean(data.allowPlayerEdit));
            SiteEditorBridge.set({ roomThemeJson: data.uiThemeJson || '' });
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
                triggerDiceRollOverlay(data.diceRollBanner);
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
              playSfxEventResolvedRef.current(data.sfxEvent);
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
      unsubPanels();
      unsubStandings();
    };
 }, [currentUser, firebaseUser, roomId, syncRetryTick]);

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
    (sfxKey, extra = null) => {
      const ev = {
        id: `sfx-${Date.now()}-${Math.random()}`,
        sfxKey,
        ts: Date.now(),
        ...(extra?.url && !String(extra.url).startsWith('data:') ? { url: extra.url, volume: extra.volume ?? 0.8 } : {}),
      };
      lastPlayedSfxIdRef.current = ev.id;
      if (extra?.url) playSfxUrl(extra.url, extra.volume);
      else playSfxEvent(ev);
      // 문서 안에 넣은 작은 소리 파일은 주소가 길어서 id만 보내고, 받는 쪽이 목록에서 찾음
      syncMetaDoc('bgm', { sfxEvent: ev });
    },
    [syncMetaDoc]
  );

  /* ---- ★ v10: 효과음 목록 (기본 + 직접 넣은 소리) ---- */
  const allSfx = useMemo(() => {
    const hidden = new Set(sfxLibrary.hiddenBuiltins || []);
    const builtins = SCENARIO_SFX_LIST.filter((x) => !hidden.has(x.id)).map((x) => ({ ...x, builtin: true }));
    return [...builtins, ...(sfxLibrary.list || [])];
  }, [sfxLibrary]);
  const allSfxRef = useRef(allSfx);
  allSfxRef.current = allSfx;
  playSfxEventResolvedRef.current = (ev) => {
    if (ev && !ev.url && ev.sfxKey && ev.sfxKey !== '__stop') {
      const item = (sfxLibraryRef.current.list || []).find((x) => x.id === ev.sfxKey);
      if (item) return playSfxUrl(item.url, item.volume);
    }
    playSfxEvent(ev);
  };
  const playSfxItem = useCallback(
    (item) => {
      if (!item) return;
      if (item.builtin) triggerSyncedSfx(item.id);
      else triggerSyncedSfx(item.id, { url: item.url, volume: item.volume });
    },
    [triggerSyncedSfx]
  );
  const saveSfxLibrary = useCallback(
    (next) => {
      setSfxLibrary(next);
      syncMetaDoc('sfx', { sfxLibrary: next });
    },
    [syncMetaDoc]
  );

  // Switch Scene + Optional Scene-Linked Auto BGM
  const switchActiveScene = useCallback(
    (targetSceneId) => {
      const targetSc = scenes.find((s) => s.id === targetSceneId);
      if (!targetSc) return;
      setPreviewSceneId(null);
      // ★ v10: 장면 전환 연출 (모두의 화면에서 같이)
      const trType = targetSc.transition?.type || 'none';
      const tr =
        trType !== 'none'
          ? {
              id: `stx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: trType,
              ms: Math.max(300, Math.min(4000, Number(targetSc.transition?.ms) || 1200)),
              showTitle: Boolean(targetSc.transition?.showTitle),
              sceneName: targetSc.name,
              sceneId: targetSc.id,
              ts: Date.now(),
            }
          : null;
      if (tr) {
        lastSceneFxIdRef.current = tr.id;
        playSceneFx(tr);
        setTimeout(() => setActiveSceneId(targetSc.id), tr.ms * 0.45);
      } else {
        setActiveSceneId(targetSc.id);
      }
      syncMetaDoc('stage', { activeSceneId: targetSc.id, sceneTransition: tr });
      // ★ v7 장면 묶음: 저장된 말 배치 적용
      if (targetSc.layout && typeof targetSc.layout === 'object') {
        const changed = [];
        setCharacters((prev) => {
          const next = { ...prev };
          Object.entries(targetSc.layout).forEach(([cid, pos]) => {
            if (!next[cid] || !pos) return;
            const upd = {
              ...next[cid],
              x: Number(pos.x) || next[cid].x,
              y: Number(pos.y) || next[cid].y,
              hideToken: Boolean(pos.hideToken),
            };
            next[cid] = upd;
            changed.push(upd);
          });
          return next;
        });
        setTimeout(() => changed.forEach((c) => syncCharacterDoc(c, true)), 0);
      }
      const linkedTrackId =
        targetSc.bgmTrackId || (autoSceneBgm ? sceneBgmMap[targetSc.id] : '');
      if (linkedTrackId) {
        const mappedTrack = bgmPlaylist.find(
          (t) => t.id === linkedTrackId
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
      syncCharacterDoc,
      showToast,
      playSceneFx,
    ]
  );

  // Execute Chat Message or CoC 7e Dice / Macro Command
  const executeChatOrCommand = useCallback(
    (rawText, options = {}) => {
      const cleanText = String(rawText || '').trim();
      if (!cleanText) return;

      // /system 문구 : 코코포리아식 시스템 메시지 (캐릭터 없이, 가운데 회색 글자로 표시)
      const sysMatch = cleanText.match(/^\/(?:system|시스템)\s+([\s\S]+)$/i);
      if (sysMatch) {
        const sysText = sysMatch[1].trim();
        if (!sysText) return;
        const curCh = channels.find((c) => c.id === activeChannelId);
        const sysAllowed =
          curCh && !curCh.allowedSeats.includes('all') ? curCh.allowedSeats : null;
        const sysId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        seenMessageIdsRef.current.add(sysId);
        const sysMsg = {
          id: sysId,
          seq: Date.now(),
          channelId: activeChannelId,
          senderId: 'system',
          senderName: '시스템',
          senderColor: '#64748b',
          authorUserId: currentUser?.id,
          authorUid: auth?.currentUser?.uid || '',
          isSystem: true,
          text: sysText,
          time: new Date().toTimeString().slice(0, 5),
          isSecret: false,
          allowedSeats: sysAllowed,
        };
        setMessages((prev) => [...prev, sysMsg]);
        if (!options.localOnly) syncMessageDoc(sysMsg);
        return;
      }

      const isNarration = Boolean(options.isNarration);
      const speaker = isNarration
        ? {
            id: 'char-gm',
            name: '나레이션',
            color: '#0047ff',
            expression: 'normal',
            showCutinStanding: false,
          }
        : (options.speakerId && characters[options.speakerId]) ||
          characters[activeCharId] ||
          Object.values(characters)[0];

      const evalRes = parseAndRollChatCommand(cleanText, speaker, {
        forceRoll: options.forceRoll,
      });
      const shareOut = !options.localOnly;
      const currentCh = channels.find((c) => c.id === activeChannelId);
      const allowedSeats =
        currentCh && !currentCh.allowedSeats.includes('all')
          ? currentCh.allowedSeats
          : null;
      const isSecretRoll = Boolean(evalRes.isDice && secretDiceMode);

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
        // ★ v5: :HP-1d3 같은 리소스 명령 반영 (+ v7 성장 판정 결과)
        if (evalRes.resourcePatch || evalRes.skillsPatch) {
          const { key, value, delta } = evalRes.resourcePatch || {};
          const base = characters[speaker.id];
          const patch = key ? { [key]: value } : {};
          if (evalRes.skillsPatch) patch.skills = evalRes.skillsPatch;
          if (
            key === 'hp' &&
            delta < 0 &&
            -delta >= Math.floor((Number(base.maxHp) || 10) / 2)
          ) {
            patch.majorWound = true;
          }
          const updatedChar = { ...base, ...patch };
          setCharacters((prev) => ({ ...prev, [speaker.id]: updatedChar }));
          syncCharacterDoc(updatedChar, true);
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
        senderColor: speaker?.color || '#0047ff',
        authorUserId: currentUser?.id,
        authorUid: auth?.currentUser?.uid || '',
        expression: speaker?.expression || 'normal',
        text: options.localOnly ? `[연출 테스트 · 나만 보기] ${cleanText}` : cleanText,
        time: nowStr,
        isSecret: isSecretRoll,
        allowedSeats: isSecretRoll ? ['gm', userRole] : allowedSeats,
          ...(evalRes.diceResult ? { diceResult: evalRes.diceResult } : {}),
      };

 setMessages((prev) => [...prev, msgObj]);
      if (shareOut) syncMessageDoc(msgObj);

      if (evalRes.isDice) {
        const bannerObj = {
          id: `dice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          msgId, // ★ 채팅창의 어떤 메시지(m.id)가 구르는 중인지 연결하기 위한 ID
          ts: Date.now(),
          senderName: speaker?.name || '탐사자',
          color: speaker?.color || '#0047ff',
          ...evalRes.diceResult,
        };
        lastDiceIdRef.current = bannerObj.id;
        triggerDiceRollOverlay(bannerObj);
        if (!isSecretRoll && !allowedSeats) {
          if (shareOut) syncMetaDoc('dice', { diceRollBanner: bannerObj });
        }
      } else if (
          !evalRes.isDice &&
          !evalRes.diceResult &&
          !allowedSeats &&
          activeChannelId === 'main'
      ) {
        const cutinPayload = {
          id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          charId: speaker?.id || 'char-gm',
          charName: speaker?.name || '키퍼 (GM)',
          color: speaker?.color || '#0047ff',
          expression: speaker?.expression || 'normal',
          showStanding: speaker?.showCutinStanding !== false,
          text: cleanText,
        };
        lastSyncedCutinIdRef.current = cutinPayload.id;
        setSpeakerCutin(cutinPayload);
        syncMetaDoc('cutin', { speakerCutin: cutinPayload });
      }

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
            // ★ v7: 굴린 캐릭터의 스탠딩을 컷인에 함께 띄움
            ...(matchedPreset.withStanding !== false && speaker?.id
              ? {
                  charId: speaker.id,
                  charName: speaker.name || '',
                  expression: speaker.expression || 'normal',
                  rollTotal: evalRes.diceResult?.total ?? '',
                }
              : {}),
          };
          lastCutinBannerIdRef.current = bannerPayload.triggerId;
          setActiveCutinBanner(bannerPayload);
          if (shareOut) syncMetaDoc('cutin', { cutinBanner: bannerPayload });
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

  // ★ v10: 시나리오 자동 진행 (현재 줄부터 장 끝 또는 [멈춤]까지)
  const runScenarioRowRef = useRef(() => ({}));
  const [scenarioBranch, setScenarioBranch] = useState(null);
  const scenarioParsed = useMemo(() => parseScenarioScript(scenarioText), [scenarioText]);
  const scenarioNextIdx = useMemo(() => {
    /* 서브 장은 분기·이동으로 들어갔을 때만 진행하고, 그냥 이어 갈 때는 건너뛰어요 */
    const ch = scenarioParsed.chapters;
    const subOf = (i) => {
      const k = scenarioChapterAt(ch, i);
      return k >= 0 && ch[k].sub ? k : -1;
    };
    const startSub = subOf(scenarioPos);
    return scenarioParsed.sendable.find((i) => {
      if (i < scenarioPos) return false;
      const sk = subOf(i);
      return sk < 0 || sk === startSub;
    });
  }, [scenarioParsed, scenarioPos]);
  const autoChapterRef = useRef(-1);
  useEffect(() => {
    if (streamStatus !== 'running') return;
    const idx = scenarioNextIdx;
    if (idx === undefined) {
      setStreamStatus('idle');
      showToast('시나리오 끝까지 보냈어요.');
      return;
    }
    const ch = scenarioChapterAt(scenarioParsed.chapters, idx);
    if (autoChapterRef.current !== -2 && ch !== autoChapterRef.current) {
      setStreamStatus('idle');
      setScenarioPos(idx);
      showToast('이번 장이 끝나서 자동 진행을 멈췄어요. 다음 장은 ▶로 이어가요.');
      return;
    }
    const row = scenarioParsed.rows[idx];
    const delay = row.kind === 'directive' ? 500 : Math.max(1, streamIntervalSec) * 1000;
    const timer = setTimeout(() => {
      const res = runScenarioRowRef.current(row) || {};
      setScenarioPos(res.jump !== undefined ? res.jump : idx + 1);
      if (res.pause) {
        setStreamStatus('paused');
        showToast(res.branch ? '플레이어의 선택을 기다려요. 시나리오 창에서 고른 쪽으로 진행해요.' : '[멈춤]에서 자동 진행을 쉬어요. ▶ 이어서 진행으로 계속해요.');
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [streamStatus, scenarioNextIdx, scenarioParsed, streamIntervalSec, showToast]);

  // ★ v10: 연출 집중 — 채팅까지 닫을지 고를 수 있게
  const [focusCloseChat, setFocusCloseChat] = useState(() => {
    try {
      return localStorage.getItem('arkham_vtt_focus_chat_v1') === 'close';
    } catch {
      return false;
    }
  });
  const [focusMenuOpen, setFocusMenuOpen] = useState(false);
  // ★ v8: 연출 집중 때 유튜브 영상을 스테이지 영역에 고정 재생 (채팅이 열려 있으면 채팅 제외, 닫혀 있으면 화면 전체)
  const [ytHost, setYtHost] = useState(null);
  const [focusVideoOn, setFocusVideoOn] = useState(() => {
    try {
      return localStorage.getItem('arkham_vtt_focus_video_v1') !== 'off';
    } catch {
      return true;
    }
  });
  const [focusVideoCover, setFocusVideoCover] = useState(() => {
    try {
      return localStorage.getItem('arkham_vtt_focus_cover_v1') === 'cover';
    } catch {
      return false;
    }
  });
  const setFocusVideoPref = (key, on) => {
    try {
      localStorage.setItem(key, on);
    } catch {
      /* 무시 */
    }
  };
  const focusVideoActive = Boolean(cinemaFocusMode && focusVideoOn && activeYoutubeId);
  // 집중 영상이 화면에 떠 있는 동안(페이드 아웃 끝날 때까지 포함) true
  const [fvMounted, setFvMounted] = useState(false);
  const [fvOpacity, setFvOpacity] = useState(0);
  useEffect(() => {
    if (focusVideoActive) {
      setFvMounted(true);
      const t = setTimeout(() => setFvOpacity(1), 40);
      return () => clearTimeout(t);
    }
    setFvOpacity(0);
    const t = setTimeout(() => setFvMounted(false), 1100);
    return () => clearTimeout(t);
  }, [focusVideoActive]);

  // 영상의 처음 · 끝 1.5초는 검은 화면으로 페이드 (유튜브 플레이어가 보내는 재생 시간 정보를 사용)
  const focusVideoActiveRef = useRef(false);
  focusVideoActiveRef.current = focusVideoActive;
  const ytGotInfoRef = useRef(false);
  const ytDurRef = useRef(0);
  const ytStateRef = useRef(-1);
  const ytListen = useCallback(() => {
    const w = ytIframeRef.current && ytIframeRef.current.contentWindow;
    if (!w) return;
    try {
      w.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    } catch {
      /* 무시 */
    }
  }, []);
  const onYtLoad = useCallback(() => {
    const f = ytIframeRef.current;
    if (!f) return;
    ytGotInfoRef.current = false;
    ytDurRef.current = 0;
    ytStateRef.current = -1;
    f.style.opacity = focusVideoActiveRef.current ? '0' : '1';
    ytListen();
    setTimeout(ytListen, 800);
    setTimeout(ytListen, 2000);
    // 재생 정보를 못 받는 경우에도 영상이 계속 안 보이는 일이 없도록
    setTimeout(() => {
      if (!ytGotInfoRef.current && ytIframeRef.current) ytIframeRef.current.style.opacity = '1';
    }, 3500);
  }, [ytListen]);
  useEffect(() => {
    const onMsg = (e) => {
      const f = ytIframeRef.current;
      if (!f || e.source !== f.contentWindow) return;
      let d = e.data;
      if (typeof d === 'string') {
        try {
          d = JSON.parse(d);
        } catch {
          return;
        }
      }
      if (!d || d.event !== 'infoDelivery' || !d.info) return;
      ytGotInfoRef.current = true;
      if (typeof d.info.playerState === 'number') ytStateRef.current = d.info.playerState;
      if (typeof d.info.duration === 'number' && d.info.duration > 0) ytDurRef.current = d.info.duration;
      if (!focusVideoActiveRef.current) {
        f.style.opacity = '1';
        return;
      }
      const t = d.info.currentTime;
      if (ytStateRef.current === 0) {
        f.style.opacity = '0'; // 끝남 → 검은 화면
        return;
      }
      if (typeof t !== 'number' || ytStateRef.current !== 1) {
        f.style.opacity = '1';
        return;
      }
      const edge = 1.5;
      let o = Math.min(1, t / edge);
      if (ytDurRef.current > 0) o = Math.min(o, (ytDurRef.current - t) / edge);
      f.style.opacity = String(Math.max(0, Math.min(1, o)));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => {
    if (!focusVideoActive && ytIframeRef.current) ytIframeRef.current.style.opacity = '1';
  }, [focusVideoActive]);
  useEffect(() => {
    if (!focusMenuOpen) return undefined;
    const close = () => setFocusMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [focusMenuOpen]);
  const focusChatClosedRef = useRef(false);
  const applyCinemaFocusLocal = useCallback((focused, closeChat) => {
    setCinemaFocusMode(focused);
    setLeftDockOpen(!focused);
    setTopHudOpen(!focused);
    setBottomDockOpen(!focused);
    if (focused && closeChat) {
      setRightChatOpen(false);
      focusChatClosedRef.current = true;
    } else if (focusChatClosedRef.current) {
      setRightChatOpen(true);
      focusChatClosedRef.current = false;
    }
  }, []);
  applyCinemaFocusLocalRef.current = applyCinemaFocusLocal;
  useEffect(() => {
    if (!focusMenuOpen) return;
    const close = () => setFocusMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [focusMenuOpen]);
  const toggleCinemaFocus = useCallback(
    (forceNext, closeChatOpt) => {
      const next = typeof forceNext === 'boolean' ? forceNext : !cinemaFocusMode;
      const closeChat = typeof closeChatOpt === 'boolean' ? closeChatOpt : focusCloseChat;
      if (typeof closeChatOpt === 'boolean') {
        setFocusCloseChat(closeChatOpt);
        try {
          localStorage.setItem('arkham_vtt_focus_chat_v1', closeChatOpt ? 'close' : 'keep');
        } catch {
          /* ignore */
        }
      }
      const ts = Date.now();
      lastCinemaFocusTsRef.current = ts;
      applyCinemaFocusLocal(next, closeChat);
      syncMetaDoc('stage', {
        cinemaFocusMode: next,
        cinemaFocusChat: closeChat ? 'close' : 'keep',
        cinemaFocusTs: ts,
      });
      setFocusMenuOpen(false);
    },
    [cinemaFocusMode, focusCloseChat, applyCinemaFocusLocal, syncMetaDoc]
  );

  // Keyboard Shortcuts (Tab for GM Cinema Focus Mode, Arrow Keys for Owned Token)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Tab' && isGm) {
        e.preventDefault();
        toggleCinemaFocus();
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
    toggleCinemaFocus,
    selectedTokenId,
    characters,
    userRole,
    syncCharacterDoc,
    syncMetaDoc,
  ]);

  useEffect(() => {
    setChatRenderLimit(150);
  }, [activeChannelId]);

  // ★ v7: 좁은 화면(노트북 1100px 미만)에서는 입장할 때 단서함을 접어 맵을 넓게
  useEffect(() => {
    if (!currentUser) return;
    try {
      if (window.innerWidth < 1100) setLeftDockOpen(false);
      if (window.innerWidth < 760) setRightChatOpen(false);
    } catch {
      // Ignore
    }
  }, [currentUser?.id]);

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
  /* ★ v20: 팔레트 그룹과 입력 중 추천 목록 */
  const palGroups = useMemo(() => ccfPaletteGroups(activeChar), [activeChar]);
  const palCur = palGroups[Math.min(palGroup, Math.max(0, palGroups.length - 1))];
  const sugList = useMemo(() => {
    if (!sugOn || !activeChar) return [];
    const q = chatInput;
    if (!q || /\s/.test(q) || q.length > 16 || /^[/:[]/.test(q) || sugDismiss === q) return [];
    return ccfPaletteSuggest(palGroups, q, 8);
  }, [sugOn, activeChar, chatInput, palGroups, sugDismiss]);
  const sugSel = Math.min(sugIdx, Math.max(0, sugList.length - 1));
  const acceptSuggestion = (it) => {
    if (!it) return;
    setChatInput(it.line);
    setSugDismiss(it.line);
    setSugIdx(0);
    requestAnimationFrame(() => {
      const ta = chatTextareaRef.current;
      if (ta) {
        ta.focus();
        const n = it.line.length;
        try {
          ta.setSelectionRange(n, n);
        } catch {
          /* 무시 */
        }
      }
    });
  };

  /* ------------------------------------------------------------------------
     ★ v5 HELPERS: 격자(GM 전용), 공유 스탠딩, 시트 수정, 패널, 핸드아웃 알림
     ------------------------------------------------------------------------ */
  // ★ v7: GM이 미리보기 중이면 GM 화면에는 그 장면을 그림
  const viewScene =
    (isGm && previewSceneId && scenes.find((sc) => sc.id === previewSceneId)) || activeScene;
  const viewSceneId = viewScene?.id || activeSceneId;
  const previewLayout = isGm && previewSceneId && viewScene?.layout ? viewScene.layout : null;
  const showGrid = viewScene?.gridVisible !== false;
  const toggleSceneGrid = useCallback(() => {
    if (!isGm || !viewScene) return;
    const updated = { ...viewScene, gridVisible: !(viewScene.gridVisible !== false) };
    setScenes((prev) => prev.map((sc) => (sc.id === updated.id ? updated : sc)));
    syncSceneDoc(updated);
    showToast(`격자를 ${updated.gridVisible ? '켰' : '껐'}습니다. 모두에게 적용돼요.`);
  }, [isGm, viewScene, syncSceneDoc, showToast]);

  /* ---- ★ v10: 조사 지점 (장면마다 저장) ---- */
  const patchSceneSpots = useCallback(
    (sceneId, updater) => {
      const sc = scenes.find((x) => x.id === sceneId);
      if (!sc || !isGm) return;
      const updated = { ...sc, spots: updater(Array.isArray(sc.spots) ? sc.spots : []) };
      setScenes((prev) => prev.map((x) => (x.id === sceneId ? updated : x)));
      syncSceneDoc(updated);
    },
    [scenes, isGm, syncSceneDoc]
  );
  const addInvestigationSpot = useCallback(
    (x, y) => {
      if (!viewScene) return;
      const id = `spot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const n = (viewScene.spots || []).length + 1;
      patchSceneSpots(viewScene.id, (list) => [
        ...list,
        { id, x, y, label: `조사 지점 ${n}`, hint: '', skill: '관찰력', handoutId: '', state: 'open', size: 1 },
      ]);
      setSpotPopId(id);
    },
    [viewScene, patchSceneSpots]
  );
  const updateSpot = useCallback(
    (spotId, patch) => {
      if (!viewScene) return;
      patchSceneSpots(viewScene.id, (list) => list.map((sp) => (sp.id === spotId ? { ...sp, ...patch } : sp)));
    },
    [viewScene, patchSceneSpots]
  );
  const deleteSpot = useCallback(
    (spotId) => {
      if (!viewScene) return;
      patchSceneSpots(viewScene.id, (list) => list.filter((sp) => sp.id !== spotId));
      setSpotPopId(null);
    },
    [viewScene, patchSceneSpots]
  );
  const flashSpotsForAll = useCallback(() => {
    const ts = Date.now();
    lastSpotFlashTsRef.current = ts;
    setSpotFlashUntil(ts + 3600);
    syncMetaDoc('stage', { spotFlashTs: ts });
  }, [syncMetaDoc]);
  const investigateSpot = useCallback(
    (sp) => {
      const label = sp.label || '조사 지점';
      if (sp.skill && activeChar) {
        executeChatOrCommand(`@${sp.skill} 【${label}】 조사`);
      } else {
        executeChatOrCommand(`【${label}】을(를) 조사합니다.`);
      }
      const pingObj = { id: `ping-${Date.now()}`, x: sp.x, y: sp.y, color: '#f59e0b', ts: Date.now() };
      lastPingIdRef.current = pingObj.id;
      setMapPings((prev) => [...prev, pingObj]);
      syncMetaDoc('ping', { mapPing: pingObj });
      setTimeout(() => setMapPings((prev) => prev.filter((p) => p.id !== pingObj.id)), 2400);
      setSpotPopId(null);
    },
    [activeChar, executeChatOrCommand, syncMetaDoc]
  );
  const revealSpotHandout = useCallback(
    (sp) => {
      const ho = handouts.find((h) => h.id === sp.handoutId);
      if (!ho) return;
      const vis = Array.isArray(ho.visibility) ? ho.visibility : [];
      const updated = vis.includes('all') ? ho : { ...ho, visibility: ['all'] };
      if (updated !== ho) {
        setHandouts((prev) => prev.map((h) => (h.id === ho.id ? updated : h)));
        syncHandoutDoc(updated);
      }
      updateSpot(sp.id, { state: 'done' });
      setTimeout(() => pushHandoutToAllRef.current(updated), 250);
    },
    [handouts, syncHandoutDoc, updateSpot]
  );

  /* ---- ★ v10: 지금 맵을 새 장면으로 저장 (배경 · 패널 · 말 위치 · 조사 지점) ---- */
  const saveCurrentMapAsScene = useCallback(() => {
    if (!isGm || !viewScene) return;
    const newId = `scene-${Date.now()}`;
    const layout = {};
    Object.values(characters).forEach((c) => {
      layout[c.id] = { x: c.x, y: c.y, hideToken: Boolean(c.hideToken) };
    });
    const now = new Date();
    const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const created = {
      ...viewScene,
      id: newId,
      name: `${viewScene.name} · 저장 ${stamp}`,
      layout,
      spots: (viewScene.spots || []).map((sp, i) => ({ ...sp, id: `spot-${Date.now()}-${i}` })),
    };
    setScenes((prev) => [...prev, created]);
    syncSceneDoc(created);
    const copies = panels
      .filter((p) => p.sceneId === viewScene.id)
      .map((p, i) => ({ ...p, id: `panel-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`, sceneId: newId, ts: Date.now() }));
    const okCopies = copies.filter((p) => safeWrite('panels', p.id, p, '패널', 'UPSERT_PANEL'));
    if (okCopies.length) setPanels((prev) => [...prev, ...okCopies]);
    showToast(`'${created.name}' 장면으로 저장했어요. 패널 ${okCopies.length}개, 말 ${Object.keys(layout).length}개 위치 포함.`);
  }, [isGm, viewScene, characters, panels, syncSceneDoc, safeWrite, showToast]);

  /* ---- ★ v10: 시나리오 한 줄 실행 ---- */
  const runScenarioRow = useCallback(
    (row) => {
      if (!row) return {};
      if (row.kind === 'directive') {
        const cmd = row.cmd.replace(/\s+/g, '').toLowerCase();
        const arg = row.arg || '';
        const q = arg.toLowerCase();
        if (['멈춤', '대기', 'pause', 'stop', '정지'].includes(cmd)) return { pause: true };
        const ctype = scnCmdType(cmd);
        if (ctype === 'goto') {
          const t = scnResolveTarget(scenarioParsed, arg);
          if (!t) {
            showToast(`⚠️ 이동할 장 '${arg}'을(를) 찾지 못했어요.`);
            return {};
          }
          showToast(`'${t.title}'(으)로 이동해요.`);
          return { jump: t.row };
        }
        if (ctype === 'branch') {
          const g = scnBranchGroup(scenarioParsed, row.i);
          setScenarioBranch({ options: g.options, after: g.last + 1 });
          return { pause: true, branch: true, jump: g.last + 1 };
        }
        if (['효과음', 'se', 'sfx', '소리'].includes(cmd)) {
          const item = allSfx.find((x) => x.id === arg || String(x.label).toLowerCase().includes(q));
          if (!item) showToast(`⚠️ 효과음 목록에 '${arg}'이(가) 없어요.`);
          else playSfxItem(item);
          return {};
        }
        if (['핸드아웃', '단서', 'handout'].includes(cmd)) {
          if (!isGm) {
            showToast('핸드아웃 공개는 GM만 할 수 있어요.');
            return {};
          }
          const ho = handouts.find((h) => String(h.title || '').toLowerCase().includes(q));
          if (!ho) {
            showToast(`⚠️ 핸드아웃 '${arg}'을(를) 찾지 못했어요.`);
            return {};
          }
          const vis = Array.isArray(ho.visibility) ? ho.visibility : [];
          const updated = vis.includes('all') ? ho : { ...ho, visibility: ['all'] };
          if (updated !== ho) {
            setHandouts((prev) => prev.map((h) => (h.id === ho.id ? updated : h)));
            syncHandoutDoc(updated);
          }
          setTimeout(() => pushHandoutToAllRef.current(updated), 250);
          return {};
        }
        if (['조사', '조사지점', 'spot'].includes(cmd)) {
          const sc = scenes.find((x) => x.id === activeSceneId);
          const sp = (sc?.spots || []).find((x) => String(x.label || '').toLowerCase().includes(q));
          if (!sc || !sp) {
            showToast(`⚠️ 지금 장면에서 조사 지점 '${arg}'을(를) 찾지 못했어요.`);
            return {};
          }
          patchSceneSpots(sc.id, (list) => list.map((x) => (x.id === sp.id ? { ...x, state: 'open' } : x)));
          flashSpotsForAll();
          return {};
        }
        if (['장면', '전환', 'scene'].includes(cmd)) {
          const sc = scenes.find((x) => String(x.name || '').toLowerCase().includes(q));
          if (!sc) showToast(`⚠️ 장면 '${arg}'을(를) 찾지 못했어요.`);
          else switchActiveScene(sc.id);
          return {};
        }
        if (!processScenarioLineDirectives(`[${row.cmd}: ${arg}]`)) {
          showToast(`⚠️ 모르는 명령이에요: ${row.text}`);
        }
        return {};
      }
      if (row.kind === 'line') {
        if (row.speaker) {
          const npc = Object.values(characters).find(
            (c) => String(c.name || '').trim() === row.speaker || String(c.name || '').split(/\s+/)[0] === row.speaker
          );
          if (npc) {
            executeChatOrCommand(row.body, { speakerId: npc.id });
            return {};
          }
          if (/^(나레이션|내레이션|narration|gm|키퍼)$/i.test(row.speaker)) {
            executeChatOrCommand(row.body, { isNarration: true });
            return {};
          }
        }
        executeChatOrCommand(row.text, { isNarration: scenarioSpeakerMode === 'narration' });
      }
      return {};
    },
    [
      allSfx,
      playSfxItem,
      handouts,
      syncHandoutDoc,
      scenes,
      activeSceneId,
      patchSceneSpots,
      flashSpotsForAll,
      switchActiveScene,
      processScenarioLineDirectives,
      executeChatOrCommand,
      scenarioSpeakerMode,
      characters,
      showToast,
      scenarioParsed,
    ]
  );
  runScenarioRowRef.current = runScenarioRow;
  const scenarioSendNext = useCallback(() => {
    const idx = scenarioNextIdx;
    if (idx === undefined) {
      showToast('시나리오 끝이에요.');
      return;
    }
    const res = runScenarioRow(scenarioParsed.rows[idx]) || {};
    setScenarioPos(res.jump !== undefined ? res.jump : idx + 1);
  }, [scenarioParsed, scenarioNextIdx, runScenarioRow, showToast]);
  const scenarioStepBack = useCallback(() => {
    const prev = [...scenarioParsed.sendable].reverse().find((i) => i < scenarioPos);
    setScenarioPos(prev === undefined ? 0 : prev);
  }, [scenarioParsed, scenarioPos]);
  /* ★ v17: 시나리오 편집기(별도 창) */
  const [scnEdOpen, setScnEdOpen] = useState(false);
  const [scnEdWin, setScnEdWin] = useState(null);
  const scnEdWinRef = useRef(null);
  const [scnEdMode, setScnEdMode] = useState(() => {
    try {
      return localStorage.getItem('vtt_scn_mode') || 'tab';
    } catch {
      return 'tab';
    }
  });
  const scnRefs = useMemo(() => {
    const sfxAll = (allSfx || []).map((x) => x && x.label).filter(Boolean);
    return {
      sfx: [...sfxAll, ...(allSfx || []).map((x) => x && x.id).filter(Boolean)],
      sfxLabels: sfxAll,
      bgm: (bgmPlaylist || []).map((t) => t.title).filter(Boolean),
      cutin: (cutinPresets || []).map((c) => c.title).filter(Boolean),
      scenes: (scenes || []).map((x) => x.name).filter(Boolean),
      spots: (scenes || []).flatMap((x) => (x.spots || []).map((sp) => sp.label)).filter(Boolean),
      handouts: (handouts || []).map((h) => h.title).filter(Boolean),
      chars: Object.values(characters || {}).map((c) => c.name).filter(Boolean),
    };
  }, [allSfx, bgmPlaylist, cutinPresets, scenes, handouts, characters]);
  const openScenarioEditor = (forceMode) => {
    const mode = forceMode || scnEdMode;
    let w = null;
    if (mode === 'window' || mode === 'tab') {
      try {
        if (mode === 'tab') {
          /* 창 모양 옵션을 주지 않으면 브라우저 위쪽 탭 줄에 새 탭으로 열려요 */
          w = window.open('', 'vtt_scenario_editor');
        } else {
          const left = Math.max(0, (window.screenX || 0) + 60);
          w = window.open('', 'vtt_scenario_editor', `popup=yes,width=1320,height=860,left=${left},top=50,resizable=yes,scrollbars=yes`);
        }
      } catch {
        w = null;
      }
      if (!w) showToast('새 탭이 차단됐어요. 주소창의 팝업 허용을 켜면 열려요. 지금은 창 안에서 열게요.');
    }
    scnEdWinRef.current = w;
    setScnEdWin(w);
    setScnEdOpen(true);
    setStreamStatus('idle');
    try {
      w && w.focus();
    } catch {
      /* 무시 */
    }
  };
  const closeScenarioEditor = () => {
    const w = scnEdWinRef.current;
    scnEdWinRef.current = null;
    setScnEdWin(null);
    setScnEdOpen(false);
    try {
      if (w && !w.closed) w.close();
    } catch {
      /* 무시 */
    }
  };
  const toggleScnEdMode = (target) => {
    const next = typeof target === 'string' ? target : scnEdMode === 'float' ? 'tab' : 'float';
    setScnEdMode(next);
    try {
      localStorage.setItem('vtt_scn_mode', next);
    } catch {
      /* 무시 */
    }
    const old = scnEdWinRef.current;
    scnEdWinRef.current = null;
    try {
      if (old && !old.closed) old.close();
    } catch {
      /* 무시 */
    }
    openScenarioEditor(next);
  };
  useEffect(() => {
    if (!isGm && scnEdOpen) closeScenarioEditor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGm]);
  useEffect(
    () => () => {
      try {
        if (scnEdWinRef.current && !scnEdWinRef.current.closed) scnEdWinRef.current.close();
      } catch {
        /* 무시 */
      }
    },
    []
  );
  const scenarioPageList = useMemo(() => scenarioPageMarks(scenarioParsed.rows), [scenarioParsed]);
  const scenarioPageNow = useMemo(() => {
    if (!scenarioPageList.length) return 0;
    const at = scenarioNextIdx === undefined ? scenarioParsed.rows.length : scenarioNextIdx;
    let pg = 0;
    scenarioPageList.forEach((m) => {
      if (m.row <= at) pg = m.page;
    });
    return pg;
  }, [scenarioPageList, scenarioNextIdx, scenarioParsed]);
  const applyPdfScript = useCallback(
    (text, mode) => {
      if (mode === 'replace') {
        const cur = String(scenarioText || '').trim();
        if (cur && cur !== SCENARIO_SAMPLE.trim() && !window.confirm('지금 불러온 시나리오를 이 내용으로 바꿀까요? (진행 위치는 처음으로 돌아가요)')) return;
        scnSnapshot(roomId, scenarioText, 'PDF 가져오기 전', true);
        setScenarioText(text);
        setScenarioPos(0);
        setStreamStatus('idle');
      } else {
        setScenarioText((prev) => `${String(prev || '').replace(/\s+$/, '')}\n\n${text}`);
      }
      setPdfImport(null);
      showToast(mode === 'replace' ? 'PDF 내용으로 시나리오를 바꿨어요. 편집 모드에서 더 고칠 수 있어요.' : 'PDF 내용을 시나리오 뒤에 이어 붙였어요.');
    },
    [scenarioText, showToast, roomId]
  );
  const scenarioPrep = useMemo(() => {
    const ls = String(scenarioText || '').split('\n');
    const { blocks: bl } = scnBlocks(ls);
    const at = scenarioNextIdx === undefined ? ls.length : scenarioNextIdx;
    let k = -1;
    bl.forEach((b, i) => {
      if (b.start <= at) k = i;
    });
    if (k < 0) return null;
    const n = scnNotes(ls, bl[k].start, bl[k].end);
    if (!n.memos.length && !n.todos.length) return null;
    return { title: bl[k].title, ...n };
  }, [scenarioText, scenarioNextIdx]);
  const previewSfxLocal = useCallback(
    (name) => {
      const q = String(name || '').toLowerCase();
      const item = (allSfx || []).find((x) => x.id === name || String(x.label).toLowerCase().includes(q));
      if (!item) return;
      if (item.builtin) playBoardSfx(item.id);
      else if (item.url) playSfxUrl(item.url, item.volume);
    },
    [allSfx]
  );
  const scenarioProgress = useMemo(() => {
    const chs = scenarioParsed.chapters;
    const isMainRow = (i) => {
      const k = scenarioChapterAt(chs, i);
      return !(k >= 0 && chs[k].sub);
    };
    const mainSend = scenarioParsed.sendable.filter(isMainRow);
    const total = mainSend.length;
    const done = mainSend.filter((i) => i < scenarioPos).length;
    const nextIdx = scenarioNextIdx;
    const chIdx = scenarioChapterAt(chs, nextIdx === undefined ? scenarioParsed.rows.length : nextIdx);
    const cur = chIdx >= 0 ? chs[chIdx] : null;
    const mainIdx = cur ? (cur.sub ? cur.parent - 1 : cur.no - 1) : -1;
    return {
      total,
      done,
      pct: total ? Math.round((done / total) * 100) : 0,
      chapterIdx: mainIdx,
      rawIdx: chIdx,
      chapterTotal: scenarioParsed.mainCount,
      /* 메인 장만 보여줘요: 서브 장 안에 있어도 그 서브를 건 메인 장 이름으로 표시 */
      chapterTitle: cur
        ? cur.sub
          ? (chs.find((c) => !c.sub && c.no === cur.parent) || {}).title || ''
          : cur.title
        : '',
    };
  }, [scenarioParsed, scenarioPos, scenarioNextIdx]);

  // 플레이어에게 진척도 보이기 (GM이 켰을 때만)
  const lastProgressSentRef = useRef('');
  useEffect(() => {
    if (!isGm) return;
    const t = setTimeout(() => {
      const payload = scenarioProgressPublic && scenarioProgress.total > 0
        ? {
            pct: scenarioProgress.pct,
            chapterIdx: scenarioProgress.chapterIdx,
            chapterTotal: scenarioProgress.chapterTotal,
            chapterTitle: scenarioProgress.chapterTitle,
          }
        : null;
      const sig = JSON.stringify(payload);
      if (sig === lastProgressSentRef.current) return;
      lastProgressSentRef.current = sig;
      setScenarioProgressView(payload);
      syncMetaDoc('stage', { scenarioProgress: payload });
    }, 900);
    return () => clearTimeout(t);
  }, [isGm, scenarioProgressPublic, scenarioProgress, syncMetaDoc]);

  // GM 시나리오 · 메모를 이 기기에 방별로 저장
  useEffect(() => {
    if (!isGm || !roomId) return;
    const key = `scenario_v2_${roomId}`;
    if (scenarioLoadedRef.current === key) return;
    scenarioLoadedRef.current = key;
    (async () => {
      const saved = await idbGet(key);
      if (!saved) return;
      if (typeof saved.text === 'string') setScenarioText(saved.text);
      if (Number.isFinite(saved.pos)) setScenarioPos(saved.pos);
      if (typeof saved.notes === 'string') setGmSecretNotes(saved.notes);
      if (Array.isArray(saved.checklist)) setGmChecklist(saved.checklist);
      if (saved.interval) setStreamIntervalSec(saved.interval);
      if (saved.speaker) setScenarioSpeakerMode(saved.speaker);
      if (typeof saved.progressPublic === 'boolean') setScenarioProgressPublic(saved.progressPublic);
    })();
  }, [isGm, roomId]);
  useEffect(() => {
    if (!isGm || !roomId || scenarioLoadedRef.current !== `scenario_v2_${roomId}`) return;
    const t = setTimeout(() => {
      idbSet(`scenario_v2_${roomId}`, {
        text: scenarioText,
        pos: scenarioPos,
        notes: gmSecretNotes,
        checklist: gmChecklist,
        interval: streamIntervalSec,
        speaker: scenarioSpeakerMode,
        progressPublic: scenarioProgressPublic,
      });
    }, 800);
    return () => clearTimeout(t);
  }, [isGm, roomId, scenarioText, scenarioPos, gmSecretNotes, gmChecklist, streamIntervalSec, scenarioSpeakerMode, scenarioProgressPublic]);

  // 공유 스탠딩이 우선, 없으면 예전 개인 이미지함(personalStandings) 사용
  const mergedStandings = useMemo(() => {
    const out = {};
    const ids = new Set([
      ...Object.keys(personalStandings || {}),
      ...Object.keys(sharedStandings || {}),
    ]);
    ids.forEach((cid) => {
      out[cid] = { ...(personalStandings?.[cid] || {}), ...(sharedStandings?.[cid] || {}) };
    });
    return out;
  }, [personalStandings, sharedStandings]);
  const mergedStandingsRef = useRef(mergedStandings);
  mergedStandingsRef.current = mergedStandings;

  const getStandingUrl = useCallback(
    (charId, exprId, exact = false) => {
      const m = mergedStandings[charId];
      if (!m) return '';
      const key = exprId || 'normal';
      if (m[key]) return m[key];
      if (exact) return '';
      if (m.normal) return m.normal;
      const firstKey = Object.keys(m).find((k) => k !== '__token');
      return firstKey ? m[firstKey] : '';
    },
    [mergedStandings]
  );
  const getTokenUrl = useCallback(
    (charId) => mergedStandings[charId]?.__token || '',
    [mergedStandings]
  );

  const charactersRef = useRef(characters);
  charactersRef.current = characters;

  const patchCharacter = useCallback(
    (charId, patch, immediate = false) => {
      const base = charactersRef.current[charId];
      if (!base) return;
      const updated = { ...base, ...patch };
      charactersRef.current = { ...charactersRef.current, [charId]: updated };
      setCharacters((prev) => ({ ...prev, [charId]: { ...(prev[charId] || base), ...patch } }));
      syncCharacterDoc(updated, immediate);
    },
    [syncCharacterDoc]
  );

  const setCharExpression = useCallback(
    (charId, exprId) => {
      const ch = charactersRef.current[charId];
      if (!ch || (!isGm && ch.ownerSeat !== userRole)) return;
      // ★ v9: 이미 보낸 대사·스탠딩은 그대로 두고, 다음에 보낼 대사부터 새 표정 적용
      patchCharacter(charId, { expression: exprId }, true);
    },
    [isGm, userRole, patchCharacter]
  );

  const openSheetFor = useCallback(
    (charId, tab = 'main') => {
      const ch = charactersRef.current[charId];
      if (!ch) return;
      setSheetCharId(charId);
      setSheetInitialTab(tab);
      setSheetOpenNonce((n) => n + 1);
      setSheetWindowOpen(true);
      if (isGm || ch.ownerSeat === userRole) setActiveCharId(charId);
    },
    [isGm, userRole]
  );

  const sheetChar =
    (sheetCharId && characters[sheetCharId]) || activeChar || null;
  const canEditSheetChar =
    Boolean(sheetChar) && (isGm || sheetChar.ownerSeat === userRole);

  const uploadStandingImage = useCallback(
    async (charId, exprId, file, { silent = false } = {}) => {
      const isToken = exprId === '__token';
      const dataUrl = await storeImage(
        file,
        isToken ? 'tokens' : 'standings',
        [isToken ? 640 : 900, isToken ? 960 : 1350, 0.85, false],
        isToken ? 1400 : 2000
      );
      if (!dataUrl) {
        showToast('이미지를 읽지 못했어요.');
        return false;
      }
      // Storage가 꺼져 있으면 이미지가 문서 안에 직접 저장되는데, 문서 한도(1MB)를 넘으면 저장이 거절돼요.
      let finalUrl = dataUrl;
      if (String(finalUrl).startsWith('data:') && finalUrl.length > 900000) {
        try {
          finalUrl = await compressImageFileToDataUrl(file, 640, 960, 0.8, false);
        } catch {
          /* 아래에서 크기 검사 */
        }
        if (!finalUrl || finalUrl.length > 900000) {
          showToast('이미지가 너무 커서 저장하지 못했어요. 더 작은 이미지를 쓰거나 Storage를 켜 주세요.');
          return false;
        }
      }
      const docObj = {
        id: `${charId}__${exprId}`,
        charId,
        exprId,
        url: finalUrl,
        ts: Date.now(),
      };
      const ok = syncStandingDoc(docObj);
      if (!ok) return false;
      setSharedStandings((prev) => applyStandingDoc(prev, docObj, false));
      if (!silent) showToast(isToken ? '맵 토큰 이미지를 등록했어요.' : '스탠딩 이미지를 등록했어요. 모두에게 보입니다.');
      return true;
    },
    [syncStandingDoc, showToast, storeImage]
  );

  // ★ v7: 예전에 '이 기기에만' 저장돼 있던 스탠딩/토큰 (내 캐릭터 것만)
  const localOnlyStandings = useMemo(() => {
    const out = [];
    Object.entries(personalStandings || {}).forEach(([cid, m]) => {
      const ch = characters[cid];
      if (!ch || !(isGm || ch.ownerSeat === userRole)) return;
      Object.entries(m || {}).forEach(([exprId, url]) => {
        if (url && typeof url === 'string' && !sharedStandings?.[cid]?.[exprId]) out.push({ cid, exprId, url });
      });
    });
    return out;
  }, [personalStandings, sharedStandings, characters, isGm, userRole]);
  const shareLocalStandings = useCallback(async () => {
    const items = localOnlyStandings;
    if (!items.length) return;
    showToast(`이 기기에만 있던 이미지 ${items.length}장을 올리는 중이에요…`);
    const done = [];
    for (const it of items) {
      try {
        const blob = await (await fetch(it.url)).blob();
        const f = new File([blob], `${it.exprId}.png`, { type: blob.type || 'image/png' });
        if (await uploadStandingImage(it.cid, it.exprId, f, { silent: true })) done.push(it);
      } catch {
        /* 실패한 이미지는 그대로 남겨 둠 */
      }
    }
    if (done.length) {
      const next = { ...personalStandings };
      done.forEach(({ cid, exprId }) => {
        if (!next[cid]) return;
        next[cid] = { ...next[cid] };
        delete next[cid][exprId];
        if (!Object.keys(next[cid]).length) delete next[cid];
      });
      setPersonalStandings(next);
      idbSet('personalStandings', next);
    }
    showToast(
      `${done.length}장을 모두에게 공유했어요.` +
        (done.length < items.length ? ` (${items.length - done.length}장은 올리지 못했어요)` : '')
    );
  }, [localOnlyStandings, personalStandings, uploadStandingImage, showToast]);

  const removeStandingImage = useCallback(
    (charId, exprId) => {
      const docId = `${charId}__${exprId}`;
      setSharedStandings((prev) => applyStandingDoc(prev, { id: docId, charId, exprId }, true));
      broadcastEvent('DELETE_STANDING', { id: docId, charId, exprId });
      if (db && roomId) {
        deleteDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_standings`, docId)
        ).catch((err) => handleFirestoreWriteError(err, '스탠딩 삭제'));
      }
    },
    [broadcastEvent, roomId, handleFirestoreWriteError]
  );

  const uploadExpressionsBulk = useCallback(
    async (charId, files) => {
      const ch = charactersRef.current[charId];
      if (!ch) return;
      const exprs = [...(ch.expressions?.length ? ch.expressions : [{ id: 'normal', label: '기본' }])];
      let added = 0;
      for (const f of files) {
        const label = String(f.name || '표정').replace(/\.[^.]+$/, '').slice(0, 20) || '표정';
        let ex = exprs.find((x) => x.label === label);
        if (!ex) {
          // 첫 장이고 '기본'에 이미지가 없으면 기본 표정 칸에 넣기
          const normal = exprs.find((x) => x.id === 'normal');
          if (added === 0 && normal && !getStandingUrl(charId, 'normal', true) && files.length === 1) {
            ex = normal;
          } else {
            ex = { id: `expr-${Date.now()}-${added}`, label };
            exprs.push(ex);
          }
        }
        const ok = await uploadStandingImage(charId, ex.id, f, { silent: true });
        if (ok) added += 1;
      }
      patchCharacter(charId, { expressions: exprs }, true);
      showToast(`표정 이미지 ${added}장을 등록했어요.`);
    },
    [uploadStandingImage, patchCharacter, getStandingUrl, showToast]
  );

  const importCcfoliaJson = useCallback(
    (text, mode, targetChar) => {
      let parsed;
      try {
        parsed = parseCcfoliaCharacterJson(text);
      } catch {
        showToast('JSON 문법이 맞지 않아요. 쉼표·따옴표·중괄호가 빠지지 않았는지 확인해 주세요.');
        return false;
      }
      if (mode === 'overwrite' && targetChar) {
        const patch = {
          name: parsed.name || targetChar.name,
          color: parsed.color || targetChar.color,
          stats: { ...(targetChar.stats || {}), ...parsed.stats },
          skills: mergeCcfoliaSkills(targetChar.skills, parsed.skills),
          ...parsed.res,
        };
        if (parsed.chatPalette) patch.chatPalette = parsed.chatPalette;
        if (parsed.memo) patch.memo = parsed.memo;
        patchCharacter(targetChar.id, patch, true);
        showToast('현재 시트에 코코포리아 데이터를 덮어썼어요.');
        return true;
      }
      const newId = `char-${Date.now()}`;
      const tpl = INITIAL_CHARACTERS['char-ho1'];
      const created = {
        ...tpl,
        id: newId,
        ownerSeat: userRole,
        name: parsed.name || '새 탐사자',
        occupation: '',
        color: parsed.color || '#0047ff',
        x: 540,
        y: 320,
        hp: 10,
        maxHp: 10,
        mp: 12,
        maxMp: 12,
        san: 60,
        maxSan: 99,
        luck: 50,
        expression: 'normal',
        expressions: [{ id: 'normal', label: '기본' }],
        stats: { ...tpl.stats, ...parsed.stats },
        skills: parsed.skills.length ? parsed.skills : tpl.skills,
        chatPalette: parsed.chatPalette || '',
        memo: parsed.memo || '',
        ...parsed.res,
      };
      setCharacters((prev) => ({ ...prev, [newId]: created }));
      charactersRef.current = { ...charactersRef.current, [newId]: created };
      syncCharacterDoc(created, true);
      setActiveCharId(newId);
      setSheetCharId(newId);
      showToast(`'${created.name}' 캐릭터를 추가했어요.`);
      return true;
    },
    [patchCharacter, syncCharacterDoc, userRole, showToast]
  );

  const addBlankCharacter = useCallback(
    (opts = {}) => {
      const newId = `char-${Date.now()}`;
      const mine = !isGm && /^ho\d/.test(String(userRole || ''));
      const count = Object.keys(charactersRef.current).length + 1;
      const created = {
        ...INITIAL_CHARACTERS['char-ho1'],
        id: newId,
        ownerSeat: mine ? userRole : 'gm',
        name: opts.name || (mine ? '새 탐사자' : `NPC #${count}`),
        occupation: '',
        expression: 'normal',
        expressions: [{ id: 'normal', label: '기본' }],
        hideToken: false,
        x: Number.isFinite(opts.x) ? opts.x : 520,
        y: Number.isFinite(opts.y) ? opts.y : 310,
      };
      setCharacters((prev) => ({ ...prev, [newId]: created }));
      charactersRef.current = { ...charactersRef.current, [newId]: created };
      syncCharacterDoc(created, true);
      setActiveCharId(newId);
      setSheetCharId(newId);
      setSheetInitialTab('main');
      setSheetOpenNonce((n) => n + 1);
      setSheetWindowOpen(true);
      showToast(mine ? '새 탐사자를 만들었어요. 시트에서 이름과 능력치를 채워 주세요.' : '새 캐릭터를 만들었어요.');
      return newId;
    },
    [syncCharacterDoc, showToast, isGm, userRole]
  );

  const duplicateCharacter = useCallback(
    (srcId) => {
      const src = charactersRef.current[srcId];
      if (!src) return;
      const newId = `char-${Date.now()}`;
      const created = {
        ...src,
        id: newId,
        name: `${src.name} (복사)`,
        ownerSeat: isGm ? src.ownerSeat : userRole,
        x: (Number(src.x) || 0) + 40,
        y: (Number(src.y) || 0) + 20,
      };
      setCharacters((prev) => ({ ...prev, [newId]: created }));
      charactersRef.current = { ...charactersRef.current, [newId]: created };
      syncCharacterDoc(created, true);
      // 스탠딩·토큰 이미지도 같이 복사
      const imgs = mergedStandingsRef.current[srcId] || {};
      Object.entries(imgs).forEach(([exprId, url]) => {
        if (!url) return;
        const docObj = { id: `${newId}__${exprId}`, charId: newId, exprId, url, ts: Date.now() };
        if (syncStandingDoc(docObj)) setSharedStandings((prev) => applyStandingDoc(prev, docObj, false));
      });
      showToast(`'${src.name}'을(를) 복사했어요.`);
    },
    [isGm, userRole, syncCharacterDoc, syncStandingDoc, showToast]
  );

  const deleteCharacter = useCallback(
    (delId) => {
      const remaining = Object.values(charactersRef.current).filter((c) => c.id !== delId);
      setCharacters((prev) => {
        const next = { ...prev };
        delete next[delId];
        return next;
      });
      if (remaining[0]) {
        setActiveCharId(remaining[0].id);
        setSheetCharId(remaining[0].id);
      }
      broadcastEvent('DELETE_CHAR', { id: delId });
      if (db && roomId) {
        deleteDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_chars`, delId)
        ).catch((err) => handleFirestoreWriteError(err, '캐릭터 삭제'));
      }
    },
    [broadcastEvent, roomId, handleFirestoreWriteError]
  );

  /* ---- 맵 패널 ---- */
  const scenePanels = useMemo(
    () =>
      panels.filter(
        (p) =>
          (p.sceneId === '*' || p.sceneId === viewSceneId || (!p.sceneId && viewSceneId === scenes[0]?.id)) &&
          (isGm || !p.hidden)
      ),
    [panels, viewSceneId, isGm, scenes]
  );
  const backPanels = useMemo(
    () => scenePanels.filter((p) => p.layer !== 'front').sort((a, b) => (a.z || 0) - (b.z || 0)),
    [scenePanels]
  );
  const frontPanels = useMemo(
    () => scenePanels.filter((p) => p.layer === 'front').sort((a, b) => (a.z || 0) - (b.z || 0)),
    [scenePanels]
  );
  const panelsRef = useRef(panels);
  panelsRef.current = panels;

  const patchPanel = useCallback(
    (panelId, patch) => {
      const base = panelsRef.current.find((p) => p.id === panelId);
      if (!base) return;
      const updated = { ...base, ...patch };
      setPanels((prev) => prev.map((p) => (p.id === panelId ? updated : p)));
      syncPanelDoc(updated);
    },
    [syncPanelDoc]
  );
  const deletePanel = useCallback(
    (panelId) => {
      setPanels((prev) => prev.filter((p) => p.id !== panelId));
      setSelectedPanelId((cur) => (cur === panelId ? null : cur));
      broadcastEvent('DELETE_PANEL', { id: panelId });
      if (db && roomId) {
        deleteDoc(
          doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_panels`, panelId)
        ).catch((err) => handleFirestoreWriteError(err, '패널 삭제'));
      }
    },
    [broadcastEvent, roomId, handleFirestoreWriteError]
  );
  const createPanel = useCallback(
    async (imageUrl, layer = 'back', title = '', at = null) => {
      const nat = await loadImageSize(imageUrl);
      const scale = Math.min(1, 480 / Math.max(nat.w, nat.h));
      const w = Math.max(40, Math.round(nat.w * scale));
      const h = Math.max(40, Math.round(nat.h * scale));
      const cx = at ? Math.round(at.x) : Math.round((-boardPan.x + 420) / boardZoom);
      const cy = at ? Math.round(at.y) : Math.round((-boardPan.y + 260) / boardZoom);
      const maxZ = panelsRef.current.reduce((m, p) => Math.max(m, p.z || 0), 0);
      const panelObj = {
        id: `panel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sceneId: viewSceneId,
        imageUrl,
        title: title || (layer === 'front' ? '스크린' : '패널'),
        x: Math.max(0, cx - Math.round(w / 2)),
        y: Math.max(0, cy - Math.round(h / 2)),
        w,
        h,
        z: maxZ + 1,
        layer,
        locked: false,
        hidden: false,
        opacity: 1,
        ts: Date.now(),
      };
      const ok = safeWrite('panels', panelObj.id, panelObj, '패널', 'UPSERT_PANEL');
      if (!ok) return;
      setPanels((prev) => [...prev, panelObj]);
      setSelectedPanelId(panelObj.id);
    },
    [viewSceneId, boardPan, boardZoom, safeWrite]
  );
  const createPanelsFromFiles = useCallback(
    async (files, layer, at = null) => {
      let i = 0;
      for (const f of files) {
        const dataUrl = await storeImage(f, 'panels', [1600, 1600, 0.82, false], 3000);
        const pos = at ? { x: at.x + i * 30, y: at.y + i * 30 } : null;
        if (dataUrl) await createPanel(dataUrl, layer, String(f.name || '').replace(/\.[^.]+$/, ''), pos);
        i += 1;
      }
      showToast(`패널 ${files.length}개를 맵에 놓았어요.`);
    },
    [createPanel, showToast, storeImage]
  );
  const replacePanelImage = useCallback(
    async (panelId, file) => {
      const dataUrl = await storeImage(file, 'panels', [1600, 1600, 0.82, false], 3000);
      if (dataUrl) patchPanel(panelId, { imageUrl: dataUrl });
    },
    [patchPanel, storeImage]
  );
  const duplicatePanel = useCallback(
    (p) => {
      const copy = {
        ...p,
        id: `panel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: (p.x || 0) + 30,
        y: (p.y || 0) + 30,
        z: (p.z || 0) + 1,
        locked: false,
      };
      if (safeWrite('panels', copy.id, copy, '패널', 'UPSERT_PANEL')) {
        setPanels((prev) => [...prev, copy]);
      }
    },
    [safeWrite]
  );
  const handlePanelSelect = useCallback((id) => setSelectedPanelId(id), []);
  const handleOpenPanelManager = useCallback((id) => {
    setSelectedPanelId(id);
    setPanelManagerOpen(true);
  }, []);
  const selectedPanel = isGm ? scenePanels.find((p) => p.id === selectedPanelId) : null;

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

  // ★ v7: 화면에는 최근 300개만 들고 있으므로, 로그 뷰어 · HTML 저장은 서버의 전체 채팅을 받아 사용
  const [fullLogs, setFullLogs] = useState(null);
  const [fullLogsBusy, setFullLogsBusy] = useState(false);
  const fetchFullLogs = useCallback(
    async (announce = true) => {
      if (!db || !roomId) return null;
      setFullLogsBusy(true);
      try {
        const snap = await getDocs(
          collection(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`)
        );
        const all = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        const have = new Set(all.map((m) => m.id));
        messages.forEach((m) => {
          if (!have.has(m.id)) all.push(m);
        });
        const chOk = new Set(visibleChannels.map((c) => c.id));
        const list = all.filter((m) => {
          if (isGm) return true;
          if (!chOk.has(m.channelId)) return false;
          if (m.isSecret && m.authorUserId !== currentUser?.id) return false;
          if (m.allowedSeats && !m.allowedSeats.includes(userRole)) return false;
          return true;
        });
        list.sort((a, b) => (a.seq || 0) - (b.seq || 0));
        setFullLogs(list);
        if (announce) showToast(`서버에서 전체 로그 ${list.length}개를 불러왔어요.`);
        return list;
      } catch {
        showToast('전체 로그를 받지 못했어요. 지금 화면에 있는 로그로 진행합니다.');
        return null;
      } finally {
        setFullLogsBusy(false);
      }
    },
    [roomId, messages, visibleChannels, isGm, userRole, currentUser?.id, showToast]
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

  /* ---- ★ v5: 핸드아웃 새 글 알림 · 읽음 표시 · GM '모두에게 띄우기' ---- */
  const canSeeHandout = useCallback(
    (ho) =>
      Boolean(ho) &&
      (isGm ||
        (ho.visibility || []).includes('all') ||
        (ho.visibility || []).includes(userRole)),
    [isGm, userRole]
  );
  const myHandouts = useMemo(() => handouts.filter(canSeeHandout), [handouts, canSeeHandout]);
  const seenHoKey = `arkham_seen_ho_v5_${roomId}_${userRole}`;
  const [seenHandoutIds, setSeenHandoutIds] = useState([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(seenHoKey);
      setSeenHandoutIds(raw ? JSON.parse(raw) : []);
    } catch {
      setSeenHandoutIds([]);
    }
  }, [seenHoKey]);
  const markHandoutSeen = useCallback(
    (hoId) => {
      setSeenHandoutIds((prev) => {
        if (prev.includes(hoId)) return prev;
        const next = [...prev, hoId];
        try {
          localStorage.setItem(seenHoKey, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
    },
    [seenHoKey]
  );
  useEffect(() => {
    if (activeHandoutId) markHandoutSeen(activeHandoutId);
  }, [activeHandoutId, markHandoutSeen]);
  const unreadHandouts = useMemo(
    () => (isGm ? [] : myHandouts.filter((h) => !seenHandoutIds.includes(h.id))),
    [isGm, myHandouts, seenHandoutIds]
  );

  // 새로 공개된 핸드아웃 팝업 (입장 직후 기존 목록에는 띄우지 않음)
  const [handoutNotice, setHandoutNotice] = useState(null);
  const knownHandoutIdsRef = useRef(null);
  const myHandoutsRef = useRef(myHandouts);
  myHandoutsRef.current = myHandouts;
  useEffect(() => {
    knownHandoutIdsRef.current = null;
    if (!currentUser) return;
    const t = setTimeout(() => {
      knownHandoutIdsRef.current = new Set(myHandoutsRef.current.map((h) => h.id));
    }, 3000);
    return () => clearTimeout(t);
  }, [currentUser, roomId, userRole]);
  useEffect(() => {
    const known = knownHandoutIdsRef.current;
    if (!known) return;
    const fresh = myHandouts.filter((h) => !known.has(h.id));
    fresh.forEach((h) => known.add(h.id));
    if (!isGm && fresh.length) {
      const h = fresh[fresh.length - 1];
      setHandoutNotice({ id: h.id, title: h.title, ts: Date.now() });
      if (chatSoundEnabledRef.current) playChatNotificationChime();
    }
  }, [myHandouts, isGm]);
  useEffect(() => {
    if (!handoutNotice) return;
    const t = setTimeout(() => setHandoutNotice(null), 9000);
    return () => clearTimeout(t);
  }, [handoutNotice]);

  // GM이 '모두에게 띄우기'를 누르면 볼 수 있는 사람 화면에 바로 열림
  useEffect(() => {
    receiveHandoutPushRef.current = (push) => {
      if (!push || !push.id || push.id === lastHandoutPushIdRef.current) return;
      if (Date.now() - Number(push.ts || 0) > 15000) return;
      lastHandoutPushIdRef.current = push.id;
      const ho = handouts.find((h) => h.id === push.handoutId);
      if (ho && canSeeHandout(ho)) {
        setHandoutSelectionText('');
        setActiveHandoutId(ho.id);
      }
    };
  }, [handouts, canSeeHandout]);
  const pushHandoutToAll = useCallback(
    (ho) => {
      const push = { id: `hop-${Date.now()}`, handoutId: ho.id, ts: Date.now() };
      lastHandoutPushIdRef.current = push.id;
      syncMetaDoc('handout_push', { handoutPush: push });
      showToast(`'${ho.title}'을(를) 볼 수 있는 사람 화면에 띄웠어요.`);
    },
    [syncMetaDoc, showToast]
  );
  pushHandoutToAllRef.current = pushHandoutToAll;

  const getCustomBgStyle = (url, fallbackOpacity = 1) =>
    url
      ? {
          backgroundImage: gameThemeEnabled
            ? `linear-gradient(var(--ov-rgba, rgba(7,14,26,0.55)), var(--ov-rgba, rgba(7,14,26,0.55))), url("${url}")`
            : `linear-gradient(rgba(255,255,255,${fallbackOpacity}), rgba(255,255,255,${fallbackOpacity})), url("${url}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : undefined;

  /* ---- ★ v9: 디자인 (방 기본값 + 내 설정) ---- */
  const effectiveSkin = useMemo(() => {
    const out = { ...(roomTheme.images || {}) };
    Object.entries(personalUiTheme || {}).forEach(([k, v]) => {
      if (k !== 'themeVars' && v) out[k] = v;
    });
    return out;
  }, [roomTheme, personalUiTheme]);
  const [roomPreviewVars, setRoomPreviewVars] = useState(null);
  const effectiveThemeVars = useMemo(
    () =>
      roomPreviewVars
        ? { ...roomPreviewVars }
        : { ...(roomTheme.vars || {}), ...(personalUiTheme?.themeVars || {}) },
    [roomTheme, personalUiTheme, roomPreviewVars]
  );
  const themeRootStyle = useMemo(() => {
    if (!gameThemeEnabled) return undefined;
    const st = buildThemeCssVars(effectiveThemeVars);
    const layer = (url) =>
      url ? `linear-gradient(var(--ov-rgba), var(--ov-rgba)), url("${url}") center / cover no-repeat` : undefined;
    if (effectiveSkin.stageBg) st['--stage-bg'] = layer(effectiveSkin.stageBg);
    if (effectiveSkin.sheetBg) st['--sheet-bg'] = layer(effectiveSkin.sheetBg);
    if (effectiveSkin.windowBg) st['--window-bg'] = layer(effectiveSkin.windowBg);
    return st;
  }, [gameThemeEnabled, effectiveThemeVars, effectiveSkin]);
  const themeFlags = useMemo(() => {
    const t = sanitizeThemeVars(effectiveThemeVars);
    return { deco: t.deco === false ? '0' : '1', marks: t.marks === false ? '0' : '1' };
  }, [effectiveThemeVars]);
  const savePersonalTheme = useCallback(async (next) => {
    setPersonalUiTheme(next);
    await idbSet('personalUiTheme', next);
  }, []);
  const saveStartPage = useCallback(
    (sp) => {
      const clean = normalizeStartPage(sp);
      const json = JSON.stringify(clean);
      if (json.length > 950000) {
        showToast('배경 · 스티커 용량이 너무 커서 저장하지 못했어요. 일부를 줄이거나 지워 주세요. (Storage를 켜면 훨씬 여유로워요)');
        return;
      }
      setStartPage(clean);
      if (roomId) saveStartPageCache(roomId, clean);
      syncMetaDoc('startpage', { startPageJson: json });
      showToast('시작 페이지를 저장했어요. 이 방 코드로 들어오는 모두에게 적용돼요.');
    },
    [roomId, syncMetaDoc, showToast]
  );
  useEffect(() => {
    try {
      localStorage.setItem('vtt_boot_cfg', JSON.stringify(normalizeBoot(startPage && startPage.boot)));
    } catch {
      /* 용량 초과 등은 무시 */
    }
  }, [startPage]);
  const uploadStartBg = useCallback(
    async (file) => (file ? await storeImage(file, 'theme', [1600, 1000, 0.82, true], 2400) : ''),
    [storeImage]
  );
  const uploadStartSticker = useCallback(
    async (file) => {
      if (!file) return '';
      let url = await storeImage(file, 'theme', [900, 900, 0.85, false], 1600);
      if (url && String(url).startsWith('data:') && url.length > 250000) {
        try {
          url = await compressImageFileToDataUrl(file, 480, 480, 0.8, false);
        } catch {
          /* 아래 크기 검사 */
        }
        if (!url || url.length > 250000) {
          showToast('이미지가 커서 붙이지 못했어요. 더 작은 이미지를 쓰거나 Storage를 켜 주세요.');
          return '';
        }
      }
      return url;
    },
    [storeImage, showToast]
  );
  const setThemeImage = useCallback(
    async (key, file, scope) => {
      if (scope === 'room') {
        const url = file ? await storeImage(file, 'theme', [1600, 1000, 0.8, true], 2400) : '';
        const next = { ...roomTheme, images: { ...(roomTheme.images || {}), [key]: url } };
        if (!url) delete next.images[key];
        setRoomTheme(next);
        syncMetaDoc('theme', { roomTheme: next });
        showToast(file ? '방 전체 디자인 이미지를 바꿨어요.' : '방 전체 디자인 이미지를 지웠어요.');
        return;
      }
      const next = { ...personalUiTheme };
      if (file) next[key] = await compressImageFileToDataUrl(file, 1920, 1200, 0.84, false);
      else delete next[key];
      await savePersonalTheme(next);
    },
    [roomTheme, personalUiTheme, storeImage, syncMetaDoc, showToast, savePersonalTheme]
  );
  /** 저장해 둔 디자인 템플릿 적용 (내 화면 / 방 전체) */
  const applyUiTemplate = useCallback(
    async (tpl, scope) => {
      const imgs = { ...(tpl.images || {}) };
      if (scope === 'room') {
        const out = {};
        for (const [k, v] of Object.entries(imgs)) {
          if (!v) continue;
          if (String(v).startsWith('data:')) {
            try {
              const blob = await (await fetch(v)).blob();
              out[k] = await storeImage(new File([blob], `${k}.png`, { type: blob.type || 'image/png' }), 'theme', [1600, 1000, 0.8, true], 2400);
            } catch { /* 올리지 못한 이미지는 건너뜀 */ }
          } else out[k] = v;
        }
        const next = { ...roomTheme, vars: tpl.vars, images: out };
        setRoomTheme(next);
        syncMetaDoc('theme', { roomTheme: next });
        showToast(`방 전체에 '${tpl.name}' 디자인을 적용했어요.`);
        return;
      }
      await savePersonalTheme({ ...imgs, themeVars: tpl.vars });
      showToast(`'${tpl.name}' 디자인을 내 화면에 적용했어요.`);
    },
    [roomTheme, storeImage, syncMetaDoc, showToast, savePersonalTheme]
  );
  useEffect(() => {
    try {
      localStorage.setItem('arkham_vtt_last_room_theme_v1', JSON.stringify(roomTheme || {}));
    } catch {
      // 용량 초과 등은 무시 (시작 화면 배경만 못 기억함)
    }
  }, [roomTheme]);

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

  // Handle Login Submission
  // Handle Login Submission (Server Check + SHA-256 GM Hash + Device Heartbeat)
  const handleSeatLogin = async (e) => {
    e.preventDefault();
    const cleanRoom = (roomIdInput || '').trim() || 'arkham-mansion-01';
    try {
      localStorage.setItem('vtt_last_room', cleanRoom);
    } catch {
      /* 무시 */
    }
    const submittedCode = (gmCodeInput || '').trim();

    let serverSeats = {};
    let serverGmHash = '';
    let serverGmPlain = '';
    let stageExisted = false;

    if (db) {
      try {
        const [seatsSnap, stageSnap] = await Promise.all([
          getDoc(
            doc(
              db,
              'artifacts',
              APP_NAMESPACE,
              'public',
              'data',
              `room_${cleanRoom}_meta`,
              'seats'
            )
          ),
          getDoc(
            doc(
              db,
              'artifacts',
              APP_NAMESPACE,
              'public',
              'data',
              `room_${cleanRoom}_meta`,
              'stage'
            )
          ),
        ]);
        if (seatsSnap.exists() && seatsSnap.data()?.loggedInSeats) {
          serverSeats = seatsSnap.data().loggedInSeats;
          setLoggedInSeats(serverSeats);
        }
        if (stageSnap.exists()) {
          stageExisted = true;
          const st = stageSnap.data();
          if (st?.gmPasscodeHash) serverGmHash = String(st.gmPasscodeHash);
          if (st?.gmPasscode) serverGmPlain = String(st.gmPasscode);
        }
      } catch {
        // 오프라인/최초 방 생성 시 진행
      }
    }

    let computedHash = '';
    if (selectedSeat === 'gm') {
      if (!submittedCode) {
        setAuthError('GM 입장 코드를 입력해 주세요.');
        return;
      }
      computedHash = await hashGmPasscode(cleanRoom, submittedCode);
      if (serverGmHash) {
        if (computedHash !== serverGmHash) {
          setAuthError('GM 인증 코드가 일치하지 않습니다.');
          return;
        }
      } else if (serverGmPlain) {
        if (submittedCode !== serverGmPlain) {
          setAuthError('GM 인증 코드가 일치하지 않습니다.');
          return;
        }
      }
    }

    // 150초 이내 하트비트가 남아있는 다른 기기의 동시 접속 차단
    const existingSeat = serverSeats[selectedSeat];
    const isOccupiedByOther =
      existingSeat &&
      existingSeat.ts &&
      Date.now() - Number(existingSeat.ts) < 150 * 1000 &&
      existingSeat.deviceId &&
      existingSeat.deviceId !== deviceIdRef.current;

    if (isOccupiedByOther) {
      setAuthError(
        `현재 다른 기기('${existingSeat.nickname}')가 ${selectedSeat.toUpperCase()} 좌석을 사용 중입니다.`
      );
      return;
    }

    setAuthError('');
    // ★ v7: GM 권한 증명 (보안 규칙이 이 문서로 GM을 확인). 규칙을 아직 안 바꿨어도 문제없이 진행.
    if (selectedSeat === 'gm' && db && auth?.currentUser && computedHash) {
      const uid = auth.currentUser.uid;
      const metaBase = ['artifacts', APP_NAMESPACE, 'public', 'data'];
      const stageRef = doc(db, ...metaBase, `room_${cleanRoom}_meta`, 'stage');
      const gmAuthRef = doc(db, ...metaBase, `room_${cleanRoom}_gmauth`, uid);
      try {
        if (!stageExisted || !serverGmHash) {
          await setDoc(
            stageRef,
            { gmPasscodeHash: computedHash, gmPasscode: deleteField(), gmOwnerUid: gmOwnerUid || uid },
            { merge: true }
          );
        }
        await setDoc(gmAuthRef, { room: cleanRoom, hash: computedHash, ts: Date.now() });
      } catch (err) {
        if (err?.code === 'permission-denied') {
          showToast('⚠️ 서버에서 GM 권한 확인이 거절됐어요. 장면·패널 저장이 막힐 수 있어요. 보안 규칙 안내를 확인해 주세요.');
        }
      }
    }

    const seatMeta = SEAT_LIST.find((s) => s.id === selectedSeat) || SEAT_LIST[1];
    const stableUserId = `uid-${cleanRoom}-${selectedSeat}`;
    const userObj = {
      id: stableUserId,
      deviceId: deviceIdRef.current,
      roomId: cleanRoom,
      role: selectedSeat,
      nickname: nicknameInput.trim() || seatMeta.roleName,
    };

    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(userObj));
    } catch {
      // Ignore
    }

    const seatEntry = {
      userId: stableUserId,
      deviceId: deviceIdRef.current,
      nickname: userObj.nickname,
      ts: Date.now(),
    };
    const nextSeats = { ...serverSeats, [selectedSeat]: seatEntry };
    setLoggedInSeats(nextSeats);
    setCurrentUser(userObj);

    const defaultChar = Object.values(characters).find(
      (c) => c.ownerSeat === selectedSeat
    );
    if (defaultChar) setActiveCharId(defaultChar.id);

    // ★ cleanRoom을 직접 넘겨 엉뚱한 방에 기록되지 않도록 방지
    syncMetaDoc('seats', { loggedInSeats: { [selectedSeat]: seatEntry } }, cleanRoom);
    if (selectedSeat === 'gm' && computedHash) {
      setGmPasscode(computedHash);
      const stagePatch = {
        gmPasscodeHash: computedHash,
        gmPasscode: deleteField(),
      };
      if (firebaseUser?.uid && !gmOwnerUid) {
        setGmOwnerUid(firebaseUser.uid);
        stagePatch.gmOwnerUid = firebaseUser.uid;
      }
      syncMetaDoc('stage', stagePatch, cleanRoom);
    }
  };

    // 60초마다 현재 좌석 점유 하트비트 갱신 (탭을 그냥 닫으면 150초 후 자동 해제)
    useEffect(() => {
        if (!currentUser || !roomId) return;
        const sendHeartbeat = () => {
            syncMetaDoc(
                'seats',
                {
                    loggedInSeats: {
                        [userRole]: {
                            userId: currentUser.id,
                            deviceId: deviceIdRef.current,
                            nickname: currentUser.nickname,
                            ts: Date.now(),
                        },
                    },
                },
                roomId
            );
        };
        const interval = setInterval(sendHeartbeat, 60 * 1000);
        return () => clearInterval(interval);
    }, [currentUser, roomId, userRole, syncMetaDoc]);

  // Full Room Backup Export
  const exportRoomBackupJson = async () => {
    // 화면에는 최근 300개만 불러오므로, 백업은 서버의 전체 채팅을 받아서 저장
    let allMessages = messages;
    if (db && roomId) {
      try {
        const snap = await getDocs(
          collection(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`)
        );
        const list = snap.docs.map((d) => d.data());
        if (list.length) {
          list.sort((a, b) => (a.seq || 0) - (b.seq || 0));
          allMessages = list;
        }
      } catch {
        /* 실패하면 화면에 있는 메시지로 저장 */
      }
    }
    const backup = {
      exportedAt: new Date().toISOString(),
      roomId,
      roomTitle,
      characters,
      messages: allMessages,
      handouts,
      scenes,
      activeSceneId,
      roundCount,
      channels,
      cutinPresets,
      bgmPlaylist,
      turnEntries,
      panels,
      sharedStandings,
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
     RENDER 1: SEAT LOGIN GATE (SWISS-TECH COBALT & OBSIDIAN TERMINAL)
     ========================================================================== */
  if (!currentUser) {
    const loginCard = (
        <div className="w-full max-w-md bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden relative z-10">
          <div className="px-6 pt-6 pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
            <div>
              {startPage.kicker ? <p className="text-xs text-slate-500">{startPage.kicker}</p> : null}
              <h1 className="text-xl font-bold tracking-tight mt-0.5">{startPage.title}</h1>
            </div>
            <span
              className={`px-2 py-0.5 text-[11px] font-bold border rounded ${
                hasFirebaseConfig
                  ? 'bg-[#0047ff]/10 text-[#0047ff] border-[#0047ff]/30'
                  : 'bg-amber-50 text-amber-700 border-amber-300'
              }`}
            >
              {hasFirebaseConfig ? '온라인' : '로컬 모드'}
            </span>
          </div>

          {startPage.notice ? (
            <div className="px-6 pt-4 text-[12px] text-slate-600 whitespace-pre-wrap leading-relaxed">
              {startPage.notice}
            </div>
          ) : null}

          <form onSubmit={handleSeatLogin} className="p-6 space-y-4 text-xs relative">

            <div>
              <label className="block font-extrabold text-slate-800 mb-1 flex items-center justify-between">
                <span>세션 방 코드 (실시간 멀티 동기화 키)</span>
              </label>
              <input
                type="text"
                value={roomIdInput}
                onChange={(e) => setRoomIdInput(e.target.value)}
                placeholder="예: arkham-mansion-01"
                className="w-full bg-[#f4f6fa] border-2 border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:outline-none focus:border-[#0047ff]"
              />
            </div>

            <div>
              <label className="block font-extrabold text-slate-800 mb-1.5 flex items-center justify-between">
                <span>참여 좌석 선택</span>
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {SEAT_LIST.map((seat, idx) => {
                  const active = selectedSeat === seat.id;
                  return (
                    <button
                      key={seat.id}
                      type="button"
                      onClick={() => {
                        setSelectedSeat(seat.id);
                        setAuthError('');
                      }}
                      className={`py-2 border-2 font-black text-xs transition flex flex-col items-center gap-0.5 relative ${
                        active
                          ? 'bg-[#0047ff] text-white border-[#0a0d14] shadow-[3px_3px_0px_#0a0d14]'
                          : 'bg-[#f4f6fa] hover:bg-blue-50 text-slate-800 border-slate-300'
                      }`}
                    >
                      <span className="font-mono">{seat.label}</span>
                      <span
                        className={`text-[9px] font-bold ${
                          active ? 'text-blue-100' : 'text-slate-400'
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
                <label className="block font-extrabold text-slate-800 mb-1">
                  GM 키퍼 인증 코드
                </label>
                <input
                  type="password"
                  value={gmCodeInput}
                  onChange={(e) => setGmCodeInput(e.target.value)}
                  placeholder="키퍼 전용 인증 코드를 입력하세요"
                  className="w-full bg-[#f4f6fa] border-2 border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 focus:outline-none focus:border-[#0047ff]"
                />
              </div>
            )}

            <div>
              <label className="block font-extrabold text-slate-800 mb-1">
                플레이어 닉네임 (선택)
              </label>
              <input
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="비워두면 좌석 기본 이름으로 입장합니다"
                className="w-full bg-[#f4f6fa] border-2 border-slate-300 px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0047ff]"
              />
            </div>

            {authError && (
              <div className="p-2.5 bg-rose-50 border-l-4 border-rose-600 text-rose-800 font-bold">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 bg-[#0047ff] hover:bg-[#0036cc] text-white font-black text-sm border-2 border-[#0a0d14] shadow-[4px_4px_0px_#0a0d14] transition flex items-center justify-between px-4 tracking-wide"
            >
              <span>{startPage.buttonLabel}</span>
            </button>

          </form>
        </div>
    );
    const stageW = 1600;
    const stageAr = startPage.ar || 16 / 9;
    const stageH = stageW / stageAr;
    const stageScale =
      startPage.fit === 'cover'
        ? Math.max(vpSize.w / stageW, vpSize.h / stageH)
        : Math.min(vpSize.w / stageW, vpSize.h / stageH);
    const stagePlace = startPage.align === 'left' ? 'flex-start' : startPage.align === 'right' ? 'flex-end' : 'center';
    return (
      <div
        style={{
          ...(themeRootStyle || {}),
          ...(!startPage.bg && effectiveSkin.loginBg
            ? {
                backgroundImage: `linear-gradient(rgba(236,239,244,0.55), rgba(236,239,244,0.55)), url("${effectiveSkin.loginBg}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {}),
          ...(startPage.align === 'left'
            ? { justifyContent: 'flex-start', paddingLeft: '8vw' }
            : startPage.align === 'right'
            ? { justifyContent: 'flex-end', paddingRight: '8vw' }
            : {}),
        }}
        data-deco={themeFlags.deco}
        data-marks={themeFlags.marks}
        className={`${
          gameThemeEnabled ? 'gamefx ' : ''
        }min-h-screen w-full blueprint-grid-bg flex items-center justify-center p-4 font-sans text-slate-900 relative overflow-hidden`}
      >
        <style>{GAME_THEME_CSS}</style>
        {startPage.fit === 'off' ? (
          <>
            <StartStage sp={startPage} front={false} bgUrl={startPage.bg} />
            {loginCard}
            <StartStage sp={startPage} front bgUrl="" />
          </>
        ) : (
          <div
            data-start-stage
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: stageW,
              height: stageH,
              transform: `translate(-50%, -50%) scale(${stageScale})`,
              transformOrigin: 'center center',
              overflow: 'hidden',
              boxShadow: startPage.fit === 'contain' ? '0 0 0 1px rgba(15,23,42,.12), 0 14px 44px rgba(15,23,42,.2)' : undefined,
              ...(startPage.bg
                ? {
                    backgroundImage: `linear-gradient(rgba(236,239,244,${startPage.overlay}), rgba(236,239,244,${startPage.overlay})), url("${startPage.bg}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : {}),
            }}
          >
            <StickerLayer stickers={startPage.stickers} front={false} />
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: stagePlace, padding: '0 8%', zIndex: 10 }}>
              <div style={{ width: 448 }}>{loginCard}</div>
            </div>
            <StickerLayer stickers={startPage.stickers} front />
          </div>
        )}
      </div>
    );
  }

  /* ==========================================================================
     RENDER 2: MAIN VTT WORKSPACE (SWISS-TECH COBALT & OBSIDIAN BLUEPRINT UI)
     ========================================================================== */
  return (
    <div
      style={themeRootStyle}
      data-deco={themeFlags.deco}
      data-marks={themeFlags.marks}
      className={`${
        gameThemeEnabled ? 'gamefx ' : ''
      }h-screen w-screen overflow-hidden flex flex-col blueprint-grid-bg text-slate-900 font-sans select-none`}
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

      {/* Persistent Audio Element */}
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
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[9500] px-4 py-2 bg-[#0a0d14]/95 text-white text-xs font-extrabold shadow-[4px_4px_0px_#0047ff] border-2 border-[#0047ff] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Firestore Sync Error Banner */}
      {firestoreSyncStatus === 'error' && (
        <div className="fixed top-14 right-4 z-50 max-w-sm bg-rose-50 border-2 border-rose-600 p-3 shadow-lg text-xs text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-black">실시간 동기화 오류</div>
            <div className="text-[11px] leading-snug">{firestoreErrorMsg}</div>
            <button
              type="button"
              onClick={() => setSyncRetryTick((t) => t + 1)}
              className="px-2.5 py-1 bg-rose-600 text-white font-bold text-[10px]"
            >
              재연결 시도
            </button>
          </div>
        </div>
      )}

      {/* ======================================================================
          TOP NAVIGATION BAR (OBSIDIAN & COBALT BLUEPRINT HEADER)
          ====================================================================== */}
      <header
        onClick={() => {
          if (uiEditMode) setDesignEditorOpen(true);
        }}
        style={getCustomBgStyle(effectiveSkin.topBarBg, 0.9)}
        className={`h-12 px-2 sm:px-3 bg-[#0a0d14] text-white border-b-2 border-[#0047ff] flex items-center justify-between gap-1.5 shrink-0 ${focusMenuOpen ? 'z-[95]' : 'z-30'} ${
          uiEditMode ? 'ring-2 ring-inset ring-sky-400 cursor-pointer' : ''
        }`}
      >
        {/* Left: GM-Editable Room Title, Sync Badge & Clickable 5-Seat 1:1 Whisper Badges */}
        <div className="flex items-center gap-2 min-w-0">
          {effectiveSkin.emblem && <img src={effectiveSkin.emblem} alt="" className="emblem-img shrink-0" />}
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
                className="bg-slate-900 border border-[#0047ff] px-2 py-0.5 text-xs font-extrabold text-white w-48 focus:outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 bg-[#0047ff] text-white text-[10px] font-extrabold"
              >
                저장
              </button>
              <button
                type="button"
                onClick={() => setEditingRoomTitle(false)}
                className="px-1.5 py-0.5 bg-slate-700 text-slate-200 text-[10px]"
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
              className={`flex items-center gap-2 font-black text-xs sm:text-sm text-white truncate ${
                isGm ? 'cursor-pointer hover:text-sky-300 group' : ''
              }`}
            >

              <span className="truncate max-w-[140px] sm:max-w-[230px]">
                {roomTitle}
              </span>
              {isGm && (
                <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-sky-400 shrink-0" />
              )}
            </div>
          )}

          {/* Sync Status Pill */}
          <span
            className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-extrabold border shrink-0 ${
              firestoreSyncStatus === 'connected'
                ? 'bg-[#0047ff]/20 text-sky-300 border-[#0047ff]'
                : firestoreSyncStatus === 'error'
                ? 'bg-rose-950/80 text-rose-300 border-rose-500'
                : 'bg-slate-800 text-amber-300 border-amber-500/50'
            }`}
          >
            {firestoreSyncStatus === 'connected' ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            <span>
              {firestoreSyncStatus === 'connected'
                ? `온라인 · ${roomId}`
                : firestoreSyncStatus === 'error'
                ? '동기화 오류'
                : `로컬 · ${roomId}`}
            </span>
          </span>

          {/* 5 Seat Indicators (Click Any Other Seat to Open/Switch 1:1 Whisper Tab) */}
          <div className="hidden lg:flex items-center gap-1 pl-1">
            {SEAT_LIST.map((seat) => {
                            const seatInfo = loggedInSeats[seat.id];
              const occupied =
                seat.id === userRole ||
                Boolean(
                  seatInfo &&
                    seatInfo.ts &&
                    Date.now() - Number(seatInfo.ts) < 150 * 1000
                );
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
                  className={`px-2 py-0.5 text-[10px] font-mono font-black border flex items-center gap-1 transition ${
                    occupied
                      ? 'bg-[#0047ff] text-white border-sky-400/60'
                      : 'bg-white/5 text-slate-400 border-white/15 hover:border-[#0047ff]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 ${
                      occupied ? 'bg-cyan-300' : 'bg-slate-500'
                    }`}
                  />
                  {seat.label}
                </button>
              );
            })}
          </div>

          {/* 진행도: 좌석 버튼 오른쪽 (GM이 공개한 경우 모든 플레이어에게 표시) */}
          {scenarioProgressView && (
            <div
              className="progress-bar-head hidden lg:flex items-center gap-2 ml-1 pl-3 border-l border-slate-300 text-[11px] min-w-0"
              title="현재 시나리오 진행도"
            >
              <span className="truncate max-w-[200px] font-bold text-slate-700">
                {scenarioProgressView.chapterTotal > 0
                  ? `${Math.max(1, (scenarioProgressView.chapterIdx ?? 0) + 1)}장 / ${scenarioProgressView.chapterTotal} · ${scenarioProgressView.chapterTitle || ''}`
                  : '진행도'}
              </span>
              <span className="progress-track relative w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
                <span
                  className="progress-fill absolute left-0 top-0 h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${scenarioProgressView.pct || 0}%` }}
                />
              </span>
              <span className="font-mono text-slate-500 shrink-0">{scenarioProgressView.pct || 0}%</span>
            </div>
          )}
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
            className={`px-2 sm:px-2.5 py-1 text-[11px] font-extrabold border flex items-center gap-1 transition ${
              logViewerOpen
                ? 'bg-[#0047ff] text-white border-sky-400'
                : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/20'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">로그 뷰어</span>
          </button>

          {/* Multi-Synced BGM Player Button & Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBgmPopoverOpen((v) => !v);
              }}
              className={`px-2 sm:px-2.5 py-1 text-[11px] font-extrabold border flex items-center gap-1 transition ${
                activeYoutubeId || directAudioUrl || synthBgmActive
                  ? 'bg-[#0047ff] text-white border-sky-400'
                  : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/20'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="max-w-[84px] sm:max-w-[110px] truncate">
                {activeYoutubeTitle ||
                  (synthBgmActive ? '앰비언트 재생중' : 'BGM 플레이어')}
              </span>
            </button>

            {activeYoutubeId &&
              ytHost &&
              createPortal(
                <div
                  style={
                    fvMounted
                      ? {
                          position: 'absolute',
                          inset: 0,
                          zIndex: 34,
                          pointerEvents: 'none',
                          containerType: 'size',
                          opacity: fvOpacity,
                          transition: 'opacity 1s ease',
                        }
                      : bgmPopoverOpen
                      ? { position: 'fixed', top: '56px', right: '24px', width: '300px', height: '168px', zIndex: 60, pointerEvents: 'auto' }
                      : { position: 'fixed', left: '-9999px', top: '-9999px', width: '200px', height: '120px' }
                  }
                  className={`overflow-hidden bg-black ${fvMounted ? '' : 'shadow-xl border-2 border-[#0047ff]'}`}
                >
                  <iframe
                    ref={ytIframeRef}
                    key={`${activeYoutubeId}-${bgmLoop}-${bgmSeekOffsetSec}-${bgmUserUnlocked}`}
                    title="Synced YouTube BGM"
                    width="100%"
                    height="100%"
                    onLoad={onYtLoad}
                    style={
                      fvMounted && focusVideoCover
                        ? {
                            position: 'absolute',
                            left: '50%',
                            top: '50%',
                            width: 'max(100cqw, 177.78cqh)',
                            height: 'max(56.25cqw, 100cqh)',
                            transform: 'translate(-50%, -50%)',
                            border: 0,
                            transition: 'opacity .4s linear',
                          }
                        : { border: 0, transition: 'opacity .4s linear' }
                    }
                    src={`https://www.youtube.com/embed/${activeYoutubeId}?autoplay=1&enablejsapi=1&loop=${
                      bgmLoop ? 1 : 0
                    }&playlist=${activeYoutubeId}&start=${bgmSeekOffsetSec}`}
                    allow="autoplay; encrypted-media"
                  />
                </div>,
                ytHost
              )}

            {bgmPopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  marginTop: activeYoutubeId ? '176px' : '6px',
                }}
                className="absolute right-0 w-80 bg-white text-slate-900 border-2 border-[#0a0d14] shadow-[6px_6px_0px_#0047ff] p-3 z-50 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span className="font-black text-[#0047ff] flex items-center gap-1">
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

                {/* Autoplay Unlock Button + Local Volume Slider */}
                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setBgmUserUnlocked((v) => !v);
                      if (audioElemRef.current) {
                        audioElemRef.current.play().catch(() => {});
                      }
                      showToast('오디오 재생을 활성화했습니다.');
                    }}
                    className="px-2 py-1 bg-[#0047ff] text-white font-extrabold text-[10px] shrink-0"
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
                      className="w-full accent-[#0047ff]"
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
                        className={`px-2 py-1 font-extrabold text-[10px] border flex items-center gap-1 ${
                          bgmLoop
                            ? 'bg-[#0047ff] text-white border-[#0047ff]'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        <Repeat className="w-3 h-3" />
                        <span>{bgmLoop ? '반복 ON' : '1회 재생'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleSynthBgm}
                        className={`px-2 py-1 border text-[10px] font-extrabold ${
                          synthBgmActive
                            ? 'bg-[#0a0d14] text-white border-[#0a0d14]'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {synthBgmActive ? '드론 끄기' : '저음 드론'}
                      </button>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newYoutubeTitle}
                          onChange={(e) => setNewYoutubeTitle(e.target.value)}
                          placeholder="곡 제목"
                          className="w-24 bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
                        />
                        <input
                          type="text"
                          value={newYoutubeUrl}
                          onChange={(e) => setNewYoutubeUrl(e.target.value)}
                          placeholder="유튜브 또는 MP3 URL..."
                          className="flex-1 bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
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
                          className="px-2 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
                        >
                          추가
                        </button>
                      </div>
                    </div>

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
                            className={`px-2.5 py-1.5 border flex items-center justify-between gap-1.5 cursor-pointer transition ${
                              playing
                                ? 'bg-blue-50 border-[#0047ff] text-[#0047ff] font-extrabold'
                                : 'bg-white border-slate-200 hover:border-[#0047ff]'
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
                                  className="flex-1 bg-white border border-[#0047ff] px-1.5 py-0.5 text-[11px]"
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
                                  className="px-1.5 py-0.5 bg-[#0047ff] text-white text-[10px]"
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
                                  className="p-1 text-slate-400 hover:text-[#0047ff]"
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
                            className="px-2 py-1 bg-slate-100 hover:bg-blue-50 border border-slate-300 text-[10px] font-bold text-slate-700"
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
                          className="ml-auto px-2.5 py-1 bg-rose-600 text-white font-bold text-[10px]"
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
              boardDropPosRef.current = null;
              setAssetLibraryOpen((v) => !v);
            }}
            title="패널 · 스크린 · 스탠딩 · 장면 그림을 한눈에"
            className={`hidden md:flex px-2.5 py-1 text-[11px] font-extrabold border items-center gap-1 ${
              assetLibraryOpen ? 'bg-[#0047ff] text-white border-sky-400' : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/20'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>이미지함</span>
          </button>

          {/* GM: 관리자 콘솔 / 플레이어: 허용된 경우에만 '내 화면 꾸미기' */}
          {(isGm || allowPlayerEdit) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isGm) {
                  if (!adminOpen) openAdmin('design');
                  else if (adminWinRef.current && !adminWinRef.current.closed) {
                    try {
                      adminWinRef.current.focus();
                    } catch {
                      /* 무시 */
                    }
                  } else closeAdmin();
                } else {
                  setDesignEditorOpen((v) => !v);
                }
              }}
              className={`hidden md:flex px-2.5 py-1 text-[11px] font-extrabold border items-center gap-1 ${
                adminOpen || uiEditMode || designEditorOpen
                  ? 'bg-[#0047ff] text-white border-sky-400'
                  : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/20'
              }`}
            >
              {isGm ? <ShieldAlert className="w-3.5 h-3.5" /> : <Palette className="w-3.5 h-3.5" />}
              <span>{isGm ? '관리자' : 'UI 디자인'}</span>
            </button>
          )}

          {/* GM Exclusive Controls */}
          {isGm && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setScenarioWindowOpen((v) => !v);
                }}
                className={`px-2 py-1 text-[11px] font-extrabold border flex items-center gap-1 transition ${
                  scenarioWindowOpen
                    ? 'bg-[#0047ff] text-white border-sky-400'
                    : 'bg-[#0047ff]/25 hover:bg-[#0047ff]/40 text-sky-200 border-[#0047ff]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>시나리오</span>
              </button>

              <div className="relative flex items-stretch">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCinemaFocus();
                  }}
                  title={`연출 집중 모드 (Tab) · 지금 설정: ${focusCloseChat ? '채팅까지 닫기' : '채팅은 남기기'}`}
                  className={`px-2 py-1 text-[11px] font-extrabold border flex items-center gap-1 transition ${
                    cinemaFocusMode
                      ? 'bg-[#0047ff] text-white border-sky-400'
                      : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/20'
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
                  title="연출 집중 방식 고르기"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusMenuOpen((v) => !v);
                  }}
                  className="px-1 border border-l-0 border-white/20 bg-white/5 hover:bg-white/15 text-slate-200"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
                {focusMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-1 z-[60] w-60 bg-white border border-slate-300 rounded-md shadow-2xl p-1.5 space-y-1 text-[11px] text-slate-800"
                  >
                    <div className="px-1 text-[11px] font-bold text-slate-500">연출 집중을 켤 때</div>
                    {[
                      [false, '채팅은 남기고 닫기', '단서함 · 상태 카드 · 툴바만 접어요'],
                      [true, '채팅까지 모두 닫기', '맵과 스탠딩만 보이게 해요'],
                    ].map(([closeChat, label, sub]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => toggleCinemaFocus(true, closeChat)}
                        className={`w-full text-left px-2 py-1.5 border ${
                          focusCloseChat === closeChat
                            ? 'border-[#1f4bff] bg-blue-50 text-[#1f4bff]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-black">{label}</div>
                        <div className="text-[10px] text-slate-500">{sub}</div>
                      </button>
                    ))}
                    {cinemaFocusMode && (
                      <button
                        type="button"
                        onClick={() => toggleCinemaFocus(false)}
                        className="w-full px-2 py-1.5 bg-[#1f4bff] text-white font-bold rounded"
                      >
                        연출 집중 끝내기
                      </button>
                    )}
                    <div className="border-t border-slate-200 pt-1.5 space-y-1">
                      <label className="flex items-start gap-1.5 px-1 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[#1f4bff]"
                          checked={focusVideoOn}
                          onChange={(e) => {
                            setFocusVideoOn(e.target.checked);
                            setFocusVideoPref('arkham_vtt_focus_video_v1', e.target.checked ? 'on' : 'off');
                          }}
                        />
                        <span>
                          <span className="font-bold">영상을 화면에 크게 틀기</span>
                          <span className="block text-[10px] text-slate-500">
                            {activeYoutubeId ? '재생 중인 유튜브 영상이 화면에 고정돼요. 대사창 · 컷인 · 주사위는 숨겨져요.' : '지금 재생 중인 영상이 없어요. 상단 BGM 플레이어에서 유튜브 곡을 누르면 돼요.'}
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-1.5 px-1 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[#1f4bff]"
                          checked={focusVideoCover}
                          disabled={!focusVideoOn}
                          onChange={(e) => {
                            setFocusVideoCover(e.target.checked);
                            setFocusVideoPref('arkham_vtt_focus_cover_v1', e.target.checked ? 'cover' : 'fit');
                          }}
                        />
                        <span>
                          <span className="font-bold">빈틈없이 꽉 채우기</span>
                          <span className="block text-[10px] text-slate-500">영상 가장자리가 조금 잘릴 수 있어요.</span>
                        </span>
                      </label>
                    </div>
                    <div className="px-1 text-[10px] text-slate-500">Tab 키는 마지막으로 고른 방식으로 켜요. 플레이어 화면도 같이 바뀌어요.</div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  exportRoomBackupJson();
                }}
                title="방 전체 백업 JSON 저장"
                className="p-1.5 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white border border-white/20"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setResetConfirmOpen(true);
                }}
                title="방 초기화 (채팅만 / 전체)"
                className="p-1.5 bg-white/5 hover:bg-rose-600/30 text-slate-300 hover:text-rose-300 border border-white/20"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {/* Current User Seat Badge & Logout */}
          <div className="flex items-center gap-1 pl-1.5 border-l border-white/20">
            <span className="px-2 py-0.5 bg-[#0047ff] text-white font-mono font-black text-[10px] uppercase">
              {userRole}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const nextSeats = { ...loggedInSeats };
                delete nextSeats[userRole];
                setLoggedInSeats(nextSeats);
                if (db && roomId) {
                  setDoc(
                    doc(
                      db,
                      'artifacts',
                      APP_NAMESPACE,
                      'public',
                      'data',
                      `room_${roomId}_meta`,
                      'seats'
                    ),
                    { loggedInSeats: { [userRole]: deleteField() } },
                    { merge: true }
                  ).catch(() => {});
                }
                try {
                  localStorage.removeItem(SESSION_STORAGE_KEY);
                } catch {
                  // Ignore
                }
                setCurrentUser(null);
              }}
              title="좌석 나가기"
              className="p-1.5 hover:bg-white/15 text-slate-300 hover:text-white"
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
            LEFT DOCK: HANDOUTS & CLUES (BLUEPRINT INDEX ARCHIVE)
            -------------------------------------------------------------------- */}
        {leftDockOpen ? (
          <aside
            onClick={() => {
              if (uiEditMode) setDesignEditorOpen(true);
            }}
            style={{
              width: `${leftDockWidth}px`,
              ...getCustomBgStyle(effectiveSkin.handoutDockBg, 0.92),
            }}
            className={`max-w-[82vw] h-full blueprint-grid-bg border-r-2 border-[#0a0d14] flex flex-col shrink-0 z-20 max-lg:absolute max-lg:left-0 max-lg:top-0 max-lg:z-[70] max-lg:shadow-[8px_0_24px_rgba(0,0,0,0.35)] ${
              uiEditMode ? 'ring-2 ring-inset ring-[#0047ff] cursor-pointer' : ''
            }`}
          >
            <div className="p-3 border-b-2 border-[#0047ff] bg-[#0a0d14] text-white flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 font-black text-xs text-white min-w-0">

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
                      setHoContentHtmlDraft('');
                      setHoVisDraft(['all']);
                      setHoImgDraft('');
                      setHandoutEditorOpen(true);
                    }}
                    className="px-2 py-1 bg-[#0047ff] hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1"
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
                  className="p-1 hover:bg-white/15 text-slate-300"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>


            {/* Filter Tabs */}
            <div className="vtt-tabs px-2 py-1.5 flex flex-wrap gap-1 text-[11px] font-bold bg-white">
              {[
                { id: 'all', label: '전체' },
                { id: 'public', label: '공개 단서' },
                { id: 'secret', label: '비밀 HO' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHandoutFilter(tab.id)}
                  className={`px-2 py-1 transition ${
                    handoutFilter === tab.id
                      ? 'bg-[#0047ff] text-white font-extrabold'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Handout List (Modular Blueprint Index Cards with Large Watermark Numbers) */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 min-w-0">
              {visibleHandouts.map((ho, idx) => {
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
                  ? 'bg-[#0047ff] text-white border-[#0047ff]'
                  : isGmOnly
                  ? 'bg-[#0a0d14] text-rose-300 border-[#0a0d14]'
                  : 'bg-indigo-600 text-white border-indigo-700';
                const isSelected = activeHandoutId === ho.id;
                const isConfirmedByMe = (ho.acknowledgedBy || []).includes(
                  userRole
                );
                const isUnread = !isGm && !seenHandoutIds.includes(ho.id);
                const indexStr = String(idx + 1).padStart(2, '0');

                return (
                  <button
                    key={ho.id}
                    type="button"
                    onClick={() => {
                      setHandoutSelectionText('');
                      setActiveHandoutId(ho.id);
                    }}
                    className={`w-full text-left p-2.5 border-2 transition flex flex-col gap-1.5 min-w-0 blueprint-cut-br relative overflow-hidden group ${
                      isSelected
                        ? 'bg-blue-50 border-[#0047ff] shadow-[3px_3px_0px_#0047ff]'
                        : 'bg-white border-slate-300 hover:border-[#0047ff]'
                    }`}
                  >

                    <div className="flex items-center justify-between gap-1.5 min-w-0 relative z-10">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-black text-[11px] text-[#0047ff]">
                          #{indexStr}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 border text-[10px] font-extrabold shrink-0 ${badgeStyle}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                      {isPublic && (
                        <span className="text-[10px] font-mono font-bold text-slate-500 shrink-0">
                          {isGm
                            ? `${(ho.acknowledgedBy || []).length}/4`
                            : isConfirmedByMe
                            ? '✓ OK'
                            : 'NEW'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 relative z-10 min-w-0 pr-6">
                      {ho.imageUrl && (
                        <img
                          src={ho.imageUrl}
                          alt=""
                          className="w-9 h-9 object-cover border border-slate-300 shrink-0"
                        />
                      )}
                      <div className="text-xs font-extrabold text-slate-900 truncate min-w-0 flex-1">
                        {ho.title}
                      </div>
                      {isUnread && (
                        <span className="px-1 bg-rose-600 text-white text-[9px] font-black shrink-0 animate-pulse">
                          NEW
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="order-[99] px-3 py-1.5 bg-white border-t border-slate-200 text-[11px] text-slate-500">
              {visibleHandouts.length}개 항목
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setLeftDockOpen(true)}
            title="단서함 펼치기"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-30 bg-[#0a0d14] border-2 border-l-0 border-[#0047ff] px-1.5 py-4 shadow-md text-white hover:bg-[#0047ff]"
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
          onDragOver={(e) => {
            if (!isGm) return;
            const types = Array.from(e.dataTransfer?.types || []);
            if (types.includes('text/x-vtt-image') || types.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            if (!isGm) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const at = {
              x: Math.round((e.clientX - rect.left - boardPan.x) / boardZoom),
              y: Math.round((e.clientY - rect.top - boardPan.y) / boardZoom),
            };
            const raw = e.dataTransfer?.getData('text/x-vtt-image');
            if (raw) {
              e.preventDefault();
              try {
                const it = JSON.parse(raw);
                if (it?.url) createPanel(it.url, it.kind === 'screen' ? 'front' : 'back', it.label || '', at);
              } catch {
                /* ignore */
              }
              return;
            }
            const files = Array.from(e.dataTransfer?.files || []).filter((f) => /^image\//.test(f.type || ''));
            if (files.length) {
              e.preventDefault();
              createPanelsFromFiles(files, 'back', at);
            }
          }}
          onContextMenu={(e) => {
            if (e.target.closest('.no-board-zoom')) return;
            if (e.target.closest('input, textarea, select')) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const tokenEl = e.target.closest('[data-char-id]');
            const panelEl = e.target.closest('[data-panel-id]');
            setBoardMenu({
              left: Math.min(e.clientX - rect.left, rect.width - 220),
              top: Math.min(e.clientY - rect.top, rect.height - 300),
              stageX: Math.round((e.clientX - rect.left - boardPan.x) / boardZoom),
              stageY: Math.round((e.clientY - rect.top - boardPan.y) / boardZoom),
              charId: tokenEl?.getAttribute('data-char-id') || null,
              panelId: panelEl?.getAttribute('data-panel-id') || null,
            });
          }}
          onPointerDown={(e) => {
            if (e.button === 2) return;
            if (boardMenu) setBoardMenu(null);
            if (e.target.closest('.no-board-zoom')) return;
            if (spotPopId) setSpotPopId(null);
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
                color: '#0047ff',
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

            setSelectedTokenId(null);
            setSelectedPanelId(null);
            const startX = e.clientX;
            const startY = e.clientY;
            const origPan = { ...boardPan };
            // ★ v10: 터치로 길게 누르면 우클릭 메뉴
            const lpRect = rect;
            const longPress =
              e.pointerType === 'touch'
                ? setTimeout(() => {
                    setBoardMenu({
                      left: Math.min(startX - lpRect.left, lpRect.width - 220),
                      top: Math.min(startY - lpRect.top, lpRect.height - 300),
                      stageX,
                      stageY,
                      charId: null,
                      panelId: null,
                    });
                  }, 600)
                : null;
            const onMove = (mv) => {
              if (longPress && Math.hypot(mv.clientX - startX, mv.clientY - startY) > 8) clearTimeout(longPress);
              setBoardPan({
                x: origPan.x + (mv.clientX - startX),
                y: origPan.y + (mv.clientY - startY),
              });
            };
            const onUp = () => {
              if (longPress) clearTimeout(longPress);
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
          style={{
            backgroundColor: viewScene?.tint || '#f4f6fa',
          }}
          className="flex-1 min-w-0 relative overflow-hidden cursor-grab active:cursor-grabbing"
        >
          {/* Scene Blurred Atmospheric Background Layer */}
          {viewScene?.bgImageUrl && (
            <div
              style={{
                backgroundImage: `url(${viewScene.bgImageUrl})`,
                filter: `blur(${viewScene.bgBlur || 0}px)`,
              }}
              className="absolute inset-0 bg-cover bg-center opacity-75 pointer-events-none scale-105 transition-all duration-500"
            />
          )}

          {/* 업로드한 인장 · 일러스트 (UI 디자인 > 이미지 업로드) */}
          {effectiveSkin.stampArt && (
            <img
              src={effectiveSkin.stampArt}
              alt=""
              className="pointer-events-none absolute right-4 top-14 z-[6] max-h-[42%] max-w-[24%] object-contain opacity-90"
            />
          )}

          {/* Subtle Swiss-Tech Blueprint Stage Corner Frame */}
          <div className="pointer-events-none absolute inset-3 z-10 flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div className="w-4 h-4" />
              <div className="hidden sm:flex items-center gap-2 px-2.5 py-0.5 bg-white/75 backdrop-blur-xs border border-[#0047ff]/30 text-[11px] font-bold text-slate-600">
                <span>{viewScene?.name || '무대'}</span>
                <span className="text-slate-300">·</span>
                <span>{roundCount}라운드</span>
              </div>
              <div className="w-4 h-4" />
            </div>
            <div className="flex items-end justify-between">
              <div className="w-4 h-4" />
              <div className="w-4 h-4" />
            </div>
          </div>

          {/* Top-Left Investigator Quick Status HUD — ★ v10: 눌러서 펼치고 ▲▼ 조절 */}
          {topHudOpen && !turnTrackerActive && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-3 left-3 z-20 flex flex-col gap-1.5 max-h-[calc(100%-5rem)] overflow-y-auto pr-1"
            >
              {(() => {
                const list = Object.values(characters).filter((c) => c.ownerSeat !== 'gm');
                if (list.length < 2) return null;
                const allOpen = list.every((c) => hudExpanded[c.id]);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const next = {};
                      if (!allOpen) list.forEach((c) => (next[c.id] = true));
                      setHudExpanded(next);
                    }}
                    className="self-start px-2 py-0.5 bg-[#0a0d14]/80 text-white text-[9px] font-black border border-white/20 hover:bg-[#0047ff]"
                  >
                    {allOpen ? '▴ 모두 접기' : '▾ 모두 펼치기'}
                  </button>
                );
              })()}
              {Object.values(characters)
                .filter((c) => c.ownerSeat !== 'gm')
                .map((ch, idx) => (
                  <QuickStatusCard
                    key={ch.id}
                    ch={ch}
                    idx={idx}
                    portrait={getTokenUrl(ch.id) || getStandingUrl(ch.id, ch.expression || 'normal')}
                    canEdit={isGm || ch.ownerSeat === userRole}
                    expanded={Boolean(hudExpanded[ch.id])}
                    onToggle={() =>
                      setHudExpanded((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))
                    }
                    onOpenSheet={() => openSheetFor(ch.id)}
                    onOpenPalette={() => {
                      setActiveCharId(ch.id);
                      setRightChatOpen(true);
                      setPaletteOpen(true);
                    }}
                    onAdjust={(key, delta, max) => {
                      const cur = Number(charactersRef.current[ch.id]?.[key]) || 0;
                      const nextVal = Math.max(0, Math.min(Math.max(max, cur), cur + delta));
                      if (nextVal !== cur) patchCharacter(ch.id, { [key]: nextVal });
                    }}
                    onSetValue={(key, val, max) => {
                      const nextVal = Math.max(0, Math.min(Math.max(max, 999), val));
                      patchCharacter(ch.id, { [key]: nextVal }, true);
                    }}
                  />
                ))}
            </div>
          )}

          {/* STAR RAIL STYLE ACTION ORDER TURN TRACKER HUD (UNCHANGED AS REQUESTED) */}
          {turnTrackerActive && topHudOpen && (
            <TurnOrderHUD
              entries={turnEntries}
              activeId={activeTurnCharId}
              round={roundCount}
              characters={characters}
              portraits={turnPortraits}
              portraitTransforms={turnPortraitTransforms}
              standings={mergedStandings}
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
          {diceRollBanner && !fvMounted && (
            <>
              <DiceRoller
                key={`canvas-${diceRollBanner.id}`}
                rollId={diceRollBanner.id}
                total={diceRollBanner.total}
                dieSides={diceRollBanner.dieSides || 100}
                rolls={diceRollBanner.rolls || []}
                extraTens={diceRollBanner.extraTens || []}
                onSettled={() => setDiceSettled(true)}
              />

              {diceSettled && (
                <div
                  key={diceRollBanner.id}
                  className="dice-result pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 max-w-[94vw]"
                >
                  <div className="bg-[#0a0d14]/95 text-white border-2 border-[#0047ff] px-4 py-2 shadow-[6px_6px_0px_#0047ff] flex items-center gap-3 blueprint-cut-br">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono font-extrabold text-sky-300 truncate">
                        ROLL // {diceRollBanner.senderName} · {diceRollBanner.formula}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-lg font-black font-mono text-white">
                          {diceRollBanner.total}
                        </span>
                        {diceRollBanner.tier && (
                          <span
                            style={{ backgroundColor: diceRollBanner.badgeColor }}
                            className="px-2 py-0.5 text-[10px] font-black text-white shrink-0"
                          >
                            {diceRollBanner.tier}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* CUT-IN 연출 OVERLAY (BANNER / CENTER / FLASH) — ★ v7: 캐릭터 스탠딩 컷인 */}
          {activeCutinBanner && !fvMounted && (() => {
            const ciStanding = activeCutinBanner.charId
              ? getStandingUrl(activeCutinBanner.charId, activeCutinBanner.expression)
              : '';
            const accent = activeCutinBanner.accentColor || '#0047ff';
            return (
              <div
                key={activeCutinBanner.triggerId || 'cutin'}
                className={`pointer-events-none absolute inset-0 z-[45] flex items-center justify-center overflow-hidden ${
                  activeCutinBanner.layout === 'flash' || ciStanding
                    ? 'bg-slate-950/70 backdrop-blur-xs'
                    : ''
                }`}
              >
                {ciStanding && (
                  <>
                    <div
                      style={{ background: `linear-gradient(100deg, ${accent}cc 0%, ${accent}55 38%, transparent 70%)` }}
                      className="cutin-sweep absolute inset-y-0 left-0 w-[70%]"
                    />
                    <img
                      src={ciStanding}
                      alt={activeCutinBanner.charName || ''}
                      className="cutin-standing absolute bottom-0 left-[4%] h-[92%] max-w-[55%] object-contain object-bottom drop-shadow-[0_0_30px_rgba(0,0,0,0.65)]"
                    />
                  </>
                )}
                <div
                  style={{ borderColor: accent }}
                  className={`relative bg-[#0a0d14]/95 text-white border-y-4 shadow-2xl overflow-hidden flex flex-col items-center text-center ${
                    ciStanding
                      ? 'cutin-text ml-auto mr-[6%] max-w-md w-full border-x-4 p-6 blueprint-cut-br'
                      : activeCutinBanner.layout === 'center'
                      ? 'max-w-lg w-full mx-4 border-x-4 p-6 blueprint-cut-br'
                      : 'w-full py-5 px-6'
                  }`}
                >
                  {activeCutinBanner.imageUrl && !ciStanding && (
                    <img
                      src={activeCutinBanner.imageUrl}
                      alt={activeCutinBanner.title}
                      className="max-h-56 object-contain mb-3"
                    />
                  )}
                  {ciStanding && activeCutinBanner.charName && (
                    <div className="text-[11px] font-mono font-black text-slate-300 tracking-widest mb-1">
                      {activeCutinBanner.charName}
                      {activeCutinBanner.rollTotal !== '' && activeCutinBanner.rollTotal !== undefined
                        ? ` · ${activeCutinBanner.rollTotal}`
                        : ''}
                    </div>
                  )}
                  <div
                    style={{ color: activeCutinBanner.accentColor || '#38bdf8' }}
                    className="text-lg sm:text-3xl font-black tracking-wider uppercase"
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
            );
          })()}

          {sceneFx && <SceneTransitionOverlay key={sceneFx.id} fx={sceneFx} />}
          {/* ★ v10: 맵 우클릭 메뉴 */}
          {boardMenu && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              style={{ left: Math.max(4, boardMenu.left), top: Math.max(4, boardMenu.top) }}
              className="no-board-zoom board-context-menu absolute z-[70] w-56 bg-white border border-slate-300 rounded-md shadow-2xl py-1 text-[12px] text-slate-800"
            >
              {(() => {
                const ch = boardMenu.charId ? characters[boardMenu.charId] : null;
                const canEditCh = ch && (isGm || ch.ownerSeat === userRole);
                const canCreate = isGm || /^ho\d/.test(String(userRole || ''));
                const item = (label, onClick, opts = {}) => (
                  <button
                    key={label}
                    type="button"
                    disabled={opts.disabled}
                    onClick={() => {
                      setBoardMenu(null);
                      onClick();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center gap-2 text-slate-800 hover:bg-blue-50 hover:text-[#1f4bff] disabled:opacity-40 ${
                      opts.danger ? '!text-rose-600' : ''
                    }`}
                  >
                    {opts.icon}
                    <span className="truncate">{label}</span>
                  </button>
                );
                const sep = (k) => <div key={k} className="my-1 border-t border-slate-200" />;
                const out = [];
                if (ch) {
                  out.push(
                    <div key="ch-h" className="px-3 pt-1 pb-0.5 text-[11px] font-bold text-slate-500 truncate">
                      {ch.name}
                    </div>
                  );
                  out.push(item(canEditCh ? '시트 열기 · 수정' : '시트 보기', () => openSheetFor(ch.id), { icon: <Edit3 className="w-3.5 h-3.5" /> }));
                  if (canEditCh) {
                    out.push(item('표정 · 스탠딩 관리', () => openSheetFor(ch.id, 'standing'), { icon: <ImageIcon className="w-3.5 h-3.5" /> }));
                    out.push(item('이 캐릭터 복사', () => duplicateCharacter(ch.id), { icon: <Copy className="w-3.5 h-3.5" /> }));
                  }
                  if (isGm) {
                    out.push(
                      item(ch.hideToken ? '말 보이기' : '말 숨기기 (GM만 보임)', () => patchCharacter(ch.id, { hideToken: !ch.hideToken }, true), {
                        icon: ch.hideToken ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />,
                      })
                    );
                  }
                  out.push(sep('s1'));
                }
                if (canCreate) {
                  out.push(
                    item('새 캐릭터 만들기', () => addBlankCharacter({ x: boardMenu.stageX, y: boardMenu.stageY }), {
                      icon: <UserPlus className="w-3.5 h-3.5" />,
                    })
                  );
                }
                out.push(
                  item('여기 핑 찍기', () => {
                    const pingObj = {
                      id: `ping-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      x: boardMenu.stageX,
                      y: boardMenu.stageY,
                      color: '#0047ff',
                      ts: Date.now(),
                    };
                    lastPingIdRef.current = pingObj.id;
                    setMapPings((prev) => [...prev, pingObj]);
                    syncMetaDoc('ping', { mapPing: pingObj });
                    setTimeout(() => setMapPings((prev) => prev.filter((p) => p.id !== pingObj.id)), 2400);
                  }, { icon: <Crosshair className="w-3.5 h-3.5" /> })
                );
                if (isGm) {
                  out.push(sep('s2'));
                  out.push(
                    item('여기 조사 지점 놓기', () => addInvestigationSpot(boardMenu.stageX, boardMenu.stageY), {
                      icon: <Search className="w-3.5 h-3.5" />,
                    })
                  );
                  out.push(
                    item('여기 패널 놓기 (이미지 파일)', () => {
                      boardDropPosRef.current = { x: boardMenu.stageX, y: boardMenu.stageY, layer: 'back' };
                      boardPanelFileRef.current?.click();
                    }, { icon: <Layers className="w-3.5 h-3.5" /> })
                  );
                  out.push(
                    item('이미지함에서 고르기', () => {
                      boardDropPosRef.current = { x: boardMenu.stageX, y: boardMenu.stageY, layer: 'back' };
                      setAssetLibraryOpen(true);
                    }, { icon: <FolderUp className="w-3.5 h-3.5" /> })
                  );
                  if (boardMenu.panelId) {
                    out.push(item('패널 설정 열기', () => handleOpenPanelManager(boardMenu.panelId), { icon: <Edit3 className="w-3.5 h-3.5" /> }));
                  }
                  out.push(sep('s3'));
                  out.push(item('지금 맵을 새 장면으로 저장', () => saveCurrentMapAsScene(), { icon: <Save className="w-3.5 h-3.5" /> }));
                  out.push(item(showGrid ? '격자 끄기' : '격자 켜기', () => toggleSceneGrid(), { icon: <Grid className="w-3.5 h-3.5" /> }));
                }
                out.push(
                  item('시점 처음으로', () => {
                    setBoardPan({ x: 0, y: 0 });
                    setBoardZoom(1);
                  }, { icon: <RotateCcw className="w-3.5 h-3.5" /> })
                );
                return out;
              })()}
            </div>
          )}
          <input
            ref={boardPanelFileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              const pos = boardDropPosRef.current;
              if (files.length) createPanelsFromFiles(files, pos?.layer || 'back', pos);
            }}
          />

          {/* PAN & ZOOM STAGE LAYER */}
          <div
            style={{
              transform: `translate(${boardPan.x}px, ${boardPan.y}px) scale(${boardZoom})`,
              transformOrigin: '0 0',
            }}
            className="w-[1800px] h-[1200px] relative"
          >
            {/* Foreground Crisp Tactical Map / Floorplan Layer (fgImageUrl) */}
            {viewScene?.fgImageUrl && (
              <img
                src={viewScene.fgImageUrl}
                alt={viewScene.name}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              />
            )}

            {/* ★ v5: 배경 패널 (토큰 아래) */}
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }}>
              <MapPanelsLayer
                panels={backPanels}
                isGm={isGm}
                boardZoom={boardZoom}
                snap={showGrid}
                selectedId={selectedPanelId}
                onSelect={handlePanelSelect}
                onCommit={patchPanel}
                onOpenManager={handleOpenPanelManager}
              />
            </div>

            {/* Tactical Blueprint Grid */}
            {showGrid && (
              <div
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(0,71,255,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,71,255,0.11) 1px, transparent 1px)',
                  backgroundSize: '40px 40px',
                  zIndex: 2,
                }}
                className="absolute inset-0 pointer-events-none"
              />
            )}

            {/* Map Pings */}
            {mapPings.map((p) => (
              <div
                key={p.id}
                style={{ left: `${p.x}px`, top: `${p.y}px` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full border-4 border-[#0047ff] animate-ping"
              />
            ))}

            {/* ★ v10: 조사 지점 */}
            <InvestigationSpotsLayer
              spots={viewScene?.spots || []}
              isGm={isGm}
              boardZoom={boardZoom}
              flashing={spotFlashUntil > Date.now()}
              openId={spotPopId}
              onToggle={(id) => setSpotPopId((cur) => (cur === id ? null : id))}
              onMove={(id, x, y) => updateSpot(id, { x, y })}
            />
            {spotPopId &&
              (() => {
                const sp = (viewScene?.spots || []).find((x) => x.id === spotPopId);
                if (!sp || (sp.state === 'hidden' && !isGm)) return null;
                return (
                  <SpotPopover
                    spot={sp}
                    isGm={isGm}
                    boardZoom={boardZoom}
                    handouts={handouts}
                    canSeeHandout={canSeeHandout}
                    canInvestigate={Boolean(activeChar) && (isGm || activeChar?.ownerSeat === userRole)}
                    onPatch={(patch) => updateSpot(sp.id, patch)}
                    onDelete={() => deleteSpot(sp.id)}
                    onClose={() => setSpotPopId(null)}
                    onInvestigate={() => investigateSpot(sp)}
                    onReveal={() => revealSpotHandout(sp)}
                    onOpenHandout={(hid) => {
                      setActiveHandoutId(hid);
                      setSpotPopId(null);
                    }}
                  />
                );
              })()}

            {/* Character Map Tokens (★ v5: 토큰 이미지 · 스탠딩 얼굴 표시, 드래그 최적화) */}
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 3 }}>
              {Object.values(characters).map((ch) => {
                const canMove = isGm || ch.ownerSeat === userRole;
                const isSelected = selectedTokenId === ch.id;
                const isDragging = draggingTokenId === ch.id;
                const pv = previewLayout ? previewLayout[ch.id] : null;
                const tokX = pv ? Number(pv.x) || ch.x : ch.x;
                const tokY = pv ? Number(pv.y) || ch.y : ch.y;
                const tokHidden = pv ? Boolean(pv.hideToken) : Boolean(ch.hideToken);
                if (tokHidden && !isGm) return null;
                // ★ v6: 코코포리아식 '말' — 테두리 없이 이미지 그대로, 크기는 격자 칸 수
                const pieceImg =
                  getTokenUrl(ch.id) || getStandingUrl(ch.id, ch.expression || 'normal');
                const cells = Number(ch.tokenCells) || (pieceImg ? 3 : 2);
                const pieceW = Math.round(cells * 40);
                return (
                  <div
                    key={ch.id}
                    style={{
                      left: `${tokX}px`,
                      top: `${tokY}px`,
                      pointerEvents: previewLayout ? 'none' : 'auto',
                      zIndex: isDragging ? 100000 : Math.max(1, Math.round(Number(ch.y) || 1)),
                      transition: isDragging
                        ? 'none'
                        : 'left 260ms cubic-bezier(0.22, 1, 0.36, 1), top 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    data-char-id={ch.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (e.button === 2) return;
                      setSelectedTokenId(ch.id);
                      setSelectedPanelId(null);
                      const startX = e.clientX;
                      const startY = e.clientY;
                      const origX = ch.x;
                      const origY = ch.y;
                      let movedDist = 0;
                      let raf = 0;
                      let lastPos = { x: origX, y: origY };
                      let lastSyncTs = 0;
                      let dragStarted = false;
                      let lastAltKey = false;

                      const onMove = (mv) => {
                        movedDist = Math.max(
                          movedDist,
                          Math.hypot(mv.clientX - startX, mv.clientY - startY)
                        );
                        if (!canMove || movedDist < 5) return;
                        lastAltKey = mv.altKey;
                        if (!dragStarted) {
                          dragStarted = true;
                          setDraggingTokenId(ch.id);
                        }
                        lastPos = {
                          x: Math.round(origX + (mv.clientX - startX) / boardZoom),
                          y: Math.round(origY + (mv.clientY - startY) / boardZoom),
                        };
                        if (!raf) {
                          raf = requestAnimationFrame(() => {
                            raf = 0;
                            setCharacters((prev) =>
                              prev[ch.id]
                                ? { ...prev, [ch.id]: { ...prev[ch.id], ...lastPos } }
                                : prev
                            );
                          });
                        }
                        const now = Date.now();
                        if (now - lastSyncTs > 300) {
                          lastSyncTs = now;
                          const live = charactersRef.current[ch.id];
                          if (live) syncCharacterDoc({ ...live, ...lastPos }, true);
                        }
                      };

                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                        if (raf) cancelAnimationFrame(raf);
                        setDraggingTokenId(null);
                        if (movedDist < 5) {
                          openSheetFor(ch.id);
                          return;
                        }
                        if (!canMove) {
                          showToast(`${ch.name} (${String(ch.ownerSeat || '').toUpperCase()} 소유) 토큰은 움직일 수 없어요.`);
                          return;
                        }
                        const snapped =
                          showGrid && !lastAltKey
                            ? { x: Math.round(lastPos.x / 20) * 20, y: Math.round(lastPos.y / 20) * 20 }
                            : lastPos;
                        setCharacters((prev) =>
                          prev[ch.id] ? { ...prev, [ch.id]: { ...prev[ch.id], ...snapped } } : prev
                        );
                        patchCharacter(ch.id, snapped, true);
                      };

                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                    className={`token-item absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group ${
                      canMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                    }`}
                  >
                    <div
                      style={{ width: `${pieceW}px`, opacity: tokHidden ? 0.4 : 1 }}
                      className={`relative flex items-end justify-center transition-[filter] ${
                        isSelected
                          ? 'drop-shadow-[0_0_6px_rgba(56,189,248,1)] drop-shadow-[0_0_14px_rgba(56,189,248,0.7)]'
                          : 'drop-shadow-[0_6px_8px_rgba(0,0,0,0.55)] group-hover:drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]'
                      }`}
                    >
                      {pieceImg ? (
                        <img
                          src={pieceImg}
                          alt={ch.name}
                          draggable={false}
                          style={{ transform: ch.tokenFlip ? 'scaleX(-1)' : undefined }}
                          className="w-full h-auto object-contain pointer-events-none select-none"
                        />
                      ) : (
                        <div
                          style={{ height: `${pieceW}px`, borderTopColor: ch.color || '#0047ff' }}
                          className="w-full bg-white/90 border border-slate-300 border-t-4 rounded-sm flex flex-col items-center justify-center gap-0.5"
                        >
                          <span
                            style={{ color: ch.color || '#38bdf8' }}
                            className="font-black leading-none"
                          >
                            <span style={{ fontSize: `${Math.round(pieceW * 0.38)}px` }}>
                              {String(ch.name || '?').slice(0, 1)}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                    {!ch.hideTokenName && (
                      <span
                        style={{ borderColor: ch.color || '#0047ff' }}
                        className="mt-0.5 px-1.5 py-px bg-[#0a0d14]/80 text-white border-b-2 text-[10px] font-black whitespace-nowrap"
                      >
                        {ch.name}
                        {tokHidden && isGm ? ' (숨김)' : ''}
                      </span>
                    )}
                    {/* ★ v7: 말 아래 HP · SAN 막대 (시트에서 켜기) */}
                    {(ch.tokenBars === 'hp' || ch.tokenBars === 'hpsan') && (
                      <div
                        style={{ width: `${Math.max(56, Math.min(pieceW, 120))}px` }}
                        className="mt-0.5 space-y-px pointer-events-none"
                      >
                        {[
                          ['hp', 'maxHp', '#e11d48'],
                          ...(ch.tokenBars === 'hpsan' ? [['san', 'maxSan', '#3b82f6']] : []),
                        ].map(([k, mk, col]) => {
                          const cur = Number(ch[k]) || 0;
                          const mx = Number(ch[mk]) || (k === 'san' ? 99 : 1);
                          return (
                            <div key={k} className="relative h-2.5 bg-[#0a0d14]/85 border border-white/25 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(0, Math.min(100, (cur / mx) * 100))}%`, backgroundColor: col }}
                                className="h-full transition-all duration-300"
                              />
                              <span className="absolute inset-0 flex items-center justify-center text-[8px] font-mono font-black text-white leading-none">
                                {k.toUpperCase()} {cur}/{mx}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {(ch.majorWound || Number(ch.hp) <= 0) && (
                      <span className="mt-0.5 px-1 bg-rose-600 text-white text-[9px] font-black">
                        {Number(ch.hp) <= 0 ? 'HP 0' : '중상'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* ★ v5: 스크린 패널 (토큰 위) */}
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 4 }}>
              <MapPanelsLayer
                panels={frontPanels}
                isGm={isGm}
                boardZoom={boardZoom}
                snap={showGrid}
                selectedId={selectedPanelId}
                onSelect={handlePanelSelect}
                onCommit={patchPanel}
                onOpenManager={handleOpenPanelManager}
              />
            </div>
          </div>

          {/* ==================================================================
              BOTTOM SPEAKER DIALOGUE BOX (SWISS-TECH OBSIDIAN & COBALT HUD)
              ================================================================== */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              bottom: `${bottomDockOpen ? bottomToolbarH + 18 : 12}px`,
              ...(fvMounted ? { display: 'none' } : {}),
            }}
            className="no-board-zoom pointer-events-none absolute inset-x-2 sm:inset-x-4 z-[35] flex flex-col items-center transition-all"
          >
            <div className="w-full max-w-3xl relative">
              {speakerCutin.showStanding &&
                standingViewScale > 0 &&
                (getStandingUrl(speakerCutin.charId, speakerCutin.expression) ? (
                  <img
                    key={`${speakerCutin.charId}-${speakerCutin.expression}`}
                    src={getStandingUrl(speakerCutin.charId, speakerCutin.expression)}
                    alt={speakerCutin.charName}
                    style={{
                      transform: `scale(${
                        characters[speakerCutin.charId]?.hudZoom || 1
                      }) translateY(${
                        characters[speakerCutin.charId]?.hudOffsetY || 0
                      }px)`,
                      transformOrigin: 'bottom left',
                      // 기본 높이: 화면 높이의 36% (최대 360px) × 내 화면 크기 설정
                      height: `min(${(36 * standingViewScale).toFixed(1)}vh, ${Math.round(360 * standingViewScale)}px)`,
                    }}
                    className="pointer-events-none absolute bottom-[calc(100%-2px)] left-0 sm:left-2 w-auto max-w-[45%] object-contain object-bottom drop-shadow-[0_10px_24px_rgba(0,0,0,0.45)] z-10 select-none transition-[height] duration-200"
                  />
                ) : (
                  speakerCutin.charId &&
                  speakerCutin.charId !== 'char-gm' && (
                    <div className="pointer-events-none hidden sm:flex absolute bottom-[calc(100%-2px)] left-6 w-32 h-48 z-10 items-end justify-center">
                      <svg viewBox="0 0 120 200" className="w-full h-full drop-shadow-md">
                        <circle
                          cx="60"
                          cy="46"
                          r="26"
                          fill="#ffffff"
                          stroke={speakerCutin.color || '#0047ff'}
                          strokeWidth="4"
                        />
                        <path
                          d="M20 198 C20 120, 100 120, 100 198 Z"
                          fill={speakerCutin.color || '#0047ff'}
                          opacity="0.9"
                        />
                      </svg>
                    </div>
                  )
                ))}

              <div
                onClick={() => {
                  if (uiEditMode) setDesignEditorOpen(true);
                }}
                style={getCustomBgStyle(effectiveSkin.dialogueBoxBg, 0.94)}
                className={`relative z-20 pointer-events-auto w-full ${dialogueCollapsed ? 'dlg-collapsed' : 'h-[clamp(140px,26vh,225px)]'} bg-white/95 backdrop-blur-md border-2 border-[#0a0d14] shadow-[8px_8px_0px_#0047ff] blueprint-cut-br flex flex-col justify-between overflow-hidden ${
                  uiEditMode
                    ? 'ring-2 ring-[#0047ff] cursor-pointer hover:ring-sky-400'
                    : ''
                }`}
              >
                {uiEditMode && (
                  <span className="pointer-events-none absolute top-1 right-12 z-30 px-2 py-0.5 bg-[#0047ff] text-white font-extrabold text-[10px]">
                    클릭하여 대사창 스킨 변경 ({UI_SKIN_SPECS.dialogueBoxBg.size})
                  </span>
                )}

                {/* Obsidian & Cobalt Header Bar with Graphic Accent Blocks */}
                <div className="px-4 py-2 bg-[#0a0d14] text-white border-b-2 border-[#0047ff] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={{
                        color:
                          speakerCutin.color === '#0284c7'
                            ? '#60a5fa'
                            : speakerCutin.color || '#60a5fa',
                      }}
                      className="text-sm sm:text-base font-black tracking-tight truncate"
                    >
                      {speakerCutin.charName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      title="스탠딩 크기 (내 화면에만 적용, 이 기기에 저장)"
                      className="flex items-center border border-white/20 text-[10px] font-mono font-black"
                    >
                      <span className="hidden sm:inline px-1.5 text-slate-400">스탠딩</span>
                      <button
                        type="button"
                        onClick={() => changeStandingViewScale(standingViewScale - 0.1)}
                        title="스탠딩 작게"
                        className="px-1.5 py-0.5 hover:bg-white/15 text-slate-200"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => changeStandingViewScale(standingViewScale > 0 ? 0 : 1)}
                        title={standingViewScale > 0 ? '스탠딩 숨기기' : '스탠딩 다시 보이기 (100%)'}
                        className="w-11 py-0.5 hover:bg-white/15 text-sky-300 text-center"
                      >
                        {standingViewScale > 0 ? `${Math.round(standingViewScale * 100)}%` : '숨김'}
                      </button>
                      <button
                        type="button"
                        onClick={() => changeStandingViewScale((standingViewScale || 0) + 0.1)}
                        title="스탠딩 크게"
                        className="px-1.5 py-0.5 hover:bg-white/15 text-slate-200"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDialogueCollapsed((v) => !v)}
                      title={dialogueCollapsed ? '대사창 펼치기' : '대사창 접기 (이름 줄만 남김)'}
                      className="p-1 hover:bg-white/15 text-slate-300 hover:text-white"
                    >
                      {dialogueCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 -rotate-90" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 rotate-90" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSpeakerCutin((prev) => ({ ...prev, text: '' }))
                      }
                      title="대사창 비우기"
                      className="p-1 hover:bg-white/15 text-slate-300 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {!dialogueCollapsed && (
                <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-2.5 sm:py-3 text-sm sm:text-[15px] leading-relaxed text-slate-900 font-semibold whitespace-pre-wrap select-text relative">
                  <RichText text={speakerCutin.text} />
                </div>
                )}

              </div>
            </div>
          </div>

          {/* ★ v7: GM 장면 미리보기 안내 */}
          {isGm && previewSceneId && viewScene && viewScene.id !== activeSceneId && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-3 left-1/2 -translate-x-1/2 z-[41] bg-amber-400 text-amber-950 border-2 border-[#0a0d14] shadow-[4px_4px_0px_#0a0d14] px-3 py-1.5 flex items-center gap-2 text-[11px] font-black"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>미리보기: {viewScene.name} (GM 화면에만 보여요)</span>
              <button
                type="button"
                onClick={() => switchActiveScene(viewScene.id)}
                className="px-2 py-0.5 bg-[#0a0d14] text-white"
              >
                모두에게 전환
              </button>
              <button
                type="button"
                onClick={() => setPreviewSceneId(null)}
                className="px-2 py-0.5 bg-white/60"
              >
                미리보기 끝
              </button>
            </div>
          )}

          {/* ★ v5: 선택한 맵 패널 빠른 편집 막대 (GM) */}
          {selectedPanel && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-12 left-1/2 -translate-x-1/2 z-40 bg-[#0a0d14]/95 text-white border border-[#38bdf8] px-2 py-1 shadow-[3px_3px_0px_#0047ff] flex items-center gap-1 text-[10px] font-extrabold max-w-[94vw] overflow-x-auto"
            >
              <span className="px-1.5 text-sky-300 truncate max-w-[120px]">
                {selectedPanel.title || '패널'}
              </span>
              {[
                [selectedPanel.locked ? '잠금 해제' : '잠금', { locked: !selectedPanel.locked }],
                [selectedPanel.layer === 'front' ? '배경으로' : '스크린으로', { layer: selectedPanel.layer === 'front' ? 'back' : 'front' }],
                ['▲ 앞으로', { z: (selectedPanel.z || 0) + 1 }],
                ['▼ 뒤로', { z: (selectedPanel.z || 0) - 1 }],
                [selectedPanel.hidden ? '공개' : 'GM만 보기', { hidden: !selectedPanel.hidden }],
              ].map(([lb, patch]) => (
                <button
                  key={lb}
                  type="button"
                  onClick={() => {
                    patchPanel(selectedPanel.id, patch);
                    if (patch.locked) setSelectedPanelId(null);
                  }}
                  className="px-2 py-0.5 bg-white/10 hover:bg-white/20 shrink-0"
                >
                  {lb}
                </button>
              ))}
              <label className="px-2 py-0.5 bg-white/10 hover:bg-white/20 cursor-pointer shrink-0">
                이미지 교체
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) replacePanelImage(selectedPanel.id, f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => duplicatePanel(selectedPanel)}
                className="px-2 py-0.5 bg-white/10 hover:bg-white/20 shrink-0"
              >
                복제
              </button>
              <button
                type="button"
                onClick={() => setPanelManagerOpen(true)}
                className="px-2 py-0.5 bg-white/10 hover:bg-white/20 shrink-0"
              >
                전체 관리
              </button>
              <button
                type="button"
                onClick={() => deletePanel(selectedPanel.id)}
                className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 shrink-0"
              >
                삭제
              </button>
              <button
                type="button"
                onClick={() => setSelectedPanelId(null)}
                className="p-0.5 text-slate-300 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ★ v5: 새 핸드아웃 도착 알림 */}
          {handoutNotice && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="no-board-zoom absolute top-14 right-4 z-[46] w-72 bg-[#0a0d14]/95 text-white border-2 border-amber-400 shadow-[5px_5px_0px_#f59e0b] p-3 space-y-2"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-black text-amber-300">
                <Bell className="w-3.5 h-3.5" />
                NEW HANDOUT · 새 핸드아웃이 공개되었어요
              </div>
              <div className="text-sm font-black truncate">{handoutNotice.title}</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setHandoutSelectionText('');
                    setActiveHandoutId(handoutNotice.id);
                    setHandoutNotice(null);
                  }}
                  className="flex-1 py-1.5 bg-amber-400 hover:bg-amber-300 text-amber-950 text-[11px] font-black"
                >
                  지금 열기
                </button>
                <button
                  type="button"
                  onClick={() => setHandoutNotice(null)}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-[11px] font-bold"
                >
                  나중에
                </button>
              </div>
            </div>
          )}

          {/* ==================================================================
              BOTTOM STAGE TOOLBAR (OBSIDIAN & COBALT COMMAND STRIP)
              ================================================================== */}
          {bottomDockOpen ? (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                if (uiEditMode) setDesignEditorOpen(true);
              }}
              style={getCustomBgStyle(effectiveSkin.bottomBarBg, 0.94)}
              ref={bottomToolbarRef}
              className={`bottom-toolbar no-board-zoom absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 bg-[#0a0d14]/95 text-white backdrop-blur-md border border-[#0047ff] px-2 py-1.5 shadow-[4px_4px_0px_#0047ff] flex flex-wrap items-center justify-center gap-1 text-[11px] font-extrabold w-max max-w-[calc(100%-1rem)] ${
                uiEditMode ? 'ring-2 ring-[#0047ff] cursor-pointer' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setBoardZoom(1);
                  setBoardPan({ x: 0, y: 0 });
                }}
                className="px-2 py-1 bg-white/10 hover:bg-white/20 text-slate-200 font-mono shrink-0"
              >
                시점 ({Math.round(boardZoom * 100)}%)
              </button>

              <button
                type="button"
                onClick={() => {
                  if (unreadHandouts.length > 0) {
                    setHandoutSelectionText('');
                    setActiveHandoutId(unreadHandouts[0].id);
                  } else {
                    setLeftDockOpen((v) => !v);
                  }
                }}
                title={unreadHandouts.length ? '안 읽은 핸드아웃 열기' : '핸드아웃 보관함 열기/닫기'}
                className={`relative px-2 py-1 flex items-center gap-1 shrink-0 ${
                  unreadHandouts.length
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>핸드아웃</span>
                {unreadHandouts.length > 0 && (
                  <span className="ml-0.5 px-1 bg-rose-600 text-white text-[9px] font-black">
                    NEW {unreadHandouts.length}
                  </span>
                )}
              </button>

              {isGm && (
                <button
                  type="button"
                  onClick={() => setPanelManagerOpen((v) => !v)}
                  title="맵에 이미지 패널 · 스크린 놓기"
                  className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                    panelManagerOpen
                      ? 'bg-[#0047ff] text-white'
                      : 'bg-white/10 hover:bg-white/20 text-slate-200'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>패널</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setActiveTool((t) => (t === 'ping' ? 'select' : 'ping'))
                }
                className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                  activeTool === 'ping'
                    ? 'bg-[#0047ff] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>핑</span>
              </button>

              {isGm && (
                <button
                  type="button"
                  onClick={toggleSceneGrid}
                  title="격자 켜기/끄기 (GM 전용, 모두에게 적용)"
                  className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                    showGrid
                      ? 'bg-[#0047ff] text-white'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>격자 {showGrid ? 'ON' : 'OFF'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTurnTrackerOpen((v) => !v)}
                className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                  turnTrackerOpen || turnTrackerActive
                    ? 'bg-[#0047ff] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200'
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
                  className={`px-2 py-1 font-mono font-black text-[10px] shrink-0 transition ${
                    turnTrackerActive
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/15 hover:bg-white/25 text-slate-300'
                  }`}
                >
                  {turnTrackerActive ? '턴 ON' : '턴 OFF'}
                </button>
              )}

              {isGm && (
                <button
                  type="button"
                  onClick={() => setScenesWindowOpen((v) => !v)}
                  className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                    scenesWindowOpen
                      ? 'bg-[#0047ff] text-white'
                      : 'bg-white/10 hover:bg-white/20 text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>장면 목록</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setCutinWindowOpen((v) => !v)}
                className={`px-2 py-1 flex items-center gap-1 shrink-0 ${
                  cutinWindowOpen
                    ? 'bg-[#0047ff] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>컷인 목록</span>
              </button>

              <button
                type="button"
                onClick={() => setBottomDockOpen(false)}
                className="px-2 py-1 bg-white/10 hover:bg-white/20 text-slate-300 shrink-0"
              >
                탭 접기
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBottomDockOpen(true)}
              className="no-board-zoom absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 px-3 py-1 bg-[#0a0d14] border border-[#0047ff] shadow text-[11px] font-extrabold text-white hover:bg-[#0047ff]"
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
              icon={<Clock className="w-3.5 h-3.5 text-sky-400" />}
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
                  className={`px-2 py-0.5 text-[10px] font-black ${
                    turnTrackerActive
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-700 text-white'
                  }`}
                >
                  {turnTrackerActive ? '턴 UI ON' : '턴 UI OFF'}
                </button>
              }
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between bg-[#0a0d14] text-white p-2.5 border border-[#0047ff]">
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
                    className={`px-3.5 py-1.5 font-black text-xs transition shrink-0 ${
                      turnTrackerActive
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                        : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                    }`}
                  >
                    {turnTrackerActive ? '● ON (켜짐)' : '○ OFF (꺼짐)'}
                  </button>
                </div>

                <div className="flex items-center justify-between bg-white p-2 border border-slate-200">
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
                        className="px-2 py-0.5 bg-slate-100 border border-slate-300 font-bold"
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
                        className="px-2 py-0.5 bg-[#0047ff] text-white font-bold"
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
                          className="p-2 bg-white border border-slate-200 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div className="w-16 h-10 bg-slate-900 border border-slate-300 overflow-hidden flex items-center justify-center shrink-0 relative">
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
                                <label className="px-2 py-1 bg-blue-50 hover:bg-blue-100 border border-[#0047ff] text-[#0047ff] font-bold text-[10px] cursor-pointer">
                                  이미지
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const dataUrl =
                                        await storeImage(f, 'portraits', [320, 320, 0.82, true], 800);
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
                                  className="accent-[#0047ff]"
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
                                  className="accent-[#0047ff]"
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
                                  className="accent-[#0047ff]"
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
                      className="flex-1 bg-white border border-slate-300 px-2 py-1 text-[11px]"
                    />
                    <input
                      type="number"
                      value={newTurnDex}
                      onChange={(e) =>
                        setNewTurnDex(parseInt(e.target.value, 10) || 50)
                      }
                      className="w-14 bg-white border border-slate-300 px-1.5 py-1 text-center font-mono"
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
                      className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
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
              title="GM 장면 목록 · 전경/배경 설정"
              icon={<Layers className="w-3.5 h-3.5 text-sky-400" />}
              initialPos={{ x: 330, y: 82 }}
              initialWidth={440}
              onClose={() => setScenesWindowOpen(false)}
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={saveCurrentMapAsScene}
                    title="지금 보이는 맵(배경 · 패널 · 말 위치 · 조사 지점)을 새 장면으로 복사해 저장"
                    className="px-2 py-1 bg-[#0047ff] text-white font-extrabold flex items-center gap-1"
                  >
                    <Save className="w-3 h-3" /> 지금 맵을 새 장면으로 저장
                  </button>
                  <span className="text-slate-500">패널 · 조사 지점은 장면마다 따로 저장돼요.</span>
                </div>
                <div className="space-y-2 max-h-[52vh] overflow-y-auto">
                  {scenes.map((sc) => {
                    const isCurrent = sc.id === activeSceneId;
                    return (
                      <div
                        key={sc.id}
                        className={`p-2.5 border-2 space-y-2 ${
                          isCurrent
                            ? 'bg-blue-50 border-[#0047ff]'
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
                            className="font-extrabold text-slate-900 bg-transparent border-b border-transparent focus:border-[#0047ff] focus:outline-none flex-1"
                          />
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewSceneId((cur) => (cur === sc.id ? null : sc.id))
                              }
                              title="내 화면에서만 먼저 보기"
                              className={`px-2 py-0.5 text-[10px] font-extrabold border ${
                                previewSceneId === sc.id
                                  ? 'bg-amber-400 text-amber-950 border-amber-500'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-amber-500'
                              }`}
                            >
                              {previewSceneId === sc.id ? '미리보는 중' : '미리보기'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => switchActiveScene(sc.id)}
                            className={`px-2 py-0.5 text-[10px] font-extrabold ${
                              isCurrent
                                ? 'bg-[#0047ff] text-white'
                                : 'bg-slate-200 hover:bg-blue-100 text-slate-800'
                            }`}
                          >
                            {isCurrent ? '● 현재 장면' : '모두에게 전환'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                          <label className="flex items-center gap-1 font-bold text-slate-600">
                            <span>바탕:</span>
                            <input
                              type="color"
                              value={sc.tint || '#f4f6fa'}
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

                          <label className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 border border-slate-300 font-bold text-slate-700 cursor-pointer">
                            배경 이미지
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const dataUrl =
                                  await storeImage(f, 'scenes', [1200, 720, 0.78, true], 3000);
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

                          <label className="px-2 py-0.5 bg-blue-100 hover:bg-blue-200 border border-[#0047ff] font-bold text-[#0047ff] cursor-pointer">
                            전경 맵 (선명 보드)
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const dataUrl =
                                  await storeImage(f, 'scenes', [1400, 1000, 0.8, true], 3000);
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
                        {/* ★ v7 장면 묶음: BGM · 말 배치 · 패널을 장면에 저장 */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] pt-1.5 border-t border-slate-200">
                          <span className="font-black text-slate-500">장면 묶음</span>
                          <select
                            value={sc.bgmTrackId || ''}
                            onChange={(e) => {
                              const updated = { ...sc, bgmTrackId: e.target.value };
                              setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                              syncSceneDoc(updated);
                            }}
                            className="bg-white border border-slate-300 px-1 py-0.5 font-bold max-w-[140px]"
                          >
                            <option value="">BGM 없음</option>
                            {bgmPlaylist.map((t) => (
                              <option key={t.id} value={t.id}>
                                ♪ {t.title}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const layout = {};
                              Object.values(characters).forEach((c) => {
                                layout[c.id] = { x: c.x, y: c.y, hideToken: Boolean(c.hideToken) };
                              });
                              const updated = { ...sc, layout };
                              setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                              syncSceneDoc(updated);
                              showToast(`'${sc.name}'에 지금 말 위치 ${Object.keys(layout).length}개를 저장했어요.`);
                            }}
                            title="지금 맵에 있는 말 위치를 이 장면에 저장 (전환할 때 그대로 옮겨져요)"
                            className="px-1.5 py-0.5 bg-white border border-slate-300 font-bold hover:border-[#0047ff]"
                          >
                            지금 말 위치 저장
                          </button>
                          {sc.layout && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = { ...sc, layout: null };
                                setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                                syncSceneDoc(updated);
                              }}
                              className="px-1.5 py-0.5 bg-white border border-slate-300 font-bold text-slate-500"
                            >
                              말 배치 지우기
                            </button>
                          )}
                          <span className="ml-auto font-mono text-slate-500">
                            {sc.bgmTrackId ? '♪ ' : ''}
                            {sc.layout ? `말 ${Object.keys(sc.layout).length} · ` : ''}
                            패널 {panels.filter((p) => p.sceneId === sc.id).length}
                            {sc.spots?.length ? ` · 조사 ${sc.spots.length}` : ''}
                          </span>
                        </div>
                        {/* ★ v10: 이 장면으로 넘어올 때의 전환 연출 */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-black text-slate-500">들어올 때</span>
                          <select
                            value={sc.transition?.type || 'none'}
                            onChange={(e) => {
                              const updated = {
                                ...sc,
                                transition: { ms: 1200, showTitle: false, ...(sc.transition || {}), type: e.target.value },
                              };
                              setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                              syncSceneDoc(updated);
                            }}
                            className="bg-white border border-slate-300 px-1 py-0.5 font-bold"
                          >
                            {SCENE_TRANSITIONS.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          {(sc.transition?.type || 'none') !== 'none' && (
                            <>
                              <select
                                value={sc.transition?.ms || 1200}
                                onChange={(e) => {
                                  const updated = { ...sc, transition: { ...sc.transition, ms: Number(e.target.value) } };
                                  setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                                  syncSceneDoc(updated);
                                }}
                                className="bg-white border border-slate-300 px-1 py-0.5 font-mono"
                              >
                                {[600, 1200, 2000, 3000].map((ms) => (
                                  <option key={ms} value={ms}>
                                    {ms / 1000}초
                                  </option>
                                ))}
                              </select>
                              <label className="flex items-center gap-1 font-bold text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={Boolean(sc.transition?.showTitle)}
                                  onChange={(e) => {
                                    const updated = { ...sc, transition: { ...sc.transition, showTitle: e.target.checked } };
                                    setScenes((prev) => prev.map((x) => (x.id === sc.id ? updated : x)));
                                    syncSceneDoc(updated);
                                  }}
                                />
                                장면 이름 띄우기
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  playSceneFx({
                                    id: `stx-test-${Date.now()}`,
                                    type: sc.transition.type,
                                    ms: sc.transition.ms || 1200,
                                    showTitle: sc.transition.showTitle,
                                    sceneName: sc.name,
                                  })
                                }
                                title="내 화면에서만 연출 확인"
                                className="px-1.5 py-0.5 bg-white border border-slate-300 font-bold hover:border-[#0047ff]"
                              >
                                ▶ 연출 보기
                              </button>
                            </>
                          )}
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
                    className="flex-1 bg-white border border-slate-300 px-2 py-1 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSceneName.trim()) return;
                      const created = {
                        id: `scene-${Date.now()}`,
                        name: newSceneName.trim(),
                        tint: '#f4f6fa',
                        bgBlur: 4,
                        bgImageUrl: '',
                        fgImageUrl: '',
                      };
                      setScenes((prev) => [...prev, created]);
                      syncSceneDoc(created);
                      setNewSceneName('');
                    }}
                    className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
                  >
                    + 장면 추가
                  </button>
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {/* 3. COCOFOLIA-STYLE CUT-IN PRESET LIST */}
          {cutinWindowOpen && (
            <MapFloatingWindow
              title="컷인 연출 목록"
              icon={<Sparkles className="w-3.5 h-3.5 text-sky-400" />}
              initialPos={{ x: 340, y: 90 }}
              initialWidth={420}
              onClose={() => setCutinWindowOpen(false)}
            >
              <div className="space-y-2.5">
                {/* ★ v9: 대성공 · 대실패 연출 테스트 (내 화면에만) */}
                <div className="p-2 bg-white border border-slate-200 space-y-1.5">
                  <div className="text-[10px] font-black text-slate-500">
                    연출 테스트 · {activeChar?.name || '캐릭터'}(으)로 굴림 · 내 화면에만 보여요
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        executeChatOrCommand('CC<=50 대성공 테스트', { forceRoll: 1, localOnly: true })
                      }
                      className="py-1.5 bg-[#0047ff] hover:bg-blue-500 text-white font-black text-[11px]"
                    >
                      ★ 대성공 테스트
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        executeChatOrCommand('CC<=50 대실패 테스트', { forceRoll: 100, localOnly: true })
                      }
                      className="py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px]"
                    >
                      ✕ 대실패 테스트
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {cutinPresets.map((ci) => (
                    <div
                      key={ci.id}
                      className="p-2 bg-white border border-slate-200 flex items-center justify-between gap-2"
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
                          {ci.keyword && (
                            <label
                              title="판정한 캐릭터의 스탠딩을 컷인에 함께 띄워요"
                              className="flex items-center gap-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={ci.withStanding !== false}
                                onChange={(e) => {
                                  const next = cutinPresets.map((c) =>
                                    c.id === ci.id ? { ...c, withStanding: e.target.checked } : c
                                  );
                                  setCutinPresets(next);
                                  syncMetaDoc('cutin_presets', { cutinPresets: next });
                                }}
                              />
                              스탠딩
                            </label>
                          )}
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
                            className="px-2 py-1 bg-[#0047ff] text-white font-bold text-[10px]"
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
                  <div className="p-2.5 bg-white border border-slate-300 space-y-1.5">
                    <div className="font-extrabold text-[#0047ff] text-[11px]">
                      + 새 컷인 등록 (GM 전용)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={newCutinTitle}
                        onChange={(e) => setNewCutinTitle(e.target.value)}
                        placeholder="컷인 제목 (예: 대실패!)"
                        className="bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={newCutinKeyword}
                        onChange={(e) => setNewCutinKeyword(e.target.value)}
                        placeholder="판정 결과 키워드 (예: 대성공)"
                        className="bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
                      />
                    </div>
                    <input
                      type="text"
                      value={newCutinSub}
                      onChange={(e) => setNewCutinSub(e.target.value)}
                      placeholder="보조 연출 문구..."
                      className="w-full bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
                    />
                    <div className="flex items-center justify-between gap-1.5">
                      <select
                        value={newCutinLayout}
                        onChange={(e) => setNewCutinLayout(e.target.value)}
                        className="bg-slate-50 border border-slate-300 px-2 py-1 text-[11px]"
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
                      <label className="px-2 py-1 bg-slate-100 border border-slate-300 font-bold text-[10px] cursor-pointer">
                        {newCutinImg ? '이미지 ✓' : '이미지 첨부'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const dataUrl = await storeImage(f, 'cutins', [800, 600, 0.8, true], 2000);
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
                        className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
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

          {/* 4. GM SCENARIO AUTO-DIRECTION CONTROLLER — ★ v10: 대본 · 진척도 · 효과음 · 조사 지점 */}
          {scenarioWindowOpen && isGm && (
            <MapFloatingWindow
              title="GM 시나리오 진행"
              icon={<FileText className="w-3.5 h-3.5 text-sky-400" />}
              initialPos={{ x: 310, y: 64 }}
              initialWidth={500}
              initialHeight={620}
              minWidth={380}
              onClose={() => setScenarioWindowOpen(false)}
              headerExtra={
                <>
                <label
                  title=".txt / .md 시나리오 파일 불러오기"
                  className="px-2 py-0.5 bg-[#0047ff] hover:bg-blue-500 text-white font-bold text-[10px] cursor-pointer"
                >
                  파일 열기
                  <input
                    type="file"
                    accept=".txt,.md,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        setScenarioText(String(reader.result || ''));
                        setScenarioPos(0);
                        setStreamStatus('idle');
                        showToast(`'${f.name}' 시나리오를 불러왔어요.`);
                      };
                      reader.readAsText(f, 'utf-8');
                    }}
                  />
                </label>
                <label
                  title="PDF 시나리오에서 글을 뽑아 대본으로 바꿔요 (글자를 복사할 수 있는 PDF)"
                  className="ml-1 px-2 py-0.5 bg-white hover:bg-slate-100 text-[#0047ff] border border-[#0047ff] font-bold text-[10px] cursor-pointer"
                >
                  {pdfBusy || 'PDF 열기'}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    disabled={!!pdfBusy}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      if (f.size > 40 * 1024 * 1024) {
                        showToast('PDF가 너무 커요. 40MB 이하로 줄여 주세요.');
                        return;
                      }
                      setPdfBusy('읽는 중…');
                      try {
                        const r = await extractPdfPages(f, (p, n) => setPdfBusy(`${p}/${n}쪽`));
                        setPdfImport({ name: f.name, ...r });
                      } catch (err) {
                        showToast(
                          String(err && err.message) === 'pdfjs-load'
                            ? 'PDF 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
                            : '이 PDF를 읽지 못했어요. 암호가 걸려 있거나 손상된 파일일 수 있어요.'
                        );
                      } finally {
                        setPdfBusy('');
                      }
                    }}
                  />
                </label>
                </>
              }
            >
              <div className="space-y-2.5 text-[11px]">
                {pdfImport ? <PdfImportPanel info={pdfImport} onApply={applyPdfScript} onClose={() => setPdfImport(null)} /> : null}
                {/* 진척도 */}
                <div className="scenario-progress p-2 bg-[#0a0d14] text-white space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-black">
                    <span className="truncate">
                      {scenarioProgress.chapterTotal > 0
                        ? `${Math.max(1, scenarioProgress.chapterIdx + 1)}장 / ${scenarioProgress.chapterTotal}장 · ${scenarioProgress.chapterTitle || '도입'}${scenarioPageNow ? ` · 원문 p.${scenarioPageNow}` : ''}`
                        : '장 구분 없음 (# 제목으로 장을 나눠요)'}
                    </span>
                    <span className="font-mono text-sky-300 shrink-0">
                      {scenarioProgress.pct}% · {scenarioProgress.done}/{scenarioProgress.total}
                    </span>
                  </div>
                  <div className="h-2 bg-white/10 overflow-hidden">
                    <div className="h-full bg-sky-400 transition-[width] duration-500" style={{ width: `${scenarioProgress.pct}%` }} />
                  </div>
                  {scenarioParsed.chapters.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {scenarioParsed.chapters.map((c, k) => {
                        const state = k < scenarioProgress.rawIdx ? 'done' : k === scenarioProgress.rawIdx ? 'now' : 'todo';
                        return (
                          <button
                            key={c.row}
                            type="button"
                            title={`${c.title}부터 시작하게 옮기기`}
                            onClick={() => {
                              setStreamStatus('idle');
                              setScenarioPos(c.row);
                            }}
                            className={`px-1.5 py-0.5 text-[10px] font-black border max-w-[140px] truncate ${c.sub && state === 'todo' ? 'border-dashed border-violet-300 text-violet-200' : ''} ${
                              state === 'done'
                                ? 'bg-emerald-700/60 border-emerald-500 text-emerald-50'
                                : state === 'now'
                                ? 'bg-[#0047ff] border-sky-300'
                                : 'border-white/20 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {state === 'done' ? '✓ ' : ''}
                            {c.sub ? `↳ ${c.name}` : `${c.no}. ${c.title}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {scenarioPrep && (
                    <div className="border border-white/15 bg-white/5 px-2 py-1 text-[10px] leading-relaxed">
                      <div className="font-black text-amber-300">📝 이 장 준비 · {scenarioPrep.title}</div>
                      {scenarioPrep.memos.map((m) => (
                        <div key={m.line} className="text-slate-200">{m.text}</div>
                      ))}
                      {scenarioPrep.todos.map((t) => (
                        <label key={t.line} className="flex items-start gap-1.5 cursor-pointer">
                          <input type="checkbox" className="mt-0.5" checked={t.done} onChange={() => setScenarioText((prev) => scnToggleTodo(prev, t.line))} />
                          <span className={t.done ? 'line-through text-slate-400' : 'text-slate-100'}>{t.text}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {scenarioPageList.length > 0 && (
                    <label className="flex items-center gap-1.5 text-[10px] text-slate-300">
                      <span className="shrink-0">원문 쪽으로 이동</span>
                      <select
                        value=""
                        onChange={(e) => {
                          const row = Number(e.target.value);
                          if (Number.isFinite(row)) {
                            setStreamStatus('idle');
                            setScenarioPos(row);
                          }
                        }}
                        className="flex-1 min-w-0 bg-white text-slate-800 border border-slate-300 px-1 py-0.5 text-[10px]"
                      >
                        <option value="">{scenarioPageNow ? `지금 p.${scenarioPageNow} (쪽을 고르면 거기부터)` : '쪽을 고르면 거기부터 시작'}</option>
                        {scenarioPageList.map((m) => (
                          <option key={m.row} value={m.row}>
                            p.{m.page}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scenarioProgressPublic}
                      onChange={(e) => setScenarioProgressPublic(e.target.checked)}
                    />
                    플레이어 상단(좌석 버튼 오른쪽)에 진행도 보여주기 (장 이름과 %)
                  </label>
                </div>

                {scenarioBranch && (
                  <div className="p-2 bg-amber-50 border-y border-amber-300 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 text-[11px] font-black text-amber-900">🔀 플레이어가 고른 쪽으로 진행해요</span>
                      <button type="button" className="text-[10px] font-bold text-slate-500 underline" onClick={() => setScenarioBranch(null)}>
                        닫기
                      </button>
                    </div>
                    {scenarioBranch.options.map((o) => (
                      <button
                        key={`${o.i}-${o.label}`}
                        type="button"
                        disabled={o.row < 0}
                        onClick={() => {
                          setStreamStatus('idle');
                          setScenarioPos(o.row);
                          setScenarioBranch(null);
                          showToast(`'${o.label}' → ${o.title}`);
                        }}
                        className="w-full text-left px-2 py-1 bg-white border border-amber-400 text-[12px] font-bold hover:bg-amber-100 disabled:opacity-40"
                      >
                        {o.label}
                        <span className="ml-1 text-[10px] font-normal text-slate-500">{o.row >= 0 ? `→ ${o.title}` : `→ '${o.target}' 장을 찾을 수 없어요`}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="w-full text-left px-2 py-1 text-[11px] text-slate-600 border border-dashed border-slate-300 bg-white/60"
                      onClick={() => {
                        setStreamStatus('idle');
                        setScenarioPos(scenarioBranch.after);
                        setScenarioBranch(null);
                      }}
                    >
                      선택지 건너뛰고 이어서
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-4 bg-[#0a0d14] p-1 font-extrabold text-[11px]">
                  {[
                    { id: 'stream', label: '📖 진행' },
                    { id: 'sound', label: '🔊 효과음' },
                    { id: 'direct', label: '🎬 연출·조사' },
                    { id: 'memo', label: '📝 메모' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setScenarioTab(t.id)}
                      className={`py-1 transition ${
                        scenarioTab === t.id ? 'bg-[#0047ff] text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {scenarioTab === 'stream' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex border border-slate-300">
                        <button
                          type="button"
                          onClick={() => setScenarioEditMode(false)}
                          className={`px-2 py-1 font-black ${!scenarioEditMode ? 'bg-[#0047ff] text-white' : 'bg-white text-slate-600'}`}
                        >
                          진행 보기
                        </button>
                        <button
                          type="button"
                          onClick={() => openScenarioEditor()}
                          title="긴 대본을 장 단위로 편하게 고치는 별도 창을 열어요"
                          className={`px-2 py-1 font-black ${scnEdOpen ? 'bg-[#0047ff] text-white' : 'bg-white text-slate-600'}`}
                        >
                          대본 편집 · 새 탭
                        </button>
                      </div>
                      <select
                        value={scenarioSpeakerMode}
                        onChange={(e) => setScenarioSpeakerMode(e.target.value)}
                        title="'이름: 대사' 꼴이 아닌 줄을 누구 이름으로 보낼지"
                        className="bg-white border border-slate-300 px-1.5 py-1 font-bold"
                      >
                        <option value="narration">보통 줄: 나레이션</option>
                        <option value="character">보통 줄: 고른 캐릭터</option>
                      </select>
                      <span className="ml-auto flex items-center gap-1 text-slate-600 font-bold">
                        자동 간격
                        <select
                          value={streamIntervalSec}
                          onChange={(e) => setStreamIntervalSec(Number(e.target.value))}
                          className="bg-white border border-slate-300 px-1 py-1 font-mono"
                        >
                          {[2, 3, 4, 5, 7, 10].map((x) => (
                            <option key={x} value={x}>
                              {x}초
                            </option>
                          ))}
                        </select>
                      </span>
                    </div>

                    {scenarioEditMode ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {[
                            ['# 장 제목', '# '],
                            ['대사', '이름: '],
                            ['BGM', '[BGM: ]'],
                            ['효과음', '[효과음: ]'],
                            ['컷인', '[컷인: ]'],
                            ['장면', '[장면: ]'],
                            ['핸드아웃', '[핸드아웃: ]'],
                            ['조사 지점', '[조사: ]'],
                            ['멈춤', '[멈춤]'],
                            ['GM 메모', '// '],
                          ].map(([lb, ins]) => (
                            <button
                              key={lb}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                const el = scenarioEditorRef.current;
                                const pos = el ? el.selectionStart : scenarioText.length;
                                const before = scenarioText.slice(0, pos);
                                const needNl = before && !before.endsWith('\n') ? '\n' : '';
                                const next = `${before}${needNl}${ins}${scenarioText.slice(pos)}`;
                                setScenarioText(next);
                                const caret = before.length + needNl.length + (ins.endsWith(']') && ins.includes(': ') ? ins.length - 1 : ins.length);
                                requestAnimationFrame(() => {
                                  try {
                                    el?.focus();
                                    el?.setSelectionRange(caret, caret);
                                  } catch {
                                    /* ignore */
                                  }
                                });
                              }}
                              className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 font-bold hover:border-[#0047ff]"
                            >
                              + {lb}
                            </button>
                          ))}
                        </div>
                        <textarea
                          ref={scenarioEditorRef}
                          rows={14}
                          value={scenarioText}
                          onChange={(e) => setScenarioText(e.target.value)}
                          className="w-full bg-white border border-slate-300 p-2 text-xs leading-relaxed font-mono select-text"
                        />
                        <div className="text-[10px] text-slate-500 leading-relaxed">
                          # 제목 = 장 나누기 (진척도 기준) · 이름: 대사 = 그 이름의 캐릭터로 말하기 · [명령: 이름] = 연출 ·
                          [멈춤] = 자동 진행 쉬기 · // = 보내지 않는 GM 메모. 이 기기에 방별로 저장돼요.
                        </div>
                      </div>
                    ) : (
                      <div className="scenario-script max-h-[38vh] overflow-y-auto border border-slate-200 bg-white">
                        {scenarioParsed.rows.map((row) => {
                          if (row.kind === 'blank') return <div key={row.i} className="h-1.5" />;
                          const isNext = row.i === scenarioNextIdx;
                          const isPast = row.i < scenarioPos && row.kind !== 'heading' && row.kind !== 'comment';
                          if (row.kind === 'heading') {
                            return (
                              <div
                                key={row.i}
                                className="px-2 py-1 bg-[#0a0d14] text-sky-200 font-black text-[11px] sticky top-0 z-[1]"
                              >
                                ▌{row.text}
                              </div>
                            );
                          }
                          if (row.kind === 'comment') {
                            return (
                              <div key={row.i} className="px-2 py-0.5 text-[10px] italic text-amber-700 bg-amber-50">
                                GM · {row.text}
                              </div>
                            );
                          }
                          const dirColor =
                            row.kind === 'directive'
                              ? /멈춤|대기|pause/i.test(row.cmd)
                                ? 'bg-rose-100 text-rose-700 border-rose-300'
                                : /효과음|se|sfx/i.test(row.cmd)
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : /bgm|음악/i.test(row.cmd)
                                ? 'bg-violet-50 text-violet-700 border-violet-300'
                                : /조사/.test(row.cmd)
                                ? 'bg-amber-50 text-amber-700 border-amber-300'
                                : 'bg-sky-50 text-sky-700 border-sky-300'
                              : '';
                          return (
                            <div
                              key={row.i}
                              onClick={() => {
                                setStreamStatus('idle');
                                setScenarioPos(row.i);
                              }}
                              onDoubleClick={() => {
                                const res = runScenarioRow(row) || {};
                                setScenarioPos(res.jump !== undefined ? res.jump : row.i + 1);
                              }}
                              title="한 번: 여기로 옮기기 · 두 번: 이 줄 바로 보내기"
                              className={`group px-2 py-1 flex items-start gap-1.5 cursor-pointer border-l-4 ${
                                isNext
                                  ? 'border-[#0047ff] bg-blue-50'
                                  : isPast
                                  ? 'border-transparent text-slate-400'
                                  : 'border-transparent hover:bg-slate-50 text-slate-800'
                              }`}
                            >
                              <span className={`w-3 shrink-0 font-black ${isNext ? 'text-[#0047ff]' : 'text-transparent'}`}>▶</span>
                              {row.kind === 'directive' ? (
                                <span className={`px-1.5 border font-black ${isPast ? 'opacity-50' : ''} ${dirColor}`}>
                                  {row.cmd}
                                  {row.arg ? ` · ${row.arg}` : ''}
                                </span>
                              ) : (
                                <span className="flex-1 min-w-0 whitespace-pre-wrap break-words leading-relaxed">
                                  {row.speaker && (
                                    <b className={isPast ? '' : 'text-[#0047ff]'}>
                                      {row.speaker}
                                      {Object.values(characters).some(
                                        (c) => c.name === row.speaker || String(c.name || '').split(/\s+/)[0] === row.speaker
                                      )
                                        ? ''
                                        : ' (캐릭터 없음)'}
                                      :{' '}
                                    </b>
                                  )}
                                  {row.speaker ? row.body : row.text}
                                </span>
                              )}
                              <button
                                type="button"
                                title="이 줄만 바로 보내기"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const res = runScenarioRow(row) || {};
                                  setScenarioPos(res.jump !== undefined ? res.jump : row.i + 1);
                                }}
                                className="ml-auto opacity-0 group-hover:opacity-100 px-1 bg-[#0047ff] text-white text-[9px] font-black shrink-0"
                              >
                                보내기
                              </button>
                            </div>
                          );
                        })}
                        {scenarioNextIdx === undefined && (
                          <div className="px-2 py-2 text-center font-black text-emerald-700 bg-emerald-50">■ 시나리오 끝</div>
                        )}
                      </div>
                    )}

                    {!scenarioEditMode && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={scenarioStepBack}
                          className="px-2 py-1.5 bg-white border border-slate-300 font-black"
                        >
                          ⏮ 앞 줄
                        </button>
                        <button
                          type="button"
                          onClick={scenarioSendNext}
                          disabled={streamStatus === 'running' || scenarioNextIdx === undefined}
                          className="px-3 py-1.5 bg-[#0047ff] text-white font-black disabled:bg-slate-300"
                        >
                          ▶ 이 줄 보내고 다음
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (scenarioNextIdx !== undefined) setScenarioPos(scenarioNextIdx + 1);
                          }}
                          disabled={scenarioNextIdx === undefined}
                          className="px-2 py-1.5 bg-white border border-slate-300 font-black disabled:opacity-40"
                        >
                          ⏭ 건너뛰기
                        </button>
                        <span className="ml-auto flex items-center gap-1">
                          {streamStatus === 'running' ? (
                            <button
                              type="button"
                              onClick={() => setStreamStatus('paused')}
                              className="px-3 py-1.5 bg-amber-500 text-white font-black"
                            >
                              ⏸ 자동 멈춤
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={scenarioNextIdx === undefined}
                                onClick={() => {
                                  autoChapterRef.current = scenarioChapterAt(scenarioParsed.chapters, scenarioNextIdx);
                                  setStreamStatus('running');
                                }}
                                title="지금 줄부터 이번 장 끝(또는 [멈춤])까지 간격대로 보내요"
                                className="px-3 py-1.5 bg-emerald-600 text-white font-black disabled:bg-slate-300"
                              >
                                {streamStatus === 'paused' ? '▶ 이어서 자동' : '⏯ 이 장 자동 진행'}
                              </button>
                              <button
                                type="button"
                                disabled={scenarioNextIdx === undefined}
                                onClick={() => {
                                  autoChapterRef.current = -2;
                                  setStreamStatus('running');
                                }}
                                title="장 구분과 상관없이 [멈춤]이나 끝까지"
                                className="px-2 py-1.5 bg-white border border-emerald-600 text-emerald-700 font-black disabled:opacity-40"
                              >
                                끝까지
                              </button>
                            </>
                          )}
                        </span>
                      </div>
                    )}
                    {!scenarioEditMode && (
                      <div className="text-[10px] text-slate-500">
                        줄을 한 번 누르면 거기로 옮기고, 두 번 누르면 바로 보내요. 처음으로:{' '}
                        <button type="button" className="underline" onClick={() => setScenarioPos(0)}>
                          맨 위로
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {scenarioTab === 'sound' && (
                  <div className="space-y-3">
                    <div className="p-2.5 bg-white border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-[#0047ff]">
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
                            className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 border border-slate-200"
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
                              className="bg-white border border-slate-300 px-1.5 py-0.5 text-[11px] max-w-[180px]"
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

                    <div className="p-2.5 bg-white border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-[#0047ff]">🔊 효과음 (누르면 모두에게 재생)</span>
                        <button
                          type="button"
                          onClick={() => triggerSyncedSfx('__stop')}
                          className="px-2 py-0.5 bg-slate-800 text-white font-black text-[10px]"
                        >
                          ■ 모두 멈춤
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {allSfx.map((sfx) => (
                          <div key={sfx.id} className="group relative flex">
                            <button
                              type="button"
                              onClick={() => playSfxItem(sfx)}
                              title={sfx.builtin ? '기본 효과음' : '직접 넣은 효과음'}
                              className={`flex-1 min-w-0 px-2 py-2 border text-left font-extrabold text-[11px] truncate transition ${
                                sfx.builtin
                                  ? 'bg-slate-50 hover:bg-blue-50 border-slate-300 hover:border-[#0047ff] text-slate-800'
                                  : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                              }`}
                            >
                              {sfx.builtin ? '' : '♪ '}
                              {sfx.label}
                            </button>
                            <button
                              type="button"
                              title={sfx.builtin ? '목록에서 숨기기' : '삭제'}
                              onClick={() => {
                                if (sfx.builtin) {
                                  saveSfxLibrary({
                                    ...sfxLibrary,
                                    hiddenBuiltins: [...(sfxLibrary.hiddenBuiltins || []), sfx.id],
                                  });
                                } else {
                                  saveSfxLibrary({
                                    ...sfxLibrary,
                                    list: (sfxLibrary.list || []).filter((x) => x.id !== sfx.id),
                                  });
                                }
                              }}
                              className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-rose-600 text-white text-[9px] font-black hidden group-hover:flex items-center justify-center"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                      {(sfxLibrary.hiddenBuiltins || []).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                          숨긴 기본 효과음:
                          {(sfxLibrary.hiddenBuiltins || []).map((id) => {
                            const b = SCENARIO_SFX_LIST.find((x) => x.id === id);
                            if (!b) return null;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() =>
                                  saveSfxLibrary({
                                    ...sfxLibrary,
                                    hiddenBuiltins: (sfxLibrary.hiddenBuiltins || []).filter((x) => x !== id),
                                  })
                                }
                                className="px-1.5 py-0.5 border border-slate-300 hover:border-[#0047ff]"
                              >
                                ↺ {b.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-200 space-y-1.5">
                        <div className="font-black text-slate-700">효과음 넣기</div>
                        <input
                          value={newSfxLabel}
                          onChange={(e) => setNewSfxLabel(e.target.value)}
                          placeholder="이름 (대본에서 [효과음: 이름]으로 불러요)"
                          className="w-full bg-white border border-slate-300 px-2 py-1"
                        />
                        <div className="flex items-center gap-1">
                          <input
                            value={newSfxUrl}
                            onChange={(e) => setNewSfxUrl(e.target.value)}
                            placeholder="소리 파일 주소 (https://...mp3)"
                            className="flex-1 min-w-0 bg-white border border-slate-300 px-2 py-1"
                          />
                          <button
                            type="button"
                            disabled={!/^https:\/\//i.test(newSfxUrl.trim())}
                            onClick={() => {
                              const url = newSfxUrl.trim();
                              const label = newSfxLabel.trim() || decodeURIComponent(url.split('/').pop() || '효과음').replace(/\.[^.]+$/, '').slice(0, 24);
                              saveSfxLibrary({
                                ...sfxLibrary,
                                list: [...(sfxLibrary.list || []), { id: `sfx-${Date.now()}`, label, url, volume: 0.8 }],
                              });
                              setNewSfxLabel('');
                              setNewSfxUrl('');
                              showToast(`효과음 '${label}'을(를) 넣었어요.`);
                            }}
                            className="px-2 py-1 bg-[#0047ff] text-white font-black disabled:bg-slate-300"
                          >
                            주소로 추가
                          </button>
                          <label className="px-2 py-1 bg-emerald-600 text-white font-black cursor-pointer">
                            파일 올리기
                            <input
                              type="file"
                              accept="audio/*"
                              multiple
                              className="hidden"
                              onChange={async (e) => {
                                const files = Array.from(e.target.files || []);
                                e.target.value = '';
                                const added = [];
                                for (const f of files) {
                                  const res = await storeAudioFile(f, roomId);
                                  if (!res.url) {
                                    showToast(
                                      res.where === 'too-big'
                                        ? `'${f.name}'은(는) 300KB보다 커서 Storage 없이는 못 넣어요. 주소로 넣어 주세요.`
                                        : `'${f.name}'을(를) 읽지 못했어요.`
                                    );
                                    continue;
                                  }
                                  added.push({
                                    id: `sfx-${Date.now()}-${added.length}`,
                                    label:
                                      (files.length === 1 && newSfxLabel.trim()) ||
                                      String(f.name || '효과음').replace(/\.[^.]+$/, '').slice(0, 24),
                                    url: res.url,
                                    volume: 0.8,
                                  });
                                }
                                if (!added.length) return;
                                saveSfxLibrary({ ...sfxLibrary, list: [...(sfxLibrary.list || []), ...added] });
                                setNewSfxLabel('');
                                showToast(`효과음 ${added.length}개를 넣었어요.`);
                              }}
                            />
                          </label>
                        </div>
                        {(sfxLibrary.list || []).length > 0 && (
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {(sfxLibrary.list || []).map((x) => (
                              <div key={x.id} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-1.5 py-1">
                                <input
                                  defaultValue={x.label}
                                  onBlur={(e) => {
                                    const v = e.target.value.trim();
                                    if (!v || v === x.label) return;
                                    saveSfxLibrary({
                                      ...sfxLibrary,
                                      list: sfxLibrary.list.map((y) => (y.id === x.id ? { ...y, label: v } : y)),
                                    });
                                  }}
                                  className="flex-1 min-w-0 bg-transparent font-bold"
                                />
                                <span className="text-[9px] text-slate-400">소리</span>
                                <input
                                  type="range"
                                  min={0.1}
                                  max={1}
                                  step={0.05}
                                  defaultValue={x.volume ?? 0.8}
                                  onPointerUp={(e) => {
                                    const v = Number(e.currentTarget.value);
                                    saveSfxLibrary({
                                      ...sfxLibrary,
                                      list: sfxLibrary.list.map((y) => (y.id === x.id ? { ...y, volume: v } : y)),
                                    });
                                  }}
                                  className="w-16"
                                />
                                <button
                                  type="button"
                                  title="내 화면에서만 들어보기"
                                  onClick={() => playSfxUrl(x.url, x.volume)}
                                  className="px-1 border border-slate-300 font-bold"
                                >
                                  🔈
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 leading-relaxed">
                          파일은 Storage가 켜져 있으면 그대로 올리고, 꺼져 있으면 300KB 이하만 넣을 수 있어요. 목록은 방에 저장돼 모두에게 같이 들려요.
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {scenarioTab === 'direct' && (
                  <div className="space-y-3">
                    {/* ★ v10: 장면 넘기기 (전환 연출 포함) */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-[#0047ff]">🎞 장면 넘기기</span>
                        <button
                          type="button"
                          onClick={() => {
                            const i = scenes.findIndex((x) => x.id === activeSceneId);
                            const nx = scenes[i + 1];
                            if (nx) switchActiveScene(nx.id);
                            else showToast('마지막 장면이에요.');
                          }}
                          className="px-2 py-0.5 bg-[#0047ff] text-white font-black"
                        >
                          다음 장면 ▶
                        </button>
                      </div>
                      <div className="flex gap-1 overflow-x-auto pb-1">
                        {scenes.map((sc, k) => (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => switchActiveScene(sc.id)}
                            className={`shrink-0 w-24 border-2 text-left ${
                              sc.id === activeSceneId ? 'border-[#0047ff]' : 'border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            <div
                              className="h-12 bg-slate-200 bg-cover bg-center"
                              style={{
                                backgroundColor: sc.tint || '#e2e8f0',
                                backgroundImage: sc.fgImageUrl || sc.bgImageUrl ? `url("${sc.fgImageUrl || sc.bgImageUrl}")` : undefined,
                              }}
                            />
                            <div className="px-1 py-0.5 text-[10px] font-black truncate">
                              {k + 1}. {sc.name}
                            </div>
                            <div className="px-1 pb-0.5 text-[9px] text-slate-500 truncate">
                              {SCENE_TRANSITIONS.find((t) => t.id === (sc.transition?.type || 'none'))?.label}
                            </div>
                          </button>
                        ))}
                      </div>
                      <div className="text-[10px] text-slate-500">전환 효과는 장면 목록 창의 '들어올 때'에서 정해요.</div>
                    </div>

                    {/* ★ v10: 조사 지점 */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-[#0047ff]">🔍 조사 지점 · {activeScene?.name}</span>
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              addInvestigationSpot(
                                Math.round((-boardPan.x + 420) / boardZoom),
                                Math.round((-boardPan.y + 260) / boardZoom)
                              )
                            }
                            className="px-2 py-0.5 bg-white border border-amber-500 text-amber-700 font-black"
                          >
                            + 지점 놓기
                          </button>
                          <button
                            type="button"
                            onClick={flashSpotsForAll}
                            title="조사할 수 있는 곳을 모두의 화면에서 몇 초 동안 반짝이게"
                            className="px-2 py-0.5 bg-amber-400 text-slate-900 font-black"
                          >
                            ✦ 반짝이기
                          </button>
                        </span>
                      </div>
                      {(activeScene?.spots || []).length === 0 ? (
                        <div className="text-[10px] text-slate-500">
                          아직 없어요. 맵을 우클릭해서 '여기 조사 지점 놓기'를 고르거나 위 버튼을 눌러요.
                        </div>
                      ) : (
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {(activeScene?.spots || []).map((sp) => (
                            <div key={sp.id} className="flex items-center gap-1.5 px-1.5 py-1 bg-slate-50 border border-slate-200">
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                  sp.state === 'done' ? 'bg-emerald-500' : sp.state === 'hidden' ? 'bg-slate-400' : 'bg-amber-500'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewSceneId(null);
                                  setSpotPopId(sp.id);
                                }}
                                className="flex-1 min-w-0 text-left font-bold truncate hover:text-[#0047ff]"
                              >
                                {sp.label}
                                {sp.skill ? <span className="text-slate-400 font-normal"> · {sp.skill}</span> : null}
                              </button>
                              {[
                                ['hidden', '숨김'],
                                ['open', '공개'],
                                ['done', '끝'],
                              ].map(([st, lb]) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    patchSceneSpots(activeScene.id, (list) =>
                                      list.map((x) => (x.id === sp.id ? { ...x, state: st } : x))
                                    )
                                  }
                                  className={`px-1.5 py-0.5 text-[10px] font-black border ${
                                    (sp.state || 'open') === st ? 'bg-[#0047ff] text-white border-[#0047ff]' : 'border-slate-300 text-slate-600'
                                  }`}
                                >
                                  {lb}
                                </button>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 bg-white border border-slate-200 space-y-2">
                      <div className="font-extrabold text-[#0047ff]">
                        🎭 원클릭 장면 분위기 프리셋
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { label: '평온', tint: '#f4f6fa', blur: 4, sfx: null },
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
                            className="py-2 bg-slate-50 hover:bg-[#0047ff] hover:text-white border border-slate-300 font-extrabold text-slate-800 transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5">
                      <div className="font-extrabold text-[#0047ff]">
                        🎬 등록된 컷인 빠른 송출
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {cutinPresets.map((ci) => (
                          <div
                            key={ci.id}
                            className="px-2 py-1.5 bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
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
                              className="px-2 py-0.5 bg-[#0047ff] text-white font-bold text-[10px] shrink-0"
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
                      <label className="block text-[10px] font-extrabold text-[#0047ff] mb-1">
                        GM 전용 비공개 메모
                      </label>
                      <textarea
                        rows={4}
                        value={gmSecretNotes}
                        onChange={(e) => setGmSecretNotes(e.target.value)}
                        className="w-full bg-white border border-slate-300 p-2 text-xs leading-relaxed"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-extrabold text-[#0047ff] text-[11px]">
                        세션 진행 체크리스트
                      </div>
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {gmChecklist.map((chk) => (
                          <div
                            key={chk.id}
                            className="px-2 py-1 bg-white border border-slate-200 flex items-center justify-between gap-2"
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
                          className="flex-1 bg-white border border-slate-300 px-2 py-1 text-[11px]"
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
                          className="px-2.5 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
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

          {/* 5. INVESTIGATOR SHEET WINDOW (★ v5: Roll20 CoC 7판 시트 스타일) */}
          {sheetWindowOpen && sheetChar && (
            <CocSheetWindow
              key={`${sheetChar.id}-${sheetOpenNonce}`}
              char={sheetChar}
              characters={Object.values(characters)}
              canEdit={canEditSheetChar}
              isGm={isGm}
              initialTab={sheetInitialTab}
              onClose={() => setSheetWindowOpen(false)}
              onSelectChar={(id) => {
                setSheetCharId(id);
                const ch = characters[id];
                if (ch && (isGm || ch.ownerSeat === userRole)) setActiveCharId(id);
              }}
              onPatch={(patch) => patchCharacter(sheetChar.id, patch)}
              onRoll={(cmd) => executeChatOrCommand(cmd, { speakerId: sheetChar.id })}
              onSetExpression={setCharExpression}
              getStandingUrl={getStandingUrl}
              getTokenUrl={getTokenUrl}
              onUploadStanding={(cid, exprId, f) => uploadStandingImage(cid, exprId, f)}
              onUploadExpressionsBulk={(files) => uploadExpressionsBulk(sheetChar.id, files)}
              onRemoveStanding={removeStandingImage}
              localStandingCount={localOnlyStandings.length}
              onShareLocalStandings={shareLocalStandings}
              onUploadToken={(cid, f) => uploadStandingImage(cid, '__token', f)}
              onRemoveToken={(cid) => removeStandingImage(cid, '__token')}
              onDeleteChar={() => deleteCharacter(sheetChar.id)}
              onImportCcfolia={(text, mode) => importCcfoliaJson(text, mode, sheetChar)}
              showToast={showToast}
            />
          )}

          {/* ★ v10: 이미지함 */}
          {assetLibraryOpen && (
            <AssetLibraryWindow
              isGm={isGm}
              scenes={scenes}
              panels={panels}
              characters={characters}
              standings={mergedStandings}
              personal={personalAssets}
              canEditChar={(cid) => isGm || characters[cid]?.ownerSeat === userRole}
              hint={
                boardDropPosRef.current && isGm
                  ? '고른 그림은 우클릭한 자리에 놓여요.'
                  : isGm
                  ? '그림을 맵으로 끌어다 놓으면 그 자리에 패널이 생겨요.'
                  : ''
              }
              onClose={() => {
                boardDropPosRef.current = null;
                setAssetLibraryOpen(false);
              }}
              onPlace={(url, layer, title) => {
                const pos = boardDropPosRef.current;
                createPanel(url, layer, title, pos ? { x: pos.x, y: pos.y } : null);
                boardDropPosRef.current = null;
                showToast(layer === 'front' ? '스크린으로 맵 맨 앞에 놓았어요.' : '패널로 맵에 놓았어요.');
              }}
              onSetScene={(url, field) => {
                if (!viewScene) return;
                const updated = { ...viewScene, [field]: url };
                setScenes((prev) => prev.map((x) => (x.id === viewScene.id ? updated : x)));
                syncSceneDoc(updated);
                showToast(field === 'fgImageUrl' ? '지금 장면의 전경 맵을 바꿨어요.' : '지금 장면의 배경을 바꿨어요.');
              }}
              onNewScene={(url, label) => {
                const created = {
                  id: `scene-${Date.now()}`,
                  name: label || '새 장면',
                  tint: '#f4f6fa',
                  bgBlur: 4,
                  bgImageUrl: url,
                  fgImageUrl: '',
                  transition: { type: 'fade', ms: 1200, showTitle: true },
                };
                setScenes((prev) => [...prev, created]);
                syncSceneDoc(created);
                showToast(`'${created.name}' 장면을 만들었어요. 장면 목록에서 전환할 수 있어요.`);
              }}
              onZoom={(url) => setZoomImageUrl(url)}
              onOpenStanding={(cid) => openSheetFor(cid, 'standing')}
              onUploadPersonal={async (files) => {
                const added = [];
                for (const f of files) {
                  const url = await storeImage(f, 'library', [1600, 1600, 0.82, false], 3000);
                  if (url)
                    added.push({
                      id: `my-${Date.now()}-${added.length}`,
                      url,
                      label: String(f.name || '이미지').replace(/\.[^.]+$/, '').slice(0, 30),
                      ts: Date.now(),
                    });
                }
                if (!added.length) return;
                const next = [...added, ...personalAssets];
                setPersonalAssets(next);
                idbSet('personalAssetLibrary', next);
                showToast(`내 이미지에 ${added.length}장을 넣었어요. 이 기기에만 저장돼요.`);
              }}
              onRemovePersonal={(id) => {
                const next = personalAssets.filter((x) => x.id !== id);
                setPersonalAssets(next);
                idbSet('personalAssetLibrary', next);
              }}
            />
          )}

          {/* ★ v9: UI 디자인 편집 창 */}
          {/* ★ v11: 관리자 콘솔 (GM 전용) */}
          {/* ★ v21: 채팅 팔레트 — 현재 창 안에서 움직이는 반투명 창 */}
          {paletteOpen && activeChar && (
            <MapFloatingWindow
              title={`채팅 팔레트 · ${activeChar.name}`}
              icon={<FileText className="w-3.5 h-3.5 text-sky-400" />}
              initialPos={{ x: Math.max(12, window.innerWidth - 760), y: Math.max(64, window.innerHeight - 560) }}
              initialWidth={360}
              initialHeight={440}
              minWidth={260}
              minHeight={200}
              opacity={palOpacity / 100}
              onClose={() => setPaletteOpen(false)}
              headerExtra={
                <label className="flex items-center gap-1 text-[10px] font-bold text-slate-200" title="창 투명도 (낮을수록 투명)" onPointerDown={(e) => e.stopPropagation()}>
                  투명도
                  <input
                    type="range"
                    min={30}
                    max={100}
                    step={5}
                    value={palOpacity}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPalOpacity(v);
                      try {
                        localStorage.setItem('vtt_pal_opacity', String(v));
                      } catch {
                        /* 무시 */
                      }
                    }}
                    className="w-16"
                  />
                  <span className="font-mono w-7 text-right">{palOpacity}%</span>
                </label>
              }
            >
              <div className="flex flex-col h-full min-h-0 bg-slate-50">
                <div className="px-2 py-1 bg-[#0a0d14] text-slate-300 text-[10px] font-bold">한 번: 입력칸에 · 두 번: 바로 굴림 · 제목줄을 끌어 옮겨요</div>
                {palGroups.length > 1 && (
                  <div className="vtt-tabs flex flex-wrap gap-0.5 p-1 bg-white border-b border-slate-200 text-[11px] font-bold">
                    {palGroups.map((g, i) => (
                      <button
                        key={`${g.title}-${i}`}
                        type="button"
                        onClick={() => setPalGroup(i)}
                        className={`px-2 py-0.5 ${palCur === g ? 'bg-[#1f4bff] text-white' : 'text-slate-600 hover:text-[#1f4bff]'}`}
                      >
                        {g.title}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex-1 min-h-0 overflow-y-auto p-1.5 grid grid-cols-2 gap-1 content-start text-[11px]">
                  {(palCur ? palCur.items : []).map((it, i) => (
                    <button
                      key={`${it.line}-${i}`}
                      type="button"
                      title={it.line}
                      onClick={(e) => {
                        if (e.detail > 1) return;
                        setChatInput(it.line);
                        setSugDismiss(it.line);
                        chatTextareaRef.current && chatTextareaRef.current.focus();
                      }}
                      onDoubleClick={() => {
                        executeChatOrCommand(it.line);
                        setChatInput('');
                      }}
                      className="flex items-center gap-1.5 px-2 py-1 bg-white hover:bg-blue-50 border border-slate-200 text-slate-700 text-left"
                    >
                      <span className="flex-1 min-w-0 truncate font-bold">{it.label}</span>
                      {it.sub ? <span className="text-[9px] font-mono text-violet-600">{it.sub}</span> : null}
                      {it.value !== null ? <span className="font-mono text-[#1f4bff] font-black">{it.value}</span> : null}
                    </button>
                  ))}
                </div>
                  <div className="px-2 py-1 border-t border-slate-200 flex items-center justify-between gap-1 text-[10px] font-bold">
                  <div className="flex gap-1">
                    {[
                      ['보너스', 'CCB<=60'],
                      ['페널티', 'CCP<=60'],
                      ['대항', '/opposed 60 vs 50'],
                      ['합동', '/combine 60 50'],
                    ].map(([lb, cmd]) => (
                      <button
                        key={lb}
                        type="button"
                        onClick={() => setChatInput(cmd)}
                        className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-600"
                      >
                        {lb}
                      </button>
                    ))}
                  </div>
                  {!sugOn && (
                    <button
                      type="button"
                      className="text-[#0047ff] underline"
                      onClick={() => {
                        setSugOn(true);
                        try {
                          localStorage.setItem('vtt_palette_suggest', 'on');
                        } catch {
                          /* 무시 */
                        }
                      }}
                    >
                      자동완성 켜기
                    </button>
                  )}
                  {activeChar && canEditActiveChar && (
                    <button
                      type="button"
                      onClick={() => openSheetFor(activeChar.id, 'palette')}
                      className="text-[#0047ff] underline"
                    >
                      팔레트 편집
                    </button>
                  )}
                </div>
              </div>
            </MapFloatingWindow>
          )}

          {scnEdOpen && isGm && (
            <ScenarioEditorWindow
              text={scenarioText}
              onChange={setScenarioText}
              refs={scnRefs}
              pos={scenarioPos}
              nextIdx={scenarioNextIdx}
              autoSec={streamIntervalSec}
              onSetPos={(i) => {
                setStreamStatus('idle');
                setScenarioPos(i);
              }}
              popupWin={scnEdWin}
              rootStyle={themeRootStyle}
              onClose={closeScenarioEditor}
              onToggleMode={toggleScnEdMode}
              mode={scnEdMode}
              roomId={roomId}
              onPreviewSfx={previewSfxLocal}
            />
          )}
          {adminOpen && isGm && (
            <AdminConsoleWindow
              tab={adminTab}
              onTab={setAdminTab}
              onClose={closeAdmin}
              popupWin={adminWin}
              rootStyle={themeRootStyle}
              onToggleMode={toggleAdminMode}
              startPage={startPage}
              onSaveStartPage={saveStartPage}
              onUploadStartBg={uploadStartBg}
              onUploadStartSticker={uploadStartSticker}
              roomId={roomId}
              designNode={
                <DesignEditorWindow
                embedded
              isGm={isGm}
              personalVars={personalUiTheme?.themeVars || {}}
              roomVars={roomTheme.vars || {}}
              personalImages={Object.fromEntries(
                Object.entries(personalUiTheme || {}).filter(([k]) => k !== 'themeVars')
              )}
              roomImages={roomTheme.images || {}}
              editMode={uiEditMode}
              onClose={() => setDesignEditorOpen(false)}
              onChangePersonalVars={(v) => savePersonalTheme({ ...personalUiTheme, themeVars: v })}
              onResetPersonal={() => {
                const next = { ...personalUiTheme };
                delete next.themeVars;
                savePersonalTheme(next);
              }}
              onSaveRoom={(vars) => {
                const next = { ...roomTheme, vars };
                setRoomTheme(next);
                syncMetaDoc('theme', { roomTheme: next });
                showToast('방 전체 기본 디자인을 저장했어요.');
              }}
              onSetImage={setThemeImage}
              onToggleEditMode={() => setUiEditMode((v) => !v)}
              onApplyTemplate={applyUiTemplate}
              onPreviewRoom={setRoomPreviewVars}
            />
              }
              allowPlayerEdit={allowPlayerEdit}
              onToggleAllowPlayerEdit={() => {
                const next = !allowPlayerEdit;
                setAllowPlayerEdit(next);
                syncMetaDoc('uitheme', { allowPlayerEdit: next });
                showToast(next ? '플레이어가 자기 화면을 꾸밀 수 있어요.' : '플레이어의 UI 꾸미기를 숨겼어요.');
              }}
              progressPublic={scenarioProgressPublic}
              onToggleProgressPublic={() => setScenarioProgressPublic((v) => !v)}
              onOpenSiteEditor={() => {
                try {
                  window.focus();
                } catch {
                  /* 무시 */
                }
                SiteEditorBridge.set({ openTick: Date.now() });
                showToast('메인 화면에서 고칠 요소를 클릭하세요.');
              }}
              onExportBackup={exportRoomBackupJson}
              lastErrorText={lastErrorText}
              onClearLastError={() => {
                try {
                  localStorage.removeItem('vtt_last_error');
                } catch {
                  /* 무시 */
                }
                setLastErrorText('');
              }}
            />
          )}

          {designEditorOpen && (
            <DesignEditorWindow
              isGm={isGm}
              personalVars={personalUiTheme?.themeVars || {}}
              roomVars={roomTheme.vars || {}}
              personalImages={Object.fromEntries(
                Object.entries(personalUiTheme || {}).filter(([k]) => k !== 'themeVars')
              )}
              roomImages={roomTheme.images || {}}
              editMode={uiEditMode}
              onClose={() => setDesignEditorOpen(false)}
              onChangePersonalVars={(v) => savePersonalTheme({ ...personalUiTheme, themeVars: v })}
              onResetPersonal={() => {
                const next = { ...personalUiTheme };
                delete next.themeVars;
                savePersonalTheme(next);
              }}
              onSaveRoom={(vars) => {
                const next = { ...roomTheme, vars };
                setRoomTheme(next);
                syncMetaDoc('theme', { roomTheme: next });
                showToast('방 전체 기본 디자인을 저장했어요.');
              }}
              onSetImage={setThemeImage}
              onToggleEditMode={() => setUiEditMode((v) => !v)}
              onApplyTemplate={applyUiTemplate}
              onPreviewRoom={setRoomPreviewVars}
            />
          )}

          {/* ★ v5: GM 맵 패널 관리 창 */}
          {panelManagerOpen && isGm && (
            <PanelManagerWindow
              panels={panels.filter(
                (p) => p.sceneId === '*' || p.sceneId === viewSceneId || (!p.sceneId && viewSceneId === scenes[0]?.id)
              )}
              activeSceneId={viewSceneId}
              focusId={selectedPanelId}
              onClose={() => setPanelManagerOpen(false)}
              onCreateFromFiles={createPanelsFromFiles}
              onCreateFromUrl={(url, layer) => createPanel(url, layer)}
              onPatch={patchPanel}
              onDelete={deletePanel}
              onDuplicate={duplicatePanel}
              onReplaceImage={replacePanelImage}
            />
          )}

          <div ref={setYtHost} className="absolute inset-0 pointer-events-none" aria-hidden="true" />

          {/* 6. LOG VIEWER WINDOW */}
          {logViewerOpen && (
            <MapFloatingWindow
              title="세션 채팅 · 판정 로그 뷰어"
              icon={<BookOpen className="w-3.5 h-3.5 text-sky-400" />}
              initialPos={{ x: 300, y: 76 }}
              initialWidth={500}
              onClose={() => {
                setLogViewerOpen(false);
                setFullLogs(null);
              }}
              headerExtra={
                <div className="flex items-center gap-1">
                  <label
                    title="저장된 로그(.txt/.json) 또는 방 백업(.json) 불러오기"
                    className="px-2 py-0.5 bg-white/15 hover:bg-white/25 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer"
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
                                  setMessages(parsed.messages);
                                  Object.values(parsed.characters).forEach((ch) =>
                                      syncCharacterDoc(ch)
                                  );
                                  parsed.handouts.forEach((ho) => syncHandoutDoc(ho));
                                  parsed.scenes.forEach((sc) => syncSceneDoc(sc));
                                  parsed.messages.forEach((mg) => syncMessageDoc(mg));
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
                              senderColor: '#0047ff',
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
                    onClick={async () => {
                      const src = importedLogs || fullLogs || (await fetchFullLogs(false)) || messages;
                      const list = src.filter(
                        (m) =>
                          !logExcludeSecret ||
                          (!m.isSecret &&
                            !(Array.isArray(m.allowedSeats) && m.allowedSeats.length))
                      );
                      // ★ v7: 코코포리아 로그처럼 탭별 색 · 아이콘 · 판정 배지
                      const htmlDoc = buildSessionLogHtml({
                        title: roomTitle,
                        messages: list.filter(
                          (m) => logChannelFilter === 'all' || m.channelId === logChannelFilter
                        ),
                        channels,
                        iconFor: (m) => {
                          const u =
                            getTokenUrl(m.senderId) ||
                            getStandingUrl(m.senderId, 'normal');
                          return /^https:\/\//i.test(u || '') ? u : '';
                        },
                      });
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
                    className="px-2 py-0.5 bg-[#0047ff] text-white font-bold text-[10px] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>HTML 저장</span>
                  </button>
                  <label
                    title="시크릿 판정과 귓속말 탭 내용을 저장 파일에서 뺍니다"
                    className="px-1.5 py-0.5 bg-white/10 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={logExcludeSecret}
                      onChange={(e) => setLogExcludeSecret(e.target.checked)}
                    />
                    비밀 제외
                  </label>
                </div>
              }
            >
              <div className="space-y-2">
                {importedLogs && (
                  <div className="px-2.5 py-1 bg-amber-50 border border-amber-300 flex items-center justify-between text-[11px] font-bold text-amber-900">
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

                {!importedLogs && db && (
                  <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>
                      {fullLogs
                        ? `서버의 전체 로그 ${fullLogs.length}개를 보는 중 (화면에는 최근 500개까지만 표시, 저장 파일에는 전부 포함)`
                        : '지금은 최근 300개만 보여요. 저장하면 전체가 담깁니다.'}
                    </span>
                    <button
                      type="button"
                      disabled={fullLogsBusy}
                      onClick={() => (fullLogs ? fetchFullLogs() : fetchFullLogs())}
                      className="px-2 py-0.5 border border-slate-300 bg-white font-bold shrink-0 hover:border-[#0047ff] hover:text-[#0047ff]"
                    >
                      {fullLogsBusy ? '받는 중…' : fullLogs ? '새로 받기' : '전체 불러오기'}
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    placeholder="대화 내용 / 화자 검색..."
                    className="flex-1 bg-white border border-slate-300 px-2.5 py-1 text-[11px]"
                  />
                  <select
                    value={logChannelFilter}
                    onChange={(e) => setLogChannelFilter(e.target.value)}
                    className="bg-white border border-slate-300 px-2 py-1 text-[11px]"
                  >
                    <option value="all">전체 탭</option>
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 bg-white p-2 space-y-1.5 select-text">
                  {(importedLogs || fullLogs || messages)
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
                    .slice(-500)
                    .map((m) => (
                      <div key={m.id} className="pt-1.5 first:pt-0 text-xs">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span
                            style={{ color: m.senderColor || '#0047ff' }}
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
            RIGHT CHAT & DICE ROLLING PANEL (SWISS-TECH BLUEPRINT PANEL)
            -------------------------------------------------------------------- */}
        {rightChatOpen ? (
          <aside
            onClick={() => {
              if (uiEditMode) setDesignEditorOpen(true);
            }}
            style={getCustomBgStyle(effectiveSkin.chatBg, 0.94)}
            className={`w-[88vw] sm:w-96 h-full bg-white border-l-2 border-[#0a0d14] flex flex-col shrink-0 z-[80] max-lg:absolute max-lg:right-0 max-lg:top-0 max-lg:shadow-[-8px_0_24px_rgba(0,0,0,0.35)] ${
              uiEditMode ? 'ring-2 ring-inset ring-[#0047ff] cursor-pointer' : ''
            }`}
          >
            {/* Channel Tabs + Notification Chime Toggle + Quick Sheet + Close Panel */}
            <div className="vtt-tabs order-[5] px-2 pt-1 bg-[#0a0d14] text-white border-t-2 border-[#0047ff] flex items-center gap-1 overflow-x-auto relative">
              {visibleChannels.map((ch) => {
                const active = activeChannelId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setActiveChannelId(ch.id)}
                    className={`px-2.5 py-2 text-xs font-extrabold border-t-2 shrink-0 transition ${
                      active
                        ? 'border-[#0047ff] text-white bg-[#0047ff]'
                        : 'border-transparent text-slate-400 hover:text-white'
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
                className="p-1.5 hover:bg-white/15 text-slate-300 hover:text-white shrink-0"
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
                  className={`p-1.5 border transition ${
                    chatSoundEnabled
                      ? 'bg-white/10 border-white/25 text-sky-400 hover:bg-white/20'
                      : 'bg-white/5 border-white/10 text-slate-500'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSheetWindowOpen((v) => !v)}
                  title="탐사자 시트 열기"
                  className={`px-2 py-1 border text-[11px] font-extrabold flex items-center gap-1 transition ${
                    sheetWindowOpen
                      ? 'bg-[#0047ff] text-white border-sky-400'
                      : 'bg-white/10 hover:bg-white/20 text-white border-white/25'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>시트</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightChatOpen(false)}
                  title="채팅창 접기"
                  className="p-1.5 hover:bg-white/15 text-slate-300"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Add Channel Popover */}
            {addChannelOpen && (
              <div className="p-2.5 bg-blue-50 border-b-2 border-[#0047ff] text-xs space-y-2">
                <div className="font-extrabold text-[#0047ff]">
                  새 대화 / 귓속말 탭 만들기
                </div>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="탭 이름 (예: 비밀 작전회의)"
                  className="w-full bg-white border border-slate-300 px-2 py-1"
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
                        className={`px-2 py-0.5 border text-[10px] font-black uppercase ${
                          selected && newChannelType === 'whisper'
                            ? 'bg-[#0047ff] text-white border-[#0047ff]'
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
                    className="bg-white border border-slate-300 px-2 py-1 text-[11px]"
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
                    className="px-3 py-1 bg-[#0047ff] text-white font-bold text-[11px]"
                  >
                    생성
                  </button>
                </div>
              </div>
            )}

            {/* Chat Message Feed */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 blueprint-grid-bg select-text">
              {visibleMessages.length > chatRenderLimit && (
                <button
                  type="button"
                  onClick={() => setChatRenderLimit((l) => l + 150)}
                  className="w-full py-1 bg-white/80 border border-dashed border-slate-300 text-[10px] font-extrabold text-slate-500 hover:text-[#0047ff]"
                >
                  이전 메시지 {visibleMessages.length - chatRenderLimit}개 더 보기
                </button>
              )}
              {visibleMessages.slice(-chatRenderLimit).map((m) => {
                const canEditMsg =
                  isGm || m.authorUserId === currentUser?.id;
                const isEditingThis = editingMsgId === m.id;
                if (m.isSystem) {
                  return (
                    <div
                      key={m.id}
                      className="chat-system group relative px-3 py-1.5 text-center text-[12px] leading-relaxed text-slate-500 whitespace-pre-wrap break-words"
                    >
                      {m.text}
                      {canEditMsg && (
                        <button
                          type="button"
                          onClick={() => {
                            setMessages((prev) => prev.filter((item) => item.id !== m.id));
                            broadcastEvent('DELETE_MSG', { id: m.id });
                            if (db && roomId) {
                              deleteDoc(
                                doc(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`, m.id)
                              ).catch((err) => handleFirestoreWriteError(err, '메시지 삭제'));
                            }
                          }}
                          title="삭제"
                          className="absolute right-0 top-0 hidden group-hover:block px-1 text-[11px] text-slate-400 hover:text-rose-600"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                }
                return (
                  <div
                    key={m.id}
                    className="chat-msg bg-white border border-slate-300 border-l-4 p-2 shadow-2xs flex gap-2.5 group"
                    style={{ borderLeftColor: m.senderColor || '#0047ff' }}
                  >
                    {/* ★ v9: 보낸 순간의 표정 이미지를 정사각형 아이콘으로 */}
                    {(() => {
                      const icon =
                        m.senderId && m.senderId !== 'system'
                          ? getStandingUrl(m.senderId, m.expression || 'normal') || getTokenUrl(m.senderId)
                          : '';
                      return (
                        <div
                          style={{ borderColor: m.senderColor || '#0047ff' }}
                          className="w-11 h-11 shrink-0 border bg-slate-800 overflow-hidden flex items-center justify-center"
                        >
                          {icon ? (
                            <img src={icon} alt="" loading="lazy" className="w-full h-full object-cover object-top" />
                          ) : (
                            <span
                              style={{ color: m.senderColor || '#38bdf8' }}
                              className="text-base font-black"
                            >
                              {String(m.senderName || '?').slice(0, 1)}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          style={{ color: m.senderColor || '#0047ff' }}
                          className="text-xs font-black truncate"
                        >
                          {m.senderName}
                        </span>
                        {m.isSecret && (
                          <span className="px-1.5 py-0.2 bg-[#0a0d14] text-amber-300 text-[9px] font-mono font-extrabold">
                            SECRET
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
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-[#0047ff] transition"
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
                          className="w-full bg-slate-50 border border-[#0047ff] p-1.5 text-xs"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2 py-0.5 bg-slate-200 text-[10px] font-bold"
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
                            className="px-2 py-0.5 bg-[#0047ff] text-white text-[10px] font-bold"
                          >
                            저장
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                        {m.diceResult ? m.text : <RichText text={m.text} />}
                      </div>
                    )}

                    {m.diceResult &&
                      (diceRollBanner &&
                      !diceSettled &&
                      diceRollBanner.msgId === m.id ? (
                        <div className="mt-1.5 p-2 bg-[#0a0d14] text-sky-300 border-l-2 border-[#0047ff] text-xs font-bold animate-pulse">
                          🎲 주사위가 구르는 중...
                        </div>
                      ) : (
                        <div className="mt-1.5 p-2 bg-[#0a0d14] text-white border-l-2 border-[#0047ff] space-y-1.5">
                          {/* 기존 내용 그대로 두고 닫는 </div> 뒤에 ))} 로 닫기 */}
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
                              className="px-2 py-1 text-[10px] font-black shrink-0"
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
                              className="w-full py-1 bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-[10px] flex items-center justify-center gap-1"
                            >
                              <ShieldAlert className="w-3 h-3" />
                              <span>판정 밀어붙이기 (Push Roll)</span>
                            </button>
                          )}
                      </div>
                    ))}
                    </div>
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
                  setDesignEditorOpen(true);
                }
              }}
              style={getCustomBgStyle(effectiveSkin.composerBg, 0.94)}
              className="order-[10] p-1.5 bg-[#0a0d14] border-t-2 border-[#0a0d14] space-y-1 relative"
            >
              {typingAlert && (
                <div className="text-[10px] font-bold text-[#0047ff] animate-pulse">
                  ✎ {typingAlert.name} 님이 입력 중...
                </div>
              )}

              {skillAutocompleteList.length > 0 && (
                <div className="bg-white border-2 border-[#0047ff] shadow-lg p-1 flex flex-wrap gap-1">
                  {skillAutocompleteList.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        executeChatOrCommand(`@${item.label}`);
                        setChatInput('');
                      }}
                      className="px-2 py-0.5 bg-blue-50 hover:bg-[#0047ff] hover:text-white text-[#0047ff] font-bold text-[10px] border border-[#0047ff]/40"
                    >
                      @{item.label} ({item.value}%)
                    </button>
                  ))}
                </div>
              )}

              {/* ★ v9: 코코포리아식 입력창 — 아바타 · 이름 · 아이콘 / 주사위 줄 · 전송 / 입력칸 / 안내 줄 */}
              <div className="ccf-composer bg-[#0f1625] border border-white/10 text-slate-100">
                <div className="flex items-center gap-2 px-2 pt-1.5 pb-1 relative">
                  <button
                    type="button"
                    disabled={!activeChar || !canEditActiveChar}
                    onClick={() => setExprPickerOpen((v) => !v)}
                    title="표정 바꾸기"
                    style={{ borderColor: activeChar?.color || '#38bdf8' }}
                    className="w-8 h-8 shrink-0 rounded-[2px] border-2 bg-slate-800 overflow-hidden flex items-center justify-center hover:brightness-110"
                  >
                    {activeChar && getStandingUrl(activeChar.id, activeChar.expression || 'normal') ? (
                      <img
                        src={getStandingUrl(activeChar.id, activeChar.expression || 'normal')}
                        alt=""
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <span className="text-sm font-black" style={{ color: activeChar?.color || '#38bdf8' }}>
                        {String(activeChar?.name || '?').slice(0, 1)}
                      </span>
                    )}
                  </button>
                  <select
                    value={activeChar?.id || ''}
                    onChange={(e) => {
                      setActiveCharId(e.target.value);
                      setExprPickerOpen(false);
                    }}
                    className="flex-1 min-w-0 h-8 bg-[#1a2234] border border-white/10 px-2.5 text-[14px] font-black text-white focus:outline-none focus:border-sky-400"
                  >
                    {ownedCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPaletteOpen((v) => !v)}
                    title="채팅 팔레트"
                    className={`p-1.5 shrink-0 ${paletteOpen ? 'text-sky-300 bg-white/10' : 'text-slate-400 hover:text-white'}`}
                  >
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
                      <path d="M7 8h2M11 8h6M7 12h2M11 12h6M7 16h2M11 16h6" />
                    </svg>
                  </button>
                  {activeChar && canEditActiveChar && (
                    <label
                      title="캐릭터 색 (채팅 이름 색)"
                      className="p-1.5 shrink-0 cursor-pointer"
                      style={{ color: activeChar.color || '#f97316' }}
                    >
                      <Palette className="w-5 h-5" />
                      <input
                        type="color"
                        value={activeChar.color || '#0047ff'}
                        onChange={(e) => patchCharacter(activeChar.id, { color: e.target.value })}
                        className="sr-only"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setSecretDiceMode((v) => !v)}
                    title={secretDiceMode ? '시크릿 판정 켜짐 (GM과 나만 봄)' : '시크릿 판정 끄기 상태'}
                    className={`p-1.5 shrink-0 ${secretDiceMode ? 'text-amber-300 bg-amber-400/15' : 'text-slate-400 hover:text-white'}`}
                  >
                    {secretDiceMode ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerHelpOpen((v) => !v)}
                    title="명령어 도움말"
                    className={`w-6 h-6 shrink-0 rounded-full text-[13px] font-black flex items-center justify-center ${
                      composerHelpOpen ? 'bg-sky-400 text-slate-900' : 'bg-white text-slate-900 hover:bg-sky-200'
                    }`}
                  >
                    ?
                  </button>

                  {exprPickerOpen && activeChar && canEditActiveChar && (
                    <div className="absolute left-2 bottom-full mb-1 z-30 w-[min(320px,calc(100%-1rem))] bg-[#0a0d14] border border-sky-400/60 shadow-2xl p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-black text-sky-300">
                        <span>표정 · {activeChar.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setExprPickerOpen(false);
                            openSheetFor(activeChar.id, 'standing');
                          }}
                          className="underline text-slate-300"
                        >
                          표정 관리
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-1 max-h-52 overflow-y-auto">
                        {(activeChar.expressions?.length
                          ? activeChar.expressions
                          : [{ id: 'normal', label: '기본' }]
                        ).map((ex) => {
                          const url = getStandingUrl(activeChar.id, ex.id, true);
                          const isCur = (activeChar.expression || 'normal') === ex.id;
                          return (
                            <button
                              key={ex.id}
                              type="button"
                              title={`표정: ${ex.label}`}
                              onClick={() => {
                                setCharExpression(activeChar.id, ex.id);
                                setExprPickerOpen(false);
                              }}
                              className={`flex flex-col items-center border-2 ${
                                isCur ? 'border-sky-400' : 'border-transparent hover:border-white/30'
                              }`}
                            >
                              <span className="w-full aspect-square bg-slate-800 overflow-hidden flex items-center justify-center">
                                {url ? (
                                  <img src={url} alt="" className="w-full h-full object-cover object-top" />
                                ) : (
                                  <span className="text-[10px] font-black" style={{ color: activeChar.color || '#38bdf8' }}>
                                    {ex.label.slice(0, 2)}
                                  </span>
                                )}
                              </span>
                              <span className="w-full text-[9px] font-bold text-slate-300 truncate text-center">
                                {ex.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-0.5 px-2 pb-1.5">
                  {[4, 6, 8, 10, 12, 20, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      title={`1d${n} (한 번: 입력칸에 넣기 · 두 번: 바로 굴리기)`}
                      onClick={(e) => {
                        if (e.detail > 1) return;
                        setChatInput((prev) => {
                          const t = prev.trim();
                          if (!t) return `1d${n}`;
                          if (/^(\/r\s+)?[0-9dD+\-]+$/.test(t)) return `${t}+1d${n}`;
                          return `${prev}${/\s$/.test(prev) ? '' : ' '}1d${n}`;
                        });
                      }}
                      onDoubleClick={() => {
                        executeChatOrCommand(`1d${n}`);
                        setChatInput('');
                      }}
                      className="w-7 h-8 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition"
                    >
                      <DieShapeIcon sides={n} />
                    </button>
                  ))}
                  <span className="ml-auto flex items-center border-l border-white/10 pl-1">
                    {[
                      ['**', '**', <Bold key="b" className="w-3.5 h-3.5" />, '굵게 (Ctrl+B)'],
                      ['*', '*', <Italic key="i" className="w-3.5 h-3.5" />, '기울임 (Ctrl+I)'],
                      ['~~', '~~', <Strikethrough key="s" className="w-3.5 h-3.5" />, '취소선'],
                      ['||', '||', <EyeOff key="h" className="w-3.5 h-3.5" />, '가림 (눌러야 보임)'],
                    ].map(([a, b, ic, tip]) => (
                      <button
                        key={tip}
                        type="button"
                        title={tip}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => wrapTextareaSelection(chatTextareaRef.current, a, b, setChatInput)}
                        className="w-6 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                      >
                        {ic}
                      </button>
                    ))}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!chatInput.trim()) return;
                      executeChatOrCommand(chatInput);
                      setChatInput('');
                    }}
                    disabled={!chatInput.trim()}
                    className="px-2 py-1 text-[13px] font-black text-white disabled:text-slate-500 hover:text-sky-300"
                  >
                    전송
                  </button>
                </div>

                {composerHelpOpen && (
                  <div className="mx-2 mb-1.5 p-2 bg-black/40 border border-white/10 text-[10px] leading-relaxed text-slate-300 grid grid-cols-2 gap-x-3 font-mono">
                    <span>@관찰력 · 기능 판정</span>
                    <span>CC&lt;=60 · 기준치 판정</span>
                    <span>CCB&lt;=60 · 보너스</span>
                    <span>CCP&lt;=60 · 페널티</span>
                    <span>/san 1/1d6 · 이성 판정</span>
                    <span>/r 1d3+1d4 · 피해</span>
                    <span>:HP-1d3 · HP 감소</span>
                    <span>:SAN-1 · 이성 감소</span>
                    <span>/luck 5 · 행운 소비</span>
                    <span>/system 문구 · 시스템 메시지</span>
                    <span>/성장 · 성장 판정</span>
                    <span>/opposed 60 vs 50 · 대항</span>
                    <span>/combine 60 50 · 합동</span>
                    <span className="col-span-2 pt-1 mt-1 border-t border-white/10 text-sky-200">꾸밈</span>
                    <span>**굵게** · Ctrl+B</span>
                    <span>*기울임* · Ctrl+I</span>
                    <span>__밑줄__ · Ctrl+U</span>
                    <span>~~취소선~~</span>
                    <span>||가림|| · 눌러야 보임</span>
                    <span>|漢字《かんじ》 · 루비</span>
                    <span className="col-span-2">[#e11d48]빨간 글씨[/#] · 글자색</span>
                  </div>
                )}

                <div className="relative">
                {sugList.length > 0 && (
                  <div className="pal-suggest absolute left-1.5 right-1.5 bottom-full mb-1 z-40 bg-white border border-[#1f4bff] shadow-lg text-slate-800">
                    <div className="max-h-56 overflow-y-auto">
                      {sugList.map((it, i) => (
                        <button
                          key={it.line}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setSugIdx(i)}
                          onClick={() => acceptSuggestion(it)}
                          className={`w-full flex items-center gap-2 px-2.5 py-1 text-left text-[12px] border-l-4 ${i === sugSel ? 'border-[#1f4bff] bg-blue-50' : 'border-transparent bg-white'}`}
                        >
                          <span className="font-black" style={{ color: '#0f172a' }}>{it.label}</span>
                          {it.value !== null ? <span className="font-mono text-[11px] font-black" style={{ color: '#1f4bff' }}>{it.value}</span> : null}
                          <span className="ml-auto truncate font-mono text-[10px]" style={{ color: '#64748b' }}>{it.line}</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 px-2 py-0.5 border-t border-slate-200 bg-slate-50 text-[10px] text-slate-500">
                      <span style={{ color: '#64748b' }}>↑↓ 고르기 · Space/Tab/클릭 입력 · Esc 닫기</span>
                      <button
                        type="button"
                        className="ml-auto underline"
                        style={{ color: '#1f4bff' }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSugOn(false);
                          try {
                            localStorage.setItem('vtt_palette_suggest', 'off');
                          } catch {
                            /* 무시 */
                          }
                          showToast('자동완성을 껐어요. 팔레트 창의 "자동완성 켜기"로 다시 켤 수 있어요.');
                        }}
                      >
                        끄기
                      </button>
                    </div>
                  </div>
                )}
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    /* 추천이 떠 있을 때 Space를 치면 고른 명령으로 바꿔 줘요 (전송은 안 해요) */
                    if (sugList.length && v.length === chatInput.length + 1 && v.endsWith(' ') && v.slice(0, -1) === chatInput) {
                      acceptSuggestion(sugList[sugSel]);
                      return;
                    }
                    setChatInput(v);
                    setSugIdx(0);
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
                  ref={chatTextareaRef}
                  onKeyDown={(e) => {
                    if (sugList.length) {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSugIdx((sugSel + 1) % sugList.length);
                        return;
                      }
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSugIdx((sugSel - 1 + sugList.length) % sugList.length);
                        return;
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setSugDismiss(chatInput);
                        return;
                      }
                      if (e.key === 'Tab' && !e.shiftKey) {
                        e.preventDefault();
                        acceptSuggestion(sugList[sugSel]);
                        return;
                      }
                    }
                    if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
                    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                      const k = e.key.toLowerCase();
                      const wrap = k === 'b' ? '**' : k === 'i' ? '*' : k === 'u' ? '__' : null;
                      if (wrap) {
                        e.preventDefault();
                        wrapTextareaSelection(e.currentTarget, wrap, wrap, setChatInput);
                        return;
                      }
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      executeChatOrCommand(chatInput);
                      setChatInput('');
                    }
                  }}
                  placeholder="메시지를 입력"
                  className="ccf-input block w-full min-h-[48px] max-h-[140px] bg-[#0f1625] border-0 border-t border-white/10 px-3 py-1.5 text-[13px] leading-relaxed text-slate-100 placeholder:text-slate-500 placeholder:font-bold resize-y focus:outline-none"
                />
                </div>
                {secretDiceMode && (
                  <div className="px-3 py-1 border-t border-white/10 text-[11px] font-bold text-amber-300">시크릿 다이스 모드</div>
                )}
              </div>
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setRightChatOpen(true)}
            title="채팅창 펼치기"
            className="absolute right-0 top-1/2 -translate-y-1/2 z-30 bg-[#0a0d14] border-2 border-r-0 border-[#0047ff] px-1.5 py-4 shadow-md text-white hover:bg-[#0047ff]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ======================================================================
          MODALS: HANDOUT DETAIL (WITH HIGHLIGHTER) / EDITOR, SKIN VAULT, RESET
          ====================================================================== */}

      {/* Handout Detail Window (★ v9: 사이트 안 창, 이동 · 크기 조절) */}
      {activeHandout && (() => {
        const idx = myHandouts.findIndex((h) => h.id === activeHandout.id);
        const go = (d) => {
          const nx = myHandouts[(idx + d + myHandouts.length) % myHandouts.length];
          if (nx) {
            setHandoutSelectionText('');
            setActiveHandoutId(nx.id);
          }
        };
        const isPublicHo = (activeHandout.visibility || []).includes('all');
        return (
          <MapFloatingWindow
            key="handout-window"
            title={activeHandout.title}
            icon={<BookOpen className="w-3.5 h-3.5 text-sky-400" />}
            initialPos={{ x: 300, y: 70 }}
            initialWidth={620}
            minWidth={320}
            bodyClassName="p-0"
            onClose={() => setActiveHandoutId(null)}
            headerExtra={
              <div className="flex items-center gap-1">
                <span className="hidden sm:inline text-[9px] font-mono font-black text-sky-300">
                  {String(idx + 1).padStart(2, '0')}/{String(myHandouts.length).padStart(2, '0')}
                </span>
                <span
                  className={`hidden sm:inline px-1 text-[9px] font-black ${isPublicHo ? 'bg-[#0047ff] text-white' : 'bg-indigo-600 text-white'}`}
                >
                  {isPublicHo ? '전체 공개' : `비밀 ${(activeHandout.visibility || []).map((v) => v.toUpperCase()).join('/')}`}
                </span>
                {myHandouts.length > 1 && (
                  <>
                    <button
                      type="button"
                      title="이전 핸드아웃"
                      onClick={() => go(-1)}
                      className="p-1 hover:bg-white/15 border border-white/20 text-white"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="다음 핸드아웃"
                      onClick={() => go(1)}
                      className="p-1 hover:bg-white/15 border border-white/20 text-white"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            }
          >
            <div className="flex flex-col h-full min-h-0">
            <div
              onClick={(e) => {
                if (e.target?.tagName === 'IMG' && e.target.src) setZoomImageUrl(e.target.src);
              }}
              className="handout-body flex-1 min-h-0 p-4 space-y-3 overflow-y-auto select-text"
            >
              {activeHandout.imageUrl && !activeHandout.contentHtml && (
                <img
                  src={activeHandout.imageUrl}
                  alt={activeHandout.title}
                  title="눌러서 크게 보기"
                  className="w-full max-h-[50vh] object-contain border border-slate-200 cursor-zoom-in"
                />
              )}
              {activeHandout.contentHtml ? (
                <div
                  onMouseUp={() => {
                    const sel = window.getSelection()?.toString().trim() || '';
                    if (sel) setHandoutSelectionText(sel);
                  }}
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtmlSafe(activeHandout.contentHtml),
                  }}
                  className="text-sm leading-relaxed text-slate-800 space-y-2 [&_img]:max-w-full [&_img]:my-2 [&_img]:border [&_img]:border-slate-200 [&_blockquote]:border-l-4 [&_blockquote]:border-[#0047ff] [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:bg-blue-50/60"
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

              {(activeHandout.highlights || []).length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <div className="text-[10px] font-extrabold text-amber-800">
                    🖍 형광펜 표시된 핵심 단서
                  </div>
                  {(activeHandout.highlights || []).map((hl, idx) => (
                    <div
                      key={idx}
                      className="px-2.5 py-1 bg-amber-100/90 border border-amber-300 text-amber-950 font-bold flex items-center justify-between gap-2"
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
                  className="px-2.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-amber-950 font-extrabold flex items-center gap-1"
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
                  className="px-3 py-1.5 bg-[#0047ff] text-white font-bold"
                >
                  ✓ 단서 확인 완료 체크
                </button>
              )}

              {isGm && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={() => pushHandoutToAll(activeHandout)}
                    title="이 핸드아웃을 볼 수 있는 플레이어 화면에 바로 띄웁니다"
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-amber-950 font-extrabold flex items-center gap-1"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    모두에게 띄우기
                  </button>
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
                    className="px-3 py-1.5 bg-slate-200 text-slate-800 font-bold"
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
                    className="px-3 py-1.5 bg-rose-600 text-white font-bold"
                  >
                    삭제
                  </button>
                </div>
              )}
            </div>
            </div>
          </MapFloatingWindow>
        );
      })()}

      {/* ★ v5: 이미지 크게 보기 */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl('')}
          className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img src={zoomImageUrl} alt="" className="max-w-full max-h-full object-contain shadow-2xl" />
        </div>
      )}

      {/* Handout Create / Edit Modal — Naver SmartEditor Style Rich Text + Inline Image Editor */}
      {handoutEditorOpen && isGm && (
        <div
          onClick={() => setHandoutEditorOpen(false)}
          className="fixed inset-0 z-[9000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border-2 border-[#0a0d14] shadow-[8px_8px_0px_#0047ff] overflow-hidden text-xs flex flex-col"
          >
            {/* SmartEditor Top Header */}
            <div className="px-4 py-2.5 bg-[#0a0d14] text-white border-b-2 border-[#0047ff] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-emerald-400 tracking-tight">
                  SmartEditor
                </span>
                <span className="text-[11px] font-bold text-slate-300">
                  {editingHandout
                    ? '단서 · 핸드아웃 수정'
                    : '단서 · 핸드아웃 글쓰기'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHandoutEditorOpen(false)}
                className="p-1 hover:bg-white/15 text-slate-300"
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
                        className={`px-2 py-0.5 border font-bold text-[11px] ${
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
                  className="flex-1 bg-white border border-slate-300 px-2.5 py-1.5 font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              {/* Attachment Bar */}
              <div className="flex items-center gap-2 pt-0.5">
                <span className="w-16 font-extrabold text-slate-700 shrink-0">
                  파일첨부
                </span>
                <label className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-extrabold flex items-center gap-1 cursor-pointer transition">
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
                        const dataUrl = await storeImage(f, 'handouts', [860, 860, 0.78, true], 2400);
                        if (!dataUrl) continue;
                        if (smartEditorRef.current) {
                          smartEditorRef.current.focus();
                          const imgTag = `<p><img src="${dataUrl}" alt="${f.name}" style="max-width:100%;margin:8px 0;" /></p><p><br/></p>`;
                          document.execCommand('insertHTML', false, imgTag);
                        }
                      }
                      e.target.value = '';
                      showToast(
                        '본문에 이미지를 삽입했습니다. 위아래로 자유롭게 글을 작성하세요.'
                      );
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
                      '<blockquote style="border-left:4px solid #0047ff;padding:6px 12px;margin:8px 0;background:#eff6ff;color:#0f172a;">인용 문구를 입력하세요...</blockquote><p><br/></p>'
                    );
                  }}
                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center gap-1"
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
                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center gap-1"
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
                className="bg-white border border-slate-300 px-1.5 py-0.5 text-[11px] font-bold text-slate-700"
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
                className="bg-white border border-slate-300 px-1.5 py-0.5 text-[11px] font-bold text-slate-700"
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
                  className="p-1 bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800"
                >
                  {b.icon}
                </button>
              ))}

              <div className="h-4 w-px bg-slate-300 mx-0.5" />

              {[
                { color: '#0f172a', label: '검정' },
                { color: '#dc2626', label: '붉은잉크' },
                { color: '#0047ff', label: '코발트잉크' },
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
                  className="px-1.5 py-0.5 bg-white hover:bg-slate-50 border border-slate-300 font-black text-[11px]"
                >
                  가
                </button>
              ))}

              <button
                type="button"
                title="노란 형광펜 배경"
                onMouseDown={(e) => {
                  e.preventDefault();
                  smartEditorRef.current?.focus();
                  document.execCommand('hiliteColor', false, '#fef08a');
                }}
                className="px-1.5 py-0.5 bg-amber-200 hover:bg-amber-300 border border-amber-400 font-black text-slate-900 text-[11px]"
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
                  className="p-1 bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800"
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
              className="w-full min-h-[260px] max-h-[46vh] overflow-y-auto p-4 bg-white text-sm text-slate-900 leading-relaxed focus:outline-none select-text [&_img]:max-w-full [&_img]:my-2"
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
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold"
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
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold"
                >
                  등록하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Reset Confirmation Modal */}
      {resetConfirmOpen && (
        <div
          onClick={() => setResetConfirmOpen(false)}
          className="fixed inset-0 z-[9000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border-2 border-[#0a0d14] shadow-[8px_8px_0px_#dc2626] p-5 space-y-4 text-xs"
          >
            <div className="font-black text-base text-slate-900">
              방 초기화
            </div>
            <div className="space-y-1.5">
              {[
                ['chat', '채팅만 지우기', '채팅 기록만 모두 지워요. 캐릭터 · 핸드아웃 · 장면 · 시나리오 · 설정은 그대로예요.'],
                ['all', '방 전체 초기화', `현재 방(${roomId})의 캐릭터 위치, 채팅 기록, 단서, 장면 데이터를 초기 상태로 되돌려요.`],
              ].map(([id, lb, ds]) => (
                <label key={id} className={`flex items-start gap-2 border px-2.5 py-2 cursor-pointer ${resetMode === id ? (id === 'all' ? 'border-rose-500 bg-rose-50' : 'border-[#0047ff] bg-blue-50') : 'border-slate-200 bg-white'}`}>
                  <input type="radio" className="mt-0.5" checked={resetMode === id} onChange={() => setResetMode(id)} />
                  <span className="min-w-0">
                    <span className="block font-black text-[13px] text-slate-900">{lb}</span>
                    <span className="block text-[11px] text-slate-600 leading-relaxed">{ds}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">지운 뒤에는 되돌릴 수 없어요. 남기고 싶다면 먼저 머리줄의 로그 내려받기로 저장해 두세요.</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-3 py-1.5 bg-slate-200 text-slate-800 font-bold"
              >
                취소
              </button>
              <button
                type="button"
                onClick={async () => {
                  await idbDelete(`room_cache_v4_${roomId}`);
                  if (resetMode === 'chat') {
                    setMessages(INITIAL_MESSAGES);
                    if (db && roomId) {
                      try {
                        const snap = await getDocs(collection(db, 'artifacts', APP_NAMESPACE, 'public', 'data', `room_${roomId}_msgs`));
                        const refs = [];
                        snap.forEach((d) => refs.push(d.ref));
                        for (let i = 0; i < refs.length; i += 450) {
                          const batch = writeBatch(db);
                          refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
                          await batch.commit();
                        }
                      } catch (err) {
                        handleFirestoreWriteError(err, '채팅 초기화');
                      }
                    }
                    setResetConfirmOpen(false);
                    showToast('채팅 기록만 지웠어요. 나머지는 그대로예요.');
                    return;
                  }
                  setCharacters(INITIAL_CHARACTERS);
                  setMessages(INITIAL_MESSAGES);
                  setHandouts(INITIAL_HANDOUTS);
                  setScenes(INITIAL_SCENES);
                  setActiveSceneId('scene-mansion-hall');
                  setRoundCount(1);
                  setChannels(INITIAL_CHANNELS);
                  setCutinPresets(INITIAL_CUTIN_PRESETS);
                  setPanels([]);
                  setSharedStandings({});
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
                        'panels',
                        'standings',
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
                      for (let i = 0; i < allRefs.length; i += 450) {
                        const batch = writeBatch(db);
                        allRefs
                          .slice(i, i + 450)
                          .forEach((ref) => batch.delete(ref));
                          await batch.commit();
                      }

                         // 초기화 직후 기본 장면·캐릭터·GM 코드 해시를 서버에 다시 기록
                      for (const sc of INITIAL_SCENES) {
                        await setDoc(
                          doc(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_scenes`,
                            sc.id
                          ),
                          sc
                        );
                      }
                      for (const ch of Object.values(INITIAL_CHARACTERS)) {
                        await setDoc(
                          doc(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_chars`,
                            ch.id
                          ),
                          ch
                        );
                      }
                      if (gmPasscode) {
                        await setDoc(
                          doc(
                            db,
                            'artifacts',
                            APP_NAMESPACE,
                            'public',
                            'data',
                            `room_${roomId}_meta`,
                            'stage'
                          ),
                          { gmPasscodeHash: gmPasscode },
                          { merge: true }
                        );
                      }
                    } catch (err) {
                      handleFirestoreWriteError(err, '방 초기화');
                    }
                  }
                  setResetConfirmOpen(false);
                  showToast('방 데이터가 초기 상태로 복원되었습니다.');
                }}
                className="px-3 py-1.5 bg-rose-600 text-white font-bold"
              >
                {resetMode === 'chat' ? '채팅 지우기' : '전체 초기화 실행'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ★ v11: 오류가 나도 하얀 화면 대신 복구 화면을 보여줌 */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  componentDidCatch(err, info) {
    try {
      localStorage.setItem(
        'vtt_last_error',
        JSON.stringify({
          at: new Date().toISOString(),
          msg: String(err?.message || err),
          stack: String(err?.stack || '').slice(0, 1500),
          comp: String(info?.componentStack || '').slice(0, 800),
        })
      );
    } catch {
      /* 저장 실패는 무시 */
    }
  }
  render() {
    if (!this.state.err) return this.props.children;
    const btn = {
      padding: '8px 14px',
      border: '1px solid #c9ced8',
      borderRadius: 6,
      background: '#fff',
      cursor: 'pointer',
      font: '600 13px sans-serif',
    };
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f4f5f7',
          color: '#0b0d12',
          font: '14px/1.6 sans-serif',
          padding: 16,
        }}
      >
        <div style={{ maxWidth: 440, background: '#fff', border: '1px solid #d8dce4', borderRadius: 10, padding: 24 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>화면에 문제가 생겼어요</h1>
          <p style={{ margin: '8px 0 16px', color: '#5a6478' }}>
            채팅과 캐릭터 데이터는 서버에 그대로 남아 있어요. 다시 불러오면 대부분 복구됩니다.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" style={{ ...btn, background: '#1f4bff', color: '#fff', borderColor: '#1f4bff' }} onClick={() => window.location.reload()}>
              다시 불러오기
            </button>
            <button
              type="button"
              style={btn}
              onClick={() => {
                try {
                  localStorage.removeItem('vtt_site_editor_v1');
                } catch {
                  /* 무시 */
                }
                window.location.reload();
              }}
            >
              화면 꾸밈 초기화 후 다시 열기
            </button>
          </div>
          <details style={{ marginTop: 16, color: '#5a6478', fontSize: 12 }}>
            <summary style={{ cursor: 'pointer' }}>오류 내용 (GM에게 알려 주세요)</summary>
            <pre style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{String(this.state.err?.message || this.state.err)}</pre>
          </details>
        </div>
      </div>
    );
  }
}

/* ============================================================================
   ★ v22: 처음 들어올 때만 나오는 게임식 로딩 화면 — 글자·색·바 모양은 관리자 "시작 페이지"에서 바꿔요
   ============================================================================ */
function bootRgb(hex) {
  const h = String(hex || '#000000').replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
}
function bootMix(hex, target, t) {
  const a = bootRgb(hex);
  const b = bootRgb(target);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}
const BOOT_CSS = `
.boot-root{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;color:var(--bc);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:hidden;transition:opacity .7s ease,transform .7s ease,filter .7s ease}
.boot-root.boot-out{opacity:0;transform:scale(1.04);filter:blur(3px);pointer-events:none}
.boot-root.boot-scan::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(var(--bcr),.05) 0,rgba(var(--bcr),.05) 1px,transparent 1px,transparent 4px);pointer-events:none}
.boot-root.boot-scan::after{content:"";position:absolute;left:0;right:0;height:120px;top:-120px;background:linear-gradient(180deg,transparent,rgba(var(--bcr),.10),transparent);animation:bootScan 3.4s linear infinite;pointer-events:none}
@keyframes bootScan{to{transform:translateY(calc(100vh + 240px))}}
.boot-frame{position:absolute;inset:clamp(10px,3vw,34px);pointer-events:none;filter:drop-shadow(0 0 6px rgba(var(--bcr),.55))}
.boot-frame svg{width:100%;height:100%}
.boot-center{position:relative;width:min(640px,80vw);text-align:left}
.boot-title{font-size:clamp(11px,1.4vw,13px);letter-spacing:.32em;color:var(--bcl);text-align:center;margin-bottom:clamp(18px,4vh,40px);opacity:.85}
.boot-pct{font-size:clamp(28px,4.4vw,44px);font-weight:800;text-align:center;letter-spacing:.06em;color:var(--bc);text-shadow:0 0 14px rgba(var(--bcr),.8);font-variant-numeric:tabular-nums}
.boot-bar{position:relative;margin-top:clamp(14px,3vh,26px);height:18px;border:1px solid var(--bc);padding:3px;box-shadow:0 0 12px rgba(var(--bcr),.35),inset 0 0 10px rgba(var(--bcr),.15)}
.boot-bar::after{content:"";position:absolute;right:-1px;top:-11px;width:7px;height:7px;border:1px solid var(--bc)}
.boot-fill{height:100%;width:0;box-shadow:0 0 10px rgba(var(--bcr),.8)}
.boot-fill.stripe{background:repeating-linear-gradient(115deg,var(--bc) 0 8px,var(--bcd) 8px 14px);background-size:28px 100%;animation:bootStripe .7s linear infinite}
.boot-fill.block{background:repeating-linear-gradient(90deg,var(--bc) 0 10px,transparent 10px 13px)}
.boot-fill.solid{background:linear-gradient(90deg,var(--bcd),var(--bc))}
@keyframes bootStripe{to{background-position:28px 0}}
.boot-ticks{display:flex;justify-content:space-between;margin-top:8px;height:8px}
.boot-ticks i{width:56px;background:repeating-linear-gradient(90deg,var(--bc) 0 2px,transparent 2px 6px);opacity:.7}
.boot-load{margin-top:14px;text-align:center;font-size:11px;letter-spacing:.42em;color:var(--bc)}
.boot-load b{animation:bootBlink 1s steps(2,start) infinite;font-weight:400}
@keyframes bootBlink{50%{opacity:0}}
.boot-log{margin-top:clamp(16px,3.5vh,30px);height:16px;text-align:center;font-size:11px;color:var(--bcl);opacity:.75;letter-spacing:.12em}
.boot-ready{margin-top:10px;text-align:center;font-size:13px;letter-spacing:.3em;color:var(--bcw);text-shadow:0 0 10px var(--bc);animation:bootPulse 1.2s ease-in-out infinite}
.boot-hint{margin-top:6px;text-align:center;font-size:10px;letter-spacing:.2em;color:var(--bcl);opacity:.7}
@keyframes bootPulse{50%{opacity:.35}}
.boot-vline{position:absolute;left:50%;width:1px;background:var(--bc);opacity:.6}
@media (prefers-reduced-motion: reduce){.boot-root::after,.boot-fill,.boot-ready,.boot-load b{animation:none}}
`;
function bootSteps(text) {
  const out = [];
  String(text || '')
    .split('\n')
    .forEach((ln) => {
      const m = ln.match(/^\s*(\d{1,3})\s*[|:]\s*(.*)$/);
      if (m) out.push([Math.min(100, Number(m[1])), m[2].trim()]);
    });
  return out.sort((a, b) => a[0] - b[0]);
}
function BootScreen({ config, preview = false, onClose, onDone }) {
  const cfg = useMemo(() => {
    if (config) return normalizeBoot(config);
    try {
      return normalizeBoot(JSON.parse(localStorage.getItem('vtt_boot_cfg') || 'null'));
    } catch {
      return normalizeBoot();
    }
  }, [config]);
  const [pct, setPct] = useState(0);
  const [out, setOut] = useState(false);
  const [gone, setGone] = useState(false);
  const doneRef = useRef(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!cfg.on && !preview) return undefined;
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const total = reduce ? 900 : cfg.secs * 1000;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const x = Math.min(1, (now - t0) / total);
      let p = (1 - Math.pow(1 - x, 1.6)) * 100;
      if (x > 0.34 && x < 0.4) p = Math.min(p, 38 + (x - 0.34) * 20); /* 중간에 살짝 머뭇거려요 */
      if (x > 0.62 && x < 0.68) p = Math.min(p, 68 + (x - 0.62) * 15);
      setPct(x >= 1 ? 100 : Math.floor(Math.min(99, p)));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cfg.on, cfg.secs, preview]);
  const enter = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (preview) {
      onClose && onClose();
      return;
    }
    setOut(true);
    setTimeout(() => {
      setGone(true);
      onDone && onDone();
    }, 760);
  }, [preview, onClose, onDone]);
  useEffect(() => {
    if (!cfg.on && !preview) return undefined;
    const onKey = (e) => {
      if (preview && e.key === 'Escape') enter();
      else if (pct >= 100) enter();
    };
    /* 관리자 팝업 창 안에서 미리볼 때는 그 창의 키 입력을 받아요 */
    const w = (rootRef.current && rootRef.current.ownerDocument && rootRef.current.ownerDocument.defaultView) || window;
    w.addEventListener('keydown', onKey);
    let t = null;
    if (pct >= 100 && cfg.enter === 'auto') t = setTimeout(enter, preview ? 2200 : 1400);
    return () => {
      w.removeEventListener('keydown', onKey);
      if (t) clearTimeout(t);
    };
  }, [pct, enter, cfg.on, cfg.enter, preview]);
  if ((!cfg.on && !preview) || gone) return null;
  const steps = bootSteps(cfg.steps);
  const step = [...steps].reverse().find(([at]) => pct >= at);
  const rgb = bootRgb(cfg.accent).join(',');
  const bgRgb = bootRgb(cfg.bg).join(',');
  const vars = {
    '--bc': cfg.accent,
    '--bcr': rgb,
    '--bcl': bootMix(cfg.accent, '#ffffff', 0.45),
    '--bcw': bootMix(cfg.accent, '#ffffff', 0.85),
    '--bcd': bootMix(cfg.accent, '#000000', 0.62),
    background: cfg.bgImg
      ? `linear-gradient(rgba(${bgRgb},${cfg.bgDim}),rgba(${bgRgb},${cfg.bgDim})), url("${cfg.bgImg}") center/cover no-repeat, ${cfg.bg}`
      : `radial-gradient(ellipse at 50% 45%, ${bootMix(cfg.bg, '#ffffff', 0.1)} 0%, ${cfg.bg} 55%, ${bootMix(cfg.bg, '#000000', 0.5)} 100%)`,
  };
  const full = pct >= 100;
  return (
    <div ref={rootRef} className={`boot-root${out ? ' boot-out' : ''}${cfg.scan ? ' boot-scan' : ''}`} style={vars} onClick={() => (full || preview) && enter()} role="status" aria-label="불러오는 중">
      <style>{BOOT_CSS}</style>
      {cfg.frame && (
        <>
          <div className="boot-frame">
            <svg viewBox="0 0 1000 560" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path vectorEffect="non-scaling-stroke" d="M40 10 H300 L312 20 H360 M640 20 H688 L700 10 H960 L990 40 V190 L980 200 V250 M990 330 V390 L980 400 V520 L960 550 H700 L688 540 H640 M360 540 H312 L300 550 H40 L10 520 V400 L20 390 V330 M10 230 V60 Z" />
              <path vectorEffect="non-scaling-stroke" d="M22 44 V22 H44 M978 22 H956 M978 22 V44 M22 516 V538 H44 M978 516 V538 H956" strokeWidth="2.4" />
              <path vectorEffect="non-scaling-stroke" d="M60 292 H140 M860 292 H940" opacity=".55" />
            </svg>
          </div>
          <i className="boot-vline" style={{ top: '12%', height: '9%' }} />
          <i className="boot-vline" style={{ bottom: '12%', height: '9%' }} />
        </>
      )}
      <div className="boot-center">
        {cfg.title ? <div className="boot-title">{cfg.title}</div> : null}
        {cfg.pct ? <div className="boot-pct">{pct}%</div> : null}
        <div className="boot-bar" style={cfg.pct ? undefined : { marginTop: 0 }}>
          <div className={`boot-fill ${cfg.bar}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="boot-ticks">
          <i />
          <i />
        </div>
        {cfg.label ? (
          <div className="boot-load">
            {cfg.label}
            <b>...</b>
          </div>
        ) : null}
        <div className="boot-log">{step ? step[1] : ''}</div>
        {full && cfg.done ? <div className="boot-ready">{cfg.done}</div> : null}
        {full && cfg.enter === 'click' ? <div className="boot-hint">클릭하거나 아무 키나 눌러 입장</div> : null}
        {preview ? <div className="boot-hint">미리보기 · 클릭하거나 Esc로 닫기</div> : null}
      </div>
    </div>
  );
}

/* ★ v23: 로딩 화면은 "세션 방에 들어올 때"만 나와요 (AppInner가 입장하면 'vtt-enter-room' 신호를 보내요) */
function BootGate() {
  const [n, setN] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const h = () => {
      setN((v) => v + 1);
      setOn(true);
    };
    window.addEventListener('vtt-enter-room', h);
    return () => window.removeEventListener('vtt-enter-room', h);
  }, []);
  if (!on) return null;
  return <BootScreen key={n} onDone={() => setOn(false)} />;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <BootGate />
      <AppInner />
      <SiteEditor />
    </AppErrorBoundary>
  );
}
