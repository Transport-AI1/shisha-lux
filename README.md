# Shisha Lux

Web de Shisha Lux (Rivas-Vaciamadrid): portada 3D, motor de reservas y carta.

- `lib/hookah-scene.ts`: escena 3D (three.js). Las cachimbas se generan por código, sin modelos externos.
- `app/components/booking.tsx`: motor de reservas. Hasta 8 personas abre CoverManager con día, hora y personas ya elegidos. Grupos de 9 o más y salas VIP van a WhatsApp con el mensaje escrito.
- `lib/carta.ts`: platos y precios.
- `lib/local.ts`: horarios, teléfono, dirección y enlaces.

## Desarrollo
    npm install
    npm run dev

## Producción
    npm run build

Variables opcionales, solo para las valoraciones de la carta: `DATABASE_URL`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Sin ellas, las estrellas no se muestran.

Antes de publicar: confirmar con Shisha Lux el uso de sus fotos y logo, y quitar `robots: noindex` de `app/layout.tsx`.
