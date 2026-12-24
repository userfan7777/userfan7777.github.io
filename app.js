// ipher Chat — interfaz. Habla con un "backend" (Firebase en producción) a través de window.iniciarApp(backend).
(function () {
  "use strict";
  const VERSION = "2026-12-19.3";
  const $ = id => document.getElementById(id);
  const S = { b: null, me: null, perfiles: {}, contactos: {}, chats: [], actual: null, msgs: [],
              unsubMsgs: null, unsubChats: null, unsubCont: null, enviando: false, conectado: false,
              presencia: {}, skew: 0, mostrarEstado: true, uidsPres: "", unsubPres: null, timerLatido: null, timerEstados: null, onVis: null,
              visto: {}, prevUltimo: {}, chatsListos: false,
              recibo: {}, recibosOtro: {}, unsubRec: null, mostrarLeido: true, retardoRecibos: 400 };
  const EMOJIS = ["😀","😂","😊","😍","😎","🤔","😅","😭","🙏","👍","👏","🔥","❤️","🎉","💀","👀","✨","🤝","😴","🤯","😡","🥲","🫡","💪"];

  /* ---------- Utilidades ---------- */
  function toast(t, err) {
    const el = $("toast");
    el.textContent = t; el.className = "on" + (err ? " err" : "");
    clearTimeout(toast._t); toast._t = setTimeout(() => { el.className = ""; }, 3800);
  }
  function inicial(n) { const m = String(n || "").trim().match(/[\p{L}\p{N}]/u); return m ? m[0].toUpperCase() : "?"; }
  function crear(tag, cls, texto) { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; }
  function ponerAvatar(el, nombre, foto) {
    el.textContent = "";
    const ini = inicial(nombre);
    if (!foto) { el.textContent = ini; return; }
    const img = document.createElement("img");
    img.alt = ""; img.referrerPolicy = "no-referrer";
    img.onerror = () => { el.textContent = ini; };
    img.src = foto; el.append(img);
  }
  async function copiarTexto(t) {
    try { await navigator.clipboard.writeText(t); toast("Copiado"); return true; }
    catch (e) {
      try { const ta = document.createElement("textarea"); ta.value = t; document.body.append(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); if (ok) { toast("Copiado"); return true; } } catch (e2) {}
    }
    toast("Selecciónalo y cópialo a mano", true); return false;
  }

  /* ---------- Llaves personales ---------- */
  // 16 caracteres sin letras confusas (sin 0/O/1/I), formato XXXX-XXXX-XXXX-XXXX (~80 bits)
  const ALFABETO_LLAVE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function formatear(k16) { return k16.match(/.{1,4}/g).join("-"); }
  function generarLlave() {
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    let s = ""; bytes.forEach(x => { s += ALFABETO_LLAVE[x % 32]; });
    return formatear(s);
  }
  function normalizar(k) { return String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function canon(k) { const n = normalizar(k); return n.length === 16 ? formatear(n) : null; }
  async function hashLlave(k) {
    if (!(window.crypto && crypto.subtle)) throw new Error("El navegador bloquea el cifrado fuera de HTTPS: abre la app desde https:// o localhost.");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizar(k)));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  /* ---------- Nombres ---------- */
  function perfilDe(uid) { return S.perfiles[uid] || { nombre: "Usuario", foto: "" }; }
  function nombreDe(uid) { const c = S.contactos[uid]; return (c && c.alias) || perfilDe(uid).nombre; }
  async function cargarPerfiles(uids) {
    await Promise.all(uids.filter(u => u && !S.perfiles[u]).map(async u => {
      const p = await S.b.getPerfil(u);
      S.perfiles[u] = p || { nombre: "Usuario", foto: "" };
    }));
  }

  /* ---------- Pantallas ---------- */
  function mostrarLogin(msg) {
    $("cargando").hidden = true; $("app").hidden = true; $("login").hidden = false;
    $("loginMsg").textContent = msg || ""; $("loginInfo").textContent = ""; $("loginBtn").disabled = false; $("cuEnviar").disabled = false;
    ["cuClave", "cuClave2"].forEach(i => { $(i).value = ""; });
  }
  function limpiar() {
    [S.unsubMsgs, S.unsubChats, S.unsubCont].forEach(f => { if (f) f(); });
    S.unsubMsgs = S.unsubChats = S.unsubCont = null;
    if (S.unsubRec) S.unsubRec(); S.unsubRec = null;
    Object.keys(S.recibo).forEach(k => clearTimeout(S.recibo[k].t)); S.recibo = {}; S.recibosOtro = {};
    detenerPresencia();
    S.presencia = {}; S.visto = {}; S.prevUltimo = {}; S.chatsListos = false; S.skew = 0;
    document.title = "ipher Chat";
    S.me = null; S.actual = null; S.chats = []; S.contactos = {}; S.perfiles = {}; S.msgs = []; cacheImg.clear();
    $("modal").hidden = true;
  }

  async function entrar(user) {
    $("login").hidden = true; $("cargando").hidden = false;
    let p = await S.b.perfilPropio(user.uid), nueva = false;
    if (!p) {
      const llave = generarLlave();
      await S.b.crearPerfil(user, llave, await hashLlave(llave));
      p = { llave: llave, nombre: user.nombre }; nueva = true;
    }
    S.me = { uid: user.uid, nombre: p.nombre || user.nombre, foto: p.foto !== undefined ? p.foto : user.foto, fotoGoogle: user.foto || "", email: user.email, llave: p.llave };
    S.perfiles[S.me.uid] = { nombre: S.me.nombre, foto: S.me.foto };
    $("miNombre").textContent = S.me.nombre; ponerAvatar($("miAv"), S.me.nombre, S.me.foto);
    S.mostrarEstado = p.mostrarEstado !== false; S.mostrarLeido = p.mostrarLeido !== false;
    cargarVisto(); iniciarPresencia();

    if (S.unsubCont) S.unsubCont();
    S.unsubCont = S.b.escucharContactos(S.me.uid, map => { S.contactos = map || {}; renderLista(); if (S.actual) { cabecera(); claveUI(); repintar(); } });
    if (S.unsubChats) S.unsubChats();
    S.unsubChats = S.b.escucharChats(S.me.uid, async lista => {
      await cargarPerfiles(lista.map(c => c.otro));
      if (!S.me) return;
      S.chats = lista;
      if (S.actual) { const x = lista.find(c => c.id === S.actual.id); if (x) S.actual = x; }
      procesarNoLeidos(lista); suscribirPresencia();
    });

    $("cargando").hidden = true; $("app").hidden = false;
    if (nueva) mostrarBienvenida();
  }

  /* ---------- Lista de chats ---------- */
  function renderLista() {
    const cont = $("listaChats"); cont.textContent = "";
    const lista = S.chats.slice().sort((a, b) => (b.ultimo || 0) - (a.ultimo || 0));
    lista.forEach(c => {
      const b = crear("button", "item" + (S.actual && S.actual.id === c.id ? " sel" : "") + (esNoLeido(c) ? " nuevo" : ""));
      const av = crear("span", "av"); ponerAvatar(av, nombreDe(c.otro), perfilDe(c.otro).foto);
      const w = crear("span", "avw"); w.append(av, crear("span", "pt" + (estadoDe(c.otro).online ? " on" : "")));
      b.append(w, crear("span", "nm", nombreDe(c.otro)));
      if (S.contactos[c.otro] && S.contactos[c.otro].llave) b.append(crear("span", "lk", "🔒"));
      if (esNoLeido(c)) { const bd = crear("span", "badge"); bd.title = "Mensaje nuevo"; b.append(bd); }
      b.onclick = () => abrirChat(c);
      cont.append(b);
    });
    $("listaVacia").hidden = lista.length > 0;
  }
  $("tituloChats").onclick = () => $("secChats").classList.toggle("cerrada");

  /* ---------- Chat abierto ---------- */
  function cabecera() {
    const c = S.actual; if (!c) return;
    $("cabNombre").textContent = nombreDe(c.otro);
    ponerAvatar($("cabAv"), nombreDe(c.otro), perfilDe(c.otro).foto); $("cabAv").hidden = false;
    const e = estadoDe(c.otro);
    $("cabEstado").textContent = e.texto; $("cabEstado").className = e.online ? "on" : "";
    $("cabPt").hidden = false; $("cabPt").className = "pt" + (e.online ? " on" : "");
  }
  function llaveDe(uid) { const c = S.contactos[uid]; return c && c.llave; }
  function claveUI() {
    const c = S.actual; if (!c) return;
    const tiene = !!llaveDe(c.otro);
    $("claveOk").textContent = tiene ? "🔒 aplicada" : "sin llave";
    $("clave").placeholder = tiene ? "•••• (guardada)" : "Llave de tu contacto";
    $("aviso").hidden = tiene;
    $("aviso").textContent = "Falta la llave de " + nombreDe(c.otro) + ": pégala arriba y dale Aplicar para leer sus mensajes. Él lee los tuyos con TU llave (⚙ Ajustes).";
  }
  function abrirChat(c) {
    if (S.unsubMsgs) S.unsubMsgs();
    S.actual = c; S.msgs = [];
    $("clave").value = "";
    marcarVisto(c); actualizarTitulo();
    cabecera(); claveUI(); renderLista(); cerrarMenu();
    $("msgs").textContent = ""; $("msgs").append(crear("div", "estado", "Cargando…"));
    S.b.getPerfil(c.otro).then(p => { if (p) { S.perfiles[c.otro] = p; if (S.actual && S.actual.id === c.id) { cabecera(); } renderLista(); } });
    if (S.unsubRec) S.unsubRec();
    S.recibosOtro = {};
    S.unsubRec = S.b.escucharRecibos(c.id, c.otro, r => { if (S.actual && S.actual.id === c.id) { S.recibosOtro = r || {}; repintar(); } });
    S.unsubMsgs = S.b.escucharMensajes(c.id, lista => { if (S.actual && S.actual.id === c.id) { S.msgs = lista.filter(m => !m.borrado); repintar(); alRecibir(c, S.msgs); } });
  }

  function descifrarMsg(m) {
    const t = m.texto || "";
    if (t.length >= 3 && t.charAt(0) === "⟦" && t.charAt(t.length - 1) === "⟧") {
      const k = m.de === S.me.uid ? S.me.llave : llaveDe(m.de);
      if (!k) return { estado: "sinclave", texto: "" };
      const d = VigenereGC.descifrar(t.slice(1, -1).replace(/\s+/g, ""), k);
      if (d === null) return { estado: "fallo", texto: "" };
      const mi = /^\[img:([A-Za-z0-9_-]{8,40})\]$/.exec(d);
      return mi ? { estado: "img", texto: "", id: mi[1] } : { estado: "ok", texto: d };
    }
    return { estado: "", texto: t };
  }
  function linkify(el, texto) {
    const re = /(https?:\/\/[^\s<>"']+)/g; let ult = 0, m;
    while ((m = re.exec(texto))) {
      if (m.index > ult) el.append(document.createTextNode(texto.slice(ult, m.index)));
      const a = crear("a", null, m[1]); a.href = m[1]; a.target = "_blank"; a.rel = "noopener noreferrer";
      el.append(a); ult = m.index + m[1].length;
    }
    if (ult < texto.length) el.append(document.createTextNode(texto.slice(ult)));
  }
  const hora = ms => new Date(ms).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  function burbuja(m) {
    const mio = m.de === S.me.uid, d = descifrarMsg(m);
    const fila = crear("div", "fila " + (mio ? "der" : "izq"));
    const b = crear("div", "b " + (mio ? "sent" : "recv"));
    if (d.estado === "sinclave") b.append(crear("div", "cifmsg", "🔒 Mensaje cifrado: pega la llave de " + nombreDe(m.de) + " arriba"));
    else if (d.estado === "fallo") b.append(crear("div", "cifmsg", "🔒 No se pudo descifrar: ¿llave equivocada?"));
    else if (d.estado === "img") b.append(contenedorImagen(m, d.id));
    else { const t = crear("div"); linkify(t, d.texto); b.append(t); }
    const meta = crear("div", "meta", ((d.estado === "ok" || d.estado === "img") ? "🔒 " : "") + (m.editado ? "editado · " : "") + hora(m.ts));
    if (mio) {
      const est = estadoEntrega(m);
      const tk = crear("span", "tick " + est, est === "pendiente" ? "🕓" : (est === "enviado" ? "✓" : "✓✓"));
      tk.title = TITULO_ESTADO[est]; meta.append(" ", tk);
    }
    b.append(meta);
    if (mio && (d.estado === "ok" || d.estado === "img")) {
      const mb = crear("button", "mb", "⋮"); mb.title = "Opciones del mensaje"; mb.setAttribute("aria-label", "Opciones del mensaje");
      mb.onclick = () => opcionesMensaje(m, d); b.classList.add("conmb"); b.append(mb);
    }
    fila.append(b); return fila;
  }
  function repintar() {
    if (!S.actual || !S.me) return;
    const cont = $("msgs");
    const alFondo = cont.scrollHeight - cont.scrollTop - cont.clientHeight < 90 || cont.querySelector(".estado");
    cont.textContent = "";
    let dia = "";
    S.msgs.forEach(m => {
      const k = new Date(m.ts).toDateString();
      if (k !== dia) { dia = k; cont.append(crear("div", "dia", k === new Date().toDateString() ? "Hoy" : new Date(m.ts).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", year: "numeric" }))); }
      cont.append(burbuja(m));
    });
    if (!S.msgs.length) cont.append(crear("div", "estado", "Aún no hay mensajes. ¡Escribe el primero!"));
    if (alFondo) cont.scrollTop = cont.scrollHeight;
  }

  /* ---------- Llave del contacto (Clave: Aplicar) ---------- */
  async function aplicarClave() {
    const c = S.actual, v = $("clave").value;
    if (!c) return toast("Primero elige un chat", true);
    const k = canon(v);
    if (!k) return toast("La llave tiene 16 letras y números (XXXX-XXXX-XXXX-XXXX)", true);
    $("btnClave").disabled = true;
    try {
      const uid = await S.b.buscarPorLlave(await hashLlave(k));
      if (uid !== c.otro) { toast("Esa llave no es de " + nombreDe(c.otro), true); return; }
      await S.b.guardarContacto(S.me.uid, c.otro, { llave: k });
      $("clave").value = ""; toast("Llave aplicada 🔒");
    } catch (e) { toast(e.message, true); }
    finally { $("btnClave").disabled = false; }
  }
  $("btnClave").onclick = aplicarClave;
  $("clave").addEventListener("keydown", e => { if (e.key === "Enter") aplicarClave(); });

  /* ---------- Enviar ---------- */
  function autoAltura() { const t = $("texto"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 130) + "px"; }
  $("texto").addEventListener("input", autoAltura);
  $("texto").addEventListener("keydown", e => {
    const tactil = matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !tactil) { e.preventDefault(); enviar(); }
  });
  $("btnEnviar").onclick = enviar;
  async function enviar() {
    const c = S.actual, t = $("texto").value.trim();
    if (!c) return toast("Primero elige un chat", true);
    if (!t || S.enviando) return;
    const cif = VigenereGC.cifrar(t.slice(0, 2500), S.me.llave); // siempre cifrado, con TU llave
    if (cif.length > 4000) return toast("El mensaje cifrado es demasiado largo. Acórtalo.", true);
    S.enviando = true; $("btnEnviar").disabled = true;
    try { avisarReglas(await S.b.enviar(c.id, S.me.uid, cif)); $("texto").value = ""; autoAltura(); }
    catch (e) { toast(e.message, true); }
    finally { S.enviando = false; $("btnEnviar").disabled = false; }
  }

  // El mensaje se envió, pero Firestore rechazó anotar "último mensaje": las reglas publicadas son viejas (sin notificaciones ni orden)
  function avisarReglas(r) {
    if (r && r.reglasViejas && !S.avisoReglas) {
      S.avisoReglas = true;
      toast("Mensaje enviado, pero las reglas de Firestore están desactualizadas (falta 'ultimoDe'). Publica el firestore.rules más reciente para las notificaciones.", true);
    }
  }

  /* ---------- Emojis ---------- */
  EMOJIS.forEach(e => {
    const b = crear("button", null, e);
    b.onclick = () => { const t = $("texto"); t.setRangeText(e, t.selectionStart, t.selectionEnd, "end"); t.focus(); autoAltura(); $("emojis").hidden = true; };
    $("emojis").append(b);
  });
  const bImg = crear("button", "ancho", "🖼️ Enviar imagen");
  bImg.onclick = () => { $("emojis").hidden = true; if (!S.actual) return toast("Primero elige un chat", true); $("archivo").click(); };
  $("emojis").prepend(bImg);
  $("btnMas").onclick = ev => { ev.stopPropagation(); $("emojis").hidden = !$("emojis").hidden; };
  document.addEventListener("click", ev => { if (!$("emojis").contains(ev.target)) $("emojis").hidden = true; });

  /* ---------- Ventanas ---------- */
  function abrirModal(nodos) { const caja = $("cajaModal"); caja.textContent = ""; nodos.forEach(n => caja.append(n)); $("modal").hidden = false; }
  function cerrarModal() { $("modal").hidden = true; }
  $("modal").addEventListener("mousedown", e => { if (e.target === $("modal")) cerrarModal(); });
  function campo(tipo, valor, ph) { const i = crear("input"); i.type = tipo; i.value = valor || ""; i.placeholder = ph || ""; i.autocomplete = "off"; return i; }

  function mostrarBienvenida() {
    const nodos = [crear("h2", null, "¡Cuenta creada! 🔒"),
      crear("p", "nota", "Esta es tu llave personal. Tus mensajes se cifran con ella; quien quieras que los lea necesita tu llave, y tú necesitas la suya para leer los suyos."),
      Object.assign(crear("div", "llave"), { textContent: S.me.llave }),
      crear("p", "nota", "La puedes volver a ver cuando quieras en ⚙ Ajustes. Compártela solo con gente de confianza.")];
    const fb = crear("div", "fbtn");
    const cp = crear("button", "p", "Copiar llave"); cp.onclick = () => copiarTexto(S.me.llave);
    const ok = crear("button", "s", "Entendido"); ok.onclick = cerrarModal;
    fb.append(cp, ok); nodos.push(fb); abrirModal(nodos);
  }

  // Nuevo chat: se pega la llave del contacto (sirve para encontrarlo y para leer sus mensajes)
  function abrirNuevoChat() {
    const h = crear("h2", null, "Nuevo chat");
    const p = crear("p", "nota", "Pega la llave personal de tu contacto (XXXX-XXXX-XXXX-XXXX). Con ella lo encuentro y podrás leer sus mensajes. Para que él lea los tuyos, dale la tuya (⚙ Ajustes).");
    const i = campo("text", "", "Llave de tu contacto");
    const msg = crear("div", "nota mal");
    const fb = crear("div", "fbtn");
    const go = crear("button", "p", "Buscar y abrir");
    const cerrar = crear("button", "s", "Cancelar"); cerrar.onclick = cerrarModal;
    const hacer = async () => {
      msg.textContent = "";
      const k = canon(i.value);
      if (!k) { msg.textContent = "La llave tiene 16 letras y números."; return; }
      if (k === S.me.llave) { msg.textContent = "Esa es tu propia llave."; return; }
      go.disabled = true;
      try {
        const uid = await S.b.buscarPorLlave(await hashLlave(k));
        if (!uid) { msg.textContent = "No encontré a nadie con esa llave."; return; }
        const id = await S.b.abrirChat(S.me.uid, uid);
        await S.b.guardarContacto(S.me.uid, uid, { llave: k });
        await cargarPerfiles([uid]);
        cerrarModal();
        abrirChat({ id: id, otro: uid, ultimo: Date.now() });
      } catch (e) { msg.textContent = e.message; }
      finally { go.disabled = false; }
    };
    go.onclick = hacer; i.addEventListener("keydown", e => { if (e.key === "Enter") hacer(); });
    fb.append(go, cerrar); abrirModal([h, p, i, msg, fb]); i.focus();
  }
  $("btnNuevo").onclick = abrirNuevoChat;

  function abrirAjustes() {
    const nodos = [crear("h2", null, "Ajustes")];

    const cuenta = crear("div", "cuenta");
    const av = crear("span", "av"); ponerAvatar(av, S.me.nombre, S.me.foto);
    const dat = crear("div"); dat.append(crear("div", null, S.me.nombre), crear("div", "nota", S.me.email));
    cuenta.append(av, dat); nodos.push(cuenta);
    const fbf = crear("div", "fbtn");
    const bcf = crear("button", "p", "Cambiar foto"); bcf.onclick = () => $("fotoPerfil").click();
    const bqf = crear("button", "s", "Quitar foto");
    bqf.onclick = async () => { try { await S.b.actualizarFoto(S.me.uid, S.me.fotoGoogle || ""); aplicarFoto(S.me.fotoGoogle || ""); toast("Foto quitada"); } catch (e) { toast(e.message, true); } };
    fbf.append(bcf, bqf); nodos.push(fbf, crear("p", "nota", "Tu foto la ven tus contactos. Se reduce y se guarda en tu perfil."));

    nodos.push(crear("h3", null, "Mi nombre"));
    const inom = campo("text", S.me.nombre);
    const bn = crear("button", "p", "Guardar");
    bn.onclick = async () => {
      const n = inom.value.trim().slice(0, 60); if (!n) return toast("Escribe un nombre", true);
      try { await S.b.actualizarNombre(S.me.uid, n); S.me.nombre = n; S.perfiles[S.me.uid].nombre = n; $("miNombre").textContent = n; toast("Guardado"); }
      catch (e) { toast(e.message, true); }
    };
    nodos.push(inom, bn);

    nodos.push(crear("h3", null, "Mi llave personal"));
    const box = crear("div", "llave", "••••-••••-••••-••••");
    let visible = false;
    const fb = crear("div", "fbtn");
    const ver = crear("button", "s", "Mostrar");
    ver.onclick = () => { visible = !visible; box.textContent = visible ? S.me.llave : "••••-••••-••••-••••"; ver.textContent = visible ? "Ocultar" : "Mostrar"; };
    const cp = crear("button", "p", "Copiar"); cp.onclick = () => copiarTexto(S.me.llave);
    fb.append(ver, cp);
    nodos.push(box, fb, crear("p", "nota", "Se necesita para chatear: tus mensajes se cifran con ella y quien quiera leerlos debe tenerla. No la compartas con quien no quieras que te lea."));

    nodos.push(crear("h3", null, "Estado en línea"));
    const lbl = crear("label", "whRow"); const chk = document.createElement("input"); chk.type = "checkbox"; chk.checked = S.mostrarEstado;
    chk.onchange = async () => {
      try { await S.b.actualizarUsuario(S.me.uid, { mostrarEstado: chk.checked }); S.mostrarEstado = chk.checked; latir(true); toast(chk.checked ? "Tus contactos verán cuándo estás en línea" : "Apareces como desconectado"); }
      catch (e) { chk.checked = S.mostrarEstado; toast(e.message, true); }
    };
    lbl.append(chk, crear("span", null, "Mostrar cuando estoy en línea"));
    nodos.push(lbl, crear("p", "nota", "Solo lo ven las personas con las que ya tienes un chat."));

    const lbl2 = crear("label", "whRow"); const chk2 = document.createElement("input"); chk2.type = "checkbox"; chk2.checked = S.mostrarLeido;
    chk2.onchange = async () => {
      try { await S.b.actualizarUsuario(S.me.uid, { mostrarLeido: chk2.checked }); S.mostrarLeido = chk2.checked; repintar(); toast(chk2.checked ? "Confirmación de lectura activada" : "Confirmación de lectura desactivada"); }
      catch (e) { chk2.checked = S.mostrarLeido; toast(e.message, true); }
    };
    lbl2.append(chk2, crear("span", null, "Confirmación de lectura (palomitas azules)"));
    nodos.push(lbl2, crear("p", "nota", "Si la desactivas, los demás no sabrán cuándo leíste sus mensajes y tú tampoco verás cuándo leen los tuyos (siguen viéndose las dos palomitas grises de “entregado”)."));

    nodos.push(crear("h3", null, "Notificaciones"));
    const perm = notifSoportadas() ? Notification.permission : "no";
    const bnot = crear("button", "p", "Activar notificaciones");
    let txtN;
    if (perm === "no") { txtN = "Este navegador no permite notificaciones."; bnot.hidden = true; }
    else if (perm === "denied") { txtN = "Las bloqueaste en el navegador: actívalas desde el candado de la barra de direcciones."; bnot.hidden = true; }
    else if (notifActivas()) { txtN = "Activadas. Te avisaré “<Usuario> te ha mandado un mensaje”, sin mostrar nunca el contenido."; bnot.textContent = "Desactivar notificaciones"; }
    else { txtN = "Desactivadas en este dispositivo."; }
    bnot.onclick = async () => {
      if (notifActivas()) { setNotif(false); toast("Notificaciones desactivadas"); }
      else {
        const p = notifSoportadas() && Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (p === "granted") { setNotif(true); toast("Notificaciones activadas"); } else toast("No se activaron las notificaciones", true);
      }
      abrirAjustes();
    };
    nodos.push(crear("p", "nota", txtN), bnot,
      crear("p", "nota", "Solo funcionan con la app abierta (aunque esté en segundo plano). Con la app cerrada no llegan: eso requiere un servidor de pago."));

    const c = S.actual;
    if (c) {
      nodos.push(crear("h3", null, "Chat actual: " + nombreDe(c.otro)));
      const ial = campo("text", (S.contactos[c.otro] && S.contactos[c.otro].alias) || "", "Nombre para este contacto (solo tú lo ves)");
      const ba = crear("button", "p", "Cambiar nombre");
      ba.onclick = async () => { try { await S.b.guardarContacto(S.me.uid, c.otro, { alias: ial.value.trim().slice(0, 60) }); toast(ial.value.trim() ? "Guardado" : "Nombre original restablecido"); } catch (e) { toast(e.message, true); } };
      nodos.push(ial, ba, crear("p", "nota", "Déjalo vacío y guarda para volver a su nombre de Google."));
    }

    nodos.push(crear("p", "nota", "ipher Chat · app " + VERSION + " · conexión " + (S.b && S.b.version ? S.b.version : "ANTIGUA (sube backend-firebase.js)")));
    const pie = crear("div", "fbtn"); pie.style.marginTop = "16px";
    const salir = crear("button", "s", "Cerrar sesión"); salir.onclick = async () => { cerrarModal(); try { await S.b.latido(S.me.uid, false); } catch (e) {} S.b.logout(); };
    const cerrar = crear("button", "s", "Cerrar"); cerrar.onclick = cerrarModal;
    pie.append(salir, cerrar); nodos.push(pie);
    abrirModal(nodos);
  }
  $("btnAjustes").onclick = abrirAjustes;



  /* ---------- Editar y eliminar mensajes ---------- */
  // Solo tus propios mensajes. Eliminar borra el mensaje por completo: desaparece para los dos, sin ningún aviso.
  function opcionesMensaje(m, d) {
    const c = S.actual; if (!c) return;
    const prev = d.estado === "img" ? "🖼️ Imagen" : d.texto;
    const fb = crear("div", "fbtn");
    if (d.estado === "ok") { const e = crear("button", "p", "Editar"); e.onclick = () => editarMensaje(c, m, d); fb.append(e); }
    const x = crear("button", "s", "Eliminar"); x.onclick = () => confirmarBorrado(c, m, d);
    const k = crear("button", "s", "Cerrar"); k.onclick = cerrarModal;
    fb.append(x, k);
    abrirModal([crear("h2", null, "Tu mensaje"), Object.assign(crear("div", "nota"), { textContent: prev.slice(0, 160) }), fb]);
  }
  function editarMensaje(c, m, d) {
    const ta = crear("textarea"); ta.value = d.texto;
    const msg = crear("div", "nota mal");
    const fb = crear("div", "fbtn");
    const ok = crear("button", "p", "Guardar"), no = crear("button", "s", "Cancelar");
    no.onclick = cerrarModal;
    ok.onclick = async () => {
      msg.textContent = "";
      const t = ta.value.trim();
      if (!t) { msg.textContent = "El mensaje no puede quedar vacío. Si quieres quitarlo, elimínalo."; return; }
      if (t === d.texto) { cerrarModal(); return; }
      const cif = VigenereGC.cifrar(t.slice(0, 2500), S.me.llave);
      if (cif.length > 4000) { msg.textContent = "El mensaje cifrado es demasiado largo. Acórtalo."; return; }
      ok.disabled = true; no.disabled = true;
      try { await S.b.editarMensaje(c.id, m.id, cif); cerrarModal(); toast("Mensaje editado"); }
      catch (e) { msg.textContent = e.message; ok.disabled = false; no.disabled = false; }
    };
    fb.append(ok, no);
    abrirModal([crear("h2", null, "Editar mensaje"), ta, msg, fb, crear("p", "nota", "Se cifra con tu llave. Quedará marcado como “editado”.")]);
    ta.focus();
  }
  function confirmarBorrado(c, m, d) {
    const msg = crear("div", "nota mal");
    const fb = crear("div", "fbtn");
    const ok = crear("button", "p", "Eliminar"), no = crear("button", "s", "Cancelar");
    no.onclick = cerrarModal;
    ok.onclick = async () => {
      ok.disabled = true; no.disabled = true;
      try {
        if (d.estado === "img") { try { await S.b.borrarImagen(c.id, d.id); } catch (e) {} cacheImg.delete(d.id); }
        await S.b.borrarMensaje(c.id, m.id);
        cerrarModal(); toast("Mensaje eliminado");
      } catch (e) { msg.textContent = e.message; ok.disabled = false; no.disabled = false; }
    };
    fb.append(ok, no);
    abrirModal([crear("h2", null, "¿Eliminar este mensaje?"),
      crear("p", "nota", "Se borra para los dos y no queda ningún aviso ni rastro. No se puede deshacer."), msg, fb]);
  }

  /* ---------- Imágenes y foto de perfil ---------- */
  // Las imágenes se reducen y se pasan a JPEG en tu dispositivo, se CIFRAN con tu llave y se guardan en Firestore.
  const LIMITE_IMG = 250000;    // caracteres del data URL de una imagen enviada (~185 KB)
  const LIMITE_AVATAR = 30000;  // caracteres del data URL de la foto de perfil
  const cacheImg = new Map();   // id -> data URL descifrado | "error"
  let comprimir = comprimirImagen, comprimirAv = comprimirAvatar;

  async function cargarBitmap(file) {
    if (typeof createImageBitmap === "function") { try { return await createImageBitmap(file); } catch (e) {} }
    return await new Promise((res, rej) => {
      const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("No pude abrir esa imagen (formato no compatible).")); };
      im.src = u;
    });
  }
  function lienzo(w, h) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); return { cv, ctx }; }

  async function comprimirImagen(file) {
    const bmp = await cargarBitmap(file);
    const aw = bmp.width || bmp.naturalWidth, ah = bmp.height || bmp.naturalHeight;
    let maxLado = 1280, calidad = 0.8;
    for (let i = 0; i < 12; i++) {
      const esc = Math.min(1, maxLado / Math.max(aw, ah));
      const w = Math.max(1, Math.round(aw * esc)), h = Math.max(1, Math.round(ah * esc));
      const { cv, ctx } = lienzo(w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      const url = cv.toDataURL("image/jpeg", calidad);
      if (url.length <= LIMITE_IMG) { if (bmp.close) bmp.close(); return url; }
      if (calidad > 0.5) calidad = Math.round((calidad - 0.1) * 10) / 10; else maxLado = Math.round(maxLado * 0.8);
    }
    throw new Error("No pude reducir la imagen lo suficiente. Prueba con otra.");
  }
  async function comprimirAvatar(file) {   // cuadrada, recortada al centro
    const bmp = await cargarBitmap(file);
    const aw = bmp.width || bmp.naturalWidth, ah = bmp.height || bmp.naturalHeight;
    const lado0 = Math.min(aw, ah), sx = (aw - lado0) / 2, sy = (ah - lado0) / 2;
    let lado = 192, calidad = 0.85;
    for (let i = 0; i < 12; i++) {
      const { cv, ctx } = lienzo(lado, lado);
      ctx.drawImage(bmp, sx, sy, lado0, lado0, 0, 0, lado, lado);
      const url = cv.toDataURL("image/jpeg", calidad);
      if (url.length <= LIMITE_AVATAR) { if (bmp.close) bmp.close(); return url; }
      if (calidad > 0.5) calidad = Math.round((calidad - 0.1) * 10) / 10; else lado = Math.round(lado * 0.8);
    }
    throw new Error("No pude reducir la foto lo suficiente. Prueba con otra.");
  }

  // Descarga y descifra una imagen con la llave de quien la envió
  async function resolverImagen(chatId, de, id) {
    if (cacheImg.has(id)) return cacheImg.get(id);
    let res = "error";
    try {
      const k = de === S.me.uid ? S.me.llave : llaveDe(de);
      const doc = k ? await S.b.getImagen(chatId, id) : null;
      if (doc && doc.de === de && typeof doc.datos === "string" && doc.datos.charAt(0) === "⟦") {
        const d = VigenereGC.descifrar(doc.datos.slice(1, -1).replace(/\s+/g, ""), k);
        if (d && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(d)) res = d;   // solo JPEG: nada de SVG ni HTML
      }
    } catch (e) {}
    cacheImg.set(id, res);
    return res;
  }
  function verImagen(url) {
    const img = document.createElement("img"); img.className = "visor"; img.src = url; img.alt = "Imagen";
    const fb = crear("div", "fbtn"); const c = crear("button", "s", "Cerrar"); c.onclick = cerrarModal; fb.append(c);
    abrirModal([img, fb]);
  }
  function contenedorImagen(m, id) {
    const cont = crear("div", "fotoBox");
    const pon = url => {
      cont.textContent = "";
      if (url === "error") { cont.append(crear("div", "cifmsg", "🖼️ No se pudo cargar la imagen")); return; }
      const img = document.createElement("img"); img.className = "foto"; img.alt = "Imagen"; img.src = url;
      img.onclick = () => verImagen(url); cont.append(img);
    };
    if (cacheImg.has(id)) { pon(cacheImg.get(id)); return cont; }
    cont.append(crear("div", "cifmsg", "🖼️ Cargando imagen…"));
    const cid = S.actual && S.actual.id;
    const cargar = () => resolverImagen(cid, m.de, id).then(pon);
    if (typeof IntersectionObserver === "function") {   // se descarga solo cuando se ve
      const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); cargar(); } }, { root: $("msgs") });
      io.observe(cont);
    } else cargar();
    return cont;
  }

  async function previsualizarImagen(file) {
    const c = S.actual;
    if (!c) return toast("Primero elige un chat", true);
    if (!file || !String(file.type).startsWith("image/")) return toast("Ese archivo no es una imagen", true);
    if (file.size > 25 * 1024 * 1024) return toast("La imagen pesa más de 25 MB", true);
    toast("Preparando imagen…");
    let url;
    try { url = await comprimir(file); } catch (e) { return toast(e.message, true); }
    const img = document.createElement("img"); img.className = "visor"; img.src = url; img.alt = "Vista previa";
    const nota = crear("p", "nota", "Se reduce, se cifra con tu llave en tu dispositivo y recién entonces se envía.");
    const fb = crear("div", "fbtn");
    const ok = crear("button", "p", "Enviar"), no = crear("button", "s", "Cancelar");
    no.onclick = cerrarModal;
    ok.onclick = async () => {
      ok.disabled = true; no.disabled = true; ok.textContent = "Enviando…";
      try { await enviarImagen(c, url); cerrarModal(); }
      catch (e) { toast(e.message, true); ok.disabled = false; no.disabled = false; ok.textContent = "Enviar"; }
    };
    fb.append(ok, no); abrirModal([crear("h2", null, "Enviar imagen"), img, nota, fb]);
  }
  async function enviarImagen(c, url) {
    const datos = VigenereGC.cifrar(url, S.me.llave);
    const id = await S.b.enviarImagen(c.id, S.me.uid, datos);
    cacheImg.set(id, url);
    avisarReglas(await S.b.enviar(c.id, S.me.uid, VigenereGC.cifrar("[img:" + id + "]", S.me.llave)));
  }

  $("archivo").onchange = () => { const f = $("archivo").files[0]; $("archivo").value = ""; if (f) previsualizarImagen(f); };
  $("texto").addEventListener("paste", e => {
    const it = Array.from((e.clipboardData && e.clipboardData.items) || []).find(i => String(i.type).startsWith("image/"));
    if (it) { e.preventDefault(); previsualizarImagen(it.getAsFile()); }
  });
  $("msgs").addEventListener("dragover", e => e.preventDefault());
  $("msgs").addEventListener("drop", e => {
    e.preventDefault();
    const f = Array.from((e.dataTransfer && e.dataTransfer.files) || []).find(x => String(x.type).startsWith("image/"));
    if (f) previsualizarImagen(f);
  });

  // Foto de perfil (sirve para cuentas sin Google y para cambiar la de Google)
  function aplicarFoto(url) {
    S.me.foto = url; S.perfiles[S.me.uid] = { nombre: S.me.nombre, foto: url };
    ponerAvatar($("miAv"), S.me.nombre, url); renderLista();
    if (!$("modal").hidden) abrirAjustes();
  }
  $("fotoPerfil").onchange = async () => {
    const f = $("fotoPerfil").files[0]; $("fotoPerfil").value = "";
    if (!f) return;
    if (!String(f.type).startsWith("image/")) return toast("Ese archivo no es una imagen", true);
    try {
      toast("Procesando foto…");
      const url = await comprimirAv(f);
      await S.b.actualizarFoto(S.me.uid, url);
      aplicarFoto(url); toast("Foto actualizada");
    } catch (e) { toast(e.message, true); }
  };


  /* ---------- Estado en línea ---------- */
  // Cada cuenta abierta marca "estoy aquí" en Firestore cada minuto; solo la leen las personas con las que ya tienes un chat.
  function estadoDe(uid) {
    const p = S.presencia[uid];
    if (!p || !p.visible) return { online: false, texto: "desconectado" };
    const edad = Date.now() + S.skew - p.ts;
    if (edad < 150000) return { online: true, texto: "en línea" };
    const min = Math.max(1, Math.round(edad / 60000));
    const t = min < 60 ? min + " min" : (min < 1440 ? Math.round(min / 60) + " h" : Math.round(min / 1440) + " d");
    return { online: false, texto: "últ. vez hace " + t };
  }
  // Con el estado oculto solo se escribe al cambiarlo (así no se gastan escrituras de la base)
  function latir(forzar) { if (S.me && (S.mostrarEstado || forzar)) { try { Promise.resolve(S.b.latido(S.me.uid, S.mostrarEstado)).catch(() => {}); } catch (e) {} } }
  function iniciarPresencia() {
    detenerPresencia();
    latir(true);
    S.timerLatido = setInterval(latir, 60000);
    S.timerEstados = setInterval(pintarEstados, 30000);   // envejece los "en línea" sin esperar un cambio
    S.onVis = () => { if (!document.hidden) latir(); };
    document.addEventListener("visibilitychange", S.onVis);
  }
  function detenerPresencia() {
    clearInterval(S.timerLatido); clearInterval(S.timerEstados);
    if (S.onVis) document.removeEventListener("visibilitychange", S.onVis);
    S.onVis = null; S.timerLatido = S.timerEstados = null;
    if (S.unsubPres) S.unsubPres();
    S.unsubPres = null; S.uidsPres = "";
  }
  function suscribirPresencia() {
    if (!S.me) return;
    const uids = Array.from(new Set(S.chats.map(c => c.otro).concat([S.me.uid]))).sort();
    const clave = uids.join(",");
    if (clave === S.uidsPres) return;
    if (S.unsubPres) S.unsubPres();
    S.uidsPres = clave;
    S.unsubPres = S.b.escucharPresencia(uids, (uid, p) => {
      if (!S.me) return;
      if (p) S.presencia[uid] = p; else delete S.presencia[uid];
      if (uid === S.me.uid && p && p.servidor) S.skew = p.ts - Date.now();   // corrige el desfase del reloj
      pintarEstados();
    });
  }
  function pintarEstados() { if (!S.me) return; renderLista(); cabecera(); }

  /* ---------- Mensajes nuevos y notificaciones ---------- */
  // Las notificaciones SOLO dicen quién te escribió: "<Usuario> te ha mandado un mensaje". Nunca llevan el contenido.
  function notifSoportadas() { return typeof Notification !== "undefined"; }
  function notifApagadas() { try { return localStorage.getItem("ipher.notif") === "off"; } catch (e) { return false; } }
  function setNotif(on) { try { localStorage.setItem("ipher.notif", on ? "on" : "off"); } catch (e) {} }
  function notifActivas() { return notifSoportadas() && Notification.permission === "granted" && !notifApagadas(); }

  function notificar(c) {
    if (!notifActivas()) return;
    const opts = { body: nombreDe(c.otro) + " te ha mandado un mensaje", tag: c.id, renotify: true, icon: "icon-192.png", badge: "icon-192.png" };
    const directa = () => { try { new Notification("ipher Chat", opts); } catch (e) {} };
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        navigator.serviceWorker.getRegistration().then(reg => { if (reg && reg.showNotification) reg.showNotification("ipher Chat", opts); else directa(); }).catch(directa);
      } else directa();
    } catch (e) { directa(); }
  }
  function claveVisto() { return "ipher.visto." + S.me.uid; }
  function cargarVisto() { try { S.visto = JSON.parse(localStorage.getItem(claveVisto()) || "{}"); } catch (e) { S.visto = {}; } }
  function guardarVisto() { try { localStorage.setItem(claveVisto(), JSON.stringify(S.visto)); } catch (e) {} }
  function marcarVisto(c) { if (!S.me || !c) return; S.visto[c.id] = c.ultimo || Date.now(); guardarVisto(); }
  function esNoLeido(c) { return !!(S.me && c.ultimoDe && c.ultimoDe !== S.me.uid && (c.ultimo || 0) > (S.visto[c.id] || 0)); }
  function actualizarTitulo() {
    const n = S.chats.filter(esNoLeido).length;
    document.title = (n ? "(" + n + ") " : "") + "ipher Chat";
  }
  function viendoChat(c) {
    return !!(S.actual && S.actual.id === c.id && !document.hidden && (typeof document.hasFocus !== "function" || document.hasFocus()));
  }
  function procesarNoLeidos(lista) {
    lista.forEach(c => {
      const prev = S.prevUltimo[c.id];
      S.prevUltimo[c.id] = c.ultimo;
      const ajeno = !!(c.ultimoDe && c.ultimoDe !== S.me.uid);
      if (ajeno) marcarRecibo(c.id, c.ultimo, viendoChat(c) ? c.ultimo : 0);   // te llegó (y, si lo estás viendo, lo viste)
      if (viendoChat(c)) { marcarVisto(c); return; }
      if (S.chatsListos && ajeno && (prev === undefined || c.ultimo > prev)) notificar(c);   // mensaje nuevo en vivo
    });
    S.chatsListos = true;
    renderLista(); actualizarTitulo();
  }
  // Al volver a la ventana, el chat abierto cuenta como leído
  window.addEventListener("focus", () => { if (S.me && S.actual) { marcarVisto(S.actual); alRecibir(S.actual, S.msgs); renderLista(); actualizarTitulo(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me && S.actual) alRecibir(S.actual, S.msgs); });


  /* ---------- Palomitas: enviado, entregado, visto ---------- */
  // 🕓 sin confirmar · ✓ enviado · ✓✓ gris: le llegó · ✓✓ azul: lo vio
  // Cada persona anota en `recibos/{su uid}` hasta qué mensaje le ha llegado ("entregado") y hasta cuál ha visto ("leido").
  const TITULO_ESTADO = { pendiente: "Enviando…", enviado: "Enviado", entregado: "Entregado", leido: "Visto" };
  function estadoEntrega(m) {
    if (m.pendiente) return "pendiente";
    const r = S.recibosOtro || {};
    const leido = S.mostrarLeido && r.leido && r.leido >= m.ts;
    const entregado = Math.max(r.entregado || 0, r.leido || 0) >= m.ts;
    return leido ? "leido" : (entregado ? "entregado" : "enviado");
  }
  function marcarRecibo(chatId, entregado, leido) {
    if (!S.me) return;
    const r = S.recibo[chatId] || (S.recibo[chatId] = { enviado: { entregado: 0, leido: 0 }, nuevo: { entregado: 0, leido: 0 }, t: null });
    if (entregado) r.nuevo.entregado = Math.max(r.nuevo.entregado, entregado);
    if (leido && S.mostrarLeido) { r.nuevo.leido = Math.max(r.nuevo.leido, leido); r.nuevo.entregado = Math.max(r.nuevo.entregado, leido); }
    if (r.t) return;
    r.t = setTimeout(() => {   // junta ráfagas de mensajes en una sola escritura
      r.t = null;
      const d = {};
      if (r.nuevo.entregado > r.enviado.entregado) d.entregado = r.nuevo.entregado;
      if (r.nuevo.leido > r.enviado.leido) d.leido = r.nuevo.leido;
      if (!S.me || !Object.keys(d).length) return;
      Object.assign(r.enviado, d);
      try { Promise.resolve(S.b.marcarRecibo(chatId, S.me.uid, d)).catch(() => {}); } catch (e) {}
    }, S.retardoRecibos);
  }
  // Llegaron mensajes del otro al chat abierto: ya "le llegaron" a esta persona; si está mirando, además los vio
  function alRecibir(c, lista) {
    if (!S.me || !c) return;
    const ajenos = (lista || []).filter(m => m.de !== S.me.uid && !m.pendiente);
    if (!ajenos.length) return;
    const max = Math.max.apply(null, ajenos.map(m => m.ts));
    marcarRecibo(c.id, max, viendoChat(c) ? max : 0);
  }

  /* ---------- Menú móvil ---------- */
  function cerrarMenu() { $("side").classList.remove("abierto"); $("velo").classList.remove("on"); }
  $("btnMenu").onclick = () => { $("side").classList.add("abierto"); $("velo").classList.add("on"); };
  $("velo").onclick = cerrarMenu;

  /* ---------- Acceso con correo y contraseña ---------- */
  let modoCrear = false;
  function modoAcceso(crear) {
    modoCrear = crear;
    $("tabEntrar").classList.toggle("on", !crear); $("tabCrear").classList.toggle("on", crear);
    $("cuNombre").hidden = !crear; $("cuClave2").hidden = !crear; $("cuOlvide").hidden = crear;
    $("cuEnviar").textContent = crear ? "Crear cuenta" : "Entrar";
    $("cuClave").autocomplete = crear ? "new-password" : "current-password";
    $("loginMsg").textContent = ""; $("loginInfo").textContent = "";
  }
  $("tabEntrar").onclick = () => modoAcceso(false);
  $("tabCrear").onclick = () => modoAcceso(true);
  const correoValido = c => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c);

  $("formCuenta").addEventListener("submit", async ev => {
    ev.preventDefault();
    const msg = $("loginMsg"); msg.textContent = ""; $("loginInfo").textContent = "";
    const correo = $("cuCorreo").value.trim(), clave = $("cuClave").value;
    if (!correoValido(correo)) { msg.textContent = "Escribe un correo válido."; return; }
    if (!clave) { msg.textContent = "Escribe tu contraseña."; return; }
    if (modoCrear) {
      if (clave.length < 8) { msg.textContent = "La contraseña debe tener al menos 8 caracteres."; return; }
      if (clave !== $("cuClave2").value) { msg.textContent = "Las contraseñas no coinciden."; return; }
    }
    $("cuEnviar").disabled = true;
    try {
      if (modoCrear) await S.b.registrar(correo, clave, $("cuNombre").value.trim().slice(0, 60));
      else await S.b.loginCorreo(correo, clave);
    } catch (e) { msg.textContent = e.message; }
    finally { $("cuEnviar").disabled = false; }
  });

  $("cuOlvide").onclick = async ev => {
    ev.preventDefault();
    const correo = $("cuCorreo").value.trim();
    $("loginMsg").textContent = ""; $("loginInfo").textContent = "";
    if (!correoValido(correo)) { $("loginMsg").textContent = "Escribe tu correo arriba y vuelve a tocar “Olvidé mi contraseña”."; return; }
    try { await S.b.recuperar(correo); $("loginInfo").textContent = "Si ese correo tiene cuenta, te enviamos un enlace para cambiar la contraseña."; }
    catch (e) { $("loginMsg").textContent = e.message; }
  };

  /* ---------- Arranque ---------- */
  $("loginBtn").onclick = async () => {
    $("loginMsg").textContent = ""; $("loginBtn").disabled = true;
    try { await S.b.loginGoogle(); } catch (e) { $("loginMsg").textContent = e.message; }
    finally { $("loginBtn").disabled = false; }
  };

  window.iniciarApp = function (backend, errorConfig, opciones) {
    S.b = backend;
    if (opciones && opciones.retardoRecibos != null) S.retardoRecibos = opciones.retardoRecibos;
    $("versionTxt").textContent = "versión " + VERSION + (backend ? " · conexión " + (backend.version || "ANTIGUA: sube backend-firebase.js") : "");
    try { console.info("ipher Chat", VERSION, backend && backend.version); } catch (e) {}
    if (opciones && opciones.comprimir) comprimir = opciones.comprimir;
    if (opciones && opciones.comprimirAvatar) comprimirAv = opciones.comprimirAvatar;
    if (errorConfig || !backend) { mostrarLogin(errorConfig || "Sin conexión con el servicio."); $("loginBtn").disabled = true; $("cuEnviar").disabled = true; return; }
    $("cargando").hidden = false;
    backend.onAuth(user => {
      if (!user) { limpiar(); mostrarLogin(); return; }
      entrar(user).catch(e => { limpiar(); mostrarLogin(e.message); });
    });
  };
})();
