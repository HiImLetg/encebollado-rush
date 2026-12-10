# Encebollado Rush

Clicker web de cocina costeña ambientado en Manta. El DERCA define una app estática de Vite con JavaScript y DOM. El frontend separa `auth`, `game`, `shop`, `leaderboard` y `api`. El motor procesa los clics y el temporizador en el navegador. Supabase conserva el perfil y controla las escrituras de la economía.

## Contrato de Supabase

Activa el inicio de sesión anónimo en el proyecto. La primera sesión llama a `set_nickname` para crear o actualizar el perfil. El frontend usa la URL del proyecto y una clave publishable.

| Operación | Interfaz |
| --- | --- |
| Perfil propio | Lectura de `profiles` por RLS |
| Inicio o recuperación de ronda | `start_run()` devuelve ID, hora de inicio y mejoras congeladas |
| Cierre de ronda | `finish_run(p_run_id, p_plates)` devuelve saldo, recompensa y récord |
| Compra | `buy_item(p_item)` devuelve el perfil actualizado |
| Caja | `open_fish_box()` devuelve tirada, calidad vigente, saldo y devolución |
| Top 10 | `get_leaderboard()` devuelve el mejor resultado de cada jugador |
| Actualización del ranking | Suscripción de Realtime a actualizaciones de `runs`, seguida de una nueva consulta al top 10 |

Los identificadores de compra son `knife_sharp`, `knife_big`, `auto_cut`, `plate_2`, `plate_3` y `chifle`. El servidor aplica el chifle que estaba activo al empezar la ronda. Un reintento de cierre con el mismo conteo devuelve el resultado sin volver a acreditar la recompensa.

El cierre usa la hora del servidor, limita el juego a 90 s con 5 s de margen de red y acepta hasta un plato cada 0,8 s. Este límite deja pasar conteos plausibles simulados por un cliente modificado.

## Integraciones

Cada integración va en una rama, con commit y push. Se abre un pull request a `main` y se fusiona cuando pasan las verificaciones. El frontend estático se despliega en Vercel.

## Desarrollo web

1. Ejecuta `npm ci`.
2. Copia `.env.example` a `.env.local` y configura la URL y la clave pública del proyecto.
3. Ejecuta `npm run dev`. Usa `npm run build` para generar `dist/`.

En Vercel, usa el preset Vite y configura las mismas variables `VITE_` para las compilaciones del proyecto.
