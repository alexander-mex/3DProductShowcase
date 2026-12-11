import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PRODUCT_CONFIG } from './config.js';

// ============================================================================
// Reusable Math Helpers (zero per-frame allocations)
// ============================================================================
const _projVec = new THREE.Vector3();
const _anchorWorld = new THREE.Vector3();
const _centerWorld = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _tempBox = new THREE.Box3();
const _tempVecA = new THREE.Vector3();
const _tempVecB = new THREE.Vector3();
const _highlightColor = new THREE.Color(0x63b3ff);
const _zeroColor = new THREE.Color(0x000000);

const isReducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isMobileViewport = () => {
  const vp = document.getElementById('site-viewport') || document.getElementById('stage-container');
  const w = vp?.clientWidth || window.innerWidth;
  return w < 768;
};

function detectSoftwareWebGL() {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// ============================================================================
// Procedural Studio Textures (Zero external 404 dependencies)
// ============================================================================
function createLeatherTexture(maxAnisotropy) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 30;
    const v = Math.max(0, Math.min(255, 128 + n));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  ctx.fillStyle = 'rgba(20, 20, 20, 0.35)';
  const step = 12;
  for (let y = 6; y < size; y += step) {
    const offset = (Math.floor(y / step) % 2) * (step / 2);
    for (let x = 6 + offset; x < size; x += step) {
      ctx.beginPath();
      ctx.arc(x % size, y, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMachinedGrooveTexture(maxAnisotropy) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, size, size);

  for (let r = 8; r < size * 0.5; r += 2.2) {
    const shade = 124 + Math.round(Math.sin(r * 0.5) * 26);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createAcousticMeshTexture(maxAnisotropy) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1f242e';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#0b0d13';
  const step = 10;
  for (let y = 0; y < size; y += step) {
    const offset = (Math.floor(y / step) % 2) * (step / 2);
    for (let x = 0; x < size; x += step) {
      ctx.beginPath();
      ctx.arc((x + offset) % size, y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPCBTexture(maxAnisotropy) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#0e2228';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(208, 168, 92, 0.72)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = 56;
    const r1 = 165 + (i % 3) * 20;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(
      cx + Math.cos(a + 0.08) * (r0 + 48),
      cy + Math.sin(a + 0.08) * (r0 + 48)
    );
    ctx.lineTo(cx + Math.cos(a + 0.08) * r1, cy + Math.sin(a + 0.08) * r1);
    ctx.stroke();

    ctx.fillStyle = '#dfb86c';
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a + 0.08) * r1,
      cy + Math.sin(a + 0.08) * r1,
      4,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  ctx.strokeStyle = '#d4af66';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBatteryLabelTexture(maxAnisotropy) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#242934';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(208, 172, 114, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  ctx.fillStyle = '#e5ebf5';
  ctx.font = '600 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AETHER-CELL', w / 2, 108);

  ctx.fillStyle = '#9aa8bd';
  ctx.font = '500 16px monospace';
  ctx.fillText('3.85V · 1420 mAh', w / 2, 142);
  ctx.fillText('LI-POLYMER · 5.47 Wh', w / 2, 168);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.45
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioFloorTexture(maxAnisotropy) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const radii = [120, 210, 300];
  radii.forEach((r, idx) => {
    ctx.strokeStyle =
      idx === 1 ? 'rgba(130, 175, 255, 0.12)' : 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = idx === 1 ? 1.4 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r0 = i % 4 === 0 ? 292 : 296;
    const r1 = 304;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// ============================================================================
// Procedural Aether X1 Headphone Builder (Solid Opaque PBR + Explodable Layers)
// ============================================================================
function buildProceduralHeadphones(maxAnisotropy, initialFinish) {
  const root = new THREE.Group();
  root.name = 'AetherX1_Root';

  const textures = [];
  const geometries = [];
  const materials = [];
  const zoneParts = new Map();
  const anchorNodes = new Map();
  const clickableMeshes = [];
  const explodableLayers = [];

  const registerPart = (partId, mesh, hotspotId = null) => {
    mesh.name = partId;
    if (!zoneParts.has(partId)) zoneParts.set(partId, []);
    zoneParts.get(partId).push(mesh);
    if (hotspotId) {
      mesh.userData.hotspotId = hotspotId;
      clickableMeshes.push(mesh);
    }
    return mesh;
  };

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    m.transparent = false;
    m.opacity = 1.0;
    m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0x000000);
    m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
    materials.push(m);
    return m;
  };

  const leatherBump = createLeatherTexture(maxAnisotropy);
  const grooveTex = createMachinedGrooveTexture(maxAnisotropy);
  const meshTex = createAcousticMeshTexture(maxAnisotropy);
  const pcbTex = createPCBTexture(maxAnisotropy);
  const batteryTex = createBatteryLabelTexture(maxAnisotropy);
  textures.push(leatherBump, grooveTex, meshTex, pcbTex, batteryTex);

  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: initialFinish.bodyColor,
      metalness: 0.48,
      roughness: 0.32,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
    })
  );

  const faceplateMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: initialFinish.bodyColor,
      metalness: 0.72,
      roughness: 0.22,
      bumpMap: grooveTex,
      bumpScale: 0.004,
      clearcoat: 0.68,
      clearcoatRoughness: 0.16,
    })
  );

  const metalAccentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: initialFinish.metalAccent,
      metalness: 0.92,
      roughness: 0.17,
      anisotropy: 0.85,
      anisotropyRotation: 0.35,
      clearcoat: 0.25,
      clearcoatRoughness: 0.2,
    })
  );

  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b35,
      metalness: 0.86,
      roughness: 0.28,
    })
  );

  const elastomerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.05,
      roughness: 0.68,
    })
  );

  const cushionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialFinish.cushionColor,
      metalness: 0.03,
      roughness: 0.84,
      bumpMap: leatherBump,
      bumpScale: 0.008,
    })
  );

  const grilleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: meshTex,
      color: 0xd0d6e0,
      metalness: 0.42,
      roughness: 0.48,
    })
  );

  const micSlotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialFinish.grilleColor,
      metalness: 0.55,
      roughness: 0.48,
    })
  );

  const berylliumMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcc19a,
      metalness: 0.9,
      roughness: 0.18,
      anisotropy: 0.65,
      clearcoat: 0.3,
      clearcoatRoughness: 0.2,
    })
  );

  const copperCoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd67638,
      metalness: 0.94,
      roughness: 0.18,
    })
  );

  const pcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pcbTex,
      color: 0xffffff,
      metalness: 0.22,
      roughness: 0.45,
    })
  );

  const batteryMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: batteryTex,
      color: 0xffffff,
      metalness: 0.55,
      roughness: 0.34,
    })
  );

  const statusGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7ec3ff,
      emissive: 0x4ca3ff,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const makeZoneMat = (base) => trackMat(base.clone());

  // 1. Headband Arch & Inner Cushion Pad
  const archShape = new THREE.Shape();
  const outerPts = [];
  const innerPts = [];
  const archSteps = 96;
  for (let i = 0; i <= archSteps; i++) {
    const t = i / archSteps;
    const angle = Math.PI * (0.04 + 0.92 * t);
    const rx = 0.785 + Math.sin(angle) * 0.055;
    const ry = 0.745;
    const cy = 1.41;
    const thickness = 0.042 + Math.sin(angle) * 0.015;

    outerPts.push(
      new THREE.Vector2(
        Math.cos(angle) * (rx + thickness),
        cy + Math.sin(angle) * (ry + thickness)
      )
    );
    innerPts.push(
      new THREE.Vector2(Math.cos(angle) * rx, cy + Math.sin(angle) * ry)
    );
  }
  archShape.moveTo(outerPts[0].x, outerPts[0].y);
  for (let i = 1; i < outerPts.length; i++) archShape.lineTo(outerPts[i].x, outerPts[i].y);
  for (let i = innerPts.length - 1; i >= 0; i--) archShape.lineTo(innerPts[i].x, innerPts[i].y);
  archShape.closePath();

  const archGeo = trackGeo(
    new THREE.ExtrudeGeometry(archShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.018,
      bevelSegments: 8,
      curveSegments: 48,
    })
  );
  archGeo.translate(0, 0, -0.08);
  const headbandArch = new THREE.Mesh(archGeo, makeZoneMat(bodyMat));
  headbandArch.castShadow = true;
  headbandArch.receiveShadow = true;
  registerPart('headbandArch', headbandArch, 'connectivity');
  root.add(headbandArch);

  const padShape = new THREE.Shape();
  const padOuter = [];
  const padInner = [];
  const padSteps = 72;
  for (let i = 0; i <= padSteps; i++) {
    const t = i / padSteps;
    const angle = Math.PI * (0.23 + 0.54 * t);
    const rx = 0.778 + Math.sin(angle) * 0.055;
    const ry = 0.738;
    const cy = 1.41;
    const thickness = 0.038 + Math.sin(angle) * 0.018;
    padOuter.push(new THREE.Vector2(Math.cos(angle) * rx, cy + Math.sin(angle) * ry));
    padInner.push(
      new THREE.Vector2(
        Math.cos(angle) * (rx - thickness),
        cy + Math.sin(angle) * (ry - thickness)
      )
    );
  }
  padShape.moveTo(padOuter[0].x, padOuter[0].y);
  for (let i = 1; i < padOuter.length; i++) padShape.lineTo(padOuter[i].x, padOuter[i].y);
  for (let i = padInner.length - 1; i >= 0; i--) padShape.lineTo(padInner[i].x, padInner[i].y);
  padShape.closePath();

  const padGeo = trackGeo(
    new THREE.ExtrudeGeometry(padShape, {
      depth: 0.125,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.018,
      bevelSegments: 7,
      curveSegments: 36,
    })
  );
  padGeo.translate(0, 0, -0.0625);
  const headbandPad = new THREE.Mesh(padGeo, makeZoneMat(cushionMat));
  headbandPad.castShadow = true;
  headbandPad.receiveShadow = true;
  registerPart('headbandPad', headbandPad, 'ergonomics');
  root.add(headbandPad);

  const inlayShape = new THREE.Shape();
  const inlayOuter = [];
  const inlayInner = [];
  const inlaySteps = 32;
  for (let i = 0; i <= inlaySteps; i++) {
    const t = i / inlaySteps;
    const angle = Math.PI * (0.26 + 0.16 * t);
    const rx = 0.785 + Math.sin(angle) * 0.055;
    const ry = 0.745;
    const cy = 1.41;
    const thickness = 0.042 + Math.sin(angle) * 0.015;
    const rOuter = rx + thickness + 0.016;
    const rInner = rx + thickness - 0.004;
    inlayOuter.push(
      new THREE.Vector2(
        Math.cos(angle) * rOuter,
        cy + Math.sin(angle) * (ry + thickness + 0.016)
      )
    );
    inlayInner.push(
      new THREE.Vector2(
        Math.cos(angle) * rInner,
        cy + Math.sin(angle) * (ry + thickness - 0.004)
      )
    );
  }
  inlayShape.moveTo(inlayOuter[0].x, inlayOuter[0].y);
  for (let i = 1; i < inlayOuter.length; i++) inlayShape.lineTo(inlayOuter[i].x, inlayOuter[i].y);
  for (let i = inlayInner.length - 1; i >= 0; i--) inlayShape.lineTo(inlayInner[i].x, inlayInner[i].y);
  inlayShape.closePath();

  const inlayGeo = trackGeo(
    new THREE.ExtrudeGeometry(inlayShape, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 4,
    })
  );
  inlayGeo.translate(0, 0, -0.036);
  const antennaInlay = new THREE.Mesh(inlayGeo, makeZoneMat(metalAccentMat));
  antennaInlay.castShadow = true;
  registerPart('antennaInlay', antennaInlay, 'connectivity');
  root.add(antennaInlay);

  const connectivityAnchor = new THREE.Object3D();
  connectivityAnchor.position.set(0.42, 2.09, 0);
  root.add(connectivityAnchor);
  anchorNodes.set('anchor_connectivity', connectivityAnchor);

  // 2. Symmetrical Sliders, Dual-Arm Yokes & Multi-Layered Explodable Earcups
  const buildSide = (sideSign) => {
    const isRight = sideSign > 0;
    const suffix = isRight ? 'Right' : 'Left';
    const sideGroup = new THREE.Group();

    const collarGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.058, 0.13, 48));
    collarGeo.scale(0.84, 1, 1.78);
    const collar = new THREE.Mesh(collarGeo, makeZoneMat(metalAccentMat));
    collar.position.set(sideSign * 0.803, 1.502, 0);
    collar.rotation.z = sideSign * 0.125;
    collar.castShadow = true;
    registerPart(`collar${suffix}`, collar, 'connectivity');
    sideGroup.add(collar);

    const hingeGroup = new THREE.Group();

    const stemGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.25, 36));
    stemGeo.scale(0.78, 1, 1.45);
    const stem = new THREE.Mesh(stemGeo, makeZoneMat(darkSteelMat));
    stem.position.set(sideSign * 0.822, 1.365, 0);
    stem.rotation.z = sideSign * 0.08;
    stem.castShadow = true;
    hingeGroup.add(stem);

    const swivelGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.085, 48));
    const swivel = new THREE.Mesh(swivelGeo, makeZoneMat(metalAccentMat));
    swivel.position.set(sideSign * 0.838, 1.24, 0);
    swivel.castShadow = true;
    hingeGroup.add(swivel);

    const swivelRimGeo = trackGeo(new THREE.TorusGeometry(0.041, 0.008, 16, 48));
    swivelRimGeo.rotateX(Math.PI / 2);
    const swivelRim = new THREE.Mesh(swivelRimGeo, makeZoneMat(darkSteelMat));
    swivelRim.position.set(sideSign * 0.838, 1.28, 0);
    hingeGroup.add(swivelRim);

    [1, -1].forEach((zSign) => {
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sideSign * 0.838, 1.235, zSign * 0.015),
        new THREE.Vector3(sideSign * 0.865, 1.155, zSign * 0.165),
        new THREE.Vector3(sideSign * 0.85, 1.005, zSign * 0.278),
        new THREE.Vector3(sideSign * 0.755, 0.86, zSign * 0.292),
      ]);
      const armGeo = trackGeo(new THREE.TubeGeometry(armCurve, 48, 0.018, 24, false));
      const armMesh = new THREE.Mesh(armGeo, makeZoneMat(metalAccentMat));
      armMesh.castShadow = true;
      hingeGroup.add(armMesh);

      const bossGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.038, 40));
      bossGeo.rotateX(Math.PI / 2);
      const boss = new THREE.Mesh(bossGeo, makeZoneMat(metalAccentMat));
      boss.position.set(sideSign * 0.755, 0.86, zSign * 0.292);
      boss.castShadow = true;
      hingeGroup.add(boss);

      const pinGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.078, 32));
      pinGeo.rotateX(Math.PI / 2);
      const pin = new THREE.Mesh(pinGeo, makeZoneMat(darkSteelMat));
      pin.position.set(sideSign * 0.755, 0.86, zSign * 0.262);
      hingeGroup.add(pin);
    });

    hingeGroup.traverse((child) => {
      if (child.isMesh) {
        registerPart(`hinge${suffix}`, child, 'ergonomics');
      }
    });
    sideGroup.add(hingeGroup);

    if (!isRight) {
      const ergAnchor = new THREE.Object3D();
      ergAnchor.position.set(-0.838, 1.24, 0);
      sideGroup.add(ergAnchor);
      anchorNodes.set('anchor_ergonomics', ergAnchor);
    }

    const cupGroup = new THREE.Group();
    cupGroup.position.set(sideSign * 0.72, 0.86, 0);
    cupGroup.rotation.z = sideSign * 0.09;

    const shellPts = [
      new THREE.Vector2(0.242, -0.042),
      new THREE.Vector2(0.285, -0.042),
      new THREE.Vector2(0.326, 0.0),
      new THREE.Vector2(0.33, 0.055),
      new THREE.Vector2(0.312, 0.115),
      new THREE.Vector2(0.278, 0.136),
      new THREE.Vector2(0.244, 0.136),
      new THREE.Vector2(0.242, 0.09),
      new THREE.Vector2(0.242, -0.042),
    ];
    const shellGeo = trackGeo(new THREE.LatheGeometry(shellPts, 72));
    shellGeo.rotateZ(-sideSign * (Math.PI / 2));
    shellGeo.scale(1, 1.18, 0.94);
    const housing = new THREE.Mesh(shellGeo, makeZoneMat(bodyMat));
    housing.castShadow = true;
    housing.receiveShadow = true;
    registerPart(`housing${suffix}`, housing, isRight ? 'anc' : 'battery');
    cupGroup.add(housing);

    const bulkheadGeo = trackGeo(new THREE.CylinderGeometry(0.244, 0.244, 0.016, 64));
    bulkheadGeo.rotateZ(-sideSign * (Math.PI / 2));
    bulkheadGeo.scale(1, 1.18, 0.94);
    const bulkhead = new THREE.Mesh(bulkheadGeo, makeZoneMat(darkSteelMat));
    bulkhead.position.x = -sideSign * 0.01;
    cupGroup.add(bulkhead);

    const micPositions = [
      [sideSign * 0.132, 0.125, 0.23, 0.42],
      [sideSign * 0.132, -0.125, -0.23, -0.42],
    ];
    micPositions.forEach(([mx, my, mz, tilt]) => {
      const micRimGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.078, 0.032));
      const micRim = new THREE.Mesh(micRimGeo, makeZoneMat(metalAccentMat));
      micRim.position.set(mx, my, mz);
      micRim.rotation.x = tilt;
      micRim.rotation.z = sideSign * 0.24;
      registerPart(`ancMic${suffix}`, micRim, 'anc');
      cupGroup.add(micRim);

      const micMeshGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.068, 0.022));
      const micMesh = new THREE.Mesh(micMeshGeo, makeZoneMat(micSlotMat));
      micMesh.position.set(mx + sideSign * 0.003, my, mz);
      micMesh.rotation.x = tilt;
      micMesh.rotation.z = sideSign * 0.24;
      registerPart(`ancMic${suffix}`, micMesh, 'anc');
      cupGroup.add(micMesh);
    });

    if (!isRight) {
      const usbBezelGeo = trackGeo(new THREE.BoxGeometry(0.048, 0.022, 0.088));
      const usbBezel = new THREE.Mesh(usbBezelGeo, makeZoneMat(metalAccentMat));
      usbBezel.position.set(sideSign * 0.062, -0.342, -0.02);
      usbBezel.rotation.z = sideSign * 0.22;
      registerPart('usbPort', usbBezel, 'battery');
      cupGroup.add(usbBezel);

      const usbSlotGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.026, 0.062));
      const usbSlot = new THREE.Mesh(usbSlotGeo, makeZoneMat(micSlotMat));
      usbSlot.position.set(sideSign * 0.062, -0.345, -0.02);
      usbSlot.rotation.z = sideSign * 0.22;
      registerPart('usbPort', usbSlot, 'battery');
      cupGroup.add(usbSlot);

      const controlBarGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.11, 0.028));
      const controlBar = new THREE.Mesh(controlBarGeo, makeZoneMat(darkSteelMat));
      controlBar.position.set(sideSign * 0.105, -0.255, -0.175);
      controlBar.rotation.x = 0.72;
      controlBar.rotation.z = sideSign * 0.18;
      registerPart('powerModule', controlBar, 'battery');
      cupGroup.add(controlBar);

      const ledGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.024, 0.012));
      const ledSlit = new THREE.Mesh(ledGeo, makeZoneMat(statusGlowMat));
      ledSlit.position.set(sideSign * 0.09, -0.312, 0.06);
      ledSlit.rotation.z = sideSign * 0.22;
      registerPart('powerModule', ledSlit, 'battery');
      cupGroup.add(ledSlit);
    }

    // Layer 1: Outer Decorative Faceplate
    const faceplateGroup = new THREE.Group();
    const faceGeo = trackGeo(new THREE.CylinderGeometry(0.258, 0.276, 0.032, 72));
    faceGeo.rotateZ(-sideSign * (Math.PI / 2));
    faceGeo.scale(1, 1.18, 0.94);
    const faceplate = new THREE.Mesh(faceGeo, makeZoneMat(faceplateMat));
    faceplate.position.x = sideSign * 0.148;
    faceplate.castShadow = true;
    faceplate.receiveShadow = true;
    registerPart(`faceplate${suffix}`, faceplate, 'anc');
    faceplateGroup.add(faceplate);

    const ringGeo = trackGeo(new THREE.TorusGeometry(0.276, 0.015, 24, 84));
    ringGeo.rotateY(Math.PI / 2);
    ringGeo.scale(1, 1.18, 0.94);
    const accentRing = new THREE.Mesh(ringGeo, makeZoneMat(metalAccentMat));
    accentRing.position.x = sideSign * 0.142;
    accentRing.castShadow = true;
    registerPart(`accentRing${suffix}`, accentRing, 'anc');
    faceplateGroup.add(accentRing);

    const medallionGeo = trackGeo(new THREE.TorusGeometry(0.095, 0.005, 16, 64));
    medallionGeo.rotateY(Math.PI / 2);
    const medallion = new THREE.Mesh(medallionGeo, makeZoneMat(metalAccentMat));
    medallion.position.x = sideSign * 0.165;
    registerPart(`faceplate${suffix}`, medallion, 'anc');
    faceplateGroup.add(medallion);

    if (isRight) {
      const ancAnchor = new THREE.Object3D();
      ancAnchor.position.set(sideSign * 0.165, 0.07, 0.16);
      faceplateGroup.add(ancAnchor);
      anchorNodes.set('anchor_anc', ancAnchor);
    }

    cupGroup.add(faceplateGroup);
    explodableLayers.push({
      group: faceplateGroup,
      sideSign,
      baseX: 0,
      offsetX: 0.54,
    });

    // Layer 2: Internal PCB & Battery Module
    const pcbGroup = new THREE.Group();
    const pcbGeo = trackGeo(new THREE.CylinderGeometry(0.205, 0.205, 0.014, 64));
    pcbGeo.rotateZ(-sideSign * (Math.PI / 2));
    pcbGeo.scale(1, 1.16, 0.92);
    const pcbMesh = new THREE.Mesh(pcbGeo, makeZoneMat(pcbMat));
    pcbMesh.position.x = sideSign * 0.095;
    pcbMesh.castShadow = true;
    pcbGroup.add(pcbMesh);

    const shieldGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.09, 0.09));
    const shieldCan = new THREE.Mesh(shieldGeo, makeZoneMat(metalAccentMat));
    shieldCan.position.set(sideSign * 0.108, 0.085, 0.02);
    pcbGroup.add(shieldCan);

    const smdGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.016, 24));
    smdGeo.rotateZ(Math.PI / 2);
    const smd1 = new THREE.Mesh(smdGeo, makeZoneMat(copperCoilMat));
    smd1.position.set(sideSign * 0.108, 0.09, -0.07);
    pcbGroup.add(smd1);

    const battGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.145, 0.105));
    const battCell = new THREE.Mesh(battGeo, makeZoneMat(batteryMat));
    battCell.position.set(sideSign * 0.112, -0.055, 0.0);
    battCell.castShadow = true;
    pcbGroup.add(battCell);

    const ribbonGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.06, 0.036));
    const ribbon = new THREE.Mesh(ribbonGeo, makeZoneMat(copperCoilMat));
    ribbon.position.set(sideSign * 0.106, 0.025, -0.035);
    pcbGroup.add(ribbon);

    pcbGroup.traverse((child) => {
      if (child.isMesh) {
        registerPart(`pcb${suffix}`, child, 'battery');
      }
    });

    if (!isRight) {
      const batteryAnchor = new THREE.Object3D();
      batteryAnchor.position.set(sideSign * 0.115, -0.04, 0.02);
      pcbGroup.add(batteryAnchor);
      anchorNodes.set('anchor_battery', batteryAnchor);
    }

    cupGroup.add(pcbGroup);
    explodableLayers.push({
      group: pcbGroup,
      sideSign,
      baseX: 0,
      offsetX: 0.35,
    });

    // Layer 3: Detailed 40mm Acoustic Driver
    const driverGroup = new THREE.Group();
    const driverBaseX = sideSign * 0.035;
    driverGroup.position.x = driverBaseX;

    const conePts = [
      new THREE.Vector2(0.001, 0.038),
      new THREE.Vector2(0.055, 0.032),
      new THREE.Vector2(0.138, 0.002),
      new THREE.Vector2(0.162, 0.01),
      new THREE.Vector2(0.184, 0.0),
    ];
    const coneGeo = trackGeo(new THREE.LatheGeometry(conePts, 72));
    coneGeo.rotateZ(sideSign * (Math.PI / 2));
    const driverCone = new THREE.Mesh(coneGeo, makeZoneMat(berylliumMat));
    driverCone.castShadow = true;
    driverGroup.add(driverCone);

    const surroundGeo = trackGeo(new THREE.TorusGeometry(0.168, 0.018, 22, 72));
    surroundGeo.rotateY(Math.PI / 2);
    const surround = new THREE.Mesh(surroundGeo, makeZoneMat(elastomerMat));
    surround.position.x = -sideSign * 0.006;
    driverGroup.add(surround);

    const coilGeo = trackGeo(new THREE.TorusGeometry(0.078, 0.012, 18, 64));
    coilGeo.rotateY(Math.PI / 2);
    const voiceCoil = new THREE.Mesh(coilGeo, makeZoneMat(copperCoilMat));
    voiceCoil.position.x = -sideSign * 0.018;
    driverGroup.add(voiceCoil);

    const rearCoilGeo = trackGeo(new THREE.TorusGeometry(0.088, 0.01, 16, 64));
    rearCoilGeo.rotateY(Math.PI / 2);
    const rearCoil = new THREE.Mesh(rearCoilGeo, makeZoneMat(copperCoilMat));
    rearCoil.position.x = sideSign * 0.018;
    driverGroup.add(rearCoil);

    const frameGeo = trackGeo(new THREE.TorusGeometry(0.194, 0.015, 20, 72));
    frameGeo.rotateY(Math.PI / 2);
    const driverFrame = new THREE.Mesh(frameGeo, makeZoneMat(darkSteelMat));
    driverGroup.add(driverFrame);

    const magnetGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.09, 0.044, 48));
    magnetGeo.rotateZ(-sideSign * (Math.PI / 2));
    const magnetPot = new THREE.Mesh(magnetGeo, makeZoneMat(metalAccentMat));
    magnetPot.position.x = sideSign * 0.036;
    driverGroup.add(magnetPot);

    driverGroup.traverse((child) => {
      if (child.isMesh) {
        registerPart(`driver${suffix}`, child, 'driver');
      }
    });

    if (isRight) {
      const driverAnchor = new THREE.Object3D();
      driverAnchor.position.set(-sideSign * 0.015, 0.0, 0.0);
      driverGroup.add(driverAnchor);
      anchorNodes.set('anchor_driver', driverAnchor);
    }

    cupGroup.add(driverGroup);
    explodableLayers.push({
      group: driverGroup,
      sideSign,
      baseX: driverBaseX,
      offsetX: 0.17,
    });

    // Layer 4: Inner Acoustic Mesh Grille
    const grilleGroup = new THREE.Group();
    const grilleGeo = trackGeo(new THREE.CylinderGeometry(0.242, 0.242, 0.012, 72));
    grilleGeo.rotateZ(-sideSign * (Math.PI / 2));
    grilleGeo.scale(1, 1.18, 0.94);
    const innerGrille = new THREE.Mesh(grilleGeo, makeZoneMat(grilleMat));
    innerGrille.position.x = -sideSign * 0.044;
    innerGrille.receiveShadow = true;
    registerPart(`grille${suffix}`, innerGrille, 'driver');
    grilleGroup.add(innerGrille);

    const grilleRimGeo = trackGeo(new THREE.TorusGeometry(0.242, 0.01, 18, 72));
    grilleRimGeo.rotateY(Math.PI / 2);
    grilleRimGeo.scale(1, 1.18, 0.94);
    const grilleRim = new THREE.Mesh(grilleRimGeo, makeZoneMat(metalAccentMat));
    grilleRim.position.x = -sideSign * 0.046;
    registerPart(`grille${suffix}`, grilleRim, 'driver');
    grilleGroup.add(grilleRim);

    cupGroup.add(grilleGroup);
    explodableLayers.push({
      group: grilleGroup,
      sideSign,
      baseX: 0,
      offsetX: -0.16,
    });

    // Layer 5: Memory Foam Ear Cushion
    const cushionGroup = new THREE.Group();
    const cushionGeo = trackGeo(new THREE.TorusGeometry(0.278, 0.078, 36, 84));
    cushionGeo.rotateY(Math.PI / 2);
    cushionGeo.scale(0.86, 1.18, 0.94);
    const cushion = new THREE.Mesh(cushionGeo, makeZoneMat(cushionMat));
    cushion.position.x = -sideSign * 0.086;
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    registerPart(`cushion${suffix}`, cushion, 'ergonomics');
    cushionGroup.add(cushion);

    cupGroup.add(cushionGroup);
    explodableLayers.push({
      group: cushionGroup,
      sideSign,
      baseX: 0,
      offsetX: -0.34,
    });

    sideGroup.add(cupGroup);
    root.add(sideGroup);
  };

  buildSide(1);
  buildSide(-1);

  root.position.set(0, 0.16, 0);

  explodableLayers.forEach((layer) => {
    layer.group.traverse((c) => {
      if (c.isMesh) c.userData.isProceduralExplodeLayer = true;
    });
  });

  return {
    root,
    zoneParts,
    anchorNodes,
    clickableMeshes,
    setExplodeAmounts(leftAmount, rightAmount) {
      explodableLayers.forEach((layer) => {
        const amount = layer.sideSign < 0 ? leftAmount : rightAmount;
        layer.group.position.x =
          layer.baseX + layer.sideSign * layer.offsetX * amount;
      });
    },
    applyFinish(finish) {
      zoneParts.forEach((meshes, partId) => {
        meshes.forEach((mesh) => {
          const mat = mesh.material;
          if (partId.startsWith('housing') || partId === 'headbandArch') {
            mat.color.setHex(finish.bodyColor);
          } else if (partId.startsWith('faceplate')) {
            mat.color.setHex(finish.bodyColor);
          } else if (
            partId.startsWith('accentRing') ||
            partId.startsWith('collar') ||
            partId.startsWith('hinge') ||
            partId.startsWith('grille') ||
            partId === 'antennaInlay' ||
            partId === 'usbPort'
          ) {
            if (mat.metalness > 0.7) {
              mat.color.setHex(finish.metalAccent);
            }
          } else if (partId.startsWith('cushion') || partId === 'headbandPad') {
            mat.color.setHex(finish.cushionColor);
          }
        });
      });
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

// ============================================================================
// Interactive 3D Stage Controller (Strict Single-Active-State Logic)
// ============================================================================
export class AetherScene3D {
  constructor({
    onFinishChange,
    onPlaceHotspotAtPoint,
    onModelMeshesChanged,
    initialModelConfig,
  } = {}) {
    this.onFinishChange = onFinishChange;
    this.onPlaceHotspotAtPoint = onPlaceHotspotAtPoint;
    this.onModelMeshesChanged = onModelMeshesChanged;
    this.modelConfig = initialModelConfig
      ? { ...initialModelConfig }
      : {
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
        };

    this.stageEl = document.getElementById('stage-container');
    this.canvasMount = document.getElementById('canvas-mount');
    this.svgOverlay = document.getElementById('hud-overlay');
    this.hotspotLayer = document.getElementById('hotspot-layer');
    this.infoCard = document.getElementById('info-card');
    this.explodeBtn = document.getElementById('explode-view-btn');
    this.resetBtn = document.getElementById('reset-view-btn');
    this.autoRotateBtn = document.getElementById('auto-rotate-btn');
    this.zoomInBtn = document.getElementById('zoom-in-btn');
    this.zoomOutBtn = document.getElementById('zoom-out-btn');
    this.finishGroup = document.getElementById('finish-selector');
    this.fallbackEl = document.getElementById('webgl-fallback');
    this.interactionHint = document.getElementById('interaction-hint');

    // Strict Single-Active State & Per-Earcup / Universal Mesh Explode Targets
    this.activeHotspotId = null;
    this.hoveredHotspotId = null;
    this.currentFinishId = PRODUCT_CONFIG.finishes[0].id;
    this.autoRotateEnabled = false;
    this.manualExplode = Boolean(this.modelConfig.autoExplodeAll);
    this.autoExplodeAll = Boolean(this.modelConfig.autoExplodeAll);
    this.autoExplodeScale = this.modelConfig.autoExplodeScale ?? 0.55;
    this.explodeLeftCurrent = 0;
    this.explodeLeftTarget = 0;
    this.explodeRightCurrent = 0;
    this.explodeRightTarget = 0;
    this.placementMode = false;
    this.isProceduralModel = true;
    this.modelDefaultY = 0.16;
    this.modelVisualCenter = new THREE.Vector3(0, 1.18, 0);
    this.availableMeshNames = [];
    this.accentHex = '#7ec3ff';

    this.isCameraAnimating = false;
    this.isUserOrbiting = false;
    this.isStageVisible = true;
    this.isCoveredByFeatures = false;
    this.isLoopRunning = false;
    this.isDisposed = false;
    this.frameId = 0;

    this.stageWidth = 1;
    this.stageHeight = 1;
    this.mobileHotspotCenters = new Map();
    this.lastManualExplodeState = null;
    this.lastResetHighlightState = null;

    // Smooth parallax input (paused during active OrbitControls drag)
    this.parallaxTargetX = 0;
    this.parallaxTargetY = 0;
    this.parallaxCurrentX = 0;
    this.parallaxCurrentY = 0;
    this.parallaxScrollTarget = 0;
    this.parallaxScrollCurrent = 0;

    this.orbitalRingEl = null;
    this.orbitalInnerRingEl = null;
    this.connectorPathEl = null;
    this.connectorDotEl = null;
    this.connectorTargetRingEl = null;
    this.hotspotButtons = new Map();
    this.hotspotLayouts = new Map();

    this.init();
  }

  updateCachedStageMetrics() {
    if (!this.stageEl) return;
    const rect = this.stageEl.getBoundingClientRect();
    this.stageWidth = Math.max(1, Math.round(rect.width));
    this.stageHeight = Math.max(1, Math.round(rect.height));

    if (isMobileViewport() && this.hotspotButtons.size > 0) {
      this.hotspotButtons.forEach((btn, id) => {
        btn.style.transform = '';
        const btnRect = btn.getBoundingClientRect();
        this.mobileHotspotCenters.set(id, {
          bx: btnRect.left - rect.left + btnRect.width * 0.5,
          by: btnRect.top - rect.top + btnRect.height * 0.5,
        });
      });
    }
  }

  getStageSize() {
    return {
      width: this.stageWidth,
      height: this.stageHeight,
    };
  }

  init() {
    this.populateStaticCopy();
    this.buildFinishSwatches();
    this.buildHotspotUI();

    const isSoftwareGl = detectSoftwareWebGL();
    this.isSoftwareGl = isSoftwareGl;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: true,
      });
    } catch {
      this.showWebGLFallback();
      return;
    }

    if (!this.renderer || !this.renderer.getContext()) {
      this.showWebGLFallback();
      return;
    }

    this.updateCachedStageMetrics();
    const { width, height } = this.getStageSize();
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvasMount.appendChild(this.renderer.domElement);

    this.onContextLost = (e) => {
      e.preventDefault();
      this.pauseLoop();
    };
    this.onContextRestored = () => {
      if (this.isStageVisible && !this.isCoveredByFeatures && !document.hidden) {
        this.resumeLoop();
      }
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.onContextRestored
    );

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    const camCfg = PRODUCT_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(
      camCfg.fov,
      width / height,
      camCfg.near,
      camCfg.far
    );

    const initPos = isMobileViewport() ? camCfg.mobileDefaultPos : camCfg.defaultPos;
    const initTarget = isMobileViewport()
      ? camCfg.mobileDefaultTarget
      : camCfg.defaultTarget;
    this.camera.position.set(...initPos);
    _targetCamPos.set(...initPos);
    _targetLookAt.set(...initTarget);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initTarget);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = camCfg.minDistance;
    this.controls.maxDistance = camCfg.maxDistance;
    this.controls.minPolarAngle = camCfg.minPolarAngle;
    this.controls.maxPolarAngle = camCfg.maxPolarAngle;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.65;

    // Allow smooth page scrolling with standard mouse wheel while preserving pinch/Ctrl+wheel zoom
    this.onWheelCapture = (e) => {
      if (!e.ctrlKey && !e.metaKey) {
        e.stopImmediatePropagation();
      }
    };
    this.renderer.domElement.addEventListener('wheel', this.onWheelCapture, {
      capture: true,
      passive: true,
    });

    this.onControlsStart = () => {
      this.isUserOrbiting = true;
      this.isCameraAnimating = false;
      this.updateControlStates();
    };
    this.onControlsEnd = () => {
      this.isUserOrbiting = false;
    };
    this.controls.addEventListener('start', this.onControlsStart);
    this.controls.addEventListener('end', this.onControlsEnd);
    this.controls.addEventListener('change', () => {
      this.updateControlStates();
    });

    this.setupLighting(isSoftwareGl);
    this.setupStudioStage();
    this.setupProductModel();
    this.setupRaycasting();
    this.bindEvents();

    if (!isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock = new THREE.Clock();
    this.updateControlStates();
    this.startLoop();
  }

  populateStaticCopy() {
    this.explodeBtn.querySelector('.btn-label').textContent =
      PRODUCT_CONFIG.ui.explodeView;
    this.resetBtn.querySelector('.btn-label').textContent = PRODUCT_CONFIG.ui.resetView;
    this.autoRotateBtn.querySelector('.btn-label').textContent =
      PRODUCT_CONFIG.ui.autoRotate;
    this.interactionHint.textContent = PRODUCT_CONFIG.ui.interactionHint;
    document.getElementById('fallback-title').textContent =
      PRODUCT_CONFIG.ui.webglFallbackTitle;
    document.getElementById('fallback-body').textContent =
      PRODUCT_CONFIG.ui.webglFallbackBody;
  }

  setupLighting(isSoftwareGl) {
    const hemiLight = new THREE.HemisphereLight(0x8bb6ff, 0x0e1118, 0.85);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.4);
    keyLight.position.set(3.2, 5.2, 3.6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      const d = 2.4;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);
    this.keyLight = keyLight;
    this.keyLightBasePos = keyLight.position.clone();

    const rimLight = new THREE.DirectionalLight(0x9bc4ff, 2.15);
    rimLight.position.set(-3.4, 3.2, -3.5);
    this.scene.add(rimLight);
    this.rimLight = rimLight;
    this.rimLightBasePos = rimLight.position.clone();

    const warmRim = new THREE.DirectionalLight(0xffdcb8, 0.95);
    warmRim.position.set(2.8, 1.4, -3.0);
    this.scene.add(warmRim);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const topSoftbox = new THREE.RectAreaLight(0xffffff, 2.5, 3.4, 1.5);
      topSoftbox.position.set(0, 4.2, 1.2);
      topSoftbox.lookAt(0, 1.1, 0);
      this.scene.add(topSoftbox);

      const sideSoftbox = new THREE.RectAreaLight(0xa8c8ff, 1.9, 1.6, 2.8);
      sideSoftbox.position.set(-3.6, 1.8, 1.5);
      sideSoftbox.lookAt(0, 1.1, 0);
      this.scene.add(sideSoftbox);
    }
  }

  setupStudioStage() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.stageTextures = [];
    this.stageGeos = [];
    this.stageMats = [];

    const floorTex = createStudioFloorTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.stageTextures.push(floorTex, shadowTex);

    const shadowPlaneGeo = new THREE.PlaneGeometry(14, 14);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = new THREE.ShadowMaterial({
      color: 0x020408,
      opacity: 0.48,
    });
    const shadowPlaneMesh = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlaneMesh.position.y = 0;
    shadowPlaneMesh.renderOrder = 0;
    shadowPlaneMesh.receiveShadow = true;
    this.scene.add(shadowPlaneMesh);
    this.stageGeos.push(shadowPlaneGeo);
    this.stageMats.push(shadowPlaneMat);

    const floorRingGeo = new THREE.CircleGeometry(4.2, 72);
    floorRingGeo.rotateX(-Math.PI / 2);
    const floorRingMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const floorRingMesh = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRingMesh.position.y = 0.004;
    floorRingMesh.renderOrder = 1;
    this.scene.add(floorRingMesh);
    this.stageGeos.push(floorRingGeo);
    this.stageMats.push(floorRingMat);

    const contactGeo = new THREE.PlaneGeometry(2.8, 1.9);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.contactShadowMesh = new THREE.Mesh(contactGeo, contactMat);
    this.contactShadowMesh.position.y = 0.008;
    this.contactShadowMesh.renderOrder = 2;
    this.scene.add(this.contactShadowMesh);
    this.stageGeos.push(contactGeo);
    this.stageMats.push(contactMat);
  }

  setupProductModel() {
    this.modelFloatGroup = new THREE.Group();
    this.scene.add(this.modelFloatGroup);
    this.baseProductY = 0;

    if (this.modelConfig?.type === 'glb' && this.modelConfig?.url) {
      this.mountProceduralModel();
      this.loadCustomModel(this.modelConfig.url, { autoFit: false });
    } else if (PRODUCT_CONFIG.externalModelUrl) {
      this.mountProceduralModel();
      this.loadCustomModel(PRODUCT_CONFIG.externalModelUrl, { autoFit: false });
    } else {
      this.mountProceduralModel();
    }
  }

  mountProceduralModel() {
    if (this.productModel) {
      this.modelFloatGroup.remove(this.productModel.root);
      this.productModel.dispose();
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const initialFinish =
      PRODUCT_CONFIG.finishes.find((f) => f.id === this.currentFinishId) ||
      PRODUCT_CONFIG.finishes[0];

    this.isProceduralModel = true;
    this.modelDefaultY = 0.16;
    this.modelVisualCenter.set(0, 1.02, 0);

    const proc = buildProceduralHeadphones(maxAniso, initialFinish);
    this.indexModelMeshes(proc, { deduplicateNames: false });
    this.productModel = proc;
    this.modelFloatGroup.add(proc.root);
    this.applyModelTransform(this.modelConfig);
    this.refreshClickableMeshMappings();
    this.syncExplodeTarget();

    if (this.finishGroup) {
      this.finishGroup.style.display = '';
    }
  }

  indexModelMeshes(modelObj, { deduplicateNames = true } = {}) {
    const root = modelObj.root;
    root.updateMatrixWorld(true);
    _tempBox.setFromObject(root);
    const worldCenter = _tempBox.getCenter(new THREE.Vector3());

    const allMeshes = [];
    const seenNames = new Set();
    let autoCounter = 1;

    if (!modelObj.zoneParts) modelObj.zoneParts = new Map();
    if (!modelObj.anchorNodes) modelObj.anchorNodes = new Map();

    root.traverse((child) => {
      if (child.name && child.name.startsWith('anchor_')) {
        modelObj.anchorNodes.set(child.name, child);
      }
      if (!child.isMesh) return;

      if (deduplicateNames) {
        let baseName = (child.name || '').trim() || `Mesh_${String(autoCounter++).padStart(2, '0')}`;
        let finalName = baseName;
        let dupIdx = 2;
        while (seenNames.has(finalName)) {
          finalName = `${baseName}_${dupIdx++}`;
        }
        seenNames.add(finalName);
        child.name = finalName;
        modelObj.zoneParts.set(finalName, [child]);
      }

      if (!child.userData.restPosition) {
        child.userData.restPosition = child.position.clone();
      }
      child.userData.explodeCurrent = new THREE.Vector3(0, 0, 0);
      child.userData.explodeTarget = new THREE.Vector3(0, 0, 0);

      // Compute outward radial direction relative to model center in child's parent space
      if (child.geometry) {
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        child.geometry.boundingBox.getCenter(_tempVecA);
        _tempVecA.applyMatrix4(child.matrixWorld);
        if (child.parent) {
          child.parent.worldToLocal(_tempVecA);
          _tempVecB.copy(worldCenter);
          child.parent.worldToLocal(_tempVecB);
          _tempVecA.sub(_tempVecB);
        } else {
          _tempVecA.sub(worldCenter);
        }
        if (_tempVecA.lengthSq() < 1e-5) {
          const a = allMeshes.length * 1.618;
          _tempVecA.set(Math.cos(a), 0.35, Math.sin(a));
        }
        child.userData.radialDir = _tempVecA.normalize().clone();
      } else {
        child.userData.radialDir = new THREE.Vector3(0, 1, 0);
      }

      allMeshes.push(child);
    });

    modelObj.allMeshes = allMeshes;
    this.availableMeshNames = Array.from(modelObj.zoneParts.keys());
    this.onModelMeshesChanged?.(this.availableMeshNames);
  }

  refreshClickableMeshMappings() {
    if (!this.productModel) return;
    const clickableMeshes = [];
    this.productModel.zoneParts.forEach((meshes, partId) => {
      const matchingSpot = PRODUCT_CONFIG.hotspots.find((h) =>
        Array.isArray(h.targetPartIds) && h.targetPartIds.includes(partId)
      );
      meshes.forEach((mesh) => {
        mesh.userData.hotspotId = matchingSpot ? matchingSpot.id : null;
        if (matchingSpot) clickableMeshes.push(mesh);
      });
    });
    this.productModel.clickableMeshes = clickableMeshes;
  }

  getModelMeshNames() {
    return [...this.availableMeshNames];
  }

  applyModelTransform(cfg = {}) {
    if (cfg) {
      this.modelConfig = { ...this.modelConfig, ...cfg };
    }
    this.autoExplodeAll = Boolean(this.modelConfig.autoExplodeAll);
    this.autoExplodeScale = Number(this.modelConfig.autoExplodeScale ?? 0.55);
    if (this.autoExplodeAll !== this.manualExplode && this.modelConfig.autoExplodeAll !== undefined) {
      this.manualExplode = this.autoExplodeAll;
    }

    if (!this.productModel?.root) return;
    const root = this.productModel.root;
    const scale = Math.max(0.05, Number(this.modelConfig.scale ?? 1));
    root.scale.setScalar(scale);
    root.position.set(
      Number(this.modelConfig.posX ?? 0),
      this.modelDefaultY + Number(this.modelConfig.posY ?? 0),
      Number(this.modelConfig.posZ ?? 0)
    );
    const deg2rad = Math.PI / 180;
    root.rotation.set(
      Number(this.modelConfig.rotX ?? 0) * deg2rad,
      Number(this.modelConfig.rotY ?? 0) * deg2rad,
      Number(this.modelConfig.rotZ ?? 0) * deg2rad
    );
    this.syncExplodeTarget();
  }

  restoreProceduralModel() {
    this.modelConfig = {
      ...this.modelConfig,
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
    };
    this.activeHotspotId = null;
    this.hoveredHotspotId = null;
    this.infoCard?.classList.remove('is-visible');
    this.mountProceduralModel();
    this.resetView();
  }

  loadCustomModel(url, { autoFit = true, onLoaded } = {}) {
    if (!url) return;
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (this.isDisposed) return;
        const glbRoot = gltf.scene;
        const zoneParts = new Map();
        const anchorNodes = new Map();

        glbRoot.updateMatrixWorld(true);
        _tempBox.setFromObject(glbRoot);
        const size = _tempBox.getSize(new THREE.Vector3());
        const center = _tempBox.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);

        // Center inner geometry at local XZ=0, bottom resting near y=0
        const wrapper = new THREE.Group();
        wrapper.name = 'CustomModelRoot';
        const normScale = autoFit ? 2.1 / maxDim : 1;
        glbRoot.position.set(
          -center.x * (autoFit ? normScale : 1),
          -_tempBox.min.y * (autoFit ? normScale : 1),
          -center.z * (autoFit ? normScale : 1)
        );
        if (autoFit) {
          glbRoot.scale.setScalar(normScale);
        }
        wrapper.add(glbRoot);

        wrapper.traverse((child) => {
          if (!child.isMesh) return;
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material = child.material.map((m) => {
                const cloned = m.clone();
                cloned.userData.baseEmissive = cloned.emissive
                  ? cloned.emissive.clone()
                  : new THREE.Color(0x000000);
                cloned.userData.baseEmissiveIntensity = cloned.emissiveIntensity ?? 0;
                return cloned;
              });
            } else {
              child.material = child.material.clone();
              child.material.userData.baseEmissive = child.material.emissive
                ? child.material.emissive.clone()
                : new THREE.Color(0x000000);
              child.material.userData.baseEmissiveIntensity =
                child.material.emissiveIntensity ?? 0;
            }
          }
        });

        if (this.productModel) {
          this.modelFloatGroup.remove(this.productModel.root);
          this.productModel.dispose();
        }

        this.isProceduralModel = false;
        this.modelDefaultY = 0.08;

        const customModelObj = {
          root: wrapper,
          zoneParts,
          anchorNodes,
          clickableMeshes: [],
          setExplodeAmounts() {},
          applyFinish() {},
          dispose() {
            wrapper.traverse((c) => {
              if (c.isMesh) {
                c.geometry?.dispose();
                if (Array.isArray(c.material)) {
                  c.material.forEach((m) => m.dispose());
                } else {
                  c.material?.dispose();
                }
              }
            });
          },
        };

        this.indexModelMeshes(customModelObj, { deduplicateNames: true });
        wrapper.updateMatrixWorld(true);
        _tempBox.setFromObject(wrapper);
        const localCtr = _tempBox.getCenter(new THREE.Vector3());
        this.modelVisualCenter.copy(localCtr);

        if (autoFit) {
          this.modelConfig = {
            ...this.modelConfig,
            type: 'glb',
            scale: 1,
            posX: 0,
            posY: 0,
            posZ: 0,
            rotX: 0,
            rotY: 0,
            rotZ: 0,
          };
        }

        this.productModel = customModelObj;
        this.modelFloatGroup.add(wrapper);
        this.applyModelTransform(this.modelConfig);
        this.refreshClickableMeshMappings();
        this.syncExplodeTarget();

        if (this.finishGroup) {
          this.finishGroup.style.display = 'none';
        }

        onLoaded?.({ meshNames: this.availableMeshNames, modelConfig: this.modelConfig });
      },
      undefined,
      (err) => {
        console.error('Failed to load custom GLB/GLTF model:', err);
      }
    );
  }

  setupRaycasting() {
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    const dom = this.renderer.domElement;

    this.onPointerDown = (e) => {
      this.pointerDownPos.x = e.clientX;
      this.pointerDownPos.y = e.clientY;
    };

    this.onPointerUp = (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);

      if (this.placementMode && this.productModel?.allMeshes?.length) {
        const allHits = this.raycaster.intersectObjects(
          this.productModel.allMeshes,
          false
        );
        if (allHits.length > 0) {
          const hit = allHits[0];
          const localPt = hit.point.clone();
          this.productModel.root.worldToLocal(localPt);
          const camState = this.getCameraState();
          this.onPlaceHotspotAtPoint?.({
            anchor: [
              Number(localPt.x.toFixed(3)),
              Number(localPt.y.toFixed(3)),
              Number(localPt.z.toFixed(3)),
            ],
            hitMeshName: hit.object.name || '',
            cameraPos: camState.cameraPos,
            cameraTarget: camState.cameraTarget,
          });
          return;
        }
      }

      const hits = this.raycaster.intersectObjects(
        this.productModel.clickableMeshes || [],
        false
      );

      if (hits.length > 0) {
        const hotspotId = hits[0].object.userData.hotspotId;
        if (hotspotId) {
          if (this.activeHotspotId === hotspotId) {
            this.resetView();
          } else {
            this.selectHotspot(hotspotId);
          }
        }
      }
    };

    let lastHoverCheck = 0;
    this.onCanvasPointerMove = (e) => {
      if (this.placementMode) {
        dom.style.cursor = 'crosshair';
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(
        this.productModel.clickableMeshes || [],
        false
      );
      dom.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointermove', this.onCanvasPointerMove);
  }

  setPlacementMode(enabled) {
    this.placementMode = Boolean(enabled);
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = this.placementMode ? 'crosshair' : 'grab';
    }
  }

  getCameraState() {
    if (!this.camera || !this.controls) {
      return {
        cameraPos: [...PRODUCT_CONFIG.camera.defaultPos],
        cameraTarget: [...PRODUCT_CONFIG.camera.defaultTarget],
      };
    }
    return {
      cameraPos: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      cameraTarget: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
    };
  }

  setAccentColor(hexColor) {
    this.accentHex = hexColor || '#7ec3ff';
    _highlightColor.set(this.accentHex);
    const stop1 = this.svgOverlay?.querySelector('#connector-grad stop');
    if (stop1) {
      stop1.setAttribute('stop-color', this.accentHex);
    }
  }

  rebuildHotspots() {
    this.hotspotButtons.clear();
    this.hotspotLayouts.clear();
    this.buildHotspotUI();
    this.setAccentColor(this.accentHex);
    this.refreshClickableMeshMappings();
    this.updateCachedStageMetrics();

    if (this.activeHotspotId) {
      const activeSpot = PRODUCT_CONFIG.hotspots.find(
        (h) => h.id === this.activeHotspotId
      );
      if (activeSpot) {
        this.renderInfoCard(activeSpot);
      } else {
        this.activeHotspotId = null;
        this.infoCard?.classList.remove('is-visible');
        this.stageEl?.classList.remove('has-active-hotspot');
      }
    }

    this.syncHotspotStates();
    this.syncExplodeTarget();
  }

  buildFinishSwatches() {
    this.finishGroup.innerHTML = '';
    PRODUCT_CONFIG.finishes.forEach((finish) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'finish-swatch';
      btn.dataset.finishId = finish.id;
      btn.setAttribute('aria-label', `${PRODUCT_CONFIG.ui.finishLabel}: ${finish.label}`);
      btn.setAttribute('title', finish.label);
      btn.setAttribute('aria-pressed', String(finish.id === this.currentFinishId));
      if (finish.id === this.currentFinishId) btn.classList.add('is-active');

      const dot = document.createElement('span');
      dot.className = 'finish-swatch-dot';
      dot.style.backgroundColor = finish.swatch;
      btn.appendChild(dot);

      btn.addEventListener('click', () => this.setFinish(finish.id));
      this.finishGroup.appendChild(btn);
    });
  }

  setFinish(finishId, { notify = true } = {}) {
    const finish = PRODUCT_CONFIG.finishes.find((f) => f.id === finishId);
    if (!finish || !this.productModel) return;
    this.currentFinishId = finishId;
    this.productModel.applyFinish(finish);

    this.finishGroup.querySelectorAll('.finish-swatch').forEach((btn) => {
      const active = btn.dataset.finishId === finishId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (notify && this.onFinishChange) {
      this.onFinishChange(finishId);
    }
  }

  buildHotspotUI() {
    const svgNS = 'http://www.w3.org/2000/svg';
    this.svgOverlay.innerHTML = '';

    const defs = document.createElementNS(svgNS, 'defs');
    const grad = document.createElementNS(svgNS, 'linearGradient');
    grad.setAttribute('id', 'connector-grad');
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '100%');
    const stop1 = document.createElementNS(svgNS, 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', '#7ec3ff');
    stop1.setAttribute('stop-opacity', '0.95');
    const stop2 = document.createElementNS(svgNS, 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', '#e4ecf7');
    stop2.setAttribute('stop-opacity', '0.45');
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    this.svgOverlay.appendChild(defs);

    this.orbitalRingEl = document.createElementNS(svgNS, 'circle');
    this.orbitalRingEl.setAttribute('class', 'orbital-hud-ring');
    this.svgOverlay.appendChild(this.orbitalRingEl);

    this.orbitalInnerRingEl = document.createElementNS(svgNS, 'circle');
    this.orbitalInnerRingEl.setAttribute('class', 'orbital-hud-ring-inner');
    this.svgOverlay.appendChild(this.orbitalInnerRingEl);

    this.connectorPathEl = document.createElementNS(svgNS, 'path');
    this.connectorPathEl.setAttribute('class', 'hotspot-connector-line');
    this.svgOverlay.appendChild(this.connectorPathEl);

    this.connectorTargetRingEl = document.createElementNS(svgNS, 'circle');
    this.connectorTargetRingEl.setAttribute('class', 'hotspot-target-ring');
    this.connectorTargetRingEl.setAttribute('r', '7');
    this.svgOverlay.appendChild(this.connectorTargetRingEl);

    this.connectorDotEl = document.createElementNS(svgNS, 'circle');
    this.connectorDotEl.setAttribute('class', 'hotspot-target-dot');
    this.connectorDotEl.setAttribute('r', '3.2');
    this.svgOverlay.appendChild(this.connectorDotEl);

    this.hotspotLayer.innerHTML = '';
    PRODUCT_CONFIG.hotspots.forEach((spot) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotspot-node';
      btn.dataset.hotspotId = spot.id;
      btn.setAttribute('aria-label', `${spot.title}: ${spot.specBadge}`);
      btn.setAttribute('aria-pressed', 'false');

      btn.innerHTML = `
        <span class="hotspot-ring" aria-hidden="true"></span>
        <span class="hotspot-index">${spot.index}</span>
        <span class="hotspot-label">${spot.shortLabel}</span>
      `;

      btn.addEventListener('click', () => {
        if (this.activeHotspotId === spot.id) {
          this.resetView();
        } else {
          this.selectHotspot(spot.id);
        }
      });

      btn.addEventListener('mouseenter', () => {
        this.hoveredHotspotId = spot.id;
        this.syncHotspotStates();
      });

      btn.addEventListener('mouseleave', () => {
        if (this.hoveredHotspotId === spot.id) {
          this.hoveredHotspotId = null;
          this.syncHotspotStates();
        }
      });

      btn.addEventListener('focus', () => {
        this.hoveredHotspotId = spot.id;
        this.syncHotspotStates();
      });

      btn.addEventListener('blur', () => {
        if (this.hoveredHotspotId === spot.id) {
          this.hoveredHotspotId = null;
          this.syncHotspotStates();
        }
      });

      this.hotspotLayer.appendChild(btn);
      this.hotspotButtons.set(spot.id, btn);
    });
  }

  bindEvents() {
    this.explodeBtn.addEventListener('click', () => this.toggleExplode());
    this.resetBtn.addEventListener('click', () => this.resetView());

    this.zoomInBtn?.addEventListener('click', () => this.nudgeZoom(0.82));
    this.zoomOutBtn?.addEventListener('click', () => this.nudgeZoom(1.22));

    this.autoRotateBtn.addEventListener('click', () => {
      if (this.isSoftwareGl) return;
      this.autoRotateEnabled = !this.autoRotateEnabled;
      this.controls.autoRotate = this.autoRotateEnabled && !this.activeHotspotId;
      this.autoRotateBtn.classList.toggle('is-active', this.autoRotateEnabled);
      this.autoRotateBtn.setAttribute('aria-pressed', String(this.autoRotateEnabled));
    });

    document.getElementById('card-close-btn').addEventListener('click', () => {
      this.resetView();
    });
    document.getElementById('card-reset-btn').addEventListener('click', () => {
      this.resetView();
    });
    document.getElementById('card-prev-btn').addEventListener('click', () => {
      this.stepHotspot(-1);
    });
    document.getElementById('card-next-btn').addEventListener('click', () => {
      this.stepHotspot(1);
    });

    this.handleStageResize = () => {
      if (!this.renderer || !this.camera) return;
      this.updateCachedStageMetrics();
      const { width, height } = this.getStageSize();
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(
        this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      if (!this.activeHotspotId && !this.isCameraAnimating) {
        this.applyDefaultTargetForViewport();
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleStageResize());
      this.resizeObserver.observe(this.stageEl);
    }
    window.addEventListener('resize', this.handleStageResize);

    this.setScrollRoot(
      document.getElementById('workbench-shell')?.classList.contains('is-split-active')
        ? document.getElementById('site-viewport')
        : null
    );

    this.onVisibilityChange = () => {
      if (document.hidden) {
        this.pauseLoop();
      } else if (this.isStageVisible && !this.isCoveredByFeatures) {
        this.resumeLoop();
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.onKeyDown = (e) => {
      if (e.key === 'Escape' && (this.activeHotspotId || this.manualExplode)) {
        this.resetView();
      } else if (e.key === 'ArrowRight' && this.activeHotspotId) {
        this.stepHotspot(1);
      } else if (e.key === 'ArrowLeft' && this.activeHotspotId) {
        this.stepHotspot(-1);
      }
    };
    window.addEventListener('keydown', this.onKeyDown);

    this.onPageHide = () => this.dispose();
    window.addEventListener('pagehide', this.onPageHide);
  }

  setScrollRoot(rootEl = null) {
    this.stageVisibilityObserver?.disconnect();
    this.featuresCoverObserver?.disconnect();
    if (typeof IntersectionObserver === 'undefined') return;

    const stageTarget = document.getElementById('tour-stage') || this.stageEl;
    if (stageTarget) {
      this.stageVisibilityObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const visible = entry.isIntersecting;
          if (visible === this.isStageVisible) return;
          this.isStageVisible = visible;
          if (visible && !this.isCoveredByFeatures) {
            this.resumeLoop();
          } else {
            this.pauseLoop();
          }
        },
        { root: rootEl, rootMargin: '24px 0px', threshold: 0 }
      );
      this.stageVisibilityObserver.observe(stageTarget);
    }

    const featuresSection = document.getElementById('features');
    if (featuresSection) {
      this.featuresCoverObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const rootTop = rootEl ? rootEl.getBoundingClientRect().top : 0;
          const covered =
            entry.isIntersecting || entry.boundingClientRect.top <= rootTop + 4;
          if (covered === this.isCoveredByFeatures) return;
          this.isCoveredByFeatures = covered;
          if (covered) {
            this.pauseLoop();
          } else if (this.isStageVisible && !document.hidden) {
            this.resumeLoop();
          }
        },
        { root: rootEl, rootMargin: '0px 0px -98% 0px', threshold: 0 }
      );
      this.featuresCoverObserver.observe(featuresSection);
    }
  }

  nudgeZoom(factor) {
    if (!this.camera || !this.controls) return;
    const camCfg = PRODUCT_CONFIG.camera;
    _targetLookAt.copy(this.controls.target);
    _camOffset.copy(this.camera.position).sub(_targetLookAt);
    const currentDist = _camOffset.length();
    const nextDist = THREE.MathUtils.clamp(
      currentDist * factor,
      camCfg.minDistance,
      camCfg.maxDistance
    );
    _camOffset.setLength(nextDist);
    _targetCamPos.copy(_targetLookAt).add(_camOffset);

    if (isReducedMotion()) {
      this.camera.position.copy(_targetCamPos);
      this.isCameraAnimating = false;
    } else {
      this.isCameraAnimating = true;
    }
    this.updateControlStates();
  }

  setParallaxOffset(nx, ny, scrollProgress = 0) {
    this.parallaxTargetX = THREE.MathUtils.clamp(nx, -1, 1);
    this.parallaxTargetY = THREE.MathUtils.clamp(ny, -1, 1);
    this.parallaxScrollTarget = THREE.MathUtils.clamp(scrollProgress, 0, 1.5);
  }

  applyDefaultTargetForViewport() {
    const camCfg = PRODUCT_CONFIG.camera;
    const defPos = isMobileViewport() ? camCfg.mobileDefaultPos : camCfg.defaultPos;
    const defTgt = isMobileViewport()
      ? camCfg.mobileDefaultTarget
      : camCfg.defaultTarget;
    _targetCamPos.set(...defPos);
    _targetLookAt.set(...defTgt);
  }

  syncExplodeTarget() {
    let leftTarget = 0;
    let rightTarget = 0;

    const activeSpot = this.activeHotspotId
      ? PRODUCT_CONFIG.hotspots.find((h) => h.id === this.activeHotspotId)
      : null;

    const off = activeSpot?.explodeOffset || { x: 0, y: 0, z: 0 };
    const hasCustomOffset =
      Math.abs(Number(off.x) || 0) > 0.001 ||
      Math.abs(Number(off.y) || 0) > 0.001 ||
      Math.abs(Number(off.z) || 0) > 0.001;

    if (this.isProceduralModel && !this.autoExplodeAll && !hasCustomOffset) {
      if (this.manualExplode) {
        leftTarget = 1;
        rightTarget = 1;
      } else if (activeSpot?.explodeOnFocus) {
        if (activeSpot.targetSide === 'left') {
          leftTarget = 1;
        } else if (activeSpot.targetSide === 'right') {
          rightTarget = 1;
        } else {
          leftTarget = 1;
          rightTarget = 1;
        }
      }
    }

    this.explodeLeftTarget = leftTarget;
    this.explodeRightTarget = rightTarget;

    // Universal per-mesh explode targets (works on any uploaded .glb or custom XYZ hotspot offset)
    if (this.productModel?.allMeshes) {
      const targetNames = new Set(activeSpot?.targetPartIds || []);
      const globalAuto = this.autoExplodeAll || (!this.isProceduralModel && this.manualExplode);

      this.productModel.allMeshes.forEach((mesh) => {
        const t = mesh.userData.explodeTarget;
        if (!t) return;
        if (globalAuto) {
          const dir = mesh.userData.radialDir || _tempVecA.set(0, 1, 0);
          t.copy(dir).multiplyScalar(this.autoExplodeScale || 0.55);
        } else if (activeSpot && targetNames.has(mesh.name)) {
          if (hasCustomOffset) {
            t.set(Number(off.x) || 0, Number(off.y) || 0, Number(off.z) || 0);
          } else if (!this.isProceduralModel && activeSpot.explodeOnFocus) {
            const dir = mesh.userData.radialDir || _tempVecA.set(0, 1, 0);
            t.copy(dir).multiplyScalar(0.45);
          } else {
            t.set(0, 0, 0);
          }
        } else {
          t.set(0, 0, 0);
        }
      });
    }

    if (isReducedMotion()) {
      this.explodeLeftCurrent = leftTarget;
      this.explodeRightCurrent = rightTarget;
      this.productModel?.setExplodeAmounts(
        this.explodeLeftCurrent,
        this.explodeRightCurrent
      );
      this.productModel?.allMeshes?.forEach((mesh) => {
        if (mesh.userData.isProceduralExplodeLayer && !this.autoExplodeAll && !hasCustomOffset) {
          return;
        }
        if (mesh.userData.restPosition && mesh.userData.explodeTarget) {
          mesh.userData.explodeCurrent.copy(mesh.userData.explodeTarget);
          mesh.position.copy(mesh.userData.restPosition).add(mesh.userData.explodeCurrent);
        }
      });
    }
    this.updateControlStates();
  }

  toggleExplode() {
    this.manualExplode = !this.manualExplode;
    if (!this.isProceduralModel) {
      this.autoExplodeAll = this.manualExplode;
    } else if (!this.manualExplode) {
      this.autoExplodeAll = false;
    }
    this.syncExplodeTarget();
  }

  stepHotspot(dir) {
    const list = PRODUCT_CONFIG.hotspots;
    if (!list.length) return;
    const currentIdx = list.findIndex((h) => h.id === this.activeHotspotId);
    const nextIdx =
      currentIdx === -1 ? 0 : (currentIdx + dir + list.length) % list.length;
    this.selectHotspot(list[nextIdx].id);
  }

  // Strict single-active-state transition:
  // Replaces any previous active hotspot, clears hover artifact,
  // expands ONLY the earcup specified by spot.targetSide (reassembling the other side),
  // and cleanly animates camera + card + highlights.
  selectHotspot(hotspotId) {
    const spot = PRODUCT_CONFIG.hotspots.find((h) => h.id === hotspotId);
    if (!spot) return;

    this.manualExplode = false;
    this.activeHotspotId = hotspotId;
    this.hoveredHotspotId = null;
    this.controls.autoRotate = false;

    this.syncExplodeTarget();

    _targetCamPos.set(...spot.cameraPos);
    _targetLookAt.set(...spot.cameraTarget);
    if (isMobileViewport()) {
      _targetCamPos.multiplyScalar(1.22);
      _targetLookAt.y -= 0.16;
    }

    if (isReducedMotion()) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetLookAt);
      this.isCameraAnimating = false;
    } else {
      this.isCameraAnimating = true;
    }

    this.renderInfoCard(spot);
    this.stageEl.classList.add('has-active-hotspot');
    this.syncHotspotStates();
    this.updateControlStates();
  }

  // Clean exit from any inspection or exploded state
  resetView() {
    this.activeHotspotId = null;
    this.hoveredHotspotId = null;
    this.manualExplode = false;
    this.syncExplodeTarget();
    this.applyDefaultTargetForViewport();

    if (isReducedMotion()) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetLookAt);
      this.isCameraAnimating = false;
    } else {
      this.isCameraAnimating = true;
    }

    this.controls.autoRotate = this.autoRotateEnabled && !this.isSoftwareGl;
    this.stageEl.classList.remove('has-active-hotspot');
    this.infoCard.classList.remove('is-visible');
    this.infoCard.setAttribute('aria-hidden', 'true');
    this.syncHotspotStates();
    this.updateControlStates();
  }

  renderInfoCard(spot) {
    document.getElementById('card-index').textContent = spot.index;
    document.getElementById('card-title').textContent = spot.title;
    document.getElementById('card-spec').textContent = spot.specBadge;
    document.getElementById('card-desc').textContent = spot.description;
    document.getElementById('card-reset-label').textContent =
      PRODUCT_CONFIG.ui.resetView;

    this.infoCard.classList.add('is-visible');
    this.infoCard.setAttribute('aria-hidden', 'false');
  }

  syncHotspotStates() {
    this.hotspotButtons.forEach((btn, id) => {
      const isActive = id === this.activeHotspotId;
      const isHovered = id === this.hoveredHotspotId && !isActive;
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-hovered', isHovered);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  updateControlStates() {
    if (this.lastManualExplodeState !== this.manualExplode) {
      this.lastManualExplodeState = this.manualExplode;
      this.explodeBtn.classList.toggle('is-active', this.manualExplode);
      this.explodeBtn.setAttribute('aria-pressed', String(this.manualExplode));
    }

    if (!this.camera || !this.controls) return;
    const camCfg = PRODUCT_CONFIG.camera;
    const defPos = isMobileViewport() ? camCfg.mobileDefaultPos : camCfg.defaultPos;
    const dist = this.camera.position.distanceTo(
      _projVec.set(defPos[0], defPos[1], defPos[2])
    );
    const hasActiveExplode =
      this.manualExplode ||
      this.explodeLeftTarget > 0.5 ||
      this.explodeRightTarget > 0.5;
    const showReset =
      Boolean(this.activeHotspotId) || hasActiveExplode || dist > 0.25;
    if (this.lastResetHighlightState !== showReset) {
      this.lastResetHighlightState = showReset;
      this.resetBtn.classList.toggle('is-highlighted', showReset);
    }
  }

  updateOrbitalHUD() {
    if (!this.productModel || !this.camera) return;
    const { width: w, height: h } = this.getStageSize();
    const mobile = isMobileViewport();

    _centerWorld
      .copy(this.modelVisualCenter)
      .applyMatrix4(this.productModel.root.matrixWorld);
    _projVec.copy(_centerWorld).project(this.camera);
    const cx = ((_projVec.x + 1) * 0.5) * w;
    const cy = ((-_projVec.y + 1) * 0.5) * h;

    const ringRadius = mobile
      ? Math.min(w * 0.38, h * 0.24)
      : Math.min(w * 0.29, h * 0.36, 330);

    const ringDepthX = mobile ? 0 : -this.parallaxCurrentX * 15;
    const ringDepthY = mobile
      ? -this.parallaxScrollCurrent * 12
      : -this.parallaxCurrentY * 11 - this.parallaxScrollCurrent * 22;
    const innerDepthX = mobile ? 0 : -this.parallaxCurrentX * 24;
    const innerDepthY = mobile
      ? -this.parallaxScrollCurrent * 18
      : -this.parallaxCurrentY * 16 - this.parallaxScrollCurrent * 30;

    if (this.orbitalRingEl && this.orbitalInnerRingEl) {
      if (mobile) {
        this.orbitalRingEl.style.opacity = '0.25';
        this.orbitalInnerRingEl.style.opacity = '0';
        this.orbitalRingEl.setAttribute('cx', (w * 0.5).toFixed(1));
        this.orbitalRingEl.setAttribute('cy', (h * 0.42).toFixed(1));
        this.orbitalRingEl.setAttribute('r', ringRadius.toFixed(1));
      } else {
        this.orbitalRingEl.style.opacity = '1';
        this.orbitalInnerRingEl.style.opacity = '1';
        this.orbitalRingEl.setAttribute('cx', (cx + ringDepthX).toFixed(1));
        this.orbitalRingEl.setAttribute('cy', (cy + ringDepthY).toFixed(1));
        this.orbitalRingEl.setAttribute('r', ringRadius.toFixed(1));
        this.orbitalInnerRingEl.setAttribute('cx', (cx + innerDepthX).toFixed(1));
        this.orbitalInnerRingEl.setAttribute('cy', (cy + innerDepthY).toFixed(1));
        this.orbitalInnerRingEl.setAttribute('r', (ringRadius * 0.72).toFixed(1));
      }
    }

    const entries = PRODUCT_CONFIG.hotspots.map((spot) => {
      const anchorNode =
        spot.anchorNodeName &&
        this.productModel.anchorNodes?.get(spot.anchorNodeName);

      if (anchorNode) {
        anchorNode.getWorldPosition(_anchorWorld);
      } else {
        _anchorWorld
          .set(spot.anchor[0], spot.anchor[1], spot.anchor[2])
          .applyMatrix4(this.productModel.root.matrixWorld);
      }

      _projVec.copy(_anchorWorld).project(this.camera);
      const ax = ((_projVec.x + 1) * 0.5) * w;
      const ay = ((-_projVec.y + 1) * 0.5) * h;
      const rawAngle = Math.atan2(ay - cy, ax - cx);
      return {
        spot,
        ax,
        ay,
        angle: rawAngle,
        inFront: _projVec.z < 1,
      };
    });

    if (!mobile) {
      entries.sort((a, b) => a.angle - b.angle);
      const minGap = (Math.PI * 2) / (entries.length + 1.15);
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < entries.length; i++) {
          const curr = entries[i];
          const next = entries[(i + 1) % entries.length];
          let diff = next.angle - curr.angle;
          if (i === entries.length - 1) diff += Math.PI * 2;
          if (diff < minGap) {
            const push = (minGap - diff) * 0.5;
            curr.angle -= push;
            next.angle += push;
          }
        }
      }
    }

    const marginX = 68;
    const marginTop = 136;
    const marginBottom = this.activeHotspotId ? 175 : 74;

    entries.forEach((entry) => {
      const btn = this.hotspotButtons.get(entry.spot.id);
      if (!btn) return;

      let bx;
      let by;

      if (mobile) {
        const cached = this.mobileHotspotCenters.get(entry.spot.id);
        bx = cached ? cached.bx : w * 0.5;
        by = cached ? cached.by : h - 40;
      } else {
        bx = cx + Math.cos(entry.angle) * ringRadius;
        by = cy + Math.sin(entry.angle) * ringRadius;

        bx = THREE.MathUtils.clamp(bx, marginX, w - marginX);
        by = THREE.MathUtils.clamp(by, marginTop, h - marginBottom);

        btn.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }

      this.hotspotLayouts.set(entry.spot.id, {
        btnX: bx,
        btnY: by,
        anchorX: entry.ax,
        anchorY: entry.ay,
        inFront: entry.inFront,
      });
    });

    const targetId = this.hoveredHotspotId || this.activeHotspotId;
    const layout = targetId ? this.hotspotLayouts.get(targetId) : null;

    if (layout && layout.inFront) {
      const { btnX, btnY, anchorX, anchorY } = layout;
      const midX = THREE.MathUtils.lerp(btnX, anchorX, 0.45);
      const midY = mobile ? THREE.MathUtils.lerp(btnY, anchorY, 0.55) : btnY;
      const d = `M ${btnX.toFixed(1)} ${btnY.toFixed(1)} L ${midX.toFixed(1)} ${midY.toFixed(1)} L ${anchorX.toFixed(1)} ${anchorY.toFixed(1)}`;

      this.connectorPathEl.setAttribute('d', d);
      this.connectorPathEl.classList.add('is-visible');

      this.connectorDotEl.setAttribute('cx', anchorX.toFixed(1));
      this.connectorDotEl.setAttribute('cy', anchorY.toFixed(1));
      this.connectorDotEl.classList.add('is-visible');

      this.connectorTargetRingEl.setAttribute('cx', anchorX.toFixed(1));
      this.connectorTargetRingEl.setAttribute('cy', anchorY.toFixed(1));
      this.connectorTargetRingEl.classList.add('is-visible');
    } else {
      this.connectorPathEl.classList.remove('is-visible');
      this.connectorDotEl.classList.remove('is-visible');
      this.connectorTargetRingEl.classList.remove('is-visible');
    }
  }

  updateZoneHighlights(delta) {
    if (!this.productModel) return;
    const highlightId = this.hoveredHotspotId || this.activeHotspotId;
    const activeSpot = highlightId
      ? PRODUCT_CONFIG.hotspots.find((h) => h.id === highlightId)
      : null;

    const highlightedSet = new Set(activeSpot ? activeSpot.targetPartIds : []);
    const speed = Math.min(1, delta * 9);

    this.productModel.zoneParts.forEach((meshes, partId) => {
      const isHighlighted = highlightedSet.has(partId);
      meshes.forEach((mesh) => {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((mat) => {
          if (!mat || !mat.emissive) return;

          const baseIntensity = mat.userData.baseEmissiveIntensity ?? 0;
          const targetIntensity = isHighlighted ? Math.max(baseIntensity, 0.55) : baseIntensity;
          const targetColor = isHighlighted
            ? _highlightColor
            : mat.userData.baseEmissive || _zeroColor;

          mat.emissive.lerp(targetColor, speed);
          mat.emissiveIntensity = THREE.MathUtils.damp(
            mat.emissiveIntensity,
            targetIntensity,
            8,
            delta
          );
        });
      });
    });
  }

  startLoop() {
    if (
      this.isDisposed ||
      this.isLoopRunning ||
      !this.isStageVisible ||
      this.isCoveredByFeatures ||
      document.hidden
    ) {
      return;
    }
    this.isLoopRunning = true;

    const afterDraw = (cb) => {
      const gl = this.renderer.getContext();
      if (!gl || typeof gl.fenceSync !== 'function') {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.isDisposed || !this.isLoopRunning) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.isDisposed || !this.isLoopRunning) return;

      const delta = Math.min(this.clock.getDelta(), 0.08);
      const elapsed = this.clock.getElapsedTime();

      if (this.productModel && !isReducedMotion()) {
        const amp = this.activeHotspotId ? 0.22 : 1.0;
        const floatOffset = Math.sin(elapsed * 1.15) * 0.02 * amp;

        // Pause cursor-tilt updates while user is actively orbiting with OrbitControls
        if (!this.isUserOrbiting) {
          this.parallaxCurrentX = THREE.MathUtils.damp(
            this.parallaxCurrentX,
            this.parallaxTargetX,
            5.2,
            delta
          );
          this.parallaxCurrentY = THREE.MathUtils.damp(
            this.parallaxCurrentY,
            this.parallaxTargetY,
            5.2,
            delta
          );
        }
        this.parallaxScrollCurrent = THREE.MathUtils.damp(
          this.parallaxScrollCurrent,
          this.parallaxScrollTarget,
          5.2,
          delta
        );

        this.modelFloatGroup.position.y =
          this.baseProductY + floatOffset - this.parallaxScrollCurrent * 0.065;
        this.modelFloatGroup.rotation.y =
          Math.sin(elapsed * 0.55) * 0.042 * amp +
          this.parallaxCurrentX * 0.13 * amp;
        this.modelFloatGroup.rotation.x =
          this.parallaxCurrentY * 0.07 * amp + this.parallaxScrollCurrent * 0.07;

        if (this.keyLight && this.keyLightBasePos) {
          this.keyLight.position.set(
            this.keyLightBasePos.x + this.parallaxCurrentX * 0.95,
            this.keyLightBasePos.y -
              this.parallaxCurrentY * 0.55 -
              this.parallaxScrollCurrent * 0.35,
            this.keyLightBasePos.z
          );
        }
        if (this.rimLight && this.rimLightBasePos) {
          this.rimLight.position.set(
            this.rimLightBasePos.x - this.parallaxCurrentX * 0.9,
            this.rimLightBasePos.y + this.parallaxCurrentY * 0.45,
            this.rimLightBasePos.z
          );
        }

        if (this.contactShadowMesh) {
          const shadowScale = 1 - floatOffset * 1.4;
          this.contactShadowMesh.scale.set(shadowScale, 1, shadowScale);
          this.contactShadowMesh.material.opacity = 0.62 - floatOffset * 2.2;
        }
      }

      const leftDiff = Math.abs(this.explodeLeftCurrent - this.explodeLeftTarget);
      const rightDiff = Math.abs(this.explodeRightCurrent - this.explodeRightTarget);
      if (leftDiff > 0.0005 || rightDiff > 0.0005) {
        if (leftDiff > 0.0005) {
          this.explodeLeftCurrent = THREE.MathUtils.damp(
            this.explodeLeftCurrent,
            this.explodeLeftTarget,
            6.2,
            delta
          );
          if (Math.abs(this.explodeLeftCurrent - this.explodeLeftTarget) <= 0.0005) {
            this.explodeLeftCurrent = this.explodeLeftTarget;
          }
        }
        if (rightDiff > 0.0005) {
          this.explodeRightCurrent = THREE.MathUtils.damp(
            this.explodeRightCurrent,
            this.explodeRightTarget,
            6.2,
            delta
          );
          if (Math.abs(this.explodeRightCurrent - this.explodeRightTarget) <= 0.0005) {
            this.explodeRightCurrent = this.explodeRightTarget;
          }
        }
        this.productModel.setExplodeAmounts(
          this.explodeLeftCurrent,
          this.explodeRightCurrent
        );
      }

      // Universal mesh explode damping (for .glb models, custom XYZ offsets, and Auto-Explode All)
      if (this.productModel?.allMeshes) {
        const activeSpot = this.activeHotspotId
          ? PRODUCT_CONFIG.hotspots.find((h) => h.id === this.activeHotspotId)
          : null;
        const off = activeSpot?.explodeOffset || { x: 0, y: 0, z: 0 };
        const hasCustomOffset =
          Math.abs(Number(off.x) || 0) > 0.001 ||
          Math.abs(Number(off.y) || 0) > 0.001 ||
          Math.abs(Number(off.z) || 0) > 0.001;

        this.productModel.allMeshes.forEach((mesh) => {
          if (
            mesh.userData.isProceduralExplodeLayer &&
            !this.autoExplodeAll &&
            !hasCustomOffset &&
            mesh.userData.explodeCurrent?.lengthSq() < 1e-6
          ) {
            return;
          }
          const cur = mesh.userData.explodeCurrent;
          const tgt = mesh.userData.explodeTarget;
          const rest = mesh.userData.restPosition;
          if (!cur || !tgt || !rest) return;
          if (cur.distanceToSquared(tgt) > 1e-6) {
            cur.x = THREE.MathUtils.damp(cur.x, tgt.x, 6.2, delta);
            cur.y = THREE.MathUtils.damp(cur.y, tgt.y, 6.2, delta);
            cur.z = THREE.MathUtils.damp(cur.z, tgt.z, 6.2, delta);
            if (cur.distanceToSquared(tgt) <= 1e-6) cur.copy(tgt);
            mesh.position.copy(rest).add(cur);
          }
        });
      }

      if (this.isCameraAnimating) {
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          _targetCamPos.x,
          5.2,
          delta
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          _targetCamPos.y,
          5.2,
          delta
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          _targetCamPos.z,
          5.2,
          delta
        );

        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          _targetLookAt.x,
          5.6,
          delta
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          _targetLookAt.y,
          5.6,
          delta
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          _targetLookAt.z,
          5.6,
          delta
        );

        const posDist = this.camera.position.distanceTo(_targetCamPos);
        const tgtDist = this.controls.target.distanceTo(_targetLookAt);
        if (posDist < 0.008 && tgtDist < 0.008) {
          this.camera.position.copy(_targetCamPos);
          this.controls.target.copy(_targetLookAt);
          this.isCameraAnimating = false;
        }
      }

      this.controls.update();
      this.updateZoneHighlights(delta);
      this.productModel.root.updateMatrixWorld(true);
      this.updateOrbitalHUD();
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = window.requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = window.requestAnimationFrame(tick);
    }
  }

  pauseLoop() {
    if (!this.isLoopRunning) return;
    this.isLoopRunning = false;
    this.stopLoop();
  }

  resumeLoop() {
    if (
      this.isDisposed ||
      this.isLoopRunning ||
      !this.isStageVisible ||
      this.isCoveredByFeatures ||
      document.hidden
    ) {
      return;
    }
    this.clock?.getDelta();
    this.startLoop();
  }

  stopLoop() {
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.frameId = 0;
  }

  showWebGLFallback() {
    this.fallbackEl.hidden = false;
    this.hotspotLayer.style.display = 'none';
    this.svgOverlay.style.display = 'none';
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.isLoopRunning = false;
    this.stopLoop();

    this.resizeObserver?.disconnect();
    this.stageVisibilityObserver?.disconnect();
    this.featuresCoverObserver?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('resize', this.handleStageResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('pagehide', this.onPageHide);

    if (this.renderer?.domElement) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('wheel', this.onWheelCapture, { capture: true });
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('pointerup', this.onPointerUp);
      dom.removeEventListener('pointermove', this.onCanvasPointerMove);
      dom.removeEventListener('webglcontextlost', this.onContextLost);
      dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    }

    this.controls?.removeEventListener('start', this.onControlsStart);
    this.controls?.removeEventListener('end', this.onControlsEnd);
    this.controls?.dispose();
    this.productModel?.dispose();
    this.stageGeos?.forEach((g) => g.dispose());
    this.stageMats?.forEach((m) => m.dispose());
    this.stageTextures?.forEach((t) => t.dispose());
    this.envRenderTarget?.dispose();
    this.renderer?.dispose();
  }
}
