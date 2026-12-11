/**
 * Smooth mouse + scroll parallax controller scoped to the 3D stage -> Features curtain transition.
 * Supports both window scroll (visitor / preview mode) and split-screen #site-viewport scroll
 * when the DevTools-style Admin Builder panel is docked.
 */

export class ParallaxController {
  constructor({ scene3d } = {}) {
    this.scene3d = scene3d;
    this.heroEl = document.getElementById('tour');
    this.stageSectionEl = document.getElementById('tour-stage');
    this.featuresEl = document.getElementById('features');
    this.stageShellEl = document.getElementById('stage-parallax-shell');
    this.featuresInnerEl = document.getElementById('features-transition-inner');
    this.workbenchShellEl = document.getElementById('workbench-shell');
    this.siteViewportEl = document.getElementById('site-viewport');

    this.layers = Array.from(document.querySelectorAll('[data-parallax-depth]')).map(
      (el) => ({
        el,
        depth: parseFloat(el.dataset.parallaxDepth || '0'),
        scrollFactor: parseFloat(el.dataset.parallaxScroll || '40'),
      })
    );

    this.featuresDocTop = 900;
    this.transitionStart = 100;
    this.transitionEnd = 900;
    this.viewportW = Math.max(1, window.innerWidth || 1280);
    this.viewportH = Math.max(1, window.innerHeight || 800);

    this.targetX = 0;
    this.targetY = 0;
    this.currentX = 0;
    this.currentY = 0;
    this.scrollTarget = 0;
    this.scrollCurrent = 0;

    this.isTransitionNearViewport = true;
    this.frameId = 0;
    this.lastTime = 0;
    this.isDisposed = false;

    this.prefersReduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!this.prefersReduced) {
      this.updateMetrics();
      this.bindEvents();
      this.updateScrollTarget();
      this.scrollCurrent = this.scrollTarget;
      this.applyTransforms();
    }
  }

  isSplitActive() {
    return Boolean(this.workbenchShellEl?.classList.contains('is-split-active'));
  }

  getScrollTop() {
    if (this.isSplitActive() && this.siteViewportEl) {
      return this.siteViewportEl.scrollTop;
    }
    return window.scrollY;
  }

  updateMetrics = () => {
    const split = this.isSplitActive();
    if (split && this.siteViewportEl) {
      const vpRect = this.siteViewportEl.getBoundingClientRect();
      this.viewportW = Math.max(1, this.siteViewportEl.clientWidth || vpRect.width || 1280);
      this.viewportH = Math.max(1, this.siteViewportEl.clientHeight || vpRect.height || 800);

      if (this.featuresEl) {
        this.featuresDocTop =
          this.featuresEl.getBoundingClientRect().top -
          vpRect.top +
          this.siteViewportEl.scrollTop;
      } else if (this.stageSectionEl) {
        this.featuresDocTop =
          this.stageSectionEl.getBoundingClientRect().bottom -
          vpRect.top +
          this.siteViewportEl.scrollTop;
      }
    } else {
      this.viewportW = Math.max(1, window.innerWidth || 1280);
      this.viewportH = Math.max(1, window.innerHeight || 800);

      if (this.featuresEl) {
        this.featuresDocTop =
          this.featuresEl.getBoundingClientRect().top + window.scrollY;
      } else if (this.stageSectionEl) {
        this.featuresDocTop =
          this.stageSectionEl.getBoundingClientRect().bottom + window.scrollY;
      }
    }

    this.transitionStart = Math.max(0, this.featuresDocTop - this.viewportH);
    this.transitionEnd = Math.max(this.transitionStart + 200, this.featuresDocTop);

    this.updateScrollTarget();
    this.ensureLoop();
  };

  updateScrollTarget() {
    const span = Math.max(1, this.transitionEnd - this.transitionStart);
    const raw = (this.getScrollTop() - this.transitionStart) / span;
    this.scrollTarget = Math.min(1, Math.max(0, raw));
  }

  bindEvents() {
    this.onPointerMove = (e) => {
      if (this.isSplitActive() && this.siteViewportEl) {
        const vpRect = this.siteViewportEl.getBoundingClientRect();
        this.targetX = ((e.clientX - vpRect.left) / Math.max(1, vpRect.width) - 0.5) * 2;
        this.targetY = ((e.clientY - vpRect.top) / Math.max(1, vpRect.height) - 0.5) * 2;
      } else {
        this.targetX = (e.clientX / this.viewportW - 0.5) * 2;
        this.targetY = (e.clientY / this.viewportH - 0.5) * 2;
      }
      const stageVisible = this.scrollCurrent < 0.999 || this.scrollTarget < 0.999;
      if (this.isTransitionNearViewport && stageVisible) {
        this.ensureLoop();
      }
    };

    this.onPointerLeave = () => {
      this.targetX = 0;
      this.targetY = 0;
      const stageVisible = this.scrollCurrent < 0.999 || this.scrollTarget < 0.999;
      if (this.isTransitionNearViewport && stageVisible) {
        this.ensureLoop();
      }
    };

    this.onScroll = () => {
      const prev = this.scrollTarget;
      this.updateScrollTarget();
      if (this.scrollTarget !== prev) {
        this.ensureLoop();
      }
    };

    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    document.addEventListener('pointerleave', this.onPointerLeave, { passive: true });
    window.addEventListener('scroll', this.onScroll, { passive: true });
    this.siteViewportEl?.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('resize', this.updateMetrics, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.updateMetrics);
      if (this.siteViewportEl) this.resizeObserver.observe(this.siteViewportEl);
      if (this.heroEl) this.resizeObserver.observe(this.heroEl);
      if (this.featuresEl) this.resizeObserver.observe(this.featuresEl);
    }

    this.setVisibilityRoot(this.isSplitActive() ? this.siteViewportEl : null);
  }

  setVisibilityRoot(rootEl = null) {
    this.visibilityObserver?.disconnect();
    const observeTarget = this.stageSectionEl || this.heroEl;
    if (!observeTarget || typeof IntersectionObserver === 'undefined') return;

    this.visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const near = entry.isIntersecting;
        if (near === this.isTransitionNearViewport) return;
        this.isTransitionNearViewport = near;
        if (near) {
          this.updateScrollTarget();
          this.ensureLoop();
        }
      },
      { root: rootEl, rootMargin: '220px 0px', threshold: 0 }
    );
    this.visibilityObserver.observe(observeTarget);
  }

  applyTransforms() {
    const p = this.scrollCurrent;

    if (this.isTransitionNearViewport) {
      for (const layer of this.layers) {
        const tx = (this.currentX * layer.depth * 26).toFixed(2);
        const ty = (
          this.currentY * layer.depth * 20 -
          p * layer.scrollFactor
        ).toFixed(2);
        layer.el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }

      if (this.stageShellEl) {
        const stageY = (p * 42).toFixed(2);
        const stageOpacity = Math.max(0, 1 - p * 1.25).toFixed(3);
        this.stageShellEl.style.transform = `translate3d(0, ${stageY}px, 0)`;
        this.stageShellEl.style.opacity = stageOpacity;
        this.stageShellEl.style.pointerEvents = p > 0.72 ? 'none' : '';
      }
    }

    if (this.featuresInnerEl) {
      const enterY = ((1 - p) * 20).toFixed(2);
      this.featuresInnerEl.style.transform = `translate3d(0, ${enterY}px, 0)`;
    }

    if (this.scene3d && typeof this.scene3d.setParallaxOffset === 'function') {
      const dampedFade = Math.max(0, 1 - p * 0.85);
      this.scene3d.setParallaxOffset(
        this.currentX * dampedFade,
        this.currentY * dampedFade,
        p
      );
    }
  }

  ensureLoop() {
    if (this.isDisposed || this.frameId !== 0) return;
    this.lastTime = performance.now();
    this.frameId = window.requestAnimationFrame(this.tick);
  }

  tick = (now) => {
    this.frameId = 0;
    if (this.isDisposed) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const alpha = 1 - Math.exp(-8.2 * dt);

    this.currentX += (this.targetX - this.currentX) * alpha;
    this.currentY += (this.targetY - this.currentY) * alpha;
    this.scrollCurrent += (this.scrollTarget - this.scrollCurrent) * alpha;

    const dx = Math.abs(this.targetX - this.currentX);
    const dy = Math.abs(this.targetY - this.currentY);
    const ds = Math.abs(this.scrollTarget - this.scrollCurrent);
    const settled = dx < 0.0005 && dy < 0.0005 && ds < 0.0005;

    if (settled) {
      this.currentX = this.targetX;
      this.currentY = this.targetY;
      this.scrollCurrent = this.scrollTarget;
    }

    this.applyTransforms();

    if (!settled) {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    window.cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.resizeObserver?.disconnect();
    this.visibilityObserver?.disconnect();
    window.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('scroll', this.onScroll);
    this.siteViewportEl?.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('resize', this.updateMetrics);
  }
}
