// src/lib/duration-stats.ts
// SERVER-ONLY. Statistik "lama kunjungan" untuk /admin/stats (update #61).
//
// Sumber: kolom page_views.duration_s (detik waktu aktif per halaman) dan
// page_views.visitor (kode anonim harian). Satu "kunjungan" = rangkaian halaman
// dari pengunjung yang sama tanpa jeda lebih dari 30 menit (definisi umum
// seperti Google Analytics). Lama kunjungan = jumlah waktu aktif halamannya.
// Baris dibaca per 1.000 (batas Supabase), lihat catatan di stats-server.ts.
import { createAdminClient } from "@/lib/supabase/admin";

export type DurationStats = {
    ready: boolean; // false = SQL page-views-duration.sql belum dijalankan
    since: string | null; // durasi pertama yang tercatat
    views: number; // halaman dilihat yang punya durasi
    sessions: number;
    avgSession: number | null;
    medianSession: number | null;
    avgPage: number | null;
    medianPage: number | null;
    pagesPerSession: number | null;
    buckets: { label: string; count: number }[];
    pages: { path: string; views: number; avg: number }[];
    pagesMin: number; // minimal kunjungan agar halaman masuk daftar
    daily: { date: string; avg: number | null; sessions: number }[];
};

type Row = { path: string; created_at: string; visitor: string | null; duration_s: number };
type Admin = ReturnType<typeof createAdminClient>;
type Filter = { from: string; to: string; path?: string };

const SESSION_GAP_MS = 30 * 60_000;
const PAGE = 1000;
const MAX_ROWS = 300_000;
const CONCURRENCY = 4;
const JKT_TZ = "Asia/Jakarta";

const BUCKETS = [
    { label: "Kurang dari 10 detik", max: 10 },
    { label: "10 sampai 30 detik", max: 30 },
    { label: "30 detik sampai 1 menit", max: 60 },
    { label: "1 sampai 3 menit", max: 180 },
    { label: "3 sampai 10 menit", max: 600 },
    { label: "Lebih dari 10 menit", max: Infinity },
];

const EMPTY: Omit<DurationStats, "ready" | "since"> = {
    views: 0,
    sessions: 0,
    avgSession: null,
    medianSession: null,
    avgPage: null,
    medianPage: null,
    pagesPerSession: null,
    buckets: BUCKETS.map((b) => ({ label: b.label, count: 0 })),
    pages: [],
    pagesMin: 1,
    daily: [],
};

function query(supabase: Admin, f: Filter, columns: string, head = false) {
    let q = supabase
        .from("page_views")
        .select(columns, head ? { count: "exact", head: true } : undefined)
        .not("duration_s", "is", null)
        .gte("created_at", f.from)
        .lte("created_at", f.to);
    if (f.path) q = q.eq("path", f.path);
    return q;
}

async function fetchRows(supabase: Admin, f: Filter): Promise<Row[]> {
    const { count } = await query(supabase, f, "*", true);
    const pages = Math.ceil(Math.min(count ?? 0, MAX_ROWS) / PAGE);
    const out: Row[][] = new Array(pages);
    let next = 0;
    async function worker() {
        while (next < pages) {
            const i = next++;
            const { data } = await query(supabase, f, "path, created_at, visitor, duration_s")
                .order("created_at", { ascending: false })
                .order("id", { ascending: false })
                .range(i * PAGE, i * PAGE + PAGE - 1);
            out[i] = (data as unknown as Row[] | null) ?? [];
        }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pages) }, worker));
    return out.flat();
}

function median(nums: number[]): number | null {
    if (nums.length === 0) return null;
    const s = [...nums].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const avg = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

export function jktDateOf(iso: string): string {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: JKT_TZ });
}

function jktShift(dateStr: string, days: number): string {
    const t = new Date(`${dateStr}T12:00:00.000+07:00`).getTime() + days * 86400000;
    return new Date(t).toLocaleDateString("en-CA", { timeZone: JKT_TZ });
}

// Tanggal WIB (YYYY-MM-DD) → rentang ISO, dibatasi "sekarang".
export function jktRangeIso(from: string, to: string): { from: string; to: string } {
    if (from > to) [from, to] = [to, from];
    const now = new Date().toISOString();
    const end = new Date(`${to}T23:59:59.999+07:00`).toISOString();
    return { from: new Date(`${from}T00:00:00.000+07:00`).toISOString(), to: end < now ? end : now };
}

type Session = { start: string; seconds: number; pages: number };

