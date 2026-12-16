// Mismo cifrado que Code.gs (Vigenère progresivo, alfabeto extendido, formato ⟦...⟧)
(function (root) {
const ALF = (function () {
  let s = "";
  for (let i = 32; i <= 126; i++) s += String.fromCharCode(i);
  return s + "áéíóúüñÁÉÍÓÚÜÑ¿¡\n";
})();
const N_ = ALF.length;

// Alfabeto de SALIDA: solo letras, números, acentos y griego. Sin * _ ~ ` < > : & ni espacios,
// para que Google Chat no los convierta en formato (negritas, links, emojis) y el cifrado llegue intacto.
const SEGURO = (function () {
  let s = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzáéíóúüñÁÉÍÓÚÜÑ";
  for (let c = 0x3b1; c <= 0x3c9; c++) if (c !== 0x3c2) s += String.fromCharCode(c);
  for (let c = 0x391; c <= 0x3a9; c++) if (c !== 0x3a2) s += String.fromCharCode(c);
  return s.slice(0, N_);
})();
const ABRE_ = "⟦";
const CIERRA_ = "⟧";

function escapar_(t) {
  let o = "";
  for (const ch of t) {
    if (ch === "\\") o += "\\\\";
    else if (ALF.indexOf(ch) >= 0) o += ch;
    else o += "\\u{" + ch.codePointAt(0).toString(16) + "}";
  }
  return o;
}

function desescapar_(t) {
  return t.replace(/\\(?:(\\)|u\{([0-9a-f]+)\})/g, (m, b, h) => b ? "\\" : String.fromCodePoint(parseInt(h, 16)));
}

function claveIdx_(clave) {
  const K = Array.from(clave).map(ch => ALF.indexOf(ch)).filter(i => i >= 0);
  if (!K.length) throw new Error("La clave de cifrado no tiene caracteres válidos.");
  return K;
}

function desplaz_(K, i) {
  return (K[i % K.length] + Math.floor(i / K.length)) % N_;
}

// Devuelve ⟦...⟧
function cifrar_(texto, clave) {
  const K = claveIdx_(clave);
  const pre = escapar_("ok:" + texto); // "ok:" sirve para detectar clave incorrecta al descifrar
  let o = "";
  for (let i = 0; i < pre.length; i++) {
    o += SEGURO[(ALF.indexOf(pre[i]) + desplaz_(K, i)) % N_];
  }
  return ABRE_ + o + CIERRA_;
}

// Recibe el cuerpo SIN ⟦ ⟧. Devuelve el texto, o null si no se pudo descifrar
function descifrar_(cuerpo, clave) {
  const K = claveIdx_(clave);
  let pre = "";
  for (let i = 0; i < cuerpo.length; i++) {
    const x = SEGURO.indexOf(cuerpo[i]);
    if (x < 0) return null;
    pre += ALF[(((x - desplaz_(K, i)) % N_) + N_) % N_];
  }
  const t = desescapar_(pre);
  return t.indexOf("ok:") === 0 ? t.slice(3) : null;
}

  root.VigenereGC = { cifrar: cifrar_, descifrar: descifrar_ };
})(typeof self !== "undefined" ? self : this);
