/**
 * Asistente sin IA: entiende reservas en lenguaje normal y busca en toda la carta.
 * Responde cuando la IA no está activada o no contesta. No cuesta nada y no necesita servidor.
 */
import { sections, type Item } from "./carta";
import { ADDRESS, EMAIL, HOURS_TABLE, PHONE, addDays, fmtDay, madridNow, openStatus, slotsFor, weekday } from "./local";
import { validar, type Reserva } from "./reserva";

export type Action = "book" | "vip" | "menu" | "map" | "chat";
export type Draft = Partial<Reserva>;
export type Msg = { from: "lux" | "you"; text: string; action?: Action; booking?: Reserva; draft?: Draft; ask?: "people" | "day" | "time" };
type Reply = Omit<Msg, "from">;

export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, "").replace(/\s+/g, " ").trim();
const NUM: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20 };
const N = `(\\d{1,2}|${Object.keys(NUM).sort((a, b) => b.length - a.length).join("|")})`;
const num = (s: string) => NUM[s] ?? Number(s);
const DAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const euros = (p?: string) => (p && /\d/.test(p) ? Number(p.replace(/[^\d,]/g, "").replace(",", ".")) : null);
const money = (n: number) => `${n.toFixed(2).replace(".", ",").replace(",00", "")} €`;

/* ---------- Reservas ---------- */

function findDay(s: string): string | undefined {
  const today = madridNow().iso, year = Number(today.slice(0, 4));
  const date = (d: number, m: number) => {
    const iso = (y: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (d < 1 || m < 1 || m > 12 || d > new Date(Date.UTC(year, m, 0)).getUTCDate()) return undefined;
    return iso(year) >= today ? iso(year) : iso(year + 1);
  };
  if (/nochevieja|fin de ano/.test(s)) return date(31, 12);
  if (/ano nuevo/.test(s)) return date(1, 1);
  if (/nochebuena/.test(s)) return date(24, 12);
  let m = s.match(new RegExp(`\\b(\\d{1,2}) (?:de )?(${MONTHS.join("|")})\\b`));
  if (m) return date(Number(m[1]), MONTHS.indexOf(m[2]) + 1);
  m = s.match(/\b(\d{1,2})[/-](\d{1,2})\b/);
  if (m) return date(Number(m[1]), Number(m[2]));
  if (/pasado manana/.test(s)) return addDays(today, 2);
  if (/\b(hoy|esta (noche|tarde)|ahora)\b/.test(s)) return today;
  if (/\bmanana\b/.test(s.replace(/(de|por) la manana/g, ""))) return addDays(today, 1);
  const wd = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s));
  if (wd >= 0) {
    let n = (wd - weekday(today) + 7) % 7;
    if (n === 0 && /(que viene|proximo|siguiente)/.test(s)) n = 7;
    return addDays(today, n);
  }
  m = s.match(/\b(?:el|dia) (?:dia )?(\d{1,2})\b(?! ?(?:€|euros|personas))/);
  if (m) {
    const d = Number(m[1]), [, mo, da] = today.split("-").map(Number);
    return d >= da ? date(d, mo) : date(d, (mo % 12) + 1);
  }
}

