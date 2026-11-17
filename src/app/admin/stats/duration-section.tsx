// src/app/admin/stats/duration-section.tsx
// Bagian "Lama kunjungan" di /admin/stats (update #61). Server component.
import Link from "next/link";
import { AlertTriangle, ChevronRight, Clock } from "lucide-react";
import { fmtDuration, type DurationStats } from "@/lib/duration-stats";

function href(path: string, from?: string, to?: string) {
    const q = new URLSearchParams();
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    q.set("path", path);
    return `/admin/stats?${q.toString()}`;
}

const fmtDay = (iso: string) =>
    new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

function Card({ label, value, note }: { label: string; value: string; note?: string }) {
    return (
        <div className="rounded-lg border p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="mt-2 whitespace-nowrap text-xl font-bold sm:text-2xl">{value}</p>
            {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
        </div>
    );
}

export function DurationNotReady() {
    return (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <div className="text-sm">
                <p className="font-semibold">Pencatat lama kunjungan belum aktif.</p>
                <p className="mt-1 text-muted-foreground">
                    Buka Supabase → SQL Editor, jalankan file{" "}
                    <code className="rounded bg-black/10 px-1 dark:bg-white/10">supabase/sql/page-views-duration.sql</code>,
                    lalu muat ulang halaman ini. Jumlah kunjungan tetap tercatat seperti biasa.
                </p>
            </div>
        </div>
    );
}

/** Ringkasan singkat satu baris (untuk Periode terpilih). */
export function DurationInline({ d }: { d: DurationStats }) {
    if (!d.ready || d.views === 0) return null;
    return (
        <p className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>
                Rata-rata lama kunjungan <strong className="text-foreground">{fmtDuration(d.avgSession)}</strong>
            </span>
            <span>
                Waktu per halaman <strong className="text-foreground">{fmtDuration(d.avgPage)}</strong>
            </span>
            <span>
                Halaman per kunjungan{" "}
                <strong className="text-foreground">{d.pagesPerSession?.toLocaleString("id-ID", { maximumFractionDigits: 1 })}</strong>
            </span>
        </p>
    );
}

/** Rata-rata waktu di satu halaman (untuk Detail halaman). */
export function DurationForPage({ d }: { d: DurationStats }) {
    if (!d.ready || d.views === 0) return null;
    return (
        <p className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>
                Rata-rata dilihat <strong className="text-foreground">{fmtDuration(d.avgPage)}</strong>
            </span>
            <span>
                Median <strong className="text-foreground">{fmtDuration(d.medianPage)}</strong>
            </span>
            <span>dari {d.views.toLocaleString("id-ID")} kunjungan yang terukur</span>
        </p>
    );
}

/** Bagian lengkap untuk ringkasan umum (30 hari). */
export function DurationSection({ d, from, to }: { d: DurationStats; from?: string; to?: string }) {
    const max = Math.max(1, ...d.daily.map((x) => x.avg ?? 0));
    return (
        <section className="mb-10">
            <h2 className="mb-1 flex items-center gap-2 text-sm uppercase tracking-wide text-muted-foreground">
                <Clock className="h-4 w-4" /> Lama kunjungan (30 hari)
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
                Dihitung dari waktu aktif: tab situs terbuka dan sedang dilihat. Tab yang ditinggal di belakang, atau
                diam tanpa gerakan lebih dari 5 menit, tidak dihitung. Satu kunjungan = halaman-halaman yang dibuka
                orang yang sama tanpa jeda lebih dari 30 menit.
                {d.since ? ` Tercatat sejak ${fmtDay(d.since)}.` : ""}
            </p>

            {!d.ready ? (
                <DurationNotReady />
            ) : d.views === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                    Belum ada data lama kunjungan. Data mulai terisi setelah pengunjung membuka situs.
                </div>
            ) : (
                <>
                    <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <Card
                            label="Rata-rata lama kunjungan"
                            value={fmtDuration(d.avgSession)}
                            note={`median ${fmtDuration(d.medianSession)}`}
                        />
                        <Card label="Waktu per halaman" value={fmtDuration(d.avgPage)} note={`median ${fmtDuration(d.medianPage)}`} />
                        <Card
                            label="Halaman per kunjungan"
                            value={(d.pagesPerSession ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 1 })}
                            note="rata-rata"
                        />
                        <Card
                            label="Kunjungan terukur"
                            value={d.sessions.toLocaleString("id-ID")}
                            note={`${d.views.toLocaleString("id-ID")} halaman dilihat`}
                        />
                    </div>

                    {d.daily.length > 1 && (
                        <>
                            <h3 className="mb-3 text-sm uppercase tracking-wide text-muted-foreground">
                                Rata-rata lama kunjungan per hari (14 hari)
                            </h3>
                            <div className="mb-8 flex h-36 items-stretch gap-1 border-b">
                                {d.daily.map((x) => (
                                    <div
                                        key={x.date}
                                        className="flex flex-1 flex-col items-center justify-end gap-1"
                                        title={`${x.date}: ${x.avg === null ? "belum ada data" : `${fmtDuration(x.avg)} (${x.sessions} kunjungan)`}`}
                                    >
                                        <div
                                            className="w-full rounded-t bg-[#416fd8] dark:bg-[#f65294]"
                                            style={{
                                                height: `calc((100% - 16px) * ${(x.avg ?? 0) / max})`,
                                                minHeight: x.avg ? 2 : 0,
                                            }}
                                        />
                                        {/* hanya tanggal (mis. "05") agar tidak terlipat di ponsel; bulan ada di tooltip */}
                                        <span className="whitespace-nowrap text-[10px] text-muted-foreground">{x.date.slice(8)}</span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}

                    <div className="grid gap-10 md:grid-cols-2">
                        <div>
                            <h3 className="mb-3 text-sm uppercase tracking-wide text-muted-foreground">
                                Berapa lama orang bertahan
                            </h3>
                            <ul className="space-y-2">
                                {d.buckets.map((b) => {
                                    const pct = d.sessions ? Math.round((b.count / d.sessions) * 100) : 0;
                                    return (
                                        <li key={b.label} className="text-sm">
                                            <div className="flex items-baseline justify-between gap-3">
                                                <span>{b.label}</span>
                                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                                    {b.count.toLocaleString("id-ID")} <span className="text-xs">({pct}%)</span>
                                                </span>
                                            </div>
                                            <div className="mt-1 h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10">
                                                <div
                                                    className="h-1.5 rounded-full bg-[#416fd8] dark:bg-[#f65294]"
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        <div>
                            <h3 className="mb-1 text-sm uppercase tracking-wide text-muted-foreground">
                                Halaman paling lama dilihat
                            </h3>
                            <p className="mb-2 text-xs text-muted-foreground">
                                Rata-rata waktu per kunjungan
                                {d.pagesMin > 1 ? `, halaman dengan minimal ${d.pagesMin} kunjungan` : ""}.
                            </p>
                            <ul className="divide-y">
                                {d.pages.map((p) => (
                                    <li key={p.path}>
                                        <Link
                                            href={href(p.path, from, to)}
                                            className="flex items-center justify-between gap-3 py-2 text-sm transition-colors hover:text-[#416fd8] dark:hover:text-[#f65294]"
                                        >
                                            <span className="truncate">{p.path}</span>
                                            <span className="flex shrink-0 items-center gap-2">
                                                <span className="font-semibold">{fmtDuration(p.avg)}</span>
                                                <span className="text-xs text-muted-foreground">{p.views}×</span>
                                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
