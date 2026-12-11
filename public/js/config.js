/**
 * Centralized configuration for the Aether X1 Commercial Landing Page & 3D Showcase.
 *
 * Localization note:
 * All visible copy, product specs, hotspots, feature cards, order options,
 * and contact details are defined here so text can easily be switched to
 * Ukrainian (uk-UA) or any other language.
 */

export const PRODUCT_CONFIG = {
  brand: 'Aether X1',
  subtitle: 'Reference Wireless Headphones',
  price: 549,
  currency: '$',
  sku: 'AX1-STUDIO-2026',

  ui: {
    explodeView: 'Explode View',
    resetView: 'Reset View',
    autoRotate: 'Auto-Orbit',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    closeCard: 'Close details',
    prevFeature: 'Previous feature',
    nextFeature: 'Next feature',
    interactionHint: 'Drag to orbit · Pinch or +/- to zoom · Select a node to inspect',
    webglFallbackTitle: '3D Viewport Unavailable',
    webglFallbackBody:
      'Hardware-accelerated WebGL is disabled or unavailable in this browser. Enable WebGL to inspect the Aether X1 in 3D.',
    finishLabel: 'Finish',
  },

  finishes: [
    {
      id: 'obsidian',
      label: 'Obsidian Matte',
      swatch: '#1f242e',
      bodyColor: 0x1c2029,
      metalAccent: 0xcab08a,
      cushionColor: 0x161920,
      grilleColor: 0x12151c,
    },
    {
      id: 'titanium',
      label: 'Brushed Titanium',
      swatch: '#9aa3b2',
      bodyColor: 0x828b98,
      metalAccent: 0xdce1ea,
      cushionColor: 0x20252e,
      grilleColor: 0x2a303c,
    },
    {
      id: 'midnight',
      label: 'Midnight Cobalt',
      swatch: '#233652',
      bodyColor: 0x1d2e47,
      metalAccent: 0x85addb,
      cushionColor: 0x141a25,
      grilleColor: 0x101723,
    },
  ],

  camera: {
    fov: 38,
    near: 0.1,
    far: 50,
    defaultPos: [2.25, 1.64, 3.28],
    defaultTarget: [0, 1.15, 0],
    mobileDefaultPos: [2.55, 1.7, 3.95],
    mobileDefaultTarget: [0, 1.02, 0],
    minDistance: 1.5,
    maxDistance: 5.8,
    minPolarAngle: 0.22,
    maxPolarAngle: Math.PI * 0.485,
  },

  // Set to a .glb URL later to replace the procedural geometry cleanly
  externalModelUrl: null,

  hotspots: [
    {
      id: 'driver',
      index: '01',
      shortLabel: 'Driver',
      title: 'Acoustic Driver',
      specBadge: '40 mm Beryllium · 5 Hz – 42 kHz',
      description:
        'Custom-molded 40 mm pure beryllium dynamic diaphragm paired with an oxygen-free copper voice coil and neodymium magnet assembly for ultra-low distortion.',
      anchor: [0.88, 0.86, 0.0],
      anchorNodeName: 'anchor_driver',
      cameraPos: [1.92, 1.24, 2.02],
      cameraTarget: [0.92, 0.88, 0.0],
      targetPartIds: ['driverRight', 'grilleRight'],
      targetSide: 'right',
      explodeOnFocus: true,
    },
    {
      id: 'anc',
      index: '02',
      shortLabel: 'ANC',
      title: 'Active Noise Cancellation',
      specBadge: 'Hybrid 8-Mic · -46 dB Isolation',
      description:
        'Dual-array feedforward and feedback MEMS microphones sample ambient sound 48,000 times per second, sealing out cabin roar while preserving vocal transparency.',
      anchor: [1.15, 0.94, 0.14],
      anchorNodeName: 'anchor_anc',
      cameraPos: [2.32, 1.26, 1.82],
      cameraTarget: [1.04, 0.88, 0.04],
      targetPartIds: ['ancMicRight', 'faceplateRight', 'accentRingRight'],
      targetSide: 'right',
      explodeOnFocus: true,
    },
    {
      id: 'battery',
      index: '03',
      shortLabel: 'Power',
      title: 'Battery & Fast Charge',
      specBadge: '45 h Playback · USB-C Rapid',
      description:
        'High-density lithium-polymer cell and custom multi-layer audio PCB deliver 45 hours of continuous ANC playback. A 10-minute USB-C charge restores 6 hours.',
      anchor: [-1.08, 0.86, 0.0],
      anchorNodeName: 'anchor_battery',
      cameraPos: [-2.12, 1.08, 1.78],
      cameraTarget: [-0.98, 0.82, 0.0],
      targetPartIds: ['pcbLeft', 'usbPort', 'powerModule'],
      targetSide: 'left',
      explodeOnFocus: true,
    },
    {
      id: 'ergonomics',
      index: '04',
      shortLabel: 'Fit',
      title: 'Ergonomic Fit',
      specBadge: 'Memory Foam · Symmetrical Yoke',
      description:
        'Acoustic-grade slow-rebound memory foam wrapped in perforated lambskin protein leather meets stepless anodized titanium sliders and a balanced dual-arm yoke.',
      anchor: [-0.84, 1.24, 0.0],
      anchorNodeName: 'anchor_ergonomics',
      cameraPos: [-2.18, 1.56, 1.62],
      cameraTarget: [-0.58, 1.18, 0.0],
      targetPartIds: ['hingeLeft', 'hingeRight', 'cushionLeft', 'cushionRight', 'headbandPad'],
      targetSide: 'both',
      explodeOnFocus: false,
    },
    {
      id: 'connectivity',
      index: '05',
      shortLabel: 'Link',
      title: 'Connectivity',
      specBadge: 'BT 5.4 Multipoint · 22 ms Low-Latency',
      description:
        'Simultaneous dual-device Bluetooth 5.4 multipoint switching with lossless 24-bit/96 kHz USB-C DAC mode and a dedicated 22 ms low-latency studio link.',
      anchor: [0.42, 2.04, 0.0],
      anchorNodeName: 'anchor_connectivity',
      cameraPos: [1.58, 2.38, 1.92],
      cameraTarget: [0.14, 1.88, 0.0],
      targetPartIds: ['antennaInlay', 'headbandArch', 'collarLeft', 'collarRight'],
      targetSide: 'both',
      explodeOnFocus: false,
    },
  ],

  features: [
    {
      index: '01',
      category: 'Acoustic Engineering',
      title: '40 mm Pure Beryllium Transducers',
      metric: '5 Hz – 42 kHz · < 0.08% THD',
      body: 'Vapor-deposited beryllium domes are 2.4x stiffer than conventional titanium drivers, eliminating cone breakup across upper harmonics while maintaining tight sub-bass transient control.',
      hotspotId: 'driver',
      spanWide: true,
    },
    {
      index: '02',
      category: 'Materials & Chassis',
      title: 'CNC Anodized Titanium & Acoustic Polymer',
      metric: '285 g · Zero-Gap Yoke',
      body: 'Symmetrical dual-arm wishbone yokes pivot on stainless steel bearings inside satin-finished composite shells, engineered for decades of daily studio and travel wear.',
      hotspotId: 'ergonomics',
      spanWide: false,
    },
    {
      index: '03',
      category: 'Power Architecture',
      title: '45-Hour Endurance with Rapid USB-C',
      metric: '1,420 mAh · 10 min = 6 h',
      body: 'A custom dual-rail power stage isolates analog audio from RF logic while sustaining 45 hours of active noise cancellation on a single charge.',
      hotspotId: 'battery',
      spanWide: false,
    },
    {
      index: '04',
      category: 'Adaptive Isolation',
      title: 'Hybrid 8-Mic ANC & Natural Transparency',
      metric: '-46 dB · 48 kHz Sampling',
      body: 'Matched feedforward and feedback MEMS microphones cancel low-frequency cabin drone without introducing artificial hiss or ear-drum pressure.',
      hotspotId: 'anc',
      spanWide: false,
    },
    {
      index: '05',
      category: 'Real-World Workflows',
      title: 'Mastering Desk to Long-Haul Flight',
      metric: 'BT 5.4 Multipoint · 24-bit/96 kHz DAC',
      body: 'Plug directly into your workstation via lossless USB-C audio for zero-latency tracking, or pair simultaneously with laptop and phone via Bluetooth 5.4 multipoint.',
      hotspotId: 'connectivity',
      spanWide: true,
    },
  ],

  includedItems: [
    'Aether X1 Wireless Headphones',
    'Braided USB-C Lossless DAC Cable (1.5 m)',
    'Balanced 3.5 mm Studio Analog Cable',
    'Hard-Shell Molded Travel Case',
  ],

  contacts: {
    email: 'concierge@aether-acoustics.example',
    phone: '+1 (415) 890-4420',
    location: '742 Townsend St, Suite 310, San Francisco, CA',
    hours: 'Mon–Sat · 10:00 – 19:00 PST',
    socials: [
      { label: 'Telegram', href: '#contacts', note: '@aether_acoustics' },
      { label: 'Instagram', href: '#contacts', note: '@aether.audio' },
      { label: 'YouTube', href: '#contacts', note: 'Aether Acoustics Lab' },
      { label: 'X / Twitter', href: '#contacts', note: '@aetheraudio' },
    ],
  },

  legalModals: {
    warranty: {
      title: '2-Year Studio Hardware Warranty',
      body: 'Every Aether X1 unit includes a 24-month comprehensive coverage plan covering acoustic drivers, battery cells, Bluetooth modules, and CNC hinge assemblies. Cushions and cables are covered under our 12-month wear replacement program.',
    },
    shipping: {
      title: 'Global Insured Dispatch',
      body: 'Orders ship within 2 business days via express courier with full transit insurance. Standard delivery takes 2–4 business days in North America & Europe, and includes a 30-day studio audition return window.',
    },
    privacy: {
      title: 'Reservation Privacy Notice',
      body: 'Contact details submitted in the reservation form are used solely to coordinate finish allocation, order confirmation, and delivery updates. No payment is charged until your serial unit is ready for dispatch.',
    },
  },
};
