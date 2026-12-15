# Mon prochain bus

Application web installable qui donne le prochain bus d'un trajet quotidien en car interurbain, aller le matin et retour le soir, à l'heure réelle quand le bus est suivi en direct.

- `public/index.html` : la page (HTML, CSS et JS sans dépendance). Elle choisit le sens selon l'heure et retient dans le navigateur l'arrêt de départ et le temps de marche.
- `public/horaires.json` : courses et jours de circulation sur 45 jours, générés par `python3 scripts/generer.py` à partir des horaires publiés en données ouvertes (GTFS) sur [transport.data.gouv.fr](https://transport.data.gouv.fr).
- `api/temps-reel.js` : fonction Vercel qui lit le flux temps réel (GTFS-RT : horaires en direct, positions, alertes), ne garde que les lignes et arrêts utiles et met la réponse en cache 20 s. La page l'appelle toutes les 30 s pour afficher retards, annulations et perturbations. Test : `node scripts/test-temps-reel.js`.
- Hors ligne : `public/sw.js` (service worker, réseau d'abord puis cache) et `public/manifest.webmanifest`.
- `public/ponctualite.json` : retards moyens des 42 derniers jours par départ, relevés toutes les 5 min par un script externe et poussés ici chaque soir.
- `.github/workflows/horaires.yml` : régénère les horaires chaque lundi et les commite ; Vercel redéploie.
