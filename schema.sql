-- WARGA BEBAS - Skema Database Supabase (Non-RLS)
-- JANGAN ubah nama tabel atau kolom ini karena sudah sinkron dengan aplikasi.

CREATE TABLE IF NOT EXISTS wb_warga (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  pin VARCHAR(4) UNIQUE NOT NULL,
  uang INT DEFAULT 50000,
  kendaraan_aktif TEXT DEFAULT 'matic',
  kendaraan_dimiliki JSONB DEFAULT '["matic"]'::jsonb,
  warna_jaket TEXT DEFAULT '#0284c7',
  warna_celana TEXT DEFAULT '#1e293b',
  warna_helm TEXT DEFAULT '#f59e0b',
  warna_kendaraan TEXT DEFAULT '#0ea5e9',
  inventory JSONB DEFAULT '[]'::jsonb,
  total_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wb_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code VARCHAR(5) UNIQUE NOT NULL,
  room_name TEXT NOT NULL,
  host_id UUID REFERENCES wb_warga(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'waiting',
  max_players INT DEFAULT 6,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE wb_warga DISABLE ROW LEVEL SECURITY;
ALTER TABLE wb_rooms DISABLE ROW LEVEL SECURITY;
