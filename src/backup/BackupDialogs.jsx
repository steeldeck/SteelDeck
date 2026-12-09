// Diálogos do backup (partilhados pelas Definições e pela aba IDU): escolha do email, palavra-passe, partilha e restauro.
import React, { useState } from 'react';
import { Lock, Mail, Share2, Eye, EyeOff } from 'lucide-react';
import { useBackupFlow, submitPassword, closeAsk, pickEmailProvider, shareNow, confirmRestore, cancelRestore } from './backupFlow';
import { EMAIL_PROVIDERS, canShareFile } from './backupManager';
import RestoreDialog from './RestoreDialog';
import { t } from '@/i18n';

const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };
const field = { background: 'rgb(var(--cb))', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' };

function Modal({ title, icon: Icon, children, onClose }) {
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4" style={{ background: '#000000b3' }} role="dialog" aria-modal="true" onClick={onClose}>
      <div className="w-full max-w-sm p-4 rounded-sm text-[11px]" style={{ background: 'rgb(var(--cd))', border: '1px solid rgb(var(--c) / 0.6)', boxShadow: '0 0 18px rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' }} onClick={(e) => e.stopPropagation()}>
        <p className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold mb-3"><Icon size={14} /> {title}</p>
        {children}
      </div>
    </div>
  );
}

function PasswordDialog({ ask, busy }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false); const [err, setErr] = useState('');
  const isImport = ask.mode === 'import';
  const go = () => {
    if (!isImport && pw.length < 4) return setErr(t('A palavra-passe tem de ter pelo menos 4 caracteres.'));
    if (!isImport && pw !== pw2) return setErr(t('As palavras-passe não coincidem.'));
    if (isImport && !pw) return setErr(t('Escreve a palavra-passe.'));
    setErr(''); submitPassword(pw);
  };
  const type = show ? 'text' : 'password';
  return (
    <Modal title={isImport ? t('Importar backup protegido') : t('Proteger o backup')} icon={Lock} onClose={closeAsk}>
      <p className="mb-3 opacity-80">{isImport ? t('Escreve a palavra-passe que definiste quando fizeste este backup.') : t('Define a palavra-passe do ficheiro .zip. Sem ela ninguém o abre, nem tu: não a percas.')}</p>
      {isImport && <p className="mb-2 truncate opacity-70">{ask.file?.name}</p>}
      <div className="flex items-center gap-1 mb-2">
        <input type={type} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} autoFocus placeholder={t('Palavra-passe')} autoComplete={isImport ? 'current-password' : 'new-password'} className="flex-1 min-w-0 px-2 py-2 rounded-sm" style={field} />
        <button type="button" onClick={() => setShow((v) => !v)} className="p-2" aria-label={show ? t('Esconder') : t('Mostrar')}>{show ? <EyeOff size={14} /> : <Eye size={14} />}</button>
      </div>
      {!isImport && <input type={type} value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} placeholder={t('Repetir palavra-passe')} autoComplete="new-password" className="w-full px-2 py-2 rounded-sm mb-2" style={field} />}
      {(err || ask.error) && <p className="mb-2" style={{ color: '#ef4444' }}>{err || ask.error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!!busy} onClick={go} className="flex-1 py-2 rounded-sm uppercase tracking-wider font-bold disabled:opacity-40" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{busy ? t('A abrir…') : isImport ? t('Abrir') : t('Criar backup')}</button>
        <button type="button" onClick={closeAsk} className="flex-1 py-2 rounded-sm uppercase tracking-wider" style={btn}>{t('Cancelar')}</button>
      </div>
    </Modal>
  );
}

export default function BackupDialogs() {
  const b = useBackupFlow(); const a = b.ask;
  return (
    <>
      {a?.kind === 'email' && (
        <Modal title={t('Enviar backup por email')} icon={Mail} onClose={closeAsk}>
          <p className="mb-3 opacity-80">{t('Para onde queres enviar o ficheiro?')}</p>
          <div className="flex flex-col gap-2">
            {canShareFile() && <button type="button" onClick={() => pickEmailProvider('share')} className="py-2 rounded-sm uppercase tracking-wider font-bold flex items-center justify-center gap-2" style={{ ...btn, border: '1px solid rgb(var(--c))' }}><Share2 size={13} /> {t('Partilhar (anexa o ficheiro)')}</button>}
            {EMAIL_PROVIDERS.map((p) => <button key={p.id} type="button" onClick={() => pickEmailProvider(p.id)} className="py-2 rounded-sm uppercase tracking-wider" style={btn}>{t(p.label)}</button>)}
            <button type="button" onClick={closeAsk} className="py-2 rounded-sm uppercase tracking-wider opacity-70" style={btn}>{t('Cancelar')}</button>
          </div>
          <p className="mt-3 opacity-60">{t('Gmail, Outlook e Yahoo abrem o email já escrito; o .zip é descarregado e tens de o anexar.')}</p>
        </Modal>
      )}
      {a?.kind === 'password' && <PasswordDialog key={`${a.mode}-${a.file?.name || ''}`} ask={a} busy={b.busy} />}
      {a?.kind === 'share' && (
        <Modal title={t('Backup pronto')} icon={Share2} onClose={closeAsk}>
          <p className="mb-3 opacity-80">{a.file.name}</p>
          <button type="button" onClick={shareNow} className="w-full py-2 rounded-sm uppercase tracking-wider font-bold" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{t('Partilhar ficheiro')}</button>
        </Modal>
      )}
      <RestoreDialog pending={b.pending} onPick={confirmRestore} onCancel={cancelRestore} />
    </>
  );
}
