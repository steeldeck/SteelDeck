// AtonicDrag — menu do botão SOM: três barras (MÚSICA, SOM DE CARRO e SOM DE SISTEMA) para ouvir só os carros, só a música ou mais um
// do que o outro. Ícone de altifalante riscado = barra a zero; altifalante com ondas = barra no máximo.
// As barras mudam o som logo; SALVAR DEFINIÇÕES guarda no aparelho e fecha. SOM DE SISTEMA = menus, spray, chave, contagem.
//   createSoundPanel({ get, set, save, blip }) -> { el, open(), close(), toggle(), isOpen, destroy() }

const MUTE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const LOUD = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ROWS = [['music', 'MÚSICA'], ['cars', 'SOM DE CARRO'], ['system', 'SOM DE SISTEMA']];

export function createSoundPanel({ get, set, save, blip }) {
  const el = document.createElement('div');
  el.className = 'ad-sound'; el.hidden = true;
  el.innerHTML = `<div class="ad-sound-box">${ROWS.map(([k, label]) => `
      <div class="ad-sound-row" data-k="${k}">
        <span class="ad-sound-label">${label}</span>
        <input class="ad-sound-range" type="range" min="0" max="100" step="1" aria-label="${label}">
        <button type="button" class="ad-sound-ico" data-v="0" aria-label="${label} sem som">${MUTE}</button>
        <button type="button" class="ad-sound-ico" data-v="100" aria-label="${label} no máximo">${LOUD}</button>
      </div>`).join('')}
    </div>
    <button type="button" class="ad-sound-save">SALVAR DEFINIÇÕES</button>`;
  const offs = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); offs.push(() => n.removeEventListener(ev, fn)); };
  // o painel não deixa os toques chegarem à consola (direcional, botões)
  ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'mousedown'].forEach((ev) => on(el, ev, (e) => e.stopPropagation()));

  const paint = (r) => { r.style.setProperty('--p', `${r.value}%`); };
  const fill = () => {
    const v = get();
    el.querySelectorAll('.ad-sound-row').forEach((row) => { const r = row.querySelector('input'); r.value = Math.round(v[row.dataset.k] * 100); paint(r); });
  };
  el.querySelectorAll('.ad-sound-row').forEach((row) => {
    const r = row.querySelector('input'); const k = row.dataset.k;
    on(r, 'input', () => { paint(r); set({ [k]: r.value / 100 }); });
    row.querySelectorAll('.ad-sound-ico').forEach((b) => on(b, 'click', () => { r.value = b.dataset.v; paint(r); set({ [k]: r.value / 100 }); blip('move'); }));
  });
  let saved = get();
  on(el.querySelector('.ad-sound-save'), 'click', () => { save(); saved = get(); blip('ok'); api.close(true); });

  const api = {
    el,
    get isOpen() { return !el.hidden; },
    open() { saved = get(); fill(); el.hidden = false; },
    /** fechar sem guardar repõe os níveis guardados */
    close(keep = false) { if (el.hidden) return; if (!keep) set(saved); el.hidden = true; },
    toggle() { if (el.hidden) api.open(); else api.close(); },
    destroy() { offs.forEach((f) => f()); el.remove(); },
  };
  return api;
}
