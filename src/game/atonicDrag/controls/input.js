// AtonicDrag — ações do jogo e teclado (para testar no PC).
// As ações são as mesmas para o teclado, para a consola virtual e para os toques no ecrã do jogo:
//   up / down / left / right  direcional (nos menus: muda o botão selecionado; corrida: manter para cima = acelerador)
//   plus   botão +  (menus: CONFIRMAR / ENTER; corrida: sobe uma marcha)
//   minus  botão −  (menus: VOLTAR / CANCELAR; corrida: desce uma marcha)
//   n2o    botão N2O (menus: nada; corrida: nitro)
//   exit, pause, sound, screen   botões SAIR, PAUSA, SOM e ECRÃ

export const DIRECTIONS = ['up', 'down', 'left', 'right'];

const KEYS = {
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  Enter: 'plus', '+': 'plus',
  Backspace: 'minus', Escape: 'minus', '-': 'minus',
  ' ': 'n2o', n: 'n2o', N: 'n2o',
};

/** ação de uma tecla (Enter, Shift direito ou + = plus; Backspace, Esc ou − = minus; Espaço, N ou Shift esquerdo = n2o) */
export function actionOfKey(e) {
  if (e.code === 'ShiftRight') return 'plus';
  if (e.code === 'ShiftLeft') return 'n2o';
  return KEYS[e.key] || null;
}

/** liga o teclado ao jogo; devolve a função para desligar. held (opcional): Set com as ações das teclas premidas
 *  (na corrida, o acelerador é manter o direcional para cima: W ou seta para cima) */
export function bindKeyboard(emit, isActive = () => true, held = null) {
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const onDown = (e) => {
    if (!isActive() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = actionOfKey(e);
    if (!act) return;
    if (held) held.add(act);
    e.preventDefault(); // setas e espaço não fazem a página andar; Enter/Espaço não "carregam" no botão que tiver o foco
    if (e.repeat && !DIRECTIONS.includes(act)) return; // só o direcional repete ao manter a tecla
    emit(act);
  };
  const onUp = (e) => { const act = actionOfKey(e); if (held && act) held.delete(act); if (isActive() && !typing(e.target) && act) e.preventDefault(); };
  const onBlur = () => { if (held) held.clear(); }; // ao mudar de janela as teclas deixam de contar como premidas
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  window.addEventListener('blur', onBlur);
  return () => { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', onBlur); };
}
