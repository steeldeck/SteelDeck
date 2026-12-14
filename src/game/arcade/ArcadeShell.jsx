// ScrapPlay — máquina de arcade à volta do ecrã de jogos (só o menu; dentro dos jogos o ecrã fica livre).
//  PC (>= 768 px): sala de arcade desfocada a encher a janela + máquina centrada.
//  Telemóvel: só a máquina, à largura toda (sem a sala, para não gastar espaço).
// Tudo o que está dentro do ecrã é a interface real da aba (abas, cartões, botões, demo).
import React, { useEffect, useState } from 'react';
import { Gamepad2, Clock } from 'lucide-react';
import { t, locale } from '@/i18n';
import './arcade.css';

// paleta dourada/âmbar fixa dentro da máquina (sobrepõe as cores do tema só aqui)
const GOLD_VARS = { '--c': '240 196 110', '--cd': '22 19 14', '--cb': '13 12 10' };

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  return now.toLocaleTimeString(locale(), { hour12: false });
}

// espaço livre entre a barra de estado (topo) e a barra de abas (fundo), para a máquina parada no PC
function useBars() {
  const [b, setB] = useState({ t: 32, b: 70 });
  useEffect(() => {
    const m = () => {
      const bar = document.querySelector('.tabbar'); const top = document.querySelector('.crt > .sticky');
      setB({ t: Math.round(top?.getBoundingClientRect().bottom || 32), b: Math.round(bar ? window.innerHeight - bar.getBoundingClientRect().top : 70) });
    };
    m(); window.addEventListener('resize', m); const id = setInterval(m, 1500);
    return () => { window.removeEventListener('resize', m); clearInterval(id); };
  }, []);
  return b;
}

export default function ArcadeShell({ children, right }) {
  const clock = useClock();
  const bars = useBars();
  return (
    <div className="arc-wrap" style={{ '--arc-t': `${bars.t}px`, '--arc-b': `${bars.b}px` }}>
      <div className="arc-room" aria-hidden="true" style={{ backgroundImage: "url('./arcade/sala.webp?v=2')" }} />
      <div className="arc-cab">
        {/* PC: moldura real da máquina (imagem em 3 partes: topo com letreiro, laterais que esticam, base) */}
        <img className="arc-img-top" src="./arcade/cab-top.webp?v=6" alt="" draggable="false" />
        <div className="arc-img-mid" aria-hidden="true" style={{ backgroundImage: "url('./arcade/cab-mid.webp?v=6')" }} />
        <img className="arc-img-bot" src="./arcade/cab-bot.webp?v=6" alt="" draggable="false" />
        {/* telemóvel: a mesma máquina com as margens de fora cortadas (ecrã mais largo) */}
        <img className="arc-imgm-top" src="./arcade/cabm-top.webp?v=1" alt="" draggable="false" />
        <div className="arc-imgm-mid" aria-hidden="true" style={{ backgroundImage: "url('./arcade/cabm-mid.webp?v=1')" }} />
        <img className="arc-imgm-bot" src="./arcade/cabm-bot.webp?v=1" alt="" draggable="false" />
        <header className="arc-marquee">
          <img className="arc-mascot l" src="./arcade/mascot-mr.webp" alt="" draggable="false" />
          <img className="arc-mascot r" src="./arcade/mascot-mrs.webp" alt="" draggable="false" />
          <h2 className="arc-logo" style={{ color: 'rgb(255 214 120)' }}>SCRAPPLAY</h2>
          <p className="arc-sub">{t('Offline retro arcade')} • {t('Jogos da casa')}</p>
          <div className="arc-grid" aria-hidden="true" />
        </header>
        <div className="arc-neck" aria-hidden="true"><i /><i /><i /></div>
        <div className="arc-screen" style={GOLD_VARS}>
          <div className="arc-bar">
            <Gamepad2 size={20} style={{ color: 'rgb(240 196 110)' }} />
            <h2 className="arc-title" style={{ color: 'rgb(246 232 200)' }}>ScrapPlay</h2>
            {right}
            <span className="arc-clock"><Clock size={13} style={{ color: 'rgb(240 196 110)' }} /> {t('HORA ATUAL: ')}{clock}</span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Etiquetas de arcade por cima da pré-visualização do jogo escolhido. */
export function DemoOverlay({ name, score }) {
  return (
    <>
      <span className="arc-demo-tag">DEMO - {String(name).toUpperCase()}</span>
      <span className="arc-hud">
        <span className="arc-score"><b>{score ?? '00.000'}</b><i>HI-SCORE</i></span>
        <span className="arc-credit">CREDIT <b>01</b></span>
      </span>
    </>
  );
}
