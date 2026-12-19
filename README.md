# ipher Chat (servicio propio con Firebase)

Chat independiente de Google Chat: acceso con correo y contraseña (o con Google), una llave personal por cuenta y mensajes cifrados.
Se guarda todo en Firestore (la base de datos de Firebase). Es una página estática: no necesita servidor.

## Puesta en marcha (una sola vez)

1. **Proyecto**: en https://console.firebase.google.com crea un proyecto (o usa uno existente). El plan gratuito (Spark) alcanza.
2. **Formas de entrar**: Authentication → Comenzar → Método de acceso. Habilita **Correo electrónico/contraseña** (solo el primer interruptor)
   y, si lo quieres, también **Google** (elige un correo de asistencia). Guarda cada uno.
3. **Base de datos**: Firestore Database → Crear base de datos → modo producción → elige región.
   Luego pestaña **Reglas** → borra todo, pega el contenido de `firestore.rules` → **Publicar**.
4. **Configuración de la app**: Configuración del proyecto (⚙) → Tus apps → icono Web `</>` → registra la app → copia el objeto `firebaseConfig`
   y pégalo en `public/firebase-config.js`. (Estos valores no son secretos; la seguridad la dan las reglas del paso 3.)
5. **Dominio autorizado**: Authentication → Configuración → Dominios autorizados → agrega el dominio donde vas a publicar
   (`localhost` y los de Firebase Hosting ya vienen incluidos; para GitHub Pages agrega `tuusuario.github.io`).
6. **Publicar** (elige una):
   - **Firebase Hosting**: `npm i -g firebase-tools` → `firebase login` → `firebase use --add` (elige tu proyecto) → `firebase deploy`.
   - **GitHub Pages**: sube el contenido de la carpeta `public/` a un repositorio y activa Pages.
   - **Probar en tu PC**: dentro de `public/` ejecuta `npx serve .` y abre http://localhost:3000.
   La app necesita **HTTPS** (o localhost) para poder cifrar; no funciona abriendo el archivo con doble clic.

## Instalarla como app (aspecto limpio, sin barra del navegador)

Abre la URL en Chrome → menú ⋮ → **Instalar app** / **Agregar a pantalla de inicio**.

## Cómo funciona

- Al crear tu cuenta (con correo y contraseña, o con Google) se te da una **llave personal** (`XXXX-XXXX-XXXX-XXXX`).
  La ves cuando quieras en ⚙ Ajustes → Mi llave personal.
- **Tus mensajes se cifran con tu llave.** Para que alguien lea lo que escribes, debe tener tu llave; tú necesitas la suya para leer lo suyo.
- **Nuevo chat (+)**: pegas la llave de tu contacto. Así lo encuentra la app y además puedes leer sus mensajes.
  Si él abre el chat sin tener tu llave, verá tus mensajes bloqueados hasta pegar la tuya en el campo **Clave:** de ese chat.
- Puedes ponerle otro nombre a cada contacto (⚙ → Cambiar nombre); solo lo ves tú.
- **Imágenes**: botón **+** → *Enviar imagen* (también Ctrl+V para pegar o arrastrar una imagen al chat). Se reduce y se pasa a JPEG en tu
  dispositivo, se **cifra con tu llave** antes de salir y se guarda dentro de Firestore. No hace falta Firebase Storage ni activar facturación.
- **Editar y eliminar**: en tus propios mensajes aparece ⋮. *Editar* cambia el texto (queda marcado “editado”). *Eliminar* borra el mensaje por completo:
  desaparece para los dos, **sin ningún aviso ni rastro**. Un mensaje con imagen solo se puede eliminar (y se borra también la imagen).
- **En línea**: punto verde en la lista y el encabezado (“en línea”, “últ. vez hace 10 min” o “desconectado”). Solo lo ven las personas con las que ya
  tienes un chat, y puedes ocultarlo en ⚙ → *Mostrar cuando estoy en línea*.
- **Notificaciones**: ⚙ → *Activar notificaciones*. Avisan solo “<Usuario> te ha mandado un mensaje”; **nunca incluyen el contenido**. En la lista aparece
  una insignia verde en los chats con mensajes nuevos y el título de la pestaña muestra cuántos hay.
- **Foto de perfil**: ⚙ → *Cambiar foto* (sirve para cuentas con correo y también para cambiar la de Google); *Quitar foto* vuelve a la de Google o a la inicial.

## Qué se guarda y quién lo ve

