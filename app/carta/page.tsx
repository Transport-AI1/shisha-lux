"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { sections } from "@/lib/carta";
import { whatsapp } from "@/lib/local";
import Assistant from "../components/assistant";
import { BookButton, BookingProvider } from "../components/booking";
import { Logo, MobileBook } from "../components/chrome";

type ItemRating = { average: number; count: number };
const PHOTOS: Record<string, string> = {
  "Hamburguesa Lux": "https://uploads.etersystem.es/uploads/601473067dd7285466040.32099615.jpeg",
  "Spicy Chicken": "https://uploads.etersystem.es/uploads/122902067dd7740a49984.36389273.jpeg",
  "La Serrana": "https://uploads.etersystem.es/uploads/221205667dd79e6c51f25.33729097.jpeg",
};
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export default function CartaPage() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(sections[0].id);
  // Las valoraciones solo se enseñan si la base de datos responde.
  const [rated, setRated] = useState(false);
  const [ratings, setRatings] = useState<Record<string, ItemRating>>({});
  const [mine, setMine] = useState<Record<string, number>>({});
  const [signedIn, setSignedIn] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/menu-ratings").then((r) => r.json()).then((d) => {
      if (!d.ok) return;
      setRated(true); setRatings(d.ratings ?? {}); setMine(d.myRatings ?? {}); setSignedIn(Boolean(d.signedIn));
    }).catch(() => {});
  }, []);

  async function rate(category: string, item: string, rating: number) {
    if (!signedIn) { void signIn("google", { callbackUrl: "/carta" }); return; }
    const key = `${category}:${item}`;
    if (mine[key]) return;
    setSending(key); setNotice("");
    try {
      const r = await fetch("/api/menu-ratings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category, item, rating }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo guardar la valoración.");
      setRatings((o) => ({ ...o, [key]: d.rating })); setMine((o) => ({ ...o, [key]: rating })); setNotice("Gracias por valorar.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "No se pudo guardar la valoración."); }
    finally { setSending(null); }
  }

  const shown = useMemo(() => {
    const q = plain(query.trim());
    if (!q) return sections;
    return sections.map((s) => ({ ...s, items: plain(s.name).includes(q) ? s.items : s.items.filter((i) => plain(`${i.name} ${i.detail ?? ""} ${i.tag ?? ""}`).includes(q)) })).filter((s) => s.items.length);
  }, [query]);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); }), { rootMargin: "-25% 0px -70% 0px" });
    document.querySelectorAll(".menu-section").forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [shown]);
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".menu-cats");
    const a = bar?.querySelector<HTMLElement>(`[href="#${active}"]`);
    if (bar && a) bar.scrollTo({ left: a.offsetLeft - bar.clientWidth / 2 + a.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  return (
    <BookingProvider>
      <header className="nav solid menu-top">
        <Link className="logo" href="/"><Logo alt="Shisha Lux, volver al inicio" /></Link>
        <nav aria-label="Principal"><Link href="/">Inicio</Link><Link href="/#espacios">Espacios</Link><Link href="/#visita">Horario y contacto</Link></nav>
        <BookButton className="btn-amber nav-book">Reservar</BookButton>
      </header>
      <main className="menu">
        <div className="menu-head">
          <h1>La carta</h1>
          <div>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Busca un sabor, un cóctel, un plato" aria-label="Buscar en la carta" />
            <button type="button" className="btn-text" onClick={() => window.print()}>Imprimir o guardar en PDF</button>
          </div>
        </div>
        <nav className="menu-cats" aria-label="Categorías">
          {shown.map((s) => <a key={s.id} href={`#${s.id}`} aria-current={active === s.id ? "true" : undefined}>{s.name}</a>)}
        </nav>
        {shown.map((s) => (
          <section className="menu-section" id={s.id} key={s.id}>
            <div className="menu-title"><h2>{s.name}</h2>{s.intro && <p>{s.intro}</p>}</div>
            <ul>
              {s.items.map((it) => {
                const key = `${s.id}:${it.name}`, r = ratings[key];
                return (
                  <li key={it.name}>
                    {PHOTOS[it.name] && <img src={PHOTOS[it.name]} alt={it.name} loading="lazy" />}
                    <h3>{it.name}{it.tag && <em>{it.tag}</em>}</h3>
                    <b>{it.price ?? "Consultar"}</b>
                    {it.detail && it.detail !== "Consultar precio." && <p>{it.detail}</p>}
                    {rated && (
                      <div className="stars" role="group" aria-label={`Valorar ${it.name}`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button type="button" key={n} className={n <= Math.round(r?.average ?? 0) ? "on" : ""} aria-label={`${n} de 5`} disabled={sending === key || Boolean(mine[key])} onClick={() => rate(s.id, it.name, n)}>★</button>
                        ))}
                        <small>{r ? `${r.average.toFixed(1)} (${r.count})` : "Sin votos"}</small>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!shown.length && <p className="menu-none">No encontramos «{query}» en la carta. Prueba con otra palabra o <a href={whatsapp()} target="_blank" rel="noreferrer">pregúntanos por WhatsApp</a>.</p>}
        {notice && <p className="menu-notice" role="status">{notice}</p>}
      </main>
      <footer className="foot">
        <p>Los precios y sabores pueden cambiar. Confirma cualquier detalle con el equipo.</p>
        <p>Venta y consumo de tabaco y alcohol solo para mayores de 18 años. Fumar perjudica la salud.</p>
      </footer>
      <MobileBook always />
      <Assistant />
    </BookingProvider>
  );
}
