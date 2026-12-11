import { AetherScene3D } from './scene3d.js';
import { ParallaxController } from './parallax.js';
import { SectionsController } from './sections.js';
import { AdminBuilderController } from './admin.js';
import {
  applyThemeToDocument,
  loadSiteConfig,
  loadSiteConfigSync,
  syncProductConfigRuntime,
} from './store.js';

/**
 * Application entry point coordinating:
 * - Immediate CMS theme/config hydration
 * - 3D showcase stage (procedural or uploaded .glb)
 * - Cursor/scroll parallax & curtain transition
 * - Landing sections, drag-and-drop custom buttons & order inbox
 * - Dockable DevTools-style Admin CMS Builder (/admin or #admin)
 * - Hash fallback for #404 / #not-found
 */
function check404HashFallback() {
  const hash = window.location.hash.toLowerCase();
  if (hash === '#404' || hash === '#not-found') {
    window.location.replace('/404.html');
    return true;
  }
  return false;
}

const syncCfg = loadSiteConfigSync();
applyThemeToDocument(syncCfg.theme);
syncProductConfigRuntime(syncCfg);

class AetherLandingApp {
  constructor() {
    this.sections = null;
    this.scene3d = null;
    this.parallax = null;
    this.admin = null;
    this.siteConfig = syncCfg;

    window.addEventListener('hashchange', check404HashFallback);
    window.addEventListener('pagehide', () => this.dispose());
    this.boot();
  }

  async boot() {
    if (check404HashFallback()) return;

    this.siteConfig = await loadSiteConfig();
    syncProductConfigRuntime(this.siteConfig);
    applyThemeToDocument(this.siteConfig.theme);

    this.sections = new SectionsController({
      siteConfig: this.siteConfig,
      onInspectHotspot: (hotspotId) => {
        const tourTrack = document.getElementById('tour');
        this.sections?.scrollToTarget(tourTrack, 0);
        window.setTimeout(() => {
          this.scene3d?.selectHotspot(hotspotId);
        }, 220);
      },
      onOrderFinishChange: (finishId) => {
        this.scene3d?.setFinish(finishId, { notify: false });
      },
      onOrderSubmitted: () => {
        this.admin?.onNewOrderReceived();
      },
      onElementMoved: (payload) => {
        this.admin?.syncElementCoordsUI(payload);
      },
      onElementCommit: (payload) => {
        this.admin?.commitElementTransform(payload);
      },
    });

    this.scene3d = new AetherScene3D({
      initialModelConfig: this.siteConfig.model3d,
      onFinishChange: (finishId) => {
        this.sections?.setSelectedFinish(finishId, { notify: false });
      },
      onPlaceHotspotAtPoint: (payload) => {
        this.admin?.handleHotspotPlacedFromCanvas(payload);
      },
      onModelMeshesChanged: (meshNames) => {
        this.admin?.onModelMeshesUpdated(meshNames);
      },
    });
    this.scene3d.setAccentColor(this.siteConfig.theme?.accent);

    this.parallax = new ParallaxController({
      scene3d: this.scene3d,
    });

    this.admin = new AdminBuilderController({
      siteConfig: this.siteConfig,
      sections: this.sections,
      scene3d: this.scene3d,
      parallax: this.parallax,
      onConfigUpdated: (updated) => {
        this.siteConfig = updated;
      },
    });

    // Hero secondary button: jump directly to configured 3D hotspot
    document
      .getElementById('hero-inspect-btn')
      ?.addEventListener('click', () => {
        const tourTrack = document.getElementById('tour');
        this.sections?.scrollToTarget(tourTrack, 0);
        const targetId =
          this.siteConfig?.copy?.heroSecondaryHotspotId ||
          this.siteConfig?.hotspots?.[0]?.id ||
          'driver';
        this.scene3d?.selectHotspot(targetId);
      });
  }

  dispose() {
    window.removeEventListener('hashchange', check404HashFallback);
    this.parallax?.dispose();
    this.sections?.dispose();
    this.scene3d?.dispose();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new AetherLandingApp());
} else {
  new AetherLandingApp();
}
