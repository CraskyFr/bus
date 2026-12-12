// Temps réel Aléop (GTFS-RT de transport.data.gouv.fr), réduit aux lignes 310 et E311 et à nos arrêts.
// Réponse : { maj, courses: { tripId: { date, annulee, arrets: [[ordre, arrêt, retard s, sauté]] } }, alertes: [...],
//   positions: { tripId: { date, ligne, versNantes, lat, lon, ordre, arret, arrive, ts } } }
// Mise en cache 20 s sur Vercel : le flux source n'est appelé qu'une fois par tranche de 20 s, quel que soit le trafic.
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const { transit_realtime: T } = GtfsRealtimeBindings;
const FLUX = 'https://proxy.transport.data.gouv.fr/resource/aleop-pdl-gtfs-rt-';
const LIGNES = new Set(['310', '311']);
const ARRETS = ['44HERIneuv', '44HERIciel', '44NANTcirq']; // stop_id des quais : préfixe + A ou R
const CAUSES = { 3: 'Problème technique', 4: 'Grève', 5: 'Manifestation', 6: 'Accident', 7: 'Fête ou événement', 8: 'Météo', 9: 'Maintenance', 10: 'Travaux', 11: 'Intervention de police', 12: 'Urgence médicale' };
const EFFETS = { 1: 'Pas de service', 2: 'Service réduit', 3: 'Retards importants', 4: 'Déviation', 5: 'Service ajouté', 6: 'Service modifié', 9: 'Arrêt déplacé', 11: 'Accessibilité' };

const notreArret = (id) => ARRETS.some((a) => id?.startsWith(a));
const texte = (t) => (t?.translation?.find((x) => x.language === 'fr') ?? t?.translation?.[0])?.text?.trim() ?? '';
const num = (x) => (x == null ? null : Number(x));

async function lire(nom) {
  const r = await fetch(FLUX + nom, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${nom} : HTTP ${r.status}`);
  return T.FeedMessage.decode(new Uint8Array(await r.arrayBuffer()));
}

export function courses(feed) {
  const res = {};
  for (const { tripUpdate: tu } of feed.entity) {
    if (!tu || !LIGNES.has(tu.trip.routeId)) continue;
    res[tu.trip.tripId] = {
      date: tu.trip.startDate,
      annulee: tu.trip.scheduleRelationship === T.TripDescriptor.ScheduleRelationship.CANCELED,
      arrets: tu.stopTimeUpdate.map((u) => [
        u.stopSequence,
        u.stopId,
        num(u.departure?.delay ?? u.arrival?.delay),
        u.scheduleRelationship === T.TripUpdate.StopTimeUpdate.ScheduleRelationship.SKIPPED,
      ]),
    };
  }
  return res;
}

// Bus 310 / E311 en circulation : position GPS et arrêt suivant (ou celui où il est arrêté).
export function positions(feed) {
  const res = {};
  for (const { vehicle: v } of feed.entity) {
    if (!v?.trip || !LIGNES.has(v.trip.routeId) || !v.position) continue;
    res[v.trip.tripId] = {
      date: v.trip.startDate,
      ligne: v.trip.routeId === '311' ? 'E311' : v.trip.routeId,
      versNantes: v.trip.directionId === 0, // direction 0 : « … > Nantes »
      lat: Math.round(v.position.latitude * 1e5) / 1e5,
      lon: Math.round(v.position.longitude * 1e5) / 1e5,
      ordre: v.currentStopSequence,
      arret: v.stopId,
      arrive: v.currentStatus === T.VehiclePosition.VehicleStopStatus.STOPPED_AT,
      ts: num(v.timestamp),
    };
  }
  return res;
}

export function alertes(feed, maintenant = Date.now() / 1000) {
  const res = [];
  for (const { id, alert: a } of feed.entity) {
    if (!a) continue;
    const vise = a.informedEntity.filter((e) => LIGNES.has(e.routeId) || LIGNES.has(e.trip?.routeId) || notreArret(e.stopId));
    if (!vise.length) continue;
    const periodes = a.activePeriod.map((p) => [num(p.start), num(p.end)]);
    if (periodes.length && !periodes.some(([s, e]) => (!s || s <= maintenant) && (!e || maintenant <= e))) continue;
    res.push({
      id,
      titre: texte(a.headerText),
      detail: texte(a.descriptionText),
      cause: CAUSES[a.cause] ?? null,
      effet: EFFETS[a.effect] ?? null,
      grave: [1, 2, 3, 4].includes(a.effect) || a.severityLevel === T.Alert.SeverityLevel.SEVERE,
      lignes: [...new Set(vise.map((e) => e.routeId || e.trip?.routeId).filter(Boolean).map((l) => (l === '311' ? 'E311' : l)))],
      courses: vise.map((e) => e.trip?.tripId).filter(Boolean),
      fin: Math.max(0, ...periodes.map(([, e]) => e ?? 0)) || null,
    });
  }
  return res;
}

export default async function handler(req, res) {
  const [tu, al, vp] = await Promise.allSettled([lire('trip-update'), lire('alerts'), lire('vehicle-position')]);
  if (tu.status === 'rejected' && al.status === 'rejected') {
    res.setHeader('Cache-Control', 's-maxage=10');
    return res.status(502).json({ erreur: 'flux temps réel indisponible' });
  }
  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=40');
  res.status(200).json({
    maj: num(tu.value?.header.timestamp) ?? Math.floor(Date.now() / 1000),
    courses: tu.status === 'fulfilled' ? courses(tu.value) : null,
    alertes: al.status === 'fulfilled' ? alertes(al.value) : null,
    positions: vp.status === 'fulfilled' ? positions(vp.value) : null,
  });
}
