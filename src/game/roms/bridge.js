// EmulatorBridge: liga o ecrã do jogo a um núcleo de emulação (EmulatorJS num iframe isolado) ou a um jogo HTML5 próprio.
// A app envia botões/eixos e ordens (pausa, reinício, volume, estados) e recebe o estado do motor.
//
// Protocolo para jogos próprios (.html): a página recebe
//   window.postMessage({ type: 'steeldeck-input', button: 'A'|'B'|…|'up'|'down'|'left'|'right', pressed: true|false })
//   window.postMessage({ type: 'steeldeck-cmd', cmd: 'pause'|'resume'|'restart'|'mute'|'unmute' })
// e, para jogos que só leem o teclado, os botões são também convertidos em teclas (setas, Z, X, A, S, Q, W, Enter, Shift).
import { SYSTEM, EJS_CDN, EJS_VERSION } from './systems';

const BASE = import.meta.env.BASE_URL || './';
const HTML_KEYS = { up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39],
  A: ['KeyZ', 90, 'z'], B: ['KeyX', 88, 'x'], X: ['KeyA', 65, 'a'], Y: ['KeyS', 83, 's'], L: ['KeyQ', 81, 'q'], R: ['KeyW', 87, 'w'],
  L2: ['Digit1', 49, '1'], R2: ['Digit2', 50, '2'], START: ['Enter', 13, 'Enter'], SELECT: ['ShiftRight', 16, 'Shift'] };
// injetado no jogo HTML5: converte as mensagens da app em eventos de teclado
const SHIM = `<script>(function(){var K=${JSON.stringify(HTML_KEYS)};addEventListener('message',function(e){var m=e.data||{};if(m.type!=='steeldeck-input')return;var k=K[m.button];if(!k)return;var o={key:k[2]||k[0].replace('Arrow','Arrow'),code:k[0],keyCode:k[1],which:k[1],bubbles:true,cancelable:true};if(k[0].indexOf('Arrow')===0)o.key=k[0];var ev=new KeyboardEvent(m.pressed?'keydown':'keyup',o);(document.activeElement||document.body||document).dispatchEvent(ev);window.dispatchEvent(new KeyboardEvent(ev.type,o));});})();<\/script>`;

export class EmulatorBridge {
  constructor(host, { onStatus } = {}) {
    this.host = host; this.onStatus = onStatus || (() => {});
    this.frame = null; this.mode = null; this.system = null; this.waiters = new Map(); this.volume = 0.8; this.muted = false;
    this._msg = (ev) => {
      if (!this.frame || ev.source !== this.frame.contentWindow) return;
      const m = ev.data || {}; if (m.src !== 'steeldeck-emu') return;
      if (m.type === 'state' || m.type === 'sram' || m.type === 'shot') { this.waiters.get(m.type)?.(m.data); this.waiters.delete(m.type); return; }
      this.onStatus(m);
    };
    window.addEventListener('message', this._msg);
  }
  _post(msg, transfer) { this.frame?.contentWindow?.postMessage({ dst: 'steeldeck-emu', ...msg }, '*', transfer); }
  _frame(attrs) {
    // o motor anterior é descarregado com calma (about:blank) antes de ser tirado: tirá-lo a meio do arranque podia rebentar o separador
    const old = this.frame;
    if (old) { old.style.display = 'none'; try { old.src = 'about:blank'; } catch { /* ok */ } setTimeout(() => old.remove(), 400); }
    const f = document.createElement('iframe');
    Object.assign(f, attrs); f.title = 'jogo'; f.tabIndex = -1;
    f.setAttribute('allow', 'autoplay; gamepad; fullscreen');
    f.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#000';
    this.host.appendChild(f); this.frame = f; return f;
  }

