// Appelle le service temps réel en local avec les vrais flux : node scripts/test-temps-reel.js
import handler from '../api/temps-reel.js';
const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(o) { this.o = o; } };
await handler({}, res);
console.assert(res.c === 200, 'statut ' + res.c);
const n = Object.keys(res.o.courses ?? {}).length;
console.log('statut', res.c, res.h, '| courses 310/E311 en direct :', n, '| alertes :', res.o.alertes?.length);
for (const [t, c] of Object.entries(res.o.courses ?? {})) console.log(' ', t, c.date, c.annulee ? 'ANNULÉE' : '', c.arrets.filter((a) => /HERI|NANTcirq/.test(a[1])));
for (const [t, v] of Object.entries(res.o.positions ?? {})) console.log(' bus', t, v);
for (const a of res.o.alertes ?? []) console.log(' -', a.lignes, a.cause, a.effet, a.grave ? 'GRAVE' : '', '|', a.titre);
