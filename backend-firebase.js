// Conecta la app con Firebase (Auth con Google + Firestore). El resto de la app no sabe nada de Firebase.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, GoogleAuthProvider, signOut, setPersistence, browserLocalPersistence,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendPasswordResetEmail }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, orderBy, limitToLast, onSnapshot, addDoc, serverTimestamp, writeBatch, deleteDoc }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

function configValida(c) {
  return c && Object.values(c).every(v => typeof v === "string" && v && !v.startsWith("PEGA"));
}

if (!configValida(firebaseConfig)) {
  window.iniciarApp(null, "Falta configurar Firebase: pega tu firebaseConfig en public/firebase-config.js (mira el README).");
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const proveedor = new GoogleAuthProvider();
  proveedor.setCustomParameters({ prompt: "select_account" });

  const ms = t => (t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : Date.now()));

  function errorAmable(e, que) {
    const c = e && e.code;
    if (c === "auth/unauthorized-domain") return new Error("Este dominio no está autorizado: agrégalo en Firebase → Authentication → Configuración → Dominios autorizados.");
    if (c === "auth/operation-not-allowed") return new Error("Ese método de acceso no está activado: actívalo en Firebase → Authentication → Método de acceso (Google y/o Correo/contraseña).");
    if (c === "auth/email-already-in-use") return new Error("Ese correo ya tiene cuenta: usa Entrar (o Olvidé mi contraseña).");
    if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found" || c === "auth/invalid-login-credentials") return new Error("Correo o contraseña incorrectos.");
    if (c === "auth/weak-password") return new Error("La contraseña es muy débil (mínimo 6 caracteres).");
    if (c === "auth/invalid-email") return new Error("Ese correo no es válido.");
    if (c === "auth/too-many-requests") return new Error("Demasiados intentos: espera unos minutos.");
    if (c === "auth/network-request-failed") return new Error("Sin conexión: revisa tu internet.");
    if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return new Error("Se cerró la ventana de Google antes de terminar.");
    if (c === "permission-denied") return new Error("Firestore rechazó la operación" + (que ? " «" + que + "»" : "") + ": las reglas publicadas no la permiten. Publica en Firestore → Reglas el firestore.rules MÁS RECIENTE completo (debe contener 'ultimoDe' y 'presencia').");
    return e instanceof Error ? e : new Error(String(e));
  }

  let nombrePendiente = ""; // el nombre escrito al registrarse (onAuth se dispara antes de poder guardarlo en la cuenta)

  const backend = {
    version: "2026-12-19.3",
    onAuth(cb) {
      setPersistence(auth, browserLocalPersistence).catch(() => {});
      onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, nombre: u.displayName || nombrePendiente || (u.email || "").split("@")[0], email: u.email || "", foto: u.photoURL || "" } : null));
    },
    // Correo + contraseña: Firebase guarda la contraseña ya protegida (hash); nunca queda en Firestore ni en texto plano.
    async registrar(email, clave, nombre) {
      try {
        nombrePendiente = nombre || "";
        const cred = await createUserWithEmailAndPassword(auth, email, clave);
        if (nombre) await updateProfile(cred.user, { displayName: nombre }).catch(() => {});
      } catch (e) { nombrePendiente = ""; throw errorAmable(e, "crear la cuenta"); }
    },
    async loginCorreo(email, clave) {
      try { await signInWithEmailAndPassword(auth, email, clave); } catch (e) { throw errorAmable(e, "entrar"); }
    },
    async recuperar(email) {
      try { await sendPasswordResetEmail(auth, email); } catch (e) { throw errorAmable(e, "enviar el correo de recuperación"); }
    },
    async loginGoogle() {
      try { await signInWithPopup(auth, proveedor); }
      catch (e) {
        if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) { await signInWithRedirect(auth, proveedor); return; }
        throw errorAmable(e, "entrar con Google");
      }
    },
    logout() { return signOut(auth); },

    async perfilPropio(uid) {
      try { const s = await getDoc(doc(db, "users", uid)); return s.exists() ? s.data() : null; } catch (e) { throw errorAmable(e, "leer tu perfil"); }
    },
    async crearPerfil(user, llave, hash) {
      try {
        const b = writeBatch(db);
        b.set(doc(db, "users", user.uid), { nombre: user.nombre, email: user.email, foto: user.foto, llave: llave, creado: serverTimestamp() });
        b.set(doc(db, "perfiles", user.uid), { nombre: user.nombre, foto: user.foto });
        b.set(doc(db, "llaves", hash), { uid: user.uid });
        await b.commit();
      } catch (e) { throw errorAmable(e, "crear tu perfil"); }
    },
    async actualizarNombre(uid, nombre) {
      try {
        const b = writeBatch(db);
        b.update(doc(db, "users", uid), { nombre: nombre });
        b.update(doc(db, "perfiles", uid), { nombre: nombre });
        await b.commit();
      } catch (e) { throw errorAmable(e, "cambiar tu nombre"); }
    },
    async actualizarFoto(uid, foto) {
      try {
        const b = writeBatch(db);
        b.update(doc(db, "users", uid), { foto: foto });
        b.update(doc(db, "perfiles", uid), { foto: foto });
        await b.commit();
      } catch (e) { throw errorAmable(e, "cambiar tu foto"); }
    },
    async buscarPorLlave(hash) {
      try { const s = await getDoc(doc(db, "llaves", hash)); return s.exists() ? s.data().uid : null; } catch (e) { throw errorAmable(e, "buscar la llave"); }
    },
    async getPerfil(uid) {
      try { const s = await getDoc(doc(db, "perfiles", uid)); return s.exists() ? s.data() : null; } catch (e) { return null; }
    },

    escucharChats(uid, cb) {
      const q = query(collection(db, "chats"), where("miembros", "array-contains", uid));
      return onSnapshot(q, snap => cb(snap.docs.map(d => {
        const x = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, otro: x.miembros.find(m => m !== uid), ultimo: ms(x.ultimo), ultimoDe: x.ultimoDe || "" };
      })), () => cb([]));
    },
    async abrirChat(a, b) {
      try {
        const [x, y] = [a, b].sort();
        const ref = doc(db, "chats", x + "_" + y);
        const s = await getDoc(ref);
        if (!s.exists()) await setDoc(ref, { miembros: [x, y], ultimo: serverTimestamp() });
        return x + "_" + y;
      } catch (e) { throw errorAmable(e, "abrir el chat"); }
    },
    escucharMensajes(chatId, cb) {
      const q = query(collection(db, "chats", chatId, "mensajes"), orderBy("ts"), limitToLast(200));
      // includeMetadataChanges: avisa también cuando el servidor confirma el mensaje (reloj → ✓)
      return onSnapshot(q, { includeMetadataChanges: true }, snap => cb(snap.docs.map(d => {
        const x = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, de: x.de, texto: x.texto, ts: ms(x.ts), editado: !!x.editado, borrado: !!x.borrado, pendiente: d.metadata.hasPendingWrites };
      })), () => cb([]));
    },
    async enviar(chatId, de, texto) {
      try { await addDoc(collection(db, "chats", chatId, "mensajes"), { de: de, texto: texto, ts: serverTimestamp() }); }
      catch (e) { throw errorAmable(e, "enviar el mensaje"); }
      // El mensaje YA se envió. Lo de abajo solo anota "último mensaje" (orden de los chats y notificaciones).
      try { await updateDoc(doc(db, "chats", chatId), { ultimo: serverTimestamp(), ultimoDe: de }); }
      catch (e) { console.warn("No se pudo actualizar el chat (¿reglas desactualizadas?):", e && e.code, e && e.message); return { reglasViejas: true }; }
      return {};
    },

    async editarMensaje(chatId, msgId, texto) {
      try { await updateDoc(doc(db, "chats", chatId, "mensajes", msgId), { texto: texto, editado: true }); } catch (e) { throw errorAmable(e, "editar el mensaje"); }
    },
    async borrarMensaje(chatId, msgId) {
      try { await deleteDoc(doc(db, "chats", chatId, "mensajes", msgId)); } catch (e) { throw errorAmable(e, "eliminar el mensaje"); }
    },
    async borrarImagen(chatId, imgId) {
      try { await deleteDoc(doc(db, "chats", chatId, "imagenes", imgId)); } catch (e) { throw errorAmable(e, "borrar la imagen"); }
    },
    // Palomitas: recibos de entrega y lectura (números = hora del último mensaje entregado / visto)
    escucharRecibos(chatId, uid, cb) {
      return onSnapshot(doc(db, "chats", chatId, "recibos", uid), snap => cb(snap.exists() ? snap.data() : null), () => cb(null));
    },
    async marcarRecibo(chatId, uid, datos) {
      await setDoc(doc(db, "chats", chatId, "recibos", uid), datos, { merge: true });
    },

    // Estado en línea
    async latido(uid, visible) {
      await setDoc(doc(db, "presencia", uid), { ts: serverTimestamp(), visible: !!visible });
    },
    escucharPresencia(uids, cb) {
      const unsubs = uids.map(u => onSnapshot(doc(db, "presencia", u), snap => {
        if (!snap.exists()) { cb(u, null); return; }
        const x = snap.data({ serverTimestamps: "estimate" });
        cb(u, { ts: ms(x.ts), visible: !!x.visible, servidor: !snap.metadata.hasPendingWrites });
      }, () => cb(u, null)));
      return () => unsubs.forEach(f => f());
    },
    async actualizarUsuario(uid, datos) {
      try { await updateDoc(doc(db, "users", uid), datos); } catch (e) { throw errorAmable(e, "guardar el ajuste"); }
    },

    async enviarImagen(chatId, de, datos) {
      try {
        const r = await addDoc(collection(db, "chats", chatId, "imagenes"), { de: de, datos: datos, ts: serverTimestamp() });
        return r.id;
      } catch (e) { throw errorAmable(e, "guardar la imagen"); }
    },
    async getImagen(chatId, id) {
      try { const s = await getDoc(doc(db, "chats", chatId, "imagenes", id)); return s.exists() ? s.data() : null; } catch (e) { return null; }
    },

    escucharContactos(uid, cb) {
      return onSnapshot(collection(db, "users", uid, "contactos"), snap => {
        const m = {}; snap.docs.forEach(d => { m[d.id] = d.data(); }); cb(m);
      }, () => cb({}));
    },
    async guardarContacto(uid, otro, datos) {
      try { await setDoc(doc(db, "users", uid, "contactos", otro), datos, { merge: true }); } catch (e) { throw errorAmable(e, "guardar el contacto"); }
    }
  };

  window.iniciarApp(backend);
}
