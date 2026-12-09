// Fluxos de backup partilhados pelas Definições e pelo menu ≡ da aba IDU (diálogos em BackupDialogs.jsx):
//  - Backup no dispositivo: pede a palavra-passe (2x) -> cria o .zip cifrado -> pasta escolhida ou Transferências
//  - Backup por email: escolhe o serviço (partilha / Gmail / Outlook / Yahoo / app de email) -> palavra-passe -> envia
//  - Importar: escolhe o .zip -> pede a palavra-passe -> Fundir / Substituir
import { useSyncExternalStore } from 'react';
import { createBackup, saveBackupFile, shareBackupByEmail, readBackup, restoreBackup, needsPassword } from './backupManager';
import { t } from '@/i18n';

// ask: null | { kind: 'email' } | { kind: 'password', mode: 'export'|'email'|'import', provider?, file?, error? } | { kind: 'share', file, summary }
let state = { busy: '', msg: null, pending: null, ask: null, includeMaps: false };
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useBackupFlow = () => useSyncExternalStore(subscribe, () => state);
export const setIncludeMaps = (v) => set({ includeMaps: !!v });

let msgTimer = null;
const say = (text, err = false) => { clearTimeout(msgTimer); set({ msg: { text, err } }); msgTimer = setTimeout(() => set({ msg: null }), 10000); };
const MB = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const make = (password) => createBackup({ includeMaps: state.includeMaps, password, onProgress: (m) => set({ busy: m }) });

// 1) Backup no dispositivo
export function exportToDevice() { if (!state.busy) set({ ask: { kind: 'password', mode: 'export' }, msg: null }); }
// 2) Backup por email: primeiro o serviço
export function emailBackup() { if (!state.busy) set({ ask: { kind: 'email' }, msg: null }); }
export function pickEmailProvider(provider) { set({ ask: { kind: 'password', mode: 'email', provider } }); }
export const closeAsk = () => set({ ask: null });

// palavra-passe confirmada no diálogo
export async function submitPassword(password) {
  const a = state.ask; if (!a || a.kind !== 'password') return;
  if (a.mode === 'import') return importWithPassword(a.file, password);
  set({ ask: null, busy: t('A preparar o backup…') });
  try {
    const { file, summary } = await make(password);
    if (a.mode === 'export') {
      const r = await saveBackupFile(file);
      if (r.method === 'cancelled') say(t('Cancelado.'));
      else say(r.method === 'folder' ? t('✔ Backup protegido guardado em {p} ({s}).', { p: r.path, s: MB(file.size) }) : t('✔ Backup protegido descarregado: {p} ({s}). Guarda-o num sítio seguro e não esqueças a palavra-passe.', { p: r.path, s: MB(file.size) }));
    } else if (a.provider === 'share') {
      set({ ask: { kind: 'share', file, summary } }); // a partilha precisa de um toque novo do utilizador
    } else {
      const r = await shareBackupByEmail(file, summary, a.provider);
      say(t('Abri o {p} com o assunto preenchido. O ficheiro foi descarregado: anexa-o antes de enviar.', { p: r.provider }));
    }
  } catch (e) { say(t('Não foi possível criar o backup: {e}', { e: e.message }), true); } finally { set({ busy: '' }); }
}
export async function shareNow() {
  const a = state.ask; if (!a || a.kind !== 'share') return;
  set({ ask: null });
  const r = await shareBackupByEmail(a.file, a.summary, 'share');
  say(r.method === 'share' ? t('✔ Backup partilhado.') : r.method === 'cancelled' ? t('Cancelado.') : t('Abri o email com o assunto preenchido. O ficheiro foi descarregado: anexa-o antes de enviar.'));
}

// 3) Importar: seletor de ficheiros (tem de ser chamado diretamente no clique)
export function pickBackupFile() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.zip,application/zip'; input.style.display = 'none';
  input.onchange = () => { const f = input.files?.[0]; input.remove(); if (f) openBackupFile(f); };
  document.body.appendChild(input);
  input.click();
}
export async function openBackupFile(file) {
  set({ busy: t('A verificar o ficheiro…'), msg: null });
  try {
    if (await needsPassword(file)) set({ ask: { kind: 'password', mode: 'import', file } });
    else set({ pending: await readBackup(file) }); // backups antigos, sem palavra-passe
  } catch (e) { say(e.message, true); } finally { set({ busy: '' }); }
}
async function importWithPassword(file, password) {
  set({ busy: t('A abrir o backup…') });
  try { const b = await readBackup(file, password); set({ ask: null, pending: b }); }
  catch (e) { set({ ask: { kind: 'password', mode: 'import', file, error: e.message } }); } finally { set({ busy: '' }); }
}

export const cancelRestore = () => set({ pending: null });
// Restaura ('merge' | 'replace') e recarrega a app com os dados novos
export async function confirmRestore(mode) {
  const b = state.pending; if (!b) return;
  set({ pending: null, busy: t('A restaurar…') });
  try {
    const r = await restoreBackup(b, mode, (m) => set({ busy: m }));
    say(t('✔ Restauro concluído ({n} registos). A app vai recarregar…', { n: r.written }));
    setTimeout(() => location.reload(), 1500);
  } catch (e) { say(t('O restauro falhou: {e}', { e: e.message }), true); } finally { set({ busy: '' }); }
}