  /** Abre uma ROM: { system, name, blob, bios?: Blob, state?: ArrayBuffer } */
  async load({ system, name, file, blob, bios, state, sram, core, parent, parentName }) {
    this.system = SYSTEM[system];
    if (system === 'html5') return this._loadHtml(blob);
    this.mode = 'emu';
    const f = this._frame({ src: `${BASE}emu/player.html` });
    await new Promise((res) => {
      const on = (ev) => { if (ev.source === f.contentWindow && ev.data?.type === 'ready') { window.removeEventListener('message', on); this._cancelReady = null; res(); } };
      this._cancelReady = () => { window.removeEventListener('message', on); res(); }; // destruído antes de estar pronto
      window.addEventListener('message', on);
    });
    if (this.frame !== f) return; // fechado entretanto
    // nome do ficheiro dentro do emulador: com extensão (os núcleos escolhem o formato por ela) e, nos arcades,
    // em minúsculas e igual ao romset (o FBNeo e o MAME identificam o jogo pelo nome do .zip)
    let fname = (file || name || 'game').split('/').pop().replace(/[#<$+%>!`&*'|{}\\?"=@:^\r\n]/g, '').trim() || 'game';
    if (['mame', 'neogeo'].includes(system)) fname = fname.toLowerCase();
    // core: outro núcleo para este jogo (arcada: MAME 2003-Plus ↔ FBNeo); parent: o jogo "pai" de um clone
    this._post({ type: 'load', core: core || this.system.core, name: fname, rom: blob, bios, state, sram, parent, parentName, volume: this.muted ? 0 : this.volume, cdn: EJS_CDN, version: EJS_VERSION });
  }
  async _loadHtml(blob) {
    this.mode = 'html';
    let html = await blob.text();
    html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + SHIM) : SHIM + html;
    // isolado: corre scripts mas não tem acesso à app (sem allow-same-origin)
    const f = this._frame({ srcdoc: html, sandbox: 'allow-scripts allow-pointer-lock' });
    f.onload = () => this.onStatus({ type: 'started' });
  }

  /** botão do comando: 'A'…'SELECT' ou 'up'/'down'/'left'/'right' */
  press(button, pressed) {
    if (this.mode === 'html') { this.frame?.contentWindow?.postMessage({ type: 'steeldeck-input', button, pressed }, '*'); return; }
    const map = { ...(this.system?.map || {}), up: 4, down: 5, left: 6, right: 7 };
    const idx = map[button]; if (idx == null) return;
    this._post({ type: 'input', index: idx, value: pressed ? 1 : 0 });
  }
  /** analógico esquerdo, x/y entre -1 e 1 (N64) */
  axis(x, y) {
    if (this.mode !== 'emu') return;
    const v = (n) => Math.round(Math.max(0, n) * 0x7fff);
    this._post({ type: 'input', index: 16, value: v(x) }); this._post({ type: 'input', index: 17, value: v(-x) });
    this._post({ type: 'input', index: 18, value: v(y) }); this._post({ type: 'input', index: 19, value: v(-y) });
  }
  resumeAudio() { if (this.mode === 'emu') this._post({ type: 'resume' }); }
  key(info, down) { if (this.mode === 'emu') this._post({ type: 'key', ...info, down }); }
  pause(on) {
    if (this.mode === 'html') this.frame?.contentWindow?.postMessage({ type: 'steeldeck-cmd', cmd: on ? 'pause' : 'resume' }, '*');
    else this._post({ type: 'pause', on });
  }
  restart() {
    if (this.mode === 'html') { const f = this.frame; if (f) { const d = f.srcdoc; f.srcdoc = ''; f.srcdoc = d; } }
    else this._post({ type: 'restart' });
  }
  setMuted(m) {
    this.muted = m;
    if (this.mode === 'html') this.frame?.contentWindow?.postMessage({ type: 'steeldeck-cmd', cmd: m ? 'mute' : 'unmute' }, '*');
    else this._post({ type: 'volume', value: m ? 0 : this.volume });
  }
  /** avanço rápido (só nos jogos do emulador) */
  fastForward(on) { if (this.mode === 'emu') this._post({ type: 'ff', on: !!on }); }
  get canSaveStates() { return this.mode === 'emu'; }
  saveState() { return new Promise((res) => { this.waiters.set('state', res); this._post({ type: 'saveState' }); setTimeout(() => { if (this.waiters.has('state')) { this.waiters.delete('state'); res(null); } }, 3000); }); }
  /** gravação do cartucho (SRAM) atual, ou null */
  getSram() {
    if (this.mode !== 'emu') return Promise.resolve(null);
    return new Promise((res) => { this.waiters.set('sram', res); this._post({ type: 'getSram' }); setTimeout(() => { if (this.waiters.has('sram')) { this.waiters.delete('sram'); res(null); } }, 1500); });
  }
  loadState(data) { this._post({ type: 'loadState', data }); }
  /** imagem real do ecrã do jogo (PNG em Uint8Array), ou null */
  screenshot() {
    if (this.mode !== 'emu') return Promise.resolve(null);
    return new Promise((res) => { this.waiters.set('shot', res); this._post({ type: 'screenshot' }); setTimeout(() => { if (this.waiters.has('shot')) { this.waiters.delete('shot'); res(null); } }, 3500); });
  }
  /** fecha o motor (o iframe) mas deixa a ponte pronta para outro load() */
  unload() {
    this._cancelReady?.();
    const f = this.frame; this.frame = null; this.mode = null;
    if (f) { f.style.display = 'none'; try { f.src = 'about:blank'; } catch { /* ok */ } setTimeout(() => f.remove(), 400); }
  }
  destroy() {
    window.removeEventListener('message', this._msg); this._cancelReady?.();
    const f = this.frame; this.frame = null;
    if (f) { f.style.display = 'none'; try { f.src = 'about:blank'; } catch { /* ok */ } setTimeout(() => f.remove(), 400); }
  }
}
if (typeof window !== 'undefined') window.EmulatorBridge = EmulatorBridge; // disponível para jogos/ferramentas próprias
