// hls.js (streams .m3u8 fora do Safari) — carregado do CDN só quando um canal é aberto.
const HLS = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
let p = null;
export function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  return p || (p = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = HLS; s.async = true;
    s.onload = () => (window.Hls ? res(window.Hls) : rej(new Error('hls.js')));
    s.onerror = () => { p = null; s.remove(); rej(new Error('Não foi possível carregar o motor HLS (sem rede?).')); };
    document.head.appendChild(s);
  }));
}
