// SteelCine+ — entrada do cofre: a imagem inteira com os campos Id/Key por cima da claquete.
// As medidas do CSS estão em píxeis da imagem original e são multiplicadas por --u (escala no ecrã).
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { t } from '@/i18n';
import './loginCofre.css';

const CENAS = {
  largo: { img: './cinema/steelcine-login.jpg', sombra: './cinema/steelcine-escuro.webp', l: 2576, a: 1449 },
  alto: { img: './cinema/steelcine-login-alto.jpg', sombra: './cinema/steelcine-escuro-alto.webp', l: 1449, a: 2576 },
};
const CLAQUETE = { topo: 1865, largura: 770 }; // na imagem ao alto: é para aqui que a cena se aproxima ao escrever

/** onLogin(nome, senha) rejeita com Error(mensagem) quando o acesso falha. */
export default function LoginCofre({ onLogin, onClose, error = '' }) {
  const [id, setId] = useState('Mr.Steel'); const [key, setKey] = useState('');
  const [show, setShow] = useState(false); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [perto, setPerto] = useState(!!error);
  const root = useRef(null); const keyRef = useRef(null); const uid = useId();
  const [forma, vars] = useCena(root); const { img, sombra } = CENAS[forma];
  useLampada(root);

  const texto = busy ? t('A abrir o cofre…') : msg || error;
  const erro = !busy && !!texto;
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    if (!id.trim() || !key) { setMsg(id.trim() ? t('Falta a Key') : t('Falta o Id')); setPerto(true); return; }
    setMsg(''); setBusy(true);
    try { await onLogin(id, key); } catch (x) { setMsg(x.message); setPerto(true); setBusy(false); }
  }
  const campo = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, readOnly: busy, 'aria-invalid': erro, 'aria-describedby': `${uid}-msg` };

  return (
    <div ref={root} className={`lc lc-${forma}${perto ? ' lc-perto' : ''}`} style={vars}
      onPointerDown={(e) => { if (!e.target.closest('.lc-form > *')) setPerto(false); }}>
      <img className="lc-fundo" src={img} alt="" />
      <div className="lc-principal">
        <div className="lc-cena">
          <img className="lc-img" src={img} alt="SteelCine+" draggable="false" />
          <img className="lc-img lc-escuro" src={sombra} alt="" draggable="false" />
          <form className="lc-form" onSubmit={submit} onFocus={(e) => { if (e.target.matches('input')) setPerto(true); }} aria-busy={busy} autoComplete="off" noValidate>
            {/* ao alto, tocar em qualquer ponto da claquete aproxima e abre o teclado */}
            <button type="button" className="lc-toque" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => keyRef.current.focus({ preventScroll: true })} />
            <p id={`${uid}-msg`} role={erro ? 'alert' : 'status'} className={`lc-msg${erro ? ' lc-msg-erro' : ''}`}>{texto}</p>
            <input {...campo} className="lc-campo lc-id" aria-label="Id" maxLength={40} autoComplete="off" value={id} onChange={(e) => { setId(e.target.value); setMsg(''); }} />
            <input {...campo} ref={keyRef} className="lc-campo lc-key" aria-label="Key" type={show ? 'text' : 'password'} autoComplete="new-password" enterKeyHint="go" value={key} onChange={(e) => { setKey(e.target.value); setMsg(''); }} />
            <button type="button" className="lc-btn lc-ver" onClick={() => setShow((s) => !s)} aria-label={show ? t('Ocultar Key') : t('Mostrar Key')} aria-pressed={show}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" />{!show && <path d="M4 20 20 4" />}</svg>
            </button>
            <button type="submit" className="lc-btn lc-entrar" aria-label={t('Entrar')} disabled={busy}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15L20 12Z" /></svg></button>
          </form>
        </div>
      </div>
      <button type="button" className="lc-fechar" onClick={onClose} aria-label={t('Fechar')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg></button>
    </div>
  );
}

/** Escolhe a imagem (larga ou ao alto) e calcula a escala e a posição para o ecrã. */
function useCena(root) {
  const [cena, setCena] = useState(['largo', {}]);
  useLayoutEffect(() => {
    let antes = 0;
    const medir = () => {
      const { clientWidth: w, clientHeight: h } = root.current;
      if (w === antes && document.activeElement?.matches('.lc input')) return; // só abriu o teclado: não mexe na cena
      antes = w;
      const forma = w < h ? 'alto' : 'largo'; const alto = forma === 'alto'; const { l, a } = CENAS[forma];
      const cabe = Math.min(w / l, h / a);
      const x = (w - l * cabe) / 2; const y = alto ? h - a * cabe : (h - a * cabe) / 2;
      const u = alto ? Math.max(cabe, Math.min(w, 520) / CLAQUETE.largura) : cabe; // escala da vista aproximada
      setCena([forma, {
        '--l': l, '--a': a, '--u': `${u}px`, '--k': cabe / u, '--x': `${x}px`, '--y': `${y}px`,
        '--px': `${Math.max(0, (w - 520) / 2)}px`, '--py': `${64 - CLAQUETE.topo * u}px`, '--folga': y > 1 ? `${90 * u}px` : '0px',
      }]);
    };
    medir(); window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [root]);
  return cena;
}

/** A lâmpada do teto falha de vez em quando (parada com "reduzir movimento"). */
function useLampada(root) {
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let timer;
    const entre = (a, b) => a + Math.random() * (b - a);
    const sombra = (v) => el.style.setProperty('--sombra', v);
    const falha = (mais) => {
      sombra(entre(0.55, 1).toFixed(2));
      timer = setTimeout(() => {
        sombra(0);
        timer = mais > 0 ? setTimeout(() => falha(mais - 1), entre(400, 750)) : setTimeout(() => falha(Math.random() < 0.5 ? 1 : 0), entre(2500, 8000));
      }, Math.random() < 0.2 ? entre(900, 1800) : entre(120, 320));
    };
    timer = setTimeout(() => falha(1), 1500);
    return () => clearTimeout(timer);
  }, [root]);
}
