// Conecta la app con Firebase (Auth con Google + Firestore). El resto de la app no sabe nada de Firebase.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, GoogleAuthProvider, signOut, setPersistence, browserLocalPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, orderBy, limitToLast, onSnapshot, addDoc, serverTimestamp, writeBatch }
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

  function errorAmable(e) {
    const c = e && e.code;
    if (c === "auth/unauthorized-domain") return new Error("Este dominio no está autorizado: agrégalo en Firebase → Authentication → Configuración → Dominios autorizados.");
    if (c === "auth/operation-not-allowed") return new Error("El acceso con Google no está activado: actívalo en Firebase → Authentication → Método de acceso.");
    if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return new Error("Se cerró la ventana de Google antes de terminar.");
    if (c === "permission-denied") return new Error("Firestore rechazó la operación: revisa que publicaste las reglas (firestore.rules).");
    return e instanceof Error ? e : new Error(String(e));
  }

  const backend = {
    onAuth(cb) {
      setPersistence(auth, browserLocalPersistence).catch(() => {});
      onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, nombre: u.displayName || (u.email || "").split("@")[0], email: u.email || "", foto: u.photoURL || "" } : null));
    },
    async loginGoogle() {
      try { await signInWithPopup(auth, proveedor); }
      catch (e) {
        if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) { await signInWithRedirect(auth, proveedor); return; }
        throw errorAmable(e);
      }
    },
    logout() { return signOut(auth); },

    async perfilPropio(uid) {
      try { const s = await getDoc(doc(db, "users", uid)); return s.exists() ? s.data() : null; } catch (e) { throw errorAmable(e); }
    },
    async crearPerfil(user, llave, hash) {
      try {
        const b = writeBatch(db);
        b.set(doc(db, "users", user.uid), { nombre: user.nombre, email: user.email, foto: user.foto, llave: llave, creado: serverTimestamp() });
        b.set(doc(db, "perfiles", user.uid), { nombre: user.nombre, foto: user.foto });
        b.set(doc(db, "llaves", hash), { uid: user.uid });
        await b.commit();
      } catch (e) { throw errorAmable(e); }
    },
    async actualizarNombre(uid, nombre) {
      try {
        const b = writeBatch(db);
        b.update(doc(db, "users", uid), { nombre: nombre });
        b.update(doc(db, "perfiles", uid), { nombre: nombre });
        await b.commit();
      } catch (e) { throw errorAmable(e); }
    },
    async buscarPorLlave(hash) {
      try { const s = await getDoc(doc(db, "llaves", hash)); return s.exists() ? s.data().uid : null; } catch (e) { throw errorAmable(e); }
    },
    async getPerfil(uid) {
      try { const s = await getDoc(doc(db, "perfiles", uid)); return s.exists() ? s.data() : null; } catch (e) { return null; }
    },

    escucharChats(uid, cb) {
      const q = query(collection(db, "chats"), where("miembros", "array-contains", uid));
      return onSnapshot(q, snap => cb(snap.docs.map(d => {
        const x = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, otro: x.miembros.find(m => m !== uid), ultimo: ms(x.ultimo) };
      })), () => cb([]));
    },
    async abrirChat(a, b) {
      try {
        const [x, y] = [a, b].sort();
        const ref = doc(db, "chats", x + "_" + y);
        const s = await getDoc(ref);
        if (!s.exists()) await setDoc(ref, { miembros: [x, y], ultimo: serverTimestamp() });
        return x + "_" + y;
      } catch (e) { throw errorAmable(e); }
    },
    escucharMensajes(chatId, cb) {
      const q = query(collection(db, "chats", chatId, "mensajes"), orderBy("ts"), limitToLast(200));
      return onSnapshot(q, snap => cb(snap.docs.map(d => {
        const x = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, de: x.de, texto: x.texto, ts: ms(x.ts) };
      })), () => cb([]));
    },
    async enviar(chatId, de, texto) {
      try {
        await addDoc(collection(db, "chats", chatId, "mensajes"), { de: de, texto: texto, ts: serverTimestamp() });
        await updateDoc(doc(db, "chats", chatId), { ultimo: serverTimestamp() });
      } catch (e) { throw errorAmable(e); }
    },

    escucharContactos(uid, cb) {
      return onSnapshot(collection(db, "users", uid, "contactos"), snap => {
        const m = {}; snap.docs.forEach(d => { m[d.id] = d.data(); }); cb(m);
      }, () => cb({}));
    },
    async guardarContacto(uid, otro, datos) {
      try { await setDoc(doc(db, "users", uid, "contactos", otro), datos, { merge: true }); } catch (e) { throw errorAmable(e); }
    }
  };

  window.iniciarApp(backend);
}
