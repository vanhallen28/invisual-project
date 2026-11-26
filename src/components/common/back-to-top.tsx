"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export default function BackToTop() {
    const [show, setShow] = useState(false);

    useEffect(() => {
        const onScroll = () => setShow(window.scrollY > 400);
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    if (!show) return null;

    return (
        <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Kembali ke atas"
            // Naik di atas popup "Hire Invisual" bila keduanya bertumpuk (layar sempit).
            style={{ bottom: "var(--btt-bottom, 1.5rem)" }}
            className="fixed right-6 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-[#416fd8] text-white shadow-lg transition-[opacity,bottom] duration-300 hover:opacity-90 dark:bg-[#f65294]"
        >
            <ArrowUp className="h-5 w-5" />
        </button>
    );
}
