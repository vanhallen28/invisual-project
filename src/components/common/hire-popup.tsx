"use client";
// Popup "Invisual is available for hire" di halaman karya (/works/[slug]).
// Muncul dari bawah setelah pengunjung menggulir sedikit atau 5 detik,
// tombolnya menuju form portal (sama dengan "Start a project") dan kliknya
// tercatat di admin "Klik Start a Project" sebagai "Popup Hire".
// Ditutup sekali = tidak muncul lagi selama sesi browser itu.
// Tidak tampil selama banner cookie masih terbuka, supaya tidak bertumpuk.
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import StartProjectLink from "@/components/analytics/start-project-link";
import { getConsent } from "@/lib/consent";

const CLOSED_KEY = "invisual_hire_popup_closed";
const SHOW_AFTER_MS = 5000;
const SHOW_AFTER_SCROLL = 300;
// Tombol "kembali ke atas" (back-to-top.tsx): kanan 24px, lebar 44px.
const BTT_ZONE = 24 + 44 + 8;

function wasClosed(): boolean {
    try {
        return sessionStorage.getItem(CLOSED_KEY) === "1";
    } catch {
        return false;
    }
}

export default function HirePopup() {
    const [mounted, setMounted] = useState(false); // ada di DOM
    const [visible, setVisible] = useState(false); // sudah meluncur masuk
    const box = useRef<HTMLElement>(null);

    // Tentukan kapan muncul.
    useEffect(() => {
        if (wasClosed()) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let shown = false;

        const show = () => {
            if (shown || getConsent() === null) return;
            shown = true;
            cleanup();
            setMounted(true);
            requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
        };
        const onScroll = () => {
            if (window.scrollY > SHOW_AFTER_SCROLL) show();
        };
        const onConsent = () => {
            // banner cookie baru ditutup: beri jeda sebentar sebelum popup naik
            timer = setTimeout(show, 1200);
        };
        const cleanup = () => {
            if (timer) clearTimeout(timer);
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("consent-change", onConsent);
        };

        timer = setTimeout(show, SHOW_AFTER_MS);
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("consent-change", onConsent);
        return cleanup;
    }, []);

    // Di layar sempit popup menutupi tombol "kembali ke atas": pindahkan tombol
    // itu ke atas popup lewat variabel CSS --btt-bottom. Dihitung dari posisi
    // akhir popup (bottom + tinggi), bukan posisi di tengah animasi naik.
    useEffect(() => {
        const root = document.documentElement;
        const el = box.current;
        if (!visible || !el) {
            root.style.removeProperty("--btt-bottom");
            return;
        }
        const update = () => {
            const overlaps = el.getBoundingClientRect().right > window.innerWidth - BTT_ZONE;
            if (!overlaps) {
                root.style.removeProperty("--btt-bottom");
                return;
            }
            const bottom = parseFloat(getComputedStyle(el).bottom) || 0;
            root.style.setProperty("--btt-bottom", `${Math.ceil(bottom + el.offsetHeight + 12)}px`);
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        window.addEventListener("resize", update);
        return () => {
            ro.disconnect();
            window.removeEventListener("resize", update);
            root.style.removeProperty("--btt-bottom");
        };
    }, [visible]);

    // Tombol Esc menutup popup.
    useEffect(() => {
        if (!visible) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") close();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visible]);

    function close() {
        try {
            sessionStorage.setItem(CLOSED_KEY, "1");
        } catch {
            /* abaikan */
        }
        setVisible(false);
        setTimeout(() => setMounted(false), 300);
    }

    if (!mounted) return null;

    return (
        <aside
            ref={box}
            aria-label="Invisual is available for hire"
            className={`fixed inset-x-4 bottom-4 z-40 mx-auto max-w-2xl rounded-xl bg-neutral-700/85 py-4 pl-4 pr-11 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-md transition-all duration-300 ease-out motion-reduce:transition-none sm:bottom-6 sm:py-5 sm:pl-6 sm:pr-14 ${
                visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
            }`}
        >
            <div className="flex items-center gap-3 sm:gap-5">
                <Image
                    src="/apple-icon.png"
                    alt=""
                    width={64}
                    height={64}
                    className="h-11 w-11 shrink-0 rounded-full sm:h-16 sm:w-16"
                />
                <p className="min-w-0 flex-1 text-sm font-semibold leading-snug sm:text-lg">
                    Invisual is available for hire
                </p>
                <StartProjectLink
                    placement="work_popup"
                    onClick={close}
                    className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-neutral-900 transition-colors hover:bg-neutral-200 sm:px-6 sm:py-2.5 sm:text-base"
                >
                    Hire Invisual
                </StartProjectLink>
            </div>
            <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white sm:right-3 sm:top-3"
            >
                <X className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
        </aside>
    );
}
