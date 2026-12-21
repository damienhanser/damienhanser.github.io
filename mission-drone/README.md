# Mission drone

Outil web de préparation de mission drone (page unique : `index.html`).

## Mesure d'audience

La page est suivie par Umami, auto-hébergé sur https://stats.damienhanser.com (anonyme, sans cookie).
En cas de remplacement complet de `index.html`, remettre cette ligne juste avant `</head>` :

```html
<script defer src="https://stats.damienhanser.com/script.js" data-website-id="86899fe9-1bc5-467e-8c66-39397ebda812" data-domains="damienhanser.com"></script>
```

Événements à prévoir : exports (GeoJSON, geofencing), scénario choisi (A1, A3, STS). Dans le code : `window.umami?.track("export", { format: "geojson" })`.