function buildSessions(rows: Row[]): Session[] {
    const byVisitor = new Map<string, Row[]>();
    rows.forEach((r, i) => {
        const k = r.visitor ?? `#${i}`; // tanpa kode: dianggap kunjungan sendiri
        const list = byVisitor.get(k);
        if (list) list.push(r);
        else byVisitor.set(k, [r]);
    });
    const out: Session[] = [];
    for (const list of byVisitor.values()) {
        list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
        let cur: Session | null = null;
        let end = 0;
        for (const r of list) {
            const t = Date.parse(r.created_at);
            if (!cur || t - end > SESSION_GAP_MS) {
                cur = { start: r.created_at, seconds: 0, pages: 0 };
                out.push(cur);
            }
            cur.seconds += r.duration_s;
            cur.pages += 1;
            end = Math.max(end, t + r.duration_s * 1000);
        }
    }
    return out;
}

/**
 * @param f        rentang ISO (+ path bila untuk satu halaman saja)
 * @param dailyDays jumlah hari untuk grafik rata-rata per hari (0 = tanpa grafik)
 */
export async function getDurationStats(f: Filter, dailyDays = 0): Promise<DurationStats> {
    const supabase = createAdminClient();

    const probe = await supabase.from("page_views").select("duration_s").limit(1);
    if (probe.error) return { ready: false, since: null, ...EMPTY };

    const [first, rows] = await Promise.all([
        supabase
            .from("page_views")
            .select("created_at")
            .not("duration_s", "is", null)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle(),
        fetchRows(supabase, f),
    ]);
    const since = (first.data as { created_at?: string } | null)?.created_at ?? null;
    if (rows.length === 0) return { ready: true, since, ...EMPTY };

    // ---- per halaman ----
    const pageSecs = rows.map((r) => r.duration_s);
    const byPath = new Map<string, { views: number; sum: number }>();
    for (const r of rows) {
        const p = byPath.get(r.path) ?? { views: 0, sum: 0 };
        p.views += 1;
        p.sum += r.duration_s;
        byPath.set(r.path, p);
    }
    const all = [...byPath.entries()].map(([path, p]) => ({ path, views: p.views, avg: p.sum / p.views }));
    // Halaman yang baru dilihat 1 kali bisa menyesatkan; pakai minimal 3 bila cukup data.
    const pagesMin = all.filter((p) => p.views >= 3).length >= 3 ? 3 : 1;
    const pages = all
        .filter((p) => p.views >= pagesMin)
        .sort((a, b) => b.avg - a.avg || b.views - a.views)
        .slice(0, 8);

    const base = {
        views: rows.length,
        avgPage: avg(pageSecs),
        medianPage: median(pageSecs),
        pages,
        pagesMin,
    };

    // Untuk satu halaman saja, "kunjungan" (rangkaian halaman) tidak berlaku.
    if (f.path) return { ready: true, since, ...EMPTY, ...base };

    // ---- per kunjungan ----
    const sessions = buildSessions(rows);
    const secs = sessions.map((s) => s.seconds);
    const buckets = BUCKETS.map((b) => ({ label: b.label, count: 0 }));
    for (const s of secs) {
        const i = BUCKETS.findIndex((b) => s < b.max);
        buckets[i].count += 1;
    }

    const daily: DurationStats["daily"] = [];
    if (dailyDays > 0) {
        const byDay = new Map<string, number[]>();
        for (const s of sessions) {
            const k = jktDateOf(s.start);
            const list = byDay.get(k);
            if (list) list.push(s.seconds);
            else byDay.set(k, [s.seconds]);
        }
        const today = jktDateOf(new Date().toISOString());
        for (let i = dailyDays - 1; i >= 0; i--) {
            const key = jktShift(today, -i);
            const list = byDay.get(key) ?? [];
            daily.push({ date: key, avg: avg(list), sessions: list.length });
        }
    }

    return {
        ready: true,
        since,
        ...base,
        sessions: sessions.length,
        avgSession: avg(secs),
        medianSession: median(secs),
        pagesPerSession: rows.length / sessions.length,
        buckets,
        daily,
    };
}

// 75 → "1 mnt 15 dtk"
export function fmtDuration(sec: number | null): string {
    if (sec === null || !Number.isFinite(sec)) return "–";
    const s = Math.round(sec);
    if (s < 60) return `${s} dtk`;
    if (s < 3600) {
        const m = Math.floor(s / 60);
        const r = s % 60;
        return r ? `${m} mnt ${r} dtk` : `${m} mnt`;
    }
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m ? `${h} jam ${m} mnt` : `${h} jam`;
}
