// Estado do ecrã da aba Multimédia (partilhado com o menu ≡): ecrã atual, leitor e ferramentas.
import { useSyncExternalStore } from 'react';

// screen: 'home' | 'folder' | 'countries' | 'country' | 'video' | 'live'
const initial = { screen: 'home', folderId: null, videoId: null, groupKey: null, channelKey: null, startAt: 0,
  speed: 1, locked: false, full: false, panel: false, audio: { list: [], idx: 0 }, subs: { list: [], idx: -1 }, sub: null, sync: '', tracks: [], stats: null, linkEdit: false, cat: 'all', cinema: null, vault: false, menu: { episodes: true, channels: true, sort: false } };
let state = { ...initial };
const subsSet = new Set();
const set = (p) => { state = { ...state, ...p }; subsSet.forEach((f) => f()); };
export const getUi = () => state;
export const useUi = () => useSyncExternalStore((f) => { subsSet.add(f); return () => subsSet.delete(f); }, getUi);
export const setUi = set;
// funções do leitor ativo (o menu ≡ muda faixas de áudio/legendas por aqui)
export const playerCtl = { setAudio: () => {}, setSubIdx: () => {}, pickTrack: () => {} }; // pickTrack: legendas guardadas no PC (ui.tracks)

const resetPlayer = { speed: 1, locked: false, panel: false, audio: { list: [], idx: 0 }, subs: { list: [], idx: -1 }, sub: null, sync: '' };
export const goHome = () => set({ screen: 'home', folderId: null, videoId: null, groupKey: null, channelKey: null, full: false, ...resetPlayer });
export const openFolder = (folderId) => set({ screen: 'folder', folderId, videoId: null, full: false, ...resetPlayer });
export const playVideo = (folderId, videoId, startAt = 0) => set({ screen: 'video', folderId, videoId, startAt, panel: false, sub: null, sync: '', subs: { list: [], idx: -1 }, audio: { list: [], idx: 0 } });
export const openCountries = () => set({ screen: 'countries', groupKey: null, full: false });
export const openCountry = (groupKey) => set({ screen: 'country', groupKey, channelKey: null, full: false, ...resetPlayer });
export const playChannel = (groupKey, channelKey) => set({ screen: 'live', groupKey, channelKey, panel: false, audio: { list: [], idx: 0 } });
// voltar um passo
export function goBack() {
  const s = state;
  if (s.full) return set({ full: false });
  if (s.screen === 'video') return openFolder(s.folderId);
  if (s.screen === 'live') return openCountry(s.groupKey);
  if (s.screen === 'country') return openCountries();
  return goHome();
}

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const cycleSpeed = () => set({ speed: SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length] });
export const setSpeed = (speed) => set({ speed });
export const toggleLock = () => set({ locked: !state.locked });
export const toggleMenu = (k) => set({ menu: { ...state.menu, [k]: !state.menu[k] } });

// legendas externas (.srt/.vtt/.ass) convertidas para WebVTT
export async function loadSubtitleFile(file) {
  const text = await file.text();
  const vtt = /\.ass$|\.ssa$/i.test(file.name) ? assToVtt(text) : /^WEBVTT/.test(text.trim()) ? text : srtToVtt(text);
  if (!/-->/.test(vtt)) throw new Error('Ficheiro de legendas inválido.');
  setSubText(vtt, file.name.replace(/\.[^.]+$/, ''));
}
// legenda ativa: texto original + acerto de tempo (offset, s) e de ritmo (fator, para 23,976 ↔ 25 fps)
export function setSubText(vtt, name, offset = 0, rate = 1) {
  const shifted = offset || rate !== 1 ? shiftVtt(vtt, offset, rate) : vtt;
  const url = URL.createObjectURL(new Blob([shifted], { type: 'text/vtt' }));
  if (state.sub?.url) URL.revokeObjectURL(state.sub.url);
  set({ sub: { url, name, vtt, offset, rate }, sync: '' });
}
export const nudgeSub = (d) => { const s = state.sub; if (s?.vtt) setSubText(s.vtt, s.name, Math.round(((s.offset || 0) + d) * 10) / 10, s.rate || 1); };
export const RATES = [1, 23.976 / 25, 25 / 23.976];
export const cycleSubRate = () => { const s = state.sub; if (!s?.vtt) return; const i = RATES.findIndex((r) => Math.abs(r - (s.rate || 1)) < 1e-6); setSubText(s.vtt, s.name, s.offset || 0, RATES[(i + 1) % RATES.length]); };
export function shiftVtt(vtt, offset, rate = 1) {
  const fmt = (x) => { x = Math.max(0, x); const h = Math.floor(x / 3600); const m = Math.floor((x % 3600) / 60); const sec = x % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sec.toFixed(3).padStart(6, '0')}`; };
  const sec = (t) => { const p = t.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
  return vtt.replace(/((?:\d+:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d+:)?\d{2}:\d{2}\.\d{3})/g, (_m, a, b) => `${fmt(sec(a) * rate + offset)} --> ${fmt(sec(b) * rate + offset)}`);
}
export function pickSubtitle() {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.srt,.vtt,.ass,.ssa,text/vtt';
  i.onchange = () => { const f = i.files?.[0]; if (f) loadSubtitleFile(f).catch((e) => window.dispatchEvent(new CustomEvent('steeldeck:media-toast', { detail: e.message }))); };
  i.click();
}
export function srtToVtt(srt) {
  return `WEBVTT\n\n${srt.replace(/\r/g, '').replace(/^﻿/, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/^\d+\n(?=\d{2}:)/gm, '').trim()}\n`;
}
export function assToVtt(ass) {
  const out = ['WEBVTT', ''];
  const lines = ass.replace(/\r/g, '').split('\n');
  let fmt = null;
  const ts = (x) => { const [h, m, s] = x.trim().split(':'); const [sec, cs = '0'] = s.split('.'); return `${h.padStart(2, '0')}:${m.padStart(2, '0')}:${sec.padStart(2, '0')}.${cs.padEnd(3, '0').slice(0, 3)}`; };
  for (const l of lines) {
    if (/^Format:/i.test(l) && !fmt) { fmt = l.slice(7).split(',').map((x) => x.trim().toLowerCase()); continue; }
    if (!/^Dialogue:/i.test(l)) continue;
    const f = fmt || ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
    const parts = l.slice(9).split(',');
    const txt = parts.slice(f.length - 1).join(',');
    const st = parts[f.indexOf('start')]; const en = parts[f.indexOf('end')];
    if (!st || !en) continue;
    out.push(`${ts(st)} --> ${ts(en)}`, txt.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n'), '');
  }
  return out.join('\n');
}
