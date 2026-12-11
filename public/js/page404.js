import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { applyThemeToDocument, loadSiteConfigSync } from './store.js';

/**
 * Interactive 3D "404" scene with procedural beveled extruded digits,
 * orbiting telemetry rings, ambient studio particles, and cursor-reactive motion.
 */
const syncCfg = loadSiteConfigSync();
applyThemeToDocument(syncCfg.theme);

const mount = document.getElementById('page404-canvas');
const fallbackEl = document.getElementById('page404-fallback');
const reducedMotion =
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function createDigitFourShape() {
  const s = new THREE.Shape();
  // Outer silhouette of geometric "4"
  s.moveTo(-0.52, -0.15);
  s.lineTo(0.18, 0.85);
  s.lineTo(0.42, 0.85);
  s.lineTo(0.42, -0.15);
  s.lineTo(0.62, -0.15);
  s.lineTo(0.62, -0.38);
  s.lineTo(0.42, -0.38);
  s.lineTo(0.42, -0.85);
  s.lineTo(0.16, -0.85);
  s.lineTo(0.16, -0.38);
  s.lineTo(-0.52, -0.38);
  s.closePath();

  // Triangular aperture cutout
  const hole = new THREE.Path();
  hole.moveTo(-0.22, -0.15);
  hole.lineTo(0.16, -0.15);
  hole.lineTo(0.16, 0.44);
  hole.closePath();
  s.holes.push(hole);
  return s;
}

function createDigitZeroShape() {
  const outer = new THREE.Shape();
  const rx = 0.52;
  const ry = 0.85;
  outer.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);

  const hole = new THREE.Path();
  hole.absellipse(0, 0, 0.25, 0.56, 0, Math.PI * 2, true, 0);
  outer.holes.push(hole);
  return outer;
}

function initScene404() {
  if (!mount) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    if (fallbackEl) fallbackEl.hidden = false;
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    38,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(0, 0.15, 7.6);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.72;

  const accentHex = syncCfg.theme?.accent || '#7ec3ff';
  const accentColor = new THREE.Color(accentHex);

  // Three-point studio lighting
  scene.add(new THREE.AmbientLight(0xdbe8ff, 0.35));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(4.5, 5.5, 6);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(accentColor, 2.0);
  rimLight.position.set(-5, -2.5, -4);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(accentColor, 3.2, 16, 1.5);
  fillLight.position.set(0, 1.4, 3.5);
  scene.add(fillLight);

  // Root group reacting to mouse parallax
  const heroGroup = new THREE.Group();
  heroGroup.position.set(0, 0.65, 0);
  scene.add(heroGroup);

  const extrudeSettings = {
    depth: 0.34,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.045,
    bevelThickness: 0.045,
    curveSegments: 32,
  };

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x263143,
    metalness: 0.88,
    roughness: 0.24,
  });

  const accentCoreMat = new THREE.MeshPhysicalMaterial({
    color: 0x132033,
    metalness: 0.25,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    emissive: accentColor,
    emissiveIntensity: 0.18,
  });

  const shapeFour = createDigitFourShape();
  const shapeZero = createDigitZeroShape();

  const geoFour = new THREE.ExtrudeGeometry(shapeFour, extrudeSettings);
  geoFour.center();
  const geoZero = new THREE.ExtrudeGeometry(shapeZero, extrudeSettings);
  geoZero.center();

  const digitLeft = new THREE.Mesh(geoFour, titaniumMat);
  digitLeft.position.set(-1.55, 0, 0);
  digitLeft.rotation.y = 0.14;

  const digitCenter = new THREE.Mesh(geoZero, accentCoreMat);
  digitCenter.position.set(0, 0, 0.12);

  const digitRight = new THREE.Mesh(geoFour, titaniumMat);
  digitRight.position.set(1.55, 0, 0);
  digitRight.rotation.y = -0.14;

  heroGroup.add(digitLeft, digitCenter, digitRight);

  // Orbiting HUD rings around the 404 sculpture
  const ringMatOuter = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.58, 2.61, 96),
    ringMatOuter
  );
  outerRing.rotation.x = Math.PI * 0.39;
  outerRing.rotation.y = 0.2;
  heroGroup.add(outerRing);

  const ringMatInner = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
  });
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.05, 2.065, 84),
    ringMatInner
  );
  innerRing.rotation.x = -Math.PI * 0.34;
  innerRing.rotation.y = -0.25;
  heroGroup.add(innerRing);

  // Floating subtle studio particles
  const particleCount = 72;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 10;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 5 - 1;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: accentColor,
    size: 0.036,
    transparent: true,
    opacity: 0.48,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;

  window.addEventListener(
    'pointermove',
    (e) => {
      targetX = (e.clientX / window.innerWidth) * 2 - 1;
      targetY = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true }
  );

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.position.z = w < 640 ? 9.6 : 7.6;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  onResize();
  window.addEventListener('resize', onResize);

  let rafId = 0;
  const clock = new THREE.Clock();

  const animate = () => {
    rafId = window.requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    currentX += (targetX - currentX) * 0.06;
    currentY += (targetY - currentY) * 0.06;

    if (!reducedMotion) {
      heroGroup.rotation.y = currentX * 0.34 + Math.sin(t * 0.55) * 0.07;
      heroGroup.rotation.x = -currentY * 0.2 + Math.cos(t * 0.45) * 0.04;
      heroGroup.position.y = 0.65 + Math.sin(t * 1.15) * 0.08;

      digitLeft.position.y = Math.sin(t * 1.35) * 0.06;
      digitCenter.position.y = Math.sin(t * 1.35 + 1.1) * 0.07;
      digitRight.position.y = Math.sin(t * 1.35 + 2.2) * 0.06;

      outerRing.rotation.z = t * 0.14;
      innerRing.rotation.z = -t * 0.18;
      particles.rotation.y = t * 0.025 + currentX * 0.08;
      particles.rotation.x = -currentY * 0.06;
    } else {
      heroGroup.rotation.y = currentX * 0.12;
      heroGroup.rotation.x = -currentY * 0.08;
    }

    renderer.render(scene, camera);
  };

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    window.cancelAnimationFrame(rafId);
    if (fallbackEl) fallbackEl.hidden = false;
  });

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (fallbackEl) fallbackEl.hidden = true;
    animate();
  });

  animate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initScene404);
} else {
  initScene404();
}
