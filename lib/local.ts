/** Datos del local y lógica de horarios. Fuente: shishalux.es */
export const PHONE = "+34 660 46 19 26";
export const PHONE_HREF = "tel:+34660461926";
export const EMAIL = "david.shishalux@gmail.com";
export const ADDRESS = "Av. Aurelio Álvarez, 7, 28521 Rivas‑Vaciamadrid";
export const MAPS = "https://www.google.com/maps/search/?api=1&query=Shisha+Lux%2C+Av.+Aurelio+Alvarez+7%2C+Rivas-Vaciamadrid";
export const COVER = "https://www.covermanager.com/reservation/module_restaurant/SHISHA-LUX/spanish";
export const LOGO = "https://www.shishalux.es/images/logo_transparente.webp";
export const whatsapp = (text?: string) => `https://wa.me/34660461926${text ? `?text=${encodeURIComponent(text)}` : ""}`;

// Minutos desde las 00:00 del día de apertura (25:00 = 01:00 del día siguiente). Índice 0 = domingo.
const HOURS: [number, number][] = [
  [16 * 60, 25 * 60], [17 * 60, 25 * 60], [17 * 60, 25 * 60], [17 * 60, 25 * 60],
  [17 * 60, 25 * 60], [17 * 60, 26 * 60 + 30], [16 * 60, 26 * 60 + 30],
];
export const HOURS_TABLE = [
  { label: "Lunes a jueves", hours: "17:00 – 01:00", days: [1, 2, 3, 4] },
  { label: "Viernes", hours: "17:00 – 02:30", days: [5] },
  { label: "Sábado", hours: "16:00 – 02:30", days: [6] },
  { label: "Domingo", hours: "16:00 – 01:00", days: [0] },
];
export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Fecha y minuto actuales en Madrid, sea cual sea la zona horaria del visitante. */
export function madridNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const parseDay = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(parseDay(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
export const weekday = (iso: string) => parseDay(iso).getUTCDay();
export const fmtDay = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-ES", { ...o, timeZone: "UTC" }).format(parseDay(iso));

/** Horas que se pueden pedir ese día; la disponibilidad real la confirma CoverManager. */
export function slotsFor(iso: string) {
  const [open] = HOURS[weekday(iso)];
  const now = madridNow();
  const out: string[] = [];
  const lastSlot = [5, 6].includes(weekday(iso)) ? 25 * 60 : 24 * 60 + 30;
  for (let m = open; m <= lastSlot; m += 30) if (iso !== now.iso || m > now.minutes + 15) out.push(hhmm(m));
  return out;
}

export function openStatus() {
  const { iso, minutes } = madridNow();
  const wd = weekday(iso);
  const yesterday = HOURS[(wd + 6) % 7];
  if (minutes + 1440 < yesterday[1]) return { open: true, text: `Abierto hasta las ${hhmm(yesterday[1])}`, day: (wd + 6) % 7 };
  const [o, c] = HOURS[wd];
  if (minutes >= o) return { open: true, text: `Abierto hasta las ${hhmm(c)}`, day: wd };
  return { open: false, text: `Abre hoy a las ${hhmm(o)}`, day: wd };
}