| Dato | Dónde | Quién puede leerlo (por las reglas) |
|---|---|---|
| Tu llave personal (texto plano) y tu correo | `users/{tu uid}` | Solo tú (y el administrador del proyecto en la consola) |
| Llaves de tus contactos y sus apodos | `users/{tu uid}/contactos` | Solo tú (y el administrador) |
| Nombre y foto | `perfiles/{uid}` | Cualquier usuario con sesión, si conoce el uid |
| Índice SHA-256(llave) → usuario | `llaves/{hash}` | Se consulta con la llave exacta; no se puede listar |
| Mensajes (cifrados) | `chats/{id}/mensajes` | Solo los 2 miembros del chat |
| Imágenes (cifradas con la llave de quien las envía) | `chats/{id}/imagenes` | Solo los 2 miembros del chat |
| Estado en línea (hora de la última señal) | `presencia/{uid}` | Solo tú y quienes ya tienen un chat contigo |
| Foto de perfil (pequeña, **sin cifrar**) | `perfiles/{uid}` y `users/{uid}` | Cualquier usuario con sesión, si conoce el uid |

**Contraseñas**: no están en Firestore ni en texto plano. Con correo y contraseña las guarda Firebase Authentication ya protegidas (hash); ni tú ni nadie puede verlas.
Si alguien la olvida, usa "Olvidé mi contraseña" y Firebase le manda un correo para cambiarla. Con Google no hay contraseña en la app.
El correo con el que se registra sí queda guardado en `users/{uid}`. No se verifica que el correo sea realmente de quien lo escribe.

## Límites a tener en cuenta

- El cifrado es un Vigenère extendido: sirve para que el texto no se lea a simple vista, **no es seguridad de nivel bancario**.
- Como las llaves están en texto plano en la base, quien administre el proyecto de Firebase puede leerlas y descifrar los mensajes.
- Por ahora solo chats de dos personas (sin grupos), sin archivos que no sean imágenes ni notificaciones push.
- Las imágenes se convierten a JPEG de hasta ~1280 px y ~185 KB (los GIF pierden la animación; las transparencias quedan en blanco).
- **Notificaciones**: solo llegan con la app abierta (aunque sea en segundo plano). Con la app cerrada no llegan: eso necesita notificaciones push con un servidor
  (Cloud Functions), que exige el plan de pago de Firebase (Blaze). En el celular, si el sistema suspende la app, el aviso puede tardar.
- **En línea** usa 1 escritura por minuto por cuenta abierta (≈ 1,440 al día) y cada contacto recibe 1 lectura por cada una. Con el plan gratuito
  (20,000 escrituras y 50,000 lecturas al día) alcanza para un grupo pequeño de personas; si te quedas corto, oculta el estado o sube al plan Blaze.
- Plan gratuito de Firebase (Spark): 1 GiB de almacenamiento (≈ 5,000 imágenes), 50,000 lecturas y 20,000 escrituras al día. Cada imagen vista cuenta como 1 lectura.
- Si cambias las reglas (`firestore.rules`), vuelve a publicarlas en la consola; esta versión agrega las de imágenes y amplía el tamaño de la foto.
- Si una cuenta de correo no pone foto, se muestra su inicial. Los cambios de foto de un contacto los ves al abrir su chat.

## Si aparece «Firestore rechazó la operación…»

El aviso nombra la operación que falló (por ejemplo «enviar el mensaje»). Casi siempre significa que **las reglas publicadas no son las más recientes**:

1. Firebase → Firestore Database → pestaña **Reglas**. Con Ctrl+F busca `ultimoDe` y `presencia`. Si no aparecen, esas reglas son viejas.
2. Borra todo el contenido, pega **completo** el `firestore.rules` de esta carpeta y pulsa **Publicar**. Comprueba que la hora de "Publicado" es la de ahora.
3. Revisa que estás en la base de datos **(default)**: las reglas son por base de datos.
4. Recarga la app con Ctrl+Shift+R (y, si la instalaste, ciérrala y ábrela de nuevo).
5. Si sigue fallando: abre las herramientas del navegador (F12 → Consola). El error de Firebase indica la ruta rechazada.
   También puedes probarlo en Reglas → **Simulador**.

Nota: si el mensaje sí se envía pero aparece el aviso "las reglas están desactualizadas", lo único que falla es anotar "último mensaje" (orden de los chats y notificaciones).

### Comprobar qué versión está publicada (reglas nuevas + app vieja, o al revés)

El error puede venir de que las **reglas** y los **archivos de la página** no son de la misma entrega. Por ejemplo: reglas nuevas pero un `backend-firebase.js` viejo que no manda `ultimoDe`.
- La pantalla de acceso (abajo) y ⚙ Ajustes muestran: `versión 2026-12-19.2 · conexión 2026-12-19.2`. Si en "conexión" dice **ANTIGUA**, el `backend-firebase.js` que está publicado es viejo.
- Subir los archivos a una carpeta no basta: hay que **volver a publicar el sitio** (Firebase Hosting: `firebase deploy`; GitHub Pages: sube los cambios con commit/push y espera 1–2 minutos).
- Después recarga con Ctrl+Shift+R. Si instalaste la app, ciérrala por completo y ábrela de nuevo.
- Esta versión de `firestore.rules` acepta tanto la app nueva como la vieja, así que publícala sin miedo.
