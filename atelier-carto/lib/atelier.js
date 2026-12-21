/* Atelier carto · afficheur générique
   Le calcul (Blender, Python…) produit des fichiers de données et un recit.json.
   Cet afficheur ne sait rien de Metz : il lit le récit, charge les sources, pose les couches
   et déroule les étapes. Un autre croisement de données = un autre recit.json. */
{
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = s => document.querySelector(s);
const suivre = (nom, donnees) => { try { window.umami?.track(nom, donnees); } catch {} };   // mesure anonyme, sans effet si le script est absent
const nf = n => Number(n).toLocaleString("fr-FR").replace(/[\u202f\u2009]/g, "\u00a0");

async function demarrer() {
  const base = document.body.dataset.recit || "recit.json";
  const v = document.body.dataset.v ? "?v=" + document.body.dataset.v : "";   // numéro de version : contourne le cache après une mise à jour
  const recit = await (await fetch(base + v)).json();
  const dossier = base.replace(/[^/]*$/, "");
  document.title = recit.titre + " · Atelier carto";

  // 1. Données : chargées une fois, gardées en mémoire, quel que soit le fond.
  const donnees = {};
  await Promise.all(recit.sources.map(async s => {
    const brut = await (await fetch(dossier + s.url + v)).json();
    if (s.format === "points-compacts") {
      // [lon, lat, niveau] → GeoJSON ; le niveau devient la propriété « n »
      donnees[s.id] = { type: "FeatureCollection", features: brut.points.map(p => ({ type: "Feature", properties: { n: p[2] }, geometry: { type: "Point", coordinates: [p[0], p[1]] } })) };
      s.niveaux = brut.niveaux;
    } else donnees[s.id] = brut;
  }));
  // comptes par niveau, pour que les chiffres affichés viennent des données
  const comptes = {};
  for (const s of recit.sources) if (s.format === "points-compacts") {
    const c = comptes[s.id] = [];
    for (const f of donnees[s.id].features) for (let k = 0; k <= f.properties.n; k++) c[k] = (c[k] || 0) + 1;
  }

  // 2. Carte
  const fondInitial = new URLSearchParams(location.search).get("fond") || "charte";
  let fond = FONDS.find(f => f.id === fondInitial) || FONDS[0];
  const map = new maplibregl.Map({ container: "carte", style: await fond.style(), center: recit.centre, zoom: recit.zoom,
    attributionControl: false, maxPitch: 60 });
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: recit.attribution }), "bottom-right");
  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
  if (recit.geolocalisation) map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, showAccuracyCircle: true }), "bottom-right");

  const poserDonnees = () => {
    for (const s of recit.sources) if (!map.getSource(s.id)) map.addSource(s.id, { type: "geojson", data: donnees[s.id] });
    for (const c of recit.couches) if (!map.getLayer(c.id)) map.addLayer(Object.assign({}, c, { layout: Object.assign({ visibility: "none" }, c.layout) }));
    appliquer(etape, false);
    if (premier) { premier = false; requestAnimationFrame(() => { map.resize(); appliquer(etape, "instant"); }); }
  };
  let premier = true;

  // 3. Sélecteur de fonds
  const barre = $(".fonds");
  barre.innerHTML = FONDS.map(f => `<button type="button" data-f="${f.id}" aria-pressed="${f === fond}">${esc(f.nom)}</button>`).join("");
  barre.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b || b.dataset.f === fond.id) return;
    fond = FONDS.find(f => f.id === b.dataset.f);
    barre.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    suivre("fond", { recit: recit.titre, fond: fond.id });
    map.setStyle(await fond.style(), { diff: false });
    map.once("style.load", poserDonnees);
  });

  // 4. Étiquettes HTML (indépendantes du fond, donc des polices du style)
  const etiquettes = [];
  for (const e of recit.etiquettes || []) for (const f of donnees[e.source].features) {
    const el = document.createElement("div");
    el.className = "etiquette"; el.textContent = f.properties[e.texte];
    el.style.setProperty("--c", (e.couleurs || {})[f.properties[e.couleurPar]] || e.couleur || "#6B2D8F");
    const pos = f.geometry.type === "Point" ? f.geometry.coordinates : centre(f.geometry.coordinates[0]);
    const m = new maplibregl.Marker({ element: el }).setLngLat(pos);
    if (e.popup) el.addEventListener("click", ev => { ev.stopPropagation(); ouvrir(pos, gabarit(e.popup, f.properties)); });
    etiquettes.push({ groupe: e.id, m });
  }

  // 5. Fiches au clic
  let popup;
  const ouvrir = (ll, html) => { popup?.remove(); popup = new maplibregl.Popup({ maxWidth: "300px" }).setLngLat(ll).setHTML(html).addTo(map); };
  const navigation = f => {
    const [lon, lat] = f.geometry.coordinates.map(v => +v.toFixed(5)), ll = `${lat},${lon}`;
    const liens = [
      ["Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=walking`],
      ["Plans (Apple)", `https://maps.apple.com/?daddr=${ll}&dirflg=w`],
      ["OpenStreetMap", `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`],
      ["Autre appli", `geo:${ll}`]
    ];
    return `<div class="aller"><p><b>Y aller</b> · ${ll} <button type="button" class="copier" data-ll="${ll}">Copier</button></p>
      <p class="liens">${liens.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener" data-appli="${n}">${n}</a>`).join("")}</p>
      <p class="note">Point indicatif : cherchez le cadrage dans un rayon de 30 m. Vérifiez l'accès sur place.</p></div>`;
  };
  document.addEventListener("click", async e => {
    const a = e.target.closest(".aller a[data-appli]");
    if (a) { suivre("y-aller", { recit: recit.titre, appli: a.dataset.appli }); return; }
    const b = e.target.closest(".copier"); if (!b) return;
    suivre("copier-coordonnees", { recit: recit.titre });
    try { await navigator.clipboard.writeText(b.dataset.ll); b.textContent = "Copié"; }
    catch { b.textContent = b.dataset.ll; }
  });
  for (const c of recit.couches) if (c.popup) {
    map.on("click", c.id, e => { const f = e.features[0]; ouvrir(e.lngLat, gabarit(c.popup, f.properties) + (c.navigation ? navigation(f) : "")); });
    map.on("mouseenter", c.id, () => map.getCanvas().style.cursor = "pointer");
    map.on("mouseleave", c.id, () => map.getCanvas().style.cursor = "");
  }

  // 6. Étapes
  let etape = 0;
  const panneau = $(".panneau");
  const rendre = i => {
    const e = recit.etapes[i];
    const chiffre = e.chiffre ? `<p class="chiffre" style="color:${esc(e.chiffre.couleur || "inherit")}">${nf(comptes[e.chiffre.source]?.[e.chiffre.niveau] ?? e.chiffre.valeur)}</p>` : "";
    panneau.innerHTML = `<div class="filet"></div>
      <p class="surtitre">${esc(recit.titre)} · ${i + 1} / ${recit.etapes.length}</p>
      ${i === 0 && recit.avertissement ? `<p class="avertissement">${esc(recit.avertissement)}</p>` : ""}
      <h1>${esc(e.titre)}</h1>${chiffre}
      ${(e.texte || []).map(t => `<p>${esc(t)}</p>`).join("")}
      ${e.legende ? `<ul class="legende">${e.legende.map(l => `<li><i class="${esc(l.forme || "")}" style="background:${esc(l.couleur)}"></i>${esc(l.libelle)}</li>`).join("")}</ul>` : ""}
      <div class="nav"><button type="button" id="prec" ${i ? "" : "disabled"}>Précédent</button>
        <span class="points">${recit.etapes.map((_, k) => `<b class="${k === i ? "on" : ""}"></b>`).join("")}</span>
        <button type="button" id="suiv" class="plein" ${i < recit.etapes.length - 1 ? "" : "disabled"}>Suivant</button></div>
      ${i === recit.etapes.length - 1 ? `<p class="credits">${recit.credits.map(esc).join("<br>")}</p>` : ""}`;
    $("#prec").onclick = () => aller(i - 1);
    $("#suiv").onclick = () => aller(i + 1);
  };
  const appliquer = (i, voler = true) => {
    const e = recit.etapes[i];
    for (const c of recit.couches) {
      if (!map.getLayer(c.id)) continue;
      const vis = e.couches.includes(c.id);
      map.setLayoutProperty(c.id, "visibility", vis ? "visible" : "none");
      if (vis && e.filtres?.[c.id]) map.setFilter(c.id, e.filtres[c.id]);
      else if (vis) map.setFilter(c.id, c.filter || null);
      for (const [k, v] of Object.entries(e.peintures?.[c.id] || {})) map.setPaintProperty(c.id, k, v);
    }
    for (const t of etiquettes) (e.etiquettes || []).includes(t.groupe) ? t.m.addTo(map) : t.m.remove();
    if (voler && e.cadre) map.fitBounds(e.cadre, { padding: marge(), bearing: e.bearing || 0, pitch: e.pitch || 0, duration: voler === "instant" ? 300 : 1400 });
  };
  const aller = i => {
    if (i < 0 || i >= recit.etapes.length) return;
    etape = i; rendre(i); popup?.remove();
    suivre("etape", { recit: recit.titre, etape: i + 1 });
    if (map.isStyleLoaded()) appliquer(i);
    history.replaceState(null, "", "#etape-" + (i + 1));
  };
  const ajuster = new ResizeObserver(() => { document.documentElement.style.setProperty("--bas", panneau.offsetHeight + "px"); map.resize(); });
  ajuster.observe(panneau);
  const marge = () => {
    const large = innerWidth >= 900;
    return large ? { top: 70, bottom: 30, left: 440, right: 40 } : { top: 70, bottom: 16, left: 16, right: 16 };
  };
  addEventListener("keydown", e => { if (e.key === "ArrowRight") aller(etape + 1); if (e.key === "ArrowLeft") aller(etape - 1); });

  const depart = Math.max(0, Math.min(recit.etapes.length - 1, (parseInt((location.hash.match(/etape-(\d+)/) || [])[1]) || 1) - 1));
  etape = depart; rendre(depart);
  map.on("load", () => {
    poserDonnees();
    document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  });
}

function centre(anneau) {
  let x = 0, y = 0; for (const p of anneau) { x += p[0]; y += p[1]; }
  return [x / anneau.length, y / anneau.length];
}
function gabarit(t, p) {
  return t.replace(/\{(\w+)\}/g, (_, k) => {
    let v = p[k]; if (typeof v === "string" && v.startsWith("[")) { try { v = JSON.parse(v).join(", "); } catch {} }
    return esc(typeof v === "number" ? v.toLocaleString("fr-FR").replace(/[\u202f\u2009]/g, "\u00a0") : (v === true ? "oui" : v === false ? "non" : v ?? "—"));
  });
}

demarrer().catch(err => {
  document.querySelector(".panneau").innerHTML = `<div class="filet"></div><h1>La carte n'a pas pu se charger</h1><p>${/webgl/i.test(String(err.message || err)) ? "Ce navigateur ne permet pas l'affichage 3D (WebGL) dont la carte a besoin. Essayez un autre navigateur ou un autre appareil." : "Une erreur est survenue au chargement. Rechargez la page dans un instant."}</p>`;
});
}
