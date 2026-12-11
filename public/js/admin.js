import {
  applyThemeToDocument,
  clearOrdersInbox,
  deleteOrderFromInbox,
  getAdminCredentials,
  getDefaultSiteConfig,
  isAdminAuthenticated,
  loadAdminDockState,
  loadOrders,
  logoutAdminSession,
  rehydrateFullExportPayload,
  resetSiteConfig,
  saveAdminDockState,
  saveCurrentConfigAsTemplate,
  saveSiteConfig,
  syncProductConfigRuntime,
  updateAdminCredentials,
  verifyAdminLogin,
} from './store.js';

/**
 * Visual Admin CMS / Site Builder & Universal 3D Model / Hotspot / Explode Editor
 *
 * Default demo login credentials (change anytime in Settings tab):
 *   Username: admin
 *   Password: admin123
 */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class AdminBuilderController {
  constructor({ siteConfig, sections, scene3d, parallax, onConfigUpdated } = {}) {
    this.config = siteConfig;
    this.sections = sections;
    this.scene3d = scene3d;
    this.parallax = parallax;
    this.onConfigUpdated = onConfigUpdated;

    this.activeTab = 'content';
    this.selectedHotspotId = this.config.hotspots?.[0]?.id || null;
    this.meshNames = this.scene3d?.getModelMeshNames() || [];
    this.isPreviewMode = false;
    this.isDrawerRequested = false;
    this.dockState = loadAdminDockState();
    this.isPlacementMode = false;
    this.confirmResetArmed = false;
    this.confirmClearOrdersArmed = false;

    this.workbenchShell = document.getElementById('workbench-shell');
    this.siteViewport = document.getElementById('site-viewport');
    this.splitterEl = document.getElementById('admin-splitter');
    this.loginBackdrop = document.getElementById('admin-login-backdrop');
    this.loginForm = document.getElementById('admin-login-form');
    this.loginError = document.getElementById('admin-login-error');
    this.drawer = document.getElementById('admin-drawer');
    this.drawerBody = document.getElementById('admin-drawer-body');
    this.restoreBtn = document.getElementById('admin-restore-btn');
    this.restoreLabel = document.getElementById('admin-restore-label');
    this.placementBanner = document.getElementById('admin-placement-banner');

    this.gridToggleBtn = document.getElementById('admin-grid-toggle');
    this.saveBtn = document.getElementById('admin-save-btn');
    this.downloadBtn = document.getElementById('admin-download-btn');
    this.defaultBtn = document.getElementById('admin-default-btn');
    this.actionStatusEl = document.getElementById('admin-action-status');
    this.resetNoticeEl = document.getElementById('admin-reset-notice');
    this.resetConfirmBtn = document.getElementById('admin-reset-confirm');
    this.resetCancelBtn = document.getElementById('admin-reset-cancel');
    this.actionStatusTimer = null;

    this.bindRoutingAndShell();
    this.syncGridToggleUI();
    this.initSplitter();
    this.initViewportObserver();
    this.syncAdminRouteState();
  }

  isAdminRouteRequested() {
    const path = window.location.pathname.replace(/\/+$/, '');
    return path === '/admin' || window.location.hash === '#admin';
  }

  syncAdminRouteState() {
    const requested = this.isAdminRouteRequested();
    const authed = isAdminAuthenticated();

    if (requested && !authed) {
      this.isDrawerRequested = false;
      this.syncWorkbenchLayout();
      this.showLoginModal();
      return;
    }

    if (requested && authed) {
      this.hideLoginModal();
      this.isDrawerRequested = true;
      this.dockState.collapsed = false;
      this.isPreviewMode = false;
      saveAdminDockState(this.dockState);
      this.openDrawer();
      return;
    }

    // Standard route with existing authenticated session: keep restore button or open drawer per dockState
    this.hideLoginModal();
    if (authed) {
      this.isDrawerRequested = true;
      this.syncWorkbenchLayout();
      if (!this.dockState.collapsed && !this.isPreviewMode) {
        this.renderActiveTab();
      }
    } else {
      this.isDrawerRequested = false;
      this.syncWorkbenchLayout();
    }
  }

  bindRoutingAndShell() {
    window.addEventListener('hashchange', () => this.syncAdminRouteState());
    window.addEventListener('popstate', () => this.syncAdminRouteState());

    document.getElementById('admin-login-close')?.addEventListener('click', () => {
      this.hideLoginModal();
      this.clearAdminUrl();
    });

    this.loginBackdrop?.addEventListener('click', (e) => {
      if (e.target === this.loginBackdrop) {
        this.hideLoginModal();
        this.clearAdminUrl();
      }
    });

    this.loginForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const user = document.getElementById('admin-username-input')?.value || '';
      const pass = document.getElementById('admin-password-input')?.value || '';

      if (verifyAdminLogin(user, pass)) {
        if (this.loginError) this.loginError.textContent = '';
        this.loginForm.reset();
        this.hideLoginModal();
        this.isDrawerRequested = true;
        this.dockState.collapsed = false;
        this.isPreviewMode = false;
        saveAdminDockState(this.dockState);
        this.openDrawer();
      } else if (this.loginError) {
        this.loginError.textContent = 'Invalid username or password.';
      }
    });

    // Dock Position Switcher (Left | Right | Bottom | Top)
    document.querySelectorAll('.admin-dock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSide = btn.dataset.dockPos;
        if (!['left', 'right', 'bottom', 'top'].includes(nextSide)) return;
        this.dockState.side = nextSide;
        saveAdminDockState(this.dockState);
        this.syncWorkbenchLayout();
      });
    });

    // Drawer tabs
    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.adminTab || 'content';
        this.renderActiveTab();
      });
    });

    // Topbar Hide (Collapse to unlosable restore button)
    document.getElementById('admin-collapse-btn')?.addEventListener('click', () => {
      this.dockState.collapsed = true;
      saveAdminDockState(this.dockState);
      this.setPlacementMode(false);
      this.syncWorkbenchLayout();
    });

    // Preview Mode (hides panel + drag outlines, keeps unlosable restore button)
    document.getElementById('admin-preview-btn')?.addEventListener('click', () => {
      this.setPreviewMode(true);
    });

    // Unlosable Restore Pill
    this.restoreBtn?.addEventListener('click', () => {
      this.isPreviewMode = false;
      this.dockState.collapsed = false;
      this.isDrawerRequested = true;
      saveAdminDockState(this.dockState);
      this.openDrawer();
    });

    document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
      this.setPlacementMode(false);
      this.isPreviewMode = false;
      this.isDrawerRequested = false;
      logoutAdminSession();
      this.syncWorkbenchLayout();
      this.clearAdminUrl();
    });

    document.getElementById('admin-placement-cancel')?.addEventListener('click', () => {
      this.setPlacementMode(false);
    });

    // Global Action Bar: Grid & Smart Snap Toggle
    this.gridToggleBtn?.addEventListener('click', () => {
      const next = !this.dockState.gridEnabled;
      this.dockState.gridEnabled = next;
      this.dockState.snapEnabled = next;
      saveAdminDockState(this.dockState);
      this.syncGridToggleUI();
      this.showActionStatus(
        next ? 'Alignment grid & smart snap enabled.' : 'Alignment grid & snap paused.'
      );
    });

    // Global Action Bar: Explicit Save
    this.saveBtn?.addEventListener('click', () => {
      const ok = saveSiteConfig(this.config);
      this.onConfigUpdated?.(this.config);
      this.showActionStatus(
        ok
          ? 'Saved all edits to browser storage.'
          : 'Storage warning: try smaller images or Download JSON backup.'
      );
    });

    // Global Action Bar: Download JSON
    this.downloadBtn?.addEventListener('click', async () => {
      await this.downloadConfigJson();
      this.showActionStatus('Downloaded aether-site-config.json.');
    });

    // Global Action Bar: Save as Template
    const saveTemplateBtn = document.getElementById('admin-save-template-btn');
    const templateNoticeEl = document.getElementById('admin-template-notice');
    const templateConfirmBtn = document.getElementById('admin-template-confirm');
    const templateCancelBtn = document.getElementById('admin-template-cancel');

    saveTemplateBtn?.addEventListener('click', () => {
      if (templateNoticeEl) {
        templateNoticeEl.hidden = !templateNoticeEl.hidden;
      }
    });

    templateCancelBtn?.addEventListener('click', () => {
      if (templateNoticeEl) templateNoticeEl.hidden = true;
    });

    templateConfirmBtn?.addEventListener('click', () => {
      if (templateNoticeEl) templateNoticeEl.hidden = true;
      saveCurrentConfigAsTemplate(this.config);
      this.showActionStatus('Saved current settings as the new default template.');
    });

    // Global Action Bar: Reset to Default with explicit notice
    this.defaultBtn?.addEventListener('click', () => {
      if (this.resetNoticeEl) {
        this.resetNoticeEl.hidden = !this.resetNoticeEl.hidden;
      }
    });

    this.resetCancelBtn?.addEventListener('click', () => {
      if (this.resetNoticeEl) this.resetNoticeEl.hidden = true;
    });

    this.resetConfirmBtn?.addEventListener('click', async () => {
      if (this.resetNoticeEl) this.resetNoticeEl.hidden = true;
      await this.performFullReset();
      this.showActionStatus('Restored site to default template state.');
    });
  }

  syncGridToggleUI() {
    const active = this.dockState.gridEnabled !== false;
    if (this.gridToggleBtn) {
      this.gridToggleBtn.classList.toggle('is-accent', active);
      this.gridToggleBtn.setAttribute('aria-pressed', String(active));
      this.gridToggleBtn.textContent = active ? 'Grid & Snap: On' : 'Grid & Snap: Off';
    }
    this.sections?.setGridSnapEnabled(active, this.dockState.snapEnabled !== false);
  }

  showActionStatus(msg) {
    if (!this.actionStatusEl) return;
    this.actionStatusEl.textContent = msg;
    if (this.actionStatusTimer) window.clearTimeout(this.actionStatusTimer);
    this.actionStatusTimer = window.setTimeout(() => {
      if (this.actionStatusEl) this.actionStatusEl.textContent = '';
    }, 3600);
  }

  async downloadConfigJson() {
    const exportPayload = await rehydrateFullExportPayload(this.config);
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aether-site-config.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async performFullReset() {
    this.config = await resetSiteConfig();
    this.selectedHotspotId = this.config.hotspots?.[0]?.id || null;
    this.sections?.resetAllLayouts();
    this.scene3d?.restoreProceduralModel();
    this.persistAndSync({ rebuildHotspots: true, applyTransform: true });
    this.renderActiveTab();
  }

  initSplitter() {
    if (!this.splitterEl || !this.workbenchShell) return;

    let resizing = false;

    this.splitterEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizing = true;
      this.splitterEl.classList.add('is-resizing');
      this.splitterEl.setPointerCapture?.(e.pointerId);
    });

    this.splitterEl.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const side = this.dockState.side;

      let pct = 32;
      if (side === 'left') {
        pct = (e.clientX / vw) * 100;
      } else if (side === 'right') {
        pct = ((vw - e.clientX) / vw) * 100;
      } else if (side === 'top') {
        pct = (e.clientY / vh) * 100;
      } else if (side === 'bottom') {
        pct = ((vh - e.clientY) / vh) * 100;
      }

      this.dockState.sizePercent = Math.min(60, Math.max(22, Math.round(pct * 10) / 10));
      this.drawer?.style.setProperty(
        '--admin-dock-size',
        `${this.dockState.sizePercent}%`
      );
      this.syncViewportDependentSystems();
    });

    const stopResize = (e) => {
      if (!resizing) return;
      resizing = false;
      this.splitterEl.classList.remove('is-resizing');
      if (this.splitterEl.hasPointerCapture?.(e.pointerId)) {
        this.splitterEl.releasePointerCapture(e.pointerId);
      }
      saveAdminDockState(this.dockState);
      this.syncViewportDependentSystems();
    };

    this.splitterEl.addEventListener('pointerup', stopResize);
    this.splitterEl.addEventListener('pointercancel', stopResize);
  }

  initViewportObserver() {
    if (!this.siteViewport || typeof ResizeObserver === 'undefined') return;
    this.vpResizeObserver = new ResizeObserver(() => {
      this.syncViewportDependentSystems();
    });
    this.vpResizeObserver.observe(this.siteViewport);
  }

  syncViewportDependentSystems() {
    if (!this.siteViewport) return;
    const splitActive = Boolean(
      this.workbenchShell?.classList.contains('is-split-active')
    );

    if (splitActive) {
      const vpH = Math.max(420, this.siteViewport.clientHeight || window.innerHeight);
      const vpW = Math.max(1, this.siteViewport.clientWidth || window.innerWidth);
      document.documentElement.style.setProperty('--site-vh', `${vpH}px`);
      this.siteViewport.classList.toggle('is-compact', vpW < 768);
    } else {
      document.documentElement.style.removeProperty('--site-vh');
      this.siteViewport.classList.remove('is-compact');
    }

    this.scene3d?.handleStageResize();
    this.parallax?.updateMetrics();
  }

  syncWorkbenchLayout() {
    const authed = isAdminAuthenticated();
    const wasSplit = Boolean(
      this.workbenchShell?.classList.contains('is-split-active')
    );
    const splitActive =
      authed && this.isDrawerRequested && !this.dockState.collapsed && !this.isPreviewMode;

    // Transfer scroll position cleanly between window and #site-viewport on split toggle
    const preservedScroll =
      wasSplit && this.siteViewport ? this.siteViewport.scrollTop : window.scrollY;

    document.body.classList.toggle('is-admin-split', splitActive);
    this.workbenchShell?.classList.toggle('is-split-active', splitActive);
    if (this.workbenchShell) {
      this.workbenchShell.dataset.dock = this.dockState.side;
    }

    if (this.drawer) {
      this.drawer.hidden = !splitActive;
      this.drawer.style.setProperty(
        '--admin-dock-size',
        `${this.dockState.sizePercent}%`
      );
    }
    if (this.splitterEl) {
      this.splitterEl.hidden = !splitActive;
    }

    document.querySelectorAll('.admin-dock-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.dockPos === this.dockState.side);
    });

    if (this.restoreBtn) {
      const showRestore = authed && !splitActive;
      this.restoreBtn.hidden = !showRestore;
      if (this.restoreLabel) {
        this.restoreLabel.textContent = this.isPreviewMode
          ? 'Exit Preview · Open Builder'
          : 'Open Builder';
      }
    }

    // Update edit drag-and-drop handles & grid overlay
    this.sections?.setGridSnapEnabled(
      this.dockState.gridEnabled !== false,
      this.dockState.snapEnabled !== false
    );
    this.sections?.setAdminEditMode(splitActive);

    // Rebind scroll observers & resize Three.js canvas on next layout frame
    window.requestAnimationFrame(() => {
      if (splitActive && !wasSplit && this.siteViewport) {
        this.siteViewport.scrollTop = preservedScroll;
      } else if (!splitActive && wasSplit) {
        window.scrollTo({ top: preservedScroll, behavior: 'auto' });
      }
      const scrollRoot = splitActive ? this.siteViewport : null;
      this.scene3d?.setScrollRoot(scrollRoot);
      this.parallax?.setVisibilityRoot(scrollRoot);
      this.syncViewportDependentSystems();
    });
  }

  clearAdminUrl() {
    if (window.location.pathname.replace(/\/+$/, '') === '/admin') {
      window.history.replaceState(null, '', '/');
    } else if (window.location.hash === '#admin') {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    }
  }

  showLoginModal() {
    if (!this.loginBackdrop) return;
    this.loginBackdrop.hidden = false;
    window.setTimeout(() => {
      document.getElementById('admin-username-input')?.focus();
    }, 60);
  }

  hideLoginModal() {
    if (this.loginBackdrop) this.loginBackdrop.hidden = true;
  }

  openDrawer() {
    this.isDrawerRequested = true;
    this.isPreviewMode = false;
    this.dockState.collapsed = false;
    this.syncWorkbenchLayout();
    this.meshNames = this.scene3d?.getModelMeshNames() || this.meshNames;
    this.renderActiveTab();
  }

  setPreviewMode(enabled) {
    this.isPreviewMode = Boolean(enabled);
    if (this.isPreviewMode) {
      this.setPlacementMode(false);
    }
    this.syncWorkbenchLayout();
  }

  setPlacementMode(enabled) {
    this.isPlacementMode = Boolean(enabled);
    this.scene3d?.setPlacementMode(this.isPlacementMode);
    if (this.placementBanner) {
      this.placementBanner.hidden = !this.isPlacementMode;
    }
    if (this.isPlacementMode) {
      const tourEl = document.getElementById('tour');
      this.sections?.scrollToTarget(tourEl, 0);
    }
    const toggleBtn = document.getElementById('cms-add-hotspot-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-accent', this.isPlacementMode);
      toggleBtn.textContent = this.isPlacementMode
        ? 'Click 3D Model Now (Cancel)'
        : 'Add Hotspot (Click on 3D Model)';
    }
  }

  handleHotspotPlacedFromCanvas({ anchor, hitMeshName, cameraPos, cameraTarget }) {
    this.setPlacementMode(false);
    const nextIdx = String((this.config.hotspots?.length || 0) + 1).padStart(2, '0');
    const newId = `spot_${Date.now()}`;
    const newHotspot = {
      id: newId,
      index: nextIdx,
      shortLabel: hitMeshName ? hitMeshName.slice(0, 10) : `Node ${nextIdx}`,
      title: hitMeshName ? `${hitMeshName} Detail` : `Inspection Point ${nextIdx}`,
      specBadge: 'Interactive 3D Point',
      description: 'Click to customize this component specification in the 3D Studio editor.',
      anchor,
      anchorNodeName: '',
      cameraPos,
      cameraTarget,
      targetPartIds: hitMeshName ? [hitMeshName] : [],
      targetSide: 'both',
      explodeOnFocus: true,
      explodeOffset: { x: 0, y: 0, z: 0 },
    };

    this.config.hotspots.push(newHotspot);
    this.selectedHotspotId = newId;
    this.persistAndSync({ rebuildHotspots: true });
    this.scene3d?.selectHotspot(newId);

    if (this.activeTab === 'studio') {
      this.renderActiveTab();
    }
  }

  computeViewportSpawnY(offsetPct = 0) {
    const wrap = document.getElementById('page-canvas-wrap');
    const wrapRect = wrap?.getBoundingClientRect();
    const isSplit = this.workbenchShell?.classList.contains('is-split-active');
    const viewTop =
      isSplit && this.siteViewport
        ? this.siteViewport.getBoundingClientRect().top
        : 0;
    const viewH =
      isSplit && this.siteViewport
        ? this.siteViewport.clientHeight
        : window.innerHeight;
    const docH = Math.max(1, wrapRect?.height || document.documentElement.scrollHeight);
    const centerOffset = viewTop - (wrapRect?.top || 0) + viewH * 0.42;
    const baseYPct = Math.round((centerOffset / docH) * 1000) / 10;
    return Math.min(95, Math.max(4, baseYPct + offsetPct));
  }

  syncElementCoordsUI(payload) {
    if (!payload) return;
    const kind = payload.kind || 'button';

    const updateInput = (selector, val, decimals = 1) => {
      if (val === undefined) return;
      const el = document.querySelector(selector);
      if (el && document.activeElement !== el) {
        el.value = decimals === 0 ? String(Math.round(Number(val))) : Number(val).toFixed(decimals);
      }
    };

    if (kind === 'button') {
      const id = payload.customItem?.id || payload.customBtn?.id;
      if (id) {
        updateInput(`[data-btn-id="${id}"][data-btn-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-btn-id="${id}"][data-btn-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-btn-id="${id}"][data-btn-field="widthPercent"]`, payload.widthPercent);
        updateInput(`[data-btn-id="${id}"][data-btn-field="heightPx"]`, payload.heightPx, 0);
      } else if (payload.key) {
        updateInput(`[data-def-btn-key="${payload.key}"][data-def-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-def-btn-key="${payload.key}"][data-def-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-def-btn-key="${payload.key}"][data-def-field="widthPercent"]`, payload.widthPercent);
        updateInput(`[data-def-btn-key="${payload.key}"][data-def-field="heightPx"]`, payload.heightPx, 0);
      }
    } else if (kind === 'text') {
      const id = payload.customItem?.id;
      if (id) {
        updateInput(`[data-txt-id="${id}"][data-txt-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-txt-id="${id}"][data-txt-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-txt-id="${id}"][data-txt-field="widthPercent"]`, payload.widthPercent);
      } else if (payload.key) {
        updateInput(`[data-def-text-key="${payload.key}"][data-def-text-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-def-text-key="${payload.key}"][data-def-text-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-def-text-key="${payload.key}"][data-def-text-field="widthPercent"]`, payload.widthPercent);
      }
    } else if (kind === 'image') {
      const id = payload.customItem?.id;
      if (id) {
        updateInput(`[data-img-id="${id}"][data-img-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-img-id="${id}"][data-img-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-img-id="${id}"][data-img-field="widthPercent"]`, payload.widthPercent);
      } else if (payload.key) {
        updateInput(`[data-def-img-key="${payload.key}"][data-def-img-field="xPercent"]`, payload.xPercent);
        updateInput(`[data-def-img-key="${payload.key}"][data-def-img-field="yPercent"]`, payload.yPercent);
        updateInput(`[data-def-img-key="${payload.key}"][data-def-img-field="widthPercent"]`, payload.widthPercent);
      }
    } else if (kind === 'block' && payload.key) {
      updateInput(`[data-def-block-key="${payload.key}"][data-def-block-field="xPercent"]`, payload.xPercent);
      updateInput(`[data-def-block-key="${payload.key}"][data-def-block-field="yPercent"]`, payload.yPercent);
      updateInput(`[data-def-block-key="${payload.key}"][data-def-block-field="widthPercent"]`, payload.widthPercent);
    }
  }

  syncButtonCoordsUI(payload) {
    this.syncElementCoordsUI({ kind: 'button', ...payload });
  }

  commitElementTransform(payload) {
    saveSiteConfig(this.config);
    this.onConfigUpdated?.(this.config);
    if (this.activeTab === 'content') {
      const scrollTop = this.drawerBody?.scrollTop || 0;
      const kind = payload?.kind || 'button';
      if (kind === 'text') {
        this.renderTextsEditor();
      } else if (kind === 'image') {
        this.renderImagesEditor();
      } else if (kind === 'block') {
        this.renderBlocksEditor();
      } else {
        this.renderCustomButtonsEditor();
      }
      if (this.drawerBody) this.drawerBody.scrollTop = scrollTop;
    }
  }

  commitCustomButtonPosition() {
    this.commitElementTransform({ kind: 'button' });
  }

  onModelMeshesUpdated(meshNames) {
    this.meshNames = meshNames || [];
    if (isAdminAuthenticated() && !this.drawer?.hidden && this.activeTab === 'studio') {
      this.renderActiveTab();
    }
  }

  onNewOrderReceived() {
    if (isAdminAuthenticated() && !this.drawer?.hidden && this.activeTab === 'orders') {
      this.renderActiveTab();
    }
  }

  persistAndSync({ rebuildHotspots = false, applyTransform = false } = {}) {
    syncProductConfigRuntime(this.config);
    applyThemeToDocument(this.config.theme);
    this.scene3d?.setAccentColor(this.config.theme?.accent);
    this.sections?.applySiteContent(this.config);
    if (applyTransform) {
      this.scene3d?.applyModelTransform(this.config.model3d);
    }
    if (rebuildHotspots) {
      this.scene3d?.rebuildHotspots();
    }
    saveSiteConfig(this.config);
    this.onConfigUpdated?.(this.config);
  }

  renderActiveTab() {
    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      const active = btn.dataset.adminTab === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (!this.drawerBody) return;

    if (this.activeTab === 'content') {
      this.renderContentTab();
    } else if (this.activeTab === 'theme') {
      this.renderThemeTab();
    } else if (this.activeTab === 'seo') {
      this.renderSeoTab();
    } else if (this.activeTab === 'studio') {
      this.renderStudioTab();
    } else if (this.activeTab === 'orders') {
      this.renderOrdersTab();
    } else if (this.activeTab === 'settings') {
      this.renderSettingsTab();
    }
  }

  applySeoMetadata(seo) {
    if (!seo) return;
    if (seo.title) {
      document.title = seo.title;
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) ogTitle.setAttribute('content', seo.title);
    }
    if (seo.description) {
      const desc = document.querySelector('meta[name="description"]');
      if (desc) desc.setAttribute('content', seo.description);
      const ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute('content', seo.description);
    }
    if (seo.keywords) {
      let kw = document.querySelector('meta[name="keywords"]');
      if (!kw) {
        kw = document.createElement('meta');
        kw.name = 'keywords';
        document.head.appendChild(kw);
      }
      kw.setAttribute('content', seo.keywords);
    }
    if (seo.ogTitle) {
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) ogTitle.setAttribute('content', seo.ogTitle);
    }
    if (seo.ogDescription) {
      const ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute('content', seo.ogDescription);
    }
    if (seo.ogImage) {
      let ogImg = document.querySelector('meta[property="og:image"]');
      if (!ogImg) {
        ogImg = document.createElement('meta');
        ogImg.setAttribute('property', 'og:image');
        document.head.appendChild(ogImg);
      }
      ogImg.setAttribute('content', seo.ogImage);
    }
    if (seo.canonicalUrl) {
      let canon = document.querySelector('link[rel="canonical"]');
      if (!canon) {
        canon = document.createElement('link');
        canon.setAttribute('rel', 'canonical');
        document.head.appendChild(canon);
      }
      canon.setAttribute('href', seo.canonicalUrl);
    }
    if (seo.language) {
      document.documentElement.lang = seo.language;
    }
  }

  async blankCanvasReset() {
    const defaults = getDefaultSiteConfig();
    defaults.brand = 'Custom Studio';
    defaults.copy.heroKicker = 'Blank Page Builder Mode';
    defaults.copy.heroTitle = 'Build your custom page from scratch.';
    defaults.copy.heroSubtitle = 'Add custom text blocks, buttons, images, and blocks using the Site Builder panel.';
    defaults.customButtons = [
      {
        id: `btn_${Date.now()}`,
        label: 'Explore Studio',
        href: '#order',
        style: 'primary',
        placement: 'hero',
        xPercent: 32,
        yPercent: 45,
        mobileLayout: 'stack',
      },
    ];
    defaults.customTexts = [
      {
        id: `txt_${Date.now()}`,
        tag: 'h2',
        text: 'Welcome to your blank canvas.',
        fontSize: 32,
        fontWeight: 700,
        color: '',
        widthPercent: 62,
        xPercent: 32,
        yPercent: 28,
      },
    ];
    defaults.customImages = [];
    defaults.buttonPositions = {};
    defaults.textPositions = {};
    defaults.imagePositions = {};
    defaults.blockPositions = {};
    defaults.hiddenElements = {
      'default:hero-kicker': true,
      'default:hero-subtitle': true,
      'default:hero-primary': true,
      'default:hero-inspect': true,
      'default:hero-media': true,
      'default:features-kicker': true,
      'default:features-title': true,
      'default:features-lead': true,
      'default:order-summary': true,
    };

    this.config = defaults;
    this.selectedHotspotId = null;
    this.sections?.resetAllLayouts();
    this.scene3d?.restoreProceduralModel();
    this.persistAndSync({ rebuildHotspots: true, applyTransform: true });
    this.renderActiveTab();
  }

  // ==========================================================================
  // TAB 1: Content & Media
  // ==========================================================================
  renderContentTab() {
    const c = this.config;
    const cp = c.copy;

    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Brand & Media</h3>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-brand">Brand Name</label>
              <input id="cms-brand" class="admin-input" value="${escapeHtml(c.brand)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-header-cta">Header CTA</label>
              <input id="cms-header-cta" class="admin-input" value="${escapeHtml(cp.headerCtaText)}" />
            </div>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-price">Price</label>
              <input id="cms-price" type="number" min="0" class="admin-input" value="${escapeHtml(c.price)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-currency">Currency</label>
              <input id="cms-currency" class="admin-input" value="${escapeHtml(c.currency)}" />
            </div>
          </div>
          <div class="admin-field">
            <label class="admin-label">Brand Logo (Upload or URL)</label>
            <div class="admin-btn-grid">
              <label class="admin-file-btn">
                Upload Logo
                <input id="cms-logo-file" type="file" accept="image/*" />
              </label>
              <button id="cms-logo-clear" type="button" class="admin-chip-btn">Clear Logo</button>
            </div>
            <input id="cms-logo-url" class="admin-input" placeholder="https://... or DataURL" value="${escapeHtml(c.media.logoUrl)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Hero Product Image (Optional)</label>
            <div class="admin-btn-grid">
              <label class="admin-file-btn">
                Upload Image
                <input id="cms-hero-img-file" type="file" accept="image/*" />
              </label>
              <button id="cms-hero-img-clear" type="button" class="admin-chip-btn">Clear Image</button>
            </div>
            <input id="cms-hero-img-url" class="admin-input" placeholder="https://... or DataURL" value="${escapeHtml(c.media.heroImageUrl)}" />
          </div>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">Hero Copy & Buttons</h3>
          <div class="admin-field">
            <label class="admin-label" for="cms-hero-kicker">Kicker Line</label>
            <input id="cms-hero-kicker" class="admin-input" value="${escapeHtml(cp.heroKicker)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-hero-title">Headline</label>
            <input id="cms-hero-title" class="admin-input" value="${escapeHtml(cp.heroTitle)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-hero-sub">Subtitle</label>
            <textarea id="cms-hero-sub" class="admin-textarea">${escapeHtml(cp.heroSubtitle)}</textarea>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-hero-cta1">Primary CTA</label>
              <input id="cms-hero-cta1" class="admin-input" value="${escapeHtml(cp.heroPrimaryBtnText)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-hero-cta2">Secondary CTA</label>
              <input id="cms-hero-cta2" class="admin-input" value="${escapeHtml(cp.heroSecondaryBtnText)}" />
            </div>
          </div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Text Blocks (Existing &amp; Custom)</h3>
            <button id="cms-add-text" type="button" class="admin-chip-btn is-accent">+ Add Text Block</button>
          </div>
          <p class="admin-hint">Drag any heading, kicker, paragraph, or custom text block anywhere on screen. Drag the corner handle to resize width.</p>
          <button id="cms-reset-text-positions" type="button" class="admin-chip-btn is-danger">Reset Text Positions</button>
          <div id="cms-texts-list"></div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Free Images (Upload, URL, Drag &amp; Resize)</h3>
            <button id="cms-add-image-url-btn" type="button" class="admin-chip-btn">+ URL Image</button>
          </div>
          <p class="admin-hint">Upload or link images anywhere across the canvas, drag freely with smart snap guides, and resize via corner handles or width controls.</p>
          <div class="admin-btn-grid">
            <label class="admin-file-btn">
              + Upload Image
              <input id="cms-add-image-file" type="file" accept="image/*" />
            </label>
            <button id="cms-reset-image-positions" type="button" class="admin-chip-btn is-danger">Reset Image Positions</button>
          </div>
          <div id="cms-images-list"></div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Free Buttons, Sizes &amp; Positions</h3>
            <button id="cms-add-btn" type="button" class="admin-chip-btn is-accent">+ Add Button</button>
          </div>
          <p class="admin-hint">Drag ANY existing or custom button anywhere across the page, drag its corner handle to resize width &amp; height, or edit exact size below.</p>
          <button id="cms-reset-btn-positions" type="button" class="admin-chip-btn is-danger">Reset Button Positions &amp; Sizes</button>
          <div id="cms-custom-buttons-list"></div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Blocks &amp; Sections Layout</h3>
          </div>
          <p class="admin-hint">Move or resize page blocks (including Header Nav, Features Grid, Order, Contacts, Footer) directly on canvas without overlap, or reset below.</p>
          <button id="cms-reset-block-positions" type="button" class="admin-chip-btn is-danger">Reset Block Positions</button>
          <div id="cms-blocks-list"></div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Features Section & Cards</h3>
            <button id="cms-add-feature" type="button" class="admin-chip-btn is-accent">+ Add Card</button>
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-feat-kicker">Section Kicker</label>
            <input id="cms-feat-kicker" class="admin-input" value="${escapeHtml(cp.featuresKicker)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-feat-title">Section Heading</label>
            <input id="cms-feat-title" class="admin-input" value="${escapeHtml(cp.featuresTitle)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-feat-lead">Section Lead</label>
            <textarea id="cms-feat-lead" class="admin-textarea">${escapeHtml(cp.featuresLead)}</textarea>
          </div>
          <div id="cms-features-list"></div>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">Order Section, Contacts & Footer</h3>
          <div class="admin-field">
            <label class="admin-label" for="cms-order-title">Order Heading</label>
            <input id="cms-order-title" class="admin-input" value="${escapeHtml(cp.orderTitle)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-order-lead">Order Lead</label>
            <textarea id="cms-order-lead" class="admin-textarea">${escapeHtml(cp.orderLead)}</textarea>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-order-summary-title">Summary Title</label>
              <input id="cms-order-summary-title" class="admin-input" value="${escapeHtml(cp.orderSummaryTitle)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-order-submit">Submit Label</label>
              <input id="cms-order-submit" class="admin-input" value="${escapeHtml(cp.orderSubmitText)}" />
            </div>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-label-name">Name Label</label>
              <input id="cms-label-name" class="admin-input" value="${escapeHtml(cp.orderNameLabel)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-label-contact">Contact Label</label>
              <input id="cms-label-contact" class="admin-input" value="${escapeHtml(cp.orderContactLabel)}" />
            </div>
          </div>
          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label" for="cms-contact-email">Email</label>
              <input id="cms-contact-email" class="admin-input" value="${escapeHtml(c.contacts.email)}" />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-contact-phone">Phone</label>
              <input id="cms-contact-phone" class="admin-input" value="${escapeHtml(c.contacts.phone)}" />
            </div>
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-contact-loc">Address</label>
            <input id="cms-contact-loc" class="admin-input" value="${escapeHtml(c.contacts.location)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-contact-hours">Hours</label>
            <input id="cms-contact-hours" class="admin-input" value="${escapeHtml(c.contacts.hours)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="cms-footer-copy">Footer Copyright</label>
            <input id="cms-footer-copy" class="admin-input" value="${escapeHtml(cp.footerCopy)}" />
          </div>
        </div>
      </div>
    `;

    const bindInput = (id, setter) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        setter(e.target.value);
        this.persistAndSync();
      });
    };

    bindInput('cms-brand', (v) => (this.config.brand = v));
    bindInput('cms-header-cta', (v) => (this.config.copy.headerCtaText = v));
    bindInput('cms-price', (v) => (this.config.price = Math.max(0, Number(v) || 0)));
    bindInput('cms-currency', (v) => (this.config.currency = v || '$'));
    bindInput('cms-logo-url', (v) => (this.config.media.logoUrl = v));
    bindInput('cms-hero-img-url', (v) => (this.config.media.heroImageUrl = v));
    bindInput('cms-hero-kicker', (v) => (this.config.copy.heroKicker = v));
    bindInput('cms-hero-title', (v) => (this.config.copy.heroTitle = v));
    bindInput('cms-hero-sub', (v) => (this.config.copy.heroSubtitle = v));
    bindInput('cms-hero-cta1', (v) => (this.config.copy.heroPrimaryBtnText = v));
    bindInput('cms-hero-cta2', (v) => (this.config.copy.heroSecondaryBtnText = v));
    bindInput('cms-feat-kicker', (v) => (this.config.copy.featuresKicker = v));
    bindInput('cms-feat-title', (v) => (this.config.copy.featuresTitle = v));
    bindInput('cms-feat-lead', (v) => (this.config.copy.featuresLead = v));
    bindInput('cms-order-title', (v) => (this.config.copy.orderTitle = v));
    bindInput('cms-order-lead', (v) => (this.config.copy.orderLead = v));
    bindInput('cms-order-summary-title', (v) => (this.config.copy.orderSummaryTitle = v));
    bindInput('cms-order-submit', (v) => (this.config.copy.orderSubmitText = v));
    bindInput('cms-label-name', (v) => (this.config.copy.orderNameLabel = v));
    bindInput('cms-label-contact', (v) => (this.config.copy.orderContactLabel = v));
    bindInput('cms-contact-email', (v) => (this.config.contacts.email = v));
    bindInput('cms-contact-phone', (v) => (this.config.contacts.phone = v));
    bindInput('cms-contact-loc', (v) => (this.config.contacts.location = v));
    bindInput('cms-contact-hours', (v) => (this.config.contacts.hours = v));
    bindInput('cms-footer-copy', (v) => (this.config.copy.footerCopy = v));

    const bindImageUpload = (fileInputId, urlInputId, targetKey) => {
      document.getElementById(fileInputId)?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          this.config.media[targetKey] = dataUrl;
          const urlInput = document.getElementById(urlInputId);
          if (urlInput) urlInput.value = dataUrl;
          this.persistAndSync();
        };
        reader.readAsDataURL(file);
      });
    };

    bindImageUpload('cms-logo-file', 'cms-logo-url', 'logoUrl');
    bindImageUpload('cms-hero-img-file', 'cms-hero-img-url', 'heroImageUrl');

    document.getElementById('cms-logo-clear')?.addEventListener('click', () => {
      this.config.media.logoUrl = '';
      const el = document.getElementById('cms-logo-url');
      if (el) el.value = '';
      this.persistAndSync();
    });

    document.getElementById('cms-hero-img-clear')?.addEventListener('click', () => {
      this.config.media.heroImageUrl = '';
      const el = document.getElementById('cms-hero-img-url');
      if (el) el.value = '';
      this.persistAndSync();
    });

    this.renderTextsEditor();
    this.renderImagesEditor();
    this.renderCustomButtonsEditor();
    this.renderBlocksEditor();
    this.renderFeaturesEditor();

    document.getElementById('cms-add-text')?.addEventListener('click', () => {
      const count = (this.config.customTexts || []).length;
      if (!Array.isArray(this.config.customTexts)) this.config.customTexts = [];
      this.config.customTexts.push({
        id: `txt_${Date.now()}`,
        tag: 'p',
        text: `Custom text block ${count + 1} — drag anywhere or resize corner.`,
        fontSize: 18,
        fontWeight: 500,
        color: '',
        widthPercent: 38,
        xPercent: Math.min(84, 34 + (count % 3) * 10),
        yPercent: this.computeViewportSpawnY((count % 3) * 2.5),
      });
      this.persistAndSync();
      this.renderTextsEditor();
    });

    document
      .getElementById('cms-reset-text-positions')
      ?.addEventListener('click', () => {
        this.sections?.resetAllTextPositions();
        this.persistAndSync();
        this.renderTextsEditor();
      });

    document
      .getElementById('cms-add-image-file')
      ?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const count = (this.config.customImages || []).length;
          if (!Array.isArray(this.config.customImages)) this.config.customImages = [];
          this.config.customImages.push({
            id: `img_${Date.now()}`,
            src: dataUrl,
            alt: file.name.replace(/\.[^.]+$/, '') || 'Uploaded image',
            widthPercent: 26,
            aspectRatio: 'auto',
            borderRadius: 12,
            xPercent: Math.min(82, 54 + (count % 3) * 8),
            yPercent: this.computeViewportSpawnY((count % 3) * 2.5),
          });
          this.persistAndSync();
          this.renderImagesEditor();
          e.target.value = '';
        };
        reader.readAsDataURL(file);
      });

    document
      .getElementById('cms-add-image-url-btn')
      ?.addEventListener('click', () => {
        const count = (this.config.customImages || []).length;
        if (!Array.isArray(this.config.customImages)) this.config.customImages = [];
        this.config.customImages.push({
          id: `img_${Date.now()}`,
          src: 'https://picsum.photos/seed/aether/800/500',
          alt: `Showcase image ${count + 1}`,
          widthPercent: 26,
          aspectRatio: '16/9',
          borderRadius: 12,
          xPercent: Math.min(82, 54 + (count % 3) * 8),
          yPercent: this.computeViewportSpawnY((count % 3) * 2.5),
        });
        this.persistAndSync();
        this.renderImagesEditor();
      });

    document
      .getElementById('cms-reset-image-positions')
      ?.addEventListener('click', () => {
        this.sections?.resetAllImagePositions();
        this.persistAndSync();
        this.renderImagesEditor();
      });

    document.getElementById('cms-add-btn')?.addEventListener('click', () => {
      const count = (this.config.customButtons || []).length;
      if (!Array.isArray(this.config.customButtons)) this.config.customButtons = [];

      this.config.customButtons.push({
        id: `btn_${Date.now()}`,
        label: `Action ${count + 1}`,
        href: '#order',
        style: count % 2 === 0 ? 'primary' : 'secondary',
        placement: 'hero',
        xPercent: Math.min(86, 32 + (count % 4) * 12),
        yPercent: this.computeViewportSpawnY((count % 3) * 2.5),
        mobileLayout: 'stack',
      });
      this.persistAndSync();
      this.renderCustomButtonsEditor();
    });

    document
      .getElementById('cms-reset-btn-positions')
      ?.addEventListener('click', () => {
        if (Array.isArray(this.config.customButtons)) {
          this.config.customButtons.forEach((b) => {
            delete b.widthPercent;
            delete b.heightPx;
          });
        }
        this.sections?.resetAllButtonPositions();
        this.persistAndSync();
        this.renderCustomButtonsEditor();
      });

    document
      .getElementById('cms-reset-block-positions')
      ?.addEventListener('click', () => {
        this.sections?.resetAllBlockPositions();
        this.persistAndSync();
        this.renderBlocksEditor();
      });

    document.getElementById('cms-add-feature')?.addEventListener('click', () => {
      const nextIdx = String((this.config.features?.length || 0) + 1).padStart(2, '0');
      this.config.features.push({
        index: nextIdx,
        category: 'Engineering',
        title: 'New Product Feature',
        metric: 'Key Spec · Value',
        body: 'Describe this engineering advantage or product specification.',
        hotspotId: this.config.hotspots?.[0]?.id || '',
        spanWide: false,
        imageUrl: '',
      });
      this.persistAndSync();
      this.renderFeaturesEditor();
    });
  }

  renderTextsEditor() {
    const host = document.getElementById('cms-texts-list');
    if (!host) return;
    host.innerHTML = '';

    const defaultMeta = [
      { key: 'default:hero-kicker', label: 'Hero Kicker' },
      { key: 'default:hero-title', label: 'Hero Headline' },
      { key: 'default:hero-subtitle', label: 'Hero Subtitle' },
      { key: 'default:features-kicker', label: 'Features Kicker' },
      { key: 'default:features-title', label: 'Features Heading' },
      { key: 'default:features-lead', label: 'Features Lead' },
      { key: 'default:order-kicker', label: 'Order Kicker' },
      { key: 'default:order-title', label: 'Order Heading' },
      { key: 'default:order-lead', label: 'Order Lead' },
      { key: 'default:footer-copy', label: 'Footer Copyright' },
    ];

    const textPos = this.config.textPositions || {};
    const hiddenMap = this.config.hiddenElements || {};

    // Moved default text block cards (with live X%, Y%, Width%, Reset, Hide/Show)
    Object.entries(textPos).forEach(([key, pos]) => {
      const meta = defaultMeta.find((m) => m.key === key);
      const isHidden = Boolean(hiddenMap[key]);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(meta?.label || pos.label || key)} (Page Text)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="admin-chip-btn" data-toggle-hide-text="${escapeHtml(key)}">${isHidden ? 'Restore' : 'Hide'}</button>
            <button type="button" class="admin-chip-btn" data-reset-def-text="${escapeHtml(key)}">Reset</button>
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-text-key="${escapeHtml(key)}" data-def-text-field="xPercent" value="${Number(pos.xPercent).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-text-key="${escapeHtml(key)}" data-def-text-field="yPercent" value="${Number(pos.yPercent).toFixed(1)}" />
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Width (%)</label>
          <input type="number" min="6" max="92" step="0.5" class="admin-input tabular" data-def-text-key="${escapeHtml(key)}" data-def-text-field="widthPercent" placeholder="Auto" value="${pos.widthPercent ? Number(pos.widthPercent).toFixed(1) : ''}" />
        </div>
      `;

      card.querySelectorAll('[data-def-text-field]').forEach((input) => {
        input.addEventListener('input', (e) => {
          const field = e.target.dataset.defTextField;
          const parsed = parseFloat(e.target.value);
          if (field === 'widthPercent') {
            pos.widthPercent = Number.isFinite(parsed)
              ? Math.min(92, Math.max(6, Math.round(parsed * 10) / 10))
              : undefined;
          } else {
            pos.inFlow = false;
            pos[field] = Number.isFinite(parsed)
              ? Math.min(99.5, Math.max(0.5, Math.round(parsed * 10) / 10))
              : 50;
          }
          this.persistAndSync();
        });
      });

      card
        .querySelector(`[data-toggle-hide-text="${key}"]`)
        ?.addEventListener('click', () => {
          if (!this.config.hiddenElements) this.config.hiddenElements = {};
          this.config.hiddenElements[key] = !this.config.hiddenElements[key];
          this.persistAndSync();
          this.renderTextsEditor();
        });

      card
        .querySelector(`[data-reset-def-text="${key}"]`)
        ?.addEventListener('click', () => {
          delete this.config.textPositions[key];
          this.persistAndSync();
          this.renderTextsEditor();
        });

      host.appendChild(card);
    });

    // Custom text block cards
    const customTexts = this.config.customTexts || [];
    customTexts.forEach((txt, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">Text Block #${idx + 1}</span>
          <button type="button" class="admin-chip-btn is-danger" data-del-txt="${idx}">Delete</button>
        </div>
        <div class="admin-field">
          <label class="admin-label">Text Content</label>
          <textarea class="admin-textarea" data-txt-field="text">${escapeHtml(txt.text)}</textarea>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Style Tag</label>
            <select class="admin-select" data-txt-field="tag">
              <option value="h2" ${txt.tag === 'h2' ? 'selected' : ''}>Heading (H2)</option>
              <option value="h3" ${txt.tag === 'h3' ? 'selected' : ''}>Subheading (H3)</option>
              <option value="p" ${txt.tag === 'p' ? 'selected' : ''}>Paragraph</option>
              <option value="span" ${txt.tag === 'span' ? 'selected' : ''}>Kicker / Label</option>
            </select>
          </div>
          <div class="admin-field">
            <label class="admin-label">Font Size (px)</label>
            <input type="number" min="11" max="72" class="admin-input tabular" data-txt-field="fontSize" value="${Number(txt.fontSize || 18)}" />
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Weight</label>
            <select class="admin-select" data-txt-field="fontWeight">
              <option value="400" ${Number(txt.fontWeight) === 400 ? 'selected' : ''}>Regular (400)</option>
              <option value="500" ${Number(txt.fontWeight) === 500 ? 'selected' : ''}>Medium (500)</option>
              <option value="600" ${Number(txt.fontWeight) === 600 ? 'selected' : ''}>Semibold (600)</option>
              <option value="700" ${Number(txt.fontWeight) === 700 ? 'selected' : ''}>Bold (700)</option>
            </select>
          </div>
          <div class="admin-field">
            <label class="admin-label">Width (%)</label>
            <input type="number" min="8" max="92" step="0.5" class="admin-input tabular" data-txt-id="${escapeHtml(txt.id)}" data-txt-field="widthPercent" value="${Number(txt.widthPercent || 38).toFixed(1)}" />
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-txt-id="${escapeHtml(txt.id)}" data-txt-field="xPercent" value="${Number(txt.xPercent ?? 45).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-txt-id="${escapeHtml(txt.id)}" data-txt-field="yPercent" value="${Number(txt.yPercent ?? 18).toFixed(1)}" />
          </div>
        </div>
        <div class="admin-color-row">
          <div>
            <div class="admin-label">Custom Color</div>
            <div class="admin-mono-val">${escapeHtml(txt.color || 'Theme Default')}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="color" data-txt-field="color" value="${escapeHtml(txt.color || this.config.theme?.textPrimary || '#f2f5fa')}" />
            <button type="button" class="admin-chip-btn" data-clear-txt-color="${idx}">Auto</button>
          </div>
        </div>
      `;

      card.querySelectorAll('[data-txt-field]').forEach((input) => {
        const ev = input.tagName === 'SELECT' ? 'change' : 'input';
        input.addEventListener(ev, (e) => {
          const field = e.target.dataset.txtField;
          if (field === 'fontSize') {
            txt.fontSize = Math.min(72, Math.max(11, Number(e.target.value) || 18));
          } else if (field === 'fontWeight') {
            txt.fontWeight = Number(e.target.value) || 500;
          } else if (field === 'widthPercent') {
            const p = parseFloat(e.target.value);
            txt.widthPercent = Number.isFinite(p) ? Math.min(92, Math.max(8, p)) : 38;
          } else if (field === 'xPercent' || field === 'yPercent') {
            const p = parseFloat(e.target.value);
            txt[field] = Number.isFinite(p) ? Math.min(99.5, Math.max(0.5, p)) : 50;
          } else {
            txt[field] = e.target.value;
          }
          this.persistAndSync();
        });
      });

      card
        .querySelector(`[data-clear-txt-color="${idx}"]`)
        ?.addEventListener('click', () => {
          txt.color = '';
          this.persistAndSync();
          this.renderTextsEditor();
        });

      card.querySelector(`[data-del-txt="${idx}"]`)?.addEventListener('click', () => {
        this.config.customTexts.splice(idx, 1);
        this.persistAndSync();
        this.renderTextsEditor();
      });

      host.appendChild(card);
    });

    // Compact visibility toggle panel for existing default page text blocks
    const visCard = document.createElement('div');
    visCard.className = 'admin-item-card';
    visCard.innerHTML = `
      <div class="admin-item-head">
        <span class="admin-item-title">Default Page Text Blocks Visibility</span>
      </div>
      ${defaultMeta
        .map((m) => {
          const isHidden = Boolean(hiddenMap[m.key]);
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="admin-hint" style="color:${isHidden ? 'var(--text-muted)' : 'var(--text-secondary)'};">${escapeHtml(m.label)}</span>
              <button type="button" class="admin-chip-btn ${isHidden ? 'is-accent' : ''}" data-vis-text-key="${escapeHtml(m.key)}">${isHidden ? 'Restore' : 'Hide'}</button>
            </div>
          `;
        })
        .join('')}
    `;
    visCard.querySelectorAll('[data-vis-text-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.visTextKey;
        if (!this.config.hiddenElements) this.config.hiddenElements = {};
        this.config.hiddenElements[key] = !this.config.hiddenElements[key];
        this.persistAndSync();
        this.renderTextsEditor();
      });
    });
    host.appendChild(visCard);
  }

  renderImagesEditor() {
    const host = document.getElementById('cms-images-list');
    if (!host) return;
    host.innerHTML = '';

    const imgPos = this.config.imagePositions || {};
    const hiddenMap = this.config.hiddenElements || {};

    // Default images (Hero Media & Brand Logo) when active or moved/hidden
    const defImages = [];
    if (this.config.media?.heroImageUrl || imgPos['default:hero-media'] || hiddenMap['default:hero-media']) {
      defImages.push({ key: 'default:hero-media', label: 'Hero Product Image' });
    }
    if (this.config.media?.logoUrl || imgPos['default:brand-logo'] || hiddenMap['default:brand-logo']) {
      defImages.push({ key: 'default:brand-logo', label: 'Brand Logo Image' });
    }

    defImages.forEach(({ key, label }) => {
      const pos = imgPos[key] || { xPercent: 50, yPercent: 18, widthPercent: '' };
      const isHidden = Boolean(hiddenMap[key]);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(label)} (Default Image)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="admin-chip-btn" data-toggle-hide-img="${escapeHtml(key)}">${isHidden ? 'Restore' : 'Hide'}</button>
            ${imgPos[key] ? `<button type="button" class="admin-chip-btn" data-reset-def-img="${escapeHtml(key)}">Reset Pos</button>` : ''}
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-img-key="${escapeHtml(key)}" data-def-img-field="xPercent" value="${Number(pos.xPercent).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-img-key="${escapeHtml(key)}" data-def-img-field="yPercent" value="${Number(pos.yPercent).toFixed(1)}" />
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Width (%)</label>
          <input type="number" min="6" max="92" step="0.5" class="admin-input tabular" data-def-img-key="${escapeHtml(key)}" data-def-img-field="widthPercent" placeholder="Auto" value="${pos.widthPercent ? Number(pos.widthPercent).toFixed(1) : ''}" />
        </div>
      `;

      card.querySelectorAll('[data-def-img-field]').forEach((input) => {
        input.addEventListener('input', (e) => {
          const field = e.target.dataset.defImgField;
          const parsed = parseFloat(e.target.value);
          if (!this.config.imagePositions) this.config.imagePositions = {};
          if (!this.config.imagePositions[key]) {
            this.config.imagePositions[key] = {
              xPercent: 50,
              yPercent: 18,
              label,
            };
          }
          const target = this.config.imagePositions[key];
          if (field === 'widthPercent') {
            target.widthPercent = Number.isFinite(parsed)
              ? Math.min(92, Math.max(6, Math.round(parsed * 10) / 10))
              : undefined;
          } else {
            target.inFlow = false;
            target[field] = Number.isFinite(parsed)
              ? Math.min(99.5, Math.max(0.5, Math.round(parsed * 10) / 10))
              : 50;
          }
          this.persistAndSync();
        });
      });

      card
        .querySelector(`[data-toggle-hide-img="${key}"]`)
        ?.addEventListener('click', () => {
          if (!this.config.hiddenElements) this.config.hiddenElements = {};
          this.config.hiddenElements[key] = !this.config.hiddenElements[key];
          this.persistAndSync();
          this.renderImagesEditor();
        });

      card
        .querySelector(`[data-reset-def-img="${key}"]`)
        ?.addEventListener('click', () => {
          delete this.config.imagePositions[key];
          this.persistAndSync();
          this.renderImagesEditor();
        });

      host.appendChild(card);
    });

    // Custom Image Cards
    const customImages = this.config.customImages || [];
    if (!customImages.length && !defImages.length) {
      host.innerHTML =
        '<p class="admin-hint">Upload an image or click + URL Image to add a resizable, draggable image anywhere on the page.</p>';
      return;
    }

    customImages.forEach((img, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(img.alt || `Image #${idx + 1}`)}</span>
          <button type="button" class="admin-chip-btn is-danger" data-del-img="${idx}">Delete</button>
        </div>
        <div class="admin-field">
          <label class="admin-label">Image URL or DataURL</label>
          <input class="admin-input" data-img-field="src" value="${escapeHtml(img.src)}" />
        </div>
        <div class="admin-field-row">
          <label class="admin-file-btn">
            Replace File
            <input type="file" accept="image/*" data-replace-img="${idx}" />
          </label>
          <div class="admin-field">
            <label class="admin-label">Alt Text</label>
            <input class="admin-input" data-img-field="alt" value="${escapeHtml(img.alt || '')}" />
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Width (%)</label>
            <input type="number" min="6" max="92" step="0.5" class="admin-input tabular" data-img-id="${escapeHtml(img.id)}" data-img-field="widthPercent" value="${Number(img.widthPercent ?? 24).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Aspect Ratio</label>
            <select class="admin-select" data-img-field="aspectRatio">
              <option value="auto" ${img.aspectRatio === 'auto' ? 'selected' : ''}>Natural (Auto)</option>
              <option value="16/9" ${img.aspectRatio === '16/9' ? 'selected' : ''}>16 : 9</option>
              <option value="4/3" ${img.aspectRatio === '4/3' ? 'selected' : ''}>4 : 3</option>
              <option value="1/1" ${img.aspectRatio === '1/1' ? 'selected' : ''}>1 : 1 Square</option>
              <option value="3/4" ${img.aspectRatio === '3/4' ? 'selected' : ''}>3 : 4 Portrait</option>
            </select>
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-img-id="${escapeHtml(img.id)}" data-img-field="xPercent" value="${Number(img.xPercent ?? 70).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-img-id="${escapeHtml(img.id)}" data-img-field="yPercent" value="${Number(img.yPercent ?? 18).toFixed(1)}" />
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label"><span>Corner Radius (px)</span><span class="admin-mono-val">${Number(img.borderRadius ?? 12)}px</span></label>
          <input type="range" min="0" max="48" step="1" class="admin-range" data-img-field="borderRadius" value="${Number(img.borderRadius ?? 12)}" />
        </div>
      `;

      card.querySelectorAll('[data-img-field]').forEach((input) => {
        const ev = input.tagName === 'SELECT' ? 'change' : 'input';
        input.addEventListener(ev, (e) => {
          const field = e.target.dataset.imgField;
          if (field === 'widthPercent') {
            const p = parseFloat(e.target.value);
            img.widthPercent = Number.isFinite(p) ? Math.min(92, Math.max(6, p)) : 24;
          } else if (field === 'xPercent' || field === 'yPercent') {
            const p = parseFloat(e.target.value);
            img[field] = Number.isFinite(p) ? Math.min(99.5, Math.max(0.5, p)) : 50;
          } else if (field === 'borderRadius') {
            img.borderRadius = Math.min(48, Math.max(0, Number(e.target.value) || 0));
          } else {
            img[field] = e.target.value;
          }
          if (field === 'alt') {
            card.querySelector('.admin-item-title').textContent =
              e.target.value || `Image #${idx + 1}`;
          }
          this.persistAndSync();
        });
      });

      card.querySelector(`[data-replace-img="${idx}"]`)?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          img.src = String(reader.result || '');
          const srcInput = card.querySelector('[data-img-field="src"]');
          if (srcInput) srcInput.value = img.src;
          this.persistAndSync();
        };
        reader.readAsDataURL(file);
      });

      card.querySelector(`[data-del-img="${idx}"]`)?.addEventListener('click', () => {
        this.config.customImages.splice(idx, 1);
        this.persistAndSync();
        this.renderImagesEditor();
      });

      host.appendChild(card);
    });
  }

  renderCustomButtonsEditor() {
    const host = document.getElementById('cms-custom-buttons-list');
    if (!host) return;
    if (!this.config.buttonPositions) this.config.buttonPositions = {};
    const customBtns = this.config.customButtons || [];

    const defaultMeta = [
      { key: 'default:header-cta', label: 'Header CTA Button' },
      { key: 'default:hero-primary', label: 'Hero Primary Button' },
      { key: 'default:hero-inspect', label: 'Hero Secondary Button' },
      { key: 'default:order-submit', label: 'Order Submit Button' },
    ];
    document.querySelectorAll('[data-cms-btn-key^="default:feature-inspect-"]').forEach((el) => {
      const k = el.dataset.cmsBtnKey;
      if (k && !defaultMeta.some((m) => m.key === k)) {
        defaultMeta.push({ key: k, label: `Feature Inspect (${k.replace('default:feature-inspect-', '')})` });
      }
    });
    Object.keys(this.config.buttonPositions).forEach((k) => {
      if (!defaultMeta.some((m) => m.key === k)) {
        defaultMeta.push({
          key: k,
          label: this.config.buttonPositions[k]?.label || k,
        });
      }
    });

    host.innerHTML = '';

    // All page buttons (allowing Width %, Height px, and X%/Y% when moved)
    defaultMeta.forEach(({ key, label }) => {
      const pos = this.config.buttonPositions[key] || null;
      const isFree = Boolean(pos && !pos.inFlow);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(pos?.label || label)} (Page Button)</span>
          <div style="display:flex;gap:6px;">
            ${pos?.widthPercent || pos?.heightPx ? `<button type="button" class="admin-chip-btn" data-reset-def-size="${escapeHtml(key)}">Auto Size</button>` : ''}
            ${isFree ? `<button type="button" class="admin-chip-btn" data-reset-def-key="${escapeHtml(key)}">Reset Pos</button>` : ''}
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Width (%)</label>
            <input type="number" min="4" max="96" step="0.5" class="admin-input tabular" data-def-btn-key="${escapeHtml(key)}" data-def-field="widthPercent" placeholder="Auto" value="${pos?.widthPercent ? Number(pos.widthPercent).toFixed(1) : ''}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Height (px)</label>
            <input type="number" min="26" max="240" step="1" class="admin-input tabular" data-def-btn-key="${escapeHtml(key)}" data-def-field="heightPx" placeholder="Auto" value="${pos?.heightPx ? Math.round(Number(pos.heightPx)) : ''}" />
          </div>
        </div>
        ${
          isFree
            ? `<div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X Position (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-btn-key="${escapeHtml(key)}" data-def-field="xPercent" value="${Number(pos.xPercent).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y Position (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-btn-key="${escapeHtml(key)}" data-def-field="yPercent" value="${Number(pos.yPercent).toFixed(1)}" />
          </div>
        </div>`
            : ''
        }
      `;

      card.querySelectorAll('[data-def-field]').forEach((input) => {
        input.addEventListener('input', (e) => {
          const field = e.target.dataset.defField;
          const parsed = parseFloat(e.target.value);
          if (!this.config.buttonPositions[key]) {
            this.config.buttonPositions[key] = {
              xPercent: 50,
              yPercent: 50,
              inFlow: true,
              label,
            };
          }
          const targetPos = this.config.buttonPositions[key];
          if (field === 'widthPercent') {
            targetPos.widthPercent = Number.isFinite(parsed)
              ? Math.min(96, Math.max(4, Math.round(parsed * 10) / 10))
              : undefined;
          } else if (field === 'heightPx') {
            targetPos.heightPx = Number.isFinite(parsed)
              ? Math.min(240, Math.max(26, Math.round(parsed)))
              : undefined;
          } else {
            targetPos[field] = Number.isFinite(parsed)
              ? Math.min(99.5, Math.max(0.5, Math.round(parsed * 10) / 10))
              : 50;
          }
          this.persistAndSync();
        });
      });

      card.querySelector(`[data-reset-def-size="${key}"]`)?.addEventListener('click', () => {
        const targetPos = this.config.buttonPositions[key];
        if (targetPos) {
          delete targetPos.widthPercent;
          delete targetPos.heightPx;
          if (targetPos.inFlow) {
            delete this.config.buttonPositions[key];
          }
        }
        this.persistAndSync();
        this.renderCustomButtonsEditor();
      });

      card.querySelector(`[data-reset-def-key="${key}"]`)?.addEventListener('click', () => {
        const targetPos = this.config.buttonPositions[key];
        if (targetPos && (targetPos.widthPercent || targetPos.heightPx)) {
          targetPos.inFlow = true;
        } else {
          delete this.config.buttonPositions[key];
        }
        this.persistAndSync();
        this.renderCustomButtonsEditor();
      });

      host.appendChild(card);
    });

    customBtns.forEach((btn, idx) => {
      const xVal = Number(btn.xPercent ?? 50).toFixed(1);
      const yVal = Number(btn.yPercent ?? 50).toFixed(1);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(btn.label || 'Custom Button')}</span>
          <div style="display:flex;gap:6px;">
            ${btn.widthPercent || btn.heightPx ? `<button type="button" class="admin-chip-btn" data-reset-btn-size="${idx}">Auto Size</button>` : ''}
            <button type="button" class="admin-chip-btn is-danger" data-del-btn="${idx}">Delete</button>
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Button Text</label>
            <input class="admin-input" data-btn-field="label" value="${escapeHtml(btn.label)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Link / Target</label>
            <input class="admin-input" data-btn-field="href" placeholder="#order or https://..." value="${escapeHtml(btn.href)}" />
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Style</label>
            <select class="admin-select" data-btn-field="style">
              <option value="primary" ${btn.style === 'primary' ? 'selected' : ''}>Primary</option>
              <option value="secondary" ${btn.style === 'secondary' ? 'selected' : ''}>Secondary</option>
              <option value="ghost" ${btn.style === 'ghost' ? 'selected' : ''}>Ghost</option>
            </select>
          </div>
          <div class="admin-field">
            <label class="admin-label">Mobile Stack Section</label>
            <select class="admin-select" data-btn-field="placement">
              <option value="hero" ${btn.placement === 'hero' ? 'selected' : ''}>Hero</option>
              <option value="features" ${btn.placement === 'features' ? 'selected' : ''}>Features</option>
              <option value="order" ${btn.placement === 'order' ? 'selected' : ''}>Order</option>
            </select>
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Width (%)</label>
            <input type="number" min="4" max="96" step="0.5" class="admin-input tabular" data-btn-id="${escapeHtml(btn.id)}" data-btn-field="widthPercent" placeholder="Auto" value="${btn.widthPercent ? Number(btn.widthPercent).toFixed(1) : ''}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Height (px)</label>
            <input type="number" min="26" max="240" step="1" class="admin-input tabular" data-btn-id="${escapeHtml(btn.id)}" data-btn-field="heightPx" placeholder="Auto" value="${btn.heightPx ? Math.round(Number(btn.heightPx)) : ''}" />
          </div>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X Position (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-btn-id="${escapeHtml(btn.id)}" data-btn-field="xPercent" value="${xVal}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y Position (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-btn-id="${escapeHtml(btn.id)}" data-btn-field="yPercent" value="${yVal}" />
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Mobile Layout (&lt;768px)</label>
          <select class="admin-select" data-btn-field="mobileLayout">
            <option value="stack" ${btn.mobileLayout !== 'proportional' ? 'selected' : ''}>Clean Mobile Stack</option>
            <option value="proportional" ${btn.mobileLayout === 'proportional' ? 'selected' : ''}>Keep Proportional X% / Y%</option>
          </select>
        </div>
      `;

      card.querySelectorAll('[data-btn-field]').forEach((input) => {
        const ev = input.tagName === 'SELECT' ? 'change' : 'input';
        input.addEventListener(ev, (e) => {
          const field = e.target.dataset.btnField;
          if (field === 'xPercent' || field === 'yPercent') {
            const parsed = parseFloat(e.target.value);
            btn[field] = Number.isFinite(parsed)
              ? Math.min(99.5, Math.max(0.5, Math.round(parsed * 10) / 10))
              : 50;
          } else if (field === 'widthPercent') {
            const parsed = parseFloat(e.target.value);
            btn.widthPercent = Number.isFinite(parsed)
              ? Math.min(96, Math.max(4, Math.round(parsed * 10) / 10))
              : undefined;
          } else if (field === 'heightPx') {
            const parsed = parseFloat(e.target.value);
            btn.heightPx = Number.isFinite(parsed)
              ? Math.min(240, Math.max(26, Math.round(parsed)))
              : undefined;
          } else {
            btn[field] = e.target.value;
          }
          if (field === 'label') {
            card.querySelector('.admin-item-title').textContent =
              e.target.value || 'Custom Button';
          }
          this.persistAndSync();
        });
      });

      card.querySelector('[data-reset-btn-size]')?.addEventListener('click', () => {
        delete btn.widthPercent;
        delete btn.heightPx;
        this.persistAndSync();
        this.renderCustomButtonsEditor();
      });

      card.querySelector('[data-del-btn]')?.addEventListener('click', () => {
        this.config.customButtons.splice(idx, 1);
        this.persistAndSync();
        this.renderCustomButtonsEditor();
      });

      host.appendChild(card);
    });
  }

  renderBlocksEditor() {
    const host = document.getElementById('cms-blocks-list');
    if (!host) return;
    host.innerHTML = '';

    const blockMeta = [
      { key: 'default:header-nav', label: 'Header Navigation (header-nav)' },
      { key: 'default:features-grid', label: 'Features Grid (features-grid)' },
      { key: 'default:order-summary', label: 'Order Summary Card' },
      { key: 'default:order-form', label: 'Order Form Card' },
      { key: 'default:contacts-grid', label: 'Contacts Grid' },
      { key: 'default:footer-block', label: 'Site Footer' },
    ];

    const blockPos = this.config.blockPositions || {};
    const hiddenMap = this.config.hiddenElements || {};

    const keysToShow = new Set([
      ...blockMeta.map((b) => b.key),
      ...Object.keys(blockPos),
    ]);

    keysToShow.forEach((key) => {
      const meta = blockMeta.find((b) => b.key === key);
      const pos = blockPos[key] || null;
      const isFree = Boolean(pos && !pos.inFlow);
      const isHidden = Boolean(hiddenMap[key]);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(meta?.label || pos?.label || key)}</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="admin-chip-btn" data-toggle-hide-block="${escapeHtml(key)}">${isHidden ? 'Restore' : 'Hide'}</button>
            ${pos ? `<button type="button" class="admin-chip-btn" data-reset-def-block="${escapeHtml(key)}">Reset</button>` : ''}
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Width (%)</label>
          <input type="number" min="10" max="100" step="0.5" class="admin-input tabular" data-def-block-key="${escapeHtml(key)}" data-def-block-field="widthPercent" placeholder="Auto" value="${pos?.widthPercent ? Number(pos.widthPercent).toFixed(1) : ''}" />
        </div>
        ${
          isFree
            ? `<div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">X (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-block-key="${escapeHtml(key)}" data-def-block-field="xPercent" value="${Number(pos.xPercent).toFixed(1)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Y (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="admin-input tabular" data-def-block-key="${escapeHtml(key)}" data-def-block-field="yPercent" value="${Number(pos.yPercent).toFixed(1)}" />
          </div>
        </div>`
            : ''
        }
      `;

      card.querySelectorAll('[data-def-block-field]').forEach((input) => {
        input.addEventListener('input', (e) => {
          const field = e.target.dataset.defBlockField;
          const parsed = parseFloat(e.target.value);
          if (!this.config.blockPositions) this.config.blockPositions = {};
          if (!this.config.blockPositions[key]) {
            this.config.blockPositions[key] = {
              xPercent: 50,
              yPercent: 50,
              inFlow: true,
              label: meta?.label || key,
            };
          }
          const target = this.config.blockPositions[key];
          if (field === 'widthPercent') {
            target.widthPercent = Number.isFinite(parsed)
              ? Math.min(100, Math.max(10, Math.round(parsed * 10) / 10))
              : undefined;
          } else {
            target.inFlow = false;
            target[field] = Number.isFinite(parsed)
              ? Math.min(99.5, Math.max(0.5, Math.round(parsed * 10) / 10))
              : 50;
          }
          this.persistAndSync();
        });
      });

      card.querySelector(`[data-toggle-hide-block="${key}"]`)?.addEventListener('click', () => {
        if (!this.config.hiddenElements) this.config.hiddenElements = {};
        this.config.hiddenElements[key] = !this.config.hiddenElements[key];
        this.persistAndSync();
        this.renderBlocksEditor();
      });

      card.querySelector(`[data-reset-def-block="${key}"]`)?.addEventListener('click', () => {
        delete this.config.blockPositions[key];
        this.persistAndSync();
        this.renderBlocksEditor();
      });

      host.appendChild(card);
    });

    this.renderPartsEditor(host);
  }

  getFeaturePartMeta() {
    const hotspots = this.config.hotspots || [];
    return (this.config.features || []).flatMap((feat, idx) => {
      const featureNo = idx + 1;
      const parts = [
        ['card', 'Card'],
        ['top', 'Top Row'],
        ['index', 'Category'],
        ['metric', 'Metric'],
        ['title', 'Title'],
        ['body', 'Description'],
      ];
      if (feat.imageUrl) parts.push(['media', 'Image']);
      if (hotspots.some((h) => h.id === feat.hotspotId)) parts.push(['actions', 'Actions']);
      return parts.map(([suffix, label]) => ({
        key: `default:feature-${idx}-${suffix}`,
        label: `Feature ${featureNo}: ${label}`,
      }));
    });
  }

  renderPartsEditor(host) {
    const staticPartMeta = [
      { key: 'default:header-link-tour', label: 'Header Link: 3D Tour' },
      { key: 'default:header-link-features', label: 'Header Link: Features' },
      { key: 'default:header-link-order', label: 'Header Link: Order' },
      { key: 'default:header-link-contacts', label: 'Header Link: Contacts' },
      { key: 'default:summary-head', label: 'Order Summary: Heading' },
      { key: 'default:summary-titles', label: 'Order Summary: Titles' },
      { key: 'default:summary-sku', label: 'Order Summary: SKU' },
      { key: 'default:summary-finish', label: 'Order Summary: Finish' },
      { key: 'default:summary-breakdown', label: 'Order Summary: Price Breakdown' },
      { key: 'default:summary-row-unit', label: 'Order Summary: Unit Price Row' },
      { key: 'default:summary-row-qty', label: 'Order Summary: Quantity Row' },
      { key: 'default:summary-row-shipping', label: 'Order Summary: Shipping Row' },
      { key: 'default:summary-row-total', label: 'Order Summary: Total Row' },
      { key: 'default:summary-included', label: 'Order Summary: Included Box' },
      { key: 'default:form-finish', label: 'Order Form: Color & Finish' },
      { key: 'default:form-row', label: 'Order Form: Name and Contact Row' },
      { key: 'default:form-qty', label: 'Order Form: Quantity' },
      { key: 'default:form-name', label: 'Order Form: Name' },
      { key: 'default:form-contact', label: 'Order Form: Contact' },
      { key: 'default:form-notes', label: 'Order Form: Notes' },
      { key: 'default:contact-card-1', label: 'Contact Card: Direct Audio Concierge' },
      { key: 'default:contact-card-2', label: 'Contact Card: Listening Room & Lab' },
      { key: 'default:contact-card-3', label: 'Contact Card: Channels & Messengers' },
      { key: 'default:footer-logo', label: 'Footer: Logo' },
      { key: 'default:footer-links-block', label: 'Footer: Links Group' },
      { key: 'default:footer-link-tour', label: 'Footer Link: 3D Tour' },
      { key: 'default:footer-link-features', label: 'Footer Link: Features' },
      { key: 'default:footer-link-order', label: 'Footer Link: Order' },
      { key: 'default:footer-link-contacts', label: 'Footer Link: Contacts' },
      { key: 'default:footer-legal-block', label: 'Footer: Legal Group' },
      { key: 'default:footer-legal-warranty', label: 'Footer Legal: Warranty' },
      { key: 'default:footer-legal-shipping', label: 'Footer Legal: Shipping' },
      { key: 'default:footer-legal-privacy', label: 'Footer Legal: Privacy' },
    ];
    const partMeta = [...staticPartMeta, ...this.getFeaturePartMeta()];

    const partPos = this.config.partPositions || {};
    const hiddenMap = this.config.hiddenElements || {};

    partMeta.forEach(({ key, label }) => {
      const isHidden = Boolean(hiddenMap[key]);
      const hasPos = Boolean(partPos[key]);
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(this.config.partNames?.[key] || label)}</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="admin-chip-btn" data-toggle-hide-part>${isHidden ? 'Restore' : 'Hide'}</button>
            ${hasPos ? '<button type="button" class="admin-chip-btn" data-reset-part>Reset</button>' : ''}
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Editor name</label>
          <input type="text" class="admin-input" data-part-name value="${escapeHtml(this.config.partNames?.[key] || '')}" placeholder="${escapeHtml(label)}" />
        </div>
      `;

      card.querySelector('[data-part-name]')?.addEventListener('input', (e) => {
        if (!this.config.partNames) this.config.partNames = {};
        this.config.partNames[key] = e.target.value.trim();
        this.persistAndSync();
      });

      card.querySelector('[data-toggle-hide-part]')?.addEventListener('click', () => {
        if (!this.config.hiddenElements) this.config.hiddenElements = {};
        this.config.hiddenElements[key] = !this.config.hiddenElements[key];
        this.persistAndSync();
        this.renderBlocksEditor();
      });

      card.querySelector('[data-reset-part]')?.addEventListener('click', () => {
        if (this.config.partPositions) delete this.config.partPositions[key];
        this.persistAndSync();
        this.renderBlocksEditor();
      });

      host.appendChild(card);
    });
  }

  renderFeaturesEditor() {
    const host = document.getElementById('cms-features-list');
    if (!host) return;
    host.innerHTML = '';

    const hotspotOpts = (currentId) =>
      `<option value="">None</option>` +
      this.config.hotspots
        .map(
          (h) =>
            `<option value="${escapeHtml(h.id)}" ${h.id === currentId ? 'selected' : ''}>${escapeHtml(h.index)} · ${escapeHtml(h.title)}</option>`
        )
        .join('');

    this.config.features.forEach((feat, idx) => {
      const card = document.createElement('div');
      card.className = 'admin-item-card';
      card.innerHTML = `
        <div class="admin-item-head">
          <span class="admin-item-title">${escapeHtml(feat.index)}. ${escapeHtml(feat.title)}</span>
          <button type="button" class="admin-chip-btn is-danger" data-del-feat="${idx}">Delete</button>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">Index & Category</label>
            <input class="admin-input" data-feat-field="category" value="${escapeHtml(feat.category)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label">Metric</label>
            <input class="admin-input" data-feat-field="metric" value="${escapeHtml(feat.metric)}" />
          </div>
        </div>
        <div class="admin-field">
          <label class="admin-label">Card Title</label>
          <input class="admin-input" data-feat-field="title" value="${escapeHtml(feat.title)}" />
        </div>
        <div class="admin-field">
          <label class="admin-label">Description</label>
          <textarea class="admin-textarea" data-feat-field="body">${escapeHtml(feat.body)}</textarea>
        </div>
        <div class="admin-field-row">
          <div class="admin-field">
            <label class="admin-label">3D Hotspot Link</label>
            <select class="admin-select" data-feat-field="hotspotId">${hotspotOpts(feat.hotspotId)}</select>
          </div>
          <div class="admin-field">
            <label class="admin-label">Card Image (URL or Upload)</label>
            <div class="admin-btn-grid">
              <label class="admin-file-btn">
                Upload
                <input type="file" accept="image/*" data-feat-img-file="${idx}" />
              </label>
              <button type="button" class="admin-chip-btn" data-feat-img-clear="${idx}">Clear</button>
            </div>
          </div>
        </div>
        <input class="admin-input" data-feat-field="imageUrl" placeholder="Optional image URL" value="${escapeHtml(feat.imageUrl || '')}" />
        <label class="admin-check-row">
          <input type="checkbox" data-feat-field="spanWide" ${feat.spanWide ? 'checked' : ''} />
          <span>Wide card layout (7 columns on desktop)</span>
        </label>
      `;

      card.querySelectorAll('[data-feat-field]').forEach((el) => {
        const field = el.dataset.featField;
        const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(ev, (e) => {
          feat[field] = el.type === 'checkbox' ? Boolean(e.target.checked) : e.target.value;
          if (field === 'title') {
            card.querySelector('.admin-item-title').textContent = `${feat.index}. ${feat.title}`;
          }
          this.persistAndSync();
        });
      });

      card.querySelector(`[data-feat-img-file="${idx}"]`)?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          feat.imageUrl = String(reader.result || '');
          const input = card.querySelector('[data-feat-field="imageUrl"]');
          if (input) input.value = feat.imageUrl;
          this.persistAndSync();
        };
        reader.readAsDataURL(file);
      });

      card.querySelector(`[data-feat-img-clear="${idx}"]`)?.addEventListener('click', () => {
        feat.imageUrl = '';
        const input = card.querySelector('[data-feat-field="imageUrl"]');
        if (input) input.value = '';
        this.persistAndSync();
      });

      card.querySelector(`[data-del-feat="${idx}"]`)?.addEventListener('click', () => {
        this.config.features.splice(idx, 1);
        this.persistAndSync();
        this.renderFeaturesEditor();
      });

      host.appendChild(card);
    });
  }

  // ==========================================================================
  // TAB 2: Theme & Colors
  // ==========================================================================
  renderThemeTab() {
    const t = this.config.theme;
    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <h3 class="admin-section-title">Color Palette Customizer</h3>
          <p class="admin-hint">Updates CSS variables across the entire site and 3D HUD highlights in real time.</p>

          <div class="admin-color-row">
            <div>
              <div class="admin-label">Background Gradient Start</div>
              <div class="admin-mono-val" id="val-bgStart">${escapeHtml(t.bgStart)}</div>
            </div>
            <input id="pick-bgStart" type="color" value="${escapeHtml(t.bgStart)}" />
          </div>

          <div class="admin-color-row">
            <div>
              <div class="admin-label">Background Gradient End</div>
              <div class="admin-mono-val" id="val-bgEnd">${escapeHtml(t.bgEnd)}</div>
            </div>
            <input id="pick-bgEnd" type="color" value="${escapeHtml(t.bgEnd)}" />
          </div>

          <div class="admin-color-row">
            <div>
              <div class="admin-label">Primary Text Color</div>
              <div class="admin-mono-val" id="val-textPrimary">${escapeHtml(t.textPrimary)}</div>
            </div>
            <input id="pick-textPrimary" type="color" value="${escapeHtml(t.textPrimary)}" />
          </div>

          <div class="admin-color-row">
            <div>
              <div class="admin-label">Secondary Text Color</div>
              <div class="admin-mono-val" id="val-textSecondary">${escapeHtml(t.textSecondary)}</div>
            </div>
            <input id="pick-textSecondary" type="color" value="${escapeHtml(t.textSecondary)}" />
          </div>

          <div class="admin-color-row">
            <div>
              <div class="admin-label">Accent & Button Color</div>
              <div class="admin-mono-val" id="val-accent">${escapeHtml(t.accent)}</div>
            </div>
            <input id="pick-accent" type="color" value="${escapeHtml(t.accent)}" />
          </div>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">Configuration Backup & Restore</h3>
          <div class="admin-btn-grid">
            <button id="cms-export-json" type="button" class="admin-chip-btn is-accent">Export Config (JSON)</button>
            <label class="admin-file-btn">
              Import Config (JSON)
              <input id="cms-import-json" type="file" accept="application/json,.json" />
            </label>
          </div>
          <button id="cms-reset-default" type="button" class="admin-chip-btn is-danger">Reset to Default</button>
          <p id="cms-theme-status" class="admin-status-msg"></p>
        </div>
      </div>
    `;

    ['bgStart', 'bgEnd', 'textPrimary', 'textSecondary', 'accent'].forEach((key) => {
      document.getElementById(`pick-${key}`)?.addEventListener('input', (e) => {
        this.config.theme[key] = e.target.value;
        const readout = document.getElementById(`val-${key}`);
        if (readout) readout.textContent = e.target.value;
        this.persistAndSync();
      });
    });

    this.bindExportImportReset('cms-export-json', 'cms-import-json', 'cms-reset-default', 'cms-theme-status');
  }

  // ==========================================================================
  // TAB 3: Universal 3D Studio, Hotspots & Mesh Explode Builder
  // ==========================================================================
  renderStudioTab() {
    const m = this.config.model3d;
    const spots = this.config.hotspots || [];
    if (!spots.some((s) => s.id === this.selectedHotspotId)) {
      this.selectedHotspotId = spots[0]?.id || null;
    }
    const activeSpot = spots.find((s) => s.id === this.selectedHotspotId) || null;

    const spotSelectHtml = spots.length
      ? spots
          .map(
            (s) =>
              `<option value="${escapeHtml(s.id)}" ${s.id === this.selectedHotspotId ? 'selected' : ''}>${escapeHtml(s.index)} · ${escapeHtml(s.title)}</option>`
          )
          .join('')
      : '<option value="">No hotspots created</option>';

    const meshListHtml = this.meshNames.length
      ? this.meshNames
          .map((name) => {
            const checked = activeSpot?.targetPartIds?.includes(name) ? 'checked' : '';
            return `
              <label class="admin-check-row">
                <input type="checkbox" class="cms-mesh-check" value="${escapeHtml(name)}" ${checked} />
                <span>${escapeHtml(name)}</span>
              </label>
            `;
          })
          .join('')
      : '<p class="admin-hint">No meshes detected yet.</p>';

    const off = activeSpot?.explodeOffset || { x: 0, y: 0, z: 0 };

    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <h3 class="admin-section-title">3D Model Uploader (.glb / .gltf)</h3>
          <p class="admin-hint">Active: <strong>${escapeHtml(m.name || 'Default Model')}</strong> (${this.meshNames.length} meshes)</p>
          <div class="admin-btn-grid">
            <label class="admin-file-btn">
              Upload .glb / .gltf
              <input id="cms-glb-file" type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" />
            </label>
            <button id="cms-restore-proc" type="button" class="admin-chip-btn">Restore Headphones</button>
          </div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Model Transform & Auto-Explode</h3>
            <button id="cms-center-model" type="button" class="admin-chip-btn">Auto-Center</button>
          </div>

          <div class="admin-field">
            <label class="admin-label"><span>Scale</span><span class="admin-mono-val" id="val-scale">${Number(m.scale).toFixed(2)}</span></label>
            <input id="rng-scale" type="range" min="0.1" max="4" step="0.05" value="${m.scale}" class="admin-range" />
          </div>

          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label"><span>Pos X</span><span class="admin-mono-val" id="val-posX">${Number(m.posX).toFixed(2)}</span></label>
              <input id="rng-posX" type="range" min="-2.5" max="2.5" step="0.05" value="${m.posX}" class="admin-range" />
            </div>
            <div class="admin-field">
              <label class="admin-label"><span>Pos Y</span><span class="admin-mono-val" id="val-posY">${Number(m.posY).toFixed(2)}</span></label>
              <input id="rng-posY" type="range" min="-2.5" max="2.5" step="0.05" value="${m.posY}" class="admin-range" />
            </div>
          </div>

          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label"><span>Pos Z</span><span class="admin-mono-val" id="val-posZ">${Number(m.posZ).toFixed(2)}</span></label>
              <input id="rng-posZ" type="range" min="-2.5" max="2.5" step="0.05" value="${m.posZ}" class="admin-range" />
            </div>
            <div class="admin-field">
              <label class="admin-label"><span>Rot Y (°)</span><span class="admin-mono-val" id="val-rotY">${Math.round(m.rotY)}°</span></label>
              <input id="rng-rotY" type="range" min="-180" max="180" step="1" value="${m.rotY}" class="admin-range" />
            </div>
          </div>

          <div class="admin-field-row">
            <div class="admin-field">
              <label class="admin-label"><span>Rot X (°)</span><span class="admin-mono-val" id="val-rotX">${Math.round(m.rotX)}°</span></label>
              <input id="rng-rotX" type="range" min="-180" max="180" step="1" value="${m.rotX}" class="admin-range" />
            </div>
            <div class="admin-field">
              <label class="admin-label"><span>Rot Z (°)</span><span class="admin-mono-val" id="val-rotZ">${Math.round(m.rotZ)}°</span></label>
              <input id="rng-rotZ" type="range" min="-180" max="180" step="1" value="${m.rotZ}" class="admin-range" />
            </div>
          </div>

          <label class="admin-check-row">
            <input id="cms-auto-explode-all" type="checkbox" ${m.autoExplodeAll ? 'checked' : ''} />
            <span>Auto-Explode All Meshes radially</span>
          </label>

          <div class="admin-field">
            <label class="admin-label"><span>Auto-Explode Distance</span><span class="admin-mono-val" id="val-explodeScale">${Number(m.autoExplodeScale).toFixed(2)}</span></label>
            <input id="rng-explodeScale" type="range" min="0.1" max="1.6" step="0.05" value="${m.autoExplodeScale}" class="admin-range" />
          </div>
        </div>

        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Hotspot Placement & Explode</h3>
          </div>
          <button id="cms-add-hotspot-btn" type="button" class="admin-chip-btn ${this.isPlacementMode ? 'is-accent' : ''}">
            ${this.isPlacementMode ? 'Click 3D Model Now (Cancel)' : 'Add Hotspot (Click on 3D Model)'}
          </button>

          <div class="admin-field-row">
            <select id="cms-spot-select" class="admin-select">${spotSelectHtml}</select>
            <button id="cms-del-spot" type="button" class="admin-chip-btn is-danger" ${activeSpot ? '' : 'disabled'}>Delete Spot</button>
          </div>

          ${
            activeSpot
              ? `
            <div class="admin-item-card">
              <div class="admin-field-row">
                <div class="admin-field">
                  <label class="admin-label">Index</label>
                  <input id="spot-index" class="admin-input" value="${escapeHtml(activeSpot.index)}" />
                </div>
                <div class="admin-field">
                  <label class="admin-label">Short Label</label>
                  <input id="spot-short" class="admin-input" value="${escapeHtml(activeSpot.shortLabel)}" />
                </div>
              </div>
              <div class="admin-field">
                <label class="admin-label">Title</label>
                <input id="spot-title" class="admin-input" value="${escapeHtml(activeSpot.title)}" />
              </div>
              <div class="admin-field">
                <label class="admin-label">Spec Badge</label>
                <input id="spot-spec" class="admin-input" value="${escapeHtml(activeSpot.specBadge)}" />
              </div>
              <div class="admin-field">
                <label class="admin-label">Description</label>
                <textarea id="spot-desc" class="admin-textarea">${escapeHtml(activeSpot.description)}</textarea>
              </div>
              <div class="admin-btn-grid">
                <button id="spot-capture-cam" type="button" class="admin-chip-btn is-accent">Capture Camera View</button>
                <button id="spot-test-focus" type="button" class="admin-chip-btn">Focus / Test Spot</button>
              </div>
              <div class="admin-field">
                <label class="admin-label">Target Meshes (from scene.traverse)</label>
                <div class="admin-mesh-list">${meshListHtml}</div>
              </div>
              <label class="admin-check-row">
                <input id="spot-explode-focus" type="checkbox" ${activeSpot.explodeOnFocus ? 'checked' : ''} />
                <span>Explode targeted meshes on hotspot click</span>
              </label>
              <div class="admin-field">
                <label class="admin-label"><span>Explode Offset X</span><span class="admin-mono-val" id="val-offX">${Number(off.x).toFixed(2)}</span></label>
                <input id="rng-offX" type="range" min="-1.5" max="1.5" step="0.05" value="${off.x}" class="admin-range" />
              </div>
              <div class="admin-field">
                <label class="admin-label"><span>Explode Offset Y</span><span class="admin-mono-val" id="val-offY">${Number(off.y).toFixed(2)}</span></label>
                <input id="rng-offY" type="range" min="-1.5" max="1.5" step="0.05" value="${off.y}" class="admin-range" />
              </div>
              <div class="admin-field">
                <label class="admin-label"><span>Explode Offset Z</span><span class="admin-mono-val" id="val-offZ">${Number(off.z).toFixed(2)}</span></label>
                <input id="rng-offZ" type="range" min="-1.5" max="1.5" step="0.05" value="${off.z}" class="admin-range" />
              </div>
            </div>
          `
              : '<p class="admin-hint">Click "Add Hotspot" above and click directly on any mesh in the 3D scene.</p>'
          }
        </div>
      </div>
    `;

    // Model upload
    document.getElementById('cms-glb-file')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        this.config.model3d.type = 'glb';
        this.config.model3d.name = file.name;
        this.config.model3d.url = dataUrl;
        this.config.model3d.scale = 1;
        this.config.model3d.posX = 0;
        this.config.model3d.posY = 0;
        this.config.model3d.posZ = 0;
        this.config.model3d.rotX = 0;
        this.config.model3d.rotY = 0;
        this.config.model3d.rotZ = 0;
        this.config.hotspots = [];
        this.selectedHotspotId = null;

        this.scene3d?.loadCustomModel(dataUrl, {
          autoFit: true,
          onLoaded: ({ meshNames }) => {
            this.meshNames = meshNames || [];
            this.persistAndSync({ rebuildHotspots: true });
            this.scene3d?.resetView();
            this.renderStudioTab();
          },
        });
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('cms-restore-proc')?.addEventListener('click', () => {
      this.scene3d?.restoreProceduralModel();
      this.config.model3d = {
        ...this.config.model3d,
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
      this.meshNames = this.scene3d?.getModelMeshNames() || [];
      this.persistAndSync({ rebuildHotspots: true });
      this.renderStudioTab();
    });

    document.getElementById('cms-center-model')?.addEventListener('click', () => {
      Object.assign(this.config.model3d, {
        scale: 1,
        posX: 0,
        posY: 0,
        posZ: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      });
      this.persistAndSync({ applyTransform: true });
      this.renderStudioTab();
    });

    ['scale', 'posX', 'posY', 'posZ', 'rotX', 'rotY', 'rotZ', 'explodeScale'].forEach((key) => {
      document.getElementById(`rng-${key}`)?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        if (key === 'explodeScale') {
          this.config.model3d.autoExplodeScale = val;
        } else {
          this.config.model3d[key] = val;
        }
        const label = document.getElementById(`val-${key}`);
        if (label) {
          label.textContent = key.startsWith('rot') ? `${Math.round(val)}°` : val.toFixed(2);
        }
        this.persistAndSync({ applyTransform: true });
      });
    });

    document.getElementById('cms-auto-explode-all')?.addEventListener('change', (e) => {
      this.config.model3d.autoExplodeAll = Boolean(e.target.checked);
      this.persistAndSync({ applyTransform: true });
    });

    document.getElementById('cms-add-hotspot-btn')?.addEventListener('click', () => {
      this.setPlacementMode(!this.isPlacementMode);
    });

    document.getElementById('cms-spot-select')?.addEventListener('change', (e) => {
      this.selectedHotspotId = e.target.value;
      this.renderStudioTab();
    });

    document.getElementById('cms-del-spot')?.addEventListener('click', () => {
      if (!activeSpot) return;
      this.config.hotspots = this.config.hotspots.filter((h) => h.id !== activeSpot.id);
      this.selectedHotspotId = this.config.hotspots[0]?.id || null;
      this.persistAndSync({ rebuildHotspots: true });
      this.renderStudioTab();
    });

    if (activeSpot) {
      const bindSpot = (elId, prop) => {
        document.getElementById(elId)?.addEventListener('input', (e) => {
          activeSpot[prop] = e.target.value;
          this.persistAndSync({ rebuildHotspots: true });
        });
      };

      bindSpot('spot-index', 'index');
      bindSpot('spot-short', 'shortLabel');
      bindSpot('spot-title', 'title');
      bindSpot('spot-spec', 'specBadge');
      bindSpot('spot-desc', 'description');

      document.getElementById('spot-capture-cam')?.addEventListener('click', () => {
        const cam = this.scene3d?.getCameraState();
        if (!cam) return;
        activeSpot.cameraPos = cam.cameraPos;
        activeSpot.cameraTarget = cam.cameraTarget;
        this.persistAndSync();
      });

      document.getElementById('spot-test-focus')?.addEventListener('click', () => {
        this.scene3d?.selectHotspot(activeSpot.id);
      });

      document.getElementById('spot-explode-focus')?.addEventListener('change', (e) => {
        activeSpot.explodeOnFocus = Boolean(e.target.checked);
        this.persistAndSync({ rebuildHotspots: true });
      });

      document.querySelectorAll('.cms-mesh-check').forEach((chk) => {
        chk.addEventListener('change', () => {
          const checkedNames = Array.from(
            document.querySelectorAll('.cms-mesh-check:checked')
          ).map((el) => el.value);
          activeSpot.targetPartIds = checkedNames;
          this.persistAndSync({ rebuildHotspots: true });
        });
      });

      ['X', 'Y', 'Z'].forEach((axis) => {
        const lower = axis.toLowerCase();
        document.getElementById(`rng-off${axis}`)?.addEventListener('input', (e) => {
          const val = Number(e.target.value);
          if (!activeSpot.explodeOffset) activeSpot.explodeOffset = { x: 0, y: 0, z: 0 };
          activeSpot.explodeOffset[lower] = val;
          const out = document.getElementById(`val-off${axis}`);
          if (out) out.textContent = val.toFixed(2);
          this.persistAndSync({ rebuildHotspots: true });
        });
      });
    }
  }

  // ==========================================================================
  // TAB 4: Orders Inbox
  // ==========================================================================
  renderOrdersTab() {
    const orders = loadOrders();
    this.confirmClearOrdersArmed = false;

    const listHtml = orders.length
      ? orders
          .map(
            (o) => `
          <div class="admin-item-card">
            <div class="admin-item-head">
              <span class="admin-item-title">${escapeHtml(o.ref)} · ${escapeHtml(o.name)}</span>
              <button type="button" class="admin-chip-btn is-danger" data-del-order="${escapeHtml(o.id)}">Delete</button>
            </div>
            <div class="admin-order-meta">
              <span>${escapeHtml(o.quantity)}x ${escapeHtml(o.finishLabel)}</span>
              <span>·</span>
              <span>${escapeHtml(o.currency)}${Number(o.totalPrice).toLocaleString('en-US')}</span>
              <span>·</span>
              <span>${new Date(o.createdAt).toLocaleString()}</span>
            </div>
            <p class="admin-hint" style="color: var(--text-secondary);">${escapeHtml(o.contact)}</p>
            ${o.notes ? `<p class="admin-hint">Note: ${escapeHtml(o.notes)}</p>` : ''}
          </div>
        `
          )
          .join('')
      : '<div class="admin-empty">No customer orders submitted yet. Reservations submitted on the landing page will appear here automatically.</div>';

    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">Orders Inbox (${orders.length})</h3>
            ${
              orders.length
                ? '<button id="cms-clear-orders" type="button" class="admin-chip-btn is-danger">Clear All</button>'
                : ''
            }
          </div>
          ${listHtml}
        </div>
      </div>
    `;

    document.querySelectorAll('[data-del-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteOrderFromInbox(btn.dataset.delOrder);
        this.renderOrdersTab();
      });
    });

    const clearBtn = document.getElementById('cms-clear-orders');
    clearBtn?.addEventListener('click', () => {
      if (!this.confirmClearOrdersArmed) {
        this.confirmClearOrdersArmed = true;
        clearBtn.textContent = 'Confirm Clear All?';
        return;
      }
      clearOrdersInbox();
      this.renderOrdersTab();
    });
  }

  // ==========================================================================
  // TAB 5: Settings & Password
  // ==========================================================================
  renderSettingsTab() {
    const creds = getAdminCredentials();
    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <h3 class="admin-section-title">Admin Account Security</h3>
          <form id="cms-auth-update-form" class="admin-field" style="gap: 10px;">
            <div class="admin-field">
              <label class="admin-label" for="cms-new-user">Username</label>
              <input id="cms-new-user" class="admin-input" value="${escapeHtml(creds.username)}" required />
            </div>
            <div class="admin-field">
              <label class="admin-label" for="cms-new-pass">New Password</label>
              <input id="cms-new-pass" type="password" class="admin-input" placeholder="Enter new password" required />
            </div>
            <button type="submit" class="admin-chip-btn is-accent">Update Credentials</button>
            <p id="cms-auth-status" class="admin-status-msg"></p>
          </form>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">Configuration JSON & Reset</h3>
          <div class="admin-btn-grid">
            <button id="cms-settings-export" type="button" class="admin-chip-btn is-accent">Export Config (JSON)</button>
            <label class="admin-file-btn">
              Import Config (JSON)
              <input id="cms-settings-import" type="file" accept="application/json,.json" />
            </label>
          </div>
          <button id="cms-settings-reset" type="button" class="admin-chip-btn is-danger">Reset to Default</button>
          <p id="cms-settings-status" class="admin-status-msg"></p>
        </div>
      </div>
    `;

    document.getElementById('cms-auth-update-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const u = document.getElementById('cms-new-user')?.value || '';
      const p = document.getElementById('cms-new-pass')?.value || '';
      const statusEl = document.getElementById('cms-auth-status');
      if (u.trim().length < 2 || p.length < 4) {
        if (statusEl) statusEl.textContent = 'Username (min 2) and password (min 4) required.';
        return;
      }
      updateAdminCredentials(u, p);
      if (statusEl) statusEl.textContent = 'Admin credentials updated.';
      document.getElementById('cms-new-pass').value = '';
    });

    this.bindExportImportReset(
      'cms-settings-export',
      'cms-settings-import',
      'cms-settings-reset',
      'cms-settings-status'
    );
  }

  bindExportImportReset(exportId, importId, resetId, statusId) {
    document.getElementById(exportId)?.addEventListener('click', async () => {
      await this.downloadConfigJson();
      const st = document.getElementById(statusId);
      if (st) st.textContent = 'Exported aether-site-config.json';
    });

    document.getElementById(importId)?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
          const defaults = getDefaultSiteConfig();
          this.config = {
            ...defaults,
            ...parsed,
            theme: { ...defaults.theme, ...(parsed.theme || {}) },
            media: { ...defaults.media, ...(parsed.media || {}) },
            copy: { ...defaults.copy, ...(parsed.copy || {}) },
            contacts: { ...defaults.contacts, ...(parsed.contacts || {}) },
            model3d: { ...defaults.model3d, ...(parsed.model3d || {}) },
          };
          this.persistAndSync({ rebuildHotspots: true, applyTransform: true });
          if (this.config.model3d?.type === 'glb' && this.config.model3d?.url) {
            this.scene3d?.loadCustomModel(this.config.model3d.url, { autoFit: false });
          } else {
            this.scene3d?.restoreProceduralModel();
          }
          const st = document.getElementById(statusId);
          if (st) st.textContent = 'Imported configuration successfully.';
          this.renderActiveTab();
        } catch {
          const st = document.getElementById(statusId);
          if (st) st.textContent = 'Could not parse configuration JSON file.';
        }
      };
      reader.readAsText(file);
    });

    const resetBtn = document.getElementById(resetId);
    this.confirmResetArmed = false;
    resetBtn?.addEventListener('click', async () => {
      if (!this.confirmResetArmed) {
        this.confirmResetArmed = true;
        resetBtn.textContent = 'Confirm Reset to Default?';
        return;
      }
      await this.performFullReset();
      const st = document.getElementById(statusId);
      if (st) st.textContent = 'Restored default configuration.';
    });
  }

  // ==========================================================================
  // TAB X: SEO Manager
  // ==========================================================================
  renderSeoTab() {
    if (!this.config.seo) {
      this.config.seo = {
        title: 'Aether X1 — Reference Wireless Headphones',
        description: 'Aether X1 flagship wireless studio headphones with 40 mm beryllium drivers.',
        keywords: 'wireless headphones, beryllium drivers, ANC, hi-fi audio',
        ogTitle: 'Aether X1 — Reference Wireless Headphones',
        ogDescription: 'Explore the Aether X1 in interactive 3D with exploded internal layers.',
        ogImage: '',
        canonicalUrl: '',
        language: 'en',
      };
    }
    const seo = this.config.seo;

    this.drawerBody.innerHTML = `
      <div class="admin-panel">
        <div class="admin-section">
          <div class="admin-section-head">
            <h3 class="admin-section-title">SEO &amp; Meta Tags Manager</h3>
          </div>
          <p class="admin-hint">Configure page title, meta description, keywords, Open Graph social share cards, and canonical tags live.</p>

          <div class="admin-field">
            <label class="admin-label" for="seo-title">Page Title (&lt;title&gt;)</label>
            <input id="seo-title" class="admin-input" value="${escapeHtml(seo.title)}" />
          </div>

          <div class="admin-field">
            <label class="admin-label" for="seo-desc">Meta Description</label>
            <textarea id="seo-desc" class="admin-textarea">${escapeHtml(seo.description)}</textarea>
          </div>

          <div class="admin-field">
            <label class="admin-label" for="seo-keywords">Meta Keywords</label>
            <input id="seo-keywords" class="admin-input" value="${escapeHtml(seo.keywords)}" />
          </div>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">OpenGraph / Social Share Cards</h3>
          <div class="admin-field">
            <label class="admin-label" for="seo-ogtitle">OG Title</label>
            <input id="seo-ogtitle" class="admin-input" value="${escapeHtml(seo.ogTitle)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="seo-ogdesc">OG Description</label>
            <textarea id="seo-ogdesc" class="admin-textarea">${escapeHtml(seo.ogDescription)}</textarea>
          </div>
          <div class="admin-field">
            <label class="admin-label" for="seo-ogimage">OG Image URL</label>
            <input id="seo-ogimage" class="admin-input" placeholder="https://..." value="${escapeHtml(seo.ogImage)}" />
          </div>
        </div>

        <div class="admin-section">
          <h3 class="admin-section-title">Advanced Settings</h3>
          <div class="admin-field">
            <label class="admin-label" for="seo-canonical">Canonical URL</label>
            <input id="seo-canonical" class="admin-input" placeholder="https://..." value="${escapeHtml(seo.canonicalUrl)}" />
          </div>
          <div class="admin-field">
            <label class="admin-label" for="seo-lang">HTML Language (&lt;html lang="..."&gt;)</label>
            <input id="seo-lang" class="admin-input" value="${escapeHtml(seo.language || 'en')}" />
          </div>
        </div>
      </div>
    `;

    const bindSeo = (id, prop) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        seo[prop] = e.target.value;
        this.applySeoMetadata(seo);
        this.persistAndSync();
      });
    };

    bindSeo('seo-title', 'title');
    bindSeo('seo-desc', 'description');
    bindSeo('seo-keywords', 'keywords');
    bindSeo('seo-ogtitle', 'ogTitle');
    bindSeo('seo-ogdesc', 'ogDescription');
    bindSeo('seo-ogimage', 'ogImage');
    bindSeo('seo-canonical', 'canonicalUrl');
    bindSeo('seo-lang', 'language');
  }
}
