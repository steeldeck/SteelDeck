// Relatório da análise de uma pasta de .zip (sem importar nem alterar os ficheiros): tabela Nome do ZIP / Estado /
// Ficheiros Internos / Sistema Detetado / Observações, resumo, exportar CSV, testar 1 jogo por sistema e importar só os OK.
import React, { useMemo, useState } from 'react';
import { X, Download, Play, CheckCircle2, AlertTriangle, Upload } from 'lucide-react';
import { reportCsv, fmtSize } from './zipReport';
import { importFiles, listRoms } from './library';
import { t } from '@/i18n';

const box = { background: 'rgb(var(--cd))', border: '1px solid rgb(var(--c) / 0.6)', boxShadow: '0 0 18px rgb(var(--c) / 0.35)' };
const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' };
const TESTABLE = (r) => r.status === 'OK' && r.systemId && !['bios', 'cue'].includes(r.systemId);

export default function ZipReport({ rows, onClose, onPlay }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const ok = rows.filter((r) => r.status === 'OK'); const bad = rows.filter((r) => r.status === 'Erro');
  // 1 jogo por sistema (o primeiro que está OK)
  const perSystem = useMemo(() => {
    const seen = new Map();
    rows.filter(TESTABLE).forEach((r) => { const k = r.systemId === 'pack' ? `pack:${r.name}` : r.system; if (!seen.has(k) && (r.systemId !== 'pack' || seen.size < 12)) seen.set(k, r); });
    return [...seen.values()].filter((r) => r.systemId !== 'pack').slice(0, 16);
  }, [rows]);
  const sysOf = (file) => rows.find((r) => r.file === file)?.systemId;
  const choose = (file, cands) => Promise.resolve({ system: cands.some((c) => c.id === sysOf(file)) ? sysOf(file) : cands[0].id });

  const exportCsv = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([reportCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    a.download = 'relatorio-zips.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const test = async (r) => {
    setBusy(r.name); setMsg('');
    try {
      const t0 = Date.now();
      const res = await importFiles([r.file], { chooseSystem: choose });
      if (res.corrupt?.length) { setMsg(`${t('Não importado')}: ${res.corrupt[0]}`); return; }
      const all = await listRoms();
      const inner = r.files.length === 1 ? r.files[0].name.split('/').pop() : null;
      const rom = all.filter((x) => x.added >= t0).sort((a, b) => b.added - a.added)[0] || all.find((x) => x.file === r.name || (inner && x.file === inner));
      if (!rom) { setMsg(t('Não foi possível importar este zip.')); return; }
      onClose(); onPlay(rom);
    } catch (e) { setMsg(`${t('Erro')}: ${e.message || e}`); } finally { setBusy(''); }
  };
  const importOk = async () => {
    setBusy('*'); setMsg('');
    try {
      const res = await importFiles(ok.map((r) => r.file), { chooseSystem: choose });
      setMsg(t('{a} jogo(s) importado(s), {d} já existia(m), {c} recusado(s) por estarem corrompidos.', { a: res.added, d: res.dup, c: res.corrupt?.length || 0 }));
    } catch (e) { setMsg(`${t('Erro')}: ${e.message || e}`); } finally { setBusy(''); }
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-2 sm:p-4" style={{ background: '#000000c0' }} role="dialog" aria-modal="true" aria-labelledby="zr-title">
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-sm" style={box}>
        <div className="flex items-center gap-2 p-3" style={{ borderBottom: '1px solid rgb(var(--c) / 0.3)' }}>
          <h3 id="zr-title" className="flex-1 text-xs uppercase tracking-wider font-bold">{t('Relatório dos .zip')} · {rows.length}</h3>
          <button type="button" onClick={exportCsv} className="flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider" style={btn}><Download size={12} /> CSV</button>
          <button type="button" onClick={onClose} aria-label={t('Fechar')} className="p-1 rounded-sm" style={btn}><X size={14} /></button>
        </div>
        <div className="p-3 overflow-y-auto">
          <p className="text-[11px] mb-3 flex flex-wrap gap-x-4 gap-y-1" style={{ color: 'rgb(var(--c) / 0.85)' }}>
            <span className="flex items-center gap-1"><CheckCircle2 size={13} /> {ok.length} OK</span>
            <span className="flex items-center gap-1" style={{ color: bad.length ? '#ff6a4a' : undefined }}><AlertTriangle size={13} /> {bad.length} {t('com erro')}</span>
            <span style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Nada foi importado nem alterado: os ficheiros originais ficam como estão.')}</span>
          </p>
          {perSystem.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] uppercase tracking-wider mb-1.5" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Testar 1 jogo por sistema')}</p>
              <div className="flex flex-wrap gap-1.5">
                {perSystem.map((r) => (
                  <button key={r.name} type="button" disabled={!!busy} onClick={() => test(r)} className="flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] disabled:opacity-50" style={btn} title={r.name}>
                    <Play size={11} /> <b>{r.system.split(' (')[0]}</b>: {r.name}{busy === r.name ? ' …' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msg && <p className="text-[11px] mb-3" style={{ color: '#ffb000' }}>{msg}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse" style={{ minWidth: 820 }}>
              <thead>
                <tr className="text-left uppercase tracking-wider text-[9px]" style={{ color: 'rgb(var(--c) / 0.7)', borderBottom: '1px solid rgb(var(--c) / 0.35)' }}>
                  <th className="py-1.5 pr-2">{t('Nome do ZIP')}</th><th className="py-1.5 pr-2">{t('Estado')}</th><th className="py-1.5 pr-2">{t('Ficheiros Internos')}</th>
                  <th className="py-1.5 pr-2">{t('Sistema Detetado')}</th><th className="py-1.5 pr-2">{t('Observações')}</th><th className="py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.path} style={{ borderBottom: '1px solid rgb(var(--c) / 0.12)', verticalAlign: 'top' }}>
                    <td className="py-1.5 pr-2 font-bold break-all" style={{ color: 'rgb(var(--c))' }}>{r.name}<span className="block font-normal text-[9px]" style={{ color: 'rgb(var(--c) / 0.5)' }}>{fmtSize(r.size)}</span></td>
                    <td className="py-1.5 pr-2 font-bold" style={{ color: r.status === 'OK' ? 'rgb(var(--c))' : '#ff6a4a' }}>{r.status}</td>
                    <td className="py-1.5 pr-2" style={{ color: 'rgb(var(--c) / 0.8)' }}>
                      {r.files.slice(0, 4).map((f) => <span key={f.name} className="block break-all">{f.name.split('/').pop()} <span style={{ color: 'rgb(var(--c) / 0.5)' }}>({f.ext}, {fmtSize(f.size)})</span></span>)}
                      {r.files.length > 4 && <span className="block" style={{ color: 'rgb(var(--c) / 0.5)' }}>+{r.files.length - 4} {t('ficheiro(s)')}</span>}
                    </td>
                    <td className="py-1.5 pr-2" style={{ color: 'rgb(var(--c) / 0.9)' }}>{r.system}</td>
                    <td className="py-1.5 pr-2" style={{ color: r.status === 'OK' ? 'rgb(var(--c) / 0.75)' : '#ff8a6a' }}>{r.notes.map((n) => <span key={n} className="block">• {n}</span>)}</td>
                    <td className="py-1.5">{TESTABLE(r) && <button type="button" disabled={!!busy} onClick={() => test(r)} className="flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider disabled:opacity-50" style={btn}><Play size={11} /> {t('Testar')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 p-3" style={{ borderTop: '1px solid rgb(var(--c) / 0.3)' }}>
          <span className="flex-1 text-[10px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Importar só os OK: os zips com erro ficam de fora; na importação cada jogo volta a ser verificado.')}</span>
          <button type="button" disabled={!!busy || !ok.length} onClick={importOk} className="flex items-center gap-1 px-3 py-2 rounded-sm text-[10px] uppercase tracking-wider font-bold disabled:opacity-50" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>
            <Upload size={12} /> {busy === '*' ? t('A importar…') : t('Importar só os OK ({n})', { n: ok.length })}
          </button>
        </div>
      </div>
    </div>
  );
}
