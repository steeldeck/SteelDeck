// Abrir um canal no VLC (fora do browser): usado nos canais que o browser não consegue tocar
// (só http:// numa página segura, ou servidores que bloqueiam outros sites).
//  Android -> intent do VLC (se não estiver instalado, o Android abre a Play Store)
//  iPhone/iPad -> esquema vlc-x-callback do VLC for iOS
//  PC -> copia o link (no VLC: Media > Abrir transmissão de rede, Ctrl+N)
import { mediaToast } from './library';
import { t } from '@/i18n';

const isHttp = (u) => /^http:/i.test(u || '');
const SECURE = typeof window !== 'undefined' && window.location.protocol === 'https:';
/** O browser nunca toca este canal nesta página? */
export const needsExternal = (ch) => !!ch && SECURE && isHttp(ch.url);

export async function openExternal(ch) {
  const url = ch.url; const ua = navigator.userAgent;
  if (/Android/i.test(ua)) {
    const u = new URL(url);
    window.location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};package=org.videolan.vlc;type=video/*;S.title=${encodeURIComponent(ch.title || 'SatWave')};end`;
    return;
  }
  if (/iPhone|iPad|iPod/i.test(ua)) { window.location.href = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`; return; }
  try { await navigator.clipboard.writeText(url); mediaToast(t('Link copiado. No VLC: Media > Abrir transmissão de rede (Ctrl+N) e cola.')); } catch { window.prompt(t('Copia o link e abre-o no VLC:'), url); }
}
