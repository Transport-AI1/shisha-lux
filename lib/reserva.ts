/** Reglas de una reserva: aforos, días y horas. Las usan la IA y las respuestas propias. */
import { addDays, fmtDay, madridNow, slotsFor } from "./local";

export const PLACES = ["Sala Lux", "Terraza Garden", "Terraza Summer", "Osa Mayor", "Osa Menor"] as const;
const VIP: Record<string, number> = { "Osa Mayor": 20, "Osa Menor": 8 };
export type Reserva = { people: number; day: string; time: string; place: (typeof PLACES)[number] | null };

/** Comprueba una reserva contra el horario y los aforos reales. */
export function validar(a: Record<string, unknown>): { ok: true; reserva: Reserva } | { ok: false; error: string } {
  const people = Number(a.personas), day = String(a.dia ?? ""), time = String(a.hora ?? "");
  const place = PLACES.find((p) => p === a.zona) ?? null;
  const no = (error: string) => ({ ok: false as const, error });
  if (!Number.isInteger(people) || people < 1 || people > 60) return no("¿Cuántos vais a ser?");
  const today = madridNow().iso;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return no("¿Qué día queréis venir?");
  if (day < today) return no("Ese día ya ha pasado. ¿Qué otro día os viene bien?");
  if (day > addDays(today, 20)) return no("Desde aquí se puede reservar con hasta 21 días de antelación. Para más adelante, escribe al equipo por WhatsApp.");
  const slots = slotsFor(day);
  const nombre = fmtDay(day, { weekday: "long", day: "numeric", month: "long" });
  if (!slots.length) return no(`Para el ${nombre} ya no se puede reservar. ¿Qué otro día os viene bien?`);
  if (!slots.includes(time)) return no(`El ${nombre} se puede reservar de ${slots[0]} a ${slots[slots.length - 1]}, cada media hora. ¿Qué hora os va bien?`);
  if (place && people > (VIP[place] ?? 60)) return no(`${place} es para un máximo de ${VIP[place]} personas.${place === "Osa Menor" && people <= 20 ? " Para vosotros iría mejor Osa Mayor, hasta 20. ¿La preparo?" : " Para un grupo así, lo mejor es hablar con el equipo por WhatsApp."}`);
  return { ok: true, reserva: { people, day, time, place } };
}
