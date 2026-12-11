import { PRODUCT_CONFIG } from './config.js';

/**
 * Persistent CMS Store (localStorage + IndexedDB for large .glb models & uploaded DataURL images)
 *
 * Default Admin Demo Credentials:
 *   Username: admin
 *   Password: admin123
 * (Stored locally in browser storage; can be changed inside the Admin Settings tab.)
 */

const CONFIG_STORAGE_KEY = 'aether_cms_config_v1';
const ORDERS_STORAGE_KEY = 'aether_cms_orders_v1';
const AUTH_STORAGE_KEY = 'aether_cms_auth_v1';
const SESSION_STORAGE_KEY = 'aether_cms_session_v1';
const DOCK_STORAGE_KEY = 'aether_cms_dock_v1';
const TEMPLATE_STORAGE_KEY = 'aether_cms_default_template_v1';

const IDB_NAME = 'aether_cms_assets_db';
const IDB_STORE = 'assets';
const IDB_MODEL_KEY = 'uploaded_model_url';

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function saveCurrentConfigAsTemplate(config) {
  try {
    const serializable = cloneDeep(config);
    window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(serializable));
    return true;
  } catch {
    return false;
  }
}

function baseDefaultConfig() {
  return {
    brand: PRODUCT_CONFIG.brand,
    subtitle: PRODUCT_CONFIG.subtitle,
    price: PRODUCT_CONFIG.price,
    currency: PRODUCT_CONFIG.currency,
    sku: 'AX1-STUDIO',

    theme: {
      bgStart: '#080a0f',
      bgEnd: '#131a24',
      textPrimary: '#f2f5fa',
      textSecondary: '#a2adbf',
      accent: '#7ec3ff',
    },

    seo: {
      title: 'Aether X1 — Reference Wireless Headphones',
      description:
        'Aether X1 flagship wireless studio headphones with 40 mm beryllium drivers, hybrid 8-mic ANC, 45-hour battery life, and interactive 3D inspection.',
      keywords: 'wireless headphones, beryllium drivers, ANC, hi-fi audio, studio reference',
      ogTitle: 'Aether X1 — Reference Wireless Headphones',
      ogDescription:
        'Explore the Aether X1 in interactive 3D with exploded internal layers, acoustic specs, and direct studio reservation.',
      ogImage: '',
      canonicalUrl: '',
      language: 'en',
    },

    media: {
      logoUrl: '',
      heroImageUrl: '',
    },

    copy: {
      headerCtaText: 'Reserve Now',
      heroKicker: 'Studio Reference Wireless · 40 mm Beryllium · $549',
      heroTitle: 'Studio reference precision, untethered.',
      heroSubtitle:
        'Machined from anodized titanium and acoustic polymers with hybrid 8-microphone noise cancellation, lossless USB-C audio, and 45-hour battery endurance.',
      heroPrimaryBtnText: 'Reserve Aether X1 — $549',
      heroSecondaryBtnText: 'Inspect 40 mm Driver',
      heroSecondaryHotspotId: 'driver',

      featuresKicker: 'Architecture & Performance',
      featuresTitle: 'Engineered from the diaphragm outward.',
      featuresLead:
        'Every structural layer in the Aether X1 serves an acoustic purpose—combining studio-monitor neutrality with wireless freedom.',

      orderKicker: 'Direct Studio Allocation',
      orderTitle: 'Reserve your Aether X1.',
      orderLead:
        'Select your anodized finish and quantity below. Priority serial batches ship insured within two business days.',
      orderSummaryKicker: 'Selected Configuration',
      orderSummaryTitle: 'Aether X1 Studio Reference',
      orderNameLabel: 'Full Name',
      orderContactLabel: 'Contact (Email, Phone, or @handle)',
      orderNotesLabel: 'Delivery or Studio Notes (Optional)',
      orderSubmitText: 'Confirm Reservation',

      footerCopy: '© 2026 Aether Acoustics. All rights reserved.',
    },

    customButtons: [],
    customTexts: [],
    customImages: [],
    buttonPositions: {},
    textPositions: {},
    imagePositions: {},
    blockPositions: {},
    partPositions: {},
    partNames: {},
    hiddenElements: {},

    features: cloneDeep(PRODUCT_CONFIG.features),
    includedItems: cloneDeep(PRODUCT_CONFIG.includedItems),
    contacts: cloneDeep(PRODUCT_CONFIG.contacts),
    legalModals: cloneDeep(PRODUCT_CONFIG.legalModals),

    model3d: {
      type: 'procedural',
      name: 'Aether X1 Procedural Studio Model',
      url: null,
      scale: 1,
      posX: 0,
      posY: 0,
      posZ: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      autoExplodeAll: false,
      autoExplodeScale: 0.55,
    },

    hotspots: cloneDeep(PRODUCT_CONFIG.hotspots).map((spot) => ({
      ...spot,
      explodeOffset: spot.explodeOffset || { x: 0, y: 0, z: 0 },
    })),
  };
}

