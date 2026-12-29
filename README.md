# WARGA BEBAS — 3D Co-op Open-World Life Simulator

Zero-build Vanilla HTML, CSS, & JavaScript 3D Co-op Open-World Life Simulator dengan integrasi **Supabase**, **PWA valid**, dan siap deploy langsung ke **Vercel** atau dibungkus menjadi **`.APK` Android**.

## Struktur File
- `index.html` — Entry point UI (Auth Keypad PIN & e-KTP + Live 3D Avatar Preview, Lobby Room, Game HUD, HP In-Game, Bioskop Nobar)
- `style.css` — Desain responsif modern (Mobile Landscape & Desktop)
- `config.js` — Inisialisasi Supabase, katalog kendaraan/item, koordinat landmark kota, & helper
- `textures.js` — Generator prosedural `CanvasTexture` PBR (jalan, zebra cross, gedung malam, label produk, menu warkop, ombak, wajah avatar, bubble chat 3D)
- `audio.js` — Web Audio API murni tanpa file MP3 (mesin, klakson, drift, sirine, ETLE, kasir, hujan, ombak, komidi putar)
- `auth.js` — Login PIN 4 angka, cetak e-KTP + avatar customizer 3D, auto-login `localStorage`
- `room.js` — Buat/gabung room kode 5 huruf, Supabase Presence, auto host migration, kick, & late-join
- `network.js` — Supabase Realtime Broadcast (~10 Hz) untuk posisi/animasi, lampu merah, tidur bersama, nobar bioskop, transfer uang, balapan 1v1, & bubble chat
- `game.js` — Engine Three.js lengkap (`12×12` grid kota, `InstancedMesh`, siklus 24 menit + cuaca dinamis, Rumah Bersama, Mall 2 Lantai, Bioskop Lt. 2, Taman Bermain, Pantai/Laut/Berenang, SPBU, Dealer, Bengkel, Kantor Polisi, ETLE & Polisi Wanted 1–3)
- `manifest.json`, `sw.js`, `icons/*.png` — Konfigurasi PWA installable lengkap dengan ikon PNG biner valid
- `schema.sql` — Skema database Supabase non-RLS (`wb_warga`, `wb_rooms`)

## Deploy ke Vercel
1. Ekstrak `WARGA_BEBAS.zip`.
2. Push ke repo GitHub atau drag-and-drop folder ke Vercel Dashboard.
3. Framework Preset: **Other** (zero-build, tanpa build command).

## Bungkus ke `.APK` Android
- Setelah live di HTTPS (Vercel), gunakan **PWABuilder** (https://www.pwabuilder.com/) atau **Bubblewrap TWA** langsung dari URL Vercel untuk menghasilkan `.APK` / `.AAB`. `manifest.json` (`fullscreen`, `landscape`), Service Worker (`sw.js`), dan ikon PNG 192/512 sudah valid.
