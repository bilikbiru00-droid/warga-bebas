/* WARGA BEBAS — Supabase Realtime Broadcast (~10 Hz) Sync Layer */
(function (global) {
  'use strict';

  let channel = null;
  let sendTimer = 0;
  let worldSyncTimer = 0;
  const SEND_INTERVAL = 0.1; // 10 Hz

  function attachChannel(ch) {
    channel = ch;

    ch.on('broadcast', { event: 'player_state' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onRemoteState) {
        global.WBGame.onRemoteState(payload);
      }
    });

    ch.on('broadcast', { event: 'start_game' }, () => {
      if (global.WBRoom) global.WBRoom.enterGameWorld();
    });

    ch.on('broadcast', { event: 'kick' }, ({ payload }) => {
      const me = WBAuth.getUser();
      if (payload && me && payload.targetId === me.id && global.WBRoom) {
        global.WBRoom.handleKicked();
      }
    });

    ch.on('broadcast', { event: 'host_claim' }, ({ payload }) => {
      if (payload && payload.hostId && global.WBRoom) {
        global.WBRoom.handleHostClaim(payload.hostId);
      }
    });

    ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onRemoteChat) {
        global.WBGame.onRemoteChat(payload);
      }
    });

    ch.on('broadcast', { event: 'emote' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onRemoteEmote) {
        global.WBGame.onRemoteEmote(payload);
      }
    });

    ch.on('broadcast', { event: 'world_sync' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onWorldSync) {
        global.WBGame.onWorldSync(payload);
      }
    });

    ch.on('broadcast', { event: 'sleep_vote' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onSleepVote) {
        global.WBGame.onSleepVote(payload);
      }
    });

    ch.on('broadcast', { event: 'cinema_sync' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onCinemaSync) {
        global.WBGame.onCinemaSync(payload);
      }
    });

    ch.on('broadcast', { event: 'money_transfer' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onMoneyTransfer) {
        global.WBGame.onMoneyTransfer(payload);
      }
    });

    ch.on('broadcast', { event: 'race_event' }, ({ payload }) => {
      if (payload && global.WBGame && global.WBGame.onRaceEvent) {
        global.WBGame.onRaceEvent(payload);
      }
    });
  }

  function detachChannel() {
    channel = null;
  }

  function emit(event, payload) {
    if (!channel) return;
    channel.send({ type: 'broadcast', event, payload }).catch(() => {});
  }

  function tick(dt, snapshotFn, worldSyncFn) {
    if (!channel) return;
    sendTimer += dt;
    if (sendTimer >= SEND_INTERVAL) {
      sendTimer = 0;
      const snap = snapshotFn ? snapshotFn() : null;
      if (snap) emit('player_state', snap);
    }

    if (global.WBRoom && global.WBRoom.isHost()) {
      worldSyncTimer += dt;
      if (worldSyncTimer >= 2.0) {
        worldSyncTimer = 0;
        const ws = worldSyncFn ? worldSyncFn() : null;
        if (ws) emit('world_sync', ws);
      }
    }
  }

  global.WBNetwork = {
    attachChannel,
    detachChannel,
    emit,
    tick,
    sendStartGame: () => emit('start_game', { at: Date.now() }),
    sendKick: (targetId) => emit('kick', { targetId }),
    sendHostClaim: (hostId) => emit('host_claim', { hostId }),
    sendChat: (payload) => emit('chat', payload),
    sendEmote: (payload) => emit('emote', payload),
    sendSleepVote: (payload) => emit('sleep_vote', payload),
    sendCinemaSync: (payload) => emit('cinema_sync', payload),
    sendMoneyTransfer: (payload) => emit('money_transfer', payload),
    sendRaceEvent: (payload) => emit('race_event', payload)
  };
})(window);
