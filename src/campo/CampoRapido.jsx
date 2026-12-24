import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { t } from '@/i18n';
import { useCountry } from '@/geo/country';
import { emergencyNumber } from '@/geo/emergency';
import { FICHAS } from './fichas';

// cores por classe: em style, os temas (themeDark/themeLight.css) trocam-nas por outras
const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--c))]';
const BASE = `min-h-[48px] px-3 rounded-[8px] text-[18px] font-bold flex items-center justify-center text-center ${FOCO}`;
const CHEIO = `${BASE} w-full bg-[rgb(var(--c))] text-[rgb(var(--cb))]`;
const SEC = `${BASE} bg-[rgb(var(--cd))] text-[rgb(var(--c))] border border-[rgb(var(--c)/0.5)]`;
const COR = { '--ac': 'var(--c)' }; // títulos na cor do texto, não na de destaque do separador
const AVISO = { color: '#ff6600' }; // no Bege, o themeLight.css escurece este laranja

// A ficha aberta fica no histórico (sdCampo = id): o botão voltar fecha-a, e se o separador voltar a montar
// (ex.: país acabado de detetar) a ficha continua aberta.
const daHistoria = () => FICHAS.find((f) => f.id === window.history.state?.sdCampo) || null;

export default function CampoRapido() {
  const [ficha, setFicha] = useState(daHistoria);
  const { state } = useLocation();
  const secao = useRef(null);

  useEffect(() => { if (state?.campo) secao.current.scrollIntoView(); }, []); // veio do menu ≡
  useEffect(() => {
    const onPop = () => setFicha(daHistoria());
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop);
  }, []);

  const mostrar = (f) => {
    window.history[ficha ? 'replaceState' : 'pushState']({ ...(window.history.state || {}), sdCampo: f.id }, '');
    setFicha(f);
  };
  const fechar = () => { setFicha(null); if (window.history.state?.sdCampo) window.history.back(); };

  return (
    <section ref={secao} aria-labelledby="campo-titulo" className="mb-4 scroll-mt-36" style={COR}>
      <h2 id="campo-titulo" className="text-[18px] font-bold uppercase mb-3">{t('CAMPO RÁPIDO')}</h2>
      <div className="grid grid-cols-2 gap-3">
        {FICHAS.map((f) => (
          <button key={f.id} id={`campo-${f.id}`} type="button" onClick={() => mostrar(f)} className={`${SEC} min-h-[64px] min-w-0 py-2`}>{t(f.titulo)}</button>
        ))}
      </div>
      {ficha && <Ficha ficha={ficha} mostrar={mostrar} fechar={fechar} />}
    </section>
  );
}

function Ficha({ ficha, mostrar, fechar }) {
  const n = emergencyNumber(useCountry().code);
  const caixa = useRef(null);
  const corpo = useRef(null);
  const atual = useRef(ficha); atual.current = ficha;
  const vizinha = (d) => mostrar(FICHAS[(FICHAS.indexOf(ficha) + d + FICHAS.length) % FICHAS.length]);

  useEffect(() => { corpo.current.scrollTop = 0; }, [ficha]);

  // o foco entra na ficha, não sai para a app por baixo (inert) e volta ao cartão ao fechar
  useEffect(() => {
    const app = document.getElementById('root');
    app.inert = true;
    caixa.current.focus();
    return () => { app.inert = false; document.getElementById(`campo-${atual.current.id}`)?.focus(); };
  }, []);

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  // ecrã sempre ligado; o browser larga o pedido quando a página fica escondida, por isso pede outra vez ao voltar
  useEffect(() => {
    let lock = null; let gone = false;
    const larga = (l) => l?.release().catch(() => {});
    const pede = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const l = await navigator.wakeLock?.request('screen'); if (gone) larga(l); else lock = l; } catch { /* recusado (ex.: bateria fraca) */ }
    };
    pede();
    document.addEventListener('visibilitychange', pede);
    return () => { gone = true; document.removeEventListener('visibilitychange', pede); larga(lock); };
  }, []);

  return createPortal(
    <div ref={caixa} role="dialog" aria-modal="true" aria-labelledby="ficha-titulo" tabIndex={-1}
      className="fixed inset-0 z-[3000] flex flex-col outline-none text-[18px] leading-normal bg-[rgb(var(--cb))] text-[rgb(var(--c))]"
      style={{ ...COR, padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)' }}>
      <header className="border-b border-[rgb(var(--c)/0.3)]">
        <div className="max-w-[480px] mx-auto px-4 py-2 flex items-center gap-3">
          <h2 id="ficha-titulo" className="flex-1 min-w-0 text-[24px] leading-tight font-bold">{t(ficha.titulo)}</h2>
          <button type="button" onClick={fechar} className={SEC}>{t('Fechar')}</button>
        </div>
      </header>

      <div ref={corpo} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="max-w-[480px] mx-auto p-4 space-y-4 break-words">
          <div><h3 className="font-bold">{t('Quando usar')}</h3><p>{t(ficha.quando)}</p></div>
          <ol className="list-decimal pl-8 space-y-3">
            {ficha.passos.map((p) => <li key={p}>{t(p, { n })}</li>)}
          </ol>
          <div className="font-bold" style={AVISO}>
            <h3 style={AVISO}>{t('Nunca')}</h3>
            {ficha.nunca.map((p) => <p key={p} className="mt-1">{t(p)}</p>)}
          </div>
          {ficha.nota && <div><h3 className="font-bold">{t('Nota')}</h3><p>{t(ficha.nota)}</p></div>}
          <div className="text-[14px] text-[rgb(var(--c)/0.7)]">
            <h3 className="font-bold" style={{ '--ac': 'var(--c) / 0.7' }}>{t('Fontes')}</h3>
            {ficha.fontes.map((f) => (
              <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className={`min-h-[48px] py-1 flex items-center underline ${FOCO}`}>{t(f.nome)} ({t(f.ano)})</a>
            ))}
          </div>
        </div>
      </div>

      <footer className="border-t border-[rgb(var(--c)/0.3)]">
        <div className="max-w-[480px] mx-auto px-4 py-2 grid grid-cols-2 gap-2">
          {ficha.sos && <a href={`tel:${n}`} className={`${CHEIO} col-span-2`}>{t('Ligar {n}', { n })}</a>}
          <button type="button" onClick={() => vizinha(-1)} className={SEC}>{t('Anterior')}</button>
          <button type="button" onClick={() => vizinha(1)} className={SEC}>{t('Seguinte')}</button>
        </div>
      </footer>
    </div>, document.body);
}