function findTime(s: string, asked: boolean): string | undefined {
  const m = s.match(/\b(\d{1,2})[:.](\d{2})\b/) ?? s.match(/\b(\d{1,2}) ?h(?:oras)?\b()/)
    ?? s.match(new RegExp(`\\b(?:a|sobre|tipo|para|mejor|hasta|desde) (?:eso de )?las? ${N}( y media| y cuarto| menos cuarto)?(?![\\w%])`))
    ?? s.match(new RegExp(`\\b${N}( y media| y cuarto)? de la (?:noche|tarde|madrugada)`))
    ?? s.match(new RegExp(`\\blas ${N}( y media| y cuarto)?\\b`))
    ?? (asked ? s.match(new RegExp(`^(?:pues |vale |a )*${N}( y media| y cuarto)?$`)) : null);
  if (/\bmedianoche\b/.test(s)) return "00:00";
  if (!m) return undefined;
  let h = num(m[1]), min = /^\d+$/.test(m[2] ?? "") ? Number(m[2]) : /media/.test(m[2] ?? "") ? 30 : /y cuarto/.test(m[2] ?? "") ? 15 : 0;
  if (/menos cuarto/.test(m[2] ?? "")) { h -= 1; min = 45; }
  if (h > 24 || min > 59) return undefined;
  if (h === 12 && !/mediodia|manana/.test(s)) h = 0;
  else if (h >= 2 && h <= 11 && !/de la (manana|madrugada)/.test(s)) h += 12;
  return `${String(h % 24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function findPeople(s: string, asked: boolean): number | undefined {
  let m = s.match(new RegExp(`\\b${N} (?:amig[oa]s|colegas|companer[oa]s) y yo\\b`)) ?? s.match(new RegExp(`\\byo y ${N}\\b`));
  if (m) return num(m[1]) + 1;
  m = s.match(new RegExp(`\\b${N} ?(?:personas?|pax|amig[oa]s|colegas|adultos|gente|comensales|invitados|companer[oa]s|chic[oa]s)\\b`))
    ?? s.match(new RegExp(`\\b(?:somos|seremos|seriamos|vamos|iremos|iriamos|venimos|vendremos|estaremos|mesa de|grupo de|mesa para|reserva para|reservar para|para) (?:a ser |unos |unas |ir |solo |ya )*${N}\\b(?! ?(?:de |:|/|h\\b|horas?|€|euros|chupitos?|cachimbas?|${MONTHS.join("|")}))`));
  if (m) return num(m[1]);
  if (/en pareja|(mi|la) (novia|novio|pareja|mujer|marido|chica|chico) y yo|con mi (novia|novio|pareja|mujer|marido)|los dos\b/.test(s)) return 2;
  if (/\b(solo yo|voy solo|voy sola|para mi solo|yo solo|yo sola)\b/.test(s)) return 1;
  if (asked) { m = s.match(new RegExp(`^(?:pues |vale |somos |unos )*${N}$`)); if (m) return num(m[1]); }
}

const findPlace = (s: string): Reserva["place"] | undefined =>
  /osa mayor/.test(s) ? "Osa Mayor" : /osa menor/.test(s) ? "Osa Menor" : /garden/.test(s) ? "Terraza Garden" : /summer/.test(s) ? "Terraza Summer"
    : /(en|zona|la) sala lux/.test(s) ? "Sala Lux" : /(me|nos) da igual|cualquier zona|donde sea/.test(s) ? null : undefined;

const same = (a: Reserva, b: Reserva) => a.people === b.people && a.day === b.day && a.time === b.time && a.place === b.place;
const longDay = (d: string) => fmtDay(d, { weekday: "long", day: "numeric", month: "long" });

function reserve(d: Draft, prev?: Reserva): Reply {
  const { people, day, time } = d;
  if (people && day && time) {
    const v = validar({ personas: people, dia: day, hora: time, zona: d.place });
    if (!v.ok) {
      const slots = day && day >= madridNow().iso ? slotsFor(day) : [];
      if (day < madridNow().iso || day > addDays(madridNow().iso, 20) || !slots.length) return { text: v.error, draft: { ...d, day: undefined }, ask: "day" };
      if (!slots.includes(time)) return { text: v.error, draft: { ...d, time: undefined }, ask: "time" };
      return { text: v.error, draft: { ...d, place: undefined }, ...(people > 20 ? { action: "chat" as const } : {}) };
    }
    if (prev && same(prev, v.reserva)) return { text: "Esa reserva ya la tienes preparada aquí arriba, no hace falta hacerla otra vez. Pulsa el botón para terminarla o dime qué quieres cambiar." };
    return { text: "", booking: v.reserva };
  }
  const need = [!people && "cuántos sois", !day && "qué día", !time && "a qué hora"].filter(Boolean) as string[];
  const got = [people && `${people} ${people === 1 ? "persona" : "personas"}`, day && longDay(day), time && `a las ${time}`].filter(Boolean).join(", ");
  const list = need.length > 1 ? `${need.slice(0, -1).join(", ")} y ${need[need.length - 1]}` : need[0];
  let hint = "";
  if (day && !time) {
    const slots = slotsFor(day);
    if (day > addDays(madridNow().iso, 20) || !slots.length) return reserve({ ...d, people: people ?? 2, time: "21:00" });
    hint = ` Se puede reservar de ${slots[0]} a ${slots[slots.length - 1]}.`;
  }
  return { text: `${got ? `Perfecto: ${got}. Dime` : "Claro. Dime"} ${list}.${hint}`, draft: d, ask: !people ? "people" : !day ? "day" : "time" };
}

/* ---------- Carta ---------- */

const ALL = sections.flatMap((s) => s.items.map((item) => ({ item, sec: s.id, hay: plain(`${item.name} ${item.detail ?? ""} ${item.tag ?? ""}`), name: plain(item.name) })));
type Row = (typeof ALL)[number];
const CATS: [RegExp, string[]][] = [
  [/hamburgues|burger/, ["hamburguesas"]], [/pizza/, ["food:pizza"]], [/mojito/, ["mojitos:mojito"]], [/daikiri|daiquiri/, ["mojitos:daikiri"]],
  [/cocteles?|cocktail|coctail|copa de autor/, ["cocktails"]], [/batido|milkshake/, ["milkshakes"]], [/smoothie/, ["smoothies"]],
  [/cerveza|birra|tercio|cubo/, ["cervezas"]], [/refresco|sin alcohol|cocacola|coca cola|pepsi/, ["refrescos", "smoothies"]], [/\bcafes?\b/, ["cafe"]],
  [/\btes?\b(?! (gusta|pido|digo|llamo))|infusion/, ["te"]], [/\bvinos?\b|vermu/, ["vinos"]], [/botella|champ|cava/, ["botellas"]], [/chupito|licor/, ["licores"]],
  [/combinado|cubata|copas\b|ginebra|gin ?tonic|\bron\b|whisky|vodka/, ["combinados"]], [/merienda|postre|dulce|crepe|gofre|helado/, ["meriendas", "food:helado", "food:nutella"]],
  [/cachimba|\bsisha|narguile|hookah|sabor|tabaco|\bshishas?\b(?! lux)/, ["cachimbas"]], [/merch|recuerdo|carbon|cazoleta|boquilla/, ["merch"]],
  [/comida|comer|cenar|cena|picar|hambre|tapas|racion/, ["food", "hamburguesas"]], [/bebida|beber/, ["cocktails", "mojitos"]],
];
const inCat = (r: Row, c: string) => { const [id, w] = c.split(":"); return r.sec === id && (!w || r.name.includes(w)); };
const line = (i: Item) => `${i.name}: ${i.price ?? "precio a consultar"}`;
const full = (i: Item) => `${line(i)}.${i.detail && !/^Consultar/.test(i.detail) ? ` ${i.detail.replace(/\.?$/, ".")}` : ""}`;
const STOP = new Set("que cual cuales cuanto cuesta cuestan vale valen precio precios tiene teneis tienes tienen hay algo alguna alguno con sin para por los las del una uno unos unas como esta este esto eso muy mas menos quiero quisiera queria dame dime sobre carta sabor sabores lleva llevan ingredientes shisha lux cachimba cachimbas coctel cocteles cocktail pizza hamburguesa hamburguesas mojito mojitos daikiri batido cerveza cafe botella copa chupito recomiendas recomienda favor hola buenas gracias tomar pedir probar mejor puedo puede puedes nos vosotros local sitio euros barato barata caro cara tipo tipos clase gusta gustan nuevo nuevos especial persona personas noche tarde".split(" "));

const near = (a: string, b: string) => {
  if (a === b) return true;
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
};
const words = (s: string) => s.split(/[^a-z0-9#.]+/).map((w) => w.replace(/\.$/, "")).filter(Boolean);

// La carta mezcla español e inglés: se busca en los dos.
const ALSO: Record<string, string> = { fresa: "strawberry", mora: "blackberry", melon: "cantaloupe", sandia: "watermelon", pistacho: "pistachio", vainilla: "vanilla", platano: "banana", manzana: "apple" };
const FIX = ["hamburguesa", "hamburguesas", "cachimba", "cachimbas", "cerveza", "cervezas", "mojito", "mojitos", "coctel", "cocteles", "batido", "batidos", "refresco", "reserva", "reservar", "horario", "terraza"];
const fixTypos = (s: string) => s.replace(/[a-z]{6,}/g, (w) => (ALL.some((r) => r.hay.includes(w)) ? w : FIX.find((f) => near(w, f)) ?? w));

/** Platos que casan con las palabras de la pregunta; tolera una errata por palabra. `all` indica si casan todas. */
function search(s: string, pool: Row[]): { rows: Row[]; all: boolean; inName: boolean } {
  const exact = pool.filter((r) => r.name.length > 4 && r.name !== "shisha lux" && s.includes(r.name));
  if (exact.length) return { rows: exact, all: true, inName: true };
  const stem = (w: string) => w.replace(/s$/, "");
  const q = words(s).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => [stem(w), ...(ALSO[stem(w)] ? [ALSO[stem(w)]] : [])]);
  const scored = pool.map((r) => {
    const nw = words(r.name).map(stem), hw = words(r.hay).map(stem);
    const each = q.map((v) => (v.some((w) => nw.some((x) => near(w, x))) ? 3 : v.some((w) => hw.some((x) => near(w, x))) ? 1 : 0));
    return { r, pts: each.reduce<number>((t, x) => t + x, 0), all: each.every(Boolean), inName: each.includes(3) };
  }).filter((x) => x.pts);
  const max = Math.max(0, ...scored.map((x) => x.pts)), top = scored.filter((x) => x.pts === max);
  return { rows: top.map((x) => x.r), all: top.every((x) => x.all), inName: top.some((x) => x.inName) };
}

const pick = (name: string) => ALL.find((r) => r.item.name === name)?.item;
const suggest = (...names: string[]) => names.map(pick).filter((i): i is Item => Boolean(i)).map(full).join("\n");

function menu(s: string): Reply | null {
  const cats = CATS.filter(([re]) => re.test(s)).flatMap(([, c]) => c);
  const rows = cats.length ? ALL.filter((r) => cats.some((c) => inCat(r, c))) : [];
  const priced = (l: Row[]) => l.map((r) => ({ r, p: euros(r.item.price) })).filter((x): x is { r: Row; p: number } => x.p !== null && x.p > 0 && !(x.r.sec === "cachimbas" && x.p < 10)).sort((a, b) => a.p - b.p);

  const cap = s.match(/(?:menos de|hasta|maximo|por|con|tengo) (\d{1,3}) ?(?:€|euros?|pavos)/);
  if (cap) {
    const max = Number(cap[1]);
    const ok = priced(rows.length ? rows : ALL.filter((r) => ["food", "hamburguesas", "cocktails", "mojitos", "cachimbas"].includes(r.sec))).filter((x) => x.p <= max);
    if (!ok.length) return { text: `Por ${max} € o menos no veo nada de eso en la carta.`, action: "menu" };
    const top = ok.slice(-6).reverse();
    return { text: `Por ${max} € o menos tienes, por ejemplo:\n${top.map((x) => line(x.r.item)).join("\n")}`, action: "menu" };
  }
  if (/barat|economic|car[oa]\b/.test(s)) {
    const l = priced(rows.length ? rows : ALL.filter((r) => ["food", "hamburguesas"].includes(r.sec)));
    const best = /barat|economic/.test(s) ? l[0]?.p : l[l.length - 1]?.p;
    const hit = l.filter((x) => x.p === best).slice(0, 5);
    if (hit.length) return { text: `${/barat|economic/.test(s) ? "Lo más económico" : "Lo de precio más alto"}${rows.length ? "" : " para comer"}, a ${money(best)}:\n${hit.map((x) => x.r.item.name).join("\n")}`, action: "menu" };
  }

  const wantsTip = /recom|aconsej|suger|primera vez|que (pido|pedimos|tomo|tomamos|me pido)|mas (vendid|pedid|popular)|favorit|estrella|mejor(es)?\b/.test(s);
  if (wantsTip) {
    const out: string[] = [];
    if (/sin alcohol|no bebo|conduzco|embaraz/.test(s)) out.push(`Los cócteles de la casa se pueden pedir sin alcohol. Yo miraría estos:\n${suggest("Kitsune", "Tropical")}`);
    else if (/coctel|cocktail|coctail|beber|bebida|mojito/.test(s)) out.push(`Para beber, el de la casa o la degustación si queréis probar varios:\n${suggest("Shisha Lux", "Bob-Omb · degustación 3 cócteles")}`);
    if (/cachimba|shisha|sabor|fumar|tabaco/.test(s)) out.push(`Cachimba: para empezar, los sabores rubios son los de precio más ajustado, desde 15 €. Si buscas algo especial, está la Meduse Seabloom, 20 €. Solo para mayores de 18.`);
    if (/comer|comida|cena|hambre|hambur|picar|pizza/.test(s)) out.push(`Para comer:\n${suggest("Hamburguesa Lux", "Bacon Cheese Fries")}`);
    if (/dulce|postre|merienda|batido/.test(s)) out.push(`De dulce:\n${suggest("Pistachio", "Tequeños de Nutella")}`);
    if (!out.length) out.push(`Yo empezaría por aquí:\n${suggest("Hamburguesa Lux", "Shisha Lux", "Bacon Cheese Fries")}`);
    return { text: out.slice(0, 3).join("\n\n"), action: "menu" };
  }
  if (/vegetarian|vegan|sin carne/.test(s)) return { text: `Por lo que pone la carta, sin carne ni pescado tienes:\n${["Pizza Margarita", "Fingers de mozzarella", "Tequeños de queso", "Batatas dulces fritas", "Aros de cebolla"].map((n) => line(pick(n)!)).join("\n")}\n\nConfirma los ingredientes con el equipo antes de pedir${/vegan/.test(s) ? "; opciones veganas no vienen marcadas" : ""}.`, action: "chat" };

  if (/coca ?cola|\bcola\b/.test(s)) return { text: `De cola tenemos Pepsi y Pepsi Max: ${pick("Pepsi / Pepsi Max")?.price}.`, action: "menu" };
  if (/(cerveza|birra).*(sin( alcohol)?\b|0,0)/.test(s)) return { text: `Sin alcohol:\n${ALL.filter((r) => r.sec === "cervezas" && r.name.includes("0,0")).map((r) => line(r.item)).join("\n")}`, action: "menu" };
  const pool = rows.length ? rows : ALL;
  let hit = search(s, pool);
  if (!hit.rows.length && rows.length) hit = search(s, ALL);
  const found = hit.rows;
  if (found.length && found.length <= 6) {
    const flavour = found.every((r) => r.sec === "cachimbas") && !hit.inName && hit.all;
    if (flavour) return { text: `Sí, está en la carta: ${found.map((r) => `${r.item.name}, ${r.item.price}`).join("; ")}. Los sabores que quedan hoy los confirma el equipo. Solo para mayores de 18.`, action: "menu" };
    return { text: `${hit.all ? "" : "Exactamente eso no lo veo en la carta. Lo más parecido:\n"}${found.map((r) => full(r.item)).join("\n")}`, action: "menu" };
  }
  if (rows.length || found.length) {
    const l = rows.length ? rows : found;
    if (cats.includes("cachimbas") && !cats.some((c) => c !== "cachimbas")) return { text: `Cachimbas por gama:\n${l.filter((r) => (euros(r.item.price) ?? 0) >= 10).map((r) => line(r.item)).join("\n")}\n\nDime un sabor y te digo en qué gama está. Solo para mayores de 18.`, action: "menu" };
    return { text: `${l.slice(0, 9).map((r) => line(r.item)).join("\n")}${l.length > 9 ? `\ny ${l.length - 9} más en la carta.` : ""}`, action: "menu" };
  }
  return null;
}

/* ---------- Datos del local ---------- */

const hoursOn = (wd: number) => HOURS_TABLE.find((h) => h.days.includes(wd))!.hours;
const INFO: [RegExp, (s: string) => Reply][] = [
  [/alerg|celiac|gluten|lactosa|intoleran|frutos secos/, (s) => ({ text: `${/gluten|celiac/.test(s) ? "En la carta solo hay dos cervezas marcadas sin gluten: Águila sin filtrar 0,0 y Cruzcampo. Para lo demás" : "La carta no detalla los alérgenos, así que"} no te fíes de mí: confírmalo con el equipo antes de pedir.`, action: "chat" })],
  [/cancel|anul|(cambiar|modificar) (mi|la|una) reserva|ya (tengo|tenia|hice) (una |la )?reserva/, () => ({ text: `Si la reserva ya está confirmada, cámbiala o cancélala desde el mensaje de confirmación que te llegó, o llama al ${PHONE}.`, action: "chat" })],
  [/menor(es)? de|\b1[0-7] anos|mayor de edad|edad|\bdni\b|menores\b/, () => ({ text: "El tabaco y el alcohol son solo para mayores de 18. Si con menos se puede entrar a comer o tomar un refresco, confírmalo con el equipo.", action: "chat" })],
  [/perjudic|salud|(malo|mala) (para|fumar)|es (sano|sana)|nicotina|cancer|(fumar|cachimba|shisha).*\bmal[oa]\b/, () => ({ text: "Fumar perjudica la salud, también en cachimba. Si buscas opciones sin tabaco o sin nicotina, pregunta al equipo: la carta no lo indica.", action: "chat" })],
  [/osa mayor|billar|dardos?\b/, () => ({ text: "Osa Mayor es la sala VIP grande: hasta 20 personas, con billar, dardos y PlayStation 5. El precio te lo da el equipo. Dime cuántos sois, día y hora, y te preparo la petición.", action: "vip" })],
  [/osa menor|futbolin/, () => ({ text: "Osa Menor es la sala VIP pequeña: hasta 8 personas, con tele, PlayStation 5, futbolín y el aire a vuestro gusto. El precio te lo da el equipo." })],
  [/\bvips?\b|privad|cumple|despedida|play ?station|\bps5\b|\bplay\b|grupo grande|fiesta|evento/, () => ({ text: "Para grupos hay dos salas VIP privadas:\nOsa Mayor: hasta 20 personas, con billar, dardos y PS5.\nOsa Menor: hasta 8, con tele, PS5 y futbolín.\n\nDime cuántos sois, día y hora, y te preparo la petición. El precio y los extras los confirma el equipo." })],
  [/futbol|partido|\bliga\b|champions|mundial|madrid (juega|barca)|clasico\b|pantalla|\btele(s|vision)?\b/, () => ({ text: "Sí, los partidos se ven en la Sala Lux, que tiene 5 pantallas. En los grandes conviene reservar: dime cuántos sois, día y hora." })],
  [/terraza|aire libre|\bfuera\b|exterior/, () => ({ text: "Hay dos terrazas:\nTerraza Garden: verde, madera y luz baja.\nTerraza Summer: césped, tumbonas y cielo abierto.\n\nDime cuántos sois, día y hora si quieres mesa en una." })],
  [/que (salas|zonas|espacios|sitios)|sala lux|espacios|como es (el|la)/, () => ({ text: "Hay cinco espacios: Sala Lux (interior, 5 pantallas), Terraza Garden, Terraza Summer y dos salas VIP, Osa Mayor hasta 20 personas y Osa Menor hasta 8." })],
  [/festivo|navidad|nochebuena|nochevieja|ano nuevo|reyes|semana santa/, () => ({ text: "En festivos el horario puede cambiar y no lo tengo confirmado. Pregunta al equipo antes de venir.", action: "chat" })],
  [/horari|\babr(is|e|en|ir)\b|abiert|cerr(ais|ado|ar)|cierr|hasta que hora|a que hora/, (s) => {
    const day = findDay(s);
    if (day && day !== madridNow().iso) return { text: `El ${fmtDay(day, { weekday: "long" })} abre de ${hoursOn(weekday(day)).replace(" – ", " a ")}.` };
    return { text: `${openStatus().text}.\n\n${HOURS_TABLE.map((h) => `${h.label}: ${h.hours}`).join("\n")}` };
  }],
  [/aparc|parking|donde dejo el coche/, () => ({ text: `El aparcamiento no lo tengo confirmado. La dirección es ${ADDRESS}; en el mapa puedes ver la zona.`, action: "map" })],
  [/\bdonde\b|direccion|ubicac|como (llego|llegar|ir|se llega|voy)|metro|autobus|\bbus\b|\bmapa\b/, () => ({ text: `Estamos en ${ADDRESS}.`, action: "map" })],
  [/telefono|llamar|numero|contact|correo|e-?mail|whatsapp|hablar con/, () => ({ text: `Teléfono y WhatsApp: ${PHONE}.\nCorreo: ${EMAIL}.`, action: "chat" })],
  [/mascota|perro|wifi|tarjeta|efectivo|bizum|pagar|domicilio|para llevar|glovo|uber|vestir|vestimenta|chandal|musica|\bdj\b|trabaj|curriculum|descuento|oferta|promocion|silla de ruedas|accesib|fianza|anticipo|consumo minimo|minimo/, () => ({ text: "Eso no lo tengo confirmado y prefiero no inventármelo. El equipo te lo dice enseguida.", action: "chat" })],
  [/eres (una )?(ia|robot|bot|persona|humano|maquina)|quien eres|como te llamas|hablo con/, () => ({ text: "Soy el asistente automático de la web. Te ayudo con la carta, el horario, las salas y las reservas. Si prefieres hablar con una persona, el equipo está en WhatsApp.", action: "chat" })],
  [/que (puedes|sabes) hacer|ayuda|para que sirves/, () => ({ text: "Puedo preparar tu reserva, recomendarte qué pedir, decirte precios e ingredientes de la carta, el horario, las salas y cómo llegar." })],
];
const SMALL: [RegExp, string][] = [
  [/^(muchas )?gracias|^(vale|ok|okey|perfecto|genial|guay|de acuerdo)[ .!,]*(gracias)?[ .!]*$/, "¡A ti! Si necesitas algo más, aquí estoy."],
  [/^(adios|chao|hasta luego|nos vemos)/, "¡Hasta pronto!"],
  [/^(hola|buenas|buenos dias|hey|ey|que tal|hello|hi)\b/, "¡Hola! ¿Te preparo una reserva o quieres que te recomiende algo de la carta?"],
];

export function responder(q: string, history: Msg[]): Reply {
  const s = fixTypos(plain(q).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim());
  const last = [...history].reverse().find((m) => m.from === "lux");
  const prev = [...history].reverse().find((m) => m.booking)?.booking;
  const draft = last?.draft;
  if (draft && /^(no|nada|dejalo|da igual|olvidalo|cancela|paso|no gracias)\b/.test(s) && s.length < 25) return { text: "Vale, lo dejamos. Si cambias de idea, dímelo." };

  const slots: Draft = { people: findPeople(s, last?.ask === "people"), day: findDay(s), time: findTime(s, last?.ask === "time"), place: findPlace(s) };
  if (last?.ask === "day" && !slots.day) { const m = s.match(/^(?:el )?(\d{1,2})$/); if (m) slots.day = findDay(`el ${m[1]}`); }
  if (last?.ask === "people" && !slots.people) {
    const m = s.match(new RegExp(`^(?:pues |vale |unos )*${N}\\b(?! ?(?:de |[:/.h]|horas?|y (?:media|cuarto)|€|euros))`));
    if (m) slots.people = num(m[1]);
  }
  if (draft && !draft.place && /^(si|vale|ok|claro|dale|perfecto|venga)\b/.test(s) && (last?.text ?? "").includes("Osa Mayor")) slots.place = "Osa Mayor";
  const got = (["people", "day", "time", "place"] as const).filter((k) => slots[k] !== undefined);
  const merged = (base: Draft): Draft => ({ ...base, ...Object.fromEntries(got.map((k) => [k, slots[k]])) });

  const cancel = INFO[1][0].test(s);
  const wants = !cancel && /reserv|\bmesas?\b|apunt|guard(a|ame|adme)|quer(emos|ria|riamos) ir|quiero ir|vamos a ir|hay (sitio|hueco)|disponib/.test(s);
  const asks = /\?|^(que|cual|cuanto|cuanta|como|donde|teneis|hay|se puede|puedo|abris|a que)\b/.test(plain(q)) && !wants;
  if (!cancel) {
    if (draft && got.length && !(asks && got.length === 1 && INFO.some(([re]) => re.test(s)))) return reserve(merged(draft), prev);
    if (prev && !draft && got.length && !asks && (s.split(" ").length <= 5 && !wants || /mejor|cambi|al final|pon(lo|me|nos)?\b|somos|seremos|en vez|que sea|ahora|entonces|y si/.test(s))) return reserve(merged(prev), prev);
    if (wants) return reserve(merged({}), prev);
    if (!asks && got.filter((k) => k !== "place").length >= 2) return reserve(merged({}), prev);
  }
  const keep = (r: Reply): Reply => (draft ? { ...r, text: `${r.text}\n\nCuando quieras seguimos con la reserva.`, draft, ask: last?.ask } : r);

  for (const [re, t] of SMALL) if (re.test(s) && s.split(" ").length <= 4) return keep({ text: t });
  const price = /cuanto|precio|cuesta|vale\b/.test(s);
  const info = INFO.filter(([re]) => re.test(s)).slice(0, 2).map(([, f]) => f(s));
  const food = menu(s);
  // Preguntas dobles («¿abrís el domingo y qué pizzas hay?»): contesta a las dos.
  if (info.length && food && (price || CATS.some(([re]) => re.test(s))) && !INFO[0][0].test(s) && !INFO[3][0].test(s)) return keep({ text: `${info[0].text}\n\n${food.text}`, action: food.action });
  if (info.length) return keep(info.length > 1 && /\by\b/.test(s) && !INFO[0][0].test(s) ? { text: info.map((i) => i.text).join("\n\n"), action: info[0].action ?? info[1].action } : info[0]);
  if (food) return keep(food);
  if (got.length && !asks) return reserve(merged({}), prev);
  return keep({ text: `Eso no lo sé con seguridad. Puedo ayudarte con la carta, el horario, las salas o una reserva; para lo demás, escribe al equipo o llama al ${PHONE}.`, action: "chat" });
}
