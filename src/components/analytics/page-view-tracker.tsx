"use client";

// Pencatat kunjungan in-house + lama halaman dilihat (update #61).
//
// Cara menghitung lama: hanya "waktu aktif", yaitu saat tab situs terbuka DAN
// sedang dilihat. Tab di belakang tidak dihitung, dan bila tidak ada gerakan
// (gulir, klik, ketik, sentuh, gerak mouse) lebih dari 5 menit, hitungan
// berhenti sampai ada gerakan lagi. Hasilnya dikirim saat tab disembunyikan
// atau ditutup, dan saat pindah ke halaman lain di situs.
// Tidak memakai cookie atau penyimpanan browser.

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const IDLE_MS = 5 * 60_000;
const TICK_MS = 1000;

type View = { id: string; ms: number; sent: number };

function newId(): string {
    try {
        if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    } catch {
        /* lanjut ke cara cadangan */
    }
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function sendTime(v: View) {
    const s = Math.round(v.ms / 1000);
    if (s <= v.sent) return; // tidak ada tambahan sejak kiriman terakhir
    v.sent = s;
    const body = JSON.stringify({ id: v.id, s });
    try {
        if (navigator.sendBeacon && navigator.sendBeacon("/api/track/time", body)) return;
    } catch {
        /* lanjut ke fetch */
    }
    try {
        fetch("/api/track/time", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {
        /* abaikan */
    }
}

export default function PageViewTracker() {
    const pathname = usePathname();
    const first = useRef(true);
    const view = useRef<View | null>(null);
    const lastActive = useRef(0);
    const lastTick = useRef(0);

    // Penghitung waktu aktif + pengiriman saat tab disembunyikan/ditutup.
    useEffect(() => {
        lastActive.current = lastTick.current = performance.now();
        const active = () => {
            lastActive.current = performance.now();
        };
        const tick = () => {
            const now = performance.now();
            const delta = Math.min(now - lastTick.current, 2 * TICK_MS);
            lastTick.current = now;
            const v = view.current;
            if (!v || document.visibilityState !== "visible") return;
            if (now - lastActive.current > IDLE_MS) return;
            v.ms += delta;
        };
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                tick();
                if (view.current) sendTime(view.current);
            } else {
                lastActive.current = lastTick.current = performance.now();
            }
        };
        const onPageHide = () => {
            tick();
            if (view.current) sendTime(view.current);
        };

        const timer = setInterval(tick, TICK_MS);
        const opts = { passive: true, capture: true } as const;
        const events = ["pointerdown", "pointermove", "keydown", "scroll", "wheel", "touchstart"] as const;
        for (const e of events) window.addEventListener(e, active, opts);
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", onPageHide);
        return () => {
            clearInterval(timer);
            for (const e of events) window.removeEventListener(e, active, opts);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("pagehide", onPageHide);
        };
    }, []);

    useEffect(() => {
        // Tutup hitungan halaman sebelumnya (pindah halaman di dalam situs).
        if (view.current) {
            sendTime(view.current);
            view.current = null;
        }
        if (!pathname || pathname.startsWith("/admin")) return;

        const id = newId();
        view.current = { id, ms: 0, sent: -1 };
        lastActive.current = lastTick.current = performance.now();

        // penghitung in-house (tiap kunjungan)
        try {
            fetch("/api/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, path: pathname, referrer: document.referrer }),
                keepalive: true,
            }).catch(() => { });
        } catch {
            /* abaikan */
        }

        // Meta Pixel: PageView saat pindah halaman.
        // Render pertama sudah dihitung pixel dasar di layout, jadi dilewati 1x.
        if (first.current) {
            first.current = false;
        } else {
            const fbq = (window as { fbq?: (...args: unknown[]) => void }).fbq;
            if (typeof fbq === "function") fbq("track", "PageView");
        }
    }, [pathname]);

    return null;
}
