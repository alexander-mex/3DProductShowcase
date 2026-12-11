import { PRODUCT_CONFIG } from './config.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(min, max, val) {
  return Math.min(max, Math.max(min, val));
}

function extractCleanText(el, fallback = 'Element') {
  if (!el) return fallback;
  if (el.tagName === 'IMG') return el.alt || fallback;
  const clone = el.cloneNode(true);
  clone
    .querySelectorAll('.custom-btn-coords, .cms-resize-handle')
    .forEach((n) => n.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim() || fallback;
}

function setTextPreservingCmsChildren(el, text) {
  if (!el || text === undefined) return;
  const preserved = [];
  el.querySelectorAll(':scope > .custom-btn-coords, :scope > .cms-resize-handle').forEach(
    (child) => preserved.push(child)
  );
  el.textContent = text;
  preserved.forEach((child) => el.appendChild(child));
}

/**
 * Renders and manages all landing page sections:
 * - Dynamic CMS copy, logo/hero media
 * - Universal drag-and-drop for ALL buttons, text blocks, images & major sections (Hero, Tour/3D, Features, Order, Contacts, Footer)
 * - Corner resize handles for images, text blocks, and containers/cards
 * - Photoshop-style smart alignment snap guides & grid overlay
 * - Responsive percentage coordinates (xPercent / yPercent / widthPercent) & clean resets
 */
export class SectionsController {
  constructor({
    onInspectHotspot,
    onOrderFinishChange,
    onOrderSubmitted,
    onElementMoved,
    onElementCommit,
    onCustomButtonMoved,
    onCustomButtonCommit,
    siteConfig,
  } = {}) {
    this.onInspectHotspot = onInspectHotspot;
    this.onOrderFinishChange = onOrderFinishChange;
    this.onOrderSubmitted = onOrderSubmitted;
    this.onElementMoved = onElementMoved || onCustomButtonMoved;
    this.onElementCommit = onElementCommit || onCustomButtonCommit;
    this.siteConfig = siteConfig;

    this.isAdminEditMode = false;
    this.gridEnabled = true;
    this.snapEnabled = true;
    this.selectedFinishId = PRODUCT_CONFIG.finishes[0].id;
    this.quantity = 1;

    this.originalSlots = new Map();
    this.flowPlaceholders = new Map();

    this.workbenchShell = document.getElementById('workbench-shell');
    this.siteViewport = document.getElementById('site-viewport');
    this.pageCanvasWrap = document.getElementById('page-canvas-wrap');
    this.pageFreeLayer = document.getElementById('page-free-layer');
    this.cmsGridOverlay = document.getElementById('cms-grid-overlay');
    this.cmsSmartGuides = document.getElementById('cms-smart-guides');

    this.initHeader();
    this.applySiteContent(siteConfig);
    this.initOrderForm();
    this.initLegalModal();
    this.initScrollReveal();

    this.onViewportResize = () => {
      this.renderAllCustomButtons();
      this.syncFeaturesGridResponsiveness();
      this.syncPageCanvasMinHeight();
    };
    window.addEventListener('resize', this.onViewportResize, { passive: true });
  }

  isSplitActive() {
    return Boolean(this.workbenchShell?.classList.contains('is-split-active'));
  }

  isCompactViewport() {
    const w = this.siteViewport?.clientWidth || window.innerWidth;
    return w < 768;
  }

  getScrollTop() {
    if (this.isSplitActive() && this.siteViewport) {
      return this.siteViewport.scrollTop;
    }
    return window.scrollY;
  }

  scrollToTarget(target, headerOffset = 0) {
    if (!target) return;
    if (this.isSplitActive() && this.siteViewport) {
      const vpRect = this.siteViewport.getBoundingClientRect();
      const top =
        target.getBoundingClientRect().top -
        vpRect.top +
        this.siteViewport.scrollTop -
        headerOffset;
      this.siteViewport.scrollTo({
        top: Math.max(0, top),
        behavior: 'smooth',
      });
    } else {
      const top = target.getBoundingClientRect().top + window.scrollY - headerOffset;
      window.scrollTo({
        top: Math.max(0, top),
        behavior: 'smooth',
      });
    }
  }

  setGridSnapEnabled(gridEnabled, snapEnabled = gridEnabled) {
    this.gridEnabled = Boolean(gridEnabled);
    this.snapEnabled = Boolean(snapEnabled);
    this.pageCanvasWrap?.classList.toggle(
      'is-grid-visible',
      this.isAdminEditMode && this.gridEnabled
    );
    if (!this.snapEnabled) {
      this.clearSmartGuides();
    }
  }

  setAdminEditMode(active) {
    const next = Boolean(active);
    if (next === this.isAdminEditMode) return;
    this.isAdminEditMode = next;
    this.pageCanvasWrap?.classList.toggle(
      'is-grid-visible',
      this.isAdminEditMode && this.gridEnabled
    );
    if (!this.isAdminEditMode) {
      this.clearSmartGuides();
    }
    this.renderAllCustomButtons();
    this.renderAllCustomTexts();
    this.renderAllCustomImages();
    this.syncDefaultButtonsUI();
    this.syncDefaultTextsUI();
    this.syncDefaultImagesUI();
    this.syncDefaultBlocksUI();
  }

  initHeader() {
    const header = document.getElementById('site-header');
    const menuToggle = document.getElementById('mobile-menu-toggle');
    const mobileNav = document.getElementById('mobile-nav-drawer');

    this.closeMobileNav = () => {
      if (!menuToggle || !mobileNav) return;
      menuToggle.setAttribute('aria-expanded', 'false');
      mobileNav.classList.remove('is-open');
    };

    menuToggle?.addEventListener('click', () => {
      const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
      menuToggle.setAttribute('aria-expanded', String(!expanded));
      mobileNav.classList.toggle('is-open', !expanded);
    });

    document.addEventListener('click', (e) => {
      const link = e.target?.closest?.('a[href^="#"]');
      if (!link) return;
      if (link.dataset.suppressClick === '1') {
        e.preventDefault();
        delete link.dataset.suppressClick;
        return;
      }
      const href = link.getAttribute('href');
      if (!href || href === '#' || href === '#admin') return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      this.closeMobileNav();

      const headerOffset =
        href === '#tour' ? 0 : header ? header.offsetHeight + 8 : 72;
      this.scrollToTarget(target, headerOffset);

      if (href === '#order') {
        window.setTimeout(() => {
          document.getElementById('order-name')?.focus({ preventScroll: true });
        }, 450);
      }
    });

    let lastScrolled = false;
    this.syncHeaderScroll = () => {
      const nextScrolled = this.getScrollTop() > 24;
      if (nextScrolled !== lastScrolled) {
        lastScrolled = nextScrolled;
        header?.classList.toggle('is-scrolled', nextScrolled);
      }
    };
    window.addEventListener('scroll', this.syncHeaderScroll, { passive: true });
    this.siteViewport?.addEventListener('scroll', this.syncHeaderScroll, {
      passive: true,
    });
    this.syncHeaderScroll();
  }

  applySiteContent(cfg) {
    if (!cfg) return;
    this.siteConfig = cfg;

    const brandTextEl = document.getElementById('brand-logo-text');
    const brandImgEl = document.getElementById('brand-logo-img');
    const footerLogoEl = document.getElementById('footer-logo');
    if (brandTextEl) brandTextEl.textContent = cfg.brand || 'Aether X1';
    if (footerLogoEl) footerLogoEl.textContent = cfg.brand || 'Aether X1';

    if (brandImgEl) {
      if (cfg.media?.logoUrl) {
        brandImgEl.src = cfg.media.logoUrl;
        brandImgEl.alt = cfg.brand || 'Brand logo';
        brandImgEl.hidden = false;
      } else {
        brandImgEl.removeAttribute('src');
        brandImgEl.hidden = true;
      }
    }

    const headerCta = document.getElementById('header-cta-link');
    setTextPreservingCmsChildren(headerCta, cfg.copy?.headerCtaText || 'Reserve Now');

    const heroKicker = document.getElementById('hero-kicker');
    const heroTitle = document.getElementById('hero-title');
    const heroSubtitle = document.getElementById('hero-subtitle');
    const heroPrimaryBtn = document.getElementById('hero-primary-btn');
    const heroSecondaryBtn = document.getElementById('hero-inspect-btn');
    const heroMediaSlot = document.getElementById('hero-media-slot');
    const heroMediaImg = document.getElementById('hero-media-img');

    setTextPreservingCmsChildren(heroKicker, cfg.copy?.heroKicker || '');
    setTextPreservingCmsChildren(heroTitle, cfg.copy?.heroTitle || '');
    setTextPreservingCmsChildren(heroSubtitle, cfg.copy?.heroSubtitle || '');
    setTextPreservingCmsChildren(heroPrimaryBtn, cfg.copy?.heroPrimaryBtnText || '');
    if (heroSecondaryBtn) {
      setTextPreservingCmsChildren(
        heroSecondaryBtn,
        cfg.copy?.heroSecondaryBtnText || ''
      );
      heroSecondaryBtn.hidden = !(cfg.copy?.heroSecondaryBtnText || '').trim();
    }

    if (heroMediaSlot && heroMediaImg) {
      if (cfg.media?.heroImageUrl) {
        heroMediaImg.src = cfg.media.heroImageUrl;
        heroMediaImg.alt = cfg.brand || 'Product preview';
        heroMediaSlot.hidden = false;
      } else {
        heroMediaImg.removeAttribute('src');
        heroMediaSlot.hidden = true;
      }
    }

    setTextPreservingCmsChildren(
      document.getElementById('features-kicker'),
      cfg.copy?.featuresKicker
    );
    setTextPreservingCmsChildren(
      document.getElementById('features-title'),
      cfg.copy?.featuresTitle
    );
    setTextPreservingCmsChildren(
      document.getElementById('features-lead'),
      cfg.copy?.featuresLead
    );

    setTextPreservingCmsChildren(
      document.getElementById('order-kicker'),
      cfg.copy?.orderKicker
    );
    setTextPreservingCmsChildren(
      document.getElementById('order-title'),
      cfg.copy?.orderTitle
    );
    setTextPreservingCmsChildren(
      document.getElementById('order-lead'),
      cfg.copy?.orderLead
    );

    const summaryKicker = document.getElementById('summary-kicker');
    const summaryTitle = document.getElementById('summary-title');
    const summarySku = document.getElementById('summary-sku');
    const labelName = document.getElementById('order-label-name');
    const labelContact = document.getElementById('order-label-contact');
    const labelNotes = document.getElementById('order-label-notes');
    if (summaryKicker && cfg.copy?.orderSummaryKicker !== undefined) {
      summaryKicker.textContent = cfg.copy.orderSummaryKicker;
    }
    if (summaryTitle && cfg.copy?.orderSummaryTitle !== undefined) {
      summaryTitle.textContent = cfg.copy.orderSummaryTitle;
    }
    if (summarySku && cfg.sku !== undefined) summarySku.textContent = cfg.sku;
    if (labelName && cfg.copy?.orderNameLabel !== undefined) {
      labelName.textContent = cfg.copy.orderNameLabel;
    }
    if (labelContact && cfg.copy?.orderContactLabel !== undefined) {
      labelContact.textContent = cfg.copy.orderContactLabel;
    }
    if (labelNotes && cfg.copy?.orderNotesLabel !== undefined) {
      labelNotes.textContent = cfg.copy.orderNotesLabel;
    }

    setTextPreservingCmsChildren(
      document.getElementById('order-submit-btn'),
      cfg.copy?.orderSubmitText
    );
    setTextPreservingCmsChildren(
      document.getElementById('footer-copy'),
      cfg.copy?.footerCopy
    );

    this.renderFeatures();
    this.renderContacts();
    this.renderAllCustomButtons();
    this.renderAllCustomTexts();
    this.renderAllCustomImages();
    this.syncDefaultButtonsUI();
    this.syncDefaultTextsUI();
    this.syncDefaultImagesUI();
    this.syncDefaultBlocksUI();
    this.applyHiddenElements();
    this.syncFeaturesGridResponsiveness();
    this.syncPageCanvasMinHeight();
    this.syncOrderTotals?.();
  }

  applyHiddenElements() {
    const hiddenMap = this.siteConfig?.hiddenElements || {};
    document
      .querySelectorAll(
        '[data-cms-btn-key], [data-cms-text-key], [data-cms-img-key], [data-cms-block-key]'
      )
      .forEach((el) => {
        const key =
          el.dataset.cmsBtnKey ||
          el.dataset.cmsTextKey ||
          el.dataset.cmsImgKey ||
          el.dataset.cmsBlockKey;
        if (!key) return;
        const hidden = Boolean(hiddenMap[key]);
        el.classList.toggle('is-cms-hidden', hidden);
        if (el.dataset.cmsBlockKey) {
          const ph = this.flowPlaceholders.get(`block:${key}`);
          if (ph) {
            ph.style.display = hidden ? 'none' : '';
          }
        }
      });
  }

  applyFreeCoordsStyle(el, xPct, yPct) {
    const x = clamp(0.5, 99.5, Number(xPct ?? 50));
    const y = clamp(0.5, 99.5, Number(yPct ?? 50));
    el.style.left = `${x.toFixed(2)}%`;
    el.style.top = `${y.toFixed(2)}%`;
    el.style.transform = `translate(-${x.toFixed(2)}%, -${y.toFixed(2)}%)`;
  }

  ensureCoordBadge(el, text) {
    if (!el || el.tagName === 'IMG') return;
    let badge = el.querySelector(':scope > .custom-btn-coords');
    if (this.isAdminEditMode) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'custom-btn-coords';
        el.appendChild(badge);
      }
      badge.textContent = text;
    } else if (badge) {
      badge.remove();
    }
  }

  applyButtonSizeStyles(el, widthPercent, heightPx) {
    if (!el) return;
    if (typeof widthPercent === 'number' && Number.isFinite(widthPercent)) {
      const w = clamp(4, 96, widthPercent);
      el.style.width = `${w}%`;
      el.style.maxWidth = 'none';
      el.style.whiteSpace = 'normal';
      el.style.textAlign = 'center';
      el.style.lineHeight = '1.2';
      el.style.paddingInline = '12px';
    } else {
      el.style.width = '';
      el.style.maxWidth = '';
      el.style.whiteSpace = '';
      el.style.textAlign = '';
      el.style.lineHeight = '';
      el.style.paddingInline = '';
    }

    if (typeof heightPx === 'number' && Number.isFinite(heightPx)) {
      const h = clamp(26, 240, Math.round(heightPx));
      el.style.height = `${h}px`;
      el.style.minHeight = `${h}px`;
      el.style.paddingBlock = '4px';
    } else {
      el.style.height = '';
      el.style.minHeight = '';
      el.style.paddingBlock = '';
    }
  }

  syncFeaturesGridResponsiveness() {
    const grid = document.getElementById('features-grid');
    if (!grid) return;
    const width = grid.getBoundingClientRect().width;
    if (width > 0) {
      grid.classList.toggle('is-narrow-grid', width < 620);
    }
  }

  syncPageCanvasMinHeight() {
    if (!this.pageCanvasWrap || !this.pageFreeLayer) return;
    this.pageCanvasWrap.style.minHeight = '';
    const pageRect = this.pageCanvasWrap.getBoundingClientRect();
    let maxBottom = 0;
    this.pageFreeLayer
      .querySelectorAll('.is-freely-positioned')
      .forEach((item) => {
        if (item.hidden || item.classList.contains('is-cms-hidden')) return;
        const r = item.getBoundingClientRect();
        const bottom = r.bottom - pageRect.top;
        if (bottom > maxBottom) maxBottom = bottom;
      });
    if (maxBottom > pageRect.height) {
      this.pageCanvasWrap.style.minHeight = `${Math.ceil(maxBottom + 24)}px`;
    }
  }

  ensureResizeHandle(el, opts) {
    if (!el || el.tagName === 'IMG') return;
    let handle = el.querySelector(':scope > .cms-resize-handle');
    if (this.isAdminEditMode) {
      if (!handle) {
        handle = document.createElement('span');
        handle.className = 'cms-resize-handle';
        handle.title =
          opts?.kind === 'button'
            ? 'Drag corner to resize button width & height'
            : 'Drag corner to resize width';
        el.appendChild(handle);
        this.bindResizeHandle(handle, el, opts);
      }
    } else if (handle) {
      handle.remove();
    }
  }

  bindResizeHandle(handle, el, { kind, key = null, customItem = null } = {}) {
    let resizing = false;
    let startX = 0;
    let startY = 0;
    let initWidth = 100;
    let initHeight = 44;
    let pageWidth = 1000;
    let pageHeight = 1000;
    let prevValidWidthPx = 100;
    let prevValidHeightPx = 44;
    let resizeObstacles = [];

    handle.addEventListener('pointerdown', (e) => {
      if (!this.isAdminEditMode || e.button !== 0) return;
      if (!this.pageCanvasWrap) return;
      e.preventDefault();
      e.stopPropagation();
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      const pageRect = this.pageCanvasWrap.getBoundingClientRect();
      pageWidth = Math.max(1, pageRect.width);
      pageHeight = Math.max(1, pageRect.height);
      const elRect = el.getBoundingClientRect();
      initWidth = Math.max(32, elRect.width);
      initHeight = Math.max(24, elRect.height);
      prevValidWidthPx = initWidth;
      prevValidHeightPx = initHeight;
      resizeObstacles = el.classList.contains('is-freely-positioned')
        ? this.getCollisionObstacles(el, kind)
        : [];
      el.classList.add('is-resizing-box');
      handle.setPointerCapture?.(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      e.stopPropagation();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const isButton = kind === 'button';
      const minWidthPx = isButton ? 40 : 48;
      const minWidthPct = isButton ? 4 : kind === 'block' ? 10 : 8;
      const maxWidthPct = kind === 'block' ? 100 : 96;

      let nextWidthPx = clamp(
        minWidthPx,
        pageWidth * (maxWidthPct / 100),
        initWidth + dx
      );
      let nextHeightPx = isButton
        ? clamp(26, 240, Math.round(initHeight + dy))
        : null;

      if (el.classList.contains('is-freely-positioned') && resizeObstacles.length) {
        const xPct = clamp(0.5, 99.5, parseFloat(el.style.left) || 50);
        const yPct = clamp(0.5, 99.5, parseFloat(el.style.top) || 50);
        const testH = nextHeightPx || el.getBoundingClientRect().height;
        const testLeft = clamp(0, Math.max(1, pageWidth - nextWidthPx), (xPct / 100) * Math.max(0, pageWidth - nextWidthPx));
        const testTop = clamp(0, Math.max(1, pageHeight - testH), (yPct / 100) * Math.max(0, pageHeight - testH));

        const prevH = isButton ? prevValidHeightPx : el.getBoundingClientRect().height;
        const prevLeft = clamp(0, Math.max(1, pageWidth - prevValidWidthPx), (xPct / 100) * Math.max(0, pageWidth - prevValidWidthPx));
        const prevTop = clamp(0, Math.max(1, pageHeight - prevH), (yPct / 100) * Math.max(0, pageHeight - prevH));

        const nextHits = this.evaluateCollisions(
          testLeft,
          testTop,
          nextWidthPx,
          testH,
          resizeObstacles,
          6
        );
        const prevHits = this.evaluateCollisions(
          prevLeft,
          prevTop,
          prevValidWidthPx,
          prevH,
          resizeObstacles,
          6
        );

        if (
          nextHits.hitCount > 0 &&
          nextHits.area > prevHits.area + 0.5 &&
          (nextWidthPx > prevValidWidthPx || (nextHeightPx && nextHeightPx > prevValidHeightPx))
        ) {
          el.classList.add('is-collision-blocked');
          nextWidthPx = prevValidWidthPx;
          if (isButton) nextHeightPx = prevValidHeightPx;
        } else {
          el.classList.remove('is-collision-blocked');
        }
      }

      prevValidWidthPx = nextWidthPx;
      if (isButton) prevValidHeightPx = nextHeightPx;

      const widthPercent = clamp(
        minWidthPct,
        maxWidthPct,
        Math.round((nextWidthPx / pageWidth) * 1000) / 10
      );

      if (isButton) {
        this.applyButtonSizeStyles(el, widthPercent, nextHeightPx);
      } else {
        el.style.width = `${widthPercent}%`;
        el.style.maxWidth = 'none';
        if (el.id === 'hero-media-slot') {
          el.style.flex = '0 0 auto';
        }
        if (el.id === 'features-grid') {
          this.syncFeaturesGridResponsiveness();
        }
      }

      const badge = el.querySelector(':scope > .custom-btn-coords');
      if (badge) {
        badge.textContent = isButton
          ? `W: ${widthPercent.toFixed(1)}% · H: ${nextHeightPx}px`
          : `W: ${widthPercent.toFixed(1)}%`;
      }

      if (customItem) {
        customItem.widthPercent = widthPercent;
        if (isButton) customItem.heightPx = nextHeightPx;
        this.onElementMoved?.({
          kind,
          customItem,
          widthPercent,
          ...(isButton ? { heightPx: nextHeightPx } : {}),
        });
      } else if (key && this.siteConfig) {
        const mapName =
          kind === 'image'
            ? 'imagePositions'
            : kind === 'text'
              ? 'textPositions'
              : kind === 'block'
                ? 'blockPositions'
                : kind === 'button'
                  ? 'buttonPositions'
                  : 'textPositions';
        if (!this.siteConfig[mapName]) this.siteConfig[mapName] = {};
        if (!this.siteConfig[mapName][key]) {
          const pageRect = this.pageCanvasWrap.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const maxX = Math.max(1, pageRect.width - elRect.width);
          const maxY = Math.max(1, pageRect.height - elRect.height);
          const xPct = clamp(
            0.5,
            99.5,
            Math.round(((elRect.left - pageRect.left) / maxX) * 1000) / 10
          );
          const yPct = clamp(
            0.5,
            99.5,
            Math.round(((elRect.top - pageRect.top) / maxY) * 1000) / 10
          );
          this.siteConfig[mapName][key] = {
            xPercent: xPct,
            yPercent: yPct,
            inFlow: !el.classList.contains('is-freely-positioned'),
            label: extractCleanText(el, key),
          };
        }
        this.siteConfig[mapName][key].widthPercent = widthPercent;
        if (isButton) {
          this.siteConfig[mapName][key].heightPx = nextHeightPx;
        }
        this.onElementMoved?.({
          kind,
          key,
          widthPercent,
          ...(isButton ? { heightPx: nextHeightPx } : {}),
        });
      }
    });

    const stopResize = (e) => {
      if (!resizing) return;
      resizing = false;
      resizeObstacles = [];
      el.classList.remove('is-resizing-box', 'is-collision-blocked');
      if (handle.hasPointerCapture?.(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      this.syncPageCanvasMinHeight();
      this.onElementCommit?.({ kind, key, customItem });
    };

    handle.addEventListener('pointerup', stopResize);
    handle.addEventListener('pointercancel', stopResize);
  }

  // ============================================================================
  // Photoshop-Style Smart Alignment Snap Guides
  // ============================================================================
  collectSnapTargets(excludeEl) {
    if (!this.pageCanvasWrap) return { xLines: [], yLines: [] };
    const pageRect = this.pageCanvasWrap.getBoundingClientRect();
    const xLines = [
      { x: pageRect.width / 2, tag: 'Page Center' },
      { x: pageRect.width * 0.1, tag: 'Grid 10%' },
      { x: pageRect.width * 0.9, tag: 'Grid 90%' },
    ];
    const yLines = [{ y: pageRect.height / 2, tag: 'Page Mid' }];

    const containerWidth = Math.min(1240, Math.max(200, pageRect.width - 48));
    const cLeft = (pageRect.width - containerWidth) / 2;
    xLines.push(
      { x: cLeft, tag: 'Content Left' },
      { x: cLeft + containerWidth, tag: 'Content Right' }
    );

    const candidates = document.querySelectorAll(
      '[data-cms-btn-key], [data-cms-text-key], [data-cms-img-key], [data-cms-block-key], .custom-cta-btn, .custom-text-block, .custom-image-block, .order-summary-card, .order-form-card, .contact-card'
    );

    candidates.forEach((other) => {
      if (
        other === excludeEl ||
        excludeEl.contains(other) ||
        other.contains(excludeEl) ||
        other.classList.contains('cms-flow-placeholder')
      ) {
        return;
      }
      if (other.hidden || other.classList.contains('is-cms-hidden')) return;
      const r = other.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const left = r.left - pageRect.left;
      const top = r.top - pageRect.top;
      xLines.push(
        { x: left, tag: 'Edge' },
        { x: left + r.width / 2, tag: 'Center' },
        { x: left + r.width, tag: 'Edge' }
      );
      yLines.push(
        { y: top, tag: 'Edge' },
        { y: top + r.height / 2, tag: 'Middle' },
        { y: top + r.height, tag: 'Edge' }
      );
    });

    return { xLines, yLines };
  }

  computeSnap(rawLeft, rawTop, elWidth, elHeight, targets) {
    const threshold = 8;
    let snappedLeft = rawLeft;
    let snappedTop = rawTop;
    let vGuide = null;
    let hGuide = null;

    if (!this.snapEnabled || !targets) {
      return { snappedLeft, snappedTop, vGuide, hGuide };
    }

    let bestDx = threshold + 1;
    const xPoints = [
      { offset: 0 },
      { offset: elWidth / 2 },
      { offset: elWidth },
    ];
    for (const pt of xPoints) {
      const val = rawLeft + pt.offset;
      for (const t of targets.xLines) {
        const diff = Math.abs(t.x - val);
        if (diff < bestDx) {
          bestDx = diff;
          snappedLeft = t.x - pt.offset;
          vGuide = t;
        }
      }
    }

    let bestDy = threshold + 1;
    const yPoints = [
      { offset: 0 },
      { offset: elHeight / 2 },
      { offset: elHeight },
    ];
    for (const pt of yPoints) {
      const val = rawTop + pt.offset;
      for (const t of targets.yLines) {
        const diff = Math.abs(t.y - val);
        if (diff < bestDy) {
          bestDy = diff;
          snappedTop = t.y - pt.offset;
          hGuide = t;
        }
      }
    }

    return { snappedLeft, snappedTop, vGuide, hGuide };
  }

  renderSmartGuides(vGuide, hGuide, clientX, clientY) {
    if (!this.cmsSmartGuides) return;
    this.cmsSmartGuides.innerHTML = '';

    if (vGuide) {
      const line = document.createElement('div');
      line.className = 'cms-guide-line is-vertical';
      line.style.left = `${vGuide.x}px`;
      this.cmsSmartGuides.appendChild(line);
    }

    if (hGuide) {
      const line = document.createElement('div');
      line.className = 'cms-guide-line is-horizontal';
      line.style.top = `${hGuide.y}px`;
      this.cmsSmartGuides.appendChild(line);
    }

    if (vGuide || hGuide) {
      const tag = document.createElement('div');
      tag.className = 'cms-guide-tag';
      const labels = [vGuide?.tag, hGuide?.tag].filter(Boolean);
      tag.textContent = `Snap: ${labels.join(' + ')}`;
      tag.style.left = `${Math.min(window.innerWidth - 140, clientX + 14)}px`;
      tag.style.top = `${Math.max(12, clientY - 28)}px`;
      this.cmsSmartGuides.appendChild(tag);
    }
  }

  clearSmartGuides() {
    if (this.cmsSmartGuides) {
      this.cmsSmartGuides.innerHTML = '';
    }
    this.pageCanvasWrap?.classList.remove('is-dragging-any');
  }

  getObstacleElements(el, kind = 'block') {
    const selectors =
      kind === 'block'
        ? [
            '[data-cms-block-key]',
            '.brand-logo',
            '.header-actions',
            '.hero-copy',
            '#hero-media-slot',
            '#tour-stage',
            '#features .section-header',
            '#order .section-header',
            '[data-cms-btn-key].is-freely-positioned',
            '.custom-cta-btn.is-freely-positioned',
            '[data-cms-text-key].is-freely-positioned',
            '.custom-text-block',
            '[data-cms-img-key].is-freely-positioned',
            '.custom-image-block',
          ]
        : [
            '[data-cms-btn-key]',
            '.custom-cta-btn',
            '[data-cms-text-key]',
            '.custom-text-block',
            '[data-cms-img-key]',
            '.custom-image-block',
            '[data-cms-block-key]:not(#features-grid)',
            '.feature-card-top',
            '.feature-title',
            '.feature-body',
            '.feature-card-media',
            '.brand-logo',
            '.header-actions',
          ];

    const seen = new Set();
    const list = [];
    document.querySelectorAll(selectors.join(', ')).forEach((other) => {
      if (seen.has(other)) return;
      seen.add(other);
      if (
        other === el ||
        el.contains(other) ||
        other.contains(el) ||
        other.classList.contains('cms-flow-placeholder')
      ) {
        return;
      }
      if (other.hidden || other.classList.contains('is-cms-hidden')) return;
      list.push(other);
    });
    return list;
  }

  getCollisionObstacles(el, kind = 'block') {
    if (!this.pageCanvasWrap) return [];
    const pageRect = this.pageCanvasWrap.getBoundingClientRect();
    const obstacles = [];
    this.getObstacleElements(el, kind).forEach((other) => {
      const r = other.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const left = r.left - pageRect.left;
      const top = r.top - pageRect.top;
      obstacles.push({
        el: other,
        left,
        top,
        right: left + r.width,
        bottom: top + r.height,
        cx: left + r.width / 2,
        cy: top + r.height / 2,
      });
    });
    return obstacles;
  }

  evaluateCollisions(testLeftPx, testTopPx, elWidth, elHeight, obstacles, gap = 8) {
    const right = testLeftPx + elWidth;
    const bottom = testTopPx + elHeight;
    let area = 0;
    const hits = [];

    for (const o of obstacles) {
      const ox = Math.min(right, o.right + gap) - Math.max(testLeftPx, o.left - gap);
      if (ox <= 0) continue;
      const oy = Math.min(bottom, o.bottom + gap) - Math.max(testTopPx, o.top - gap);
      if (oy <= 0) continue;
      area += ox * oy;
      hits.push(o);
    }

    return { hitCount: hits.length, area, hits };
  }

  resolveLiveMovePosition(
    lastLeft,
    lastTop,
    candLeft,
    candTop,
    elWidth,
    elHeight,
    maxTravelX,
    maxTravelY,
    obstacles,
    gap = 8
  ) {
    if (!obstacles || !obstacles.length) {
      return { left: candLeft, top: candTop, blocked: false };
    }

    const cand = this.evaluateCollisions(
      candLeft,
      candTop,
      elWidth,
      elHeight,
      obstacles,
      gap
    );
    if (cand.hitCount === 0) {
      return { left: candLeft, top: candTop, blocked: false };
    }

    const prev = this.evaluateCollisions(
      lastLeft,
      lastTop,
      elWidth,
      elHeight,
      obstacles,
      gap
    );
    if (prev.hitCount > 0) {
      // Allow moving out of an existing overlap if overlap shrinks or stays away from center
      const prevCx = lastLeft + elWidth / 2;
      const prevCy = lastTop + elHeight / 2;
      const candCx = candLeft + elWidth / 2;
      const candCy = candTop + elHeight / 2;
      const primary = prev.hits[0];
      const prevDist = Math.hypot(prevCx - primary.cx, prevCy - primary.cy);
      const candDist = Math.hypot(candCx - primary.cx, candCy - primary.cy);
      if (
        cand.area < prev.area - 0.5 ||
        cand.hitCount < prev.hitCount ||
        (candDist > prevDist + 0.5 && cand.hitCount <= prev.hitCount)
      ) {
        return { left: candLeft, top: candTop, blocked: false };
      }
    }

    // Snap flush to the boundary of the primary blocking obstacle along dominant drag direction
    const o = cand.hits[0];
    const verticalDominant =
      Math.abs(candTop - lastTop) >= Math.abs(candLeft - lastLeft);
    const edgeCandidates = [];

    if (verticalDominant) {
      if (candTop < lastTop) {
        edgeCandidates.push({ left: candLeft, top: o.bottom + gap });
        edgeCandidates.push({ left: lastLeft, top: o.bottom + gap });
      } else if (candTop > lastTop) {
        edgeCandidates.push({ left: candLeft, top: o.top - elHeight - gap });
        edgeCandidates.push({ left: lastLeft, top: o.top - elHeight - gap });
      }
    } else {
      if (candLeft < lastLeft) {
        edgeCandidates.push({ left: o.right + gap, top: candTop });
        edgeCandidates.push({ left: o.right + gap, top: lastTop });
      } else if (candLeft > lastLeft) {
        edgeCandidates.push({ left: o.left - elWidth - gap, top: candTop });
        edgeCandidates.push({ left: o.left - elWidth - gap, top: lastTop });
      }
    }

    for (const pt of edgeCandidates) {
      const clampedL = clamp(0, maxTravelX, pt.left);
      const clampedT = clamp(0, maxTravelY, pt.top);
      const res = this.evaluateCollisions(
        clampedL,
        clampedT,
        elWidth,
        elHeight,
        obstacles,
        gap
      );
      if (res.hitCount === 0) {
        return { left: clampedL, top: clampedT, blocked: true };
      }
    }

    // Try sliding along X or Y axis freely
    const slideX = this.evaluateCollisions(
      candLeft,
      lastTop,
      elWidth,
      elHeight,
      obstacles,
      gap
    );
    if (slideX.hitCount === 0) {
      return { left: candLeft, top: lastTop, blocked: true };
    }

    const slideY = this.evaluateCollisions(
      lastLeft,
      candTop,
      elWidth,
      elHeight,
      obstacles,
      gap
    );
    if (slideY.hitCount === 0) {
      return { left: lastLeft, top: candTop, blocked: true };
    }

    return { left: lastLeft, top: lastTop, blocked: true };
  }

  checkCollision(el, testLeftPx, testTopPx, elWidth, elHeight, kind = 'block') {
    const obstacles = this.getCollisionObstacles(el, kind);
    return (
      this.evaluateCollisions(
        testLeftPx,
        testTopPx,
        elWidth,
        elHeight,
        obstacles,
        8
      ).hitCount > 0
    );
  }

  resolveOverlapAfterDrop(el, { kind = 'block', key = null, customItem = null } = {}) {
    if (!this.pageCanvasWrap || !this.pageFreeLayer) return false;
    if (!el.classList.contains('is-freely-positioned')) return false;

    const obstacles = this.getCollisionObstacles(el, kind);
    if (!obstacles.length) return false;

    let pageRect = this.pageCanvasWrap.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const curLeft = elRect.left - pageRect.left;
    const curTop = elRect.top - pageRect.top;
    const elW = elRect.width;
    const elH = elRect.height;
    const gap = 8;

    const currentHits = this.evaluateCollisions(
      curLeft,
      curTop,
      elW,
      elH,
      obstacles,
      gap
    );
    if (currentHits.hitCount === 0) return false;

    const maxTravelX = Math.max(1, pageRect.width - elW);
    let maxTravelY = Math.max(1, pageRect.height - elH);

    const candidates = [];
    for (const o of currentHits.hits) {
      candidates.push({ left: curLeft, top: o.bottom + gap, expand: true });
      candidates.push({ left: curLeft, top: o.top - elH - gap });
      candidates.push({ left: o.right + gap, top: curTop });
      candidates.push({ left: o.left - elW - gap, top: curTop });
    }

    // Also scan downward and upward in increments to find nearest open slot
    const step = Math.max(24, Math.round(elH * 0.35));
    for (let offset = step; offset <= pageRect.height + elH; offset += step) {
      candidates.push({ left: curLeft, top: curTop + offset, expand: true });
      if (curTop - offset >= 0) {
        candidates.push({ left: curLeft, top: curTop - offset });
      }
    }

    let chosen = null;
    let bestDist = Infinity;

    for (const c of candidates) {
      const testLeft = clamp(0, maxTravelX, c.left);
      const testTop = Math.max(0, c.top);
      if (!c.expand && testTop > maxTravelY) continue;
      const check = this.evaluateCollisions(
        testLeft,
        testTop,
        elW,
        elH,
        obstacles,
        gap
      );
      if (check.hitCount === 0) {
        const dist = Math.hypot(testLeft - curLeft, testTop - curTop);
        if (dist < bestDist) {
          bestDist = dist;
          chosen = { left: testLeft, top: testTop };
        }
      }
    }

    if (!chosen) {
      // Place cleanly below all obstacles and expand canvas if necessary
      const lowestBottom = obstacles.reduce((m, o) => Math.max(m, o.bottom), 0);
      chosen = { left: clamp(0, maxTravelX, curLeft), top: lowestBottom + gap };
    }

    if (chosen.top + elH + 24 > pageRect.height) {
      this.pageCanvasWrap.style.minHeight = `${Math.ceil(chosen.top + elH + 24)}px`;
      pageRect = this.pageCanvasWrap.getBoundingClientRect();
      maxTravelY = Math.max(1, pageRect.height - elH);
    }

    const xPct = clamp(
      0.5,
      99.5,
      Math.round((clamp(0, maxTravelX, chosen.left) / maxTravelX) * 10000) / 100
    );
    const yPct = clamp(
      0.5,
      99.5,
      Math.round((clamp(0, maxTravelY, chosen.top) / maxTravelY) * 10000) / 100
    );

    this.applyFreeCoordsStyle(el, xPct, yPct);

    const badge = el.querySelector(':scope > .custom-btn-coords');
    if (badge) {
      badge.textContent = `${xPct.toFixed(1)}% · ${yPct.toFixed(1)}%`;
    }

    if (customItem) {
      customItem.xPercent = xPct;
      customItem.yPercent = yPct;
      this.onElementMoved?.({ kind, customItem, xPercent: xPct, yPercent: yPct });
    } else if (key && this.siteConfig) {
      const mapName =
        kind === 'image'
          ? 'imagePositions'
          : kind === 'text'
            ? 'textPositions'
            : kind === 'block'
              ? 'blockPositions'
              : 'buttonPositions';
      if (!this.siteConfig[mapName]) this.siteConfig[mapName] = {};
      if (!this.siteConfig[mapName][key]) {
        this.siteConfig[mapName][key] = {
          xPercent: xPct,
          yPercent: yPct,
          label: extractCleanText(el, key),
        };
      } else {
        this.siteConfig[mapName][key].xPercent = xPct;
        this.siteConfig[mapName][key].yPercent = yPct;
      }
      this.onElementMoved?.({ kind, key, xPercent: xPct, yPercent: yPct });
    }

    return true;
  }

  resolveAllBlockOverlaps() {
    if (!this.pageFreeLayer) return;
    const movedBlocks = Array.from(
      this.pageFreeLayer.querySelectorAll('[data-cms-block-key].is-freely-positioned')
    );
    movedBlocks.forEach((blockEl) => {
      const key = blockEl.dataset.cmsBlockKey;
      if (!key || blockEl.classList.contains('is-cms-hidden')) return;
      this.resolveOverlapAfterDrop(blockEl, { kind: 'block', key });
    });
  }

  // ============================================================================
  // Universal Reparenting, Flow Placeholders & Free-Flow Restoration
  // ============================================================================
  rememberOriginalSlot(slotKey, el) {
    const existing = this.originalSlots.get(slotKey);
    if (
      (!existing || !existing.parent?.isConnected) &&
      el.parentElement &&
      el.parentElement !== this.pageFreeLayer
    ) {
      this.originalSlots.set(slotKey, {
        parent: el.parentElement,
        nextSibling: el.nextSibling,
      });
    }
  }

  ensureFlowPlaceholder(slotKey, el, rect) {
    if (!el || this.flowPlaceholders.has(slotKey)) return;
    const orig = this.originalSlots.get(slotKey);
    if (!orig || !orig.parent || !orig.parent.isConnected) return;
    const r = rect || el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;

    const ph = document.createElement('div');
    const keptClasses = Array.from(el.classList).filter(
      (cls) =>
        ![
          'is-draggable-cms',
          'is-freely-positioned',
          'is-freely-positioned-block',
          'is-freely-positioned-text',
          'is-freely-positioned-media',
          'is-dragging',
          'is-resizing-box',
          'is-collision-blocked',
          'reveal-item',
          'is-revealed',
          'is-cms-hidden',
        ].includes(cls)
    );
    ph.className = `${keptClasses.join(' ')} cms-flow-placeholder`.trim();
    ph.setAttribute('aria-hidden', 'true');
    ph.style.height = `${Math.ceil(r.height)}px`;
    ph.style.minHeight = `${Math.ceil(r.height)}px`;
    if (
      el.classList.contains('header-nav') ||
      el.classList.contains('footer-brand') ||
      el.classList.contains('footer-links') ||
      el.classList.contains('footer-legal')
    ) {
      ph.style.width = `${Math.ceil(r.width)}px`;
      ph.style.flex = '0 0 auto';
    }
    if (el.classList.contains('is-cms-hidden')) {
      ph.style.display = 'none';
    }

    if (el.parentElement === orig.parent) {
      orig.parent.insertBefore(ph, el);
    } else if (orig.nextSibling && orig.nextSibling.parentElement === orig.parent) {
      orig.parent.insertBefore(ph, orig.nextSibling);
    } else {
      orig.parent.appendChild(ph);
    }

    this.flowPlaceholders.set(slotKey, ph);
  }

  removeFlowPlaceholder(slotKey) {
    const ph = this.flowPlaceholders.get(slotKey);
    if (ph) {
      ph.remove();
      this.flowPlaceholders.delete(slotKey);
    }
  }

  restoreOriginalSlot(slotKey, el, extraClasses = []) {
    const orig = this.originalSlots.get(slotKey);
    const ph = this.flowPlaceholders.get(slotKey);
    if (
      orig &&
      orig.parent &&
      orig.parent.isConnected &&
      el.parentElement === this.pageFreeLayer
    ) {
      if (ph && ph.parentElement === orig.parent) {
        orig.parent.insertBefore(el, ph);
      } else if (orig.nextSibling && orig.nextSibling.parentElement === orig.parent) {
        orig.parent.insertBefore(el, orig.nextSibling);
      } else {
        orig.parent.appendChild(el);
      }
    }
    this.removeFlowPlaceholder(slotKey);
    el.classList.remove(
      'is-freely-positioned',
      'is-collision-blocked',
      ...extraClasses
    );
    el.style.left = '';
    el.style.top = '';
    el.style.transform = '';
    el.style.width = '';
    el.style.maxWidth = '';
    el.style.height = '';
    el.style.minHeight = '';
    el.style.whiteSpace = '';
    el.style.textAlign = '';
    el.style.lineHeight = '';
    el.style.paddingInline = '';
    el.style.paddingBlock = '';
    if (el.id === 'hero-media-slot') {
      el.style.flex = '';
    }
  }

  syncDefaultButtonsUI() {
    const positions = this.siteConfig?.buttonPositions || {};
    document.querySelectorAll('[data-cms-btn-key]').forEach((btnEl) => {
      const key = btnEl.dataset.cmsBtnKey;
      if (!key) return;
      const slotKey = `btn:${key}`;
      this.rememberOriginalSlot(slotKey, btnEl);

      const savedPos = positions[key];
      if (savedPos && !savedPos.inFlow && this.pageFreeLayer) {
        if (btnEl.parentElement !== this.pageFreeLayer) {
          this.pageFreeLayer.appendChild(btnEl);
        }
        btnEl.classList.add('is-freely-positioned');
        this.applyFreeCoordsStyle(btnEl, savedPos.xPercent, savedPos.yPercent);
      } else {
        this.restoreOriginalSlot(slotKey, btnEl);
      }

      if (savedPos) {
        this.applyButtonSizeStyles(btnEl, savedPos.widthPercent, savedPos.heightPx);
      } else {
        this.applyButtonSizeStyles(btnEl, undefined, undefined);
      }

      btnEl.classList.toggle('is-draggable-cms', this.isAdminEditMode);
      const badgeText =
        savedPos && !savedPos.inFlow
          ? `${Number(savedPos.xPercent).toFixed(1)}% · ${Number(savedPos.yPercent).toFixed(1)}%`
          : savedPos?.widthPercent
            ? `W: ${Number(savedPos.widthPercent).toFixed(1)}%`
            : 'Drag / resize button';
      this.ensureCoordBadge(btnEl, badgeText);
      this.ensureResizeHandle(btnEl, { kind: 'button', key });
      this.attachUniversalDrag(btnEl, { kind: 'button', key });
    });
  }

  syncDefaultTextsUI() {
    const positions = this.siteConfig?.textPositions || {};
    document.querySelectorAll('[data-cms-text-key]').forEach((textEl) => {
      const key = textEl.dataset.cmsTextKey;
      if (!key) return;
      const slotKey = `text:${key}`;
      this.rememberOriginalSlot(slotKey, textEl);

      const savedPos = positions[key];
      if (savedPos && !savedPos.inFlow && this.pageFreeLayer) {
        if (textEl.parentElement !== this.pageFreeLayer) {
          this.pageFreeLayer.appendChild(textEl);
        }
        textEl.classList.add('is-freely-positioned', 'is-freely-positioned-text');
        this.applyFreeCoordsStyle(textEl, savedPos.xPercent, savedPos.yPercent);
      } else {
        this.restoreOriginalSlot(slotKey, textEl, ['is-freely-positioned-text']);
      }

      if (savedPos?.widthPercent) {
        textEl.style.width = `${savedPos.widthPercent}%`;
        textEl.style.maxWidth = 'none';
      }

      textEl.classList.toggle('is-draggable-cms', this.isAdminEditMode);
      const badgeText =
        savedPos && !savedPos.inFlow
          ? `${Number(savedPos.xPercent).toFixed(1)}% · ${Number(savedPos.yPercent).toFixed(1)}%`
          : 'Drag text';
      this.ensureCoordBadge(textEl, badgeText);
      this.ensureResizeHandle(textEl, { kind: 'text', key });
      this.attachUniversalDrag(textEl, { kind: 'text', key });
    });
  }

  syncDefaultImagesUI() {
    const positions = this.siteConfig?.imagePositions || {};
    document.querySelectorAll('[data-cms-img-key]').forEach((imgBox) => {
      const key = imgBox.dataset.cmsImgKey;
      if (!key) return;
      const slotKey = `img:${key}`;
      this.rememberOriginalSlot(slotKey, imgBox);

      const savedPos = positions[key];
      if (savedPos && !savedPos.inFlow && this.pageFreeLayer) {
        if (imgBox.parentElement !== this.pageFreeLayer) {
          this.pageFreeLayer.appendChild(imgBox);
        }
        imgBox.classList.add('is-freely-positioned', 'is-freely-positioned-media');
        this.applyFreeCoordsStyle(imgBox, savedPos.xPercent, savedPos.yPercent);
      } else {
        this.restoreOriginalSlot(slotKey, imgBox, ['is-freely-positioned-media']);
      }

      if (savedPos?.widthPercent) {
        imgBox.style.width = `${savedPos.widthPercent}%`;
        imgBox.style.maxWidth = 'none';
        if (imgBox.id === 'hero-media-slot') {
          imgBox.style.flex = '0 0 auto';
        }
      }

      imgBox.classList.toggle('is-draggable-cms', this.isAdminEditMode);
      if (imgBox.tagName !== 'IMG') {
        const badgeText =
          savedPos && !savedPos.inFlow
            ? `${Number(savedPos.xPercent).toFixed(1)}% · ${Number(savedPos.yPercent).toFixed(1)}%`
            : 'Drag / resize image';
        this.ensureCoordBadge(imgBox, badgeText);
        this.ensureResizeHandle(imgBox, { kind: 'image', key });
      }
      this.attachUniversalDrag(imgBox, { kind: 'image', key });
    });
  }

  syncDefaultBlocksUI() {
    const positions = this.siteConfig?.blockPositions || {};
    document.querySelectorAll('[data-cms-block-key]').forEach((blockEl) => {
      const key = blockEl.dataset.cmsBlockKey;
      if (!key) return;
      const slotKey = `block:${key}`;
      this.rememberOriginalSlot(slotKey, blockEl);

      const savedPos = positions[key];
      if (savedPos && !savedPos.inFlow && this.pageFreeLayer) {
        if (blockEl.parentElement !== this.pageFreeLayer) {
          const rect = blockEl.getBoundingClientRect();
          this.ensureFlowPlaceholder(slotKey, blockEl, rect);
          if (!savedPos.widthPercent && this.pageCanvasWrap && rect.width > 0) {
            const pageW = Math.max(1, this.pageCanvasWrap.getBoundingClientRect().width);
            savedPos.widthPercent = clamp(
              10,
              100,
              Math.round((rect.width / pageW) * 1000) / 10
            );
          }
          this.pageFreeLayer.appendChild(blockEl);
        }
        blockEl.classList.add('is-freely-positioned', 'is-freely-positioned-block');
        this.applyFreeCoordsStyle(blockEl, savedPos.xPercent, savedPos.yPercent);
      } else {
        this.restoreOriginalSlot(slotKey, blockEl, ['is-freely-positioned-block']);
      }

      if (savedPos?.widthPercent) {
        blockEl.style.width = `${savedPos.widthPercent}%`;
        blockEl.style.maxWidth = 'none';
      }

      blockEl.classList.toggle('is-draggable-cms', this.isAdminEditMode);
      const badgeText =
        savedPos && !savedPos.inFlow
          ? `${Number(savedPos.xPercent).toFixed(1)}% · ${Number(savedPos.yPercent).toFixed(1)}%`
          : 'Drag / resize block';
      this.ensureCoordBadge(blockEl, badgeText);
      this.ensureResizeHandle(blockEl, { kind: 'block', key });
      this.attachUniversalDrag(blockEl, { kind: 'block', key });
    });

    this.syncFeaturesGridResponsiveness();
    this.resolveAllBlockOverlaps();
    this.syncPageCanvasMinHeight();
  }

  resetAllButtonPositions() {
    if (!this.siteConfig) return;
    this.siteConfig.buttonPositions = {};

    this.originalSlots.forEach((orig, slotKey) => {
      if (!slotKey.startsWith('btn:')) return;
      const key = slotKey.slice(4);
      const btnEl = document.querySelector(`[data-cms-btn-key="${key}"]`);
      if (btnEl) this.restoreOriginalSlot(slotKey, btnEl);
    });

    if (Array.isArray(this.siteConfig.customButtons)) {
      this.siteConfig.customButtons.forEach((btn, idx) => {
        btn.xPercent = Math.min(86, 22 + (idx % 4) * 14);
        btn.yPercent = Math.min(92, 10 + idx * 4);
      });
    }

    this.renderFeatures();
    this.renderAllCustomButtons();
    this.syncDefaultButtonsUI();
    this.applyHiddenElements();
  }

  resetAllTextPositions() {
    if (!this.siteConfig) return;
    this.siteConfig.textPositions = {};

    this.originalSlots.forEach((orig, slotKey) => {
      if (!slotKey.startsWith('text:')) return;
      const key = slotKey.slice(5);
      const el = document.querySelector(`[data-cms-text-key="${key}"]`);
      if (el) this.restoreOriginalSlot(slotKey, el, ['is-freely-positioned-text']);
    });

    this.renderAllCustomTexts();
    this.syncDefaultTextsUI();
    this.applyHiddenElements();
  }

  resetAllImagePositions() {
    if (!this.siteConfig) return;
    this.siteConfig.imagePositions = {};

    this.originalSlots.forEach((orig, slotKey) => {
      if (!slotKey.startsWith('img:')) return;
      const key = slotKey.slice(4);
      const el = document.querySelector(`[data-cms-img-key="${key}"]`);
      if (el) this.restoreOriginalSlot(slotKey, el, ['is-freely-positioned-media']);
    });

    this.renderAllCustomImages();
    this.syncDefaultImagesUI();
    this.applyHiddenElements();
  }

  resetAllBlockPositions() {
    if (!this.siteConfig) return;
    this.siteConfig.blockPositions = {};

    this.originalSlots.forEach((orig, slotKey) => {
      if (!slotKey.startsWith('block:')) return;
      const key = slotKey.slice(6);
      const el = document.querySelector(`[data-cms-block-key="${key}"]`);
      if (el) this.restoreOriginalSlot(slotKey, el, ['is-freely-positioned-block']);
    });

    this.syncDefaultBlocksUI();
    this.applyHiddenElements();
  }

  resetAllLayouts() {
    if (!this.siteConfig) return;
    this.siteConfig.hiddenElements = {};
    this.resetAllButtonPositions();
    this.resetAllTextPositions();
    this.resetAllImagePositions();
    this.resetAllBlockPositions();
  }

  renderAllCustomButtons() {
    this.pageFreeLayer
      ?.querySelectorAll('.custom-cta-btn')
      .forEach((el) => el.remove());

    ['hero', 'features', 'order'].forEach((placement) => {
      const el = document.getElementById(`custom-buttons-${placement}`);
      if (el) {
        el.innerHTML = '';
        el.hidden = true;
      }
    });

    const compact = this.isCompactViewport();
    const items = (this.siteConfig?.customButtons || []).filter((b) =>
      (b.label || '').trim()
    );

    items.forEach((btnCfg) => {
      const a = document.createElement('a');
      const styleClass =
        btnCfg.style === 'primary'
          ? 'btn-primary'
          : btnCfg.style === 'ghost'
            ? 'btn-ghost'
            : 'btn-secondary';

      const useMobileStack = compact && btnCfg.mobileLayout !== 'proportional';
      a.className = `${styleClass} custom-cta-btn${
        useMobileStack ? '' : ' is-freely-positioned'
      }${this.isAdminEditMode ? ' is-draggable-cms' : ''}`;
      a.dataset.btnId = btnCfg.id;
      a.dataset.mobileLayout =
        btnCfg.mobileLayout === 'proportional' ? 'proportional' : 'stack';

      const x = clamp(0.5, 99.5, Number(btnCfg.xPercent ?? 50));
      const y = clamp(0.5, 99.5, Number(btnCfg.yPercent ?? 12));

      const href = (btnCfg.href || '#order').trim() || '#order';
      a.href = href;
      if (/^https?:\/\//i.test(href)) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }

      a.textContent = btnCfg.label;

      if (useMobileStack) {
        const placement = ['hero', 'features', 'order'].includes(btnCfg.placement)
          ? btnCfg.placement
          : 'hero';
        const secContainer = document.getElementById(`custom-buttons-${placement}`);
        if (secContainer) {
          secContainer.hidden = false;
          secContainer.appendChild(a);
        }
      } else if (this.pageFreeLayer) {
        this.applyFreeCoordsStyle(a, x, y);
        this.pageFreeLayer.appendChild(a);
      }

      this.applyButtonSizeStyles(a, btnCfg.widthPercent, btnCfg.heightPx);
      this.ensureCoordBadge(a, `${x.toFixed(1)}% · ${y.toFixed(1)}%`);
      this.ensureResizeHandle(a, { kind: 'button', customItem: btnCfg });
      this.attachUniversalDrag(a, { kind: 'button', customItem: btnCfg });
    });
  }

  renderAllCustomTexts() {
    this.pageFreeLayer
      ?.querySelectorAll('.custom-text-block')
      .forEach((el) => el.remove());

    const items = this.siteConfig?.customTexts || [];
    items.forEach((txtCfg) => {
      const tag = ['h2', 'h3', 'p', 'span'].includes(txtCfg.tag) ? txtCfg.tag : 'p';
      const el = document.createElement(tag);
      el.className = `custom-text-block is-freely-positioned is-freely-positioned-text${
        this.isAdminEditMode ? ' is-draggable-cms' : ''
      }`;
      el.dataset.textId = txtCfg.id;
      el.textContent = txtCfg.text || '';

      const x = clamp(0.5, 99.5, Number(txtCfg.xPercent ?? 45));
      const y = clamp(0.5, 99.5, Number(txtCfg.yPercent ?? 18));
      const w = clamp(10, 96, Number(txtCfg.widthPercent ?? 38));

      el.style.width = `${w}%`;
      el.style.maxWidth = 'none';
      el.style.fontSize = `${clamp(11, 72, Number(txtCfg.fontSize) || 18)}px`;
      el.style.fontWeight = String(txtCfg.fontWeight || 500);
      if (txtCfg.color) {
        el.style.color = txtCfg.color;
      }

      this.applyFreeCoordsStyle(el, x, y);
      this.pageFreeLayer?.appendChild(el);

      this.ensureCoordBadge(el, `${x.toFixed(1)}% · ${y.toFixed(1)}%`);
      this.ensureResizeHandle(el, { kind: 'text', customItem: txtCfg });
      this.attachUniversalDrag(el, { kind: 'text', customItem: txtCfg });
    });
  }

  renderAllCustomImages() {
    this.pageFreeLayer
      ?.querySelectorAll('.custom-image-block')
      .forEach((el) => el.remove());

    const items = this.siteConfig?.customImages || [];
    items.forEach((imgCfg) => {
      if (!imgCfg.src) return;
      const fig = document.createElement('figure');
      fig.className = `custom-image-block is-freely-positioned is-freely-positioned-media${
        this.isAdminEditMode ? ' is-draggable-cms' : ''
      }`;
      fig.dataset.imgId = imgCfg.id;

      const x = clamp(0.5, 99.5, Number(imgCfg.xPercent ?? 70));
      const y = clamp(0.5, 99.5, Number(imgCfg.yPercent ?? 18));
      const w = clamp(10, 96, Number(imgCfg.widthPercent ?? 24));
      const radius = clamp(0, 48, Number(imgCfg.borderRadius ?? 12));

      fig.style.width = `${w}%`;
      fig.style.maxWidth = 'none';
      fig.style.borderRadius = `${radius}px`;
      if (imgCfg.aspectRatio && imgCfg.aspectRatio !== 'auto') {
        fig.style.aspectRatio = imgCfg.aspectRatio;
      }

      const img = document.createElement('img');
      img.src = imgCfg.src;
      img.alt = imgCfg.alt || 'Custom image';
      img.referrerPolicy = 'no-referrer';
      img.style.borderRadius = `${radius}px`;
      fig.appendChild(img);

      this.applyFreeCoordsStyle(fig, x, y);
      this.pageFreeLayer?.appendChild(fig);

      this.ensureCoordBadge(fig, `${x.toFixed(1)}% · ${y.toFixed(1)}%`);
      this.ensureResizeHandle(fig, { kind: 'image', customItem: imgCfg });
      this.attachUniversalDrag(fig, { kind: 'image', customItem: imgCfg });
    });
  }

  attachUniversalDrag(el, { kind = 'button', key = null, customItem = null } = {}) {
    if (!el || el.dataset.cmsDragBound === '1') return;
    el.dataset.cmsDragBound = '1';

    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let startScrollTop = 0;
    let initLeft = 0;
    let initTop = 0;
    let lastValidLeft = 0;
    let lastValidTop = 0;
    let grabRatioX = 0.5;
    let grabRatioY = 0.5;
    let elWidth = 0;
    let elHeight = 0;
    let maxTravelX = 1;
    let maxTravelY = 1;
    let snapTargets = null;
    let collisionObstacles = [];

    el.addEventListener('dragstart', (e) => {
      if (this.isAdminEditMode) e.preventDefault();
    });

    el.addEventListener('pointerdown', (e) => {
      if (!this.isAdminEditMode || e.button !== 0) return;
      if (e.target?.closest?.('.cms-resize-handle')) return;
      const closestDraggable = e.target?.closest?.(
        '[data-cms-btn-key], [data-cms-text-key], [data-cms-img-key], [data-cms-block-key], .custom-cta-btn, .custom-text-block, .custom-image-block'
      );
      if (closestDraggable && closestDraggable !== el) return;
      if (!this.pageCanvasWrap || !this.pageFreeLayer) return;
      if (
        kind === 'button' &&
        this.isCompactViewport() &&
        customItem &&
        customItem.mobileLayout !== 'proportional'
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startScrollTop = this.getScrollTop();

      const pageRect = this.pageCanvasWrap.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      initLeft = elRect.left - pageRect.left;
      initTop = elRect.top - pageRect.top;
      lastValidLeft = initLeft;
      lastValidTop = initTop;
      elWidth = Math.max(1, elRect.width);
      elHeight = Math.max(1, elRect.height);
      grabRatioX = clamp(0, 1, (e.clientX - elRect.left) / elWidth);
      grabRatioY = clamp(0, 1, (e.clientY - elRect.top) / elHeight);
      maxTravelX = Math.max(1, pageRect.width - elWidth);
      maxTravelY = Math.max(1, pageRect.height - elHeight);

      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY + (this.getScrollTop() - startScrollTop);

      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;

        const oldWidth = elWidth;
        const oldHeight = elHeight;

        if (key && el.parentElement !== this.pageFreeLayer && this.pageFreeLayer) {
          const prePageRect = this.pageCanvasWrap.getBoundingClientRect();
          const preElRect = el.getBoundingClientRect();
          const slotPrefix =
            kind === 'image'
              ? 'img:'
              : kind === 'text'
                ? 'text:'
                : kind === 'block'
                  ? 'block:'
                  : 'btn:';
          const slotKey = `${slotPrefix}${key}`;
          this.rememberOriginalSlot(slotKey, el);

          if (kind === 'block') {
            this.ensureFlowPlaceholder(slotKey, el, preElRect);
            const map = this.siteConfig?.blockPositions;
            const existingWidth = map?.[key]?.widthPercent;
            if (!existingWidth && prePageRect.width > 0 && preElRect.width > 0) {
              const frozenWidthPct = clamp(
                10,
                100,
                Math.round((preElRect.width / prePageRect.width) * 1000) / 10
              );
              el.style.width = `${frozenWidthPct}%`;
              el.style.maxWidth = 'none';
              if (this.siteConfig) {
                if (!this.siteConfig.blockPositions) this.siteConfig.blockPositions = {};
                if (!this.siteConfig.blockPositions[key]) {
                  this.siteConfig.blockPositions[key] = {
                    xPercent: 50,
                    yPercent: 50,
                    label: extractCleanText(el, key),
                  };
                }
                this.siteConfig.blockPositions[key].widthPercent = frozenWidthPct;
              }
            }
          } else if (kind === 'text' || kind === 'image') {
            const mapName = kind === 'image' ? 'imagePositions' : 'textPositions';
            const existingWidth = this.siteConfig?.[mapName]?.[key]?.widthPercent;
            if (!existingWidth && prePageRect.width > 0 && preElRect.width > 0) {
              const frozenWidthPct = clamp(
                8,
                96,
                Math.round((preElRect.width / prePageRect.width) * 1000) / 10
              );
              el.style.width = `${frozenWidthPct}%`;
              el.style.maxWidth = 'none';
              if (el.id === 'hero-media-slot') {
                el.style.flex = '0 0 auto';
              }
              if (this.siteConfig) {
                if (!this.siteConfig[mapName]) this.siteConfig[mapName] = {};
                if (!this.siteConfig[mapName][key]) {
                  this.siteConfig[mapName][key] = {
                    xPercent: 50,
                    yPercent: 50,
                    label: extractCleanText(el, key),
                  };
                }
                this.siteConfig[mapName][key].widthPercent = frozenWidthPct;
              }
            }
          }

          this.pageFreeLayer.appendChild(el);
          el.classList.add('is-freely-positioned');
          if (kind === 'text') el.classList.add('is-freely-positioned-text');
          else if (kind === 'image') el.classList.add('is-freely-positioned-media');
          else if (kind === 'block') el.classList.add('is-freely-positioned-block');

          // Re-measure after reparenting so width/height changes never cause a jump
          const postPageRect = this.pageCanvasWrap.getBoundingClientRect();
          const postElRect = el.getBoundingClientRect();
          elWidth = Math.max(1, postElRect.width);
          elHeight = Math.max(1, postElRect.height);
          maxTravelX = Math.max(1, postPageRect.width - elWidth);
          maxTravelY = Math.max(1, postPageRect.height - elHeight);

          initLeft = clamp(
            0,
            maxTravelX,
            initLeft + (oldWidth - elWidth) * grabRatioX
          );
          initTop = clamp(
            0,
            maxTravelY,
            initTop + (oldHeight - elHeight) * grabRatioY
          );
          lastValidLeft = initLeft;
          lastValidTop = initTop;

          const initXPct = clamp(
            0.5,
            99.5,
            Math.round((initLeft / maxTravelX) * 10000) / 100
          );
          const initYPct = clamp(
            0.5,
            99.5,
            Math.round((initTop / maxTravelY) * 10000) / 100
          );
          this.applyFreeCoordsStyle(el, initXPct, initYPct);
        } else {
          // Ensure fresh metrics for already freely positioned elements
          const curPageRect = this.pageCanvasWrap.getBoundingClientRect();
          const curElRect = el.getBoundingClientRect();
          elWidth = Math.max(1, curElRect.width);
          elHeight = Math.max(1, curElRect.height);
          maxTravelX = Math.max(1, curPageRect.width - elWidth);
          maxTravelY = Math.max(1, curPageRect.height - elHeight);
        }

        el.classList.add('is-dragging');
        this.pageCanvasWrap?.classList.add('is-dragging-any');
        snapTargets = this.snapEnabled ? this.collectSnapTargets(el) : null;
        collisionObstacles = this.getCollisionObstacles(el, kind);
      }
      if (!moved) return;

      const rawLeft = clamp(0, maxTravelX, initLeft + dx);
      const rawTop = clamp(0, maxTravelY, initTop + dy);

      const { snappedLeft, snappedTop, vGuide, hGuide } = this.computeSnap(
        rawLeft,
        rawTop,
        elWidth,
        elHeight,
        snapTargets
      );

      const candLeft = clamp(0, maxTravelX, snappedLeft);
      const candTop = clamp(0, maxTravelY, snappedTop);

      const resolved = this.resolveLiveMovePosition(
        lastValidLeft,
        lastValidTop,
        candLeft,
        candTop,
        elWidth,
        elHeight,
        maxTravelX,
        maxTravelY,
        collisionObstacles,
        8
      );

      const finalLeft = clamp(0, maxTravelX, resolved.left);
      const finalTop = clamp(0, maxTravelY, resolved.top);
      lastValidLeft = finalLeft;
      lastValidTop = finalTop;
      el.classList.toggle('is-collision-blocked', resolved.blocked);

      this.renderSmartGuides(
        resolved.blocked ? null : vGuide,
        resolved.blocked ? null : hGuide,
        e.clientX,
        e.clientY
      );

      const xPct = clamp(
        0.5,
        99.5,
        Math.round((finalLeft / maxTravelX) * 10000) / 100
      );
      const yPct = clamp(
        0.5,
        99.5,
        Math.round((finalTop / maxTravelY) * 10000) / 100
      );

      this.applyFreeCoordsStyle(el, xPct, yPct);

      const badge = el.querySelector(':scope > .custom-btn-coords');
      if (badge) {
        badge.textContent = `${xPct.toFixed(1)}% · ${yPct.toFixed(1)}%`;
      }

      if (customItem) {
        customItem.xPercent = xPct;
        customItem.yPercent = yPct;
        this.onElementMoved?.({ kind, customItem, xPercent: xPct, yPercent: yPct });
      } else if (key && this.siteConfig) {
        const mapName =
          kind === 'image'
            ? 'imagePositions'
            : kind === 'text'
              ? 'textPositions'
              : kind === 'block'
                ? 'blockPositions'
                : 'buttonPositions';
        if (!this.siteConfig[mapName]) this.siteConfig[mapName] = {};
        const prev = this.siteConfig[mapName][key] || {};
        this.siteConfig[mapName][key] = {
          ...prev,
          xPercent: xPct,
          yPercent: yPct,
          inFlow: false,
          label: extractCleanText(el, key),
        };
        this.onElementMoved?.({ kind, key, xPercent: xPct, yPercent: yPct });
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      snapTargets = null;
      collisionObstacles = [];
      el.classList.remove('is-dragging', 'is-collision-blocked');
      this.clearSmartGuides();
      if (el.hasPointerCapture?.(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
      if (moved) {
        el.dataset.suppressClick = '1';
        this.resolveOverlapAfterDrop(el, { kind, key, customItem });
        this.syncPageCanvasMinHeight();
        this.onElementCommit?.({ kind, key, customItem });
      }
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    el.addEventListener(
      'click',
      (e) => {
        if (this.isAdminEditMode) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        if (el.dataset.suppressClick === '1') {
          e.preventDefault();
          e.stopImmediatePropagation();
          delete el.dataset.suppressClick;
        }
      },
      true
    );
  }

  renderFeatures() {
    const grid = document.getElementById('features-grid');
    if (!grid) return;

    this.pageFreeLayer
      ?.querySelectorAll('[data-cms-btn-key^="default:feature-inspect-"]')
      .forEach((el) => el.remove());

    grid.querySelectorAll(':scope > .feature-card').forEach((c) => c.remove());
    const features = PRODUCT_CONFIG.features || [];
    features.forEach((feat, idx) => {
      const card = document.createElement('article');
      card.className = `feature-card reveal-item is-revealed${feat.spanWide ? ' is-wide' : ''}`;

      const hasHotspot =
        feat.hotspotId &&
        PRODUCT_CONFIG.hotspots.some((h) => h.id === feat.hotspotId);

      const mediaHtml = feat.imageUrl
        ? `<div class="feature-card-media"><img src="${escapeHtml(feat.imageUrl)}" alt="${escapeHtml(feat.title)}" referrerpolicy="no-referrer" /></div>`
        : '';

      const btnKey = `default:feature-inspect-${feat.hotspotId || idx}`;
      const actionHtml = hasHotspot
        ? `<div class="feature-actions">
            <button type="button" class="feature-inspect-btn" data-cms-btn-key="${escapeHtml(btnKey)}" data-hotspot="${escapeHtml(feat.hotspotId)}">
              <span>Inspect in 3D</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </button>
          </div>`
        : '';

      card.innerHTML = `
        <div>
          <div class="feature-card-top">
            <span class="feature-index">${escapeHtml(feat.index)}. ${escapeHtml(feat.category)}</span>
            <span class="feature-metric">${escapeHtml(feat.metric)}</span>
          </div>
          ${mediaHtml}
          <h3 class="feature-title">${escapeHtml(feat.title)}</h3>
          <p class="feature-body">${escapeHtml(feat.body)}</p>
        </div>
        ${actionHtml}
      `;

      const btn = card.querySelector('.feature-inspect-btn');
      btn?.addEventListener('click', () => {
        if (this.onInspectHotspot) {
          this.onInspectHotspot(feat.hotspotId);
        }
      });

      grid.appendChild(card);
    });
  }

  initOrderForm() {
    const finishPicker = document.getElementById('order-finish-picker');
    const qtyInput = document.getElementById('order-qty-input');
    const qtyDecBtn = document.getElementById('order-qty-dec');
    const qtyIncBtn = document.getElementById('order-qty-inc');
    const form = document.getElementById('order-form');
    const confirmationEl = document.getElementById('order-confirmation');
    const newOrderBtn = document.getElementById('order-another-btn');
    const includedList = document.getElementById('included-items-list');

    if (includedList) {
      includedList.innerHTML = PRODUCT_CONFIG.includedItems
        .map(
          (item) => `
          <li>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span>${escapeHtml(item)}</span>
          </li>`
        )
        .join('');
    }

    if (finishPicker) {
      finishPicker.innerHTML = '';
      PRODUCT_CONFIG.finishes.forEach((finish) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'order-finish-option';
        btn.dataset.finishId = finish.id;
        btn.setAttribute('aria-pressed', String(finish.id === this.selectedFinishId));
        if (finish.id === this.selectedFinishId) btn.classList.add('is-active');

        btn.innerHTML = `
          <span class="order-finish-swatch" style="background-color:${finish.swatch};"></span>
          <span class="order-finish-name">${escapeHtml(finish.label)}</span>
        `;

        btn.addEventListener('click', () => {
          this.setSelectedFinish(finish.id, { notify: true });
        });

        finishPicker.appendChild(btn);
      });
    }

    const syncTotals = () => {
      const unit = Number(PRODUCT_CONFIG.price) || 0;
      const total = unit * this.quantity;
      const finish =
        PRODUCT_CONFIG.finishes.find((f) => f.id === this.selectedFinishId) ||
        PRODUCT_CONFIG.finishes[0];

      document.getElementById('summary-finish-name').textContent = finish.label;
      document.getElementById('summary-finish-dot').style.backgroundColor =
        finish.swatch;
      document.getElementById('summary-qty').textContent = String(this.quantity);
      document.getElementById('summary-unit-price').textContent =
        `${PRODUCT_CONFIG.currency}${unit}`;
      document.getElementById('summary-total-price').textContent =
        `${PRODUCT_CONFIG.currency}${total.toLocaleString('en-US')}`;
    };

    const setQuantity = (nextQty) => {
      this.quantity = Math.max(1, Math.min(10, nextQty));
      if (qtyInput) qtyInput.value = String(this.quantity);
      syncTotals();
    };

    qtyDecBtn?.addEventListener('click', () => setQuantity(this.quantity - 1));
    qtyIncBtn?.addEventListener('click', () => setQuantity(this.quantity + 1));
    qtyInput?.addEventListener('change', () => {
      const parsed = parseInt(qtyInput.value, 10);
      setQuantity(Number.isFinite(parsed) ? parsed : 1);
    });

    const nameInput = document.getElementById('order-name');
    const contactInput = document.getElementById('order-contact');
    const notesInput = document.getElementById('order-notes');
    const nameErr = document.getElementById('order-name-error');
    const contactErr = document.getElementById('order-contact-error');

    const isValidContact = (val) => {
      const trimmed = val.trim();
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
      const digits = trimmed.replace(/[\s\-().+]/g, '');
      const phoneOk = /^\d{7,15}$/.test(digits);
      const handleOk = /^@[a-zA-Z0-9._-]{3,32}$/.test(trimmed);
      return emailOk || phoneOk || handleOk;
    };

    const clearFieldError = (input, errEl) => {
      input?.removeAttribute('aria-invalid');
      if (errEl) errEl.textContent = '';
    };

    nameInput?.addEventListener('input', () => clearFieldError(nameInput, nameErr));
    contactInput?.addEventListener('input', () =>
      clearFieldError(contactInput, contactErr)
    );

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      let valid = true;

      const nameVal = (nameInput?.value || '').trim();
      const contactVal = (contactInput?.value || '').trim();
      const notesVal = (notesInput?.value || '').trim();

      if (nameVal.length < 2) {
        valid = false;
        nameInput?.setAttribute('aria-invalid', 'true');
        if (nameErr) nameErr.textContent = 'Please enter your full name (min. 2 characters).';
      }

      if (!isValidContact(contactVal)) {
        valid = false;
        contactInput?.setAttribute('aria-invalid', 'true');
        if (contactErr) {
          contactErr.textContent =
            'Enter a valid email address, phone number, or @handle.';
        }
      }

      if (!valid) return;

      const finish =
        PRODUCT_CONFIG.finishes.find((f) => f.id === this.selectedFinishId) ||
        PRODUCT_CONFIG.finishes[0];
      const unitPrice = Number(PRODUCT_CONFIG.price) || 0;
      const total = unitPrice * this.quantity;
      const orderRef = `AX1-${Math.floor(1000 + Math.random() * 9000)}`;

      const savedOrder = saveOrderToInbox({
        ref: orderRef,
        name: nameVal,
        contact: contactVal,
        notes: notesVal,
        finishLabel: finish.label,
        quantity: this.quantity,
        unitPrice,
        totalPrice: total,
        currency: PRODUCT_CONFIG.currency,
      });
      this.onOrderSubmitted?.(savedOrder);

      document.getElementById('confirm-ref').textContent = orderRef;
      document.getElementById('confirm-summary').textContent =
        `${this.quantity}x ${PRODUCT_CONFIG.brand} (${finish.label}) · ${PRODUCT_CONFIG.currency}${total.toLocaleString('en-US')}`;
      document.getElementById('confirm-recipient').textContent =
        `${nameVal} · ${contactVal}${notesVal ? ` · Note: ${notesVal}` : ''}`;

      form.hidden = true;
      confirmationEl.hidden = false;
    });

    newOrderBtn?.addEventListener('click', () => {
      confirmationEl.hidden = true;
      form.hidden = false;
      form.reset();
      setQuantity(1);
      this.setSelectedFinish(this.selectedFinishId, { notify: false });
      nameInput?.focus();
    });

    this.syncOrderTotals = syncTotals;
    syncTotals();
  }

  setSelectedFinish(finishId, { notify = false } = {}) {
    const exists = PRODUCT_CONFIG.finishes.some((f) => f.id === finishId);
    if (!exists) return;
    this.selectedFinishId = finishId;

    document.querySelectorAll('.order-finish-option').forEach((btn) => {
      const active = btn.dataset.finishId === finishId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.syncOrderTotals?.();

    if (notify && this.onOrderFinishChange) {
      this.onOrderFinishChange(finishId);
    }
  }

  renderContacts() {
    const { email, phone, location, hours, socials } = PRODUCT_CONFIG.contacts;

    const emailEl = document.getElementById('contact-email');
    if (emailEl) {
      emailEl.textContent = email;
      emailEl.href = `mailto:${email}`;
    }

    const phoneEl = document.getElementById('contact-phone');
    if (phoneEl) {
      phoneEl.textContent = phone;
      phoneEl.href = `tel:${phone.replace(/[^+\d]/g, '')}`;
    }

    const locEl = document.getElementById('contact-location');
    if (locEl) locEl.textContent = location;

    const hoursEl = document.getElementById('contact-hours');
    if (hoursEl) hoursEl.textContent = hours;

    const socialContainer = document.getElementById('contact-socials');
    if (socialContainer) {
      socialContainer.innerHTML = (socials || [])
        .map(
          (s) => `
          <a href="${escapeHtml(s.href)}" class="social-link">
            <span class="social-name">${escapeHtml(s.label)}</span>
            <span class="social-handle">${escapeHtml(s.note)}</span>
          </a>`
        )
        .join('');
    }
  }

  initLegalModal() {
    const modal = document.getElementById('legal-modal');
    const titleEl = document.getElementById('legal-modal-title');
    const bodyEl = document.getElementById('legal-modal-body');
    const closeBtn = document.getElementById('legal-modal-close');

    if (!modal) return;

    document.querySelectorAll('[data-legal-key]').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const key = trigger.dataset.legalKey;
        const entry = PRODUCT_CONFIG.legalModals[key];
        if (!entry) return;
        titleEl.textContent = entry.title;
        bodyEl.textContent = entry.body;
        if (typeof modal.showModal === 'function') {
          modal.showModal();
        } else {
          modal.setAttribute('open', '');
        }
      });
    });

    closeBtn?.addEventListener('click', () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.removeAttribute('open');
    });

    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (typeof modal.close === 'function') modal.close();
        else modal.removeAttribute('open');
      }
    });
  }

  initScrollReveal() {
    const items = document.querySelectorAll('.reveal-item');
    if (!items.length) return;

    const reduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('is-revealed'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    items.forEach((el) => observer.observe(el));
    this.revealObserver = observer;
  }

  dispose() {
    this.revealObserver?.disconnect();
    window.removeEventListener('scroll', this.syncHeaderScroll);
    this.siteViewport?.removeEventListener('scroll', this.syncHeaderScroll);
    window.removeEventListener('resize', this.onViewportResize);
  }
}
