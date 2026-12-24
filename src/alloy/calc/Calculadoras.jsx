// ALLOY-C — "Calculadoras de campo": água, bateria, ração, temperatura, pressão e rádio, tudo no aparelho.
// Mesmo visual fixo de ImgPdf.jsx (tema escuro industrial, âmbar); as contas e as fontes estão em formulas.js.
import React, { useId, useState } from 'react';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { milhar, lixivia, LIXIVIA, GALAO, bateria, racao, AGUA, KCAL, temperatura, pressao, PASCAL, radio } from './formulas';
import { t, locale } from '@/i18n';

const C = { bg: '#101110', card: '#161716', line: '#3A3A3A', amber: '#E5B24C', warm: '#1E1910', text: '#F0F0EB', muted: '#8F8F88' };
const FONT = "'Courier Prime','IBM Plex Mono','Courier New',ui-monospace,monospace";
const GLOW = '0 0 12px rgba(229,178,76,0.35)';
const HAZARD = `repeating-linear-gradient(-45deg, ${C.amber} 0 7px, #111110 7px 14px)`;
const KEY = 'sd_alloy_calc'; // última calculadora escolhida
const card = (on) => (on ? { border: `1px solid ${C.amber}`, background: C.warm, boxShadow: GLOW } : { border: `1px solid ${C.line}`, background: C.card });

const nf = (n, opts) => new Intl.NumberFormat(locale(), opts).format(n).replace(/^-0$/, '0');
const fmt = (n, d = 2) => nf(n, { maximumFractionDigits: d });
const given = (v) => nf(Number(String(v).trim().replace(',', '.')), { maximumSignificantDigits: 12 }); // número tal como foi escrito
const small = (n) => (n >= 100 ? fmt(n) : nf(n, { maximumSignificantDigits: 5 })); // pressão: não perder os valores pequenos
const down = (n) => fmt(Math.floor(n * 10 + 1e-9) / 10, 1); // dias guardados: arredonda para baixo
const range = ([a, b]) => t('{a} a {b}', { a: fmt(a), b: fmt(b) });
const hm = (h) => { const m = Math.floor(h * 60 + 1e-6); return `${fmt(Math.floor(m / 60))}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}\u00a0min`; }; // espaços fixos: o número não se separa da unidade

function Field({ label, value, onChange, unit }) {
  const id = useId();
  const warn = !unit && milhar(value);
  return (
    <div className="min-w-0 flex flex-col">
      <label htmlFor={id} className="text-[12px] font-bold uppercase mb-2" style={{ color: C.text }}>{label}</label>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className="mt-auto w-full px-3.5 font-bold"
        style={{ height: 50, fontSize: 16, border: `1px solid ${C.line}`, background: C.card, color: C.text, borderRadius: 2, fontFamily: FONT }} />
      {warn && <p role="alert" className="mt-1.5 text-[12px]" style={{ color: C.amber }}>{t('Escreve o número sem separador de milhares (1000) ou com menos casas decimais.')}</p>}
    </div>
  );
}

