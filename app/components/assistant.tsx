"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ADDRESS, HOURS_TABLE, MAPS, PHONE, fmtDay, openStatus, whatsapp } from "@/lib/local";
import { useBooking, type Place } from "./booking";

type Action = "book" | "vip" | "menu" | "map" | "chat";
type Reserva = { people: number; day: string; time: string; place: Place | null };
type Msg = { from: "lux" | "you"; text: string; action?: Action; booking?: Reserva };
const LINK: Record<string, Action> = { carta: "menu", mapa: "map", whatsapp: "chat" };
const HELLO: Msg = { from: "lux", text: "Hola, soy el asistente de Shisha Lux. Pregúntame lo que quieras o dime cuántos sois, qué día y a qué hora, y te preparo la reserva." };
const SAVED = "lux-chat";
export const OPEN_CHAT = "lux:chat";
const IDEAS = [
  ["Reservar mesa", "Quiero reservar una mesa"],
  ["Qué pedir", "Es mi primera vez, ¿qué cachimba y qué cóctel me recomiendas?"],
  ["Plan para un grupo", "Somos un grupo grande, ¿qué sala nos va mejor?"],
  ["Ver un partido", "¿Se puede ver el fútbol ahí?"],
];

/** Respuestas de reserva: solo si la IA no está disponible. */
function answer(q: string): Msg {
  const s = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const say = (text: string, action?: Action): Msg => ({ from: "lux", text, action });
  if (/osa mayor|billar|dard/.test(s)) return say("Osa Mayor es la sala VIP grande: hasta 20 personas, con billar, dardos y PlayStation 5.", "vip");
  if (/osa menor|futbolin|vip|privad|cumple/.test(s)) return say("Hay dos salas VIP. Osa Mayor, hasta 20 personas, con billar, dardos y PS5. Osa Menor, hasta 8, con tele, PS5 y futbolín.", "vip");
  if (/reserv|mesa|disponib|grupo/.test(s)) return say("Elige cuántos sois, el día y la hora, y te enseño las mesas libres.", "book");
  if (/horar|abri|abre|cerr|cierr|cuando/.test(s)) return say(`${openStatus().text}.\n\n${HOURS_TABLE.map((h) => `${h.label}: ${h.hours}`).join("\n")}`);
  if (/donde|direc|ubic|llegar|aparc/.test(s)) return say(`Estamos en ${ADDRESS}.`, "map");
  if (/futbol|partido|liga|champions/.test(s)) return say("Los partidos se ven en la Sala Lux, que tiene 5 pantallas. En los grandes conviene reservar.", "book");
  if (/cachimb|shisha|sabor|tabaco/.test(s)) return say("Las cachimbas de sabores rubios y nuevos sabores cuestan 15 €. Las Black y Lux Fusión, 18 €.", "menu");
  if (/comida|hambur|carta|comer|pizza|bebida|coctel|cocktail|mojito|precio|batido/.test(s)) return say("Hay pizzas, hamburguesas, cócteles, mojitos, batidos y mucho más. En la carta tienes todos los precios.", "menu");
  return say(`Eso prefiero que te lo confirme el equipo. Escríbeles o llama al ${PHONE}.`, "chat");
}

