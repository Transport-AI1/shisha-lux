# Shisha Lux

Web de Shisha Lux (Rivas-Vaciamadrid): portada 3D, motor de reservas y carta.

- `lib/hookah-scene.ts`: escena 3D (three.js). Las cachimbas se generan por código, sin modelos externos.
- `app/components/booking.tsx`: motor de reservas. Hasta 8 personas abre CoverManager con día, hora y personas ya elegidos. Grupos de 9 o más y salas VIP van a WhatsApp con el mensaje escrito.
- `app/components/assistant.tsx`, `app/api/chat/route.ts` y `lib/asistente.ts`: asistente con IA. Lee la carta y el horario de `lib/`, así que se actualiza solo al cambiarlos. La IA usa el crédito gratuito de Vercel AI Gateway, sin claves, pero Vercel pide registrar una tarjeta para activarlo. Mientras no esté activada, o si se agota, contesta `lib/respuestas.ts`, que busca en la carta y entiende reservas sin coste. Prepara la reserva y el cliente la confirma en CoverManager. Las reglas de reserva están en `lib/reserva.ts`.
- `lib/carta.ts`: platos y precios.
- `lib/local.ts`: horarios, teléfono, dirección y enlaces.

## Desarrollo
    npm install
    npm run dev

## Producción
    npm run build

Variables opcionales, solo para las valoraciones de la carta: `DATABASE_URL`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Sin ellas, las estrellas no se muestran.

Antes de publicar: confirmar con Shisha Lux el uso de sus fotos y logo, y quitar `robots: noindex` de `app/layout.tsx`.
