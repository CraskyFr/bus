# Mon prochain bus

Prochains bus Aléop 310 et E311 entre Héric (Neuville Rond-point, Plein Ciel) et Nantes Place du Cirque : https://bus.paulbodin.fr

- `public/index.html` : la page (HTML, CSS et JS sans dépendance). Mode aller le matin, retour l'après-midi ; arrêt de la voiture et temps de marche retenus dans le navigateur.
- `public/horaires.json` : courses et jours de circulation sur 45 jours, généré par `python3 scripts/generer.py` depuis le [GTFS Aléop](https://transport.data.gouv.fr/datasets/reseau-interurbain-aleop-pays-de-la-loire).
- `api/temps-reel.js` : fonction Vercel qui lit le GTFS-RT Aléop (horaires en direct, alertes), garde la 310, la E311 et nos arrêts, cache 20 s ; la page l'appelle toutes les 30 s (retards, annulations, perturbations). Test : `node scripts/test-temps-reel.js`.
- Hors ligne : `public/sw.js` (service worker, réseau d'abord puis cache) et `public/manifest.webmanifest`.
- `public/ponctualite.json` : retards moyens des 42 derniers jours par départ, relevés toutes les 5 min par aubrais (`/usr/local/bin/bus-ponctualite.py`) et poussés ici chaque soir.
- `.github/workflows/horaires.yml` : régénère les horaires chaque lundi et les commite ; Vercel redéploie.
