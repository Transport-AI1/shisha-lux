import { LINKS, SYSTEM, TOOLS, contexto, type Enlace } from "@/lib/asistente";
import { validar, type Reserva } from "@/lib/reserva";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

// Modelos incluidos en el crédito gratuito mensual de Vercel AI Gateway. Si el primero falla o llega a su límite, responde el segundo.
const MODELS = [
  { model: "openai/gpt-5-mini", reasoning_effort: "low" },
  { model: "google/gemini-2.5-flash", reasoning_effort: "none" },
];
// Si Vercel dice que la IA no está activada, no se vuelve a intentar en 10 minutos y contesta el asistente propio.
let offUntil = 0;
const off = () => new Response('{"off":true}\n', { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
const GATEWAY = process.env.AI_GATEWAY_URL ?? "https://ai-gateway.vercel.sh/v1";

type Turn = { from: "lux" | "you"; text: string; booking?: Reserva };
type Call = { name: string; args: string };

// Freno sencillo por visitante (por instancia): evita que alguien gaste el crédito del mes.
const hits = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now();
  if (hits.size > 2000) hits.clear();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 3600e3);
  list.push(now);
  hits.set(ip, list);
  return list.length > 60 || list.filter((t) => now - t < 60e3).length > 10;
}

function clean(input: unknown): Turn[] | null {
  if (!Array.isArray(input)) return null;
  const turns = input.slice(-14).filter((t) => t && typeof t.text === "string" && (t.from === "you" || t.from === "lux"))
    .map((t) => ({ from: t.from, text: t.text.slice(0, t.from === "you" ? 600 : 1500), booking: t.booking } as Turn));
  while (turns.length && turns[0].from === "lux") turns.shift();
  const last = turns[turns.length - 1];
  return last?.from === "you" && last.text.trim() ? turns : null;
}

/** Las reservas ya preparadas vuelven como llamadas a la herramienta: así la IA sabe que existen y no las duplica. */
function toMessages(turns: Turn[]) {
  return turns.flatMap((t, i): object[] => {
    if (t.from === "you") return [{ role: "user", content: t.text }];
    const b = t.booking;
    if (!b) return t.text ? [{ role: "assistant", content: t.text }] : [];
    const args = { personas: Number(b.people), dia: String(b.day).slice(0, 10), hora: String(b.time).slice(0, 5), ...(b.place ? { zona: String(b.place).slice(0, 20) } : {}) };
    return [
      { role: "assistant", content: null, tool_calls: [{ id: `r${i}`, type: "function", function: { name: "preparar_reserva", arguments: JSON.stringify(args) } }] },
      { role: "tool", tool_call_id: `r${i}`, content: "Preparada. El cliente ve el botón para terminarla. Aún sin confirmar." },
    ];
  });
}

async function connect(token: string, messages: object[]) {
  let denied = 0;
  for (const m of MODELS) {
    try {
      const r = await fetch(`${GATEWAY}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...m, messages, tools: TOOLS, stream: true, max_tokens: 1500 }),
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok && r.body) return r.body;
      if ([401, 402, 403].includes(r.status)) denied++;
      console.error("asistente", m.model, r.status, (await r.text()).slice(0, 300));
    } catch (e) {
      console.error("asistente", m.model, e instanceof Error ? e.name : "error");
    }
  }
  if (denied === MODELS.length) offUntil = Date.now() + 600e3;
  return null;
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && URL.canParse(origin) && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "origen" }, { status: 403 });
  if (tooMany(req.headers.get("x-real-ip") ?? "local")) return Response.json({ error: "limite" }, { status: 429 });
  const turns = clean((await req.json().catch(() => null))?.messages);
  if (!turns) return Response.json({ error: "mensaje" }, { status: 400 });
  // En Vercel la credencial llega sola en cada petición: no hay ninguna clave guardada.
  const token = process.env.AI_GATEWAY_API_KEY ?? req.headers.get("x-vercel-oidc-token") ?? process.env.VERCEL_OIDC_TOKEN;
  if (!token || Date.now() < offUntil) return off();
  const body = await connect(token, [{ role: "system", content: SYSTEM }, { role: "system", content: contexto() }, ...toMessages(turns)]);
  if (!body) return off();

  const enc = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(ctl) {
      const send = (o: object) => ctl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      const calls: Call[] = [];
      let sent = false;
      try {
        const reader = body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          buf += done ? "\n" : dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const data = line.startsWith("data:") ? line.slice(5).trim() : "";
            if (!data || data === "[DONE]") continue;
            const d = JSON.parse(data).choices?.[0]?.delta;
            if (d?.content) { sent = true; send({ text: d.content }); }
            for (const c of d?.tool_calls ?? []) {
              const k = (calls[c.index ?? 0] ??= { name: "", args: "" });
              if (c.function?.name) k.name = c.function.name;
              k.args += c.function?.arguments ?? "";
            }
          }
          if (done) break;
        }
        let booked = false;
        for (const c of calls.filter(Boolean)) {
          let args: Record<string, unknown>;
          try { args = JSON.parse(c.args); } catch { continue; }
          if (c.name === "preparar_reserva" && !booked) {
            booked = sent = true;
            const v = validar(args);
            send(v.ok ? { booking: v.reserva } : { replace: v.error });
          } else if (c.name === "mostrar_enlace" && LINKS.includes(args.enlace as Enlace)) send({ link: args.enlace });
        }
        if (!sent) send({ fail: true });
      } catch (e) {
        console.error("asistente", "respuesta", e instanceof Error ? e.message : e);
        send({ fail: true });
      }
      ctl.close();
    },
  });
  return new Response(out, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
