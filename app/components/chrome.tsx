"use client";
import { useEffect, useState } from "react";
import { HOURS_TABLE, LOGO, openStatus } from "@/lib/local";
import { OPEN_CHAT } from "./assistant";
import { BookButton } from "./booking";

/** El logo oficial trae las letras oscuras: se conserva el diamante dorado y se aclara el texto. */
export function Logo({ alt = "Shisha Lux" }: { alt?: string }) {
  return <span className="logo-mark"><img src={LOGO} alt={alt} width={1185} height={770} /><img src={LOGO} alt="" width={1185} height={770} /></span>;
}

export function Nav() {
  const [solid, setSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const f = () => setSolid(window.scrollY > window.innerHeight * 0.6);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const links = [["#cachimbas", "Cachimbas"], ["#espacios", "Espacios"], ["/carta", "Carta"], ["#visita", "Horario y contacto"]];
  return (
    <header className={`nav${solid ? " solid" : ""}${menu ? " open" : ""}`}>
      <a className="logo" href="#inicio" onClick={() => setMenu(false)}><Logo /></a>
      <nav id="menu" aria-label="Principal">{links.map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)}>{l}</a>)}<button type="button" onClick={() => { setMenu(false); window.dispatchEvent(new Event(OPEN_CHAT)); }}>Asistente</button></nav>
      <BookButton className="btn-amber nav-book">Reservar</BookButton>
      <button type="button" className="nav-menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu((v) => !v)}>{menu ? "Cerrar" : "Menú"}</button>
    </header>
  );
}

/** Barra fija del móvil. En la portada se oculta: allí ya está la barra de reserva. */
export function MobileBook({ always = false }: { always?: boolean }) {
  const [show, setShow] = useState(always);
  useEffect(() => {
    if (always) return;
    const f = () => setShow(window.scrollY > window.innerHeight * 0.6);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, [always]);
  return <div className={`mobile-book${show ? " show" : ""}${always ? " full" : ""}`}><BookButton>Reservar mesa</BookButton></div>;
}

export function Hours() {
  const [st, setSt] = useState<ReturnType<typeof openStatus> | null>(null);
  useEffect(() => {
    const f = () => setSt(openStatus());
    f();
    const t = window.setInterval(f, 30000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="hours">
      <p className={`status${st?.open ? " is-open" : ""}`}>{st?.text ?? "\u00a0"}</p>
      <dl>{HOURS_TABLE.map((h) => <div key={h.label} className={st && h.days.includes(st.day) ? "today" : ""}><dt>{h.label}</dt><dd>{h.hours}</dd></div>)}</dl>
    </div>
  );
}
