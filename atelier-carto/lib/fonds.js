/* Atelier carto · fonds de carte
   Chaque fond est une fonction qui renvoie un style MapLibre.
   Les données du récit ne dépendent jamais du fond : on change l'habillage, pas le calcul. */

const IGN_STYLE = "https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json";
const ATTR_IGN = '© <a href="https://geoservices.ign.fr/">IGN</a> Géoplateforme';
const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a> · <a href="https://openfreemap.org">OpenFreeMap</a>';

const CHARTE = {
  papier: "#F4F1EA", bati: "#DAD6CC", batiTrait: "#C9C4B8", eau: "#D9E2EC", eauTrait: "#C5D2E1",
  vegetation: "#E8E6DA", route: "#FFFFFF", routeBord: "#DDD8CC", rail: "#BEB9AE", texte: "#8A8A85"
};

let cacheIGN = null;
async function styleIGN() {
  if (!cacheIGN) cacheIGN = await (await fetch(IGN_STYLE)).json();
  return structuredClone(cacheIGN);
}

/* Fond « charte » : les tuiles du Plan IGN, repeintes aux couleurs de la charte.
   On repère chaque couche par sa source-layer et on remplace sa peinture. */
function repeindre(style) {
  const sl = l => l["source-layer"] || "";
  style.layers = style.layers.filter(l => {
    const s = sl(l);
    if (/^oro_|^limite|^bati_zai|^ocs_nature/.test(s)) return false;   // relief, limites, zones d'activité : hors sujet
    if (l.type === "symbol" && !/toponyme|routier/.test(s + l.id)) return false;
    if (l.type === "circle" || l.type === "heatmap") return false;                 // pictos et points d'intérêt
    return true;
  });
  for (const l of style.layers) {
    const s = sl(l), id = l.id.toLowerCase();
    l.paint = l.paint || {};
    if (l.type === "background") { l.paint["background-color"] = CHARTE.papier; continue; }
    if (l.id === "bckgrd") { l.paint["fill-color"] = CHARTE.papier; continue; }
    if (l.type === "fill") {
      delete l.paint["fill-pattern"];
      if (s.startsWith("hydro")) Object.assign(l.paint, { "fill-color": CHARTE.eau, "fill-outline-color": CHARTE.eau, "fill-opacity": 1 });
      else if (s.startsWith("bati_surf") || s === "bati_surf") Object.assign(l.paint, { "fill-color": CHARTE.bati, "fill-outline-color": CHARTE.batiTrait, "fill-opacity": 1 });
      else if (s.startsWith("bati_zone")) Object.assign(l.paint, { "fill-color": CHARTE.papier, "fill-opacity": 1 });
      else if (s.startsWith("ocs_vegetation")) Object.assign(l.paint, { "fill-color": CHARTE.vegetation, "fill-outline-color": CHARTE.vegetation, "fill-opacity": 1 });
      else Object.assign(l.paint, { "fill-color": CHARTE.papier, "fill-opacity": 0 });
    } else if (l.type === "line") {
      delete l.paint["line-dasharray"];
      if (s.startsWith("hydro")) l.paint["line-color"] = CHARTE.eauTrait;
      else if (s.startsWith("ferre")) l.paint["line-color"] = CHARTE.rail;
      else if (s.startsWith("routier")) l.paint["line-color"] = /ext[ée]rieur/.test(id) ? CHARTE.routeBord : CHARTE.route;
      else if (s.startsWith("bati")) l.paint["line-color"] = CHARTE.batiTrait;
      else l.paint["line-opacity"] = 0;
    } else if (l.type === "symbol") {
      l.paint["icon-opacity"] = 0;
      l.paint["text-color"] = CHARTE.texte;
      l.paint["text-halo-color"] = CHARTE.papier;
      l.paint["text-halo-width"] = 1.2;
    } else if (l.type === "fill-extrusion") {
      l.layout = Object.assign(l.layout || {}, { visibility: "none" });
    }
  }
  style.name = "Atelier carto · charte";
  return style;
}

const FONDS = [
  { id: "charte", nom: "Charte", style: async () => repeindre(await styleIGN()), attribution: ATTR_IGN },
  { id: "plan-ign", nom: "Plan IGN", style: styleIGN, attribution: ATTR_IGN },
  { id: "osm", nom: "OSM", style: async () => "https://tiles.openfreemap.org/styles/positron", attribution: ATTR_OSM },
  { id: "photo", nom: "Photo aérienne", attribution: ATTR_IGN, style: async () => ({
      version: 8,
      sources: { ortho: { type: "raster", tileSize: 256, maxzoom: 19, attribution: ATTR_IGN,
        tiles: ["https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg"] } },
      layers: [{ id: "ortho", type: "raster", source: "ortho", paint: { "raster-saturation": -0.35, "raster-opacity": 0.9 } }]
    }) }
];