export function getDefaultSiteConfig() {
  try {
    const rawTemplate = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (rawTemplate) {
      const parsed = JSON.parse(rawTemplate);
      if (parsed && typeof parsed === 'object') {
        return mergeDeep(baseDefaultConfig(), parsed);
      }
    }
  } catch {
    // ignore
  }
  return baseDefaultConfig();
}

function mergeDeep(target, source) {
  if (!source || typeof source !== 'object') return target;
  const out = Array.isArray(target) ? [...target] : { ...target };
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      target[key] &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      out[key] = mergeDeep(target[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function openAssetDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAssetByKey(key, value) {
  try {
    const db = await openAssetDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (value) {
        store.put(value, key);
      } else {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback gracefully if IndexedDB is blocked
  }
}

export async function loadAssetByKey(key) {
  try {
    const db = await openAssetDb();
    const val = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

export async function clearAllBinaryAssets() {
  try {
    const db = await openAssetDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveModelAsset(dataUrl) {
  return saveAssetByKey(IDB_MODEL_KEY, dataUrl);
}

export async function loadModelAsset() {
  return loadAssetByKey(IDB_MODEL_KEY);
}

function sanitizePosMap(rawMap) {
  const sanitized = {};
  if (!rawMap || typeof rawMap !== 'object') return sanitized;
  for (const [k, pos] of Object.entries(rawMap)) {
    if (pos && typeof pos === 'object') {
      sanitized[k] = {
        xPercent: Math.min(99.5, Math.max(0.5, Number(pos.xPercent) || 50)),
        yPercent: Math.min(99.5, Math.max(0.5, Number(pos.yPercent) || 50)),
        widthPercent:
          typeof pos.widthPercent === 'number' && Number.isFinite(pos.widthPercent)
            ? Math.min(100, Math.max(4, pos.widthPercent))
            : undefined,
        heightPx:
          typeof pos.heightPx === 'number' && Number.isFinite(pos.heightPx)
            ? Math.min(2000, Math.max(8, pos.heightPx))
            : undefined,
        order:
          typeof pos.order === 'number' && Number.isFinite(pos.order)
            ? Math.round(pos.order)
            : undefined,
        inFlow: Boolean(pos.inFlow),
        label: typeof pos.label === 'string' ? pos.label : k,
      };
    }
  }
  return sanitized;
}

export function loadSiteConfigSync() {
  const defaults = getDefaultSiteConfig();
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const merged = mergeDeep(defaults, parsed);

    if (Array.isArray(parsed.hotspots)) {
      merged.hotspots = parsed.hotspots.map((spot, idx) => ({
        id: spot.id || `hotspot_${idx + 1}`,
        index: spot.index || String(idx + 1).padStart(2, '0'),
        shortLabel: spot.shortLabel || `Node ${idx + 1}`,
        title: spot.title || 'Inspection Point',
        specBadge: spot.specBadge || 'Custom 3D Point',
        description: spot.description || '',
        anchor: Array.isArray(spot.anchor) ? spot.anchor : [0, 1, 0],
        anchorNodeName: spot.anchorNodeName || '',
        cameraPos: Array.isArray(spot.cameraPos)
          ? spot.cameraPos
          : [2.25, 1.64, 3.28],
        cameraTarget: Array.isArray(spot.cameraTarget)
          ? spot.cameraTarget
          : [0, 1.0, 0],
        targetPartIds: Array.isArray(spot.targetPartIds) ? spot.targetPartIds : [],
        targetSide: spot.targetSide || 'both',
        explodeOnFocus: Boolean(spot.explodeOnFocus),
        explodeOffset: spot.explodeOffset || { x: 0, y: 0, z: 0 },
      }));
    }

    if (Array.isArray(parsed.features)) {
      merged.features = parsed.features;
    }

    if (Array.isArray(parsed.customButtons)) {
      merged.customButtons = parsed.customButtons.map((btn, idx) => ({
        id: btn.id || `btn_${idx + 1}`,
        label: btn.label || 'Custom Action',
        href: btn.href || '#order',
        style: btn.style || 'secondary',
        placement: btn.placement || 'hero',
        xPercent:
          typeof btn.xPercent === 'number' && Number.isFinite(btn.xPercent)
            ? Math.min(99.5, Math.max(0.5, btn.xPercent))
            : Math.min(88, 14 + idx * 14),
        yPercent:
          typeof btn.yPercent === 'number' && Number.isFinite(btn.yPercent)
            ? Math.min(99.5, Math.max(0.5, btn.yPercent))
            : Math.min(90, 12 + idx * 6),
        widthPercent:
          typeof btn.widthPercent === 'number' && Number.isFinite(btn.widthPercent)
            ? Math.min(96, Math.max(4, btn.widthPercent))
            : undefined,
        heightPx:
          typeof btn.heightPx === 'number' && Number.isFinite(btn.heightPx)
            ? Math.min(240, Math.max(26, btn.heightPx))
            : undefined,
        mobileLayout: btn.mobileLayout === 'proportional' ? 'proportional' : 'stack',
      }));
    }

    if (Array.isArray(parsed.customTexts)) {
      merged.customTexts = parsed.customTexts.map((txt, idx) => ({
        id: txt.id || `txt_${idx + 1}`,
        tag: ['h2', 'h3', 'p', 'span'].includes(txt.tag) ? txt.tag : 'p',
        text: typeof txt.text === 'string' ? txt.text : 'New Text Block',
        fontSize: Math.min(72, Math.max(11, Number(txt.fontSize) || 18)),
        fontWeight: [400, 500, 600, 700].includes(Number(txt.fontWeight))
          ? Number(txt.fontWeight)
          : 500,
        color: typeof txt.color === 'string' ? txt.color : '',
        widthPercent: Math.min(92, Math.max(10, Number(txt.widthPercent) || 38)),
        xPercent:
          typeof txt.xPercent === 'number' && Number.isFinite(txt.xPercent)
            ? Math.min(99, Math.max(1, txt.xPercent))
            : 45,
        yPercent:
          typeof txt.yPercent === 'number' && Number.isFinite(txt.yPercent)
            ? Math.min(99.5, Math.max(0.5, txt.yPercent))
            : 18,
      }));
    }

    if (Array.isArray(parsed.customImages)) {
      merged.customImages = parsed.customImages.map((img, idx) => ({
        id: img.id || `img_${idx + 1}`,
        src: typeof img.src === 'string' ? img.src : '',
        alt: typeof img.alt === 'string' ? img.alt : 'Custom image',
        widthPercent: Math.min(92, Math.max(6, Number(img.widthPercent) || 24)),
        aspectRatio: ['auto', '16/9', '4/3', '1/1', '3/4'].includes(img.aspectRatio)
          ? img.aspectRatio
          : 'auto',
        borderRadius: Math.min(48, Math.max(0, Number(img.borderRadius ?? 12))),
        xPercent:
          typeof img.xPercent === 'number' && Number.isFinite(img.xPercent)
            ? Math.min(99, Math.max(1, img.xPercent))
            : 70,
        yPercent:
          typeof img.yPercent === 'number' && Number.isFinite(img.yPercent)
            ? Math.min(99.5, Math.max(0.5, img.yPercent))
            : 18,
      }));
    }

    merged.buttonPositions = sanitizePosMap(parsed.buttonPositions);
    merged.textPositions = sanitizePosMap(parsed.textPositions);
    merged.imagePositions = sanitizePosMap(parsed.imagePositions);
    merged.blockPositions = sanitizePosMap(parsed.blockPositions);
    merged.partPositions = sanitizePosMap(parsed.partPositions);
    merged.partNames =
      parsed.partNames && typeof parsed.partNames === 'object' ? parsed.partNames : {};
    merged.hiddenElements =
      parsed.hiddenElements && typeof parsed.hiddenElements === 'object'
        ? parsed.hiddenElements
        : {};

    return merged;
  } catch {
    return defaults;
  }
}

export async function loadSiteConfig() {
  const cfg = loadSiteConfigSync();

  if (cfg.model3d?.type === 'glb' && !cfg.model3d.url) {
    const storedModel = await loadModelAsset();
    if (storedModel) {
      cfg.model3d.url = storedModel;
    } else {
      cfg.model3d.type = 'procedural';
      cfg.model3d.name = 'Aether X1 Procedural Studio Model';
    }
  }

  // Rehydrate any offloaded large image assets from IndexedDB
  if (cfg.media?.logoUrl === '__idb__:media:logo') {
    cfg.media.logoUrl = (await loadAssetByKey('media:logo')) || '';
  }
  if (cfg.media?.heroImageUrl === '__idb__:media:hero') {
    cfg.media.heroImageUrl = (await loadAssetByKey('media:hero')) || '';
  }

  if (Array.isArray(cfg.customImages)) {
    for (const img of cfg.customImages) {
      if (img.src === `__idb__:img:${img.id}`) {
        img.src = (await loadAssetByKey(`img:${img.id}`)) || '';
      }
    }
  }

  return cfg;
}

export async function rehydrateFullExportPayload(config) {
  const payload = cloneDeep(config);
  if (payload.model3d?.type === 'glb' && !payload.model3d.url) {
    payload.model3d.url = await loadModelAsset();
  }
  if (payload.media?.logoUrl === '__idb__:media:logo') {
    payload.media.logoUrl = (await loadAssetByKey('media:logo')) || '';
  }
  if (payload.media?.heroImageUrl === '__idb__:media:hero') {
    payload.media.heroImageUrl = (await loadAssetByKey('media:hero')) || '';
  }
  if (Array.isArray(payload.customImages)) {
    for (const img of payload.customImages) {
      if (img.src === `__idb__:img:${img.id}`) {
        img.src = (await loadAssetByKey(`img:${img.id}`)) || '';
      }
    }
  }
  return payload;
}

export function saveSiteConfig(config) {
  try {
    const serializable = cloneDeep(config);

    if (
      serializable.model3d?.url &&
      serializable.model3d.url.startsWith('data:') &&
      serializable.model3d.url.length > 260000
    ) {
      saveModelAsset(serializable.model3d.url);
      serializable.model3d.url = null;
    } else if (serializable.model3d?.type === 'glb' && serializable.model3d.url) {
      saveModelAsset(serializable.model3d.url);
    } else if (serializable.model3d?.type !== 'glb') {
      saveModelAsset(null);
    }

    // Offload large image DataURLs (>180KB) into IndexedDB cleanly
    if (
      serializable.media?.logoUrl?.startsWith('data:') &&
      serializable.media.logoUrl.length > 180000
    ) {
      saveAssetByKey('media:logo', serializable.media.logoUrl);
      serializable.media.logoUrl = '__idb__:media:logo';
    }
    if (
      serializable.media?.heroImageUrl?.startsWith('data:') &&
      serializable.media.heroImageUrl.length > 180000
    ) {
      saveAssetByKey('media:hero', serializable.media.heroImageUrl);
      serializable.media.heroImageUrl = '__idb__:media:hero';
    }
    if (Array.isArray(serializable.customImages)) {
      serializable.customImages.forEach((img) => {
        if (img.src?.startsWith('data:') && img.src.length > 180000) {
          saveAssetByKey(`img:${img.id}`, img.src);
          img.src = `__idb__:img:${img.id}`;
        }
      });
    }

    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(serializable));
    return true;
  } catch {
    return false;
  }
}

export async function resetSiteConfig() {
  try {
    window.localStorage.removeItem(CONFIG_STORAGE_KEY);
  } catch {
    // ignore
  }
  await clearAllBinaryAssets();
  return getDefaultSiteConfig();
}

export function syncProductConfigRuntime(siteConfig) {
  PRODUCT_CONFIG.brand = siteConfig.brand;
  PRODUCT_CONFIG.subtitle = siteConfig.subtitle;
  PRODUCT_CONFIG.price = Number(siteConfig.price) || 0;
  PRODUCT_CONFIG.currency = siteConfig.currency || '$';
  PRODUCT_CONFIG.sku = siteConfig.sku || 'AX1-STUDIO';
  PRODUCT_CONFIG.features = siteConfig.features;
  PRODUCT_CONFIG.includedItems = siteConfig.includedItems;
  PRODUCT_CONFIG.contacts = siteConfig.contacts;
  PRODUCT_CONFIG.legalModals = siteConfig.legalModals;
  PRODUCT_CONFIG.hotspots = siteConfig.hotspots;
}

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 12, g: 16, b: 24 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mixHex(hexA, hexB, t = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const mix = (x, y) =>
    Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(a.r, b.r)}${mix(a.g, b.g)}${mix(a.b, b.b)}`;
}

export function applyThemeToDocument(theme = {}) {
  const root = document.documentElement;
  const bgStart = theme.bgStart || '#080a0f';
  const bgEnd = theme.bgEnd || '#131a24';
  const bgMid = mixHex(bgStart, bgEnd, 0.5);
  const textPrimary = theme.textPrimary || '#f2f5fa';
  const textSecondary = theme.textSecondary || '#a2adbf';
  const accent = theme.accent || '#7ec3ff';
  const accentRgb = hexToRgb(accent);

  root.style.setProperty('--bg-start', bgStart);
  root.style.setProperty('--bg-mid', bgMid);
  root.style.setProperty('--bg-end', bgEnd);
  root.style.setProperty('--bg-studio', bgStart);
  root.style.setProperty('--text-primary', textPrimary);
  root.style.setProperty('--text-secondary', textSecondary);
  root.style.setProperty('--accent', accent);
  root.style.setProperty(
    '--accent-soft',
    `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.14)`
  );
  root.style.setProperty(
    '--border-active',
    `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.65)`
  );
}

// ============================================================================
// Admin Auth Helpers (Default demo: admin / admin123)
// ============================================================================
export function getAdminCredentials() {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.username && parsed?.password) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { username: 'admin', password: 'admin123' };
}

export function verifyAdminLogin(username, password) {
  const stored = getAdminCredentials();
  const ok =
    String(username || '').trim() === stored.username &&
    String(password || '') === stored.password;
  if (ok) {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  }
  return ok;
}

export function isAdminAuthenticated() {
  try {
    return window.sessionStorage.getItem(SESSION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function logoutAdminSession() {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function updateAdminCredentials(newUsername, newPassword) {
  const current = getAdminCredentials();
  const next = {
    username: String(newUsername || current.username).trim() || current.username,
    password: String(newPassword || current.password) || current.password,
  };
  try {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function loadAdminDockState() {
  const defaults = {
    side: 'left',
    sizePercent: 32,
    collapsed: false,
    gridEnabled: true,
    snapEnabled: true,
  };
  try {
    const raw = window.localStorage.getItem(DOCK_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const validSides = ['left', 'right', 'bottom', 'top'];
    return {
      side: validSides.includes(parsed?.side) ? parsed.side : 'left',
      sizePercent: Math.min(60, Math.max(22, Number(parsed?.sizePercent) || 32)),
      collapsed: Boolean(parsed?.collapsed),
      gridEnabled: parsed?.gridEnabled !== false,
      snapEnabled: parsed?.snapEnabled !== false,
    };
  } catch {
    return defaults;
  }
}

export function saveAdminDockState(state) {
  try {
    window.localStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

// ============================================================================
// Orders Inbox Persistence
// ============================================================================
export function loadOrders() {
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOrderToInbox(order) {
  const orders = loadOrders();
  const entry = {
    id: order.ref || `ORD-${Date.now()}`,
    ref: order.ref,
    name: order.name,
    contact: order.contact,
    notes: order.notes || '',
    finishLabel: order.finishLabel,
    quantity: order.quantity,
    unitPrice: order.unitPrice,
    totalPrice: order.totalPrice,
    currency: order.currency || '$',
    createdAt: new Date().toISOString(),
  };
  orders.unshift(entry);
  try {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // ignore
  }
  return entry;
}

export function deleteOrderFromInbox(orderId) {
  const orders = loadOrders().filter((o) => o.id !== orderId);
  try {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // ignore
  }
  return orders;
}

export function clearOrdersInbox() {
  try {
    window.localStorage.removeItem(ORDERS_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}
