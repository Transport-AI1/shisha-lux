"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ADDRESS, HOURS_TABLE, MAPS, PHONE, openStatus, whatsapp } from "@/lib/local";
import { useBooking } from "./booking";

type Action = "book" | "vip" | "menu" | "map" | "chat";
type Msg = { from: "lux" | "you"; text: string; action?: Action };

function answer(q: string): Msg {
  const s = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const say = (text: string, action?: Action): Msg => ({ from: "lux", text, action });
  if (/osa mayor|billar|dard/.test(s)) return say("Osa Mayor es la sala VIP grande: hasta 20 personas, con billar, dardos y PlayStation 5.", "vip");
  if (/osa menor|futbolin|vip|privad|cumple/.test(s)) return say("Hay dos salas VIP. Osa Mayor, hasta 20 personas, con billar, dardos y PS5. Osa Menor, hasta 8, con tele, PS5 y futbolín.", "vip");
  if (/reserv|mesa|disponib|grupo/.test(s)) return say("Dime cuántos sois, el día y la hora, y te enseño las mesas libres.", "book");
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
  const [msgs, setMsgs] = useState<Msg[]>([{ from: "lux", text: "Hola, soy el asistente de Shisha Lux. ¿Qué quieres saber?" }]);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const f = () => setPast(window.scrollY > window.innerHeight * 0.6);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, open]);
  const ask = (q: string) => { if (q.trim()) setMsgs((m) => [...m, { from: "you", text: q.trim() }, answer(q)]); };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(text); setText(""); };
  const act = (a: Action) => {
    if (a === "book") return <button type="button" onClick={() => { setOpen(false); b.open(); }}>Buscar mesa</button>;
    if (a === "vip") return <button type="button" onClick={() => { b.setPlace("Osa Mayor"); setOpen(false); document.getElementById("reservas")?.scrollIntoView(); }}>Reservar sala VIP</button>;
    if (a === "menu") return <a href="/carta">Abrir la carta</a>;
    if (a === "map") return <a href={MAPS} target="_blank" rel="noreferrer">Cómo llegar</a>;
    return <a href={whatsapp()} target="_blank" rel="noreferrer">Abrir WhatsApp</a>;
  };
  return (
    <div className={`assistant${past || open ? "" : " away"}`}>
      {open && (
        <section className="chat" aria-label="Asistente de Shisha Lux" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <div className="chat-log" aria-live="polite">
            {msgs.map((m, i) => <div key={i} className={`msg ${m.from}`}>{m.text}{m.action && act(m.action)}</div>)}
            <div ref={end} />
          </div>
          <div className="chat-quick">{["Horario", "Salas VIP", "Cachimbas", "Cómo llegar"].map((q) => <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}</div>
          <form onSubmit={submit}>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe tu pregunta" aria-label="Tu pregunta" />
            <button>Enviar</button>
          </form>
        </section>
      )}
      <button type="button" className="chat-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Cerrar" : "¿Dudas?"}</button>
    </div>
  );
}
