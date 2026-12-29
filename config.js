/* WARGA BEBAS — Configuration, Supabase Client, Catalogs & World Coordinates */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://znkacrarflbzuadafcmn.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_IZf9DR1fupdhIgPRPOpsEw_UhSn_d2H';

  let sb = null;
  if (global.supabase && typeof global.supabase.createClient === 'function') {
    sb = global.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      realtime: { params: { eventsPerSecond: 15 } }
    });
  }

  const STORAGE_KEYS = {
    USER_ID: 'wb_user_id',
    USER_PIN: 'wb_user_pin',
    AVATAR_EXT: 'wb_avatar_ext', // skin, hairStyle, hairColor (never touches Supabase schema)
    CLOSET: 'wb_closet_items',   // stored items in Lemari Rumah Bersama
    MUTED: 'wb_audio_muted',
    ROOM_CODE: 'wb_last_room',
    CINEMA_URL: 'wb_cinema_url'
  };

  // City Grid Constants (12x12 blocks)
  const GRID = {
    COUNT: 12,
    CELL: 36,       // road-to-road center spacing
    ROAD_W: 10,     // 4-lane boulevard width
    BLOCK: 26,      // usable lot size inside sidewalks
    HALF: 216,      // COUNT * CELL / 2
    WATER_Y: -0.35,
    BEACH_START_X: -222,
    OCEAN_START_X: -242,
    DAY_LENGTH_SEC: 1440 // 24 real-life minutes = 24 in-game hours
  };

  function blockCenter(col, row) {
    return {
      x: -GRID.HALF + col * GRID.CELL + GRID.CELL / 2,
      z: -GRID.HALF + row * GRID.CELL + GRID.CELL / 2
    };
  }

  // Named landmark coordinates (single source of truth for 3D world, GPS, Ojol, & Map)
  const LANDMARKS = {
    rumah: {
      id: 'rumah', name: 'Rumah Bersama', short: 'Rumah',
      x: -126, z: -18, spawnX: -126, spawnZ: -2,
      color: '#10b981', icon: 'home', desc: 'Spawn mabar, Kasur & Lemari'
    },
    mall: {
      id: 'mall', name: 'Mall Kota Bebas', short: 'Mall 2 Lt',
      x: -36, z: -36, doorX: -36, doorZ: -6,
      color: '#0ea5e9', icon: 'building-2', desc: 'Minimarket, Warkop, Outfit & Bioskop'
    },
    minimarket: {
      id: 'minimarket', name: 'Minimarket', short: 'Minimarket',
      x: -51, z: -24, color: '#22c55e', icon: 'shopping-bag'
    },
    foodcourt: {
      id: 'foodcourt', name: 'Warkop & Food Court', short: 'Food Court',
      x: -19, z: -24, color: '#f59e0b', icon: 'coffee'
    },
    outfit: {
      id: 'outfit', name: 'Toko Outfit', short: 'Outfit',
      x: -51, z: -48, color: '#ec4899', icon: 'shirt'
    },
    bioskop: {
      id: 'bioskop', name: 'Bioskop Lt. 2', short: 'Bioskop',
      x: -36, z: -44, floorY: 5.4, color: '#ef4444', icon: 'clapperboard'
    },
    spbu: {
      id: 'spbu', name: 'SPBU Pertabebas', short: 'SPBU',
      x: -90, z: 18, color: '#ef4444', icon: 'fuel', desc: 'Isi bensin & jeriken'
    },
    dealer: {
      id: 'dealer', name: 'Dealer Kendaraan', short: 'Dealer',
      x: 18, z: 18, color: '#3b82f6', icon: 'car', desc: 'Beli motor & mobil baru'
    },
    bengkel: {
      id: 'bengkel', name: 'Bengkel Cat & Servis', short: 'Bengkel',
      x: -90, z: 54, color: '#f97316', icon: 'wrench', desc: 'Cat ulang & servis kendaraan'
    },
    polisi: {
      id: 'polisi', name: 'Kantor Polisi', short: 'Polisi',
      x: 18, z: -54, spawnX: 18, spawnZ: -38,
      color: '#1d4ed8', icon: 'shield', desc: 'Markas kepolisian Kota Bebas'
    },
    taman: {
      id: 'taman', name: 'Taman Bermain', short: 'Taman',
      x: -180, z: 36, ferrisX: -192, ferrisZ: 20, carouselX: -166, carouselZ: 50,
      color: '#eab308', icon: 'ferris-wheel', desc: 'Bianglala neon & komidi putar'
    },
    pantai: {
      id: 'pantai', name: 'Pantai & Dermaga', short: 'Pantai',
      x: -252, z: 18, pierStartX: -234, pierEndX: -292, pierZ: 18,
      color: '#06b6d4', icon: 'waves', desc: 'Sunset, dermaga & berenang'
    },
    raceStart: {
      id: 'raceStart', name: 'Start Jalan Lingkar', short: 'Start',
      x: -216, z: -156, color: '#22c55e', icon: 'flag'
    },
    raceFinish: {
      id: 'raceFinish', name: 'Finis Jalan Lingkar', short: 'Finis',
      x: -216, z: 156, color: '#ef4444', icon: 'flag-triangle-right'
    },
    pusat: {
      id: 'pusat', name: 'Pusat Kota', short: 'Pusat Kota',
      x: 108, z: 0, color: '#64748b', icon: 'landmark', desc: 'Distrik gedung tinggi'
    }
  };

  // Synced traffic light intersections (major 4-way crossings)
  const INTERSECTIONS = [
    { x: -72, z: 0 },
    { x: 0, z: 0 },
    { x: 72, z: 0 },
    { x: 144, z: 0 },
    { x: -72, z: -72 },
    { x: 0, z: -72 },
    { x: 72, z: -72 },
    { x: -72, z: 72 },
    { x: 0, z: 72 },
    { x: 72, z: 72 }
  ];

  // Ojol pickup/drop points around the city
  const OJOL_SPOTS = [
    { name: 'Halte Pusat Kota', x: 78, z: 14 },
    { name: 'Depan Mall Kota Bebas', x: -36, z: 2 },
    { name: 'Gerbang Perumahan', x: -144, z: -30 },
    { name: 'Pintu Taman Bermain', x: -144, z: 36 },
    { name: 'Dermaga Pantai Barat', x: -216, z: 18 },
    { name: 'Alun-Alun Timur', x: 144, z: -36 },
    { name: 'Kantor Polisi Selatan', x: 18, z: -36 },
    { name: 'Dealer Boulevard', x: 18, z: 36 },
    { name: 'SPBU Pertabebas', x: -90, z: 36 },
    { name: 'Menara Timur Laut', x: 108, z: -108 },
    { name: 'Apartemen Selatan', x: 72, z: 126 },
    { name: 'Kampung Nelayan Utara', x: -180, z: -108 }
  ];

  const VEHICLES = {
    matic: {
      id: 'matic', name: 'Motor Matic', type: 'bike', price: 0,
      maxSpeed: 22, accel: 16, brake: 24, turnRate: 2.5,
      fuelCap: 100, fuelBurn: 0.42, seats: 2, defaultColor: '#0ea5e9',
      desc: 'Gesit, irit, gratis di depan Rumah Bersama'
    },
    sport_bike: {
      id: 'sport_bike', name: 'Motor Sport', type: 'bike', price: 180000,
      maxSpeed: 33, accel: 24, brake: 28, turnRate: 2.75,
      fuelCap: 100, fuelBurn: 0.65, seats: 2, defaultColor: '#ef4444',
      desc: 'Fairing agresif, akselerasi kencang buat balapan'
    },
    sedan: {
      id: 'sedan', name: 'Mobil Sedan', type: 'car', price: 250000,
      maxSpeed: 28, accel: 15, brake: 22, turnRate: 2.0,
      fuelCap: 120, fuelBurn: 0.55, seats: 2, defaultColor: '#f8fafc',
      desc: 'Nyaman buat keliling kota & boncengan bareng'
    },
    pickup: {
      id: 'pickup', name: 'Mobil Pikap', type: 'car', price: 320000,
      maxSpeed: 25, accel: 14, brake: 20, turnRate: 1.85,
      fuelCap: 140, fuelBurn: 0.6, seats: 2, defaultColor: '#f59e0b',
      desc: 'Tangguh, bak luas, cocok kerja & nongkrong'
    },
    supercar: {
      id: 'supercar', name: 'Mobil Sport', type: 'car', price: 650000,
      maxSpeed: 40, accel: 28, brake: 32, turnRate: 2.4,
      fuelCap: 130, fuelBurn: 0.85, seats: 2, defaultColor: '#22c55e',
      desc: 'Raja Jalan Lingkar, kecepatan maksimal!'
    }
  };

  const ITEMS = {
    air_mineral: {
      id: 'air_mineral', name: 'Air Mineral', short: 'Air', shop: 'minimarket',
      price: 5000, stamina: 35, breath: 25, color: '#38bdf8', accent: '#0284c7',
      desc: 'Segarkan badan (+35 Stamina)', maxStack: 9, model: 'bottle'
    },
    kopi_kaleng: {
      id: 'kopi_kaleng', name: 'Kopi Kaleng', short: 'Kopi', shop: 'minimarket',
      price: 9000, stamina: 55, breath: 10, color: '#78350f', accent: '#d97706',
      desc: 'Melek & bertenaga (+55 Stamina)', maxStack: 9, model: 'can'
    },
    mi_instan: {
      id: 'mi_instan', name: 'Mi Instan Cup', short: 'Mi Cup', shop: 'minimarket',
      price: 12000, stamina: 65, breath: 0, color: '#dc2626', accent: '#facc15',
      desc: 'Penyelamat lapar (+65 Stamina)', maxStack: 9, model: 'cup'
    },
    roti: {
      id: 'roti', name: 'Roti Krim', short: 'Roti', shop: 'minimarket',
      price: 8000, stamina: 45, breath: 0, color: '#f59e0b', accent: '#fef3c7',
      desc: 'Camilan cepat (+45 Stamina)', maxStack: 9, model: 'bread'
    },
    jeriken: {
      id: 'jeriken', name: 'Jeriken Bensin', short: 'Jeriken', shop: 'minimarket',
      price: 25000, fuel: 65, color: '#dc2626', accent: '#1f2937',
      desc: 'Isi +65% bensin kendaraan terdekat', maxStack: 5, model: 'jerrycan'
    },
    kopi_susu: {
      id: 'kopi_susu', name: 'Es Kopi Susu', short: 'KopSus', shop: 'foodcourt',
      price: 18000, stamina: 70, breath: 0, color: '#92400e', accent: '#fde68a',
      desc: 'Racikan barista warkop (+70 Stamina)', maxStack: 9, model: 'cup'
    },
    nasi_goreng: {
      id: 'nasi_goreng', name: 'Nasi Goreng', short: 'NasGor', shop: 'foodcourt',
      price: 25000, stamina: 100, breath: 0, color: '#b45309', accent: '#f8fafc',
      desc: 'Porsi jumbo komplit (+100 Stamina)', maxStack: 5, model: 'plate'
    },
    teh_manis: {
      id: 'teh_manis', name: 'Es Teh Manis', short: 'Es Teh', shop: 'foodcourt',
      price: 7000, stamina: 40, breath: 20, color: '#d97706', accent: '#fef08a',
      desc: 'Seger buat nongkrong (+40 Stamina)', maxStack: 9, model: 'cup'
    },
    bakso: {
      id: 'bakso', name: 'Bakso Urat', short: 'Bakso', shop: 'foodcourt',
      price: 22000, stamina: 90, breath: 0, color: '#991b1b', accent: '#e2e8f0',
      desc: 'Kuah panas mantap (+90 Stamina)', maxStack: 5, model: 'plate'
    },
    tiket_bioskop: {
      id: 'tiket_bioskop', name: 'Tiket Bioskop', short: 'Tiket', shop: 'bioskop',
      price: 35000, color: '#e11d48', accent: '#fde047',
      desc: 'Masuk studio nobar Lt. 2 Mall', maxStack: 5, model: 'ticket'
    }
  };

  const PALETTES = {
    skin: ['#fde2c4', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#633716'],
    hair: ['#111827', '#3f2e21', '#78350f', '#b45309', '#991b1b', '#e2e8f0', '#0284c7'],
    jacket: ['#0284c7', '#ef4444', '#10b981', '#f59e0b', '#334155', '#ec4899', '#f8fafc', '#14b8a6', '#ea580c', '#1d4ed8'],
    pants: ['#1e293b', '#334155', '#1d4ed8', '#3f2e21', '#475569', '#0f172a', '#78716c', '#065f46'],
    helmet: ['#f59e0b', '#0f172a', '#ef4444', '#0ea5e9', '#10b981', '#f8fafc', '#ec4899', '#eab308'],
    vehicle: ['#0ea5e9', '#ef4444', '#f8fafc', '#f59e0b', '#22c55e', '#1e293b', '#ec4899', '#f97316', '#3b82f6', '#eab308']
  };

  const HAIR_STYLES = [
    { id: 'cepak', label: 'Cepak' },
    { id: 'panjang', label: 'Panjang' },
    { id: 'jambul', label: 'Jambul' },
    { id: 'keriting', label: 'Keriting' }
  ];

  const EMOTES = [
    { id: 'dadah', label: 'Dadah', key: '1' },
    { id: 'joget', label: 'Joget', key: '2' },
    { id: 'duduk', label: 'Duduk', key: '3' },
    { id: 'tepuk', label: 'Tepuk', key: '4' }
  ];

  const QUICK_CHATS = [
    'Gas keliling kota!',
    'Mampir Rumah Bersama yuk',
    'Nobar di Bioskop Lt. 2!',
    'Boncengin dong!',
    'Balapan di Jalan Lingkar?',
    'Mantap jiwa!'
  ];

  function formatRp(num) {
    const n = Math.round(Number(num) || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function getAvatarExt() {
    return Object.assign(
      { skin: '#f1c27d', hairStyle: 'cepak', hairColor: '#111827' },
      loadJSON(STORAGE_KEYS.AVATAR_EXT, {})
    );
  }

  function saveAvatarExt(ext) {
    const merged = Object.assign(getAvatarExt(), ext);
    saveJSON(STORAGE_KEYS.AVATAR_EXT, merged);
    return merged;
  }

  function showToast(msg, type = 'info', duration = 3000) {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function parseVideoEmbed(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed) return null;
    // YouTube patterns
    const ytMatch = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (ytMatch) {
      return {
        type: 'youtube',
        id: ytMatch[1],
        src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`,
        label: 'YouTube Video'
      };
    }
    // Direct MP4/WebM/OGG URL
    if (/^https?:\/\/.+\.(mp4|webm|ogg)(\?.*)?$/i.test(trimmed)) {
      return { type: 'video', src: trimmed, label: 'Video Langsung' };
    }
    return null;
  }

  global.WB = {
    SUPABASE_URL,
    SUPABASE_KEY,
    sb,
    STORAGE_KEYS,
    GRID,
    blockCenter,
    LANDMARKS,
    INTERSECTIONS,
    OJOL_SPOTS,
    VEHICLES,
    ITEMS,
    PALETTES,
    HAIR_STYLES,
    EMOTES,
    QUICK_CHATS,
    formatRp,
    escapeHtml,
    loadJSON,
    saveJSON,
    getAvatarExt,
    saveAvatarExt,
    showToast,
    parseVideoEmbed
  };
})(window);
