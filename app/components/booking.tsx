"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { COVER, PHONE, PHONE_HREF, addDays, fmtDay, madridNow, slotsFor, whatsapp } from "@/lib/local";

export type Place = "Sala Lux" | "Terraza Garden" | "Terraza Summer" | "Osa Mayor" | "Osa Menor";
export const VIP_CAPACITY: Partial<Record<Place, number>> = { "Osa Mayor": 20, "Osa Menor": 8 };
const PLACES: Place[] = ["Sala Lux", "Terraza Garden", "Terraza Summer", "Osa Mayor", "Osa Menor"];

type Booking = {
  people: number; day: string; time: string; place: Place | null; days: string[]; slots: string[];
  setPeople: (n: number) => void; setDay: (d: string) => void; setTime: (t: string) => void; setPlace: (p: Place | null) => void;
  prepare: (r: { people: number; day: string; time: string; place: Place | null }) => void;
  open: () => void; needsTeam: boolean; message: string;
};
const Ctx = createContext<Booking | null>(null);
export const useBooking = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBooking fuera de BookingProvider");
  return c;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const personas = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

export function BookingProvider({ children }: { children: ReactNode }) {
  const [days, setDays] = useState<string[]>([]);
  const [people, setPeopleRaw] = useState(2);
  const [day, setDay] = useState("");
  const [wanted, setTime] = useState("21:00");
  const [place, setPlaceRaw] = useState<Place | null>(null);
  const [dialog, setDialog] = useState(false);

  // Las fechas dependen del reloj del visitante: se calculan tras montar.
  useEffect(() => {
    const today = madridNow().iso;
    const list = Array.from({ length: 21 }, (_, i) => addDays(today, i)).filter((d) => slotsFor(d).length > 0);
    setDays(list);
    setDay(list[0]);
  }, []);

  const slots = useMemo(() => (day ? slotsFor(day) : []), [day]);
  const time = slots.includes(wanted) ? wanted : slots[0] ?? wanted;

  const setPeople = (n: number) => {
    setPeopleRaw(n);
    const max = place ? VIP_CAPACITY[place] : undefined;
    if (max && n > max) setPlaceRaw(null);
  };
  const setPlace = (p: Place | null) => {
    setPlaceRaw(p);
    const max = p ? VIP_CAPACITY[p] : undefined;
    if (max && people > max) setPeopleRaw(max);
  };

  // Lo usa el asistente: cambia la única reserva en curso, no crea otra.
  const prepare: Booking["prepare"] = (r) => { setPeopleRaw(r.people); setDay(r.day); setTime(r.time); setPlaceRaw(r.place); };

  const needsTeam = people > 8 || Boolean(place && VIP_CAPACITY[place]);
  const message = day
    ? `Hola, me gustaría reservar en Shisha Lux${place ? ` (${place})` : ""} para ${personas(people)}, el ${fmtDay(day, { weekday: "long", day: "numeric", month: "long" })} a las ${time}. ¿Tenéis disponibilidad?`
    : "Hola, me gustaría reservar en Shisha Lux.";

  return (
    <Ctx.Provider value={{ people, day, time, place, days, slots, setPeople, setDay, setTime, setPlace, prepare, open: () => setDialog(true), needsTeam, message }}>
      {children}
      {dialog && day && <BookingDialog onClose={() => setDialog(false)} />}
    </Ctx.Provider>
  );
}

const dayLabel = (d: string, i: number) => (i === 0 && d === madridNow().iso ? "Hoy" : cap(fmtDay(d, { weekday: "short", day: "numeric", month: "short" })));

