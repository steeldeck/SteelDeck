// AtomicDrag — ícones das peças do ecrã UPGRADES (Parte 5), em traço branco como nas imagens:
// pistão (ENGINE / ECU), caracol (TURBO), alavanca em H (TRANSMISSION), pneu (TIRES), haltere (WEIGHT), garrafa (NITRO).
// drawPartIcon(ctx, key, cx, cy, size, color): size = altura do ícone em px.
export function drawPartIcon(ctx, key, cx, cy, size, color = '#fff') {
  const k = size / 2;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 0.085; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = (fn) => { ctx.beginPath(); fn(); ctx.stroke(); };
  const rr = (x, y, w, h, r) => { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  const circle = (x, y, r) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); };
  if (key === 'engine') {
    P(() => rr(-0.42, -0.86, 0.84, 0.62, 0.08));                                  // cabeça do pistão
    P(() => { for (const y of [-0.68, -0.54, -0.4]) { ctx.moveTo(-0.28, y); ctx.lineTo(0.28, y); } }); // segmentos
    P(() => { ctx.moveTo(-0.26, -0.86); ctx.lineTo(-0.26, -0.98); ctx.moveTo(0.26, -0.86); ctx.lineTo(0.26, -0.98); });
    P(() => { ctx.moveTo(-0.1, -0.24); ctx.lineTo(-0.2, 0.44); ctx.moveTo(0.1, -0.24); ctx.lineTo(0.2, 0.44); }); // biela
    P(() => circle(0, 0.66, 0.26)); P(() => circle(0, 0.66, 0.08));
  } else if (key === 'turbo') {
    P(() => circle(-0.12, 0, 0.78));
    P(() => { ctx.moveTo(-0.12 + 0.56, 0); ctx.arc(-0.12, 0, 0.56, 0, Math.PI * 1.75); });
    P(() => { ctx.moveTo(-0.12 + 0.36, 0); ctx.arc(-0.12, 0, 0.36, 0, Math.PI * 1.6); });
    P(() => circle(-0.12, 0, 0.14));
    P(() => { ctx.moveTo(0.62, -0.16); ctx.lineTo(0.9, -0.16); ctx.lineTo(0.9, 0.16); ctx.lineTo(0.62, 0.16); });     // saída
    P(() => { ctx.moveTo(0.98, -0.26); ctx.lineTo(0.98, 0.26); });
  } else if (key === 'transmission') {
    P(() => circle(0, -0.78, 0.17));
    P(() => { ctx.moveTo(0, -0.61); ctx.lineTo(0, 0.88); });
    P(() => { ctx.moveTo(-0.5, 0.32); ctx.lineTo(0.5, 0.32); ctx.moveTo(-0.5, 0.32); ctx.lineTo(-0.5, 0.88); ctx.moveTo(0.5, 0.32); ctx.lineTo(0.5, 0.88); });
  } else if (key === 'tires') {
    P(() => circle(0, 0, 0.8)); P(() => circle(0, 0, 0.56));
    P(() => { for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; ctx.moveTo(Math.cos(a) * 0.8, Math.sin(a) * 0.8); ctx.lineTo(Math.cos(a) * 0.95, Math.sin(a) * 0.95); } });
  } else if (key === 'weight') {
    P(() => { ctx.moveTo(-0.42, 0); ctx.lineTo(0.42, 0); });
    for (const sx of [-1, 1]) {
      P(() => rr(sx > 0 ? 0.42 : -0.66, -0.36, 0.24, 0.72, 0.08));
      P(() => rr(sx > 0 ? 0.66 : -0.86, -0.22, 0.2, 0.44, 0.07));
    }
  } else if (key === 'nitro') {
    P(() => { ctx.moveTo(-0.32, 0.92); ctx.lineTo(-0.32, -0.22); ctx.arc(0, -0.22, 0.32, Math.PI, 0); ctx.lineTo(0.32, 0.92); ctx.closePath(); }); // garrafa
    P(() => { ctx.moveTo(-0.11, -0.54); ctx.lineTo(-0.11, -0.74); ctx.lineTo(0.11, -0.74); ctx.lineTo(0.11, -0.54); });      // gargalo
    P(() => { ctx.moveTo(-0.3, -0.84); ctx.lineTo(0.3, -0.84); ctx.moveTo(0, -0.74); ctx.lineTo(0, -0.84); ctx.moveTo(0.3, -0.84); ctx.lineTo(0.42, -0.72); }); // válvula
    P(() => { ctx.moveTo(-0.32, 0.12); ctx.lineTo(0.32, 0.12); ctx.moveTo(-0.32, 0.5); ctx.lineTo(0.32, 0.5); });            // faixa do rótulo
  }
  ctx.restore();
}
