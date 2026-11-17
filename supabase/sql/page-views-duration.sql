-- ============================================================
-- Lama kunjungan (update #61): tambah kolom pada page_views.
-- Jalankan di Supabase -> SQL Editor. Aman dijalankan ulang.
--
--   visitor    : kode pengunjung anonim harian (bukan IP, bukan cookie),
--                untuk mengelompokkan halaman-halaman jadi satu kunjungan.
--   duration_s : berapa detik halaman benar-benar dilihat (waktu aktif).
--
-- Data lama tidak berubah; lama kunjungan mulai terisi setelah update #61.
-- ============================================================
alter table public.page_views add column if not exists visitor text;
alter table public.page_views add column if not exists duration_s integer;

-- Mempercepat statistik lama kunjungan (hanya baris yang punya durasi).
create index if not exists page_views_duration_idx
  on public.page_views (created_at desc)
  where duration_s is not null;