export default function Assistant() {
  const b = useBooking();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([HELLO]);
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const f = () => setPast(window.scrollY > window.innerHeight * 0.6);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const [status, setStatus] = useState("");
  useEffect(() => { if (open) setStatus(openStatus().text); }, [open]);
  useEffect(() => {
    const f = () => setOpen(true);
    window.addEventListener(OPEN_CHAT, f);
    return () => window.removeEventListener(OPEN_CHAT, f);
  }, []);
  const reset = () => { setMsgs([HELLO]); try { sessionStorage.removeItem(SAVED); } catch {} };
  // La conversación sigue al pasar de la portada a la carta; se borra al cerrar la pestaña.
  useEffect(() => {
    try { const s = JSON.parse(sessionStorage.getItem(SAVED) ?? "null"); if (Array.isArray(s) && s.length > 1) setMsgs(s); } catch {}
  }, []);
  useEffect(() => { if (!busy && msgs.length > 1) try { sessionStorage.setItem(SAVED, JSON.stringify(msgs.slice(-30))); } catch {} }, [msgs, busy]);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [msgs, open, busy]);

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    const history: Msg[] = [...msgs, { from: "you", text: q }];
    let reply: Msg = { from: "lux", text: "" };
    const show = () => setMsgs([...history, reply]);
    setMsgs(history); setText(""); setBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history.slice(-14) }) });
      if (!r.ok || !r.body) throw new Error(String(r.status));
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        buf += done ? "\n" : dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.fail) throw new Error("fail");
          if (e.text) reply = { ...reply, text: (reply.text + e.text).replace(/\*\*/g, "") };
          if (e.replace) reply = { from: "lux", text: e.replace };
          if (e.link) reply = { ...reply, action: LINK[e.link] };
          if (e.booking) { reply = { from: "lux", text: "", booking: e.booking }; b.prepare(e.booking); }
          show();
        }
        if (done) break;
      }
      if (!reply.text && !reply.booking) throw new Error("vacío");
    } catch { reply = answer(q); show(); }
    setBusy(false);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(text); };
  const act = (a: Action) => {
    if (a === "book") return <button type="button" onClick={() => { setOpen(false); b.open(); }}>Buscar mesa</button>;
    if (a === "vip") return <a href="/#reservas" onClick={() => { b.setPlace("Osa Mayor"); setOpen(false); }}>Reservar sala VIP</a>;
    if (a === "menu") return <a href="/carta">Abrir la carta</a>;
    if (a === "map") return <a href={MAPS} target="_blank" rel="noreferrer">Cómo llegar</a>;
    return <a href={whatsapp()} target="_blank" rel="noreferrer">Abrir WhatsApp</a>;
  };
  // Solo la última reserva preparada se puede abrir: las anteriores quedan sustituidas.
  const current = msgs.reduce((last, m, i) => (m.booking ? i : last), -1);
  const card = (r: Reserva, live: boolean) => {
    const team = r.people > 8 || r.place === "Osa Mayor" || r.place === "Osa Menor";
    return (
      <div className={`chat-book${live ? "" : " old"}`}>
        <b>{r.people} {r.people === 1 ? "persona" : "personas"}, {r.time}</b>
        <span>{fmtDay(r.day, { weekday: "long", day: "numeric", month: "long" })}{r.place ? ` · ${r.place}` : ""}</span>
        {live ? <>
          <button type="button" onClick={() => { b.prepare(r); setOpen(false); b.open(); }}>{team ? "Pedir por WhatsApp" : "Ver mesas y confirmar"}</button>
          <small>{team ? "El equipo te confirma por WhatsApp." : "Falta poner tu nombre y confirmar en la siguiente pantalla."}</small>
        </> : <small>Sustituida por la nueva.</small>}
      </div>
    );
  };
  return (
    <div className={`assistant${open ? " open" : past ? "" : " away"}`}>
      {open && (
        <section className="chat" aria-label="Asistente de Shisha Lux" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <header className="chat-head">
            <div><b>Asistente Lux</b><small>{status}</small></div>
            {msgs.length > 1 && <button type="button" disabled={busy} onClick={reset}>Empezar de nuevo</button>}
            <button type="button" className="chat-x" onClick={() => setOpen(false)}>Cerrar</button>
          </header>
          <div className="chat-log" aria-live="polite" aria-busy={busy} ref={log}>
            {msgs.map((m, i) => <div key={i} className={`msg ${m.from}`}>{m.text}{m.booking && card(m.booking, i === current)}{m.action && act(m.action)}</div>)}
            {busy && msgs[msgs.length - 1].from === "you" && <div className="msg lux typing" role="status" aria-label="Escribiendo"><i /><i /><i /></div>}
          </div>
          {msgs.length === 1 && <div className="chat-quick">{IDEAS.map(([l, q]) => <button type="button" key={l} onClick={() => ask(q)}>{l}</button>)}</div>}
          <form onSubmit={submit}>
            <input autoFocus value={text} maxLength={600} onChange={(e) => setText(e.target.value)} placeholder="Escribe tu pregunta" aria-label="Tu pregunta" />
            <button disabled={busy}>Enviar</button>
          </form>
          <p className="chat-note">Responde una IA y puede equivocarse. No escribas datos personales.</p>
        </section>
      )}
      <button type="button" className="chat-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>Asistente</button>
    </div>
  );
}
