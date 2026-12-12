#!/usr/bin/env python3
"""Génère public/horaires.json depuis le GTFS Aléop (transport.data.gouv.fr).

Lignes 310 et E311, arrêts Neuville Rond-point et Plein Ciel (Héric) et Place du Cirque (Nantes).
Garde seulement les courses qui relient Héric et la Place du Cirque dans le bon sens, avec la
montée et la descente autorisées, et la liste des courses de chaque jour sur JOURS jours.

Usage : python3 scripts/generer.py [gtfs.zip]   (sans argument : téléchargement)
"""
import csv, datetime, io, json, sys, urllib.request, zipfile
from collections import Counter

URL = 'https://www.data.gouv.fr/api/1/datasets/r/916752e4-5daa-48bd-8bc1-4dd8d64f1d4a'
LIGNES = {'310': '310', '311': 'E311'}  # route_id → nom affiché
ARRETS = {'44HERIneuv': 'neuville', '44HERIciel': 'pleinciel', '44NANTcirq': 'cirque'}  # parent_station
JOURS = 45


def lire(z, nom):
    return csv.DictReader(io.TextIOWrapper(z.open(nom), encoding='utf-8-sig'))


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else io.BytesIO(urllib.request.urlopen(URL, timeout=120).read())
    z = zipfile.ZipFile(source)

    stops = {r['stop_id']: r for r in lire(z, 'stops.txt')}
    quais = {i: ARRETS[r['parent_station']] for i, r in stops.items() if r['parent_station'] in ARRETS}
    trips = {r['trip_id']: r for r in lire(z, 'trips.txt') if r['route_id'] in LIGNES}
    passages = {}  # trip → arrêt → (ordre, heure, montée possible, descente possible)
    desservis = set()  # quais des lignes, pour nommer l'arrêt où se trouve un bus (temps réel)
    bouts = {}  # trip → (premier arrêt, dernier arrêt), chacun (ordre, heure, montée, descente, stop_id)
    for r in lire(z, 'stop_times.txt'):
        if r['trip_id'] in trips:
            desservis.add(r['stop_id'])
            x = (int(r['stop_sequence']), r['departure_time'][:5], r['pickup_type'] != '1', r['drop_off_type'] != '1',
                 r['stop_id'])
            premier, dernier = bouts.get(r['trip_id'], (x, x))
            bouts[r['trip_id']] = (min(premier, x), max(dernier, x))
        if r['trip_id'] in trips and r['stop_id'] in quais:
            passages.setdefault(r['trip_id'], {})[quais[r['stop_id']]] = (
                int(r['stop_sequence']), r['departure_time'][:5], r['pickup_type'] != '1', r['drop_off_type'] != '1')

    courses, index = [], {}
    # Carte : nos arrêts, puis les terminus nantais du week-end
    lieux = {ARRETS[i]: [round(float(r['stop_lat']), 5), round(float(r['stop_lon']), 5)] for i, r in stops.items() if i in ARRETS}
    for tid, p in passages.items():
        nantes = None  # nom du point nantais quand le bus ne passe pas Place du Cirque
        if 'cirque' not in p:
            # Week-end : terminus au Cardo (Orvault) ou à la Gare routière. Côté Nantes = terminus à l'aller
            # (direction 0, « … > Nantes »), départ au retour ; on le traite comme la Place du Cirque.
            if not any(a in p for a in ('neuville', 'pleinciel')):
                continue
            bout = bouts[tid][1] if trips[tid]['direction_id'] == '0' else bouts[tid][0]
            p['cirque'] = bout[:4]
            st = stops[bout[4]]
            nantes = st['stop_name'] if st['city_name'] in ('', 'Nantes') else f"{st['stop_name']} ({st['city_name']})"
            lieux[nantes] = [round(float(st['stop_lat']), 5), round(float(st['stop_lon']), 5)]
        heric = [a for a in ('neuville', 'pleinciel') if a in p]
        aller = all(p[a][0] < p['cirque'][0] for a in heric)
        if aller:  # Héric → Cirque : montée à Héric, descente au Cirque
            h = {a: p[a][1] for a in heric if p[a][2]}
            ok = p['cirque'][3]
        else:  # Cirque → Héric
            h = {a: p[a][1] for a in heric if p[a][3]}
            ok = p['cirque'][2]
        if not h or not ok:
            continue
        h['cirque'] = p['cirque'][1]
        index[tid] = len(courses)
        q = {a: p[a][0] for a in h}  # ordre des arrêts dans la course, pour le retard temps réel
        course = {'t': tid, 'l': LIGNES[trips[tid]['route_id']], 's': 'aller' if aller else 'retour', 'h': h, 'q': q}
        if nantes:
            course['nn'] = nantes
        courses.append(course)

    # Tracé de chaque ligne pour la carte : la forme la plus courante des courses Héric → Place du Cirque,
    # un point sur N (≤ 400 points par ligne, assez pour l'échelle de la carte).
    formes = {}
    for c in courses:
        if c['s'] == 'aller' and 'nn' not in c:
            formes.setdefault(c['l'], Counter())[trips[c['t']]['shape_id']] += 1
    choisies = {f.most_common(1)[0][0]: l for l, f in formes.items()}
    points = {}
    for r in lire(z, 'shapes.txt'):
        if r['shape_id'] in choisies:
            points.setdefault(r['shape_id'], []).append(
                (int(r['shape_pt_sequence']), round(float(r['shape_pt_lat']), 5), round(float(r['shape_pt_lon']), 5)))
    traces = {}
    for sid, pts in points.items():
        pts.sort()
        pas = max(1, -(-len(pts) // 400))  # arrondi au-dessus
        garde = pts[::pas] + ([pts[-1]] if (len(pts) - 1) % pas else [])
        traces[choisies[sid]] = [[la, lo] for _, la, lo in garde]

    cal = {r['service_id']: r for r in lire(z, 'calendar.txt')}
    exc = {}
    for r in lire(z, 'calendar_dates.txt'):
        exc.setdefault(r['service_id'], {})[r['date']] = r['exception_type']

    def actif(sid, d):
        ds = d.strftime('%Y%m%d')
        e = exc.get(sid, {}).get(ds)
        if e:
            return e == '1'
        c = cal.get(sid)
        return bool(c) and c['start_date'] <= ds <= c['end_date'] and c[d.strftime('%A').lower()] == '1'

    aujourdhui = datetime.date.today()
    jours = {}
    for n in range(-1, JOURS):
        d = aujourdhui + datetime.timedelta(days=n)
        jours[d.isoformat()] = sorted(
            (i for tid, i in index.items() if actif(trips[tid]['service_id'], d)),
            key=lambda i: min(courses[i]['h'].values()))

    info = next(lire(z, 'feed_info.txt'), {})
    noms = {i: f"{stops[i]['stop_name']} ({stops[i]['city_name']})" if stops[i]['city_name'] else stops[i]['stop_name']
            for i in sorted(desservis)}
    sortie = {'genere': aujourdhui.isoformat(), 'fin': info.get('feed_end_date', ''), 'courses': courses, 'jours': jours,
              'noms': noms, 'lieux': lieux, 'traces': traces}
    with open('public/horaires.json', 'w') as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(',', ':'))

    # Contrôle : des courses chaque jour de semaine, sinon le flux a changé (arrêts, lignes).
    semaine = [d for d in jours if datetime.date.fromisoformat(d).weekday() < 5]
    vides = [d for d in semaine if not jours[d]]
    assert len(vides) < len(semaine) / 2, f'aucune course trouvée sur {len(vides)} jours de semaine : le GTFS a changé ?'
    assert set(traces) == {'310', 'E311'} and all(len(t) > 50 for t in traces.values()), 'tracés des lignes manquants'
    print(f'{len(courses)} courses, {len(jours)} jours, {len(vides)} jours de semaine sans bus, '
          f"tracés {', '.join(f'{l} {len(t)} points' for l, t in traces.items())}")


if __name__ == '__main__':
    main()
