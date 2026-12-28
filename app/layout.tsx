import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Unbounded } from "next/font/google";
import "./globals.css";

const display = Unbounded({ subsets: ["latin"], weight: ["200", "300", "500"], variable: "--display" });
const text = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--text" });

export const metadata: Metadata = {
  title: "Shisha Lux | Cachimbas, cócteles y salas VIP en Rivas",
  description: "Reserva mesa en Shisha Lux, Rivas-Vaciamadrid: cachimbas, cócteles, terrazas y salas VIP con billar y PlayStation 5.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#03060b", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es" className={`${display.variable} ${text.variable}`}><body>{children}</body></html>;
}
