# ipher Chat (servicio propio con Firebase)

Chat independiente de Google Chat: acceso con correo y contraseña (o con Google), una llave personal por cuenta y mensajes cifrados.
Se guarda todo en Firestore (la base de datos de Firebase). Es una página estática: no necesita servidor.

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

**Contraseñas**: no están en Firestore ni en texto plano. Con correo y contraseña las guarda Firebase Authentication ya protegidas (hash); ni tú ni nadie puede verlas.
Si alguien la olvida, usa "Olvidé mi contraseña" y Firebase le manda un correo para cambiarla. Con Google no hay contraseña en la app.

## Límites a tener en cuenta

- El cifrado es un Vigenère extendido: sirve para que el texto no se lea a simple vista, **no es seguridad de nivel bancario**.
- Por ahora solo chats de dos personas (sin grupos).
- Las imágenes se convierten a JPEG de hasta ~1280 px y ~185 KB (los GIF pierden la animación; las transparencias quedan en blanco).
- **Notificaciones**: solo llegan con la app abierta (aunque sea en segundo plano). Con la app cerrada no llegan: eso necesita notificaciones push con un servidor
  (Cloud Functions), que exige el plan de pago de Firebase (Blaze). En el celular, si el sistema suspende la app, el aviso puede tardar.
- **En línea** usa 1 escritura por minuto por cuenta abierta (≈ 1,440 al día) y cada contacto recibe 1 lectura por cada una. Con el plan gratuito
  (20,000 escrituras y 50,000 lecturas al día) alcanza para un grupo pequeño de personas; si te quedas corto, oculta el estado o sube al plan Blaze.
- Plan gratuito de Firebase (Spark): 1 GiB de almacenamiento (≈ 5,000 imágenes), 50,000 lecturas y 20,000 escrituras al día. Cada imagen vista cuenta como 1 lectura.
- Si cambias las reglas (`firestore.rules`), vuelve a publicarlas en la consola; esta versión agrega las de imágenes y amplía el tamaño de la foto.
- Si una cuenta de correo no pone foto, se muestra su inicial. Los cambios de foto de un contacto los ves al abrir su chat.
