/* WARGA BEBAS — e-KTP Registration, 4-Digit PIN Auth & Reusable 3D Avatar Builder */
(function (global) {
  'use strict';

  // Reusable Roblox-style blocky-smooth 3D Avatar builder (used in BOTH e-KTP preview and 3D world)
  function createAvatar3D(profile = {}) {
    const ext = profile.avatarExt || WB.getAvatarExt();
    const skinColor = profile.skin || ext.skin || '#f1c27d';
    const hairStyle = profile.hairStyle || ext.hairStyle || 'cepak';
    const hairColor = profile.hairColor || ext.hairColor || '#111827';
    const jacketColor = profile.warna_jaket || '#0284c7';
    const pantsColor = profile.warna_celana || '#1e293b';
    const helmetColor = profile.warna_helm || '#f59e0b';

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const stdMat = (col, rough = 0.65, metal = 0.05) =>
      new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal });

    const skinMat = stdMat(skinColor, 0.7);
    const jacketMat = stdMat(jacketColor, 0.6);
    const pantsMat = stdMat(pantsColor, 0.75);
    const shoeMat = stdMat('#111827', 0.5);
    const hairMat = stdMat(hairColor, 0.8);
    const helmetMat = stdMat(helmetColor, 0.25, 0.35);

    // Legs (pivoted at hip y=0.78)
    const makeLeg = (xOff) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 0.78, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.64, 0.32), pantsMat);
      thigh.position.y = -0.34;
      thigh.castShadow = true;
      pivot.add(thigh);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.42), shoeMat);
      shoe.position.set(0, -0.70, 0.05);
      shoe.castShadow = true;
      pivot.add(shoe);
      return pivot;
    };
    const leftLeg = makeLeg(-0.19);
    const rightLeg = makeLeg(0.19);
    body.add(leftLeg, rightLeg);

    // Torso (y=0.78..1.52)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.74, 0.42), jacketMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    body.add(torso);

    // Subtle jacket zipper / shirt detail
    const zip = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.70, 0.03),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    zip.position.set(0, 1.15, 0.215);
    body.add(zip);

    // Arms (pivoted at shoulder y=1.44)
    const makeArm = (xOff) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 1.44, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 0.28), jacketMat);
      sleeve.position.y = -0.22;
      sleeve.castShadow = true;
      pivot.add(sleeve);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.24, 0.25), skinMat);
      hand.position.y = -0.54;
      hand.castShadow = true;
      pivot.add(hand);
      return pivot;
    };
    const leftArm = makeArm(-0.52);
    const rightArm = makeArm(0.52);
    body.add(leftArm, rightArm);

    // Held item anchor on right hand
    const itemAnchor = new THREE.Group();
    itemAnchor.position.set(0, -0.66, 0.22);
    rightArm.add(itemAnchor);

    // Head (y=1.84)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.84, 0);
    body.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.60, 0.60), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Expressive face decal plane
    const faceMat = new THREE.MeshBasicMaterial({
      map: WBTextures.avatarFaceTexture('happy'),
      transparent: true,
      depthWrite: false
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), faceMat);
    face.position.set(0, 0, 0.305);
    headGroup.add(face);

    // Hair group (4 selectable geometries)
    const hairGroup = new THREE.Group();
    headGroup.add(hairGroup);

    function rebuildHair(style, color) {
      hairMat.color.set(color || '#111827');
      while (hairGroup.children.length) hairGroup.remove(hairGroup.children[0]);
      if (style === 'panjang') {
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.20, 0.66), hairMat);
        top.position.set(0, 0.28, -0.02);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.22), hairMat);
        back.position.set(0, -0.04, -0.26);
        const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.28), hairMat);
        sideL.position.set(-0.31, -0.02, -0.06);
        const sideR = sideL.clone();
        sideR.position.x = 0.31;
        hairGroup.add(top, back, sideL, sideR);
      } else if (style === 'jambul') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.64), hairMat);
        base.position.set(0, 0.27, -0.02);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.32, 0.14), hairMat);
        back.position.set(0, 0.10, -0.28);
        const quiff = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.44), hairMat);
        quiff.position.set(0, 0.40, 0.14);
        quiff.rotation.x = -0.35;
        hairGroup.add(base, back, quiff);
      } else if (style === 'keriting') {
        const geo = new THREE.SphereGeometry(0.16, 8, 8);
        const offsets = [
          [-0.22, 0.34, 0.12], [0, 0.36, 0.16], [0.22, 0.34, 0.12],
          [-0.24, 0.32, -0.10], [0, 0.38, -0.08], [0.24, 0.32, -0.10],
          [-0.18, 0.20, -0.26], [0.02, 0.22, -0.28], [0.20, 0.20, -0.26],
          [-0.30, 0.22, 0.0], [0.30, 0.22, 0.0]
        ];
        offsets.forEach(([ox, oy, oz]) => {
          const puff = new THREE.Mesh(geo, hairMat);
          puff.position.set(ox, oy, oz);
          hairGroup.add(puff);
        });
      } else {
        // Cepak (short neat cut)
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.18, 0.64), hairMat);
        top.position.set(0, 0.26, -0.02);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.28, 0.14), hairMat);
        back.position.set(0, 0.10, -0.28);
        hairGroup.add(top, back);
      }
    }
    rebuildHair(hairStyle, hairColor);

    // Helmet (shown automatically when riding a motorcycle)
    const helmetGroup = new THREE.Group();
    const hShell = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), helmetMat);
    hShell.scale.set(1, 0.94, 1.04);
    hShell.position.y = 0.08;
    const hVisor = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.20, 0.18),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.85 })
    );
    hVisor.position.set(0, 0.02, 0.36);
    helmetGroup.add(hShell, hVisor);
    helmetGroup.visible = !!profile.showHelmet;
    headGroup.add(helmetGroup);

    let curHairStyle = hairStyle;
    let curHairColor = hairColor;

    function applyColors(p = {}) {
      if (p.skin) skinMat.color.set(p.skin);
      if (p.warna_jaket) jacketMat.color.set(p.warna_jaket);
      if (p.warna_celana) pantsMat.color.set(p.warna_celana);
      if (p.warna_helm) helmetMat.color.set(p.warna_helm);
      if (p.hairStyle || p.hairColor) {
        if (p.hairStyle) curHairStyle = p.hairStyle;
        if (p.hairColor) curHairColor = p.hairColor;
        rebuildHair(curHairStyle, curHairColor);
      }
      if (typeof p.showHelmet === 'boolean') {
        helmetGroup.visible = p.showHelmet;
        hairGroup.visible = !p.showHelmet;
      }
    }

    function setHeldItem(itemId) {
      while (itemAnchor.children.length) itemAnchor.remove(itemAnchor.children[0]);
      if (!itemId || !WB.ITEMS[itemId]) return;
      const item = WB.ITEMS[itemId];
      const tex = WBTextures.productLabel(item);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
      let mesh;
      if (item.model === 'bottle') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.34, 10), mat);
      } else if (item.model === 'can') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 10), mat);
      } else if (item.model === 'cup') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.24, 10), mat);
      } else if (item.model === 'jerrycan') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.16), mat);
      } else if (item.model === 'plate') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.08, 12), mat);
      } else if (item.model === 'ticket') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.02), mat);
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.26), mat);
      }
      mesh.rotation.x = Math.PI * 0.2;
      itemAnchor.add(mesh);
    }

    function animate(time, mode = 'idle', emote = null) {
      // Reset base transforms
      body.position.set(0, 0, 0);
      body.rotation.set(0, 0, 0);
      leftLeg.rotation.set(0, 0, 0);
      rightLeg.rotation.set(0, 0, 0);
      leftArm.rotation.set(0, 0, 0);
      rightArm.rotation.set(0, 0, 0);
      headGroup.rotation.set(0, 0, 0);

      if (mode === 'walk' || mode === 'run') {
        const freq = mode === 'run' ? 12 : 7.5;
        const amp = mode === 'run' ? 0.9 : 0.58;
        const s = Math.sin(time * freq);
        leftLeg.rotation.x = s * amp;
        rightLeg.rotation.x = -s * amp;
        leftArm.rotation.x = -s * amp * 0.85;
        rightArm.rotation.x = itemAnchor.children.length ? -0.6 : s * amp * 0.85;
        body.position.y = Math.abs(Math.cos(time * freq)) * (mode === 'run' ? 0.1 : 0.05);
        body.rotation.x = mode === 'run' ? 0.12 : 0.03;
      } else if (mode === 'swim') {
        body.rotation.x = Math.PI * 0.42;
        body.position.y = 0.5 + Math.sin(time * 3) * 0.08;
        leftArm.rotation.x = -Math.PI * 0.6 + Math.sin(time * 5.5) * 0.85;
        rightArm.rotation.x = -Math.PI * 0.6 + Math.sin(time * 5.5 + Math.PI) * 0.85;
        leftLeg.rotation.x = Math.sin(time * 8) * 0.45;
        rightLeg.rotation.x = -Math.sin(time * 8) * 0.45;
      } else if (mode === 'sit' || mode === 'drive' || mode === 'passenger') {
        body.position.y = -0.32;
        leftLeg.rotation.x = -Math.PI / 2.2;
        rightLeg.rotation.x = -Math.PI / 2.2;
        if (mode === 'drive') {
          leftArm.rotation.x = -0.85;
          rightArm.rotation.x = -0.85;
        } else if (mode === 'passenger') {
          leftArm.rotation.x = -0.45;
          rightArm.rotation.x = -0.45;
        }
      } else {
        // Gentle idle breathing
        body.position.y = Math.sin(time * 2.2) * 0.025;
        leftArm.rotation.z = 0.05 + Math.sin(time * 2.2) * 0.02;
        rightArm.rotation.z = -0.05 - Math.sin(time * 2.2) * 0.02;
        if (itemAnchor.children.length) rightArm.rotation.x = -0.65;
      }

      if (emote === 'dadah') {
        rightArm.rotation.z = -2.4 + Math.sin(time * 10) * 0.45;
        rightArm.rotation.x = -0.25;
        headGroup.rotation.z = 0.1;
      } else if (emote === 'joget') {
        body.position.y = Math.abs(Math.sin(time * 7)) * 0.2;
        body.rotation.y = Math.sin(time * 3.5) * 0.35;
        leftArm.rotation.z = 1.9 + Math.sin(time * 7) * 0.6;
        rightArm.rotation.z = -1.9 + Math.cos(time * 7) * 0.6;
        leftLeg.rotation.z = Math.sin(time * 3.5) * 0.2;
        rightLeg.rotation.z = -Math.sin(time * 3.5) * 0.2;
      } else if (emote === 'duduk') {
        body.position.y = -0.34;
        leftLeg.rotation.x = -Math.PI / 2;
        rightLeg.rotation.x = -Math.PI / 2;
      } else if (emote === 'tepuk') {
        const clap = Math.abs(Math.sin(time * 9)) * 0.32;
        leftArm.rotation.x = -1.25;
        rightArm.rotation.x = -1.25;
        leftArm.rotation.y = -0.32 + clap;
        rightArm.rotation.y = 0.32 - clap;
      }
    }

    return {
      root, body, headGroup, leftArm, rightArm, leftLeg, rightLeg,
      helmetGroup, hairGroup, itemAnchor,
      applyColors, setHeldItem, animate
    };
  }

  // Auth State
  let currentUser = null;
  let pinInput = '';
  let previewCtx = null; // 3D preview renderer state
  let regDraft = {
    nama: '',
    pin: '',
    nik: '',
    skin: '#f1c27d',
    hairStyle: 'cepak',
    hairColor: '#111827',
    warna_jaket: '#0284c7',
    warna_celana: '#1e293b',
    warna_helm: '#f59e0b',
    warna_kendaraan: '#0ea5e9'
  };

  function randomPin() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function randomNIK() {
    let s = '317408';
    for (let i = 0; i < 10; i++) s += Math.floor(Math.random() * 10);
    return s;
  }

  function setAuthError(msg) {
    const el = document.getElementById('auth-error');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
  }

  function updatePinDots() {
    const dots = document.querySelectorAll('#pin-dots .pin-dot');
    dots.forEach((d, idx) => {
      const filled = idx < pinInput.length;
      d.classList.toggle('filled', filled);
      d.textContent = filled ? pinInput[idx] : '';
    });
  }

  function renderKTPPhoto() {
    const canvas = document.getElementById('ktp-photo-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#dc2626'; // classic Indonesian red KTP background!
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Shoulders (jacket)
    ctx.fillStyle = regDraft.warna_jaket;
    ctx.beginPath();
    ctx.roundRect(14, 72, 68, 46, 16);
    ctx.fill();
    // Zipper
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(46, 74, 4, 44);
    // Neck
    ctx.fillStyle = regDraft.skin;
    ctx.fillRect(38, 62, 20, 14);
    // Head
    ctx.fillStyle = regDraft.skin;
    ctx.beginPath();
    ctx.roundRect(24, 22, 48, 46, 10);
    ctx.fill();
    // Hair
    ctx.fillStyle = regDraft.hairColor;
    if (regDraft.hairStyle === 'panjang') {
      ctx.fillRect(20, 18, 56, 48);
      ctx.fillStyle = regDraft.skin;
      ctx.beginPath(); ctx.roundRect(28, 30, 40, 38, 8); ctx.fill();
    } else if (regDraft.hairStyle === 'jambul') {
      ctx.fillRect(22, 18, 52, 14);
      ctx.beginPath(); ctx.ellipse(48, 16, 20, 10, -0.2, 0, Math.PI * 2); ctx.fill();
    } else if (regDraft.hairStyle === 'keriting') {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.arc(26 + i * 11, 22, 10, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillRect(22, 18, 52, 14);
    }
    // Eyes & smile
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(38, 44, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(58, 44, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(48, 50, 9, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  }

  function updateKTPCard() {
    const nameEl = document.getElementById('ktp-nama');
    const nikEl = document.getElementById('ktp-nik');
    const pinEl = document.getElementById('ktp-pin');
    if (nameEl) nameEl.textContent = (regDraft.nama || 'NAMA WARGA').toUpperCase();
    if (nikEl) nikEl.textContent = regDraft.nik;
    if (pinEl) pinEl.textContent = regDraft.pin;
    renderKTPPhoto();
    if (previewCtx && previewCtx.avatar) {
      previewCtx.avatar.applyColors({
        skin: regDraft.skin,
        hairStyle: regDraft.hairStyle,
        hairColor: regDraft.hairColor,
        warna_jaket: regDraft.warna_jaket,
        warna_celana: regDraft.warna_celana,
        warna_helm: regDraft.warna_helm
      });
    }
  }

  function initAvatarPreview3D() {
    const canvas = document.getElementById('avatar-preview-canvas');
    if (!canvas || previewCtx) return;
    if (!global.THREE) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 40);
    camera.position.set(0, 1.38, 4.35);
    camera.lookAt(0, 1.08, 0);

    const hemi = new THREE.HemisphereLight('#f8fafc', '#334155', 1.15);
    const dir = new THREE.DirectionalLight('#fff7ed', 1.25);
    dir.position.set(3, 5, 4);
    scene.add(hemi, dir);

    // Subtle pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.0, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.3 })
    );
    ped.position.y = -0.07;
    scene.add(ped);

    const avatar = createAvatar3D(regDraft);
    scene.add(avatar.root);

    let rotY = 0.25;
    let dragging = false;
    let lastX = 0;

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true; lastX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.015;
      lastX = e.clientX;
    });
    const endDrag = () => { dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    const clock = new THREE.Clock();
    let rafId = 0;
    function tick() {
      rafId = requestAnimationFrame(tick);
      if (canvas.offsetParent === null) return; // hidden
      const w = canvas.clientWidth || 260;
      const h = canvas.clientHeight || 260;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      const t = clock.getElapsedTime();
      avatar.root.rotation.y = dragging ? rotY : rotY + Math.sin(t * 0.9) * 0.28;
      avatar.animate(t, 'idle');
      renderer.render(scene, camera);
    }
    tick();

    previewCtx = { renderer, scene, camera, avatar, rafId };
  }

  function buildSwatchRow(containerId, colors, activeColor, onPick) {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.innerHTML = '';
    colors.forEach((col) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (col.toLowerCase() === activeColor.toLowerCase() ? ' active' : '');
      btn.style.background = col;
      btn.setAttribute('aria-label', col);
      btn.addEventListener('click', () => {
        box.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        onPick(col);
        WBAudio.playClick();
      });
      box.appendChild(btn);
    });
  }

  function initCustomizerControls() {
    const nameInput = document.getElementById('reg-nama');
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        regDraft.nama = nameInput.value.trim();
        updateKTPCard();
      });
    }

    buildSwatchRow('swatch-skin', WB.PALETTES.skin, regDraft.skin, (c) => { regDraft.skin = c; updateKTPCard(); });
    buildSwatchRow('swatch-hair', WB.PALETTES.hair, regDraft.hairColor, (c) => { regDraft.hairColor = c; updateKTPCard(); });
    buildSwatchRow('swatch-jacket', WB.PALETTES.jacket, regDraft.warna_jaket, (c) => { regDraft.warna_jaket = c; updateKTPCard(); });
    buildSwatchRow('swatch-pants', WB.PALETTES.pants, regDraft.warna_celana, (c) => { regDraft.warna_celana = c; updateKTPCard(); });
    buildSwatchRow('swatch-helmet', WB.PALETTES.helmet, regDraft.warna_helm, (c) => { regDraft.warna_helm = c; updateKTPCard(); });

    const hairRow = document.getElementById('hair-style-row');
    if (hairRow) {
      hairRow.innerHTML = '';
      WB.HAIR_STYLES.forEach((hs) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip-btn' + (hs.id === regDraft.hairStyle ? ' active' : '');
        b.textContent = hs.label;
        b.addEventListener('click', () => {
          hairRow.querySelectorAll('.chip-btn').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          regDraft.hairStyle = hs.id;
          updateKTPCard();
          WBAudio.playClick();
        });
        hairRow.appendChild(b);
      });
    }

    const helmetToggle = document.getElementById('preview-helmet-toggle');
    if (helmetToggle) {
      helmetToggle.addEventListener('change', () => {
        if (previewCtx && previewCtx.avatar) {
          previewCtx.avatar.applyColors({ showHelmet: helmetToggle.checked });
        }
      });
    }

    const rerollBtn = document.getElementById('btn-reroll-pin');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        regDraft.pin = randomPin();
        regDraft.nik = randomNIK();
        updateKTPCard();
        WBAudio.playClick();
      });
    }
  }

  async function loginWithPin(pin) {
    setAuthError('');
    if (!WB.sb) {
      setAuthError('Supabase SDK gagal dimuat. Periksa koneksi internet.');
      return null;
    }
    const clean = String(pin || '').replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setAuthError('Masukkan 4 digit PIN terlebih dahulu.');
      return null;
    }
    try {
      const { data, error } = await WB.sb
        .from('wb_warga')
        .select('*')
        .eq('pin', clean)
        .maybeSingle();

      if (error) {
        setAuthError(error.message || 'Gagal menghubungi database Supabase.');
        return null;
      }
      if (!data) {
        setAuthError(`PIN ${clean} belum terdaftar. Silakan cetak e-KTP baru!`);
        pinInput = '';
        updatePinDots();
        return null;
      }
      onAuthSuccess(data);
      return data;
    } catch (err) {
      setAuthError(err.message || 'Terjadi kesalahan koneksi.');
      return null;
    }
  }

  async function findUniquePin() {
    let candidate = regDraft.pin || randomPin();
    for (let attempt = 0; attempt < 12; attempt++) {
      const { data, error } = await WB.sb
        .from('wb_warga')
        .select('id')
        .eq('pin', candidate)
        .maybeSingle();
      if (error) throw error;
      if (!data) return candidate;
      candidate = randomPin();
    }
    return randomPin();
  }

  async function registerEKTP() {
    setAuthError('');
    if (!WB.sb) {
      setAuthError('Supabase SDK gagal dimuat.');
      return null;
    }
    const nama = (regDraft.nama || '').trim();
    if (nama.length < 2) {
      setAuthError('Isi Nama Panggilan minimal 2 huruf dulu.');
      return null;
    }
    const btn = document.getElementById('btn-register-ktp');
    if (btn) { btn.disabled = true; btn.textContent = 'Mencetak e-KTP...'; }
    try {
      const pin = await findUniquePin();
      regDraft.pin = pin;
      updateKTPCard();

      const payload = {
        nama: nama.slice(0, 24),
        pin,
        uang: 50000,
        kendaraan_aktif: 'matic',
        kendaraan_dimiliki: ['matic'],
        warna_jaket: regDraft.warna_jaket,
        warna_celana: regDraft.warna_celana,
        warna_helm: regDraft.warna_helm,
        warna_kendaraan: regDraft.warna_kendaraan,
        inventory: [
          { id: 'air_mineral', qty: 2 },
          { id: 'roti', qty: 1 }
        ],
        total_order: 0
      };

      const { data, error } = await WB.sb
        .from('wb_warga')
        .insert(payload)
        .select()
        .single();

      if (error) {
        setAuthError(error.message || 'Gagal menyimpan e-KTP ke Supabase.');
        return null;
      }

      // Save extended avatar prefs strictly in localStorage (schema unchanged!)
      WB.saveAvatarExt({
        skin: regDraft.skin,
        hairStyle: regDraft.hairStyle,
        hairColor: regDraft.hairColor
      });

      WB.showToast(`e-KTP berhasil dicetak! Catat PIN kamu: ${data.pin}`, 'success', 5500);
      WBAudio.playCash();
      onAuthSuccess(data);
      return data;
    } catch (err) {
      setAuthError(err.message || 'Gagal mendaftar.');
      return null;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Cetak e-KTP & Masuk Kota'; }
    }
  }

  function onAuthSuccess(user) {
    currentUser = user;
    if (!Array.isArray(currentUser.kendaraan_dimiliki)) currentUser.kendaraan_dimiliki = ['matic'];
    if (!Array.isArray(currentUser.inventory)) currentUser.inventory = [];
    localStorage.setItem(WB.STORAGE_KEYS.USER_ID, user.id);
    localStorage.setItem(WB.STORAGE_KEYS.USER_PIN, user.pin);
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('room-screen').classList.remove('hidden');
    if (global.WBRoom && global.WBRoom.onEnterLobby) {
      global.WBRoom.onEnterLobby(user);
    }
  }

  async function savePlayerPatch(patch) {
    if (!currentUser) return false;
    Object.assign(currentUser, patch);
    if (!WB.sb) return false;
    try {
      const { error } = await WB.sb
        .from('wb_warga')
        .update(patch)
        .eq('id', currentUser.id);
      if (error) {
        WB.showToast(`Gagal simpan: ${error.message}`, 'error');
        return false;
      }
      return true;
    } catch (err) {
      WB.showToast(`Error simpan: ${err.message}`, 'error');
      return false;
    }
  }

  function logout() {
    localStorage.removeItem(WB.STORAGE_KEYS.USER_ID);
    localStorage.removeItem(WB.STORAGE_KEYS.USER_PIN);
    currentUser = null;
    pinInput = '';
    updatePinDots();
    document.getElementById('room-screen').classList.add('hidden');
    document.getElementById('game-ui').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
  }

  function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    document.getElementById('panel-login').classList.toggle('hidden', tab !== 'login');
    document.getElementById('panel-register').classList.toggle('hidden', tab !== 'register');
    setAuthError('');
    if (tab === 'register') {
      requestAnimationFrame(() => {
        initAvatarPreview3D();
        updateKTPCard();
      });
    }
  }

  function init() {
    regDraft.pin = randomPin();
    regDraft.nik = randomNIK();

    // Tabs
    document.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        WBAudio.unlock();
        WBAudio.playClick();
        switchAuthTab(btn.dataset.tab);
      });
    });

    // Keypad buttons
    document.querySelectorAll('.keypad-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        WBAudio.unlock();
        WBAudio.playClick();
        const key = btn.dataset.key;
        if (key === 'clear') pinInput = '';
        else if (key === 'del') pinInput = pinInput.slice(0, -1);
        else if (pinInput.length < 4) pinInput += key;
        updatePinDots();
        if (pinInput.length === 4) {
          loginWithPin(pinInput);
        }
      });
    });

    // Physical keyboard support when auth login is visible
    document.addEventListener('keydown', (e) => {
      const authScreen = document.getElementById('auth-screen');
      const loginPanel = document.getElementById('panel-login');
      if (!authScreen || authScreen.classList.contains('hidden') || loginPanel.classList.contains('hidden')) return;
      if (e.key >= '0' && e.key <= '9' && pinInput.length < 4) {
        pinInput += e.key;
        updatePinDots();
        if (pinInput.length === 4) loginWithPin(pinInput);
      } else if (e.key === 'Backspace') {
        pinInput = pinInput.slice(0, -1);
        updatePinDots();
      }
    });

    const regBtn = document.getElementById('btn-register-ktp');
    if (regBtn) regBtn.addEventListener('click', () => { WBAudio.unlock(); registerEKTP(); });

    initCustomizerControls();
    updateKTPCard();

    // Auto-login from localStorage PIN
    const savedPin = localStorage.getItem(WB.STORAGE_KEYS.USER_PIN);
    if (savedPin && savedPin.length === 4) {
      WB.showToast(`Auto-login warga PIN ${savedPin}...`, 'info', 1800);
      loginWithPin(savedPin);
    }
  }

  global.WBAuth = {
    init,
    createAvatar3D,
    getUser: () => currentUser,
    savePlayerPatch,
    loginWithPin,
    registerEKTP,
    logout
  };
})(window);
