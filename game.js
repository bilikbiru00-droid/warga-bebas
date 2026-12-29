/* WARGA BEBAS — Full 3D Co-op Open-World Life Simulator Engine (Three.js r160) */
(function (global) {
  'use strict';

  const G = WB.GRID;
  const L = WB.LANDMARKS;

  // Core Three.js state
  let renderer, scene, camera, clock;
  let running = false;
  let rafId = 0;

  // Lighting & Sky
  let hemiLight, sunLight, moonLight, sunDisc, moonDisc;
  let nightMaterials = [];     // emissive materials turned on at night
  let streetBulbMat = null;
  let ferrisNeonMats = [];
  let oceanMesh = null, oceanBaseY = null;
  let rainPoints = null, rainGeo = null;
  let splashParticles = [];
  let timeOfDay = 15.8;        // Start in gorgeous late afternoon golden hour!
  let weather = 'cerah';       // 'cerah' | 'mendung' | 'hujan'
  let weatherTimer = 110;
  let trafficPhase = 0;        // 0..3 synced cycle (0: NS green, 1: NS yellow, 2: EW green, 3: EW yellow)
  let trafficTimer = 0;
  let trafficLights = [];      // references to signal bulb meshes

  // Landmarks animations
  let ferrisWheelGroup = null;
  let carouselGroup = null;
  let cinemaScreen = null;
  let cinemaLights = [];
  let cinemaOverlayActive = false;
  let currentCinemaUrl = '';
  let dealerTurntables = [];

  // Player state
  let me = null;
  let room = null;
  let isHost = false;
  let player = {
    x: L.rumah.spawnX, y: 0, z: L.rumah.spawnZ,
    yaw: Math.PI / 2,
    vy: 0, grounded: true,
    stamina: 100, breath: 100,
    mode: 'idle', // idle | walk | run | swim | sit | drive | passenger
    emote: null, emoteTimer: 0,
    selectedSlot: 0,
    heldItem: null,
    activeVehicle: null,      // reference to local vehicle object when driving
    passengerOf: null,        // remote player id when riding passenger
    seatTarget: null,         // cinema seat position when sitting
    wanted: 0,
    wantedEscapeTimer: 0,
    bustedTimer: 0,
    hitCooldown: 0,
    avatar: null,
    bubbles: []
  };

  // Camera orbit state
  let camYaw = Math.PI;
  let camPitch = 0.34;
  let camDist = 9.5;
  let camDragging = false;
  let camPointerId = null;
  let camLastX = 0, camLastY = 0;

  // Input state
  const keys = {};
  let joyVec = { x: 0, y: 0 };
  let touchRun = false;
  let touchBrake = false;
  let activeInteract = null;

  // World objects & collisions
  let colliders = [];         // { minX, maxX, minZ, maxZ, maxY? }
  let vehicles = [];          // player-owned spawned vehicle(s)
  let npcCars = [];
  let policeCars = [];
  let remotePlayers = new Map();
  let interactZones = [];

  // Co-op features state
  let sleepVotes = new Set();
  let sleepingLocal = false;
  let ojol = { active: false, phase: 'idle', pickup: null, dropoff: null, fare: 0, beam: null, timer: 0 };
  let race = { active: false, challengerId: null, opponentId: null, opponentName: '', wager: 0, startedAt: 0, finishBeam: null, pendingInvite: null };
  let etleCooldown = 0;
  let pendingBuyItem = null;
  let activePhoneApp = 'ojol';
  let mapCanvasRAF = 0;
  let hitCount = 0;
  let hitResetTimer = 0;

  // Helper: create solid MeshStandardMaterial
  function stdMat(opts) {
    return new THREE.MeshStandardMaterial(opts);
  }

  function addBox(parent, w, h, d, x, y, z, mat, opts = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (opts.ry) m.rotation.y = opts.ry;
    if (opts.rx) m.rotation.x = opts.rx;
    if (opts.rz) m.rotation.z = opts.rz;
    if (opts.castShadow) m.castShadow = true;
    if (opts.receiveShadow !== false) m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function addSign(parent, title, subtitle, w, h, x, y, z, ry = 0, opts = {}) {
    const tex = WBTextures.signTexture(title, subtitle, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: 0.25,
      roughness: 0.35
    });
    nightMaterials.push({ mat, dayEm: 0.12, nightEm: 0.85 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  }

  // Reusable Vehicle 3D Mesh builder (bikes, cars, pickup, supercar, police)
  function createVehicleMesh(typeId, colorHex = '#0ea5e9', isPolice = false) {
    const spec = WB.VEHICLES[typeId] || WB.VEHICLES.sedan;
    const isBike = spec.type === 'bike' && !isPolice;
    const root = new THREE.Group();
    const bodyMat = stdMat({ color: isPolice ? '#f8fafc' : colorHex, roughness: 0.28, metalness: 0.45 });
    const darkMat = stdMat({ color: '#111827', roughness: 0.75 });
    const glassMat = stdMat({ color: '#0f172a', roughness: 0.12, metalness: 0.85, transparent: true, opacity: 0.82 });
    const chromeMat = stdMat({ color: '#cbd5e1', roughness: 0.2, metalness: 0.8 });
    const headMat = stdMat({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 0.3 });
    const tailMat = stdMat({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.2 });

    const wheels = [];
    const addWheel = (x, y, z, r, w) => {
      const wg = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), darkMat);
      wg.rotation.z = Math.PI / 2;
      wg.position.set(x, y, z);
      wg.castShadow = true;
      root.add(wg);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, y, z);
      root.add(hub);
      wheels.push(wg);
    };

    if (isBike) {
      addWheel(0, 0.32, 0.78, 0.32, 0.16);
      addWheel(0, 0.32, -0.78, 0.32, 0.18);
      // Chassis / body
      if (typeId === 'sport_bike') {
        addBox(root, 0.48, 0.48, 1.55, 0, 0.62, 0, bodyMat, { castShadow: true });
        addBox(root, 0.42, 0.42, 0.55, 0, 0.88, 0.56, bodyMat, { rx: 0.35, castShadow: true });
        addBox(root, 0.38, 0.26, 0.12, 0, 1.08, 0.68, glassMat, { rx: 0.5 });
      } else {
        // Scooter / Motor Matic
        addBox(root, 0.52, 0.34, 1.50, 0, 0.48, -0.05, bodyMat, { castShadow: true });
        addBox(root, 0.48, 0.68, 0.28, 0, 0.82, 0.62, bodyMat, { rx: -0.18, castShadow: true });
        addBox(root, 0.46, 0.14, 0.85, 0, 0.68, -0.32, darkMat); // seat
      }
      // Handlebar
      addBox(root, 0.82, 0.07, 0.07, 0, 1.12, 0.56, chromeMat);
      // Headlight & tail
      addBox(root, 0.24, 0.16, 0.08, 0, 0.90, 0.79, headMat);
      addBox(root, 0.24, 0.10, 0.06, 0, 0.66, -0.80, tailMat);
    } else {
      const carLen = typeId === 'pickup' ? 4.4 : typeId === 'supercar' ? 4.1 : 3.9;
      const carW = typeId === 'supercar' ? 1.98 : 1.88;
      const bodyH = typeId === 'supercar' ? 0.54 : 0.72;
      const wRad = 0.38;

      addWheel(-carW / 2 - 0.02, wRad, carLen * 0.32, wRad, 0.26);
      addWheel(carW / 2 + 0.02, wRad, carLen * 0.32, wRad, 0.26);
      addWheel(-carW / 2 - 0.02, wRad, -carLen * 0.32, wRad, 0.26);
      addWheel(carW / 2 + 0.02, wRad, -carLen * 0.32, wRad, 0.26);

      // Main chassis
      addBox(root, carW, bodyH, carLen, 0, wRad + bodyH * 0.5, 0, bodyMat, { castShadow: true });

      if (typeId === 'pickup') {
        addBox(root, carW * 0.92, 0.78, 1.55, 0, wRad + bodyH + 0.38, 0.55, bodyMat, { castShadow: true });
        addBox(root, carW * 0.84, 0.58, 1.4, 0, wRad + bodyH + 0.36, 0.56, glassMat);
        // Open cargo bed liner
        addBox(root, carW * 0.82, 0.12, 1.85, 0, wRad + bodyH + 0.04, -1.08, darkMat);
        addBox(root, 0.14, 0.38, 1.85, -carW * 0.43, wRad + bodyH + 0.22, -1.08, bodyMat);
        addBox(root, 0.14, 0.38, 1.85, carW * 0.43, wRad + bodyH + 0.22, -1.08, bodyMat);
        addBox(root, carW * 0.92, 0.38, 0.14, 0, wRad + bodyH + 0.22, -1.96, bodyMat);
      } else if (typeId === 'supercar') {
        addBox(root, carW * 0.88, 0.48, 1.85, 0, wRad + bodyH + 0.22, -0.1, glassMat, { castShadow: true });
        addBox(root, carW * 0.86, 0.14, 1.1, 0, wRad + bodyH + 0.48, -0.18, bodyMat);
        // Rear spoiler wing
        addBox(root, carW * 0.98, 0.07, 0.34, 0, wRad + bodyH + 0.52, -carLen * 0.44, darkMat);
        addBox(root, 0.08, 0.36, 0.16, -0.62, wRad + bodyH + 0.32, -carLen * 0.44, darkMat);
        addBox(root, 0.08, 0.36, 0.16, 0.62, wRad + bodyH + 0.32, -carLen * 0.44, darkMat);
      } else {
        // Sedan / Police
        addBox(root, carW * 0.88, 0.66, 2.0, 0, wRad + bodyH + 0.33, -0.1, isPolice ? stdMat({ color: '#1d4ed8', roughness: 0.3 }) : bodyMat, { castShadow: true });
        addBox(root, carW * 0.90, 0.48, 1.72, 0, wRad + bodyH + 0.34, -0.1, glassMat);
      }

      // Bumpers & lights
      addBox(root, carW * 0.96, 0.18, 0.14, 0, wRad + 0.18, carLen / 2 + 0.02, darkMat);
      addBox(root, carW * 0.96, 0.18, 0.14, 0, wRad + 0.18, -carLen / 2 - 0.02, darkMat);
      addBox(root, 0.38, 0.16, 0.08, -carW * 0.32, wRad + bodyH * 0.62, carLen / 2 + 0.03, headMat);
      addBox(root, 0.38, 0.16, 0.08, carW * 0.32, wRad + bodyH * 0.62, carLen / 2 + 0.03, headMat);
      addBox(root, 0.40, 0.16, 0.08, -carW * 0.32, wRad + bodyH * 0.62, -carLen / 2 - 0.03, tailMat);
      addBox(root, 0.40, 0.16, 0.08, carW * 0.32, wRad + bodyH * 0.62, -carLen / 2 - 0.03, tailMat);

      if (isPolice) {
        // Blue stripes & flashing siren bar
        addBox(root, carW + 0.03, 0.22, carLen * 0.85, 0, wRad + bodyH * 0.52, 0, stdMat({ color: '#1d4ed8', roughness: 0.3 }));
        const barRed = addBox(root, 0.46, 0.16, 0.22, -0.28, wRad + bodyH + 0.74, -0.05, stdMat({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.4 }));
        const barBlue = addBox(root, 0.46, 0.16, 0.22, 0.28, wRad + bodyH + 0.74, -0.05, stdMat({ color: '#3b82f6', emissive: '#3b82f6', emissiveIntensity: 0.4 }));
        root.userData.sirenRed = barRed;
        root.userData.sirenBlue = barBlue;
      }
    }

    // Soft headlight ground cone (visible at night)
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fef08a', transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(isBike ? 2.2 : 3.6, 8.5), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.08, isBike ? 5.0 : 6.2);
    root.add(beam);

    return {
      root, bodyMat, headMat, tailMat, beamMat, wheels, isBike, typeId,
      setColor(hex) { bodyMat.color.set(hex); },
      setNight(nightAmt) {
        headMat.emissiveIntensity = 0.25 + nightAmt * 2.2;
        beamMat.opacity = nightAmt * 0.24;
      },
      setBrake(braking) {
        tailMat.emissiveIntensity = braking ? 2.8 : 0.25;
      }
    };
  }

  function addCollider(cx, cz, halfW, halfD, maxY = 100) {
    colliders.push({ minX: cx - halfW, maxX: cx + halfW, minZ: cz - halfD, maxZ: cz + halfD, maxY });
  }

  // Ground height function (flat city, gentle beach slope into deep sea west of -222)
  function getGroundY(x, z) {
    // Mall second floor interior (Bioskop) + connecting ramp on East side of Mall atrium
    if (x >= -64 && x <= -8 && z >= -64 && z <= -8) {
      // Stair ramp from floor 1 (z=-20..z=-36, x=-39..-33) up to floor 2 (y=5.4)
      if (x >= -39.5 && x <= -32.5 && z <= -16 && z >= -31) {
        const t = Math.max(0, Math.min(1, (-16 - z) / 15));
        return t * 5.4;
      }
      // Floor 2 landing & Bioskop floor
      if (player.y > 2.8 && z <= -30 && z >= -62 && x >= -58 && x <= -14) {
        return 5.4;
      }
    }
    // Wooden pier over ocean
    if (x <= -232 && x >= -294 && z >= 12 && z <= 24) {
      return 0.55;
    }
    // Sandy beach & seabed slope westward
    if (x < G.BEACH_START_X) {
      const d = G.BEACH_START_X - x;
      return Math.max(-3.6, -d * 0.055);
    }
    return 0;
  }

  function buildCityWorld() {
    // Base city ground
    const groundMat = stdMat({ color: '#4d7c47', roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(16, -0.04, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    // Build grid roads & intersections
    const roadNS = stdMat({ map: WBTextures.roadTexture('ns'), roughness: 0.72, metalness: 0.08 });
    const roadEW = stdMat({ map: WBTextures.roadTexture('ew'), roughness: 0.72, metalness: 0.08 });
    const interMat = stdMat({ map: WBTextures.intersectionTexture(), roughness: 0.72, metalness: 0.08 });
    const swMat = stdMat({ map: WBTextures.sidewalkTexture(3, 3), roughness: 0.85 });
    global.__roadMats = [roadNS, roadEW, interMat];

    const segGeoNS = new THREE.PlaneGeometry(G.ROAD_W, G.BLOCK);
    const segGeoEW = new THREE.PlaneGeometry(G.BLOCK, G.ROAD_W);
    const interGeo = new THREE.PlaneGeometry(G.ROAD_W, G.ROAD_W);

    const nsDummy = new THREE.Object3D();
    const nsMatrices = [];
    const ewMatrices = [];
    const intMatrices = [];

    for (let i = 0; i <= G.COUNT; i++) {
      const rx = -G.HALF + i * G.CELL;
      for (let j = 0; j < G.COUNT; j++) {
        const cz = -G.HALF + j * G.CELL + G.CELL / 2;
        // Skip interior mall crossroad segment between (-36, -36)
        if (Math.abs(rx - (-36)) < 2 && Math.abs(cz - (-36)) < 28) continue;
        nsDummy.position.set(rx, 0.01, cz);
        nsDummy.rotation.set(-Math.PI / 2, 0, 0);
        nsDummy.updateMatrix();
        nsMatrices.push(nsDummy.matrix.clone());
      }
    }
    for (let j = 0; j <= G.COUNT; j++) {
      const rz = -G.HALF + j * G.CELL;
      for (let i = 0; i < G.COUNT; i++) {
        const cx = -G.HALF + i * G.CELL + G.CELL / 2;
        if (Math.abs(rz - (-36)) < 2 && Math.abs(cx - (-36)) < 28) continue;
        nsDummy.position.set(cx, 0.01, rz);
        nsDummy.rotation.set(-Math.PI / 2, 0, 0);
        nsDummy.updateMatrix();
        ewMatrices.push(nsDummy.matrix.clone());
      }
    }
    for (let i = 0; i <= G.COUNT; i++) {
      for (let j = 0; j <= G.COUNT; j++) {
        const rx = -G.HALF + i * G.CELL;
        const rz = -G.HALF + j * G.CELL;
        if (Math.abs(rx - (-36)) < 2 && Math.abs(rz - (-36)) < 2) continue;
        nsDummy.position.set(rx, 0.015, rz);
        nsDummy.rotation.set(-Math.PI / 2, 0, 0);
        nsDummy.updateMatrix();
        intMatrices.push(nsDummy.matrix.clone());
      }
    }

    const addInst = (geo, mat, mats) => {
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      scene.add(inst);
      return inst;
    };
    addInst(segGeoNS, roadNS, nsMatrices);
    addInst(segGeoEW, roadEW, ewMatrices);
    addInst(interGeo, interMat, intMatrices);

    // Coastal Race Arches on Jalan Lingkar Lurus (x = -216)
    buildRaceArch(L.raceStart.x, L.raceStart.z, 'START', '#22c55e');
    buildRaceArch(L.raceFinish.x, L.raceFinish.z, 'FINIS', '#ef4444');

    // Traffic Lights + ETLE Cameras at synced intersections
    WB.INTERSECTIONS.forEach((pt) => buildTrafficLightIntersection(pt.x, pt.z));

    // Sidewalks + Instanced Buildings / Houses / Trees / Lamps / Benches
    const facadeSets = [0, 1, 2].map((v) => {
      const f = WBTextures.buildingFacade(v);
      const mat = stdMat({
        map: f.map, emissive: new THREE.Color('#ffffff'),
        emissiveMap: f.emissiveMap, emissiveIntensity: 0.08, roughness: 0.38, metalness: 0.25
      });
      nightMaterials.push({ mat, dayEm: 0.04, nightEm: 0.95 });
      return mat;
    });

    const swMats = [];
    const skyBuckets = [[], [], []];
    const houseMats = [];
    const roofMats = [];
    const treeTrunkMats = [];
    const treeCrownMats = [];
    const lampPoleMats = [];
    const lampBulbMats = [];

    const reserved = new Set([
      '2,5', // Rumah Bersama
      '4,4', '5,4', '4,5', '5,5', // Mall 2 Lt
      '3,6', // SPBU
      '6,6', // Dealer
      '3,7', // Bengkel
      '6,4', // Polisi
      '0,6', '1,6', '0,7', '1,7' // Taman Bermain
    ]);

    const dummy = new THREE.Object3D();
    for (let col = 0; col < G.COUNT; col++) {
      for (let row = 0; row < G.COUNT; row++) {
        const key = `${col},${row}`;
        const c = WB.blockCenter(col, row);
        // Sidewalk pad for every block
        dummy.position.set(c.x, 0.05, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        swMats.push(dummy.matrix.clone());

        // Streetlamp on corner of every 2nd block
        if ((col + row) % 2 === 0) {
          const lx = c.x - 11.8, lz = c.z - 11.8;
          dummy.position.set(lx, 3.0, lz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lampPoleMats.push(dummy.matrix.clone());
          dummy.position.set(lx, 6.1, lz);
          dummy.updateMatrix();
          lampBulbMats.push(dummy.matrix.clone());
        }

        if (reserved.has(key)) continue;

        const seed = (col * 37 + row * 19) % 100;
        const isResidential = col <= 2;

        if (isResidential) {
          // Cozy houses with trees
          const hColor = ['#fef3c7', '#e0f2fe', '#fce7f3', '#dcfce7'][seed % 4];
          dummy.position.set(c.x - 3, 2.5, c.z);
          dummy.scale.set(9.5, 5.0, 9.5);
          dummy.updateMatrix();
          houseMats.push({ m: dummy.matrix.clone(), color: hColor });
          dummy.position.set(c.x - 3, 6.1, c.z);
          dummy.scale.set(10.8, 2.4, 10.8);
          dummy.rotation.set(0, Math.PI / 4, 0);
          dummy.updateMatrix();
          roofMats.push(dummy.matrix.clone());
          dummy.rotation.set(0, 0, 0);
          addCollider(c.x - 3, c.z, 4.9, 4.9);

          // Yard tree
          dummy.position.set(c.x + 7.5, 1.5, c.z + 5);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          treeTrunkMats.push(dummy.matrix.clone());
          dummy.position.set(c.x + 7.5, 4.2, c.z + 5);
          dummy.updateMatrix();
          treeCrownMats.push(dummy.matrix.clone());
        } else {
          // Downtown modern skyscraper towers
          const w = 14 + (seed % 6);
          const d = 14 + ((seed * 3) % 6);
          const distFromCenter = Math.hypot(c.x - 108, c.z);
          const baseH = distFromCenter < 110 ? 34 : 18;
          const h = baseH + (seed % 32);
          const bucket = seed % 3;
          dummy.position.set(c.x, h / 2, c.z);
          dummy.scale.set(w, h, d);
          dummy.updateMatrix();
          skyBuckets[bucket].push(dummy.matrix.clone());
          addCollider(c.x, c.z, w / 2 + 0.3, d / 2 + 0.3);

          // Sidewalk tree
          dummy.position.set(c.x + 10.5, 1.5, c.z + 10.5);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          treeTrunkMats.push(dummy.matrix.clone());
          dummy.position.set(c.x + 10.5, 4.2, c.z + 10.5);
          dummy.updateMatrix();
          treeCrownMats.push(dummy.matrix.clone());
        }
      }
    }

    addInst(new THREE.BoxGeometry(G.BLOCK, 0.12, G.BLOCK), swMat, swMats);
    skyBuckets.forEach((arr, idx) => {
      if (!arr.length) return;
      const inst = addInst(new THREE.BoxGeometry(1, 1, 1), facadeSets[idx], arr);
      inst.castShadow = true;
    });

    if (houseMats.length) {
      const hMat = stdMat({ color: '#ffffff', roughness: 0.75 });
      const hInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hMat, houseMats.length);
      houseMats.forEach((item, idx) => {
        hInst.setMatrixAt(idx, item.m);
        hInst.setColorAt(idx, new THREE.Color(item.color));
      });
      hInst.instanceMatrix.needsUpdate = true;
      hInst.instanceColor.needsUpdate = true;
      hInst.castShadow = true;
      scene.add(hInst);
      addInst(new THREE.ConeGeometry(0.75, 1, 4), stdMat({ color: '#b45309', roughness: 0.85 }), roofMats);
    }

    if (treeTrunkMats.length) {
      addInst(new THREE.CylinderGeometry(0.32, 0.42, 3.0, 6), stdMat({ color: '#78350f', roughness: 0.9 }), treeTrunkMats);
      addInst(new THREE.DodecahedronGeometry(2.3, 0), stdMat({ color: '#2d7a3e', roughness: 0.85 }), treeCrownMats);
    }

    if (lampPoleMats.length) {
      addInst(new THREE.CylinderGeometry(0.11, 0.14, 6.0, 6), stdMat({ color: '#334155', metalness: 0.6, roughness: 0.4 }), lampPoleMats);
      streetBulbMat = stdMat({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 0.1 });
      nightMaterials.push({ mat: streetBulbMat, dayEm: 0.05, nightEm: 2.2 });
      addInst(new THREE.SphereGeometry(0.42, 8, 8), streetBulbMat, lampBulbMats);
    }

    // Build all signature landmarks & enterable buildings!
    buildRumahBersama();
    buildMall2Lantai();
    buildSPBU();
    buildDealer();
    buildBengkel();
    buildPolisi();
    buildTamanBermain();
    buildBeachAndOcean();
  }

  function buildRaceArch(x, z, label, color) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const poleMat = stdMat({ color: '#1e293b', metalness: 0.5 });
    addBox(g, 0.6, 8, 0.6, -5.8, 4, 0, poleMat, { castShadow: true });
    addBox(g, 0.6, 8, 0.6, 5.8, 4, 0, poleMat, { castShadow: true });
    addBox(g, 12.2, 1.4, 0.5, 0, 7.6, 0, stdMat({ color, roughness: 0.4 }));
    addSign(g, `${label} BALAP`, 'JALAN LINGKAR LURUS', 10.5, 1.3, 0, 7.6, 0.28, 0, { bg: '#0f172a', accent: color });
    addSign(g, `${label} BALAP`, 'JALAN LINGKAR LURUS', 10.5, 1.3, 0, 7.6, -0.28, Math.PI, { bg: '#0f172a', accent: color });
    scene.add(g);
  }

  function buildTrafficLightIntersection(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const poleMat = stdMat({ color: '#334155', metalness: 0.6, roughness: 0.4 });

    const makeLight = (px, pz, ry, axis) => {
      const p = new THREE.Group();
      p.position.set(px, 0, pz);
      p.rotation.y = ry;
      addBox(p, 0.24, 5.4, 0.24, 0, 2.7, 0, poleMat);
      addBox(p, 0.55, 1.65, 0.42, 0, 5.0, 0.2, poleMat);
      const rMat = stdMat({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.1 });
      const yMat = stdMat({ color: '#eab308', emissive: '#eab308', emissiveIntensity: 0.1 });
      const gMat = stdMat({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 0.1 });
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), rMat); r.position.set(0, 5.45, 0.42);
      const y = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), yMat); y.position.set(0, 5.0, 0.42);
      const gr = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), gMat); gr.position.set(0, 4.55, 0.42);
      p.add(r, y, gr);

      // ETLE camera housing perched beside pole
      addBox(p, 0.4, 0.3, 0.6, 0.42, 5.9, 0.15, stdMat({ color: '#f8fafc' }));
      const flashMat = stdMat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0 });
      const flash = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), flashMat);
      flash.position.set(0.42, 5.9, 0.48);
      p.add(flash);

      g.add(p);
      trafficLights.push({ axis, rMat, yMat, gMat, flashMat, x, z });
    };

    makeLight(6.0, 6.0, Math.PI, 'ns');
    makeLight(-6.0, -6.0, 0, 'ns');
    makeLight(6.0, -6.0, -Math.PI / 2, 'ew');
    makeLight(-6.0, 6.0, Math.PI / 2, 'ew');
    scene.add(g);
  }

  function buildRumahBersama() {
    const g = new THREE.Group();
    const { x, z } = L.rumah;
    g.position.set(x, 0, z);

    const floorMat = stdMat({ map: WBTextures.woodTexture('warm', 4, 4), roughness: 0.7 });
    const wallMat = stdMat({ color: '#f8fafc', roughness: 0.8 });
    const roofMat = stdMat({ color: '#0f766e', roughness: 0.6 });
    const trimMat = stdMat({ color: '#334155', roughness: 0.5 });

    // Yard & driveway
    addBox(g, 24, 0.16, 24, 0, 0.08, 0, stdMat({ color: '#bbf7d0', roughness: 0.9 }));
    addBox(g, 7, 0.18, 9, 4, 0.09, 7.5, stdMat({ color: '#94a3b8', roughness: 0.8 }));

    // House floor
    addBox(g, 15, 0.28, 12, -1.5, 0.18, -3, floorMat);
    // Back, Left, Right walls + open wide front doorway
    addBox(g, 15, 4.4, 0.4, -1.5, 2.35, -8.8, wallMat, { castShadow: true });
    addBox(g, 0.4, 4.4, 12, -8.8, 2.35, -3, wallMat, { castShadow: true });
    addBox(g, 0.4, 4.4, 12, 5.8, 2.35, -3, wallMat, { castShadow: true });
    // Partial front walls leaving wide doorway
    addBox(g, 5.2, 4.4, 0.4, -6.2, 2.35, 2.8, wallMat, { castShadow: true });
    addBox(g, 5.2, 4.4, 0.4, 3.2, 2.35, 2.8, wallMat, { castShadow: true });
    addBox(g, 4.8, 1.1, 0.4, -1.5, 4.0, 2.8, wallMat);
    // Roof (semi-transparent slightly lifted so 3rd-person camera never clips harshly)
    addBox(g, 17, 0.45, 14, -1.5, 4.75, -3, roofMat, { castShadow: true });
    addSign(g, 'RUMAH BERSAMA', 'BLOK A · KONTRAKAN MABAR', 7.2, 1.5, -1.5, 4.65, 3.15, 0, { bg: '#064e3b', accent: '#34d399' });

    // Living room sofa & coffee table
    addBox(g, 3.8, 0.7, 1.2, -1.5, 0.65, -7.2, stdMat({ color: '#0284c7', roughness: 0.85 }));
    addBox(g, 3.8, 1.1, 0.35, -1.5, 1.0, -7.7, stdMat({ color: '#0369a1', roughness: 0.85 }));
    addBox(g, 2.0, 0.5, 1.0, -1.5, 0.55, -5.2, stdMat({ color: '#78350f', roughness: 0.6 }));

    // Kasur (Bed) — Left corner
    addBox(g, 2.8, 0.45, 3.6, -6.4, 0.5, -6.2, stdMat({ color: '#92400e' }));
    addBox(g, 2.6, 0.32, 3.4, -6.4, 0.82, -6.2, stdMat({ color: '#f8fafc' }));
    addBox(g, 2.6, 0.2, 2.1, -6.4, 0.94, -5.5, stdMat({ color: '#0ea5e9' }));
    addBox(g, 1.1, 0.22, 0.65, -6.4, 1.02, -7.35, stdMat({ color: '#e2e8f0' }));

    // Lemari Penyimpanan (Wardrobe/Closet) — Right corner
    addBox(g, 2.4, 2.8, 1.0, 3.6, 1.65, -7.6, stdMat({ color: '#5c3d28', roughness: 0.6 }));
    addBox(g, 0.08, 2.6, 0.08, 3.6, 1.65, -7.08, trimMat);

    scene.add(g);

    // Colliders for exterior back/side walls
    addCollider(x - 1.5, z - 8.8, 7.6, 0.4, 4.8);
    addCollider(x - 8.8, z - 3, 0.4, 6.0, 4.8);
    addCollider(x + 5.8, z - 3, 0.4, 6.0, 4.8);

    // Interactive Zones inside Rumah Bersama
    interactZones.push({
      id: 'kasur', label: 'TIDUR', hint: 'Isi Stamina 100% (Mabar Vote)',
      x: x - 6.4, y: 0, z: z - 5.2, radius: 2.8,
      action: triggerSleepVote
    });
    interactZones.push({
      id: 'lemari', label: 'LEMARI', hint: 'Simpan Barang & Ganti Outfit',
      x: x + 3.6, y: 0, z: z - 6.2, radius: 2.8,
      action: openLemariModal
    });
  }

  function buildMall2Lantai() {
    const g = new THREE.Group();
    const { x, z } = L.mall;
    g.position.set(x, 0, z);

    const floor1Mat = stdMat({ map: WBTextures.marbleTile(10, 10), roughness: 0.35 });
    const wallMat = stdMat({ color: '#f1f5f9', roughness: 0.65 });
    const glassMat = stdMat({ color: '#7dd3fc', transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.6 });
    const neonMat = stdMat({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.5 });
    nightMaterials.push({ mat: neonMat, dayEm: 0.3, nightEm: 1.8 });

    // Mall plaza base & Floor 1
    addBox(g, 60, 0.22, 60, 0, 0.1, 0, floor1Mat);
    // Exterior walls with wide open South entrance (z = +28)
    addBox(g, 60, 11.2, 0.6, 0, 5.6, -29.6, wallMat);
    addBox(g, 0.6, 11.2, 60, -29.6, 5.6, 0, wallMat);
    addBox(g, 0.6, 11.2, 60, 29.6, 5.6, 0, wallMat);
    addBox(g, 22, 11.2, 0.6, -19, 5.6, 29.6, glassMat);
    addBox(g, 22, 11.2, 0.6, 19, 5.6, 29.6, glassMat);
    addBox(g, 18, 4.2, 0.6, 0, 9.1, 29.6, wallMat);
    // Glowing canopy & roof sign
    addBox(g, 60.4, 0.4, 60.4, 0, 11.3, 0, stdMat({ color: '#1e293b', roughness: 0.5 }));
    addBox(g, 58, 0.3, 0.3, 0, 11.2, 30.0, neonMat);
    addSign(g, 'MALL KOTA BEBAS', 'MINIMARKET · WARKOP · OUTFIT · BIOSKOP LT.2', 24, 4.2, 0, 12.6, 29.8, 0, { bg: '#0f172a', accent: '#38bdf8' });

    // --- FLOOR 1: MINIMARKET (South-West Quadrant) ---
    addSign(g, 'MINIMARKET', 'AIR · KOPI · MI · ROTI · JERIKEN', 10, 2.0, -15, 4.2, 16, 0, { bg: '#14532d', accent: '#4ade80' });
    const shelfMat = stdMat({ color: '#e2e8f0', roughness: 0.5 });
    const miniItems = ['air_mineral', 'kopi_kaleng', 'mi_instan', 'roti', 'jeriken'];
    for (let s = 0; s < 3; s++) {
      const sz = 10 - s * 4.2;
      addBox(g, 8.0, 2.2, 0.85, -16, 1.2, sz, shelfMat);
      // 3D labeled products along shelf!
      miniItems.forEach((id, k) => {
        const item = WB.ITEMS[id];
        const pMat = stdMat({ map: WBTextures.productLabel(item), roughness: 0.4 });
        const px = -19.0 + k * 1.5;
        addBox(g, 0.72, 0.72, 0.6, px, 1.95, sz, pMat);
        addBox(g, 0.72, 0.6, 0.55, px, 1.25, sz + 0.1, pMat);
      });
    }
    // Cashier desk
    addBox(g, 4.5, 1.15, 1.2, -16, 0.68, 17, stdMat({ color: '#16a34a', roughness: 0.5 }));

    // --- FLOOR 1: FOOD COURT / WARKOP (East Side) ---
    addSign(g, 'WARKOP & FOOD COURT', 'KOPI SUSU · NASGOR · BAKSO · ES TEH', 11, 2.0, 16, 4.2, 16, 0, { bg: '#78350f', accent: '#fbbf24' });
    const woodDark = stdMat({ map: WBTextures.woodTexture('dark', 2, 2), roughness: 0.6 });
    const woodLight = stdMat({ map: WBTextures.woodTexture('light', 2, 2), roughness: 0.65 });
    // Counter & Glass showcase
    addBox(g, 11.0, 1.15, 1.6, 16, 0.68, 6, woodDark);
    addBox(g, 4.0, 0.9, 1.1, 12.6, 1.68, 6.2, stdMat({ color: '#e0f2fe', transparent: true, opacity: 0.5, roughness: 0.1 }));
    // 3D Coffee machine, Stove, Pot, Plates, Cups!
    addBox(g, 1.1, 1.0, 0.8, 16.5, 1.75, 5.8, stdMat({ color: '#334155', metalness: 0.7, roughness: 0.25 })); // coffee machine
    addBox(g, 1.6, 0.24, 0.9, 19.2, 1.38, 5.8, stdMat({ color: '#1e293b', metalness: 0.6 })); // stove
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.36, 12), stdMat({ color: '#94a3b8', metalness: 0.8, roughness: 0.2 }));
    pot.position.set(19.2, 1.66, 5.8); g.add(pot);
    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.22, 10), stdMat({ color: '#f8fafc' }));
      cup.position.set(15.2 + cIdx * 0.45, 1.36, 6.4); g.add(cup);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.06, 12), stdMat({ color: '#f1f5f9' }));
      plate.position.set(13.0 + cIdx * 0.65, 1.3, 6.2); g.add(plate);
    }
    // Menu board (CanvasTexture, NO emoji!)
    const menuMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 4.4),
      stdMat({ map: WBTextures.menuBoardTexture(), emissive: '#ffffff', emissiveMap: WBTextures.menuBoardTexture(), emissiveIntensity: 0.18 })
    );
    menuMesh.position.set(16, 3.6, 2.2);
    g.add(menuMesh);
    // Wooden cafe tables & chairs
    for (let t = 0; t < 4; t++) {
      const tx = 11 + (t % 2) * 8.5;
      const tz = 13 + Math.floor(t / 2) * 6.5;
      addBox(g, 2.6, 0.14, 1.8, tx, 0.92, tz, woodLight);
      addBox(g, 0.22, 0.9, 0.22, tx, 0.46, tz, woodDark);
      addBox(g, 0.7, 0.55, 0.7, tx - 1.9, 0.36, tz, woodDark);
      addBox(g, 0.7, 0.55, 0.7, tx + 1.9, 0.36, tz, woodDark);
    }

    // --- FLOOR 1: TOKO OUTFIT (North-West Quadrant) ---
    addSign(g, 'TOKO OUTFIT', 'JAKET · CELANA · HELM · RAMBUT', 10, 2.0, -16, 4.2, -5, 0, { bg: '#831843', accent: '#f472b6' });
    // Clothes racks & 3D Mannequins
    for (let r = 0; r < 2; r++) {
      const rz = -12 - r * 5.5;
      addBox(g, 5.5, 0.1, 0.1, -16, 2.1, rz, stdMat({ color: '#cbd5e1', metalness: 0.8 }));
      addBox(g, 0.12, 2.1, 0.12, -18.7, 1.05, rz, stdMat({ color: '#334155' }));
      addBox(g, 0.12, 2.1, 0.12, -13.3, 1.05, rz, stdMat({ color: '#334155' }));
      ['#ef4444', '#0ea5e9', '#f59e0b', '#10b981'].forEach((col, i) => {
        addBox(g, 0.8, 1.15, 0.22, -17.8 + i * 1.2, 1.4, rz, stdMat({ color: col, roughness: 0.7 }));
      });
    }
    // 2 Mannequins
    ['#ec4899', '#0284c7'].forEach((mc, i) => {
      const mAv = WBAuth.createAvatar3D({ warna_jaket: mc, warna_celana: '#1e293b', skin: '#e2e8f0', hairStyle: i === 0 ? 'panjang' : 'jambul', hairColor: '#cbd5e1' });
      mAv.root.position.set(-22 + i * 3.0, 0.35, -14);
      g.add(mAv.root);
    });
    // Reflective mirror
    addBox(g, 0.16, 3.4, 4.4, -27.5, 1.9, -15, stdMat({ color: '#e2e8f0', metalness: 0.96, roughness: 0.05 }));

    // --- CENTRAL STAIR / RAMP TO FLOOR 2 (BIOSKOP) ---
    const ramp = addBox(g, 7.0, 0.35, 16.0, 0, 2.7, 12.5, stdMat({ color: '#475569', roughness: 0.6 }));
    ramp.rotation.x = Math.atan2(5.4, 15.0);
    // Side handrails
    const railL = addBox(g, 0.16, 0.9, 16.0, -3.4, 3.4, 12.5, stdMat({ color: '#f59e0b' }));
    railL.rotation.x = ramp.rotation.x;
    const railR = railL.clone(); railR.position.x = 3.4; g.add(railR);

    // --- FLOOR 2: BIOSKOP (Dark Theater Studio at y = 5.4) ---
    const f2Y = 5.4;
    addBox(g, 46, 0.32, 32, 0, f2Y - 0.16, -10, stdMat({ color: '#18181b', roughness: 0.85 }));
    // Dark cinema walls
    addBox(g, 46, 5.6, 0.5, 0, f2Y + 2.8, -26, stdMat({ color: '#09090b' }));
    addBox(g, 0.5, 5.6, 32, -22.8, f2Y + 2.8, -10, stdMat({ color: '#09090b' }));
    addBox(g, 0.5, 5.6, 32, 22.8, f2Y + 2.8, -10, stdMat({ color: '#09090b' }));
    addSign(g, 'BIOSKOP LT. 2', 'TIKET Rp 35.000 · NOBAR YOUTUBE / MP4', 12, 2.2, 0, f2Y + 4.0, 5.8, 0, { bg: '#7f1d1d', accent: '#fde047' });

    // Ticket booth outside studio entrance
    addBox(g, 3.8, 1.3, 1.6, 8.5, f2Y + 0.65, 2.8, stdMat({ color: '#b91c1c' }));

    // Big cinema movie screen
    cinemaScreen = WBTextures.createCinemaScreen();
    const scrMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 13.5 * 0.35),
      new THREE.MeshBasicMaterial({ map: cinemaScreen.texture })
    );
    scrMesh.position.set(0, f2Y + 2.8, -25.2);
    g.add(scrMesh);

    // Cinema lights (dim automatically when sitting!)
    const cLight = new THREE.PointLight('#fde68a', 1.4, 34);
    cLight.position.set(0, f2Y + 4.8, -10);
    g.add(cLight);
    cinemaLights.push(cLight);

    // Rows of red cinema seats (interactive SIT facing screen!)
    const seatMat = stdMat({ color: '#dc2626', roughness: 0.75 });
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        const sx = -10 + col * 4.0;
        const sz = -16 + row * 4.2;
        addBox(g, 1.35, 0.55, 1.1, sx, f2Y + 0.28, sz, seatMat);
        addBox(g, 1.35, 1.15, 0.25, sx, f2Y + 0.9, sz + 0.52, seatMat);
      }
    }

    scene.add(g);

    // Mall exterior side/back colliders
    addCollider(x, z - 29.6, 30, 0.5);
    addCollider(x - 29.6, z, 0.5, 30);
    addCollider(x + 29.6, z, 0.5, 30);

    // Interactive Zones in Mall
    interactZones.push({
      id: 'minimarket', label: 'MINIMARKET', hint: 'Beli Makanan, Minuman & Jeriken',
      x: x - 16, y: 0, z: z + 15, radius: 5.5, action: () => openShopModal('minimarket')
    });
    interactZones.push({
      id: 'foodcourt', label: 'WARKOP', hint: 'Pesan Kopi, NasGor & Bakso',
      x: x + 16, y: 0, z: z + 8, radius: 5.5, action: () => openShopModal('foodcourt')
    });
    interactZones.push({
      id: 'outfit', label: 'OUTFIT', hint: 'Ganti Jaket, Celana, Helm & Rambut',
      x: x - 16, y: 0, z: z - 12, radius: 6.0, action: openOutfitModal
    });
    interactZones.push({
      id: 'bioskop_ticket', label: 'LOKET BIOSKOP', hint: 'Beli Tiket Rp 35.000',
      x: x + 8.5, y: f2Y, z: z + 3.0, radius: 4.0, action: () => openShopModal('bioskop')
    });
    interactZones.push({
      id: 'bioskop_seat', label: 'DUDUK / NOBAR', hint: 'Nonton Bioskop & Ganti Link Film',
      x: x, y: f2Y, z: z - 12, radius: 10.5, action: toggleCinemaSit
    });
  }

  function buildSPBU() {
    const g = new THREE.Group();
    const { x, z } = L.spbu;
    g.position.set(x, 0, z);
    addBox(g, 24, 0.16, 24, 0, 0.08, 0, stdMat({ color: '#475569', roughness: 0.7 }));
    // Canopy
    addBox(g, 18, 0.9, 10, 0, 5.2, 0, stdMat({ color: '#dc2626', roughness: 0.4 }), { castShadow: true });
    addBox(g, 0.6, 5.2, 0.6, -7, 2.6, -3.5, stdMat({ color: '#f8fafc' }));
    addBox(g, 0.6, 5.2, 0.6, 7, 2.6, -3.5, stdMat({ color: '#f8fafc' }));
    addBox(g, 0.6, 5.2, 0.6, -7, 2.6, 3.5, stdMat({ color: '#f8fafc' }));
    addBox(g, 0.6, 5.2, 0.6, 7, 2.6, 3.5, stdMat({ color: '#f8fafc' }));
    addSign(g, 'SPBU PERTABEBAS', 'ISI BENSIN FULL TANK Rp 15.000', 12, 2.0, 0, 5.2, 5.15, 0, { bg: '#991b1b', accent: '#fde047' });
    // Fuel pumps
    [-3.5, 3.5].forEach((px) => {
      addBox(g, 1.4, 2.1, 1.0, px, 1.15, 0, stdMat({ color: '#f8fafc' }));
      addBox(g, 1.45, 0.5, 1.05, px, 1.85, 0, stdMat({ color: '#dc2626' }));
    });
    scene.add(g);
    interactZones.push({
      id: 'spbu', label: 'ISI BENSIN', hint: 'Refuel Penuh Rp 15.000',
      x, y: 0, z, radius: 9.0, action: refuelAtSPBU
    });
  }

  function buildDealer() {
    const g = new THREE.Group();
    const { x, z } = L.dealer;
    g.position.set(x, 0, z);
    addBox(g, 24, 0.2, 24, 0, 0.1, 0, stdMat({ color: '#e2e8f0', roughness: 0.35 }));
    addBox(g, 22, 5.8, 0.5, 0, 2.9, -10.5, stdMat({ color: '#1e3a8a' }));
    addBox(g, 22, 0.6, 22, 0, 5.8, 0, stdMat({ color: '#0f172a' }));
    addSign(g, 'DEALER KOTA BEBAS', 'MOTOR SPORT · SEDAN · PIKAP · SUPERCAR', 14, 2.2, 0, 6.2, 11.1, 0, { bg: '#1e3a8a', accent: '#60a5fa' });

    // Rotating display vehicles on plinths
    const showcases = [
      { id: 'supercar', col: '#22c55e', ox: -5.2 },
      { id: 'sport_bike', col: '#ef4444', ox: 5.2 }
    ];
    showcases.forEach((sc) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.32, 24), stdMat({ color: '#1e293b', metalness: 0.4 }));
      p.position.set(sc.ox, 0.3, 0);
      g.add(p);
      const vm = createVehicleMesh(sc.id, sc.col);
      vm.root.position.set(sc.ox, 0.46, 0);
      g.add(vm.root);
      dealerTurntables.push(vm.root);
    });
    scene.add(g);
    interactZones.push({
      id: 'dealer', label: 'DEALER', hint: 'Beli Motor & Mobil Baru',
      x, y: 0, z: z + 5, radius: 9.0, action: openDealerModal
    });
  }

  function buildBengkel() {
    const g = new THREE.Group();
    const { x, z } = L.bengkel;
    g.position.set(x, 0, z);
    addBox(g, 22, 0.18, 22, 0, 0.09, 0, stdMat({ color: '#334155', roughness: 0.75 }));
    addBox(g, 20, 5.0, 0.5, 0, 2.5, -9, stdMat({ color: '#ea580c' }));
    addBox(g, 0.5, 5.0, 18, -9.5, 2.5, 0, stdMat({ color: '#f8fafc' }));
    addBox(g, 0.5, 5.0, 18, 9.5, 2.5, 0, stdMat({ color: '#f8fafc' }));
    addBox(g, 20.5, 0.45, 19, 0, 5.1, 0, stdMat({ color: '#1e293b' }));
    addSign(g, 'BENGKEL CAT & SERVIS', 'GANTI WARNA & ISI BENSIN KENDARAAN', 13, 2.1, 0, 5.4, 9.6, 0, { bg: '#7c2d12', accent: '#fb923c' });
    scene.add(g);
    interactZones.push({
      id: 'bengkel', label: 'BENGKEL', hint: 'Cat Ulang & Servis Kendaraan',
      x, y: 0, z, radius: 9.0, action: openBengkelModal
    });
  }

  function buildPolisi() {
    const g = new THREE.Group();
    const { x, z } = L.polisi;
    g.position.set(x, 0, z);
    addBox(g, 24, 0.2, 24, 0, 0.1, 0, stdMat({ color: '#cbd5e1', roughness: 0.6 }));
    addBox(g, 18, 6.8, 12, 0, 3.4, -3, stdMat({ color: '#1e3a8a', roughness: 0.45 }), { castShadow: true });
    addBox(g, 18.4, 1.2, 12.4, 0, 6.8, -3, stdMat({ color: '#f8fafc' }));
    addSign(g, 'KANTOR POLISI', 'RESPAWN & KEAMANAN KOTA BEBAS', 12, 2.2, 0, 5.2, 3.1, 0, { bg: '#1e3a8a', accent: '#93c5fd' });
    scene.add(g);
    addCollider(x, z - 3, 9.2, 6.2);
  }

  function buildTamanBermain() {
    const g = new THREE.Group();
    const { x, z } = L.taman;
    // Paved plaza under park
    addBox(g, 60, 0.14, 60, x, 0.07, z, stdMat({ color: '#d1fae5', roughness: 0.9 }));

    // --- GIANT NEON FERRIS WHEEL (Bianglala) ---
    const fwBase = new THREE.Group();
    fwBase.position.set(L.taman.ferrisX, 0, L.taman.ferrisZ);
    const legMat = stdMat({ color: '#e2e8f0', metalness: 0.5, roughness: 0.35 });
    // Support A-frame legs
    const legL1 = addBox(fwBase, 0.8, 22, 0.8, -2.5, 10, -4.5, legMat); legL1.rotation.z = -0.22;
    const legL2 = addBox(fwBase, 0.8, 22, 0.8, 2.5, 10, -4.5, legMat); legL2.rotation.z = 0.22;
    const legR1 = addBox(fwBase, 0.8, 22, 0.8, -2.5, 10, 4.5, legMat); legR1.rotation.z = -0.22;
    const legR2 = addBox(fwBase, 0.8, 22, 0.8, 2.5, 10, 4.5, legMat); legR2.rotation.z = 0.22;

    ferrisWheelGroup = new THREE.Group();
    ferrisWheelGroup.position.set(0, 18, 0);
    const rimColors = ['#38bdf8', '#f59e0b', '#ec4899', '#22c55e'];
    const rimMat = stdMat({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 0.6 });
    ferrisNeonMats.push(rimMat);
    const rim1 = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.42, 10, 32), rimMat);
    rim1.position.z = -1.6;
    const rim2 = rim1.clone(); rim2.position.z = 1.6;
    ferrisWheelGroup.add(rim1, rim2);

    const gondolaGeo = new THREE.BoxGeometry(2.4, 2.0, 2.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const gx = Math.cos(a) * 13.5;
      const gy = Math.sin(a) * 13.5;
      const spoke = addBox(ferrisWheelGroup, 13.5, 0.2, 0.2, gx * 0.5, gy * 0.5, -1.6, legMat, { rz: a });
      const spoke2 = spoke.clone(); spoke2.position.z = 1.6; ferrisWheelGroup.add(spoke2);
      const gm = stdMat({ color: rimColors[i % rimColors.length], emissive: rimColors[i % rimColors.length], emissiveIntensity: 0.25 });
      ferrisNeonMats.push(gm);
      const gondola = new THREE.Mesh(gondolaGeo, gm);
      gondola.position.set(gx, gy, 0);
      ferrisWheelGroup.add(gondola);
    }
    fwBase.add(ferrisWheelGroup);
    g.add(fwBase);

    // --- ROTATING CAROUSEL (Komidi Putar) ---
    const cBase = new THREE.Group();
    cBase.position.set(L.taman.carouselX, 0, L.taman.carouselZ);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.6, 20), stdMat({ color: '#fef3c7', roughness: 0.6 }));
    deck.position.y = 0.3;
    cBase.add(deck);

    carouselGroup = new THREE.Group();
    carouselGroup.position.y = 0.6;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 5.2, 12), stdMat({ color: '#f59e0b', metalness: 0.4 }));
    pillar.position.y = 2.6;
    carouselGroup.add(pillar);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(8.0, 2.8, 12), stdMat({ color: '#e11d48', emissive: '#e11d48', emissiveIntensity: 0.15 }));
    canopy.position.y = 6.2;
    carouselGroup.add(canopy);
    for (let h = 0; h < 8; h++) {
      const ang = (h / 8) * Math.PI * 2;
      const hx = Math.cos(ang) * 5.2;
      const hz = Math.sin(ang) * 5.2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 5.0, 6), stdMat({ color: '#fde047', metalness: 0.7 }));
      pole.position.set(hx, 2.5, hz);
      carouselGroup.add(pole);
      const horse = addBox(carouselGroup, 0.7, 0.7, 1.6, hx, 1.6 + (h % 2) * 0.5, hz, stdMat({ color: h % 2 ? '#f8fafc' : '#38bdf8' }), { ry: -ang });
      horse.userData.isHorse = true;
    }
    cBase.add(carouselGroup);
    g.add(cBase);

    // Park benches & neon sign
    for (let b = 0; b < 4; b++) {
      addBox(g, 2.8, 0.45, 0.8, x + 12, 0.42, z - 12 + b * 8, stdMat({ color: '#92400e' }));
    }
    addSign(g, 'TAMAN BERMAIN', 'BIANGLALA & KOMIDI PUTAR', 12, 2.2, x + 24, 5.0, z, Math.PI / 2, { bg: '#0f172a', accent: '#facc15' });
    scene.add(g);
  }

  function buildBeachAndOcean() {
    // Sandy beach strip west of Jalan Lingkar Lurus
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 520, 8, 1),
      stdMat({ map: WBTextures.sandTexture(4, 16), roughness: 0.96 })
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(-249, -0.05, 0);
    // Slope sand down into seabed westward
    const pos = sand.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i); // -29 (west) to +29 (east)
      if (lx < 20) pos.setZ(i, -(20 - lx) * 0.08);
    }
    sand.geometry.computeVertexNormals();
    sand.receiveShadow = true;
    scene.add(sand);

    // Animated Ocean Plane
    const waterGeo = new THREE.PlaneGeometry(420, 560, 28, 36);
    const waterMat = stdMat({
      map: WBTextures.waterTexture(),
      color: '#0ea5e9',
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.84
    });
    oceanMesh = new THREE.Mesh(waterGeo, waterMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(-450, G.WATER_Y, 0);
    oceanBaseY = new Float32Array(waterGeo.attributes.position.count);
    scene.add(oceanMesh);

    // Wooden Pier (Dermaga Kayu)
    const pierMat = stdMat({ map: WBTextures.woodTexture('warm', 8, 2), roughness: 0.78 });
    addBox(scene, 62, 0.55, 11.5, -263, 0.28, L.pantai.pierZ, pierMat, { receiveShadow: true });
    for (let px = -240; px >= -292; px -= 12) {
      addBox(scene, 0.7, 3.8, 0.7, px, -1.3, L.pantai.pierZ - 5.2, stdMat({ color: '#4a321f' }));
      addBox(scene, 0.7, 3.8, 0.7, px, -1.3, L.pantai.pierZ + 5.2, stdMat({ color: '#4a321f' }));
    }
    addSign(scene, 'DERMAGA PANTAI BARAT', 'SPOT SUNSET & BERENANG', 9.0, 1.8, -236, 3.6, L.pantai.pierZ, Math.PI / 2, { bg: '#0c4a6e', accent: '#38bdf8' });
  }

  function buildRainSystem() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 34;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainMat = new THREE.PointsMaterial({ color: '#cbd5e1', size: 0.28, transparent: true, opacity: 0.6 });
    rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.visible = false;
    scene.add(rainPoints);
  }

  function spawnSplash(x, y, z) {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 6, 6),
        new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.85 })
      );
      m.position.set(x + (Math.random() - 0.5) * 0.8, y + 0.1, z + (Math.random() - 0.5) * 0.8);
      scene.add(m);
      splashParticles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 2.2 + Math.random() * 2.0,
        vz: (Math.random() - 0.5) * 2.4,
        life: 0.45
      });
    }
  }

  function spawnPlayerVehicle(typeId, colorHex, x, z, yaw = 0) {
    // Reuse or replace existing personal vehicle
    vehicles.forEach((v) => scene.remove(v.mesh.root));
    vehicles = [];
    const spec = WB.VEHICLES[typeId] || WB.VEHICLES.matic;
    const mesh = createVehicleMesh(typeId, colorHex || spec.defaultColor);
    mesh.root.position.set(x, 0, z);
    mesh.root.rotation.y = yaw;
    scene.add(mesh.root);
    const v = {
      id: `veh_${me ? me.id : 'local'}_${typeId}`,
      typeId,
      spec,
      color: colorHex || spec.defaultColor,
      mesh,
      x, z, yaw,
      speed: 0,
      fuel: spec.fuelCap
    };
    vehicles.push(v);
    return v;
  }

  function spawnNPCTraffic() {
    const colors = ['#cbd5e1', '#3b82f6', '#ef4444', '#f59e0b', '#10b981', '#64748b'];
    const lanes = [-72, 0, 72, 144];
    for (let i = 0; i < 14; i++) {
      const horiz = i % 2 === 0;
      const dir = i % 4 < 2 ? 1 : -1;
      const laneCoord = lanes[i % lanes.length];
      const offset = dir > 0 ? 2.4 : -2.4;
      const x = horiz ? -180 + (i * 42) % 340 : laneCoord + offset;
      const z = horiz ? laneCoord + offset : -180 + (i * 42) % 340;
      const mesh = createVehicleMesh(i % 5 === 0 ? 'pickup' : 'sedan', colors[i % colors.length]);
      mesh.root.position.set(x, 0, z);
      mesh.root.rotation.y = horiz ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
      scene.add(mesh.root);
      npcCars.push({
        mesh, horiz, dir, laneCoord, x, z,
        baseSpeed: 10 + (i % 5) * 1.4,
        speed: 10
      });
    }
  }

  function spawnPoliceUnits() {
    for (let i = 0; i < 3; i++) {
      const mesh = createVehicleMesh('sedan', '#f8fafc', true);
      mesh.root.visible = false;
      mesh.root.position.set(L.polisi.x + i * 5, 0, L.polisi.z + 18);
      scene.add(mesh.root);
      policeCars.push({
        mesh, active: false,
        x: L.polisi.x + i * 5, z: L.polisi.z + 18, yaw: 0, speed: 0
      });
    }
  }

  // --- DAY/NIGHT CYCLE & WEATHER ---
  function updateSkyAndWeather(dt) {
    // 24 real-life minutes = 24 in-game hours
    timeOfDay = (timeOfDay + (dt / G.DAY_LENGTH_SEC) * 24) % 24;

    weatherTimer -= dt;
    if (weatherTimer <= 0 && (!room || isHost)) {
      weatherTimer = 90 + Math.random() * 100;
      const r = Math.random();
      weather = r < 0.58 ? 'cerah' : r < 0.80 ? 'mendung' : 'hujan';
      if (weather === 'hujan') WB.showToast('Cuaca berubah menjadi Hujan! Hati-hati jalan licin.', 'info');
    }

    // Sun angle: rises East (+X) at 6, zenith at 12, sets directly West (-X over ocean!) at 18
    const ang = ((timeOfDay - 6) / 12) * Math.PI;
    const sunX = Math.cos(ang) * 260;
    const sunY = Math.sin(ang) * 210;
    const sunZ = -20;

    sunLight.position.set(sunX, Math.max(25, sunY), sunZ);
    sunDisc.position.set(sunX * 1.25 - 60, sunY * 1.15, 0);
    sunDisc.visible = sunY > -20;
    moonDisc.position.set(-sunX * 1.2 - 40, Math.max(-20, -sunY * 1.1), 0);
    moonDisc.visible = sunY <= 5;

    const isNight = Math.max(0, Math.min(1, 1 - (sunY + 15) / 65));
    const isSunset = Math.max(0, 1 - Math.abs(timeOfDay - 17.8) / 1.8) + Math.max(0, 1 - Math.abs(timeOfDay - 6.1) / 1.4);
    const sunsetAmt = Math.min(1, isSunset);

    // Sky color blend
    const dayCol = weather === 'cerah' ? new THREE.Color('#7ec8f2') : new THREE.Color('#94a3b8');
    const sunsetCol = new THREE.Color('#f97316');
    const nightCol = new THREE.Color('#0f172a');
    const sky = dayCol.clone().lerp(sunsetCol, sunsetAmt * 0.78).lerp(nightCol, isNight * 0.92);
    if (weather === 'hujan') sky.multiplyScalar(0.68);
    scene.background = sky;
    scene.fog.color.copy(sky);
    scene.fog.far = weather === 'hujan' ? 210 : weather === 'mendung' ? 280 : 380;

    sunLight.intensity = (weather === 'cerah' ? 1.5 : 0.75) * (1 - isNight * 0.85);
    sunLight.color.set('#fff7ed').lerp(new THREE.Color('#fb923c'), sunsetAmt);
    hemiLight.intensity = 0.85 - isNight * 0.55;
    moonLight.intensity = isNight * 0.55;

    // Night emissives (building windows, street lamps, mall neon, vehicle headlights)
    nightMaterials.forEach((entry) => {
      entry.mat.emissiveIntensity = entry.dayEm + (entry.nightEm - entry.dayEm) * isNight;
    });
    ferrisNeonMats.forEach((m) => { m.emissiveIntensity = 0.35 + isNight * 1.45; });
    vehicles.forEach((v) => v.mesh.setNight(isNight));
    npcCars.forEach((c) => c.mesh.setNight(isNight));
    policeCars.forEach((p) => p.mesh.setNight(isNight));

    // Rain particle update & wet road gloss
    rainPoints.visible = weather === 'hujan';
    if (weather === 'hujan') {
      rainPoints.position.set(player.x, 0, player.z);
      const arr = rainGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 36;
        arr[i] += dt * 4.5; // slanted wind rain!
        if (arr[i + 1] < 0) { arr[i + 1] = 32; arr[i] = (Math.random() - 0.5) * 90; }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    if (global.__roadMats) {
      const rRough = weather === 'hujan' ? 0.22 : 0.72;
      global.__roadMats.forEach((m) => { m.roughness = rRough; });
    }
  }

  // --- SYNCED TRAFFIC LIGHTS ---
  function updateTrafficLights(dt) {
    if (!room || isHost) {
      trafficTimer += dt;
      const limit = (trafficPhase === 0 || trafficPhase === 2) ? 9.0 : 2.2;
      if (trafficTimer >= limit) {
        trafficTimer = 0;
        trafficPhase = (trafficPhase + 1) % 4;
      }
    }
    trafficLights.forEach((tl) => {
      const ns = tl.axis === 'ns';
      const state = ns
        ? (trafficPhase === 0 ? 'g' : trafficPhase === 1 ? 'y' : 'r')
        : (trafficPhase === 2 ? 'g' : trafficPhase === 3 ? 'y' : 'r');
      tl.rMat.emissiveIntensity = state === 'r' ? 2.6 : 0.08;
      tl.yMat.emissiveIntensity = state === 'y' ? 2.6 : 0.08;
      tl.gMat.emissiveIntensity = state === 'g' ? 2.6 : 0.08;
      if (tl.flashMat.emissiveIntensity > 0) {
        tl.flashMat.emissiveIntensity = Math.max(0, tl.flashMat.emissiveIntensity - dt * 8);
      }
    });
  }

  function triggerETLE(fine, reason) {
    if (etleCooldown > 0) return;
    etleCooldown = 6.0;
    WBAudio.playETLE();
    // Flash nearest intersection camera
    let best = null, bestD = 999;
    trafficLights.forEach((tl) => {
      const d = Math.hypot(tl.x - player.x, tl.z - player.z);
      if (d < bestD) { bestD = d; best = tl; }
    });
    if (best) best.flashMat.emissiveIntensity = 12;
    spendMoney(fine);
    setWanted(Math.max(player.wanted, 1));
    WB.showToast(`TILANG ETLE! ${reason} (-${WB.formatRp(fine)})`, 'error', 4000);
  }

  // --- NPC TRAFFIC & POLICE ---
  function updateNPCCars(dt) {
    npcCars.forEach((c) => {
      // Check upcoming synced traffic light
      let mustStop = false;
      for (const inter of WB.INTERSECTIONS) {
        if (c.horiz && Math.abs(c.laneCoord - inter.z) < 4) {
          const dist = (inter.x - c.x) * c.dir;
          if (dist > 7 && dist < 14 && (trafficPhase === 0 || trafficPhase === 1)) mustStop = true;
        } else if (!c.horiz && Math.abs(c.laneCoord - inter.x) < 4) {
          const dist = (inter.z - c.z) * c.dir;
          if (dist > 7 && dist < 14 && (trafficPhase === 2 || trafficPhase === 3)) mustStop = true;
        }
      }
      c.speed += ((mustStop ? 0 : c.baseSpeed) - c.speed) * Math.min(1, dt * 4);
      c.mesh.setBrake(mustStop);
      if (c.horiz) {
        c.x += c.dir * c.speed * dt;
        if (c.x > 205) c.x = -205;
        if (c.x < -205) c.x = 205;
      } else {
        c.z += c.dir * c.speed * dt;
        if (c.z > 205) c.z = -205;
        if (c.z < -205) c.z = 205;
      }
      c.mesh.root.position.set(c.x, 0, c.z);

      // Collision with player vehicle triggers Wanted stars
      if (player.activeVehicle && player.hitCooldown <= 0) {
        const d = Math.hypot(c.x - player.x, c.z - player.z);
        if (d < 3.2 && Math.abs(player.activeVehicle.speed) > 6) {
          player.hitCooldown = 1.4;
          player.activeVehicle.speed *= -0.25;
          hitCount++;
          hitResetTimer = 15;
          WBAudio.playDrift();
          if (hitCount >= 3) setWanted(3);
          else if (hitCount >= 2) setWanted(Math.max(player.wanted, 2));
          else setWanted(Math.max(player.wanted, 1));
          WB.showToast(`Tabrakan NPC! Polisi Waspada (Bintang ${player.wanted})`, 'error');
        }
      }
    });
  }

  function setWanted(stars) {
    player.wanted = Math.max(0, Math.min(3, stars));
    player.wantedEscapeTimer = 20;
    const needed = player.wanted >= 3 ? 3 : player.wanted >= 2 ? 1 : 0;
    policeCars.forEach((p, idx) => {
      const should = idx < needed;
      if (should && !p.active) {
        const ang = Math.random() * Math.PI * 2;
        p.x = player.x + Math.cos(ang) * 48;
        p.z = player.z + Math.sin(ang) * 48;
      }
      p.active = should;
      p.mesh.root.visible = should;
    });
  }

  function updatePolice(dt, elapsed) {
    if (hitResetTimer > 0) {
      hitResetTimer -= dt;
      if (hitResetTimer <= 0) hitCount = 0;
    }
    let minDist = 999;
    let surrounding = false;

    policeCars.forEach((p) => {
      if (!p.active) return;
      const dx = player.x - p.x;
      const dz = player.z - p.z;
      const d = Math.hypot(dx, dz);
      minDist = Math.min(minDist, d);

      const targetYaw = Math.atan2(dx, dz);
      p.yaw = targetYaw;
      const spd = player.wanted >= 3 ? 21 : 16;
      if (d > 4.2) {
        p.x += Math.sin(targetYaw) * spd * dt;
        p.z += Math.cos(targetYaw) * spd * dt;
      } else {
        surrounding = true;
      }
      p.mesh.root.position.set(p.x, 0, p.z);
      p.mesh.root.rotation.y = p.yaw;

      // Flash red/blue siren bar
      const flip = Math.sin(elapsed * 16) > 0;
      p.mesh.root.userData.sirenRed.material.emissiveIntensity = flip ? 4 : 0.2;
      p.mesh.root.userData.sirenBlue.material.emissiveIntensity = flip ? 0.2 : 4;
    });

    if (player.wanted > 0) {
      const pSpeed = player.activeVehicle ? Math.abs(player.activeVehicle.speed) : 0;
      if (surrounding && pSpeed < 4.5) {
        player.bustedTimer += dt;
        if (player.bustedTimer >= 3.0) {
          bustedByPolice();
        }
      } else {
        player.bustedTimer = Math.max(0, player.bustedTimer - dt);
      }

      if (player.wanted >= 2 ? minDist > 56 : true) {
        player.wantedEscapeTimer -= dt;
        if (player.wantedEscapeTimer <= 0) {
          setWanted(0);
          WB.showToast('Berhasil lolos dari kejaran Polisi!', 'success');
        }
      } else {
        player.wantedEscapeTimer = 20;
      }
    }
    return minDist;
  }

  function bustedByPolice() {
    player.bustedTimer = 0;
    const fine = player.wanted >= 3 ? 150000 : player.wanted >= 2 ? 75000 : 35000;
    spendMoney(fine);
    setWanted(0);
    if (player.activeVehicle) exitVehicle();
    fadeScreen(`TERCIDUK POLISI!<br><small>Denda ${WB.formatRp(fine)} · Respawn di Kantor Polisi</small>`, () => {
      player.x = L.polisi.spawnX;
      player.z = L.polisi.spawnZ;
      player.y = 0;
    });
  }

  // --- PLAYER MOVEMENT, SWIMMING, VEHICLES & BONCENGAN ---
  function getMoveInput() {
    let mx = joyVec.x;
    let my = joyVec.y;
    if (keys['KeyW'] || keys['ArrowUp']) my -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) my += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    return { x: mx, y: my };
  }

  function resolveCollisions(nx, nz, radius = 0.65) {
    let fx = Math.max(-340, Math.min(220, nx));
    let fz = Math.max(-220, Math.min(220, nz));
    for (const c of colliders) {
      if (player.y > c.maxY) continue;
      if (fx + radius > c.minX && fx - radius < c.maxX && fz + radius > c.minZ && fz - radius < c.maxZ) {
        const dL = Math.abs(fx + radius - c.minX);
        const dR = Math.abs(c.maxX - (fx - radius));
        const dT = Math.abs(fz + radius - c.minZ);
        const dB = Math.abs(c.maxZ - (fz - radius));
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) fx = c.minX - radius;
        else if (m === dR) fx = c.maxX + radius;
        else if (m === dT) fz = c.minZ - radius;
        else fz = c.maxZ + radius;
      }
    }
    return { x: fx, z: fz };
  }

  function updatePlayer(dt, elapsed) {
    if (player.hitCooldown > 0) player.hitCooldown -= dt;
    if (etleCooldown > 0) etleCooldown -= dt;

    // 1. Riding as passenger on a friend's vehicle (Boncengan!)
    if (player.passengerOf) {
      const host = remotePlayers.get(player.passengerOf);
      if (!host || !host.state || host.state.mode !== 'drive') {
        player.passengerOf = null;
        player.mode = 'idle';
        player.avatar.applyColors({ showHelmet: false });
      } else {
        const st = host.state;
        const isBike = WB.VEHICLES[st.vehicleType]?.type === 'bike';
        const backOff = isBike ? -0.68 : 0;
        const sideOff = isBike ? 0 : 0.45;
        player.x = st.x + Math.sin(st.yaw) * backOff + Math.cos(st.yaw) * sideOff;
        player.z = st.z + Math.cos(st.yaw) * backOff - Math.sin(st.yaw) * sideOff;
        player.y = isBike ? 0.55 : 0.25;
        player.yaw = st.yaw;
        player.mode = 'passenger';
        player.avatar.applyColors({ showHelmet: isBike });
        player.avatar.root.position.set(player.x, player.y, player.z);
        player.avatar.root.rotation.y = player.yaw;
        player.avatar.animate(elapsed, 'passenger');
        return;
      }
    }

    // 2. Driving own vehicle
    if (player.activeVehicle) {
      const v = player.activeVehicle;
      const inp = getMoveInput();
      const throttle = -inp.y; // W -> +1
      const steer = -inp.x;    // A -> +1 (left)
      const handbrake = !!(keys['Space'] || touchBrake);
      const grip = weather === 'hujan' ? 0.78 : 1.0;

      if (v.fuel > 0) {
        if (throttle > 0.05) v.speed += v.spec.accel * throttle * dt;
        else if (throttle < -0.05) v.speed += v.spec.brake * throttle * dt * 0.75;
        else v.speed *= Math.pow(0.28, dt);
      } else {
        v.speed *= Math.pow(0.15, dt);
      }
      if (handbrake) {
        v.speed *= Math.pow(0.08, dt);
        if (Math.abs(v.speed) > 9) WBAudio.playDrift();
      }
      v.speed = Math.max(-9, Math.min(v.spec.maxSpeed, v.speed));

      const turnFactor = Math.min(1, Math.abs(v.speed) / 4.5) * (v.speed >= 0 ? 1 : -1);
      v.yaw += steer * v.spec.turnRate * grip * turnFactor * dt;

      const prevX = v.x, prevZ = v.z;
      const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
      const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
      const res = resolveCollisions(nx, nz, v.mesh.isBike ? 0.9 : 1.45);
      v.x = res.x;
      v.z = res.z;
      if (v.x < -236 && v.z < 12 || v.x < -236 && v.z > 24) v.x = -236; // keep cars out of deep ocean

      // Fuel consumption
      if (Math.abs(v.speed) > 0.5 && v.fuel > 0) {
        v.fuel = Math.max(0, v.fuel - v.spec.fuelBurn * dt);
      }

      // Red-light ETLE detection when crossing intersection fast
      for (const inter of WB.INTERSECTIONS) {
        const dNow = Math.hypot(v.x - inter.x, v.z - inter.z);
        const dPrev = Math.hypot(prevX - inter.x, prevZ - inter.z);
        if (dPrev > 5.0 && dNow <= 5.0 && Math.abs(v.speed) > 8) {
          const movingEW = Math.abs(Math.sin(v.yaw)) > 0.7;
          const isRed = movingEW ? (trafficPhase === 0) : (trafficPhase === 2);
          if (isRed) triggerETLE(25000, 'Terobos Lampu Merah');
        }
      }

      v.mesh.root.position.set(v.x, 0, v.z);
      v.mesh.root.rotation.y = v.yaw;
      v.mesh.setBrake(handbrake || throttle < -0.1);
      v.mesh.wheels.forEach((w) => { w.rotation.x += v.speed * dt * 2.1; });

      // Position player avatar inside/on vehicle
      player.x = v.x; player.z = v.z; player.yaw = v.yaw;
      player.y = v.mesh.isBike ? 0.55 : 0.25;
      player.mode = 'drive';
      player.avatar.root.position.set(v.x + (v.mesh.isBike ? 0 : -Math.cos(v.yaw) * 0.4), player.y, v.z + (v.mesh.isBike ? 0 : Math.sin(v.yaw) * 0.4));
      player.avatar.root.rotation.y = v.yaw;
      player.avatar.applyColors({ showHelmet: v.mesh.isBike });
      player.avatar.animate(elapsed, 'drive');

      // Auto smooth follow camera behind vehicle
      const desiredYaw = v.yaw + Math.PI;
      if (!camDragging) camYaw += angleDiff(camYaw, desiredYaw) * Math.min(1, dt * 3.8);
      return;
    }

    // 3. Sitting in Bioskop chair
    if (player.mode === 'sit' && player.seatTarget) {
      player.x = player.seatTarget.x;
      player.y = player.seatTarget.y;
      player.z = player.seatTarget.z;
      player.yaw = Math.PI; // face North screen
      player.avatar.root.position.set(player.x, player.y, player.z);
      player.avatar.root.rotation.y = player.yaw;
      player.avatar.animate(elapsed, 'sit');
      const inp = getMoveInput();
      if (Math.hypot(inp.x, inp.y) > 0.35) {
        standUpCinema();
      }
      return;
    }

    // 4. On Foot / Swimming
    const inp = getMoveInput();
    const isMoving = Math.hypot(inp.x, inp.y) > 0.08;
    const gY = getGroundY(player.x, player.z);
    const inWater = player.x < G.BEACH_START_X - 8 && gY < G.WATER_Y - 0.15 && !(player.z >= 12 && player.z <= 24 && player.x >= -294);
    const sprinting = (keys['ShiftLeft'] || keys['ShiftRight'] || touchRun) && player.stamina > 3;

    if (isMoving) {
      player.emote = null;
      const worldAngle = Math.atan2(inp.x, inp.y) + camYaw;
      player.yaw = worldAngle;
      const moveSpd = inWater ? 5.2 : sprinting ? 11.2 : 6.6;
      const nx = player.x + Math.sin(worldAngle) * moveSpd * dt;
      const nz = player.z + Math.cos(worldAngle) * moveSpd * dt;
      const res = resolveCollisions(nx, nz, 0.55);
      player.x = res.x;
      player.z = res.z;

      if (sprinting && !inWater) player.stamina = Math.max(0, player.stamina - 10 * dt);
      player.mode = inWater ? 'swim' : sprinting ? 'run' : 'walk';

      if (inWater && Math.random() < dt * 8) {
        spawnSplash(player.x, G.WATER_Y, player.z);
        if (Math.random() < 0.25) WBAudio.playSplash();
      }
    } else {
      player.mode = inWater ? 'swim' : 'idle';
      if (!inWater) player.stamina = Math.min(100, player.stamina + 8 * dt);
    }

    if (inWater) {
      player.y = G.WATER_Y - 0.4;
      player.vy = 0;
      player.grounded = true;
      // Breath drains in deep water!
      const drainRate = player.x < -275 ? 9.0 : 4.2;
      player.breath = Math.max(0, player.breath - drainRate * dt);
      if (player.breath <= 0) {
        player.breath = 100;
        spendMoney(15000);
        fadeScreen('KEHABISAN NAPAS!<br><small>Evakuasi penjaga pantai (-Rp 15.000) · Respawn di Dermaga</small>', () => {
          player.x = -238; player.z = L.pantai.pierZ; player.y = 0.6;
        });
      }
    } else {
      player.breath = Math.min(100, player.breath + 24 * dt);
      if (keys['Space'] && player.grounded) {
        player.vy = 8.4;
        player.grounded = false;
      }
      player.vy -= 22 * dt;
      player.y += player.vy * dt;
      const floorY = getGroundY(player.x, player.z);
      if (player.y <= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
      }
    }

    if (player.emote) {
      player.emoteTimer -= dt;
      if (player.emoteTimer <= 0) player.emote = null;
    }

    player.avatar.root.position.set(player.x, player.y, player.z);
    player.avatar.root.rotation.y = player.yaw;
    player.avatar.animate(elapsed, player.mode, player.emote);
  }

  function angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function toggleVehicleEntry() {
    if (player.passengerOf) {
      player.passengerOf = null;
      player.mode = 'idle';
      player.avatar.applyColors({ showHelmet: false });
      WB.showToast('Turun dari boncengan.', 'info');
      return;
    }
    if (player.activeVehicle) {
      exitVehicle();
      return;
    }
    // Check own vehicles nearby
    for (const v of vehicles) {
      if (Math.hypot(v.x - player.x, v.z - player.z) < 4.8) {
        player.activeVehicle = v;
        v.mesh.root.visible = true;
        WBAudio.playClick();
        WB.showToast(`Naik ${v.spec.name}`, 'info', 1800);
        return;
      }
    }
    // Otherwise check remote player driving nearby (Bonceng!)
    for (const [id, rp] of remotePlayers.entries()) {
      if (rp.state && rp.state.mode === 'drive') {
        const d = Math.hypot(rp.state.x - player.x, rp.state.z - player.z);
        if (d < 5.5) {
          player.passengerOf = id;
          WB.showToast(`Bonceng bareng ${rp.state.nama || 'Teman'}!`, 'success');
          return;
        }
      }
    }
    // If no vehicle nearby, allow jumping on foot
    if (player.grounded) {
      player.vy = 8.4;
      player.grounded = false;
    }
  }

  function exitVehicle() {
    if (!player.activeVehicle) return;
    const v = player.activeVehicle;
    v.speed = 0;
    v.mesh.setBrake(false);
    player.activeVehicle = null;
    player.x = v.x - Math.cos(v.yaw) * 2.1;
    player.z = v.z + Math.sin(v.yaw) * 2.1;
    player.y = 0;
    player.mode = 'idle';
    player.avatar.applyColors({ showHelmet: false });
  }

  // --- INTERACTION SYSTEM ---
  function findNearestInteraction() {
    if (player.activeVehicle) {
      const spbu = interactZones.find((z) => z.id === 'spbu');
      if (spbu && Math.hypot(player.x - spbu.x, player.z - spbu.z) < spbu.radius) return spbu;
      const bk = interactZones.find((z) => z.id === 'bengkel');
      if (bk && Math.hypot(player.x - bk.x, player.z - bk.z) < bk.radius) return bk;
      return null;
    }
    // Bonceng remote driver prompt
    for (const [id, rp] of remotePlayers.entries()) {
      if (rp.state && rp.state.mode === 'drive') {
        if (Math.hypot(rp.state.x - player.x, rp.state.z - player.z) < 5.5) {
          return {
            id: 'bonceng', label: 'BONCENG', hint: `Nebeng ${rp.state.nama}`,
            action: () => toggleVehicleEntry()
          };
        }
      }
    }
    for (const z of interactZones) {
      const dy = Math.abs(player.y - (z.y || 0));
      if (dy < 2.8 && Math.hypot(player.x - z.x, player.z - z.z) < z.radius) return z;
    }
    return null;
  }

  // --- CO-OP SLEEP ---
  function triggerSleepVote() {
    if (!me) return;
    const members = (global.WBRoom && global.WBRoom.getMembers()) || [];
    if (members.length <= 1) {
      // Solo: immediately sleep to 06:00 morning!
      performMorningWakeup();
      return;
    }
    sleepingLocal = !sleepingLocal;
    if (sleepingLocal) sleepVotes.add(me.id);
    else sleepVotes.delete(me.id);
    WBNetwork.sendSleepVote({ userId: me.id, sleeping: sleepingLocal, name: me.nama });
    WB.showToast(
      sleepingLocal
        ? `Menunggu warga lain tidur (${sleepVotes.size}/${members.length})...`
        : 'Batal tidur.',
      'info'
    );
    checkAllSleeping(members.length);
  }

  function onSleepVote(payload) {
    if (!payload) return;
    if (payload.sleeping) sleepVotes.add(payload.userId);
    else sleepVotes.delete(payload.userId);
    const members = (global.WBRoom && global.WBRoom.getMembers()) || [];
    WB.showToast(`${payload.name || 'Warga'} ${payload.sleeping ? 'siap tidur' : 'bangun'} (${sleepVotes.size}/${Math.max(1, members.length)})`, 'info');
    checkAllSleeping(Math.max(1, members.length));
  }

  function checkAllSleeping(total) {
    if (sleepVotes.size >= total && total > 0) {
      sleepVotes.clear();
      sleepingLocal = false;
      performMorningWakeup();
    }
  }

  function performMorningWakeup() {
    WBAudio.playSleep();
    player.stamina = 100;
    timeOfDay = 6.0;
    weather = 'cerah';
    fadeScreen('SELAMAT PAGI!<br><small>Stamina pulih 100% · Jam 06.00 WIB</small>');
  }

  // --- BIOSKOP & SHARED VIDEO ---
  function toggleCinemaSit() {
    if (player.mode === 'sit') {
      standUpCinema();
      return;
    }
    const hasTicket = (me.inventory || []).some((s) => s.id === 'tiket_bioskop' && s.qty > 0);
    if (!hasTicket) {
      WB.showToast('Beli Tiket Bioskop (Rp 35.000) di Loket dulu!', 'error');
      openShopModal('bioskop');
      return;
    }
    player.seatTarget = { x: L.mall.x, y: 5.4, z: L.mall.z - 12 };
    player.mode = 'sit';
    cinemaLights.forEach((l) => (l.intensity = 0.25));
    openCinemaOverlay();
  }

  function standUpCinema() {
    player.mode = 'idle';
    player.seatTarget = null;
    cinemaLights.forEach((l) => (l.intensity = 1.4));
    closeCinemaOverlay();
  }

  function openCinemaOverlay() {
    cinemaOverlayActive = true;
    const ov = document.getElementById('cinema-overlay');
    if (ov) ov.classList.remove('hidden');
    if (currentCinemaUrl) renderCinemaEmbed(currentCinemaUrl);
  }

  function closeCinemaOverlay() {
    cinemaOverlayActive = false;
    const ov = document.getElementById('cinema-overlay');
    if (ov) ov.classList.add('hidden');
    const stage = document.getElementById('cinema-video-stage');
    if (stage) stage.innerHTML = '';
  }

  function renderCinemaEmbed(url) {
    const stage = document.getElementById('cinema-video-stage');
    if (!stage) return;
    const parsed = WB.parseVideoEmbed(url);
    if (!parsed) {
      stage.innerHTML = `<div class="cinema-default-msg">Memutar layar default Bioskop Kota Bebas.<br>Masukkan link YouTube atau URL MP4 untuk nobar bersama!</div>`;
      return;
    }
    if (parsed.type === 'youtube') {
      stage.innerHTML = `<iframe src="${WB.escapeHtml(parsed.src)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`;
    } else {
      stage.innerHTML = `<video src="${WB.escapeHtml(parsed.src)}" controls autoplay playsinline></video>`;
    }
  }

  function onCinemaSync(payload) {
    if (!payload || !payload.url) return;
    currentCinemaUrl = payload.url;
    WB.showToast(`${payload.by || 'Teman'} mengganti film Bioskop!`, 'info');
    if (cinemaOverlayActive) renderCinemaEmbed(currentCinemaUrl);
  }

  // --- HOTBAR (5 SLOTS + STACKING) & LEMARI ---
  function renderHotbar() {
    const box = document.getElementById('hotbar-slots');
    if (!box || !me) return;
    const inv = me.inventory || [];
    let html = '';
    for (let i = 0; i < 5; i++) {
      const slot = inv[i];
      const item = slot ? WB.ITEMS[slot.id] : null;
      const sel = i === player.selectedSlot ? 'selected' : '';
      if (item) {
        html += `
          <button type="button" class="hotbar-slot ${sel}" data-slot="${i}" title="${WB.escapeHtml(item.name)}">
            <span class="slot-num">${i + 1}</span>
            <span class="slot-swatch" style="background:${item.color}; border-color:${item.accent}"></span>
            <span class="slot-name">${WB.escapeHtml(item.short)}</span>
            <span class="slot-qty">×${slot.qty}</span>
          </button>`;
      } else {
        html += `
          <button type="button" class="hotbar-slot empty ${sel}" data-slot="${i}">
            <span class="slot-num">${i + 1}</span>
          </button>`;
      }
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-slot]').forEach((b) => {
      b.addEventListener('click', () => {
        player.selectedSlot = Number(b.dataset.slot);
        const s = (me.inventory || [])[player.selectedSlot];
        player.heldItem = s ? s.id : null;
        if (player.avatar) player.avatar.setHeldItem(player.heldItem);
        renderHotbar();
        WBAudio.playClick();
      });
    });

    const useBtn = document.getElementById('btn-use-item');
    const curSlot = inv[player.selectedSlot];
    if (useBtn) useBtn.classList.toggle('hidden', !curSlot);
  }

  function addItemToInventory(itemId, qty = 1) {
    const item = WB.ITEMS[itemId];
    if (!item || !me) return false;
    me.inventory = Array.isArray(me.inventory) ? me.inventory : [];
    const existing = me.inventory.find((s) => s.id === itemId && s.qty < (item.maxStack || 9));
    if (existing) {
      existing.qty += qty;
      WBAuth.savePlayerPatch({ inventory: me.inventory });
      renderHotbar();
      return true;
    }
    if (me.inventory.length < 5) {
      me.inventory.push({ id: itemId, qty });
      WBAuth.savePlayerPatch({ inventory: me.inventory });
      renderHotbar();
      return true;
    }
    // Hotbar FULL (5 slots occupied) → offer quick Use or Store in Lemari!
    pendingBuyItem = { id: itemId, qty };
    openHotbarFullModal(item);
    return false;
  }

  function useSelectedItem() {
    if (!me || !me.inventory) return;
    const slot = me.inventory[player.selectedSlot];
    if (!slot) return;
    const item = WB.ITEMS[slot.id];
    if (!item) return;

    if (item.fuel) {
      const targetV = player.activeVehicle || vehicles[0];
      if (!targetV || Math.hypot(targetV.x - player.x, targetV.z - player.z) > 8) {
        WB.showToast('Dekati kendaraanmu untuk menuang Jeriken!', 'error');
        return;
      }
      targetV.fuel = Math.min(targetV.spec.fuelCap, targetV.fuel + item.fuel);
      WB.showToast(`Menuang ${item.name} (+${item.fuel}% bensin)!`, 'success');
    } else if (item.id === 'tiket_bioskop') {
      WB.showToast('Pergi ke Bioskop Lt. 2 Mall untuk duduk & nobar!', 'info');
      return;
    } else {
      player.stamina = Math.min(100, player.stamina + (item.stamina || 0));
      player.breath = Math.min(100, player.breath + (item.breath || 0));
      WB.showToast(`Memakai ${item.name} (+${item.stamina} Stamina)`, 'success');
    }
    WBAudio.playClick();
    slot.qty -= 1;
    if (slot.qty <= 0) {
      me.inventory.splice(player.selectedSlot, 1);
      player.heldItem = null;
      if (player.avatar) player.avatar.setHeldItem(null);
    }
    WBAuth.savePlayerPatch({ inventory: me.inventory });
    renderHotbar();
  }

  function spendMoney(amount) {
    if (!me) return false;
    me.uang = Math.max(0, (Number(me.uang) || 0) - amount);
    WBAuth.savePlayerPatch({ uang: me.uang });
    updateHUD();
    return true;
  }

  function addMoney(amount) {
    if (!me) return;
    me.uang = (Number(me.uang) || 0) + amount;
    WBAuth.savePlayerPatch({ uang: me.uang });
    updateHUD();
  }

  // --- BUBBLE CHAT 3D ---
  function addBubbleChat(target, sender, text, borderColor) {
    const sprite = WBTextures.createBubbleChatSprite(sender, text, borderColor);
    const list = target.bubbles || (target.bubbles = []);
    // Keep max 2 stacked bubbles!
    while (list.length >= 2) {
      const old = list.shift();
      scene.remove(old.sprite);
    }
    scene.add(sprite);
    list.push({ sprite, age: 0, maxAge: 5.5 });
    WBAudio.playChatPop();
  }

  function updateBubblesFor(target, anchorX, anchorY, anchorZ, dt) {
    if (!target.bubbles || !target.bubbles.length) return;
    for (let i = target.bubbles.length - 1; i >= 0; i--) {
      const b = target.bubbles[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        scene.remove(b.sprite);
        target.bubbles.splice(i, 1);
        continue;
      }
      const stackIdx = target.bubbles.length - 1 - i;
      const bounce = b.age < 0.22 ? 0.6 + Math.sin((b.age / 0.22) * Math.PI * 0.72) * 0.55 : 1.0;
      const fade = b.age > b.maxAge - 0.9 ? Math.max(0, (b.maxAge - b.age) / 0.9) : 1.0;
      b.sprite.position.set(anchorX, anchorY + 3.25 + stackIdx * 1.45, anchorZ);
      b.sprite.scale.set(3.9 * bounce, 1.68 * bounce, 1);
      b.sprite.material.opacity = fade;
    }
  }

  function sendLocalChat(text) {
    const msg = String(text || '').trim().slice(0, 90);
    if (!msg || !me) return;
    addBubbleChat(player, me.nama, msg, me.warna_jaket || '#0ea5e9');
    WBNetwork.sendChat({
      userId: me.id,
      sender: me.nama,
      text: msg,
      color: me.warna_jaket || '#0ea5e9'
    });
  }

  function onRemoteChat(payload) {
    const rp = remotePlayers.get(payload.userId);
    if (rp) {
      addBubbleChat(rp, payload.sender || 'Warga', payload.text, payload.color || '#0ea5e9');
    } else {
      WB.showToast(`${payload.sender}: ${payload.text}`, 'info');
    }
  }

  function onRemoteEmote(payload) {
    const rp = remotePlayers.get(payload.userId);
    if (rp) {
      rp.emote = payload.emote;
      rp.emoteTimer = 4.5;
    }
  }

  // --- REMOTE PLAYERS SYNC ---
  function onRemoteState(st) {
    if (!st || !st.id || (me && st.id === me.id)) return;
    let rp = remotePlayers.get(st.id);
    if (!rp) {
      const av = WBAuth.createAvatar3D(st);
      const tag = WBTextures.createNameTagSprite(st.nama, st.warna_jaket || '#0ea5e9');
      scene.add(av.root);
      scene.add(tag);
      rp = {
        id: st.id,
        avatar: av,
        nameTag: tag,
        vehicleMesh: null,
        vehicleType: null,
        x: st.x, y: st.y, z: st.z, yaw: st.yaw,
        state: st,
        bubbles: [],
        emote: null, emoteTimer: 0
      };
      remotePlayers.set(st.id, rp);
    }
    rp.state = st;
    rp.avatar.applyColors({
      skin: st.skin,
      hairStyle: st.hairStyle,
      hairColor: st.hairColor,
      warna_jaket: st.warna_jaket,
      warna_celana: st.warna_celana,
      warna_helm: st.warna_helm,
      showHelmet: (st.mode === 'drive' || st.mode === 'passenger') && WB.VEHICLES[st.vehicleType]?.type === 'bike'
    });
    if (st.heldItem !== rp.lastHeld) {
      rp.lastHeld = st.heldItem;
      rp.avatar.setHeldItem(st.heldItem);
    }
    // Sync remote vehicle mesh if driving
    if (st.mode === 'drive' && st.vehicleType) {
      if (!rp.vehicleMesh || rp.vehicleType !== st.vehicleType) {
        if (rp.vehicleMesh) scene.remove(rp.vehicleMesh.root);
        rp.vehicleMesh = createVehicleMesh(st.vehicleType, st.warna_kendaraan || '#0ea5e9');
        rp.vehicleType = st.vehicleType;
        scene.add(rp.vehicleMesh.root);
      }
      rp.vehicleMesh.root.visible = true;
      rp.vehicleMesh.setColor(st.warna_kendaraan || '#0ea5e9');
    } else if (rp.vehicleMesh) {
      rp.vehicleMesh.root.visible = false;
    }
  }

  function removeRemotePlayer(id) {
    const rp = remotePlayers.get(id);
    if (!rp) return;
    scene.remove(rp.avatar.root);
    scene.remove(rp.nameTag);
    if (rp.vehicleMesh) scene.remove(rp.vehicleMesh.root);
    (rp.bubbles || []).forEach((b) => scene.remove(b.sprite));
    remotePlayers.delete(id);
  }

  function updateRemotePlayers(dt, elapsed) {
    remotePlayers.forEach((rp) => {
      const st = rp.state;
      if (!st) return;
      const k = Math.min(1, dt * 10);
      rp.x += (st.x - rp.x) * k;
      rp.y += (st.y - rp.y) * k;
      rp.z += (st.z - rp.z) * k;
      rp.yaw += angleDiff(rp.yaw, st.yaw || 0) * k;

      rp.avatar.root.position.set(rp.x, rp.y, rp.z);
      rp.avatar.root.rotation.y = rp.yaw;
      if (rp.emoteTimer > 0) {
        rp.emoteTimer -= dt;
        if (rp.emoteTimer <= 0) rp.emote = null;
      }
      rp.avatar.animate(elapsed, st.mode || 'idle', rp.emote || st.emote);
      rp.nameTag.position.set(rp.x, rp.y + 2.65, rp.z);
      if (rp.vehicleMesh && rp.vehicleMesh.root.visible) {
        rp.vehicleMesh.root.position.set(rp.x, 0, rp.z);
        rp.vehicleMesh.root.rotation.y = rp.yaw;
      }
      updateBubblesFor(rp, rp.x, rp.y, rp.z, dt);
    });
  }

  function onWorldSync(payload) {
    if (!payload) return;
    if (typeof payload.timeOfDay === 'number') timeOfDay = payload.timeOfDay;
    if (payload.weather) weather = payload.weather;
    if (typeof payload.trafficPhase === 'number') trafficPhase = payload.trafficPhase;
  }

  // --- OJOL, TRANSFER & BALAPAN 1v1 ---
  function toggleOjol() {
    ojol.active = !ojol.active;
    if (ojol.active) {
      assignNewOjolOrder();
    } else {
      clearOjolBeam();
      ojol.phase = 'idle';
      WB.showToast('Aplikasi Ojol dimatikan.', 'info');
    }
    renderPhoneApp('ojol');
  }

  function clearOjolBeam() {
    if (ojol.beam) { scene.remove(ojol.beam); ojol.beam = null; }
  }

  function makeBeam(x, z, color) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.2, 52, 16, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
    );
    m.position.set(x, 26, z);
    scene.add(m);
    return m;
  }

  function assignNewOjolOrder() {
    clearOjolBeam();
    const a = Math.floor(Math.random() * WB.OJOL_SPOTS.length);
    let b = Math.floor(Math.random() * WB.OJOL_SPOTS.length);
    if (b === a) b = (a + 3) % WB.OJOL_SPOTS.length;
    ojol.pickup = WB.OJOL_SPOTS[a];
    ojol.dropoff = WB.OJOL_SPOTS[b];
    const dist = Math.hypot(ojol.dropoff.x - ojol.pickup.x, ojol.dropoff.z - ojol.pickup.z);
    ojol.fare = Math.round(12000 + dist * 95);
    ojol.phase = 'pickup';
    ojol.beam = makeBeam(ojol.pickup.x, ojol.pickup.z, '#22c55e');
    WB.showToast(`Orderan baru! Jemput di ${ojol.pickup.name} (${WB.formatRp(ojol.fare)})`, 'success', 4000);
  }

  function updateOjol() {
    if (!ojol.active) return;
    if (ojol.phase === 'pickup' && Math.hypot(player.x - ojol.pickup.x, player.z - ojol.pickup.z) < 7.5) {
      clearOjolBeam();
      ojol.phase = 'dropoff';
      ojol.beam = makeBeam(ojol.dropoff.x, ojol.dropoff.z, '#f59e0b');
      WBAudio.playBeep(true);
      WB.showToast(`Penumpang naik! Antar ke ${ojol.dropoff.name}`, 'info', 3500);
    } else if (ojol.phase === 'dropoff' && Math.hypot(player.x - ojol.dropoff.x, player.z - ojol.dropoff.z) < 8.5) {
      clearOjolBeam();
      const tip = Math.floor(Math.random() * 8000);
      addMoney(ojol.fare + tip);
      me.total_order = (Number(me.total_order) || 0) + 1;
      WBAuth.savePlayerPatch({ total_order: me.total_order });
      WBAudio.playCash();
      WB.showToast(`Order selesai! +${WB.formatRp(ojol.fare)} (Tip ${WB.formatRp(tip)})`, 'success', 4200);
      setTimeout(() => { if (ojol.active) assignNewOjolOrder(); }, 2500);
      ojol.phase = 'waiting';
    }
  }

  function onMoneyTransfer(payload) {
    if (!payload || !me || payload.toId !== me.id) return;
    addMoney(Number(payload.amount) || 0);
    WBAudio.playCash();
    WB.showToast(`Menerima transfer ${WB.formatRp(payload.amount)} dari ${payload.fromName}!`, 'success', 4500);
  }

  function onRaceEvent(payload) {
    if (!payload || !me) return;
    if (payload.type === 'invite' && payload.toId === me.id) {
      race.pendingInvite = payload;
      WB.showToast(`${payload.fromName} menantang Balapan 1v1! Taruhan ${WB.formatRp(payload.wager)}. Buka HP > Balapan.`, 'info', 6000);
      if (activePhoneApp === 'race') renderPhoneApp('race');
    } else if (payload.type === 'start' && (payload.aId === me.id || payload.bId === me.id)) {
      startRaceRun(payload.wager, payload.aId === me.id ? payload.bName : payload.aName);
    } else if (payload.type === 'finish' && race.active && payload.raceId === race.raceId && payload.winnerId !== me.id) {
      endRaceRun(false, payload.winnerName);
    }
  }

  function startRaceRun(wager, opponentName) {
    race.active = true;
    race.wager = wager;
    race.opponentName = opponentName;
    race.startedAt = performance.now();
    if (race.finishBeam) scene.remove(race.finishBeam);
    race.finishBeam = makeBeam(L.raceFinish.x, L.raceFinish.z, '#ef4444');
    // Teleport players to Jalan Lingkar Start Line!
    const veh = player.activeVehicle || spawnPlayerVehicle(me.kendaraan_aktif || 'matic', me.warna_kendaraan, L.raceStart.x, L.raceStart.z, 0);
    veh.x = L.raceStart.x + 2.2;
    veh.z = L.raceStart.z;
    veh.yaw = 0; // face +Z straight down coastal road toward z=+156
    veh.speed = 0;
    veh.fuel = veh.spec.fuelCap;
    player.activeVehicle = veh;
    closeModal();
    WBAudio.playBeep(true);
    WB.showToast(`BALAPAN 1v1 DIMULAI! Tancap gas lurus ke garis FINIS!`, 'success', 4000);
  }

  function endRaceRun(won, winnerName) {
    race.active = false;
    if (race.finishBeam) { scene.remove(race.finishBeam); race.finishBeam = null; }
    if (won) {
      addMoney(race.wager);
      WBAudio.playCash();
      WB.showToast(`JUARA! Kamu mengalahkan ${race.opponentName} (+${WB.formatRp(race.wager)})`, 'success', 5500);
    } else {
      spendMoney(race.wager);
      WB.showToast(`${winnerName} menang duluan! (-${WB.formatRp(race.wager)})`, 'error', 4500);
    }
  }

  function updateRace() {
    if (!race.active) return;
    if (Math.hypot(player.x - L.raceFinish.x, player.z - L.raceFinish.z) < 9.5) {
      WBNetwork.sendRaceEvent({
        type: 'finish', raceId: race.raceId, winnerId: me.id, winnerName: me.nama
      });
      endRaceRun(true, me.nama);
    }
  }

  // --- MODALS & UI HANDLERS ---
  function openModal(title, bodyHtml) {
    const ov = document.getElementById('modal-overlay');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    ov.classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-overlay')?.classList.add('hidden');
  }

  function openShopModal(shopKey) {
    const items = Object.values(WB.ITEMS).filter((it) => it.shop === shopKey);
    const title = shopKey === 'minimarket' ? 'Minimarket Warga Fresh'
      : shopKey === 'foodcourt' ? 'Warkop & Food Court' : 'Loket Bioskop Lt. 2';
    const html = `
      <div class="shop-grid">
        ${items.map((it) => `
          <div class="shop-card">
            <div class="shop-swatch" style="background:${it.color}; border-color:${it.accent}"></div>
            <div class="shop-info">
              <div class="shop-name">${WB.escapeHtml(it.name)}</div>
              <div class="shop-desc">${WB.escapeHtml(it.desc)}</div>
              <div class="shop-price">${WB.formatRp(it.price)}</div>
            </div>
            <button type="button" class="btn-sm btn-primary" data-buy="${it.id}">Beli</button>
          </div>
        `).join('')}
      </div>`;
    openModal(title, html);
    document.querySelectorAll('[data-buy]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = WB.ITEMS[b.dataset.buy];
        if (!item) return;
        if (me.uang < item.price) { WB.showToast('Saldo tidak cukup!', 'error'); return; }
        const ok = addItemToInventory(item.id, 1);
        if (ok) {
          spendMoney(item.price);
          WBAudio.playCash();
          WB.showToast(`Membeli ${item.name}!`, 'success');
        }
      });
    });
  }

  function openHotbarFullModal(item) {
    const html = `
      <p class="modal-note">Hotbar 5 slot penuh! Mau diapakan <strong>${WB.escapeHtml(item.name)}</strong>?</p>
      <div class="btn-row">
        <button type="button" class="btn-primary" id="btn-full-store">Simpan ke Lemari Rumah</button>
        <button type="button" class="btn-amber" id="btn-full-use">Pakai Slot 1 & Masuk</button>
      </div>`;
    openModal('Hotbar Penuh!', html);
    document.getElementById('btn-full-store').onclick = () => {
      if (me.uang >= item.price) {
        spendMoney(item.price);
        const closet = WB.loadJSON(WB.STORAGE_KEYS.CLOSET, []);
        const ex = closet.find((c) => c.id === item.id);
        if (ex) ex.qty += 1; else closet.push({ id: item.id, qty: 1 });
        WB.saveJSON(WB.STORAGE_KEYS.CLOSET, closet);
        WBAudio.playCash();
        WB.showToast(`${item.name} disimpan ke Lemari Rumah Bersama.`, 'success');
      }
      pendingBuyItem = null;
      closeModal();
    };
    document.getElementById('btn-full-use').onclick = () => {
      player.selectedSlot = 0;
      useSelectedItem();
      if (pendingBuyItem && me.uang >= item.price) {
        spendMoney(item.price);
        addItemToInventory(item.id, 1);
      }
      pendingBuyItem = null;
      closeModal();
    };
  }

  function openLemariModal() {
    const closet = WB.loadJSON(WB.STORAGE_KEYS.CLOSET, []);
    const closetHtml = closet.length ? closet.map((c, idx) => {
      const it = WB.ITEMS[c.id];
      return `<div class="shop-card"><div class="shop-swatch" style="background:${it?.color || '#64748b'}"></div>
        <div class="shop-info"><div class="shop-name">${WB.escapeHtml(it?.name || c.id)} ×${c.qty}</div></div>
        <button type="button" class="btn-sm btn-primary" data-take="${idx}">Ambil</button></div>`;
    }).join('') : `<div class="empty-state">Lemari kosong. Simpan barang saat Hotbar penuh.</div>`;

    const invHtml = (me.inventory || []).map((s, idx) => {
      const it = WB.ITEMS[s.id];
      return `<button type="button" class="chip-btn" data-stash="${idx}">Simpan ${WB.escapeHtml(it?.short || s.id)} ×${s.qty}</button>`;
    }).join('');

    openModal('Lemari Penyimpanan & Outfit', `
      <h4 class="sub-head">Barang di Lemari</h4>
      <div class="shop-grid">${closetHtml}</div>
      <h4 class="sub-head" style="margin-top:14px">Simpan dari Hotbar</h4>
      <div class="chip-row">${invHtml || '<span class="muted">Hotbar kosong</span>'}</div>
      <div style="margin-top:14px"><button type="button" class="btn-amber" id="btn-lemari-outfit">Ganti Warna Outfit</button></div>
    `);
    document.querySelectorAll('[data-take]').forEach((b) => {
      b.onclick = () => {
        const list = WB.loadJSON(WB.STORAGE_KEYS.CLOSET, []);
        const idx = Number(b.dataset.take);
        const picked = list[idx];
        if (!picked) return;
        if (addItemToInventory(picked.id, 1)) {
          picked.qty -= 1;
          if (picked.qty <= 0) list.splice(idx, 1);
          WB.saveJSON(WB.STORAGE_KEYS.CLOSET, list);
          openLemariModal();
        }
      };
    });
    document.querySelectorAll('[data-stash]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.stash);
        const slot = me.inventory[idx];
        if (!slot) return;
        const list = WB.loadJSON(WB.STORAGE_KEYS.CLOSET, []);
        const ex = list.find((c) => c.id === slot.id);
        if (ex) ex.qty += slot.qty; else list.push({ id: slot.id, qty: slot.qty });
        WB.saveJSON(WB.STORAGE_KEYS.CLOSET, list);
        me.inventory.splice(idx, 1);
        WBAuth.savePlayerPatch({ inventory: me.inventory });
        renderHotbar();
        openLemariModal();
      };
    });
    document.getElementById('btn-lemari-outfit').onclick = openOutfitModal;
  }

  function openOutfitModal() {
    const ext = WB.getAvatarExt();
    const swatchHtml = (key, colors, cur) =>
      colors.map((c) => `<button type="button" class="swatch-btn ${c.toLowerCase() === (cur || '').toLowerCase() ? 'active' : ''}" style="background:${c}" data-okey="${key}" data-ocol="${c}"></button>`).join('');
    openModal('Toko Outfit & Gaya', `
      <div class="outfit-editor">
        <label>Warna Jaket</label><div class="swatch-row">${swatchHtml('warna_jaket', WB.PALETTES.jacket, me.warna_jaket)}</div>
        <label>Warna Celana</label><div class="swatch-row">${swatchHtml('warna_celana', WB.PALETTES.pants, me.warna_celana)}</div>
        <label>Warna Helm</label><div class="swatch-row">${swatchHtml('warna_helm', WB.PALETTES.helmet, me.warna_helm)}</div>
        <label>Warna Rambut</label><div class="swatch-row">${swatchHtml('hairColor', WB.PALETTES.hair, ext.hairColor)}</div>
        <label>Gaya Rambut</label><div class="chip-row">${WB.HAIR_STYLES.map((h) => `<button type="button" class="chip-btn ${ext.hairStyle === h.id ? 'active' : ''}" data-hstyle="${h.id}">${h.label}</button>`).join('')}</div>
      </div>`);
    document.querySelectorAll('[data-okey]').forEach((b) => {
      b.onclick = () => {
        const key = b.dataset.okey, col = b.dataset.ocol;
        if (key === 'hairColor') WB.saveAvatarExt({ hairColor: col });
        else WBAuth.savePlayerPatch({ [key]: col });
        player.avatar.applyColors({ [key]: col });
        if (global.WBRoom) global.WBRoom.syncOwnPresence();
        openOutfitModal();
      };
    });
    document.querySelectorAll('[data-hstyle]').forEach((b) => {
      b.onclick = () => {
        const st = b.dataset.hstyle;
        WB.saveAvatarExt({ hairStyle: st });
        player.avatar.applyColors({ hairStyle: st });
        if (global.WBRoom) global.WBRoom.syncOwnPresence();
        openOutfitModal();
      };
    });
  }

  function openDealerModal() {
    const owned = me.kendaraan_dimiliki || ['matic'];
    const html = `<div class="shop-grid">${Object.values(WB.VEHICLES).map((v) => {
      const has = owned.includes(v.id);
      return `<div class="shop-card">
        <div class="shop-swatch" style="background:${v.defaultColor}"></div>
        <div class="shop-info">
          <div class="shop-name">${WB.escapeHtml(v.name)}</div>
          <div class="shop-desc">${WB.escapeHtml(v.desc)}</div>
          <div class="shop-price">${has ? 'Dimiliki' : WB.formatRp(v.price)}</div>
        </div>
        <button type="button" class="btn-sm ${has ? 'btn-amber' : 'btn-primary'}" data-veh="${v.id}">${has ? 'Pakai' : 'Beli'}</button>
      </div>`;
    }).join('')}</div>`;
    openModal('Dealer Kendaraan Kota Bebas', html);
    document.querySelectorAll('[data-veh]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.veh;
        const spec = WB.VEHICLES[id];
        if (!spec) return;
        const ownedList = me.kendaraan_dimiliki || ['matic'];
        if (!ownedList.includes(id)) {
          if (me.uang < spec.price) { WB.showToast('Uang belum cukup!', 'error'); return; }
          spendMoney(spec.price);
          ownedList.push(id);
          WBAuth.savePlayerPatch({ kendaraan_dimiliki: ownedList, kendaraan_aktif: id, warna_kendaraan: spec.defaultColor });
          WBAudio.playCash();
          WB.showToast(`Selamat! Kamu beli ${spec.name}!`, 'success');
        } else {
          WBAuth.savePlayerPatch({ kendaraan_aktif: id });
        }
        spawnPlayerVehicle(id, me.warna_kendaraan || spec.defaultColor, L.dealer.x, L.dealer.z + 11, 0);
        closeModal();
      };
    });
  }

  function openBengkelModal() {
    const html = `
      <p class="modal-note">Pilih warna cat baru kendaraanmu (Rp 10.000) atau servis & isi bensin penuh (Rp 15.000):</p>
      <div class="swatch-row">${WB.PALETTES.vehicle.map((c) => `<button type="button" class="swatch-btn" style="background:${c}" data-vcol="${c}"></button>`).join('')}</div>
      <div class="btn-row" style="margin-top:16px">
        <button type="button" class="btn-primary" id="btn-bengkel-refuel">Servis & Full Bensin (Rp 15.000)</button>
      </div>`;
    openModal('Bengkel Cat & Servis', html);
    document.querySelectorAll('[data-vcol]').forEach((b) => {
      b.onclick = () => {
        if (me.uang < 10000) { WB.showToast('Saldo kurang!', 'error'); return; }
        spendMoney(10000);
        const col = b.dataset.vcol;
        WBAuth.savePlayerPatch({ warna_kendaraan: col });
        if (vehicles[0]) vehicles[0].mesh.setColor(col);
        WBAudio.playCash();
        WB.showToast('Cat kendaraan selesai!', 'success');
        closeModal();
      };
    });
    document.getElementById('btn-bengkel-refuel').onclick = refuelAtSPBU;
  }

  function refuelAtSPBU() {
    const v = player.activeVehicle || vehicles[0];
    if (!v) return;
    if (me.uang < 15000) { WB.showToast('Saldo kurang untuk isi bensin!', 'error'); return; }
    spendMoney(15000);
    v.fuel = v.spec.fuelCap;
    WBAudio.playCash();
    WB.showToast(`Tangki ${v.spec.name} terisi penuh!`, 'success');
    closeModal();
  }

  // --- HP IN-GAME (5 APPS) ---
  function togglePhone() {
    const el = document.getElementById('phone-overlay');
    if (!el) return;
    const willOpen = el.classList.contains('hidden');
    el.classList.toggle('hidden', !willOpen);
    WBAudio.playClick();
    if (willOpen) renderPhoneApp(activePhoneApp);
    else if (mapCanvasRAF) { cancelAnimationFrame(mapCanvasRAF); mapCanvasRAF = 0; }
  }

  function renderPhoneApp(app) {
    activePhoneApp = app;
    document.querySelectorAll('.phone-tab').forEach((t) => t.classList.toggle('active', t.dataset.app === app));
    const body = document.getElementById('phone-app-body');
    if (!body) return;
    if (mapCanvasRAF) { cancelAnimationFrame(mapCanvasRAF); mapCanvasRAF = 0; }

    if (app === 'ojol') {
      body.innerHTML = `
        <div class="app-card">
          <h4>Aplikasi Ojol Warga</h4>
          <p class="muted">Total Order Selesai: <strong>${me.total_order || 0}</strong></p>
          <p>${ojol.active ? (ojol.phase === 'pickup' ? `Jemput: <strong>${ojol.pickup.name}</strong>` : ojol.phase === 'dropoff' ? `Antar ke: <strong>${ojol.dropoff.name}</strong>` : 'Mencari order...') : 'Status: Nonaktif (OFF)'}</p>
          <button type="button" class="${ojol.active ? 'btn-danger' : 'btn-primary'}" id="btn-ojol-toggle">${ojol.active ? 'MATIKAN OJOL (OFF)' : 'MULAI NARIK (ON)'}</button>
        </div>`;
      document.getElementById('btn-ojol-toggle').onclick = toggleOjol;
    } else if (app === 'map') {
      body.innerHTML = `<canvas id="city-map-canvas" width="380" height="270"></canvas><div class="map-legend">Titik biru = Kamu · Kuning = Teman · Hijau/Oranye = Ojol</div>`;
      const drawMap = () => {
        const cv = document.getElementById('city-map-canvas');
        if (!cv) return;
        const ctx = cv.getContext('2d');
        const toMX = (wx) => ((wx + 310) / 540) * cv.width;
        const toMZ = (wz) => ((wz + 225) / 450) * cv.height;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, cv.width, cv.height);
        // Ocean strip
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, toMX(-238), cv.height);
        // Grid lines
        ctx.strokeStyle = 'rgba(148,163,184,0.28)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= G.COUNT; i++) {
          const rx = -G.HALF + i * G.CELL;
          ctx.beginPath(); ctx.moveTo(toMX(rx), toMZ(-G.HALF)); ctx.lineTo(toMX(rx), toMZ(G.HALF)); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(toMX(-G.HALF), toMZ(rx)); ctx.lineTo(toMX(G.HALF), toMZ(rx)); ctx.stroke();
        }
        // Landmarks
        Object.values(L).forEach((lm) => {
          if (!lm.short) return;
          ctx.fillStyle = lm.color;
          ctx.beginPath(); ctx.arc(toMX(lm.x), toMZ(lm.z), 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(lm.short, toMX(lm.x) + 6, toMZ(lm.z) + 3);
        });
        // Ojol waypoint
        if (ojol.active && (ojol.phase === 'pickup' || ojol.phase === 'dropoff')) {
          const target = ojol.phase === 'pickup' ? ojol.pickup : ojol.dropoff;
          ctx.strokeStyle = ojol.phase === 'pickup' ? '#22c55e' : '#f59e0b';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(toMX(player.x), toMZ(player.z)); ctx.lineTo(toMX(target.x), toMZ(target.z)); ctx.stroke();
        }
        // Friends
        remotePlayers.forEach((rp) => {
          ctx.fillStyle = '#facc15';
          ctx.beginPath(); ctx.arc(toMX(rp.x), toMZ(rp.z), 4, 0, Math.PI * 2); ctx.fill();
        });
        // Self marker
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(toMX(player.x), toMZ(player.z), 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
        mapCanvasRAF = requestAnimationFrame(drawMap);
      };
      drawMap();
    } else if (app === 'garage') {
      const owned = me.kendaraan_dimiliki || ['matic'];
      body.innerHTML = `<div class="app-list">${owned.map((id) => {
        const sp = WB.VEHICLES[id];
        return `<div class="app-row"><div><strong>${WB.escapeHtml(sp?.name || id)}</strong></div>
          <button type="button" class="btn-sm btn-primary" data-summon="${id}">Panggil</button></div>`;
      }).join('')}</div>`;
      body.querySelectorAll('[data-summon]').forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.summon;
          if (player.activeVehicle) exitVehicle();
          WBAuth.savePlayerPatch({ kendaraan_aktif: id });
          spawnPlayerVehicle(id, me.warna_kendaraan, player.x + 3.2, player.z + 2.5, player.yaw);
          WB.showToast(`${WB.VEHICLES[id].name} dipanggil ke dekatmu!`, 'success');
          togglePhone();
        };
      });
    } else if (app === 'wallet') {
      const others = (global.WBRoom?.getMembers() || []).filter((m) => m.id !== me.id);
      body.innerHTML = `
        <div class="app-card">
          <h4>Dompet Warga</h4>
          <div class="wallet-balance">${WB.formatRp(me.uang)}</div>
          <label class="field-lbl">Transfer ke Teman</label>
          <select id="tx-target" class="input-field">
            ${others.length ? others.map((o) => `<option value="${o.id}">${WB.escapeHtml(o.nama)}</option>`).join('') : '<option value="">Belum ada teman di room</option>'}
          </select>
          <input id="tx-amount" type="number" class="input-field" placeholder="Nominal (mis. 10000)" min="1000" step="1000" value="10000">
          <button type="button" class="btn-primary" id="btn-tx-send" ${others.length ? '' : 'disabled'}>Kirim Uang</button>
        </div>`;
      document.getElementById('btn-tx-send').onclick = async () => {
        const toId = document.getElementById('tx-target').value;
        const amt = Math.floor(Number(document.getElementById('tx-amount').value) || 0);
        if (!toId || amt < 1000 || amt > me.uang) { WB.showToast('Nominal tidak valid / saldo kurang.', 'error'); return; }
        spendMoney(amt);
        WBNetwork.sendMoneyTransfer({ toId, fromName: me.nama, amount: amt });
        WBAudio.playCash();
        WB.showToast(`Transfer ${WB.formatRp(amt)} berhasil dikirim!`, 'success');
        renderPhoneApp('wallet');
      };
    } else if (app === 'race') {
      const others = (global.WBRoom?.getMembers() || []).filter((m) => m.id !== me.id);
      const inv = race.pendingInvite;
      body.innerHTML = `
        <div class="app-card">
          <h4>Balapan 1v1 Jalan Lingkar</h4>
          ${inv ? `<div class="race-invite-box">
            Tantangan dari <strong>${WB.escapeHtml(inv.fromName)}</strong> (${WB.formatRp(inv.wager)})!
            <button type="button" class="btn-primary" id="btn-race-accept">Terima Tantangan!</button>
          </div>` : ''}
          <label class="field-lbl">Tantang Teman</label>
          <select id="race-target" class="input-field">
            ${others.length ? others.map((o) => `<option value="${o.id}">${WB.escapeHtml(o.nama)}</option>`).join('') : '<option value="">Butuh teman di room</option>'}
          </select>
          <input id="race-wager" type="number" class="input-field" value="25000" min="5000" step="5000">
          <button type="button" class="btn-amber" id="btn-race-invite" ${others.length ? '' : 'disabled'}>Kirim Tantangan</button>
        </div>`;
      if (inv) {
        document.getElementById('btn-race-accept').onclick = () => {
          const rid = `r_${Date.now()}`;
          race.raceId = rid;
          WBNetwork.sendRaceEvent({
            type: 'start', raceId: rid, aId: inv.fromId, aName: inv.fromName, bId: me.id, bName: me.nama, wager: inv.wager
          });
          race.pendingInvite = null;
          startRaceRun(inv.wager, inv.fromName);
        };
      }
      document.getElementById('btn-race-invite').onclick = () => {
        const toId = document.getElementById('race-target').value;
        const wager = Math.max(5000, Number(document.getElementById('race-wager').value) || 25000);
        WBNetwork.sendRaceEvent({ type: 'invite', toId, fromId: me.id, fromName: me.nama, wager });
        WB.showToast('Tantangan balapan 1v1 dikirim!', 'success');
      };
    }
  }

  function fadeScreen(htmlMsg, midCallback) {
    const ov = document.getElementById('fade-overlay');
    const txt = document.getElementById('fade-text');
    if (!ov) { if (midCallback) midCallback(); return; }
    txt.innerHTML = htmlMsg;
    ov.classList.remove('hidden');
    requestAnimationFrame(() => ov.classList.add('active'));
    setTimeout(() => {
      if (midCallback) midCallback();
    }, 650);
    setTimeout(() => {
      ov.classList.remove('active');
      setTimeout(() => ov.classList.add('hidden'), 500);
    }, 2200);
  }

  // --- HUD UPDATE ---
  function updateHUD() {
    if (!me) return;
    document.getElementById('hud-name').textContent = me.nama;
    document.getElementById('hud-money').textContent = WB.formatRp(me.uang);
    document.getElementById('hud-room').textContent = room ? room.room_code : '-';
    document.getElementById('hud-stamina').style.width = `${Math.round(player.stamina)}%`;
    const breathWrap = document.getElementById('hud-breath-wrap');
    if (breathWrap) {
      breathWrap.classList.toggle('hidden', player.breath >= 99.5);
      document.getElementById('hud-breath').style.width = `${Math.round(player.breath)}%`;
    }
    const hh = String(Math.floor(timeOfDay)).padStart(2, '0');
    const mm = String(Math.floor((timeOfDay % 1) * 60)).padStart(2, '0');
    document.getElementById('hud-clock').textContent = `${hh}:${mm}`;
    document.getElementById('hud-weather').textContent = weather === 'hujan' ? 'Hujan' : weather === 'mendung' ? 'Mendung' : 'Cerah';

    const starsEl = document.getElementById('hud-wanted');
    if (starsEl) {
      starsEl.textContent = player.wanted > 0 ? '★'.repeat(player.wanted) : '';
      starsEl.classList.toggle('hidden', player.wanted === 0);
    }

    // Vehicle HUD
    const vehHud = document.getElementById('vehicle-hud');
    if (vehHud) {
      const show = !!player.activeVehicle;
      vehHud.classList.toggle('hidden', !show);
      if (show) {
        const kmh = Math.round(Math.abs(player.activeVehicle.speed) * 3.6);
        document.getElementById('veh-speed').textContent = kmh;
        const pct = Math.round((player.activeVehicle.fuel / player.activeVehicle.spec.fuelCap) * 100);
        document.getElementById('veh-fuel').style.width = `${pct}%`;
        document.getElementById('veh-name').textContent = player.activeVehicle.spec.name;
      }
    }

    // Contextual interact button
    activeInteract = findNearestInteraction();
    const intBtn = document.getElementById('btn-interact');
    if (intBtn) {
      intBtn.classList.toggle('hidden', !activeInteract);
      if (activeInteract) {
        document.getElementById('btn-interact-label').textContent = activeInteract.label;
      }
    }
  }

  // --- CONTROLS BINDING ---
  let controlsBound = false;
  function bindControls() {
    if (controlsBound) return;
    controlsBound = true;

    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      keys[e.code] = true;
      if (!running) return;
      if (e.code === 'KeyE' && activeInteract) activeInteract.action();
      if (e.code === 'KeyF') toggleVehicleEntry();
      if (e.code === 'KeyH') WBAudio.playHorn(player.activeVehicle?.mesh.isBike);
      if (e.code === 'KeyM') togglePhone();
      if (e.code === 'KeyC') document.getElementById('chat-drawer')?.classList.toggle('hidden');
      if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < 5) {
          player.selectedSlot = idx;
          const s = (me.inventory || [])[idx];
          player.heldItem = s ? s.id : null;
          if (player.avatar) player.avatar.setHeldItem(player.heldItem);
          renderHotbar();
        }
      }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    // Camera swipe/drag on canvas
    const cv = document.getElementById('game-canvas');
    cv.addEventListener('pointerdown', (e) => {
      WBAudio.unlock();
      camDragging = true;
      camPointerId = e.pointerId;
      camLastX = e.clientX;
      camLastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!camDragging || e.pointerId !== camPointerId) return;
      camYaw -= (e.clientX - camLastX) * 0.007;
      camPitch = Math.max(0.12, Math.min(1.05, camPitch + (e.clientY - camLastY) * 0.005));
      camLastX = e.clientX; camLastY = e.clientY;
    });
    const endCam = (e) => { if (e.pointerId === camPointerId) { camDragging = false; camPointerId = null; } };
    window.addEventListener('pointerup', endCam);
    window.addEventListener('pointercancel', endCam);

    // Virtual Joystick
    const joyBase = document.getElementById('joystick-base');
    const joyKnob = document.getElementById('joystick-knob');
    let joyPid = null;
    if (joyBase && joyKnob) {
      const updateJoy = (cx, cy) => {
        const rect = joyBase.getBoundingClientRect();
        const rx = rect.left + rect.width / 2;
        const ry = rect.top + rect.height / 2;
        const maxR = rect.width * 0.42;
        let dx = cx - rx, dy = cy - ry;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        joyVec.x = dx / maxR;
        joyVec.y = dy / maxR;
      };
      joyBase.addEventListener('pointerdown', (e) => {
        WBAudio.unlock();
        joyPid = e.pointerId;
        joyBase.setPointerCapture(e.pointerId);
        updateJoy(e.clientX, e.clientY);
      });
      joyBase.addEventListener('pointermove', (e) => { if (e.pointerId === joyPid) updateJoy(e.clientX, e.clientY); });
      const resetJoy = (e) => {
        if (e.pointerId !== joyPid) return;
        joyPid = null; joyVec.x = 0; joyVec.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      };
      joyBase.addEventListener('pointerup', resetJoy);
      joyBase.addEventListener('pointercancel', resetJoy);
    }

    // Touch action buttons
    const bindHold = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); WBAudio.unlock(); fn(true); });
      el.addEventListener('pointerup', () => fn(false));
      el.addEventListener('pointercancel', () => fn(false));
      el.addEventListener('pointerleave', () => fn(false));
    };
    bindHold('btn-run', (on) => {
      touchRun = on;
      if (player.activeVehicle) keys['KeyW'] = on;
    });
    bindHold('btn-brake', (on) => { touchBrake = on; });

    document.getElementById('btn-jump-veh')?.addEventListener('click', () => { WBAudio.unlock(); toggleVehicleEntry(); });
    document.getElementById('btn-horn')?.addEventListener('click', () => { WBAudio.unlock(); WBAudio.playHorn(player.activeVehicle?.mesh.isBike); });
    document.getElementById('btn-interact')?.addEventListener('click', () => { if (activeInteract) activeInteract.action(); });
    document.getElementById('btn-use-item')?.addEventListener('click', useSelectedItem);

    // Top bar icons
    document.getElementById('btn-open-phone')?.addEventListener('click', togglePhone);
    document.getElementById('btn-close-phone')?.addEventListener('click', togglePhone);
    document.querySelectorAll('.phone-tab').forEach((t) => t.addEventListener('click', () => renderPhoneApp(t.dataset.app)));
    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    document.getElementById('btn-toggle-mute')?.addEventListener('click', (e) => {
      const muted = WBAudio.toggleMute();
      e.currentTarget.classList.toggle('muted', muted);
      WB.showToast(muted ? 'Suara dimatikan' : 'Suara diaktifkan', 'info', 1400);
    });
    document.getElementById('btn-exit-game')?.addEventListener('click', () => {
      if (global.WBRoom) global.WBRoom.leaveRoom(true);
    });

    // Chat drawer
    document.getElementById('btn-open-chat')?.addEventListener('click', () => {
      document.getElementById('chat-drawer')?.classList.toggle('hidden');
    });
    document.getElementById('btn-close-chat')?.addEventListener('click', () => {
      document.getElementById('chat-drawer')?.classList.add('hidden');
    });
    document.getElementById('btn-send-chat')?.addEventListener('click', () => {
      const inp = document.getElementById('chat-input');
      if (inp && inp.value.trim()) {
        sendLocalChat(inp.value.trim());
        inp.value = '';
        document.getElementById('chat-drawer')?.classList.add('hidden');
      }
    });
    document.getElementById('chat-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') document.getElementById('btn-send-chat')?.click();
    });
    const quickBox = document.getElementById('quick-chats');
    if (quickBox) {
      quickBox.innerHTML = WB.QUICK_CHATS.map((q) => `<button type="button" class="chip-btn">${WB.escapeHtml(q)}</button>`).join('');
      quickBox.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        sendLocalChat(b.textContent);
        document.getElementById('chat-drawer')?.classList.add('hidden');
      }));
    }

    // Emote menu
    document.getElementById('btn-open-emote')?.addEventListener('click', () => {
      document.getElementById('emote-bar')?.classList.toggle('hidden');
    });
    const emoteBox = document.getElementById('emote-bar');
    if (emoteBox) {
      emoteBox.innerHTML = WB.EMOTES.map((em) => `<button type="button" class="chip-btn" data-emote="${em.id}">${em.label}</button>`).join('');
      emoteBox.querySelectorAll('[data-emote]').forEach((b) => b.addEventListener('click', () => {
        const em = b.dataset.emote;
        player.emote = em;
        player.emoteTimer = 4.5;
        WBNetwork.sendEmote({ userId: me.id, emote: em });
        emoteBox.classList.add('hidden');
      }));
    }

    // Bioskop video link controls
    document.getElementById('btn-cinema-set-url')?.addEventListener('click', () => {
      const inp = document.getElementById('cinema-url-input');
      const url = inp ? inp.value.trim() : '';
      if (!WB.parseVideoEmbed(url)) {
        WB.showToast('Masukkan link YouTube atau URL .mp4 yang valid.', 'error');
        return;
      }
      currentCinemaUrl = url;
      renderCinemaEmbed(url);
      WBNetwork.sendCinemaSync({ url, by: me.nama });
      WB.showToast('Film berhasil diganti & disinkron ke seluruh room!', 'success');
    });
    document.getElementById('btn-cinema-close')?.addEventListener('click', standUpCinema);

    window.addEventListener('resize', onResize);
  }

  function onResize() {
    if (!renderer || !camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // --- MAIN START / STOP / LOOP ---
  function initScene() {
    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#7ec8f2');
    scene.fog = new THREE.Fog('#7ec8f2', 85, 360);

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.25, 650);
    clock = new THREE.Clock();

    hemiLight = new THREE.HemisphereLight('#f8fafc', '#334155', 0.85);
    sunLight = new THREE.DirectionalLight('#fff7ed', 1.45);
    sunLight.position.set(140, 110, 60);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 360;
    const d = 120;
    sunLight.shadow.camera.left = -d; sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d; sunLight.shadow.camera.bottom = -d;
    moonLight = new THREE.DirectionalLight('#93c5fd', 0.0);
    moonLight.position.set(-120, 120, -40);
    scene.add(hemiLight, sunLight, moonLight);

    // Visible glowing Sunset Sun & Moon discs
    sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(22, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fde68a' })
    );
    moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(14, 14, 14),
      new THREE.MeshBasicMaterial({ color: '#e2e8f0' })
    );
    scene.add(sunDisc, moonDisc);

    buildCityWorld();
    buildRainSystem();
    spawnNPCTraffic();
    spawnPoliceUnits();
  }

  function start(userObj, roomObj, hostFlag) {
    me = userObj;
    room = roomObj;
    isHost = !!hostFlag;
    if (!renderer) initScene();
    bindControls();

    // Create / refresh local avatar
    if (player.avatar) scene.remove(player.avatar.root);
    const ext = WB.getAvatarExt();
    player.avatar = WBAuth.createAvatar3D(Object.assign({}, me, ext));
    scene.add(player.avatar.root);

    // Spawn at Rumah Bersama with starter Motor Matic parked right outside!
    player.x = L.rumah.spawnX;
    player.z = L.rumah.spawnZ;
    player.y = 0;
    player.yaw = Math.PI / 2;
    player.stamina = 100;
    player.breath = 100;
    player.mode = 'idle';
    player.activeVehicle = null;
    player.passengerOf = null;
    spawnPlayerVehicle(me.kendaraan_aktif || 'matic', me.warna_kendaraan, L.rumah.spawnX + 4.5, L.rumah.spawnZ - 3.5, Math.PI / 2);

    renderHotbar();
    updateHUD();
    running = true;
    clock.start();
    if (rafId) cancelAnimationFrame(rafId);
    loop();

    WB.showToast(`Selamat datang di Kota Bebas, ${me.nama}!`, 'success', 3500);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    closeCinemaOverlay();
    closeModal();
    remotePlayers.forEach((_, id) => removeRemotePlayer(id));
  }

  function loop() {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.elapsedTime;
    isHost = global.WBRoom ? global.WBRoom.isHost() : true;

    updateSkyAndWeather(dt);
    updateTrafficLights(dt);
    updateNPCCars(dt);
    const policeDist = updatePolice(dt, elapsed);
    updatePlayer(dt, elapsed);
    updateRemotePlayers(dt, elapsed);
    updateOjol();
    updateRace();
    updateBubblesFor(player, player.x, player.y, player.z, dt);

    // Animate Ferris Wheel, Carousel, Dealer Turntables, Cinema screen & Ocean Waves
    if (ferrisWheelGroup) ferrisWheelGroup.rotation.z += dt * 0.2;
    if (carouselGroup) carouselGroup.rotation.y += dt * 0.7;
    dealerTurntables.forEach((t) => { t.rotation.y += dt * 0.5; });
    if (cinemaScreen && Math.floor(elapsed * 10) !== Math.floor((elapsed - dt) * 10)) {
      cinemaScreen.draw(elapsed);
    }
    if (oceanMesh) {
      const pAttr = oceanMesh.geometry.attributes.position;
      for (let i = 0; i < pAttr.count; i++) {
        const ox = pAttr.getX(i), oy = pAttr.getY(i);
        pAttr.setZ(i, Math.sin(ox * 0.06 + elapsed * 1.4) * 0.24 + Math.cos(oy * 0.05 + elapsed * 1.1) * 0.18);
      }
      pAttr.needsUpdate = true;
    }

    // Update splash particles
    for (let i = splashParticles.length - 1; i >= 0; i--) {
      const sp = splashParticles[i];
      sp.life -= dt;
      if (sp.life <= 0) { scene.remove(sp.mesh); splashParticles.splice(i, 1); continue; }
      sp.vy -= 9.8 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.material.opacity = sp.life / 0.45;
    }

    // Smooth 3rd-person orbit camera
    const targetDist = player.activeVehicle ? 11.2 : player.mode === 'sit' ? 7.5 : 8.6;
    camDist += (targetDist - camDist) * Math.min(1, dt * 6);
    const camX = player.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
    const camY = player.y + 1.9 + Math.sin(camPitch) * camDist;
    const camZ = player.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 10));
    camera.lookAt(player.x, player.y + 1.65, player.z);

    // Web Audio continuous loop
    const cDist = Math.hypot(player.x - L.taman.carouselX, player.z - L.taman.carouselZ);
    WBAudio.updateLoop(dt, {
      driving: !!player.activeVehicle,
      speed: player.activeVehicle ? player.activeVehicle.speed : 0,
      isBike: player.activeVehicle ? player.activeVehicle.mesh.isBike : false,
      isRaining: weather === 'hujan',
      playerX: player.x,
      policeDist,
      wanted: player.wanted,
      carouselDist: cDist
    });

    // Realtime Broadcast ~10Hz
    WBNetwork.tick(
      dt,
      () => {
        const ext = WB.getAvatarExt();
        return {
          id: me.id,
          nama: me.nama,
          x: Number(player.x.toFixed(2)),
          y: Number(player.y.toFixed(2)),
          z: Number(player.z.toFixed(2)),
          yaw: Number(player.yaw.toFixed(3)),
          mode: player.mode,
          emote: player.emote,
          heldItem: player.heldItem,
          vehicleType: player.activeVehicle ? player.activeVehicle.typeId : null,
          warna_jaket: me.warna_jaket,
          warna_celana: me.warna_celana,
          warna_helm: me.warna_helm,
          warna_kendaraan: me.warna_kendaraan,
          skin: ext.skin,
          hairStyle: ext.hairStyle,
          hairColor: ext.hairColor
        };
      },
      () => ({ timeOfDay, weather, trafficPhase })
    );

    updateHUD();
    renderer.render(scene, camera);
  }

  global.WBGame = {
    start,
    stop,
    onRemoteState,
    removeRemotePlayer,
    onRemoteChat,
    onRemoteEmote,
    onWorldSync,
    onSleepVote,
    onCinemaSync,
    onMoneyTransfer,
    onRaceEvent,
    onRosterChange: () => {}
  };
})(window);
