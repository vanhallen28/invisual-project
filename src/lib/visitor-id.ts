// src/lib/visitor-id.ts
// SERVER-ONLY. Kode pengunjung anonim harian: hash IP + browser + tanggal WIB
// + rahasia server, 10 karakter. Sama untuk orang yang sama di hari yang sama,
// berganti tiap hari, tidak bisa ditelusuri balik ke orangnya, tanpa cookie.
// Dipakai pencatat kunjungan (/api/track) dan klik (/api/track-click), jadi
// kodenya sama di kedua tabel.
import { sha256Hex } from "@/lib/admin-session";

export const BOT_UA =
    /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp/i;

export function jakartaDay(d = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

export async function dailyVisitorId(ip: string, ua: string): Promise<string> {
    const salt = process.env.ADMIN_SESSION_SECRET ?? "invisual";
    return (await sha256Hex(`${ip}|${ua}|${jakartaDay()}|${salt}`)).slice(0, 10);
}
