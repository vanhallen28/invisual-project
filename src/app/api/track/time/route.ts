// src/app/api/track/time/route.ts
// Menambahkan "lama halaman dilihat" (detik) ke satu baris page_views.
// Dikirim browser (sendBeacon) saat tab disembunyikan/ditutup atau saat pindah
// halaman. Nilainya kumulatif, jadi kiriman berikutnya hanya boleh menaikkan.
// Pengaman: id harus UUID, maks 30 menit per halaman, hanya baris < 12 jam,
// dibatasi laju, bot dan browser yang sedang login admin diabaikan.
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { isAdmin } from "@/lib/admin-auth";
import { BOT_UA } from "@/lib/visitor-id";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SECONDS = 30 * 60;
const done = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
    try {
        const len = Number(req.headers.get("content-length") ?? "0");
        if (len > 500) return done();
        const ip = getClientIp(req.headers);
        if (!rateLimit(`tracktime:${ip}`, 120, 60_000)) return done();
        const ua = req.headers.get("user-agent") ?? "";
        if (!ua || BOT_UA.test(ua)) return done();
        if (await isAdmin()) return done(); // waktu pemilik situs sendiri tidak dihitung

        const text = await req.text();
        if (text.length > 500) return done();
        let body: { id?: unknown; s?: unknown };
        try {
            body = JSON.parse(text);
        } catch {
            return done();
        }
        if (typeof body.id !== "string" || !UUID.test(body.id)) return done();
        const raw = Number(body.s);
        if (!Number.isFinite(raw) || raw < 0) return done();
        const s = Math.min(Math.round(raw), MAX_SECONDS);
        const id = body.id.toLowerCase();
        const since = new Date(Date.now() - 12 * 3600_000).toISOString();

        const supabase = createAdminClient();
        const run = () =>
            supabase
                .from("page_views")
                .update({ duration_s: s })
                .eq("id", id)
                .gte("created_at", since)
                .or(`duration_s.is.null,duration_s.lt.${s}`)
                .select("id");

        const first = await run();
        // Pengunjung yang langsung menutup halaman: kiriman waktu bisa tiba
        // sebelum baris kunjungannya tersimpan. Coba sekali lagi sesaat kemudian.
        if (!first.error && (first.data?.length ?? 0) === 0) {
            await new Promise((r) => setTimeout(r, 1500));
            await run();
        }
        return done();
    } catch {
        return done();
    }
}
