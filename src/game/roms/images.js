// Imagens da biblioteca ROM: preparar a capa escolhida na galeria e verificar se uma captura do ecrã serve.

const MAX_INPUT = 40 * 1024 * 1024; // imagens maiores do que isto são recusadas (evita encravar o telemóvel)
const COVER_MAX = 600;              // lado maior da capa guardada, em píxeis

const decode = async (blob) => {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob); const i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('decode')); }; i.src = u; });
};
const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob((b) => res(b), type, q));

/**
 * Valida e prepara uma imagem escolhida na galeria para ser a capa de um jogo.
 * Lê o ficheiro, confirma que é uma imagem que se consegue abrir, reduz para no máximo 600 px e devolve um Blob novo
 * (WebP, ou JPEG/PNG se o browser não fizer WebP). Lança Error com mensagem em português se não servir.
 */
export async function prepareCover(file) {
  if (!file) throw new Error('nenhuma imagem escolhida');
  const looksImage = /^image\//i.test(file.type || '') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
  if (!looksImage) throw new Error('o ficheiro escolhido não é uma imagem');
  if (!file.size) throw new Error('a imagem está vazia');
  if (file.size > MAX_INPUT) throw new Error('a imagem é demasiado grande (máx. 40 MB)');
  let img;
  try { img = await decode(file); } catch { throw new Error('a imagem está danificada ou o formato não é suportado neste aparelho'); }
  const w0 = img.width || img.naturalWidth; const h0 = img.height || img.naturalHeight;
  if (!w0 || !h0) { img.close?.(); throw new Error('a imagem não tem tamanho válido'); }
  const k = Math.min(1, COVER_MAX / Math.max(w0, h0)); const w = Math.max(1, Math.round(w0 * k)); const h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); img.close?.();
  const out = (await toBlob(c, 'image/webp', 0.86)) || (await toBlob(c, 'image/jpeg', 0.88)) || (await toBlob(c, 'image/png'));
  if (!out || !out.size) throw new Error('não foi possível converter a imagem');
  return out;
}

/**
 * Uma captura do ecrã do jogo serve para pré-visualização? Recusa ecrãs pretos/brancos ou de uma só cor
 * (logótipos a aparecer, transições, ecrãs vazios), que é o que muitos jogos mostram nos primeiros segundos.
 */
export async function usableShot(bytes) { // Uint8Array (do emulador) ou Blob (guardado)
  const size = bytes instanceof Blob ? bytes.size : bytes?.length;
  if (!size || size < 200) return false;
  try {
    const img = await decode(bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas'); c.width = 32; c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 32, 24); img.close?.();
    const d = x.getImageData(0, 0, 32, 24).data; let sum = 0; let sum2 = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; sum += l; sum2 += l * l; }
    const mean = sum / n; const variance = sum2 / n - mean * mean;
    return mean > 10 && mean < 248 && variance > 60;
  } catch { return false; }
}
