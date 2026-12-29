/* WARGA BEBAS — Room Lobby, Supabase Presence, Host Migration & Late-Join */
(function (global) {
  'use strict';

  let currentRoom = null;
  let channel = null;
  let members = []; // live Presence roster
  let joinedAt = 0;
  let isHost = false;
  let refreshTimer = null;

  function genRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function renderProfileChip(user) {
    const nameEl = document.getElementById('lobby-user-name');
    const pinEl = document.getElementById('lobby-user-pin');
    const moneyEl = document.getElementById('lobby-user-money');
    const dotEl = document.getElementById('lobby-user-dot');
    if (nameEl) nameEl.textContent = user.nama;
    if (pinEl) pinEl.textContent = `PIN ${user.pin}`;
    if (moneyEl) moneyEl.textContent = WB.formatRp(user.uang);
    if (dotEl) dotEl.style.background = user.warna_jaket || '#0ea5e9';
  }

  async function refreshOpenRooms() {
    const listEl = document.getElementById('open-rooms-list');
    if (!listEl || !WB.sb) return;
    try {
      const { data, error } = await WB.sb
        .from('wb_rooms')
        .select('*')
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(18);
      if (error) {
        listEl.innerHTML = `<div class="empty-state">Error: ${WB.escapeHtml(error.message)}</div>`;
        return;
      }
      if (!data || !data.length) {
        listEl.innerHTML = `<div class="empty-state">Belum ada room aktif. Buat room baru dulu!</div>`;
        return;
      }
      listEl.innerHTML = data.map((r) => {
        const playing = r.status === 'playing';
        return `
          <div class="room-list-item">
            <div class="room-item-info">
              <div class="room-item-title">${WB.escapeHtml(r.room_name)}</div>
              <div class="room-item-meta">
                <span class="room-code-pill">${WB.escapeHtml(r.room_code)}</span>
                <span class="room-status-pill ${playing ? 'playing' : 'waiting'}">
                  ${playing ? 'Sedang Main (Late-Join)' : 'Menunggu'}
                </span>
                <span>Maks ${r.max_players || 6}</span>
              </div>
            </div>
            <button type="button" class="btn-sm ${playing ? 'btn-amber' : 'btn-primary'}" data-join-code="${WB.escapeHtml(r.room_code)}">
              ${playing ? 'Susul' : 'Gabung'}
            </button>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-join-code]').forEach((btn) => {
        btn.addEventListener('click', () => {
          WBAudio.playClick();
          joinRoomByCode(btn.dataset.joinCode);
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state">${WB.escapeHtml(err.message)}</div>`;
    }
  }

  function updateHostStatus() {
    if (!currentRoom || !WBAuth.getUser()) return;
    const me = WBAuth.getUser();
    if (!members.length) {
      isHost = currentRoom.host_id === me.id;
      return;
    }
    // Check if current DB host is still present
    const hostStillHere = members.some((m) => m.id === currentRoom.host_id);
    if (!hostStillHere) {
      // Auto host migration: earliest joinedAt takes over
      const sorted = [...members].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      const newHost = sorted[0];
      if (newHost && newHost.id !== currentRoom.host_id) {
        currentRoom.host_id = newHost.id;
        if (newHost.id === me.id) {
          isHost = true;
          WB.showToast('Host keluar. Kamu sekarang jadi Host room!', 'info', 4000);
          if (WB.sb) {
            WB.sb.from('wb_rooms').update({ host_id: me.id }).eq('id', currentRoom.id).then(() => {});
          }
          if (global.WBNetwork) global.WBNetwork.sendHostClaim(me.id);
        }
      }
    }
    isHost = currentRoom.host_id === me.id;
  }

  function renderWaitingMembers() {
    const box = document.getElementById('waiting-members-list');
    const countEl = document.getElementById('waiting-count');
    const startBtn = document.getElementById('btn-start-game');
    const hostHint = document.getElementById('waiting-host-hint');
    if (!box || !currentRoom) return;

    const me = WBAuth.getUser();
    if (countEl) countEl.textContent = `${members.length} / ${currentRoom.max_players || 6} Warga`;

    box.innerHTML = members.map((m) => {
      const mIsHost = m.id === currentRoom.host_id;
      const isMe = me && m.id === me.id;
      return `
        <div class="member-card">
          <div class="member-avatar-dot" style="background:${WB.escapeHtml(m.warna_jaket || '#0ea5e9')}; border-color:${WB.escapeHtml(m.warna_helm || '#f59e0b')}">
            ${WB.escapeHtml((m.nama || 'W').slice(0, 1).toUpperCase())}
          </div>
          <div class="member-meta">
            <div class="member-name">${WB.escapeHtml(m.nama)} ${isMe ? '<span class="me-tag">(Kamu)</span>' : ''}</div>
            <div class="member-sub">${mIsHost ? 'Host Room' : 'Warga'} · ${WB.escapeHtml(WB.VEHICLES[m.kendaraan_aktif]?.name || 'Matic')}</div>
          </div>
          ${isHost && !isMe ? `<button type="button" class="btn-kick" data-kick-id="${WB.escapeHtml(m.id)}">Kick</button>` : ''}
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-kick-id]').forEach((b) => {
      b.addEventListener('click', () => {
        const targetId = b.dataset.kickId;
        if (global.WBNetwork) global.WBNetwork.sendKick(targetId);
        WB.showToast('Permintaan kick dikirim.', 'info');
      });
    });

    if (startBtn) {
      startBtn.classList.toggle('hidden', !isHost);
      startBtn.textContent = currentRoom.status === 'playing' ? 'Masuk Kota (Room Aktif)' : 'Mulai Main Bersama';
    }
    if (hostHint) {
      hostHint.textContent = isHost
        ? 'Kamu Host. Klik Mulai saat warga sudah siap!'
        : 'Menunggu Host memulai permainan...';
    }
  }

  function showWaitingRoom(room) {
    document.getElementById('lobby-hub').classList.add('hidden');
    document.getElementById('waiting-room').classList.remove('hidden');
    document.getElementById('waiting-room-name').textContent = room.room_name;
    document.getElementById('waiting-room-code').textContent = room.room_code;
    renderWaitingMembers();
  }

  function getPresencePayload() {
    const user = WBAuth.getUser();
    const ext = WB.getAvatarExt();
    return {
      id: user.id,
      nama: user.nama,
      warna_jaket: user.warna_jaket,
      warna_celana: user.warna_celana,
      warna_helm: user.warna_helm,
      warna_kendaraan: user.warna_kendaraan,
      kendaraan_aktif: user.kendaraan_aktif || 'matic',
      skin: ext.skin,
      hairStyle: ext.hairStyle,
      hairColor: ext.hairColor,
      joinedAt
    };
  }

  async function enterRoomChannel(room, autoEnterIfPlaying = true) {
    await leaveRoom(false);
    currentRoom = room;
    joinedAt = Date.now();
    isHost = room.host_id === WBAuth.getUser().id;
    localStorage.setItem(WB.STORAGE_KEYS.ROOM_CODE, room.room_code);

    const user = WBAuth.getUser();
    channel = WB.sb.channel(`room:${room.room_code}`, {
      config: {
        presence: { key: user.id },
        broadcast: { self: false }
      }
    });

    if (global.WBNetwork) global.WBNetwork.attachChannel(channel);

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const next = [];
      Object.keys(state).forEach((k) => {
        const arr = state[k];
        if (arr && arr.length) next.push(arr[0]);
      });
      next.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      members = next;
      updateHostStatus();
      renderWaitingMembers();
      if (global.WBGame && global.WBGame.onRosterChange) {
        global.WBGame.onRosterChange(members, currentRoom);
      }
    });

    channel.on('presence', { event: 'leave' }, ({ key }) => {
      if (global.WBGame && global.WBGame.removeRemotePlayer) {
        global.WBGame.removeRemotePlayer(key);
      }
    });

    showWaitingRoom(room);

    await new Promise((resolve) => {
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track(getPresencePayload());
          // Late-join directly into active game!
          if (autoEnterIfPlaying && room.status === 'playing' && !isHost) {
            setTimeout(() => {
              if (currentRoom && members.length > (currentRoom.max_players || 6)) {
                WB.showToast('Room sudah penuh!', 'error');
                leaveRoom(true);
                return;
              }
              enterGameWorld();
            }, 350);
          }
          resolve();
        }
      });
    });
  }

  async function createRoom() {
    const user = WBAuth.getUser();
    const input = document.getElementById('input-room-name');
    const name = (input && input.value.trim()) || `Room ${user.nama}`;
    const btn = document.getElementById('btn-create-room');
    if (btn) { btn.disabled = true; btn.textContent = 'Membuat...'; }

    try {
      let room = null;
      for (let i = 0; i < 6; i++) {
        const code = genRoomCode();
        const { data, error } = await WB.sb
          .from('wb_rooms')
          .insert({
            room_code: code,
            room_name: name.slice(0, 32),
            host_id: user.id,
            status: 'waiting',
            max_players: 6
          })
          .select()
          .single();
        if (!error && data) { room = data; break; }
        if (error && !String(error.message).toLowerCase().includes('duplicate')) {
          throw error;
        }
      }
      if (!room) throw new Error('Gagal membuat kode room unik.');
      WB.showToast(`Room ${room.room_code} berhasil dibuat!`, 'success');
      WBAudio.playCash();
      await enterRoomChannel(room, false);
    } catch (err) {
      WB.showToast(err.message || 'Gagal buat room.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Buat Room Baru'; }
    }
  }

  async function joinRoomByCode(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (code.length !== 5) {
      WB.showToast('Masukkan kode room 5 huruf/angka.', 'error');
      return;
    }
    try {
      const { data: room, error } = await WB.sb
        .from('wb_rooms')
        .select('*')
        .eq('room_code', code)
        .maybeSingle();
      if (error) {
        WB.showToast(error.message, 'error');
        return;
      }
      if (!room) {
        WB.showToast(`Room ${code} tidak ditemukan.`, 'error');
        return;
      }
      await enterRoomChannel(room, true);
      if (room.status === 'playing') {
        WB.showToast(`Menyusul ke ${room.room_name} (Late-Join)...`, 'info');
      }
    } catch (err) {
      WB.showToast(err.message || 'Gagal gabung room.', 'error');
    }
  }

  async function hostStartGame() {
    if (!currentRoom || !isHost) return;
    currentRoom.status = 'playing';
    if (WB.sb) {
      await WB.sb.from('wb_rooms').update({ status: 'playing' }).eq('id', currentRoom.id);
    }
    if (global.WBNetwork) global.WBNetwork.sendStartGame();
    enterGameWorld();
  }

  function enterGameWorld() {
    if (!currentRoom) return;
    document.getElementById('room-screen').classList.add('hidden');
    document.getElementById('game-ui').classList.remove('hidden');
    if (global.WBGame && global.WBGame.start) {
      global.WBGame.start(WBAuth.getUser(), currentRoom, isHost);
    }
  }

  async function leaveRoom(returnToLobby = true) {
    if (global.WBNetwork) global.WBNetwork.detachChannel();
    if (channel && WB.sb) {
      try { await channel.untrack(); } catch (_) {}
      try { await WB.sb.removeChannel(channel); } catch (_) {}
    }
    channel = null;
    currentRoom = null;
    members = [];
    isHost = false;

    if (returnToLobby) {
      if (global.WBGame && global.WBGame.stop) global.WBGame.stop();
      document.getElementById('game-ui').classList.add('hidden');
      document.getElementById('room-screen').classList.remove('hidden');
      document.getElementById('waiting-room').classList.add('hidden');
      document.getElementById('lobby-hub').classList.remove('hidden');
      const u = WBAuth.getUser();
      if (u) renderProfileChip(u);
      refreshOpenRooms();
    }
  }

  function handleKicked() {
    WB.showToast('Kamu dikeluarkan oleh Host dari room.', 'error', 4500);
    leaveRoom(true);
  }

  function handleHostClaim(newHostId) {
    if (!currentRoom) return;
    currentRoom.host_id = newHostId;
    const me = WBAuth.getUser();
    isHost = me && me.id === newHostId;
    renderWaitingMembers();
  }

  async function syncOwnPresence() {
    if (channel && WBAuth.getUser()) {
      try { await channel.track(getPresencePayload()); } catch (_) {}
    }
  }

  function onEnterLobby(user) {
    renderProfileChip(user);
    document.getElementById('lobby-hub').classList.remove('hidden');
    document.getElementById('waiting-room').classList.add('hidden');
    refreshOpenRooms();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      const lobbyEl = document.getElementById('lobby-hub');
      if (lobbyEl && !lobbyEl.classList.contains('hidden')) refreshOpenRooms();
    }, 8000);
  }

  function init() {
    document.getElementById('btn-create-room')?.addEventListener('click', () => {
      WBAudio.unlock(); WBAudio.playClick(); createRoom();
    });
    document.getElementById('btn-join-code')?.addEventListener('click', () => {
      WBAudio.unlock(); WBAudio.playClick();
      const val = document.getElementById('input-room-code')?.value || '';
      joinRoomByCode(val);
    });
    document.getElementById('btn-refresh-rooms')?.addEventListener('click', () => {
      WBAudio.playClick(); refreshOpenRooms();
    });
    document.getElementById('btn-start-game')?.addEventListener('click', () => {
      WBAudio.unlock(); WBAudio.playClick(); hostStartGame();
    });
    document.getElementById('btn-leave-waiting')?.addEventListener('click', () => {
      WBAudio.playClick(); leaveRoom(true);
    });
    document.getElementById('btn-copy-code')?.addEventListener('click', () => {
      if (!currentRoom) return;
      navigator.clipboard?.writeText(currentRoom.room_code).catch(() => {});
      WB.showToast(`Kode room ${currentRoom.room_code} disalin!`, 'success');
    });
    document.getElementById('btn-logout')?.addEventListener('click', () => {
      WBAudio.playClick();
      leaveRoom(false);
      WBAuth.logout();
    });
  }

  global.WBRoom = {
    init,
    onEnterLobby,
    createRoom,
    joinRoomByCode,
    leaveRoom,
    enterGameWorld,
    handleKicked,
    handleHostClaim,
    syncOwnPresence,
    getRoom: () => currentRoom,
    getMembers: () => members,
    isHost: () => isHost,
    renderProfileChip
  };
})(window);
