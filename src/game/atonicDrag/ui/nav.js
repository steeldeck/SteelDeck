// AtomicDrag — navegação com o direcional entre botões espalhados no ecrã: vai para o botão mais próximo na direção
// carregada (dando prioridade aos que estão na mesma linha/coluna).
export function nearest(items, i, dir) {
  const a = items[i]; if (!a) return 0;
  const ax = a.x + a.w / 2; const ay = a.y + a.h / 2;
  let best = -1; let bs = Infinity;
  items.forEach((b, j) => {
    if (j === i || b.skip) return;
    const bx = b.x + b.w / 2; const by = b.y + b.h / 2;
    let gap; let off; let overlap;
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? bx <= ax + 1 : bx >= ax - 1) return;
      gap = dir === 'right' ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
      off = Math.abs(by - ay); overlap = b.y < a.y + a.h && b.y + b.h > a.y;
    } else {
      if (dir === 'down' ? by <= ay + 1 : by >= ay - 1) return;
      gap = dir === 'down' ? b.y - (a.y + a.h) : a.y - (b.y + b.h);
      off = Math.abs(bx - ax); overlap = b.x < a.x + a.w && b.x + b.w > a.x;
    }
    const s = Math.max(0, gap) + off * (overlap ? 0.35 : 2.2) + (overlap ? 0 : 40);
    if (s < bs) { bs = s; best = j; }
  });
  return best;
}