/** Barra compacta de la portada. */
export function BookingDock() {
  const b = useBooking();
  return (
    <form className="dock" aria-label="Reservar mesa" onSubmit={(e) => { e.preventDefault(); b.open(); }}>
      <label><span>Personas</span>
        <select value={b.people} onChange={(e) => b.setPeople(Number(e.target.value))}>
          {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label><span>Día</span>
        <select value={b.day} onChange={(e) => b.setDay(e.target.value)}>
          {b.days.length === 0 && <option value="">Hoy</option>}
          {b.days.map((d, i) => <option key={d} value={d}>{dayLabel(d, i)}</option>)}
        </select>
      </label>
      <label><span>Hora</span>
        <select value={b.time} onChange={(e) => b.setTime(e.target.value)}>
          {b.slots.length === 0 && <option>{b.time}</option>}
          {b.slots.map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      <button type="submit">Reservar</button>
    </form>
  );
}

/** Motor completo, a la vista. */
export function BookingEngine() {
  const b = useBooking();
  const strip = useRef<HTMLDivElement>(null);
  const move = (dir: number) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="engine">
      <div className="engine-fields">
        <fieldset>
          <legend>¿Cuántos sois?</legend>
          <div className="people">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button type="button" key={n} aria-pressed={b.people === n} onClick={() => b.setPeople(n)}>{n}</button>
            ))}
            {b.people < 9
              ? <button type="button" className="more" onClick={() => b.setPeople(9)}>9 o más</button>
              : <div className="stepper" role="group" aria-label="Personas del grupo">
                  <button type="button" onClick={() => b.setPeople(b.people - 1)} aria-label="Una persona menos">−</button>
                  <output>{b.people}</output>
                  <button type="button" onClick={() => b.setPeople(Math.min(60, b.people + 1))} aria-label="Una persona más">+</button>
                </div>}
          </div>
        </fieldset>
        <fieldset>
          <legend>¿Qué día?</legend>
          <div className="days-wrap">
            <div className="days" ref={strip}>
              {b.days.map((d, i) => (
                <button type="button" key={d} aria-pressed={b.day === d} onClick={() => b.setDay(d)} aria-label={fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}>
                  <small>{i === 0 && d === madridNow().iso ? "Hoy" : cap(fmtDay(d, { weekday: "short" }))}</small>
                  <b>{fmtDay(d, { day: "numeric" })}</b>
                  <small>{fmtDay(d, { month: "short" })}</small>
                </button>
              ))}
            </div>
            <div className="days-nav">
              <button type="button" onClick={() => move(-1)} aria-label="Días anteriores">←</button>
              <button type="button" onClick={() => move(1)} aria-label="Días siguientes">→</button>
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend>¿A qué hora?</legend>
          <div className="slots">
            {b.slots.map((s) => <button type="button" key={s} aria-pressed={b.time === s} onClick={() => b.setTime(s)}>{s}</button>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>¿Dónde os apetece?</legend>
          <div className="places">
            <button type="button" aria-pressed={!b.place} onClick={() => b.setPlace(null)}>Me da igual</button>
            {PLACES.map((p) => {
              const max = VIP_CAPACITY[p];
              return (
                <button type="button" key={p} aria-pressed={b.place === p} disabled={Boolean(max && b.people > max)} onClick={() => b.setPlace(p)}>
                  {p}{max && <small>VIP, hasta {max}</small>}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
      <aside className="ticket" aria-live="polite">
        <p className="ticket-people">{personas(b.people)}</p>
        <p className="ticket-time">{b.time}</p>
        <p className="ticket-day">{b.day ? cap(fmtDay(b.day, { weekday: "long", day: "numeric", month: "long" })) : "\u00a0"}</p>
        <p className="ticket-place">{b.place ?? "Cualquier zona"}</p>
        <button type="button" className="ticket-go" onClick={b.open}>{b.needsTeam ? "Pedir por WhatsApp" : "Ver disponibilidad"}</button>
        <p className="ticket-note">{b.needsTeam
          ? "Las salas VIP y los grupos de 9 o más los confirma el equipo directamente."
          : "La disponibilidad se comprueba al momento con CoverManager."}</p>
      </aside>
    </div>
  );
}

function BookingDialog({ onClose }: { onClose: () => void }) {
  const b = useBooking();
  const ref = useRef<HTMLDialogElement>(null);
  const [loaded, setLoaded] = useState(false);
  const url = `${COVER}?${new URLSearchParams({ day: b.day, people: String(b.people), hour: b.time })}`;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    document.documentElement.classList.add("locked");
    return () => document.documentElement.classList.remove("locked");
  }, []);

  return (
    <dialog ref={ref} className="booking" aria-labelledby="booking-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="booking-in">
        <header>
          <h2 id="booking-title">{personas(b.people)}, {fmtDay(b.day, { weekday: "long", day: "numeric", month: "long" })} a las {b.time}</h2>
          {b.place && !b.needsTeam && <p>Elige <b>{b.place}</b> en el campo «Zona».</p>}
          <button type="button" className="booking-close" onClick={() => ref.current?.close()}>Cerrar</button>
        </header>
        {b.needsTeam ? (
          <div className="booking-team">
            <p>{b.people > 8 ? "Los grupos de 9 o más se reservan" : `La sala ${b.place} se reserva`} hablando con el equipo. Te dejamos el mensaje escrito: solo tienes que enviarlo.</p>
            <blockquote>{b.message}</blockquote>
            <div>
              <a className="btn-amber" href={whatsapp(b.message)} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
              <a className="btn-line" href={PHONE_HREF}>Llamar al {PHONE}</a>
            </div>
          </div>
        ) : (
          <>
            <div className="booking-frame">
              {!loaded && <p role="status">Consultando mesas libres…</p>}
              <iframe src={url} title="Reserva de mesa en Shisha Lux (CoverManager)" onLoad={() => setLoaded(true)} />
            </div>
            <p className="booking-alt">¿No carga? <a href={url} target="_blank" rel="noreferrer">Ábrelo en otra pestaña</a> o <a href={whatsapp(b.message)} target="_blank" rel="noreferrer">escríbenos por WhatsApp</a>.</p>
          </>
        )}
      </div>
    </dialog>
  );
}

export function BookButton({ children = "Reservar", place, className = "btn-amber" }: { children?: ReactNode; place?: Place; className?: string }) {
  const b = useBooking();
  return <button type="button" className={className} onClick={() => { if (place) b.setPlace(place); b.open(); }}>{children}</button>;
}