function Segments({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="text-[12px] font-bold uppercase mb-2" style={{ color: C.text }}>{label}</p>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map(([v, l]) => (
          <button key={l} type="button" onClick={() => onChange(v)} aria-pressed={value === v} className="text-[14px] font-bold"
            style={{ ...card(value === v), minHeight: 48, color: value === v ? C.amber : C.text, borderRadius: 2 }}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Note({ children }) {
  return <p className="text-[12px] leading-relaxed" style={{ color: C.text }}>{children}</p>;
}
const Big = ({ children }) => <p className="text-[24px] min-[400px]:text-[28px] font-bold leading-tight break-words" style={{ color: C.amber }}>{children}</p>;
const Line = ({ children }) => <p className="mt-2 text-[13px] leading-relaxed" style={{ color: C.text }}>{children}</p>;

function Table({ rows, big }) {
  return (
    <table className="w-full text-left">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k} style={{ borderBottom: `1px solid ${C.line}` }}>
            <th scope="row" className="py-2 pr-3 text-[13px] font-normal" style={{ color: C.text }}>{k}</th>
            <td className={`py-2 text-right font-bold break-words ${big ? 'text-[20px]' : 'text-[14px]'}`} style={{ color: C.amber }}>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// resultado + fórmula + fonte; sem resultado (children vazio) nunca mostra um número
function Result({ children, formula, source }) {
  return (
    <>
      <div className="relative overflow-hidden flex items-center px-8 py-4" style={{ minHeight: 88, border: `1px solid ${C.amber}`, background: C.warm, borderRadius: 2, boxShadow: children ? GLOW : 'none' }}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-[20px]" style={{ background: HAZARD }} />
        <span aria-hidden className="absolute inset-y-0 right-0 w-[20px]" style={{ background: HAZARD }} />
        <div aria-live="polite" data-result="" className="flex-1 min-w-0">
          {children || <p className="text-center text-[14px] font-bold uppercase" style={{ color: C.muted }}>{t('Preenche os campos')}</p>}
        </div>
      </div>
      <div className="p-3.5 text-[12px] leading-relaxed" style={{ border: `1px solid ${C.line}`, background: C.card, borderRadius: 2 }}>
        <h3 className="font-bold" style={{ color: C.amber }}>{t('FÓRMULA')}</h3>
        <div data-formula="" className="mb-3 break-words" style={{ color: C.text }}>{formula.map((f) => <p key={f}>{f}</p>)}</div>
        <h3 className="font-bold" style={{ color: C.amber }}>{t('FONTE')}</h3>
        <p style={{ color: C.text }}>{source}</p>
      </div>
    </>
  );
}

function Water({ v, set }) {
  const r = lixivia(v);
  const g = LIXIVIA[v.conc];
  return (
    <>
      <Field label={t('Litros de água')} value={v.litros} onChange={set('litros')} />
      <Segments label={t('Concentração da lixívia')} value={v.conc} onChange={set('conc')} options={[[6, `${fmt(6)}%`], [8.25, `${fmt(8.25)}%`]]} />
      <Segments label={t('Água turva, com cor ou muito fria')} value={v.turva} onChange={set('turva')} options={[[false, t('Não')], [true, t('Sim')]]} />
      <Note>{t('Usa só lixívia sem perfume e sem detergente, com 6% ou 8,25% no rótulo. Outra concentração não serve para esta conta. Se a água estiver turva, deixa assentar e filtra antes.')}</Note>
      <Result source={t('EPA, Emergency Disinfection of Drinking Water')}
        formula={[t('litros × gotas por galão ({g}) ÷ {l}, arredondado à gota; a dobrar se a água estiver turva, com cor ou muito fria', { g, l: fmt(GALAO, 3) }),
          ...(r ? [`${given(v.litros)} L × ${g} ÷ ${fmt(GALAO, 3)}${v.turva ? ' × 2' : ''} → ${fmt(r.gotas)} ${r.gotas === 1 ? t('gota') : t('gotas')}`] : [])]}>
        {r && (
          <>
            <Big>{fmt(r.gotas)} {r.gotas === 1 ? t('gota') : t('gotas')} ({fmt(r.ml)} ml)</Big>
            <Line>{t('Mexe e espera {n} minutos.', { n: r.espera })}</Line>
            <Line>{t('Deve cheirar ligeiramente a cloro; se não, repete a dose e espera mais 15 minutos.')}</Line>
          </>
        )}
      </Result>
    </>
  );
}

function Battery({ v, set }) {
  const r = bateria(v);
  const wh = v.uni === 'Wh';
  const cap = r && (wh ? `${given(v.cap)} Wh` : `${given(v.cap)} ${v.uni}${v.uni === 'mAh' ? ` ÷ ${fmt(1000)}` : ''} × ${given(v.volts)} V`);
  return (
    <>
      <Field label={t('Capacidade')} value={v.cap} onChange={set('cap')} />
      <Segments label={t('Unidade')} value={v.uni} onChange={set('uni')} options={['Ah', 'mAh', 'Wh'].map((u) => [u, u])} />
      {!wh && <Field label={t('Tensão (volts)')} value={v.volts} onChange={set('volts')} />}
      <Field label={t('Parte utilizável (%)')} value={v.util} onChange={set('util')} />
      <Field label={t('Consumo (W)')} value={v.watts} onChange={set('watts')} />
      <Note>{t('A parte utilizável vem no manual da bateria.')}</Note>
      <Result source={t('Energia ÷ consumo, com rendimento de 80 a 85%')}
        formula={[t('energia (Wh) × parte utilizável × rendimento (80 a 85%) ÷ consumo (W)'),
          ...(r ? [`${cap} × ${given(v.util)}% × ${t('{a} a {b}', { a: 80, b: 85 })}% ÷ ${given(v.watts)} W = ${t('{a} a {b}', { a: hm(r.min), b: hm(r.max) })}`] : [])]}>
        {r && <Big>{t('de {a} a {b}', { a: hm(r.min), b: hm(r.max) })}</Big>}
      </Result>
    </>
  );
}

function Rations({ v, set }) {
  const r = racao(v);
  const n = r && `${given(v.pessoas)} × ${given(v.dias)}`;
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label={t('Pessoas')} value={v.pessoas} onChange={set('pessoas')} />
        <Field label={t('Dias')} value={v.dias} onChange={set('dias')} />
        <Field label={t('Litros guardados (opcional)')} value={v.agua} onChange={set('agua')} />
        <Field label={t('Kcal guardadas (opcional)')} value={v.kcal} onChange={set('kcal')} />
      </div>
      <Result source={t('OMS, nota técnica 9 (água) e ACNUR (2100 kcal)')}
        formula={[t('pessoas × dias × valor por pessoa e dia: {b} L para beber e comer, {s} L no total, {k} kcal', { b: range(AGUA.beber), s: range(AGUA.total), k: fmt(KCAL) }),
          ...(r ? [`${n} × ${range(AGUA.beber)} L = ${range(r.beber)} L`, `${n} × ${range(AGUA.total)} L = ${range(r.total)} L`, `${n} × ${fmt(KCAL)} kcal = ${fmt(r.kcal)} kcal`] : []),
          ...(r && r.diasAgua != null ? [`${given(v.agua)} L ÷ (${fmt(AGUA.beber[1])} L × ${given(v.pessoas)}) = ${down(r.diasAgua)} ${t('dias')}`] : []),
          ...(r && r.diasKcal != null ? [`${given(v.kcal)} kcal ÷ (${fmt(KCAL)} kcal × ${given(v.pessoas)}) = ${down(r.diasKcal)} ${t('dias')}`] : [])]}>
        {r && (
          <>
            <Big>{`${range(r.beber)}\u00a0L`}</Big>
            <Line>{t('Água para beber e comer')}</Line>
            <Table rows={[[t('Água, total de sobrevivência'), `${range(r.total)}\u00a0L`], [t('Comida'), `${fmt(r.kcal)}\u00a0kcal`]]} />
            {r.diasAgua != null && <Line>{t('A água guardada chega para {n} dias (só beber e comer).', { n: down(r.diasAgua) })}</Line>}
            {r.diasKcal != null && <Line>{t('A comida guardada chega para {n} dias.', { n: down(r.diasKcal) })}</Line>}
          </>
        )}
      </Result>
    </>
  );
}

const DEG = { C: '°C', F: '°F', K: 'K' };
function Temperature({ v, set }) {
  const r = temperatura(v.temp, v.de);
  const x = r && given(v.temp);
  const c = r && fmt(r.C);
  const steps = r && {
    F: v.de === 'F' ? null : `${v.de === 'C' ? x : c} × 9 ÷ 5 + 32 = ${fmt(r.F)} °F`,
    C: v.de === 'F' ? `(${x} − 32) × 5 ÷ 9 = ${c} °C` : v.de === 'K' ? `${x} − ${fmt(273.15)} = ${c} °C` : null,
    K: v.de === 'K' ? null : `${v.de === 'C' ? x : c} + ${fmt(273.15)} = ${fmt(r.K)} K`,
  };
  return (
    <>
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0"><Field unit label={t('Valor')} value={v.temp} onChange={set('temp')} /></div>
        {/* o teclado decimal do iPhone não tem o sinal menos */}
        <button type="button" onClick={() => set('temp')(/^\s*-/.test(v.temp) ? v.temp.replace('-', '') : `-${v.temp}`)} aria-label={t('Trocar o sinal')} className="shrink-0 text-[18px] font-bold" style={{ width: 50, height: 50, border: `1px solid ${C.line}`, background: C.card, color: C.amber, borderRadius: 2 }}>±</button>
      </div>
      <Segments label={t('Unidade')} value={v.de} onChange={set('de')} options={Object.entries(DEG)} />
      <Result source={t('Definições das unidades SI')}
        formula={['°F = °C × 9 ÷ 5 + 32', `K = °C + ${fmt(273.15)}`, ...(r ? [steps.C, steps.F, steps.K].filter(Boolean) : [])]}>
        {r && <Table big rows={Object.keys(DEG).filter((u) => u !== v.de).map((u) => [DEG[u], `${fmt(r[u])}\u00a0${DEG[u]}`])} />}
      </Result>
    </>
  );
}

function Pressure({ v, set }) {
  const r = pressao(v.press, v.pde);
  const others = Object.keys(PASCAL).filter((u) => u !== v.pde);
  return (
    <>
      <Field unit label={t('Valor')} value={v.press} onChange={set('press')} />
      <Segments label={t('Unidade')} value={v.pde} onChange={set('pde')} options={Object.keys(PASCAL).map((u) => [u, u])} />
      <Result source={t('Definições das unidades SI')}
        formula={[t('valor × pascais da unidade ÷ pascais da outra unidade'),
          ...(r ? others.map((u) => `${given(v.press)} ${v.pde} × ${given(PASCAL[v.pde])} ÷ ${given(PASCAL[u])} = ${small(r[u])} ${u}`) : [])]}>
        {r && <Table big rows={others.map((u) => [u, `${small(r[u])}\u00a0${u}`])} />}
      </Result>
    </>
  );
}

function RadioRange({ v, set }) {
  const r = radio(v);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label={t('Altura da antena 1 (m)')} value={v.h1} onChange={set('h1')} />
        <Field label={t('Altura da antena 2 (m)')} value={v.h2} onChange={set('h2')} />
      </div>
      <Result source={t('Horizonte de rádio com Terra 4/3')}
        formula={[`${t('alcance (km)')} = ${fmt(4.12)} × (√h1 + √h2)`, ...(r ? [`${fmt(4.12)} × (√${given(v.h1)} + √${given(v.h2)}) = ${fmt(r.radio, 1)} km (${t('ESTIMATIVA')})`] : [])]}>
        {r && (
          <>
            <Big>{t('ESTIMATIVA')}: {`${fmt(r.radio, 1)}\u00a0km`}</Big>
            <Line>{t('Só VHF/UHF em linha de vista; montes, prédios e potência reduzem.')}</Line>
          </>
        )}
      </Result>
    </>
  );
}

const CALCS = [['agua', 'ÁGUA', Water], ['bateria', 'BATERIA', Battery], ['racao', 'RAÇÃO', Rations], ['temperatura', 'TEMPERATURA', Temperature], ['pressao', 'PRESSÃO', Pressure], ['radio', 'RÁDIO', RadioRange]];
const readLast = () => { try { const id = localStorage.getItem(KEY); return CALCS.some((c) => c[0] === id) ? id : 'agua'; } catch { return 'agua'; } };

export default function Calculadoras({ onBack }) {
  const [sel, setSel] = useState(readLast);
  const [v, setV] = useState({ litros: '', conc: 6, turva: false, cap: '', uni: 'Ah', volts: '', util: '', watts: '', pessoas: '', dias: '', agua: '', kcal: '', temp: '', de: 'C', press: '', pde: 'bar', h1: '', h2: '' });
  const set = (k) => (x) => setV((cur) => ({ ...cur, [k]: x }));
  const choose = (id) => { setSel(id); try { localStorage.setItem(KEY, id); } catch { /* sem armazenamento */ } };
  const Calc = CALCS.find((c) => c[0] === sel)[2];

  return (
    <div className="min-h-full px-4 py-6" style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
      <div className="mx-auto" style={{ maxWidth: 780 }}>
        {/* 1. cabeçalho */}
        <div className="flex items-center gap-4 mb-6">
          <button type="button" onClick={onBack} aria-label={t('Voltar')} className="p-1 -ml-1" style={{ color: C.amber }}><ArrowLeft size={22} style={{ color: C.amber }} /></button>
          <div className="min-w-0">
            <h2 className="text-[19px] font-bold leading-tight" style={{ color: C.amber }}>{t('Calculadoras de campo')}</h2>
            <p className="text-[11px] uppercase" style={{ color: C.muted }}>ALLOY-C - {t('CALCULADORAS OFFLINE')}</p>
          </div>
        </div>

        {/* 2. aviso */}
        <p className="flex items-center gap-3 px-3.5 py-3 mb-5 text-[11px] font-bold uppercase leading-relaxed" style={{ border: `1px solid ${C.amber}`, background: C.warm, color: C.amber, borderRadius: 2 }}>
          <AlertTriangle size={15} className="shrink-0" style={{ color: C.amber }} /> <span>{t('SISTEMA OPERACIONAL - CONTAS FEITAS NO APARELHO, SEM INTERNET. CONFIRMA SEMPRE NO RÓTULO OU NO MANUAL.')}</span>
        </p>

        {/* 3. escolha */}
        <div className="grid grid-cols-3 min-[640px]:grid-cols-6 gap-2.5 mb-6">
          {CALCS.map(([id, l]) => (
            <button key={id} type="button" onClick={() => choose(id)} aria-pressed={sel === id} className="min-w-0 flex flex-col items-center gap-1.5 px-1 pt-1 pb-2.5" style={{ ...card(sel === id), borderRadius: 2 }}>
              <img src={`./alloy/calc/${id}.webp`} alt="" width={240} height={240} style={{ width: '100%', maxWidth: 104, height: 'auto', aspectRatio: '1' }} />
              <span className="text-[12px] font-bold uppercase" style={{ color: sel === id ? C.amber : C.text }}>{t(l)}</span>
            </button>
          ))}
        </div>

        {/* 4. campos, resultado, fórmula e fonte */}
        <div className="flex flex-col gap-5"><Calc v={v} set={set} /></div>
      </div>
    </div>
  );
}
