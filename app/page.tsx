import Assistant from "./components/assistant";
import { BookButton, BookingEngine, BookingProvider, type Place } from "./components/booking";
import { Hours, MobileBook, Nav } from "./components/chrome";
import Stage from "./components/stage";
import { ADDRESS, EMAIL, MAPS, PHONE, PHONE_HREF, whatsapp } from "@/lib/local";
import { sections } from "@/lib/carta";

const IMG = "https://www.shishalux.es/images/";
const SPACES: { place: Place; img: string; text: string; cls: string; note?: string }[] = [
  { place: "Osa Mayor", img: "IMG-20240715-WA0084.webp", cls: "mayor", note: "Sala VIP, hasta 20 personas", text: "Billar, dardos y PlayStation 5 para vosotros solos." },
  { place: "Terraza Garden", img: "terraza_garden_nuevo.jpeg", cls: "garden", text: "Verde, madera y luz baja. El sitio para un buen mojito." },
  { place: "Terraza Summer", img: "terraza_summer.webp", cls: "summer", text: "Césped, tumbonas y cielo abierto." },
  { place: "Osa Menor", img: "IMG-20240707-WA0040.webp", cls: "menor", note: "Sala VIP, hasta 8 personas", text: "Tele, PlayStation 5, futbolín y el aire a vuestro gusto." },
  { place: "Sala Lux", img: "sala_lux.webp", cls: "sala", text: "Mármol negro, neón azul y 5 pantallas para los días de partido." },
];
const cocktails = sections.find((s) => s.id === "cocktails")!.items.slice(0, 7);

export default function Home() {
  return (
    <BookingProvider>
      <Nav />
      <main>
        <Stage />

        <section className="reserve" id="reservas">
          <h2>Reserva tu mesa</h2>
          <BookingEngine />
        </section>

        <section className="spaces" id="espacios">
          <h2>Cinco sitios donde quedarse</h2>
          <div className="spaces-grid">
            {SPACES.map((s) => (
              <article key={s.place} className={s.cls}>
                <div className="frame"><img src={IMG + s.img} alt={`${s.place} de Shisha Lux`} loading="lazy" /></div>
                <h3>{s.place}</h3>
                {s.note && <p className="note">{s.note}</p>}
                <p>{s.text}</p>
                <BookButton place={s.place} className="btn-text">Reservar aquí</BookButton>
              </article>
            ))}
          </div>
        </section>

        <section className="drinks">
          <div className="drinks-head">
            <h2>Cócteles de la casa</h2>
            <p>Todos se pueden pedir sin alcohol.</p>
            <a className="btn-line" href="/carta">Ver la carta completa</a>
          </div>
          <ul>{cocktails.map((c) => <li key={c.name}><h3>{c.name}</h3><p>{c.detail}</p><b>{c.price}</b></li>)}</ul>
        </section>

        <section className="visit" id="visita">
          <Hours />
          <div className="contact">
            <h2>Nos vemos en Rivas</h2>
            <a className="address" href={MAPS} target="_blank" rel="noreferrer">{ADDRESS}</a>
            <ul>
              <li><a href={MAPS} target="_blank" rel="noreferrer">Cómo llegar</a></li>
              <li><a href={whatsapp()} target="_blank" rel="noreferrer">WhatsApp</a></li>
              <li><a href={PHONE_HREF}>{PHONE}</a></li>
              <li><a href={`mailto:${EMAIL}`}>{EMAIL}</a></li>
            </ul>
          </div>
        </section>
      </main>
      <footer className="foot">
        <p>Shisha Lux, Rivas-Vaciamadrid</p>
        <p>Venta y consumo de tabaco y alcohol solo para mayores de 18 años. Fumar perjudica la salud.</p>
      </footer>
      <MobileBook />
      <Assistant />
    </BookingProvider>
  );
}
