"use client";
import { useEffect, useRef, useState } from "react";
import type { HookahScene } from "@/lib/hookah-scene";
import { BookingDock } from "./booking";

const PARTS = [
  { name: "Kaloud", price: "+2 €", text: "Sujeta el carbón y reparte el calor sobre la cazoleta. Se añade como suplemento." },
  { name: "Cazoleta", price: "desde 15 €", text: "Tabaco rubio y nuevos sabores a 15 €. Black y las mezclas Lux Fusión, a 18 €." },
  { name: "Ice-Bazoka", price: "+2 €", text: "Frío en la manguera para que cada calada llegue fresca." },
  { name: "Base fría o cremosa", price: "Incluida", text: "Tú eliges cómo quieres el humo. Cambiar la base no cuesta nada." },
];

export default function Stage() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<HookahScene | null>(null);
  const [ready, setReady] = useState(false);
  const [noGL, setNoGL] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = root.current!, cv = canvas.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try { seen = sessionStorage.getItem("lux-intro") === "1"; } catch {}
    let dead = false, down = false, lastX = 0;
    const cleanups: (() => void)[] = [];
    const fallback = window.setTimeout(() => setReady(true), 6000);

    import("@/lib/hookah-scene").then(({ createHookahScene }) => {
      if (dead) return;
      let s: HookahScene;
      try {
        s = createHookahScene(cv, {
          reducedMotion: reduced,
          intro: !seen && window.scrollY < 40,
          onReveal: () => { setReady(true); try { sessionStorage.setItem("lux-intro", "1"); } catch {} },
        });
      } catch { setNoGL(true); setReady(true); return; }
      scene.current = s;
      const onScroll = () => {
        const t = Math.max(0, -el.getBoundingClientRect().top / window.innerHeight);
        const k = Math.min(4, t);
        s.setScroll(k);
        setActive(Math.round(k));
        if (t > 0.03) s.skipIntro();
      };
      const onMove = (e: PointerEvent) => {
        s.setPointer((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
        if (down) { s.spin(e.clientX - lastX); lastX = e.clientX; }
      };
      const onDown = (e: PointerEvent) => { s.skipIntro(); if ((e.target as Element).closest?.("button,a,select,label")) return; down = true; lastX = e.clientX; };
      const onUp = () => { down = false; };
      const onResize = () => { s.resize(); onScroll(); };
      const onKey = () => s.skipIntro();
      const io = new IntersectionObserver(([x]) => s.setRunning(x.isIntersecting), { rootMargin: "10%" });
      io.observe(el);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onMove, { passive: true });
      el.addEventListener("pointerdown", onDown);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      window.addEventListener("resize", onResize);
      window.addEventListener("keydown", onKey);
      onScroll();
      cleanups.push(() => {
        io.disconnect();
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("keydown", onKey);
        s.dispose();
      });
    }).catch(() => { setNoGL(true); setReady(true); });

    return () => { dead = true; window.clearTimeout(fallback); cleanups.forEach((f) => f()); scene.current = null; };
  }, []);

  return (
    <div ref={root} className={`stage${ready ? " ready" : ""}${noGL ? " no-gl" : ""}`}>
      <div className="stage-canvas" aria-hidden="true"><canvas ref={canvas} />{noGL && <span>LUX</span>}</div>
      <div className="stage-content">
        <section className="hero" id="inicio">
          <div className="hero-foot">
            <div className="hero-copy">
              <h1>Enjoy the lux moment</h1>
              <p>Cachimbas, cócteles, terrazas y salas privadas en Rivas-Vaciamadrid.</p>
            </div>
            <BookingDock />
          </div>
        </section>
        {PARTS.map((p, i) => (
          <section className={`part${active === i + 1 ? " on" : ""}`} key={p.name} id={i === 0 ? "cachimbas" : undefined}>
            <div>
              {i === 0 && <p className="part-lead">Monta la tuya, pieza a pieza</p>}
              <h2>{p.name}</h2>
              <p className="part-price">{p.price}</p>
              <p>{p.text}</p>
              {i === 1 && <a className="btn-line" href="/carta#cachimbas">Ver todos los sabores</a>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
