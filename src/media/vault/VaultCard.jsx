import React, { useState } from 'react';
import { Bookmark, BookmarkCheck, Film, Library, Tv } from 'lucide-react';
import { coverUrl } from '../pcVideos';
import { t } from '@/i18n';

const ICON = { film: Film, series: Tv, collection: Library };

export function Poster({ item }) {
  const src = coverUrl(item.cover);
  const [bad, setBad] = useState(''); // guarda o endereço que falhou: se mudar, tenta outra vez
  const Icon = ICON[item.type];
  return (
    <div className="vc-poster">
      {src && bad !== src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBad(src)} />
        : <span aria-hidden="true"><Icon size={20} /><b>{item.title}</b></span>}
    </div>
  );
}

/** @param {{ item: import('./catalog').VaultItem, fav: boolean, onOpen: () => void, onPlay: () => void, onFav: () => void }} props */
export default function VaultCard({ item, fav, onOpen, onPlay, onFav }) {
  const Mark = fav ? BookmarkCheck : Bookmark;
  return (
    <li className="vc-box vc-card">
      <Poster item={item} />
      <div className="vc-info">
        <p className="vc-over">{item.over}</p>
        <button type="button" className="vc-title" onClick={onOpen}>{item.title}</button>
        {item.synopsis && <p className="vc-syn">{item.synopsis}</p>}
        <div className="vc-foot"><span>{item.under}</span>
          <button type="button" className="vc-go" onClick={onPlay} aria-label={`${t('Assistir')}: ${item.title}`}>{t('Assistir')} ↗</button></div>
      </div>
      <button type="button" className="vc-fav" onClick={onFav} aria-pressed={fav} aria-label={`${fav ? t('Tirar marcador') : t('Marcar')}: ${item.title}`}><Mark size={18} fill={fav ? 'currentColor' : 'none'} /></button>
    </li>
  );
}
