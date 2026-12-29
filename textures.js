/* WARGA BEBAS — Procedural CanvasTexture PBR & 2D Graphic Generator */
(function (global) {
  'use strict';

  const cache = new Map();

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function configureTex(canvas, opts = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (opts.repeatX || opts.repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(opts.repeatX || 1, opts.repeatY || 1);
    } else if (opts.wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function cached(key, fn) {
    if (cache.has(key)) return cache.get(key);
    const val = fn();
    cache.set(key, val);
    return val;
  }

  // Asphalt road strip (axis: 'ns' or 'ew')
  function roadTexture(axis = 'ns') {
    return cached(`road_${axis}`, () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#2c3543';
      ctx.fillRect(0, 0, 256, 256);

      // Grain noise
      for (let i = 0; i < 2200; i++) {
        const x = (i * 73) % 256;
        const y = (i * 151) % 256;
        const v = 34 + (i % 24);
        ctx.fillStyle = `rgb(${v},${v + 6},${v + 16})`;
        ctx.fillRect(x, y, 2, 2);
      }

      ctx.save();
      if (axis === 'ew') {
        ctx.translate(128, 128);
        ctx.rotate(Math.PI / 2);
        ctx.translate(-128, -128);
      }
      // White edge lines
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(10, 0, 5, 256);
      ctx.fillRect(241, 0, 5, 256);

      // Double amber center divider
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(123, 0, 3, 256);
      ctx.fillRect(130, 0, 3, 256);

      // Dashed inner lane lines
      ctx.fillStyle = '#e2e8f0';
      for (let y = 14; y < 256; y += 64) {
        ctx.fillRect(66, y, 4, 34);
        ctx.fillRect(186, y, 4, 34);
      }
      ctx.restore();

      return configureTex(c, { wrap: true });
    });
  }

  // Intersection with 4 zebra crossings
  function intersectionTexture() {
    return cached('intersection', () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#28313e';
      ctx.fillRect(0, 0, 256, 256);

      for (let i = 0; i < 1600; i++) {
        const x = (i * 97) % 256;
        const y = (i * 53) % 256;
        const v = 32 + (i % 20);
        ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
        ctx.fillRect(x, y, 2, 2);
      }

      // Zebra crossings on all 4 edges
      ctx.fillStyle = '#e2e8f0';
      for (let k = 0; k < 8; k++) {
        const p = 24 + k * 27;
        ctx.fillRect(p, 8, 16, 28);     // top
        ctx.fillRect(p, 220, 16, 28);   // bottom
        ctx.fillRect(8, p, 28, 16);     // left
        ctx.fillRect(220, p, 28, 16);   // right
      }
      // Subtle center box
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(48, 48, 160, 160);
      return configureTex(c);
    });
  }

  // Sidewalk paving tiles
  function sidewalkTexture(repeatX = 1, repeatY = 1) {
    return cached(`sidewalk_${repeatX}_${repeatY}`, () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#b6bec8';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#8b95a5';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 256; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
      }
      for (let y = 0; y <= 256; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      }
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';
        ctx.fillRect((i * 47) % 256, (i * 89) % 256, 2, 2);
      }
      return configureTex(c, { repeatX, repeatY });
    });
  }

  // Building facade with matching emissive night window map
  function buildingFacade(variant = 0) {
    return cached(`facade_${variant}`, () => {
      const c = makeCanvas(256, 512);
      const ec = makeCanvas(256, 512);
      const ctx = c.getContext('2d');
      const ectx = ec.getContext('2d');

      const palettes = [
        { wall: '#334155', trim: '#1e293b', glass: '#6495b5', lit: '#fde68a' },
        { wall: '#cbd5e1', trim: '#94a3b8', glass: '#38bdf8', lit: '#fef08a' },
        { wall: '#475569', trim: '#0f172a', glass: '#4b7a98', lit: '#fed7aa' }
      ];
      const pal = palettes[variant % palettes.length];
      ctx.fillStyle = pal.wall;
      ctx.fillRect(0, 0, 256, 512);
      ectx.fillStyle = '#000000';
      ectx.fillRect(0, 0, 256, 512);

      // Floor horizontal bands
      const cols = 6;
      const rows = 16;
      const cw = 256 / cols;
      const rh = 512 / rows;

      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = pal.trim;
        ctx.fillRect(0, r * rh, 256, 4);
        for (let col = 0; col < cols; col++) {
          const x = col * cw + 6;
          const y = r * rh + 8;
          const w = cw - 12;
          const h = rh - 14;
          const hash = (r * 31 + col * 17 + variant * 13) % 10;
          const isLit = hash < 4 && r < rows - 1;

          // Glass gradient
          const g = ctx.createLinearGradient(x, y, x, y + h);
          if (isLit) {
            g.addColorStop(0, '#93c5fd');
            g.addColorStop(1, '#3b82f6');
          } else {
            g.addColorStop(0, pal.glass);
            g.addColorStop(1, '#1e293b');
          }
          ctx.fillStyle = g;
          ctx.fillRect(x, y, w, h);

          // Window frame reflection diagonal
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(x + 2, y + 2, w * 0.35, h - 4);

          if (isLit) {
            ectx.fillStyle = hash === 0 ? '#bae6fd' : pal.lit;
            ectx.fillRect(x + 1, y + 1, w - 2, h - 2);
          }
        }
      }
      return {
        map: configureTex(c, { wrap: true }),
        emissiveMap: configureTex(ec, { wrap: true })
      };
    });
  }

  // Mall interior floor tile (clean marble checkerboard)
  function marbleTile(repeatX = 6, repeatY = 6) {
    return cached(`marble_${repeatX}_${repeatY}`, () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(64, 64, 64, 64);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, 64, 64);
      ctx.strokeRect(64, 64, 64, 64);
      return configureTex(c, { repeatX, repeatY });
    });
  }

  // Wooden deck/plank texture (pier, Rumah Bersama floor, Warkop tables)
  function woodTexture(tone = 'warm', repeatX = 2, repeatY = 2) {
    return cached(`wood_${tone}_${repeatX}_${repeatY}`, () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      const base = tone === 'dark' ? '#5c3d28' : tone === 'light' ? '#c89e6b' : '#9c6b43';
      const dark = tone === 'dark' ? '#3d2718' : tone === 'light' ? '#a67b48' : '#7a502d';
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? base : dark;
        ctx.globalAlpha = 0.25;
        ctx.fillRect(0, y, 256, 31);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#2d1a0d';
        ctx.fillRect(0, y + 30, 256, 2);
        // subtle grain
        for (let g = 0; g < 6; g++) {
          ctx.fillStyle = 'rgba(0,0,0,0.08)';
          ctx.fillRect(0, y + 4 + g * 4, 256, 1);
        }
      }
      return configureTex(c, { repeatX, repeatY });
    });
  }

  // Sandy beach texture
  function sandTexture(repeatX = 6, repeatY = 12) {
    return cached(`sand_${repeatX}_${repeatY}`, () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#e6cf9f';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#d8bd86' : '#f1dfb8';
        ctx.fillRect((i * 37) % 128, (i * 61) % 128, 2, 2);
      }
      return configureTex(c, { repeatX, repeatY });
    });
  }

  // Ocean foam/wave subtle texture
  function waterTexture() {
    return cached('water', () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.5, '#0369a1');
      g.addColorStop(1, '#0284c7');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(224,242,254,0.22)';
      ctx.lineWidth = 3;
      for (let y = 16; y < 256; y += 32) {
        ctx.beginPath();
        for (let x = 0; x <= 256; x += 16) {
          const wy = y + Math.sin((x / 256) * Math.PI * 2 + y * 0.2) * 5;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      return configureTex(c, { repeatX: 16, repeatY: 16 });
    });
  }

  // Signage board texture (reusable for ALL buildings & shops)
  function signTexture(title, subtitle, opts = {}) {
    const key = `sign_${title}_${subtitle}_${opts.bg || ''}_${opts.fg || ''}`;
    return cached(key, () => {
      const c = makeCanvas(512, 144);
      const ctx = c.getContext('2d');
      ctx.fillStyle = opts.bg || '#0f172a';
      ctx.fillRect(0, 0, 512, 144);

      // Top accent bar
      ctx.fillStyle = opts.accent || '#f59e0b';
      ctx.fillRect(0, 0, 512, 14);
      ctx.fillRect(0, 130, 512, 14);

      ctx.strokeStyle = opts.accent || '#f59e0b';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 18, 492, 108);

      ctx.fillStyle = opts.fg || '#f8fafc';
      ctx.font = '800 50px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 256, subtitle ? 58 : 74);

      if (subtitle) {
        ctx.fillStyle = opts.subColor || '#cbd5e1';
        ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(subtitle, 256, 102);
      }
      return configureTex(c);
    });
  }

  // Realistic minimarket product packaging label
  function productLabel(item) {
    return cached(`prod_${item.id}`, () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      ctx.fillStyle = item.color || '#0ea5e9';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = item.accent || '#ffffff';
      ctx.fillRect(0, 26, 128, 34);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 72, 108, 42);

      // Product brand stripe
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 18px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((item.short || item.name).toUpperCase(), 64, 43);

      // Price tag / mini barcode lines
      ctx.fillStyle = '#334155';
      ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('WARGA FRESH', 64, 86);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(22 + i * 5, 98, (i % 3 === 0 ? 3 : 2), 12);
      }
      return configureTex(c);
    });
  }

  // Food court / Warkop menu board texture (NO emoji!)
  function menuBoardTexture() {
    return cached('warkop_menu', () => {
      const c = makeCanvas(512, 320);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, 512, 320);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, 496, 304);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 34px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MENU WARKOP & FOOD COURT', 256, 56);

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(48, 72, 416, 3);

      const rows = [
        ['Es Kopi Susu Barista', 'Rp 18.000'],
        ['Nasi Goreng Spesial', 'Rp 25.000'],
        ['Bakso Urat Kuah Panas', 'Rp 22.000'],
        ['Es Teh Manis Jumbo', 'Rp 7.000'],
        ['Mi Instan Cup Pedas', 'Rp 12.000']
      ];
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      rows.forEach((r, idx) => {
        const y = 122 + idx * 38;
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.fillText(r[0], 48, y);
        ctx.fillStyle = '#fde047';
        ctx.textAlign = 'right';
        ctx.fillText(r[1], 464, y);
      });
      return configureTex(c);
    });
  }

  // Expressive Roblox-style avatar face texture
  function avatarFaceTexture(mood = 'happy') {
    return cached(`face_${mood}`, () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);

      // Blush cheeks
      ctx.fillStyle = 'rgba(244, 114, 182, 0.34)';
      ctx.beginPath(); ctx.ellipse(26, 76, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(102, 76, 12, 7, 0, 0, Math.PI * 2); ctx.fill();

      // Eyebrows
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(28, 42); ctx.lineTo(48, 39); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(80, 39); ctx.lineTo(100, 42); ctx.stroke();

      // Eyes with specular highlight
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(40, 58, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(88, 58, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(43, 54, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(91, 54, 3.2, 0, Math.PI * 2); ctx.fill();

      // Smile
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(64, 72, 22, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();

      return configureTex(c);
    });
  }

  // Animated procedural cinema default screen canvas
  function createCinemaScreen() {
    const c = makeCanvas(512, 288);
    const ctx = c.getContext('2d');
    const tex = configureTex(c);
    function draw(t) {
      const g = ctx.createLinearGradient(0, 0, 0, 288);
      g.addColorStop(0, '#0f172a');
      g.addColorStop(0.55, '#1e3a5f');
      g.addColorStop(0.75, '#ea580c');
      g.addColorStop(1, '#020617');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 288);

      // Moving sunset waves & stars
      const sx = 256 + Math.sin(t * 0.25) * 40;
      const sy = 152 + Math.cos(t * 0.2) * 8;
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(sx, sy, 46, 0, Math.PI * 2); ctx.fill();

      // City silhouette scrolling
      ctx.fillStyle = '#0f172a';
      for (let i = 0; i < 12; i++) {
        const bx = ((i * 56 - t * 24) % 672 + 672) % 672 - 80;
        const bh = 42 + (i * 29) % 72;
        ctx.fillRect(bx, 220 - bh, 42, bh + 68);
        ctx.fillStyle = '#fde047';
        if (i % 2 === 0) ctx.fillRect(bx + 10, 228 - bh, 6, 8);
        ctx.fillStyle = '#0f172a';
      }

      // Waves reflection
      ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
      for (let w = 0; w < 6; w++) {
        const wy = 226 + w * 10;
        const ww = 120 - w * 10 + Math.sin(t * 2 + w) * 18;
        ctx.fillRect(sx - ww / 2, wy, ww, 4);
      }

      // Title card
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BIOSKOP KOTA BEBAS', 256, 46);
      ctx.fillStyle = '#fde68a';
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Klik "Ganti Film (Link)" untuk nobar YouTube / MP4 bareng!', 256, 74);

      tex.needsUpdate = true;
    }
    draw(0);
    return { canvas: c, texture: tex, draw };
  }

  // Roblox-style rounded pill Bubble Chat with triangular tail & jacket-colored border
  function createBubbleChatSprite(sender, text, borderColor = '#0ea5e9') {
    const c = makeCanvas(512, 220);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 220);

    // Word-wrap message cleanly
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    const maxTextW = 410;
    const words = String(text || '').trim().split(/\s+/);
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? current + ' ' + w : w;
      if (ctx.measureText(test).width > maxTextW && current) {
        lines.push(current);
        current = w;
        if (lines.length === 2) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < 3) lines.push(current);
    const shownLines = lines.slice(0, 2);

    const longest = shownLines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), ctx.measureText(sender || '').width * 0.85);
    const pillW = Math.min(476, Math.max(170, longest + 58));
    const pillH = shownLines.length === 1 ? 86 : 118;
    const px = (512 - pillW) / 2;
    const py = 186 - pillH - 22;
    const r = 30;

    function pillPath() {
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.lineTo(px + pillW - r, py);
      ctx.quadraticCurveTo(px + pillW, py, px + pillW, py + r);
      ctx.lineTo(px + pillW, py + pillH - r);
      ctx.quadraticCurveTo(px + pillW, py + pillH, px + pillW - r, py + pillH);
      ctx.lineTo(256 + 18, py + pillH);
      ctx.lineTo(256, py + pillH + 22);
      ctx.lineTo(256 - 18, py + pillH);
      ctx.lineTo(px + r, py + pillH);
      ctx.quadraticCurveTo(px, py + pillH, px, py + pillH - r);
      ctx.lineTo(px, py + r);
      ctx.quadraticCurveTo(px, py, px + r, py);
      ctx.closePath();
    }

    // Soft drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.42)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    pillPath();
    ctx.fill();
    ctx.restore();

    // Jacket-colored outline
    ctx.lineWidth = 7;
    ctx.strokeStyle = borderColor || '#0ea5e9';
    pillPath();
    ctx.stroke();

    // Sender tag
    ctx.fillStyle = borderColor || '#0284c7';
    ctx.font = '800 18px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(sender || 'Warga').slice(0, 18), 256, py + 24);

    // Body text
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    shownLines.forEach((line, i) => {
      const ly = py + (shownLines.length === 1 ? 56 : 54 + i * 32);
      ctx.fillText(line, 256, ly);
    });

    const tex = configureTex(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.9, 1.68, 1);
    sprite.renderOrder = 20;
    return sprite;
  }

  // Name tag sprite above remote players
  function createNameTagSprite(name, color = '#0ea5e9') {
    const c = makeCanvas(256, 56);
    const ctx = c.getContext('2d');
    ctx.font = '700 22px "Space Grotesk", sans-serif';
    const text = String(name || 'Warga').slice(0, 16);
    const w = Math.min(240, Math.max(90, ctx.measureText(text).width + 38));
    const x = (256 - w) / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, 8, w, 40, 20);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 28);

    const tex = configureTex(c);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(2.3, 0.5, 1);
    sprite.renderOrder = 15;
    return sprite;
  }

  global.WBTextures = {
    roadTexture,
    intersectionTexture,
    sidewalkTexture,
    buildingFacade,
    marbleTile,
    woodTexture,
    sandTexture,
    waterTexture,
    signTexture,
    productLabel,
    menuBoardTexture,
    avatarFaceTexture,
    createCinemaScreen,
    createBubbleChatSprite,
    createNameTagSprite
  };
})(window);
