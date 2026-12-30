// SPDX-License-Identifier: AGPL-3.0-or-later
/* ==========================================================================
   kartovia — interface web (vanilla JS, aucune dépendance externe, CSP script-src 'self').
   Routage par ancre : #/  #/objects?type=&cible=&etat=&q=&tri=&page=  #/object?id=&onglet=  #/search?q=
                       #/diagrams?vue=  #/changes?nature=&type=&cible=&periode=&page=  #/collections?cible=
                       #/collection?id=  #/cables?onglet=  #/targets?ajout=1  #/export  #/settings ;
                       socle : #/ports, #/access, #/system, #/updates, #/security, #/config, #/appbackup, #/alerts,
                       #/audit, #/setup, #/about, #/immuable.
   Accès : au démarrage GET /api/v1/auth/methods → assistant de premier démarrage, connexion ou appli (socle.js) ;
   un 401 en cours de route ramène à la connexion puis à la même ancre.
   Rôles : lecture (consultation, schémas, export), opérateur (+ lancer une collecte, importer un fichier, déclarer ou
   retirer un câble), administrateur (cibles et identifiants, réglages).
   Lecture seule sur les équipements : aucune action de l'interface n'écrit sur un équipement.
   Tout texte venu de l'API ou des équipements passe par des nœuds texte (h() → textContent) : jamais d'innerHTML
   avec des données ; les schémas SVG sont affichés par <img> (document autonome, aucun script).
   ========================================================================== */
(() => {
'use strict';

/* ------------------------------------------------------------------ administration commune (socle/socle.js) */
window.SOCLE = {
  appli: 'kartovia',
  accueil: '#/',
  marque: (grand) => `<span class="marque marque-kartovia${grand ? ' marque-lg' : ''}"><img class="logo-s" src="/logo-sombre.svg" alt="" width="${grand ? 44 : 28}" height="${grand ? 44 : 28}"><img class="logo-c" src="/logo-clair.svg" alt="" width="${grand ? 44 : 28}" height="${grand ? 44 : 28}"><span class="product">kartovia</span></span>`,
  get fonctions() {
    return [['inventaire', 'cnx.f_inventaire'], ['schema', 'cnx.f_schemas'], ['history', 'cnx.f_historique'], ['eye', 'cnx.f_lecture_seule']]
      .map(([i, k]) => `<svg class="ico" aria-hidden="true"><use href="#i-${i}"/></svg>${esc(t(k))}`);
  },
};
/* À propos en dernier dans le groupe Administration */
if (!SOCLE_MENU.some(m => m.route === 'about')) SOCLE_MENU.push({ route: 'about', cle: 'adm.apropos', ico: 'm_apropos', role: 'reader' });

/* ------------------------------------------------------------------ état */
const K = { moi: null, types: null, vue: null, seq: 0, dernierTableau: null };
const PLATEFORMES = ['vmware', 'proxmox', 'hyperv', 'xcpng', 'kvm', 'linux', 'bmc', 'reseau', 'stockage', 'autre'];
const ICONE_PLATEFORME = { vmware: 'vmware', proxmox: 'proxmox', hyperv: 'hyperv', xcpng: 'xcpng', kvm: 'kvm', linux: 'linux', bmc: 'bmc', reseau: 'switch', stockage: 'stockage', autre: 'autre', import: 'upload' };
const ORDRE_OBJETS = ['site', 'cluster', 'hote', 'serveur', 'bmc', 'vm', 'conteneur', 'datastore', 'reseau', 'commutateur_virtuel', 'interface', 'switch', 'port_switch', 'vlan', 'baie', 'volume', 'disque'];
const ICONE_OBJET = { hote: 'o-hote', serveur: 'o-serveur', bmc: 'bmc', vm: 'o-vm', conteneur: 'o-conteneur', cluster: 'o-cluster', datastore: 'o-datastore', reseau: 'o-reseau', commutateur_virtuel: 'o-commutateur', interface: 'o-interface', switch: 'switch', port_switch: 'o-port', vlan: 'o-vlan', baie: 'o-baie', volume: 'o-volume', disque: 'o-disque', site: 'o-site', cible: 'target' };
const NATURES = ['premiere_collecte', 'ajout', 'modification', 'disparition', 'reapparition', 'lien_ajout', 'lien_retrait'];
const ICONE_NATURE = { premiere_collecte: 'premiere', ajout: 'plus-cercle', modification: 'modif', disparition: 'moins-cercle', reapparition: 'retour', lien_ajout: 'lien-plus', lien_retrait: 'lien-moins' };
const VUES = ['reseau', 'physique', 'virtuel', 'vlans'];
const ICONE_VUE = { reseau: 'carte', physique: 'switch', virtuel: 'o-vm', vlans: 'o-vlan', voisinage: 'link' };
const CABLABLES = ['interface', 'port_switch'];
const PERIODES = ['1', '7', '30', '90', ''];
const AUTH_SNMP = ['sha256', 'sha384', 'sha512', 'sha224', 'sha', 'md5'];
const PAGE = 50;

/* ------------------------------------------------------------------ DOM */
const SVGNS = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'hidden', 'type', 'name', 'min', 'max', 'step', 'title', 'rows', 'htmlFor', 'id', 'required', 'readOnly', 'multiple', 'accept', 'maxLength', 'tabIndex', 'open', 'alt', 'src', 'draggable']);
function attrs(el, a) {
  if (!a) return;
  for (const [k, v] of Object.entries(a)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (PROPS.has(k) && !(el instanceof SVGElement)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
}
function ajouter(el, ...kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false || k === true) continue;
    if (Array.isArray(k)) ajouter(el, ...k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}
function h(tag, a, ...kids) { const el = document.createElement(tag); attrs(el, a); ajouter(el, kids); return el; }
function s(tag, a, ...kids) { const el = document.createElementNS(SVGNS, tag); attrs(el, a); ajouter(el, kids); return el; }
function put(el, ...kids) { el.replaceChildren(); ajouter(el, kids); return el; }
function ic(nom, cls = '') {
  const e = document.createElementNS(SVGNS, 'svg');
  e.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
  e.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(SVGNS, 'use');
  u.setAttribute('href', '#i-' + nom);
  e.appendChild(u);
  return e;
}
function bouton(lib, { ico = null, cls = '', onclick = null, type = 'button', titre = null, disabled = false } = {}) {
  return h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type, onclick, title: titre, disabled }, ico ? ic(ico) : null, lib);
}
function carte(titre, icone, corps, { actions = null, flush = false, cls = '' } = {}) {
  return h('section', { class: 'card' + (cls ? ' ' + cls : '') },
    h('div', { class: 'card-head' }, icone ? ic(icone) : null, h('h2', { class: 'card-title' }, titre), actions ? h('div', { class: 'card-actions' }, actions) : null),
    h('div', { class: 'card-body' + (flush ? ' flush' : '') }, corps));
}
function entete(titre, sous = null, actions = null) {
  return h('div', { class: 'ph' }, h('div', { class: 'ph-txt' }, h('h1', null, titre), sous ? h('div', { class: 'sub' }, sous) : null),
    actions ? h('div', { class: 'ph-actions' }, actions) : null);
}
function vide(txt, ico = 'info') { return h('div', { class: 'vide-bloc' }, ic(ico), h('span', null, txt)); }
function videGrand(ico, titre, texte, action = null) { return h('div', { class: 'vide-grand' }, ic(ico), h('h2', null, titre), h('p', null, texte), action); }
function chargement() { return h('div', { class: 'chargement' }, h('span', { class: 'roue' }), t('commun.chargement')); }
function blocErreur(e) { return h('div', { class: 'erreur-carte', role: 'alert' }, ic('alert'), h('span', null, e && e.message ? e.message : String(e))); }
function champ(lib, entree, aide = null, { id = null } = {}) {
  const i = id || entree.id || ('c-' + Math.random().toString(36).slice(2, 9));
  entree.id = i;
  const a = aide ? h('div', { class: 'aide', id: i + '-aide' }, aide) : null;
  if (a) entree.setAttribute('aria-describedby', i + '-aide');
  return h('div', { class: 'champ' }, h('label', { for: i }, lib), entree, a);
}
function entree(a = {}) { return h('input', Object.assign({ class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false' }, a)); }
function choix(options, valeur, a = {}) {
  const e = h('select', Object.assign({ class: 'input' }, a));
  for (const [v, lib] of options) e.appendChild(h('option', { value: String(v), selected: String(v) === String(valeur) }, lib));
  return e;
}
function caseACocher(lib, coche, a = {}) {
  const i = h('input', Object.assign({ type: 'checkbox', checked: !!coche }, a));
  return { el: h('label', { class: 'case' }, i, h('span', null, lib)), input: i };
}
function mono(txt, cls = '') { return h('span', { class: 'mono' + (cls ? ' ' + cls : '') }, txt); }
function aCle(k) { return Object.prototype.hasOwnProperty.call(I18N.fr, k) && Object.prototype.hasOwnProperty.call(I18N.en, k); }
const estAdmin = () => aLeRole('admin');
const estOperateur = () => aLeRole('operator');
const groupes2 = v => String(v || '').toUpperCase().replace(/(.{2})(?=.)/g, '$1:');
const somme = o => Object.values(o || {}).reduce((a, b) => a + (Number(b) || 0), 0);
const maintenantS = () => Date.now() / 1000;

/* ------------------------------------------------------------------ libellés */
function libPlateforme(p) { return aCle('plat.' + p) ? t('plat.' + p) : String(p || '—'); }
function libType(ty) {
  if (aCle('type.' + ty)) return t('type.' + ty);
  const x = K.types && K.types.types.find(y => y.id === ty);
  return x ? x.libelle : String(ty || '—');
}
function libPlateType(c) {
  const p = libPlateforme(c.plateforme), ty = libType(c.type);
  return p === ty ? p : `${p} · ${ty}`;
}
function libObjet(ty) {
  if (ty === 'cible') return t('chg.cible');
  const x = K.types && K.types.objets && K.types.objets[ty];
  return x ? (x[LANGUE] || x.fr) : String(ty || '—');
}
function libLien(ty) {
  const x = K.types && K.types.liens && K.types.liens[ty];
  return x ? (x[LANGUE] || x.fr) : String(ty || '—');
}
function icPlateforme(p, cls = '') { return h('span', { class: 'plat-mini' + (cls ? ' ' + cls : ''), title: libPlateforme(p) }, ic(ICONE_PLATEFORME[p] || 'autre')); }
function icObjet(ty) { return h('span', { class: 'obj-ico', title: libObjet(ty) }, ic(ICONE_OBJET[ty] || 'autre')); }
function libNature(n) { return t('nat.' + (NATURES.includes(n) ? n : 'modification')); }
function pastilleNature(n) {
  const v = NATURES.includes(n) ? n : 'modification';
  return h('span', { class: 'pill nat nat-' + v }, ic(ICONE_NATURE[v]), libNature(v));
}
function pastilleOrigine(o) {
  const v = ['collecte', 'deduit', 'manuel'].includes(o) ? o : 'collecte';
  return h('span', { class: 'pill orig orig-' + v }, t('orig.' + v));
}
function pastillePresence(o) {
  return o.present ? h('span', { class: 'pill pill-ok' }, ic('check'), t('ob.present'))
    : h('span', { class: 'pill pill-warn', title: o.disparu_le ? t('ob.disparu_le', { d: fmtDateHeure(o.disparu_le) }) : null }, ic('moins-cercle'), t('ob.disparu'));
}
function pastilleCible(c) {
  if (c.etat === 'ok') return h('span', { class: 'pill pill-ok' }, ic('check'), t(c.type === 'import' ? 'cible.e_importe' : 'cible.e_ok'));
  if (c.etat === 'erreur') return h('span', { class: 'pill pill-danger' }, ic('alert'), t('cible.e_erreur'));
  return h('span', { class: 'pill' }, ic('clock'), t('cible.e_jamais'));
}
function pastilleCollecte(x) {
  if (x.etat === 'ok') return h('span', { class: 'pill pill-ok' }, ic('check'), t('colt.e_ok'));
  if (x.etat === 'erreur') return h('span', { class: 'pill pill-danger' }, ic('alert'), t('colt.e_erreur'));
  return h('span', { class: 'pill pill-info' }, ic('refresh', 'tourne'), t('colt.e_en_cours'));
}
function libDeclencheur(d) { return aCle('decl.' + d) ? t('decl.' + d) : String(d || '—'); }
/* message d'une clé d'erreur des moteurs (connecteur.<type>.<cas>, collecte.*, import.*, kl.*) */
function libErreur(cle) {
  if (!cle) return '';
  const p = String(cle).split('.');
  const essais = ['err.' + cle];
  if (p[0] === 'connecteur' && p.length >= 3) essais.push('err.connecteur.' + p[p.length - 1]);
  essais.push('err.' + p[0]);
  for (const k of essais) if (aCle(k)) return t(k);
  return t('err.inconnue');
}
function libAttribut(k) { return aCle('attr.' + k) ? t('attr.' + k) : k; }
function libDuree(a, b) {
  if (!a || !b) return '—';
  const sec = Math.max(0, b - a);
  if (sec < 1) return t('unite.ms', { n: nf(Math.round(sec * 1000)) });
  if (sec < 60) return t('unite.s', { n: sec.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) });
  return t('unite.min_s', { m: nf(Math.floor(sec / 60)), s: nf(Math.round(sec % 60)) });
}

/* ------------------------------------------------------------------ valeurs d'attributs (données des équipements) */
function valeurUnite(k, v) {
  if (typeof v !== 'number') return null;
  if (/_octets$/.test(k)) return octets(v);
  if (/_mio$/.test(k)) return octets(v * 1048576);
  if (/_gio$/.test(k)) return octets(v * 1073741824);
  if (/_mbps$/.test(k)) return v >= 1000 ? t('unite.gbps', { n: (v / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) }) : t('unite.mbps', { n: nf(v) });
  if (/_pct$/.test(k)) return `${v.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} %`;
  return null;
}
/* valeur écrite par un connecteur (« groupe de ports », « haut »…) dans la langue de l'interface ; toute autre valeur
   (nom, description, modèle) vient de l'équipement et reste telle quelle */
const CLES_CONNECTEUR = ['type', 'mode', 'etat', 'etat_lien', 'alimentation'];
function valeurConnecteur(k, v) {
  return CLES_CONNECTEUR.includes(k) && typeof v === 'string' && Object.prototype.hasOwnProperty.call(I18N.fr, 'ev.' + v) ? t('ev.' + v) : v;
}
function texteValeur(v) {
  if (v === null || v === undefined) return t('val.absent');
  if (v === true) return t('val.vrai');
  if (v === false) return t('val.faux');
  if (typeof v === 'number') return v.toLocaleString(LOCALE);
  if (Array.isArray(v)) return v.length ? v.map(texteValeur).join(', ') : t('val.liste_vide');
  if (typeof v === 'object') return JSON.stringify(v);
  return v === '' ? t('val.vide') : String(v);
}
const estObjetSimple = v => v && typeof v === 'object' && !Array.isArray(v);
/* rendu lisible d'une valeur : listes en puces, listes d'objets en tableau, objets en liste de définitions */
function rendreValeur(k, v, niveau = 0) {
  if (v === null || v === undefined) return h('span', { class: 'val val-absent' }, t('val.absent'));
  const u = valeurUnite(k, v);
  if (u !== null) return h('span', { class: 'val', title: String(v) }, u);
  if (Array.isArray(v)) {
    if (!v.length) return h('span', { class: 'val val-absent' }, t('val.liste_vide'));
    if (v.every(estObjetSimple) && niveau < 2) return tableObjets(v, niveau + 1);
    return h('span', { class: 'puces' }, v.slice(0, 60).map(x => h('span', { class: 'puce mono' }, estObjetSimple(x) ? JSON.stringify(x) : texteValeur(x))),
      v.length > 60 ? h('span', { class: 'faible petit' }, t('val.et_plus', { n: nf(v.length - 60) })) : null);
  }
  if (estObjetSimple(v)) {
    if (niveau >= 2) return h('span', { class: 'val mono coupe' }, JSON.stringify(v));
    const cles = Object.keys(v);
    if (!cles.length) return h('span', { class: 'val val-absent' }, t('val.vide'));
    return h('dl', { class: 'champs champs-imbrique' }, cles.map(c => [h('dt', null, libAttribut(c)), h('dd', null, rendreValeur(c, v[c], niveau + 1))]));
  }
  if (typeof v === 'boolean') return h('span', { class: 'val' }, texteValeur(v));
  return h('span', { class: 'val' + (typeof v === 'string' && /^[0-9a-f:.\-/]{6,}$/i.test(v) ? ' mono' : '') }, texteValeur(valeurConnecteur(k, v)));
}
function tableObjets(liste, niveau) {
  const cols = [];
  for (const x of liste) for (const c of Object.keys(x)) if (!cols.includes(c)) cols.push(c);
  return h('div', { class: 'tbl-wrap tbl-imbrique' }, h('table', { class: 'tbl tbl-compact' },
    h('thead', null, h('tr', null, cols.map(c => h('th', { scope: 'col' }, libAttribut(c))))),
    h('tbody', null, liste.slice(0, 200).map(x => h('tr', null, cols.map(c => h('td', null, x[c] === undefined ? '' : rendreValeur(c, x[c], niveau))))))));
}
/* valeur courte (différences, résumés) : texte sur une ligne, coupé */
function valeurCourte(k, v) {
  if (v === null || v === undefined) return h('span', { class: 'val val-absent' }, t('val.absent'));
  const u = valeurUnite(k, v);
  if (u !== null) return h('span', { class: 'val' }, u);
  if (Array.isArray(v) && v.length && !v.some(estObjetSimple)) return h('span', { class: 'puces' }, v.slice(0, 12).map(x => h('span', { class: 'puce mono' }, texteValeur(x))), v.length > 12 ? h('span', { class: 'faible petit' }, t('val.et_plus', { n: nf(v.length - 12) })) : null);
  if (typeof v === 'object') return h('code', { class: 'val mono coupe diff-json' }, JSON.stringify(v));
  return h('span', { class: 'val mono' }, texteValeur(valeurConnecteur(k, v)));
}
/* résumé d'un objet pour la liste : adresses, modèle, série, capacité… */
function resumeObjet(o) {
  const a = o.attributs || {}, m = o.mesures || {};
  const morceaux = [];
  if (Array.isArray(a.ips) && a.ips.length) morceaux.push(a.ips.slice(0, 2).join(', ') + (a.ips.length > 2 ? ` +${a.ips.length - 2}` : ''));
  if (a.vcpu) morceaux.push(t('ob.r_vcpu', { n: nf(a.vcpu) }));
  if (a.memoire_mio) morceaux.push(octets(a.memoire_mio * 1048576));
  if (a.vitesse_mbps) morceaux.push(valeurUnite('vitesse_mbps', a.vitesse_mbps));
  if (a.vlan_id !== undefined) morceaux.push(t('ob.r_vlan', { n: a.vlan_id }));
  if (a.modele) morceaux.push(String(a.modele));
  if (a.serie) morceaux.push(t('ob.r_serie', { s: a.serie }));
  if (a.systeme && morceaux.length < 3) morceaux.push(String(a.systeme));
  if (a.capacite_octets) morceaux.push(octets(a.capacite_octets));
  if (a.alias && morceaux.length < 3) morceaux.push(String(a.alias));
  if (!morceaux.length && Array.isArray(a.macs) && a.macs.length) morceaux.push(a.macs[0]);
  const etat = valeurConnecteur('etat', m.etat || m.etat_lien || m.alimentation);
  return h('span', { class: 'resume' }, morceaux.slice(0, 4).join(' · ') || '—', etat ? h('span', { class: 'faible' }, ' · ', String(etat)) : null);
}

/* ------------------------------------------------------------------ routage */
function lireAncre() {
  const brut = (location.hash || '#/').replace(/^#\/?/, '');
  const [chemin, qs] = brut.split('?');
  return { nom: chemin.replace(/\/$/, ''), params: new URLSearchParams(qs || '') };
}
function ancre(nom, params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== null && v !== undefined) q.set(k, v);
  const x = q.toString();
  return '#/' + nom + (x ? '?' + x : '');
}
function remplacerAncre(a) { history.replaceState(null, '', location.pathname + a); }
const ECRANS = {
  '': { fn: ecranTableau, titre: 'nav.tableau' },
  objects: { fn: ecranObjets, titre: 'nav.inventaire' },
  object: { fn: ecranObjet, titre: 'ob.titre', nav: 'objects' },
  search: { fn: ecranRecherche, titre: 'rch.titre' },
  diagrams: { fn: ecranSchemas, titre: 'nav.schemas' },
  changes: { fn: ecranChangements, titre: 'nav.changements' },
  collections: { fn: ecranCollectes, titre: 'nav.collectes' },
  collection: { fn: ecranCollecte, titre: 'colt.titre', nav: 'collections' },
  cables: { fn: ecranCables, titre: 'nav.cablage' },
  targets: { fn: ecranCibles, titre: 'nav.cibles' },
  export: { fn: ecranExport, titre: 'nav.export' },
  settings: { fn: ecranReglages, titre: 'reg.titre', role: 'admin' },
  ports: { fn: ecranPorts, titre: 'adm.ports' },
};
function marquerNav(nom) {
  $$('.sidenav .nav-item').forEach(a => {
    const r = a.dataset.route;
    a.classList.toggle('active', r === nom);
    if (r === nom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
async function router() {
  if (document.body.classList.contains('mode-plein')) return;
  const { nom, params } = lireAncre();
  const main = $('#main');
  if (K.vue && K.vue.detruire) { try { K.vue.detruire(); } catch (e) { console.error(e); } }
  K.vue = null;
  const jeton = ++K.seq;
  fermerNavMobile();
  const socle = SOCLE_ECRANS[nom];
  const e = ECRANS[nom];
  if (!e && !socle) { remplacerAncre('#/'); return router(); }
  marquerNav(e && e.nav ? e.nav : nom);
  if ((e && e.role && !aLeRole(e.role)) || (socle && !aLeRole(socle.role))) { remplacerAncre('#/'); return router(); }
  if (nom !== 'search') { const q = $('#tb-q'); if (q && document.activeElement !== q) { q.value = ''; $('#tb-search').classList.remove('rempli'); } }
  if (!e) {                                             // écran du socle : (conteneur, ctx)
    const node = h('div', { class: 'page socle-page' });
    const ctrl = new AbortController();
    const nettoyages = [];
    let actif = true;
    put(main, node);
    document.title = t(socle.titre) + ' — kartovia';
    K.vue = { detruire() { actif = false; ctrl.abort(); nettoyages.forEach(fn => { try { fn(); } catch (x) { console.error(x); } }); } };
    socle.fn(node, {
      params, signal: ctrl.signal, actif: () => actif, surNettoyage: fn => nettoyages.push(fn),
      intervalle: (fn, ms) => { const id = setInterval(() => { if (actif && !document.hidden) fn(); }, ms); nettoyages.push(() => clearInterval(id)); },
    });
    window.scrollTo(0, 0);
    return;
  }
  const ctrl = new AbortController();
  put(main, h('div', { class: 'page' }, chargement()));
  try {
    const v = await e.fn(params, ctrl.signal);
    if (jeton !== K.seq) { ctrl.abort(); if (v && v.detruire) v.detruire(); return; }
    K.vue = { detruire() { ctrl.abort(); if (v.detruire) v.detruire(); } };
    put(main, v.node);
    document.title = (v.titre || t(e.titre)) + ' — kartovia';
    if (v.monte) v.monte();
    window.scrollTo(0, 0);
  } catch (ex) {
    if (jeton !== K.seq || estAnnulation(ex) || ex.status === 401) return;
    put(main, h('div', { class: 'page' }, entete(t(e.titre)), blocErreur(ex)));
  }
}

/* ------------------------------------------------------------------ onglets ARIA (onglet gardé dans l'ancre) */
function onglets(prefixe, liste, actif, surChoix) {
  const barre = h('div', { class: 'k-onglets', role: 'tablist', 'aria-label': t('commun.onglets') });
  const panneaux = {};
  const boutons = liste.map(([id, lib, ico, n]) => {
    const b = h('button', { type: 'button', role: 'tab', id: `${prefixe}-t-${id}`, 'aria-controls': `${prefixe}-p-${id}`, 'aria-selected': String(id === actif), tabIndex: id === actif ? 0 : -1, dataset: { onglet: id } },
      ico ? ic(ico) : null, lib, n !== undefined && n !== null ? h('span', { class: 'onglet-n' }, nf(n)) : null);
    panneaux[id] = h('div', { role: 'tabpanel', id: `${prefixe}-p-${id}`, 'aria-labelledby': `${prefixe}-t-${id}`, hidden: id !== actif, tabIndex: 0, class: 'k-panneau' });
    return b;
  });
  ajouter(barre, boutons);
  function choisir(id, focus) {
    boutons.forEach(b => { const on = b.dataset.onglet === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    Object.entries(panneaux).forEach(([k, p]) => { p.hidden = k !== id; });
    surChoix(id);
  }
  barre.addEventListener('click', ev => { const b = ev.target.closest('[role=tab]'); if (b) choisir(b.dataset.onglet, false); });
  barre.addEventListener('keydown', ev => {
    const i = boutons.findIndex(b => b === document.activeElement);
    if (i < 0) return;
    let j = null;
    if (ev.key === 'ArrowRight') j = (i + 1) % boutons.length;
    else if (ev.key === 'ArrowLeft') j = (i - 1 + boutons.length) % boutons.length;
    else if (ev.key === 'Home') j = 0;
    else if (ev.key === 'End') j = boutons.length - 1;
    if (j !== null) { ev.preventDefault(); choisir(boutons[j].dataset.onglet, true); }
  });
  return { barre, panneaux, choisir };
}
/* filtre segmenté : liens dans l'ancre */
function segments(liste, actif, vers, aria) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': aria || null }, liste.map(([v, lib, n]) => h('a', { class: 'seg-a' + (String(v) === String(actif) ? ' on' : ''), href: vers(v), 'aria-current': String(v) === String(actif) ? 'true' : null },
    lib, n !== undefined && n !== null ? h('span', { class: 'seg-n' }, nf(n)) : null)));
}

/* ------------------------------------------------------------------ fenêtres, envois, téléchargements */
function fenetre(titre, { large = false } = {}) { return dialogue({ titre, large }); }
function erreurForm() { return h('div', { class: 'form-erreur', role: 'alert' }); }
async function envoyer(btn, zoneErr, fn) {
  zoneErr.textContent = '';
  btn.disabled = true;
  try { return await fn(); }
  catch (e) { if (!estAnnulation(e)) zoneErr.textContent = e.message; return undefined; }
  finally { btn.disabled = false; }
}
function telechargerBlob(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nom, class: 'hors-ecran' });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}
function nomFichier(r, defaut) {
  const m = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '');
  return m ? m[1] : defaut;
}
async function telecharger(btn, url, defaut) {
  btn.disabled = true;
  try {
    const r = await api(url, { brut: true });
    telechargerBlob(await r.blob(), nomFichier(r, defaut));
    toast(t('commun.telecharge', { f: nomFichier(r, defaut) }));
  } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
}
function ligneCliquable(href, cellules, cls = '') {
  const tr = h('tr', { class: 'clic' + (cls ? ' ' + cls : '') }, cellules);
  tr.addEventListener('click', ev => { if (!ev.target.closest('a, button, input, select, label, summary')) location.hash = href; });
  return tr;
}
function enTeteTri(colonnes, triActif, aller) {
  return h('thead', null, h('tr', null, colonnes.map(([lib, tri, cls]) => {
    if (!tri) return h('th', { scope: 'col', class: cls || null }, lib);
    const on = triActif === tri;
    return h('th', { scope: 'col', class: 'tri' + (cls ? ' ' + cls : ''), 'aria-sort': on ? (tri === 'vu' ? 'descending' : 'ascending') : 'none' },
      h('button', { type: 'button', class: 'tri-btn', onclick: () => aller({ tri: tri === 'nom' ? '' : tri, page: '' }) }, lib, on ? h('span', { class: 'sens', 'aria-hidden': 'true' }, tri === 'vu' ? '▼' : '▲') : null));
  })));
}
function pagination(total, page, aller) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return h('div', { class: 'pagination' },
    h('span', { class: 'faible' }, total ? t('liste.plage', { a: nf(page * PAGE + 1), b: nf(Math.min(total, (page + 1) * PAGE)), n: nf(total) }) : ''),
    h('span', { class: 'spacer' }),
    bouton(t('commun.precedent'), { ico: 'chev-l', cls: 'btn-sm btn-ghost', disabled: page <= 0, onclick: () => aller({ page: page - 1 || '' }) }),
    h('span', { class: 'page-n' }, t('liste.page', { p: nf(page + 1), n: nf(pages) })),
    bouton(t('commun.suivant'), { cls: 'btn-sm btn-ghost', disabled: page + 1 >= pages, onclick: () => aller({ page: page + 1 }) }));
}
function champRecherche(id, valeur, lib, surEntree) {
  const i = entree({ type: 'search', value: valeur, 'aria-label': lib, class: 'input input-rech', id, maxLength: 200 });
  const groupe = h('div', { class: 'rech-groupe' + (valeur ? ' rempli' : '') }, ic('search'), i, h('label', { class: 'indice', for: id }, lib));
  i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); surEntree(i.value.trim()); } });
  i.addEventListener('input', () => groupe.classList.toggle('rempli', !!i.value));
  return { el: groupe, input: i };
}
function lienObjet(id, nom, type, present = 1) {
  if (!id) return h('span', { class: 'obj-lien' }, type ? icObjet(type) : null, h('span', null, nom || '—'));
  return h('a', { class: 'obj-lien' + (present === 0 ? ' disparu' : ''), href: ancre('object', { id }) }, type ? icObjet(type) : null, h('span', null, nom || '—'));
}
function dateCellule(v) {
  return h('span', { class: 'nowrap', title: fmtDateHeure(v) }, relatif(v));
}

/* ------------------------------------------------------------------ données partagées (cache) */
async function types() {
  if (!K.types) K.types = await api('/api/v1/types');
  return K.types;
}
function themeSchema() { return document.documentElement.getAttribute('data-theme') === 'clair' ? 'clair' : 'sombre'; }
function urlSchema(vue, extra = {}) {
  const q = new URLSearchParams(Object.assign({ theme: themeSchema(), langue: LANGUE }, extra));
  return `/api/v1/diagrams/${encodeURIComponent(vue)}?${q.toString()}`;
}

/* ------------------------------------------------------------------ visionneuse de schéma : zoom, déplacement, ajustement
   Le SVG (document autonome produit par le serveur) est affiché par <img> : aucun script, aucune injection. La position
   et l'échelle passent par des propriétés CSS (--tx, --ty, --s). Clavier : + / − / 0 (ajuster) / 1 (taille réelle) /
   flèches (déplacer) quand la zone a le focus ; molette = zoom autour du pointeur ; glisser = déplacer. */
function visionneuse(vue, { objet = null, hauteur = '' } = {}) {
  const etat = { s: 1, tx: 0, ty: 0, w: 0, h: 0, glisse: null, pret: false };
  const img = h('img', { class: 'sch-img', alt: t('sch.alt_' + vue), draggable: false });
  const attente = h('div', { class: 'sch-attente' }, chargement());
  const erreur = h('div', { class: 'sch-erreur', hidden: true });
  const zone = h('div', { class: 'sch-zone' + (hauteur ? ' ' + hauteur : ''), tabIndex: 0, role: 'group', 'aria-label': t('sch.zone_aria', { v: t('sch.v_' + vue) }) }, h('div', { class: 'sch-toile' }, img), attente, erreur);
  const niveau = h('span', { class: 'sch-niveau mono', 'aria-live': 'polite' }, '100 %');
  const extra = objet ? { objet } : {};
  const bDl = bouton(t('sch.telecharger'), { ico: 'download', cls: 'btn-sm', onclick: ev => telecharger(ev.currentTarget, urlSchema(vue, Object.assign({ telecharger: 1 }, extra)), `kartovia-${vue}.svg`) });
  const outils = h('div', { class: 'sch-outils', role: 'toolbar', 'aria-label': t('sch.outils') },
    h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-ico', title: t('sch.zoom_moins'), 'aria-label': t('sch.zoom_moins'), onclick: () => zoomer(1 / 1.25) }, ic('moins')),
    niveau,
    h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-ico', title: t('sch.zoom_plus'), 'aria-label': t('sch.zoom_plus'), onclick: () => zoomer(1.25) }, ic('plus')),
    bouton(t('sch.ajuster'), { ico: 'ajuster', cls: 'btn-sm btn-ghost', onclick: () => ajuster() }),
    bouton(t('sch.taille_reelle'), { ico: 'taille', cls: 'btn-sm btn-ghost', onclick: () => echelle(1) }),
    h('span', { class: 'spacer' }), h('span', { class: 'faible petit sch-aide' }, t('sch.aide')), bDl);
  const el = h('div', { class: 'sch' }, outils, zone);
  function appliquer() {
    zone.style.setProperty('--tx', `${etat.tx}px`);
    zone.style.setProperty('--ty', `${etat.ty}px`);
    zone.style.setProperty('--s', String(etat.s));
    niveau.textContent = `${Math.round(etat.s * 100)} %`;
  }
  function borner() {
    const vw = zone.clientWidth, vh = zone.clientHeight, w = etat.w * etat.s, hh = etat.h * etat.s, m = 60;
    etat.tx = w <= vw ? (vw - w) / 2 : Math.min(m, Math.max(vw - w - m, etat.tx));
    etat.ty = hh <= vh ? Math.max(16, (vh - hh) / 2) : Math.min(m, Math.max(vh - hh - m, etat.ty));
  }
  function echelle(nv, cx = zone.clientWidth / 2, cy = zone.clientHeight / 2) {
    nv = Math.max(0.1, Math.min(6, nv));
    const px = (cx - etat.tx) / etat.s, py = (cy - etat.ty) / etat.s;
    etat.s = nv;
    etat.tx = cx - px * nv; etat.ty = cy - py * nv;
    borner(); appliquer();
  }
  function zoomer(f, cx, cy) { echelle(etat.s * f, cx, cy); }
  function ajuster() {
    if (!etat.w) return;
    const vw = zone.clientWidth - 32, vh = zone.clientHeight - 32;
    etat.s = Math.max(0.1, Math.min(1.5, vw / etat.w, vh / etat.h));
    etat.tx = 0; etat.ty = 0;
    borner(); appliquer();
  }
  function vueInitiale() {
    ajuster();
    if (etat.s >= 0.7) return;
    etat.s = Math.max(etat.s, Math.min(1, (zone.clientWidth - 32) / etat.w));
    etat.tx = 0; etat.ty = 16;
    borner(); appliquer();
  }
  img.addEventListener('load', () => {
    const premier = !etat.pret;
    etat.w = img.naturalWidth || 800; etat.h = img.naturalHeight || 600;
    img.width = etat.w; img.height = etat.h;
    etat.pret = true;
    attente.hidden = true; erreur.hidden = true;
    if (premier) vueInitiale(); else { borner(); appliquer(); }
  });
  img.addEventListener('error', async () => {
    attente.hidden = true;
    erreur.hidden = false;
    let msg = t('sch.erreur');
    try { await api(img.src.replace(location.origin, '')); } catch (e) { if (!estAnnulation(e)) msg = e.message; }
    put(erreur, blocErreur(msg));
  });
  zone.addEventListener('wheel', ev => {
    if (!etat.pret) return;
    ev.preventDefault();
    const r = zone.getBoundingClientRect();
    zoomer(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });
  zone.addEventListener('pointerdown', ev => {
    if (!etat.pret || ev.button !== 0) return;
    etat.glisse = { x: ev.clientX, y: ev.clientY, tx: etat.tx, ty: etat.ty };
    zone.setPointerCapture(ev.pointerId);
    zone.classList.add('glisse');
  });
  zone.addEventListener('pointermove', ev => {
    if (!etat.glisse) return;
    etat.tx = etat.glisse.tx + ev.clientX - etat.glisse.x;
    etat.ty = etat.glisse.ty + ev.clientY - etat.glisse.y;
    borner(); appliquer();
  });
  const fin = () => { etat.glisse = null; zone.classList.remove('glisse'); };
  zone.addEventListener('pointerup', fin);
  zone.addEventListener('pointercancel', fin);
  zone.addEventListener('dblclick', ev => { const r = zone.getBoundingClientRect(); zoomer(1.6, ev.clientX - r.left, ev.clientY - r.top); });
  zone.addEventListener('keydown', ev => {
    if (!etat.pret) return;
    const pas = 60;
    const k = ev.key;
    if (k === '+' || k === '=') zoomer(1.25);
    else if (k === '-' || k === '_') zoomer(1 / 1.25);
    else if (k === '0') ajuster();
    else if (k === '1') echelle(1);
    else if (k === 'ArrowLeft') { etat.tx += pas; borner(); appliquer(); }
    else if (k === 'ArrowRight') { etat.tx -= pas; borner(); appliquer(); }
    else if (k === 'ArrowUp') { etat.ty += pas; borner(); appliquer(); }
    else if (k === 'ArrowDown') { etat.ty -= pas; borner(); appliquer(); }
    else return;
    ev.preventDefault();
  });
  function charger() { attente.hidden = false; erreur.hidden = true; img.src = urlSchema(vue, extra); }
  // le schéma suit le thème de l'interface : nouveau rendu côté serveur, zoom et position gardés
  const obs = new MutationObserver(() => { if (img.src && !img.src.includes('theme=' + themeSchema())) charger(); });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const surRedim = () => { if (etat.pret) { borner(); appliquer(); } };
  window.addEventListener('resize', surRedim);
  appliquer();
  return { el, charger, ajuster, detruire: () => { obs.disconnect(); window.removeEventListener('resize', surRedim); } };
}

/* ================================================================== 1. Tableau de bord (#/) */
async function ecranTableau(params, signal) {
  const [d] = await Promise.all([api('/api/v1/dashboard', { signal }), types()]);
  K.dernierTableau = d;
  majCompteurs(d);
  const tot = d.totaux || {};
  const ko = d.cibles.filter(c => c.etat === 'erreur').length;
  const actions = [h('a', { class: 'btn', href: '#/diagrams' }, ic('schema'), t('db.voir_schemas'))];
  if (estOperateur() && d.cibles.some(c => c.type !== 'import')) actions.push(bouton(t('cible.collecter_tout'), { ico: 'play', onclick: ev => collecterTout(ev.currentTarget) }));
  const page = h('div', { class: 'page tableau' }, entete(t('nav.tableau'), t('db.resume', { o: nf(tot.objets || 0), c: nf(d.cibles.length), k: nf(ko) }), actions));
  if (!d.cibles.length) {
    page.append(h('section', { class: 'card' }, h('div', { class: 'card-body' }, videGrand('carte', t('db.vide_titre'), t('db.vide_texte'),
      estAdmin() ? h('a', { class: 'btn btn-primary', href: '#/targets?ajout=1' }, ic('plus'), t('cible.ajouter')) : null))));
    return { node: page };
  }
  const cab = d.cables || {};
  const n7 = somme(d.changements_7j);
  const c7 = d.changements_7j || {};
  const kpi = (cls, href, ico, lib, big, sous) => h('a', { class: 'kpi kpi-lien ' + cls, href }, h('div', { class: 'top' }, ic(ico), lib), h('div', { class: 'big' }, big), h('div', { class: 'sub' }, sous));
  page.append(h('div', { class: 'kpi-row kpi-db' },
    kpi('kpi-objets', '#/objects', 'inventaire', t('db.k_objets'), nf(tot.objets || 0), t('db.k_objets_sub', { n: nf(Object.keys(tot.par_type || {}).length) })),
    kpi('kpi-cibles' + (ko ? ' kpi-ko' : ''), '#/targets', 'target', t('db.k_cibles'), nf(d.cibles.length), ko ? h('span', { class: 'danger-txt' }, h('b', null, t('db.k_cibles_ko', { n: nf(ko) }))) : t('db.k_cibles_ok')),
    kpi('kpi-cables', '#/cables', 'cable', t('db.k_cables'), nf((cab.deduit || 0) + (cab.manuel || 0)), t('db.k_cables_sub', { d: nf(cab.deduit || 0), m: nf(cab.manuel || 0) })),
    kpi('kpi-chg', ancre('changes', { periode: 7 }), 'history', t('db.k_chg'), nf(n7), t('db.k_chg_sub', { a: nf(c7.ajout || 0), m: nf(c7.modification || 0), d: nf(c7.disparition || 0) }))));

  // inventaire par type | par plateforme
  const pt = tot.par_type || {};
  const typesVus = Object.keys(pt).sort((a, b) => (pt[b] - pt[a]) || (ORDRE_OBJETS.indexOf(a) - ORDRE_OBJETS.indexOf(b)));
  const maxT = Math.max(1, ...typesVus.map(x => pt[x]));
  const barres = typesVus.length ? h('ul', { class: 'barres-types' }, typesVus.map(x => {
    const b = h('span', { class: 'bt-plein' });
    b.style.setProperty('--w', `${Math.max(2, Math.round(100 * pt[x] / maxT))}%`);
    return h('li', null, h('a', { class: 'bt-lib', href: ancre('objects', { type: x }) }, icObjet(x), h('span', null, libObjet(x))),
      h('span', { class: 'bt-barre', 'aria-hidden': 'true' }, b), h('span', { class: 'bt-n' }, nf(pt[x])));
  })) : vide(t('db.aucun_objet'), 'inventaire');
  const plats = Object.keys(d.plateformes || {}).sort((a, b) => ((d.plateformes[b].objets || 0) - (d.plateformes[a].objets || 0)));
  const listePlat = plats.length ? h('ul', { class: 'repart' }, plats.map(k => {
    const p = d.plateformes[k];
    return h('li', null, h('span', { class: 'rp-lib' }, ic(ICONE_PLATEFORME[k] || 'autre'), libPlateforme(k)),
      h('span', { class: 'rp-n' }, h('b', null, nf(p.objets || 0)), ' ', h('span', { class: 'faible' }, t('db.plat_objets', { c: nf(p.cibles) }))),
      p.erreur ? h('span', { class: 'pill pill-danger pill-sm' }, ic('alert'), t('db.plat_erreur', { n: nf(p.erreur) })) : h('span', { class: 'pill pill-ok pill-sm' }, ic('check'), t('db.plat_ok')));
  })) : vide(t('db.aucune_cible'), 'target');
  page.append(h('div', { class: 'grille grille-db' },
    carte(t('db.par_type'), 'inventaire', barres, { actions: h('a', { class: 'btn btn-sm', href: '#/objects' }, t('db.voir_inventaire')) }),
    carte(t('db.plateformes'), 'layers', listePlat)));

  // changements sur 30 jours | problèmes et sauvegarde
  const natures = h('div', { class: 'natures-7j' }, h('span', { class: 'faible petit' }, t('db.sept_jours')), NATURES.filter(n => c7[n]).map(n => h('a', { class: 'nat-chip', href: ancre('changes', { nature: n, periode: 7 }) }, pastilleNature(n), h('b', null, nf(c7[n])))),
    n7 ? null : h('span', { class: 'faible petit' }, t('db.aucun_chg_7j')));
  const pbs = d.problemes || [];
  const listePb = pbs.length ? h('ul', { class: 'problemes' }, pbs.map(p => h('li', { class: 'pb pb-' + (p.niveau === 'danger' ? 'danger' : 'warn') }, ic('alert'),
    h('span', null, aCle('pb.' + p.code) ? t('pb.' + p.code, p.params || {}) : String(p.code))))) : vide(t('db.aucun_probleme'), 'check');
  const tuileSauv = h('div');
  tuileSauv.innerHTML = htmlTuileSauvegarde();                 // HTML du socle (libellés échappés)
  page.append(h('div', { class: 'grille grille-db2' },
    carte(t('db.chg_30j'), 'history', [histogramme(d.changements_par_jour || []), natures], { actions: h('a', { class: 'btn btn-sm', href: '#/changes' }, t('db.voir_tout')) }),
    h('div', { class: 'pile' }, carte(t('db.problemes'), 'alert', listePb, { cls: pbs.length ? 'carte-pb' : '' }), tuileSauv.firstElementChild)));

  // derniers changements | cibles
  const derniers = d.derniers_changements || [];
  const listeChg = derniers.length ? h('ul', { class: 'liste-evts' }, derniers.slice(0, 10).map(x => h('li', null,
    pastilleNature(x.nature),
    h('span', { class: 'evt-txt' }, lienObjet(x.objet_id, x.objet_nom, x.objet_type), h('span', { class: 'faible petit evt-res' }, resumeChangement(x))),
    h('span', { class: 'faible petit nowrap', title: fmtDateHeure(x.date) }, relatif(x.date))))) : vide(t('db.aucun_chg'), 'history');
  const tblCibles = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-db-cibles' }, h('caption', { class: 'sr-only' }, t('db.cibles')),
    h('thead', null, h('tr', null, [t('col.cible'), t('col.etat'), t('col.derniere_collecte')].map(x => h('th', { scope: 'col' }, x)))),
    h('tbody', null, [...d.cibles].sort((a, b) => (b.etat === 'erreur') - (a.etat === 'erreur') || a.nom.localeCompare(b.nom)).map(c => ligneCliquable(ancre('objects', { cible: c.id }), [
      h('td', { class: 'td-nom' }, icPlateforme(c.plateforme), ' ', h('a', { href: ancre('objects', { cible: c.id }) }, c.nom), h('div', { class: 'faible petit' }, libPlateType(c))),
      h('td', null, pastilleCible(c), c.etat === 'erreur' ? h('div', { class: 'danger-txt petit', title: c.erreur || '' }, libErreur(c.erreur_cle)) : null),
      h('td', null, c.derniere_collecte ? dateCellule(c.derniere_collecte) : '—')])))));
  page.append(h('div', { class: 'grille grille-db3' },
    carte(t('db.derniers_chg'), 'history', listeChg, { actions: h('a', { class: 'btn btn-sm', href: '#/changes' }, t('db.voir_tout')) }),
    carte(t('db.cibles'), 'target', tblCibles, { flush: true, actions: h('a', { class: 'btn btn-sm', href: '#/targets' }, t('db.voir_cibles')) })));
  return { node: page, monte: () => remplirTuileSauvegarde($('[data-tuile-sauvegarde]', page), signal) };
}
/* changements par jour sur 30 jours (SVG construit, une info-bulle par barre) */
function histogramme(points) {
  const W = 640, H = 190, G = 40, D = 10, HAUT = 12, BAS = 28;
  const parJour = {};
  for (const p of points) parJour[p.jour] = p.n;
  const auj = new Date(); auj.setHours(12, 0, 0, 0);
  const jours = [];
  for (let k = 29; k >= 0; k--) { const dj = new Date(auj.getTime() - k * 86400000); jours.push([`${dj.getFullYear()}-${p2(dj.getMonth() + 1)}-${p2(dj.getDate())}`, dj]); }
  const total = jours.reduce((a, [j]) => a + (parJour[j] || 0), 0);
  if (!total) return vide(t('db.chg_30j_vide'), 'history');
  const max = Math.max(1, ...jours.map(([j]) => parJour[j] || 0));
  const pasG = max <= 4 ? 1 : Math.ceil(max / 4);
  const haut = Math.ceil(max / pasG) * pasG;
  const y = v => HAUT + (H - HAUT - BAS) * (1 - v / haut);
  const lb = (W - G - D) / 30;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'histo', role: 'img', 'aria-label': t('db.histo_aria', { n: nf(total) }) });
  for (let v = 0; v <= haut; v += pasG) svg.append(s('line', { x1: G, x2: W - D, y1: y(v), y2: y(v), class: 'hg-grille' }), s('text', { x: G - 8, y: y(v) + 4, class: 'hg-axe', 'text-anchor': 'end' }, nf(v)));
  jours.forEach(([j, dj], i) => {
    const n = parJour[j] || 0;
    if (!n) return;
    const x = G + i * lb + lb * 0.15, hh = y(0) - y(n);
    svg.append(s('rect', { x: x.toFixed(1), y: y(n).toFixed(1), width: (lb * 0.7).toFixed(1), height: Math.max(1.5, hh).toFixed(1), rx: 1.5, class: 'hg-barre' + (i === 29 ? ' hg-auj' : '') },
      s('title', null, t('db.histo_point', { d: fmtDate(dj.toISOString()), n: nf(n) }))));
  });
  for (const k of [0, 10, 20, 29]) svg.append(s('text', { x: (G + k * lb + lb / 2).toFixed(1), y: H - 8, class: 'hg-axe', 'text-anchor': k === 0 ? 'start' : k === 29 ? 'end' : 'middle' }, jours[k][1].toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })));
  return svg;
}
async function collecterTout(btn) {
  btn.disabled = true;
  toast(t('cible.collecte_lancee'));
  try {
    const r = await api('/api/v1/run', { method: 'POST', body: {} });
    toast(t('cible.collecte_tout_ok', { ok: nf(r.ok), ko: nf(r.erreur), c: nf(r.en_cours) }), r.erreur ? true : false);
    rafraichirCompteurs(); router();
  } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
}
function majCompteurs(d) {
  if (!d) return;
  const tot = d.totaux || {};
  $('#nav-n-objets').textContent = tot.objets ? nf(tot.objets) : '';
  const cab = d.cables || {};
  const nc = (cab.deduit || 0) + (cab.manuel || 0);
  $('#nav-n-cables').textContent = nc ? nf(nc) : '';
  const n7 = somme(d.changements_7j);
  const chg = $('#nav-n-chg');
  chg.textContent = n7 ? nf(n7) : '';
  chg.title = n7 ? t('nav.chg_7j', { n: nf(n7) }) : '';
  const ko = d.cibles.filter(c => c.etat === 'erreur').length;
  const el = $('#nav-n-cibles');
  el.textContent = ko ? nf(ko) : '';
  el.title = ko ? t('nav.cibles_ko', { n: nf(ko) }) : '';
  const pbs = (d.problemes || []).length;
  const al = $('#tb-alerte');
  al.hidden = !pbs;
  $('#tb-alerte-n').textContent = pbs ? nf(pbs) : '';
  al.title = t('tb.alerte', { n: nf(pbs) });
  al.setAttribute('aria-label', t('tb.alerte', { n: nf(pbs) }));
}
async function rafraichirCompteurs() {
  try { const d = await api('/api/v1/dashboard'); K.dernierTableau = d; majCompteurs(d); } catch (e) { /* hors session : ignoré */ }
}

/* ------------------------------------------------------------------ changements : résumé et différences */
function resumeChangement(x) {
  const d = x.diff || {};
  switch (x.nature) {
    case 'premiere_collecte': return t('chg.r_premiere', { o: nf((d.objets || [])[1] || 0), l: nf((d.liens || [])[1] || 0) });
    case 'ajout': return t('chg.r_ajout', { n: nf(Object.keys(d).length) });
    case 'modification': {
      const cles = Object.keys(d);
      return t('chg.r_modif', { n: nf(cles.length), l: cles.slice(0, 3).map(libAttribut).join(', ') + (cles.length > 3 ? '…' : '') });
    }
    case 'disparition': return t('chg.r_disparition');
    case 'reapparition': return t('chg.r_reapparition');
    case 'lien_ajout': case 'lien_retrait':
      return t(x.nature === 'lien_ajout' ? 'chg.r_lien_ajout' : 'chg.r_lien_retrait', { l: libLien(d.lien), a: d.autre || '—' });
    default: return '';
  }
}
function aDesDetails(x) { return ['ajout', 'modification', 'premiere_collecte', 'lien_ajout', 'lien_retrait'].includes(x.nature) && Object.keys(x.diff || {}).length > 0; }
function blocDiff(x) {
  const d = x.diff || {};
  if (x.nature === 'lien_ajout' || x.nature === 'lien_retrait') {
    return h('div', { class: 'diff-lien' }, lienObjet(x.objet_id, x.objet_nom, x.objet_type), h('span', { class: 'pill pill-lien' }, ic(x.nature === 'lien_ajout' ? 'lien-plus' : 'lien-moins'), libLien(d.lien)),
      lienObjet(d.autre_id, d.autre, d.autre_type), pastilleOrigine(d.origine), h('span', { class: 'faible petit' }, t(x.nature === 'lien_ajout' ? 'chg.lien_vu' : 'chg.lien_plus_vu')));
  }
  if (x.nature === 'premiere_collecte') {
    return h('dl', { class: 'champs' }, h('dt', null, t('chg.objets_ranges')), h('dd', null, nf((d.objets || [])[1] || 0)), h('dt', null, t('chg.liens_ranges')), h('dd', null, nf((d.liens || [])[1] || 0)));
  }
  const ajout = x.nature === 'ajout';
  const cles = Object.keys(d).sort();
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-diff' + (ajout ? ' tbl-diff-ajout' : '') },
    h('caption', { class: 'sr-only' }, t('chg.diff_titre', { o: x.objet_nom || '' })),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('chg.attribut')), ajout ? null : h('th', { scope: 'col' }, t('chg.avant')), ajout ? null : h('th', { scope: 'col', class: 'td-fl' }, h('span', { class: 'sr-only' }, t('chg.devient'))), h('th', { scope: 'col' }, t(ajout ? 'chg.valeur' : 'chg.apres')))),
    h('tbody', null, cles.map(k => {
      const [av, ap] = Array.isArray(d[k]) ? d[k] : [null, d[k]];
      return h('tr', null, h('td', { class: 'td-attr', title: k }, libAttribut(k)),
        ajout ? null : h('td', { class: 'td-avant' }, valeurCourte(k, av)), ajout ? null : h('td', { class: 'td-fl', 'aria-hidden': 'true' }, ic('fleche')), h('td', { class: 'td-apres' }, valeurCourte(k, ap)));
    }))));
}
/* tableau de changements avec lignes dépliables (différences) */
function tableChangements(liste, { avecCible = true, avecObjet = true } = {}) {
  const corps = h('tbody');
  for (const x of liste) {
    const det = aDesDetails(x);
    const ligneDet = det ? h('tr', { class: 'ligne-diff', hidden: true }, h('td', { colspan: String(4 + (avecCible ? 1 : 0) + (avecObjet ? 1 : 0)) }, h('div', { class: 'diff-zone' }))) : null;
    const btn = det ? h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-deplier', 'aria-expanded': 'false', title: t('chg.voir_diff'), 'aria-label': t('chg.voir_diff_de', { o: x.objet_nom || '' }) }, ic('chev-r')) : null;
    if (btn) btn.addEventListener('click', () => {
      const ouvert = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!ouvert));
      if (!ouvert && !ligneDet.firstChild.firstChild.firstChild) put(ligneDet.firstChild.firstChild, blocDiff(x));
      ligneDet.hidden = ouvert;
    });
    corps.append(h('tr', { class: 'ligne-chg' },
      h('td', { class: 'td-dep' }, btn),
      h('td', { class: 'nowrap' }, h('span', { title: relatif(x.date) }, fmtDateHeure(x.date))),
      h('td', null, pastilleNature(x.nature)),
      avecObjet ? h('td', { class: 'td-nom' }, x.objet_type === 'cible' ? h('span', { class: 'obj-lien' }, icObjet('cible'), h('span', null, x.objet_nom)) : lienObjet(x.objet_id, x.objet_nom, x.objet_type), h('div', { class: 'faible petit' }, libObjet(x.objet_type))) : null,
      avecCible ? h('td', null, x.cible ? h('a', { href: ancre('changes', { cible: x.cible_id }) }, x.cible) : h('span', { class: 'faible' }, t('chg.correlation'))) : null,
      h('td', { class: 'td-res' }, resumeChangement(x), x.auteur && x.auteur !== 'passerelle' ? h('div', { class: 'faible petit' }, t('chg.par', { a: x.auteur })) : null)));
    if (ligneDet) corps.append(ligneDet);
  }
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-chg' }, h('caption', { class: 'sr-only' }, t('nav.changements')),
    h('thead', null, h('tr', null, h('th', { scope: 'col', class: 'td-dep' }, h('span', { class: 'sr-only' }, t('chg.diff'))), h('th', { scope: 'col' }, t('col.date')), h('th', { scope: 'col' }, t('col.nature')),
      avecObjet ? h('th', { scope: 'col' }, t('col.objet')) : null, avecCible ? h('th', { scope: 'col' }, t('col.cible')) : null, h('th', { scope: 'col' }, t('col.detail')))),
    corps));
}

/* ================================================================== 2. Inventaire (#/objects, #/object?id=) */
async function ecranObjets(params, signal) {
  const f = { type: params.get('type') || '', cible: params.get('cible') || '', etat: params.get('etat') || '', q: params.get('q') || '', tri: params.get('tri') || 'nom', page: Math.max(0, Number(params.get('page') || 0) || 0) };
  const present = f.etat === 'disparus' ? 0 : f.etat === 'tous' ? 2 : 1;
  const q = new URLSearchParams({ present, tri: f.tri, limite: PAGE, debut: f.page * PAGE });
  if (f.type) q.set('type', f.type);
  if (f.cible) q.set('cible', f.cible);
  if (f.q) q.set('q', f.q);
  const [liste, cibles, ty] = await Promise.all([api('/api/v1/objects?' + q.toString(), { signal }), api('/api/v1/targets', { signal }), types()]);
  const aller = chg => { const n = Object.assign({}, f, { page: '' }, chg); if (n.tri === 'nom') n.tri = ''; location.hash = ancre('objects', n); };
  const rech = champRecherche('ob-q', f.q, t('ob.filtre_nom'), v => aller({ q: v }));
  const typesConnus = Object.keys(ty.objets || {}).sort((a, b) => ORDRE_OBJETS.indexOf(a) - ORDRE_OBJETS.indexOf(b));
  const sType = choix([['', t('ob.tous_types')], ...typesConnus.map(x => [x, libObjet(x)])], f.type, { 'aria-label': t('col.type') });
  sType.addEventListener('change', () => aller({ type: sType.value }));
  const sCible = choix([['', t('ob.toutes_cibles')], ...cibles.map(c => [c.id, c.nom])], f.cible, { 'aria-label': t('col.cible') });
  sCible.addEventListener('change', () => aller({ cible: sCible.value }));
  const seg = segments([['', t('ob.presents')], ['disparus', t('ob.disparus')], ['tous', t('ob.tous')]], f.etat, v => ancre('objects', Object.assign({}, f, { etat: v, page: '', tri: f.tri === 'nom' ? '' : f.tri })), t('ob.presence'));
  const lignes = liste.elements.map(o => ligneCliquable(ancre('object', { id: o.id }), [
    h('td', { class: 'td-nom' }, lienObjet(o.id, o.nom, o.type, o.present), o.ref !== o.nom ? h('div', { class: 'faible petit mono coupe-ligne', title: o.ref }, o.ref) : null),
    h('td', { class: 'nowrap' }, libObjet(o.type)),
    h('td', { class: 'td-cible' }, icPlateforme(o.plateforme), ' ', h('a', { href: ancre('objects', Object.assign({}, f, { cible: o.cible_id, page: '' })) }, o.cible)),
    h('td', { class: 'td-resume' }, resumeObjet(o)),
    h('td', null, pastillePresence(o)),
    h('td', null, dateCellule(o.dernier_vu))], o.present ? '' : 'inactive'));
  const filtres = [f.type, f.cible, f.q].some(Boolean) || f.etat;
  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-objets' }, h('caption', { class: 'sr-only' }, t('nav.inventaire')),
    enTeteTri([[t('col.nom'), 'nom'], [t('col.type'), 'type'], [t('col.cible'), 'cible'], [t('col.resume'), null], [t('col.etat'), null], [t('col.dernier_vu'), 'vu']], f.tri, aller),
    h('tbody', null, lignes.length ? lignes : h('tr', null, h('td', { class: 'vide', colspan: '6' }, filtres ? t('ob.aucun_filtre') : t('ob.aucun'))))));
  const effacer = filtres ? h('a', { class: 'btn btn-sm btn-ghost', href: '#/objects' }, ic('x'), t('commun.effacer_filtres')) : null;
  const page = h('div', { class: 'page' }, entete(t('nav.inventaire'), t('ob.sous', { n: nf(liste.total) }), [h('a', { class: 'btn', href: ancre('export', { type: f.type }) }, ic('export'), t('nav.export'))]),
    h('section', { class: 'card' }, h('div', { class: 'card-body barre-filtres' }, h('div', { class: 'filtres' }, rech.el, sType, sCible, seg, effacer)),
      h('div', { class: 'card-body flush' }, table),
      liste.total > PAGE ? h('div', { class: 'card-body' }, pagination(liste.total, f.page, aller)) : null));
  return { node: page };
}

async function ecranObjet(params, signal) {
  const id = Number(params.get('id'));
  if (!Number.isInteger(id) || id < 1) throw new Error(t('ob.introuvable'));
  const [o] = await Promise.all([api('/api/v1/objects/' + id, { signal }), types()]);
  const ONGLETS = ['attributs', 'liens', 'historique', 'voisinage'];
  const actif = ONGLETS.includes(params.get('onglet')) ? params.get('onglet') : 'attributs';
  const nLiens = o.sortants.length + o.entrants.length;
  let vis = null;
  const ob = onglets('ob', [['attributs', t('ob.o_attributs'), 'layers', Object.keys(o.attributs).length], ['liens', t('ob.o_liens'), 'link', nLiens],
    ['historique', t('ob.o_historique'), 'history', o.changements.length], ['voisinage', t('ob.o_voisinage'), 'carte']], actif,
  x => { remplacerAncre(ancre('object', { id, onglet: x === 'attributs' ? '' : x })); if (x === 'voisinage' && vis) vis.charger(); });

  // attributs (inventaire, historisés) et mesures (valeurs qui bougent, non historisées)
  const cles = Object.keys(o.attributs).sort((a, b) => libAttribut(a).localeCompare(libAttribut(b)));
  const filtre = champRecherche('ob-f', '', t('ob.filtre_attributs'), () => {});
  const dlA = h('dl', { class: 'champs champs-attr' });
  const dessiner = () => {
    const qf = filtre.input.value.trim().toLowerCase();
    const l = cles.filter(k => !qf || k.toLowerCase().includes(qf) || libAttribut(k).toLowerCase().includes(qf) || texteValeur(o.attributs[k]).toLowerCase().includes(qf));
    put(dlA, l.length ? l.map(k => [h('dt', { title: k }, libAttribut(k)), h('dd', null, rendreValeur(k, o.attributs[k]))]) : h('dd', { class: 'faible' }, t('ob.aucun_attribut')));
  };
  filtre.input.addEventListener('input', dessiner); dessiner();
  const clesM = Object.keys(o.mesures);
  ajouter(ob.panneaux.attributs, h('div', { class: 'grille grille-fiche' },
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, ic('layers'), h('h2', { class: 'card-title' }, t('ob.attributs')), h('div', { class: 'card-actions' }, filtre.el)),
      h('div', { class: 'card-body' }, h('p', { class: 'aide aide-haut' }, t('ob.attributs_aide')), dlA)),
    h('div', { class: 'pile' },
      carte(t('ob.mesures'), 'clock', [h('p', { class: 'aide aide-haut' }, t('ob.mesures_aide')), clesM.length ? h('dl', { class: 'champs' }, clesM.map(k => [h('dt', null, libAttribut(k)), h('dd', null, rendreValeur(k, o.mesures[k]))])) : vide(t('ob.aucune_mesure'))]),
      carte(t('ob.identite'), 'info', h('dl', { class: 'champs' },
        h('dt', null, t('ob.ref')), h('dd', null, h('code', { class: 'mono coupe' }, o.ref)),
        h('dt', null, t('col.cible')), h('dd', null, icPlateforme(o.plateforme), ' ', h('a', { href: ancre('objects', { cible: o.cible_id }) }, o.cible), h('div', { class: 'faible petit' }, libPlateforme(o.plateforme))),
        h('dt', null, t('ob.premier_vu')), h('dd', null, fmtDateHeure(o.premier_vu)),
        h('dt', null, t('col.dernier_vu')), h('dd', null, fmtDateHeure(o.dernier_vu), ' ', h('span', { class: 'faible' }, '(', relatif(o.dernier_vu), ')')),
        o.disparu_le ? [h('dt', null, t('ob.disparu_depuis')), h('dd', { class: 'warn-txt' }, fmtDateHeure(o.disparu_le))] : null)))));

  // liens
  const tableLiens = (liste, sens) => liste.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-liens' }, h('caption', { class: 'sr-only' }, t(sens === 'sortant' ? 'ob.liens_sortants' : 'ob.liens_entrants')),
    h('thead', null, h('tr', null, [t('col.relation'), t('col.objet'), t('col.origine'), t('col.detail')].map(x => h('th', { scope: 'col' }, x)))),
    h('tbody', null, liste.map(l => h('tr', { class: l.autre_present ? null : 'inactive' },
      h('td', { class: 'nowrap' }, h('span', { class: 'pill pill-lien' }, ic(sens === 'sortant' ? 'fleche' : 'fleche-g'), libLien(l.type))),
      h('td', { class: 'td-nom' }, lienObjet(l.autre_id, l.autre_nom, l.autre_type, l.autre_present), h('div', { class: 'faible petit' }, libObjet(l.autre_type))),
      h('td', null, pastilleOrigine(l.origine)),
      h('td', { class: 'td-res' }, detailLien(l))))))) : vide(t('ob.aucun_lien'), 'link');
  const cablable = CABLABLES.includes(o.type);
  const blocCables = cablable ? carte(t('ob.cables_declares'), 'cable', o.cables.length ? h('ul', { class: 'liste-evts' }, o.cables.map(c => {
    const autre = c.a_id === o.id ? c.b_id : c.a_id;
    const l = [...o.sortants, ...o.entrants].find(x => x.autre_id === autre);
    return h('li', null, ic('cable'), h('span', { class: 'evt-txt' }, l ? lienObjet(autre, l.autre_nom, l.autre_type) : h('a', { href: ancre('object', { id: autre }) }, t('ob.vers_port', { n: autre })), c.etiquette ? h('span', { class: 'puce mono' }, c.etiquette) : null,
      c.note ? h('div', { class: 'faible petit' }, c.note) : null), h('span', { class: 'faible petit' }, t('cab.declare_par', { a: c.auteur || '—', d: fmtDate(c.cree) })));
  })) : vide(t('ob.aucun_cable_declare'), 'cable'), { actions: estOperateur() ? bouton(t('cab.declarer'), { ico: 'plus', cls: 'btn-sm', onclick: () => dialogueCable({ id: o.id, nom: o.nom, type: o.type, cible: o.cible, ref: o.ref }) }) : null }) : null;
  ajouter(ob.panneaux.liens, carte(t('ob.liens_sortants'), 'fleche', tableLiens(o.sortants, 'sortant'), { flush: o.sortants.length > 0 }),
    carte(t('ob.liens_entrants'), 'fleche-g', tableLiens(o.entrants, 'entrant'), { flush: o.entrants.length > 0, cls: 'carte-suite' }), blocCables ? h('div', { class: 'carte-suite' }, blocCables) : null);

  // historique
  ajouter(ob.panneaux.historique, carte(t('ob.o_historique'), 'history', o.changements.length ? tableChangements(o.changements, { avecObjet: false }) : vide(t('ob.aucun_changement'), 'history'), { flush: o.changements.length > 0 }));

  // voisinage
  vis = visionneuse('voisinage', { objet: id, hauteur: 'sch-zone-fiche' });
  ajouter(ob.panneaux.voisinage, h('section', { class: 'card' }, h('div', { class: 'card-body' }, h('p', { class: 'aide aide-haut' }, t('ob.voisinage_aide')), vis.el)));

  const a = o.attributs;
  const ph = h('div', { class: 'ph ph-pile' }, h('a', { class: 'retour', href: ancre('objects', { type: o.type }) }, ic('chev-l'), t('ob.retour', { t: libObjet(o.type) })),
    h('div', { class: 'fiche-titre' }, h('span', { class: 'fiche-ico' }, ic(ICONE_OBJET[o.type] || 'autre')), h('h1', null, o.nom), pastillePresence(o)),
    h('div', { class: 'fiche-sous' }, h('b', null, libObjet(o.type)), ' · ', icPlateforme(o.plateforme), ' ', h('a', { href: ancre('objects', { cible: o.cible_id }) }, o.cible),
      a.modele ? [' · ', String(a.modele)] : null, a.serie ? [' · ', t('ob.r_serie', { s: a.serie })] : null, ' · ', t('ob.vu_le', { d: relatif(o.dernier_vu) })));
  return { node: h('div', { class: 'page' }, ph, ob.barre, ...Object.values(ob.panneaux)), titre: o.nom, monte: () => { if (actif === 'voisinage') vis.charger(); }, detruire: () => vis.detruire() };
}
function detailLien(l) {
  const a = l.attributs || {};
  const morceaux = [];
  if (Array.isArray(a.protocoles) && a.protocoles.length) morceaux.push(t('ob.vu_par_proto', { p: a.protocoles.join(', ').toUpperCase() }));
  if (l.type === 'cable' && Array.isArray(a.vu_par) && a.vu_par.length === 1) morceaux.push(t('ob.un_seul_cote'));
  if (a.etiquette) morceaux.push(t('ob.etiquette', { e: a.etiquette }));
  if (a.vlan !== undefined) morceaux.push(t('ob.r_vlan', { n: a.vlan }));
  for (const [k, v] of Object.entries(a)) if (!['protocoles', 'etiquette', 'vlan', 'vu_par', 'cable_id'].includes(k)) morceaux.push(`${libAttribut(k)} : ${texteValeur(v)}`);
  return morceaux.length ? morceaux.join(' · ') : h('span', { class: 'faible' }, '—');
}

/* ================================================================== 3. Recherche (#/search?q=) */
function extraitSurligne(txt) {
  // le serveur entoure chaque correspondance de [ ] : morceaux en nœuds texte, correspondances dans <mark>
  const el = h('span', { class: 'extrait' });
  const re = /\[([^\]]*)\]/g;
  let i = 0, m;
  const s0 = String(txt || '');
  while ((m = re.exec(s0))) {
    if (m.index > i) el.append(document.createTextNode(s0.slice(i, m.index)));
    el.append(h('mark', null, m[1]));
    i = m.index + m[0].length;
  }
  if (i < s0.length) el.append(document.createTextNode(s0.slice(i)));
  return el;
}
async function ecranRecherche(params, signal) {
  const q = (params.get('q') || '').trim();
  await types();
  const rech = champRecherche('rch-q', q, t('tb.recherche'), v => { location.hash = ancre('search', { q: v }); });
  const tb = $('#tb-q');
  if (tb && tb.value !== q) { tb.value = q; $('#tb-search').classList.toggle('rempli', !!q); }
  if (!q) {
    const page = h('div', { class: 'page' }, entete(t('rch.titre'), t('rch.sous_vide')));
    page.append(h('section', { class: 'card' }, h('div', { class: 'card-body' }, h('div', { class: 'filtres' }, rech.el)), h('div', { class: 'card-body' }, h('ul', { class: 'aide-recherche' },
      ['rch.a_nom', 'rch.a_ip', 'rch.a_mac', 'rch.a_serie'].map(k => h('li', null, ic('search'), t(k)))))));
    return { node: page, monte: () => rech.input.focus() };
  }
  const r = await api('/api/v1/search?' + new URLSearchParams({ q, limite: 200 }).toString(), { signal });
  const page = h('div', { class: 'page' }, entete(t('rch.titre'), t('rch.sous', { n: nf(r.elements.length), q })));
  const lignes = r.elements.map(o => ligneCliquable(ancre('object', { id: o.id }), [
    h('td', { class: 'td-nom' }, h('span', { class: 'nom-pastille' }, lienObjet(o.id, o.nom, o.type, o.present), o.present ? null : h('span', { class: 'pill pill-warn pill-sm' }, t('ob.disparu')))),
    h('td', { class: 'nowrap' }, libObjet(o.type)),
    h('td', { class: 'td-cible' }, icPlateforme(o.plateforme), ' ', o.cible),
    h('td', { class: 'td-extrait' }, extraitSurligne(o.extrait))], o.present ? '' : 'inactive'));
  const corps = lignes.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-recherche' }, h('caption', { class: 'sr-only' }, t('rch.titre')),
    h('thead', null, h('tr', null, [t('col.nom'), t('col.type'), t('col.cible'), t('rch.correspondance')].map(x => h('th', { scope: 'col' }, x)))), h('tbody', null, lignes)))
    : videGrand('search', t('rch.aucun_titre', { q }), t('rch.aucun_texte'));
  page.append(h('section', { class: 'card' }, h('div', { class: 'card-body' }, h('div', { class: 'filtres' }, rech.el, r.elements.length >= 200 ? h('span', { class: 'faible petit' }, t('rch.limite')) : null)),
    h('div', { class: 'card-body' + (lignes.length ? ' flush' : '') }, corps)));
  return { node: page, titre: t('rch.titre_q', { q }) };
}

/* ================================================================== 4. Schémas (#/diagrams?vue=) */
async function ecranSchemas(params) {
  const actif = VUES.includes(params.get('vue')) ? params.get('vue') : 'reseau';
  const vis = {};
  const ob = onglets('sch', VUES.map(v => [v, t('sch.v_' + v), ICONE_VUE[v]]), actif, v => {
    remplacerAncre(ancre('diagrams', { vue: v === 'reseau' ? '' : v }));
    if (!vis[v]) { vis[v] = visionneuse(v); ajouter(ob.panneaux[v], h('p', { class: 'aide aide-haut' }, t('sch.d_' + v)), vis[v].el); vis[v].charger(); }
  });
  vis[actif] = visionneuse(actif);
  ajouter(ob.panneaux[actif], h('p', { class: 'aide aide-haut' }, t('sch.d_' + actif)), vis[actif].el);
  const page = h('div', { class: 'page page-schemas' }, entete(t('nav.schemas'), t('sch.sous')), ob.barre, h('section', { class: 'card' }, h('div', { class: 'card-body' }, Object.values(ob.panneaux))));
  return { node: page, monte: () => vis[actif].charger(), detruire: () => Object.values(vis).forEach(v => v.detruire()) };
}

/* ================================================================== 5. Changements (#/changes), collectes (#/collections, #/collection?id=) */
async function ecranChangements(params, signal) {
  const brut = params.get('periode');
  const f = { nature: params.get('nature') || '', type: params.get('type') || '', cible: params.get('cible') || '', periode: brut === null ? '30' : brut === 'tout' ? '' : (PERIODES.includes(brut) ? brut : '30'), page: Math.max(0, Number(params.get('page') || 0) || 0) };
  const q = new URLSearchParams({ limite: PAGE, debut: f.page * PAGE });
  if (f.nature && NATURES.includes(f.nature)) q.set('nature', f.nature);
  if (f.type) q.set('type', f.type);
  if (f.cible) q.set('cible', f.cible);
  if (f.periode) q.set('depuis', String(Math.floor(maintenantS() - Number(f.periode) * 86400)));
  const [r, cibles, ty] = await Promise.all([api('/api/v1/changes?' + q.toString(), { signal }), api('/api/v1/targets', { signal }), types()]);
  const etatAncre = chg => { const n = Object.assign({}, f, { page: '' }, chg); n.periode = n.periode === '30' ? '' : (n.periode === '' ? 'tout' : n.periode); return n; };
  const aller = chg => { location.hash = ancre('changes', etatAncre(chg)); };
  const sNat = choix([['', t('chg.toutes_natures')], ...NATURES.map(n => [n, libNature(n)])], f.nature, { 'aria-label': t('col.nature') });
  sNat.addEventListener('change', () => aller({ nature: sNat.value }));
  const sType = choix([['', t('ob.tous_types')], ...Object.keys(ty.objets || {}).sort((a, b) => ORDRE_OBJETS.indexOf(a) - ORDRE_OBJETS.indexOf(b)).map(x => [x, libObjet(x)])], f.type, { 'aria-label': t('col.type') });
  sType.addEventListener('change', () => aller({ type: sType.value }));
  const sCible = choix([['', t('ob.toutes_cibles')], ...cibles.map(c => [c.id, c.nom])], f.cible, { 'aria-label': t('col.cible') });
  sCible.addEventListener('change', () => aller({ cible: sCible.value }));
  const seg = segments(PERIODES.map(p => [p, t('chg.p_' + (p || 'tout'))]), f.periode, v => ancre('changes', etatAncre({ periode: v })), t('chg.periode'));
  const filtres = f.nature || f.type || f.cible;
  const corps = r.elements.length ? tableChangements(r.elements) : videGrand('history', t('chg.aucun_titre'), filtres ? t('chg.aucun_filtre') : t('chg.aucun_texte'));
  const page = h('div', { class: 'page' }, entete(t('nav.changements'), t('chg.sous', { n: nf(r.total) })),
    h('section', { class: 'card' }, h('div', { class: 'card-body barre-filtres' }, h('div', { class: 'filtres' }, seg, sNat, sType, sCible,
      filtres ? h('a', { class: 'btn btn-sm btn-ghost', href: '#/changes' }, ic('x'), t('commun.effacer_filtres')) : null)),
    h('div', { class: 'card-body' + (r.elements.length ? ' flush' : '') }, corps),
    r.total > PAGE ? h('div', { class: 'card-body' }, pagination(r.total, f.page, aller)) : null));
  return { node: page };
}
function resumeTotaux(tx) {
  if (!tx || tx.objets === undefined) return '—';
  const p = [t('colt.r_objets', { n: nf(tx.objets || 0) })];
  const evol = [];
  if (tx.ajouts) evol.push(t('colt.r_ajouts', { n: nf(tx.ajouts) }));
  if (tx.modifications) evol.push(t('colt.r_modifs', { n: nf(tx.modifications) }));
  if (tx.disparitions) evol.push(t('colt.r_disparitions', { n: nf(tx.disparitions) }));
  if (tx.liens_ajoutes || tx.liens_retires) evol.push(t('colt.r_liens', { a: nf(tx.liens_ajoutes || 0), r: nf(tx.liens_retires || 0) }));
  return p.concat(evol.length ? evol : [t('colt.r_inchange')]).join(' · ');
}
async function ecranCollectes(params, signal) {
  const cible = params.get('cible') || '';
  const [liste, cibles] = await Promise.all([api('/api/v1/collections?' + new URLSearchParams(Object.assign({ limite: 300 }, cible ? { cible } : {})).toString(), { signal }), api('/api/v1/targets', { signal })]);
  const sCible = choix([['', t('ob.toutes_cibles')], ...cibles.map(c => [c.id, c.nom])], cible, { 'aria-label': t('col.cible') });
  sCible.addEventListener('change', () => { location.hash = ancre('collections', { cible: sCible.value }); });
  const lignes = liste.map(x => ligneCliquable(ancre('collection', { id: x.id }), [
    h('td', { class: 'nowrap' }, h('a', { href: ancre('collection', { id: x.id }) }, fmtDateHeure(x.debut)), h('div', { class: 'faible petit' }, relatif(x.debut))),
    h('td', { class: 'td-nom' }, x.cible || h('span', { class: 'faible' }, t('colt.cible_supprimee'))),
    h('td', null, libDeclencheur(x.declencheur), x.auteur ? h('div', { class: 'faible petit' }, x.auteur) : null),
    h('td', null, pastilleCollecte(x)),
    h('td', { class: 'nowrap num' }, libDuree(x.debut, x.fin)),
    h('td', { class: 'td-res' }, x.etat === 'erreur' ? h('span', { class: 'danger-txt', title: x.erreur || '' }, libErreur(x.erreur_cle)) : resumeTotaux(x.totaux),
      (x.avertissements || []).length ? h('div', { class: 'warn-txt petit' }, ic('alert'), ' ', t('colt.avertissements', { n: nf(x.avertissements.length) })) : null)]));
  const corps = lignes.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-collectes' }, h('caption', { class: 'sr-only' }, t('nav.collectes')),
    h('thead', null, h('tr', null, [t('col.debut'), t('col.cible'), t('col.declencheur'), t('col.etat')].map(x => h('th', { scope: 'col' }, x)), h('th', { scope: 'col', class: 'num' }, t('col.duree')), h('th', { scope: 'col' }, t('col.resultat')))),
    h('tbody', null, lignes))) : videGrand('collecte', t('colt.aucune_titre'), t('colt.aucune_texte'));
  return { node: h('div', { class: 'page' }, entete(t('nav.collectes'), t('colt.sous', { n: nf(liste.length) })),
    h('section', { class: 'card' }, h('div', { class: 'card-body barre-filtres' }, h('div', { class: 'filtres' }, sCible)), h('div', { class: 'card-body' + (lignes.length ? ' flush' : '') }, corps))) };
}
async function ecranCollecte(params, signal) {
  const id = Number(params.get('id'));
  if (!Number.isInteger(id) || id < 1) throw new Error(t('colt.introuvable'));
  const [x] = await Promise.all([api('/api/v1/collections/' + id, { signal }), types()]);
  const tx = x.totaux || {};
  const tuile = (lib, n, cls = '') => h('div', { class: 'kpi ' + cls }, h('div', { class: 'top' }, lib), h('div', { class: 'big' }, nf(n || 0)));
  const ph = h('div', { class: 'ph ph-pile' }, h('a', { class: 'retour', href: ancre('collections', { cible: x.cible_id }) }, ic('chev-l'), t('colt.retour')),
    h('div', { class: 'fiche-titre' }, h('h1', null, t('colt.titre_de', { c: x.cible || '—' })), pastilleCollecte(x)),
    h('div', { class: 'fiche-sous' }, fmtDateHeure(x.debut), ' · ', libDeclencheur(x.declencheur), x.auteur ? [' · ', x.auteur] : null, ' · ', t('colt.duree', { d: libDuree(x.debut, x.fin) })));
  const blocs = [];
  if (x.etat === 'erreur') blocs.push(h('div', { class: 'note note-danger note-bandeau' }, ic('alert'), h('span', null, h('b', null, libErreur(x.erreur_cle)), x.erreur ? h('div', { class: 'petit mono coupe' }, x.erreur) : null)));
  if (x.etat === 'ok') blocs.push(h('div', { class: 'kpi-row kpi-collecte' }, tuile(t('colt.k_objets'), tx.objets), tuile(t('colt.k_ajouts'), tx.ajouts, 'kpi-ajout'), tuile(t('colt.k_modifs'), tx.modifications, 'kpi-modif'),
    tuile(t('colt.k_disparitions'), tx.disparitions, 'kpi-disp'), tuile(t('colt.k_liens'), (tx.liens_ajoutes || 0) + (tx.liens_retires || 0))));
  if ((x.avertissements || []).length) blocs.push(carte(t('colt.avert_titre'), 'alert', h('ul', { class: 'liste-simple' }, x.avertissements.map(a => h('li', null, a)))));
  blocs.push(carte(t('colt.changements'), 'history', x.changements.length ? tableChangements(x.changements, { avecCible: false }) : vide(t(x.etat === 'ok' ? 'colt.aucun_chg' : 'colt.aucun_chg_erreur'), 'check'), { flush: x.changements.length > 0, cls: 'carte-suite' }));
  return { node: h('div', { class: 'page' }, ph, ...blocs), titre: t('colt.titre_de', { c: x.cible || '—' }) };
}

/* ================================================================== 6. Câblage (#/cables?onglet=) */
async function ecranCables(params, signal) {
  const actif = params.get('onglet') === 'declares' ? 'declares' : 'decouverts';
  // câbles découverts : /api/v1/links (liens « cable » présents, avec l'équipement de chaque extrémité) ;
  // câbles déclarés : /api/v1/cables
  const [liens, declares] = await Promise.all([api('/api/v1/links?type=cable&limite=5000', { signal }), api('/api/v1/cables', { signal }), types()]);
  const deduits = liens.elements.filter(l => l.origine !== 'manuel');
  const extremite = (l, c) => [lienObjet(l[c + '_id'], l[c + '_nom'], l[c + '_type'], l[c + '_present']),
    h('div', { class: 'faible petit' }, l[c + '_equipement_id'] ? h('a', { href: ancre('object', { id: l[c + '_equipement_id'] }) }, l[c + '_equipement']) : '—')];
  const tblDed = deduits.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-cables' }, h('caption', { class: 'sr-only' }, t('cab.decouverts')),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('cab.extremite_a')), h('th', { scope: 'col', class: 'td-fl' }, h('span', { class: 'sr-only' }, t('cab.relie'))), h('th', { scope: 'col' }, t('cab.extremite_b')), h('th', { scope: 'col' }, t('cab.preuve')))),
    h('tbody', null, deduits.map(l => {
      const a = l.attributs || {};
      return h('tr', null, h('td', { class: 'td-nom' }, extremite(l, 'a')), h('td', { class: 'td-fl', 'aria-hidden': 'true' }, ic('cable')), h('td', { class: 'td-nom' }, extremite(l, 'b')),
        h('td', null, h('span', { class: 'nom-pastille' }, pastilleOrigine(l.origine), Array.isArray(a.protocoles) && a.protocoles.length ? h('span', { class: 'puce mono' }, a.protocoles.join(' / ').toUpperCase()) : null)));
    })))) : videGrand('cable', t('cab.aucun_decouvert_titre'), t('cab.aucun_decouvert_texte'));
  const tblDecl = declares.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-cables' }, h('caption', { class: 'sr-only' }, t('cab.declares')),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('cab.extremite_a')), h('th', { scope: 'col', class: 'td-fl' }, h('span', { class: 'sr-only' }, t('cab.relie'))), h('th', { scope: 'col' }, t('cab.extremite_b')),
      h('th', { scope: 'col' }, t('cab.etiquette')), h('th', { scope: 'col' }, t('cab.declare')), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t('col.actions'))))),
    h('tbody', null, declares.map(c => h('tr', null,
      h('td', { class: 'td-nom' }, lienObjet(c.a_id, c.a_nom, null), c.a_equipement ? h('div', { class: 'faible petit' }, c.a_equipement) : null),
      h('td', { class: 'td-fl', 'aria-hidden': 'true' }, ic('cable')),
      h('td', { class: 'td-nom' }, lienObjet(c.b_id, c.b_nom, null), c.b_equipement ? h('div', { class: 'faible petit' }, c.b_equipement) : null),
      h('td', null, c.etiquette ? h('span', { class: 'puce mono' }, c.etiquette) : h('span', { class: 'faible' }, '—'), c.note ? h('div', { class: 'faible petit note-cable' }, c.note) : null),
      h('td', { class: 'nowrap' }, c.auteur || '—', h('div', { class: 'faible petit' }, fmtDate(c.cree))),
      h('td', { class: 'td-actions' }, estOperateur() ? h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-danger', title: t('cab.retirer'), 'aria-label': t('cab.retirer_de', { a: c.a_nom, b: c.b_nom }), onclick: () => retirerCable(c) }, ic('trash')) : null)))))) :
    videGrand('cable', t('cab.aucun_declare_titre'), t('cab.aucun_declare_texte'), estOperateur() ? bouton(t('cab.declarer'), { ico: 'plus', cls: 'btn-primary', onclick: () => dialogueCable() }) : null);
  const ob = onglets('cab', [['decouverts', t('cab.decouverts'), 'carte', deduits.length], ['declares', t('cab.declares'), 'edit', declares.length]], actif, x => remplacerAncre(ancre('cables', { onglet: x === 'decouverts' ? '' : x })));
  ajouter(ob.panneaux.decouverts, h('section', { class: 'card' }, h('div', { class: 'card-body' }, h('p', { class: 'aide aide-haut' }, t('cab.decouverts_aide'))), h('div', { class: 'card-body' + (deduits.length ? ' flush' : '') }, tblDed)));
  ajouter(ob.panneaux.declares, h('section', { class: 'card' }, h('div', { class: 'card-body' }, h('p', { class: 'aide aide-haut' }, t('cab.declares_aide'))), h('div', { class: 'card-body' + (declares.length ? ' flush' : '') }, tblDecl)));
  const actions = [h('a', { class: 'btn', href: ancre('diagrams', { vue: 'physique' }) }, ic('schema'), t('cab.voir_schema'))];
  if (estOperateur()) actions.push(bouton(t('cab.declarer'), { ico: 'plus', cls: 'btn-primary', onclick: () => dialogueCable() }));
  return { node: h('div', { class: 'page' }, entete(t('nav.cablage'), t('cab.sous', { d: nf(deduits.length), m: nf(declares.length) }), actions), ob.barre, ...Object.values(ob.panneaux)) };
}
async function retirerCable(c) {
  if (!await confirmer(t('cab.retirer_titre'), t('cab.retirer_texte', { a: c.a_nom, b: c.b_nom }), t('cab.retirer'))) return;
  try { await api('/api/v1/cables/' + c.id, { method: 'DELETE' }); toast(t('cab.retire', { a: c.a_nom, b: c.b_nom })); rafraichirCompteurs(); router(); }
  catch (e) { toast(e.message, true); }
}
/* choix d'un port (interface d'équipement ou port de switch) par recherche : nom, alias, adresse MAC ou IP */
function choixPort(lib, initial) {
  const etat = { port: initial || null, minuterie: null, seq: 0 };
  const idl = 'lp-' + Math.random().toString(36).slice(2, 8);
  const saisie = entree({ type: 'search', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': idl, 'aria-autocomplete': 'list', maxLength: 100 });
  const listeEl = h('ul', { class: 'liste-ports', role: 'listbox', id: idl, hidden: true, 'aria-label': lib });
  const choisi = h('div', { class: 'port-choisi', hidden: true });
  saisie.id = idl + '-q';
  saisie.setAttribute('aria-describedby', idl + '-aide');
  const zoneSaisie = h('div', { class: 'port-saisie' }, saisie, listeEl);
  const el = h('div', { class: 'choix-port' }, h('div', { class: 'champ' }, h('label', { for: saisie.id }, lib), zoneSaisie, h('div', { class: 'aide', id: idl + '-aide' }, t('cab.recherche_aide'))), choisi);
  function montrer() {
    const p = etat.port;
    choisi.hidden = !p; zoneSaisie.hidden = !!p;
    el.classList.toggle('a-choisi', !!p);
    if (p) put(choisi, icObjet(p.type), h('span', { class: 'pc-txt' }, h('b', null, p.nom), h('span', { class: 'faible petit' }, [libObjet(p.type), p.cible, p.ref && p.ref !== p.nom ? p.ref : null].filter(Boolean).join(' · '))),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => { etat.port = null; montrer(); saisie.focus(); } }, t('cab.changer')));
  }
  async function chercher() {
    const q = saisie.value.trim();
    const n = ++etat.seq;
    if (q.length < 2) { listeEl.hidden = true; saisie.setAttribute('aria-expanded', 'false'); return; }
    let res = [];
    try {
      const reqs = CABLABLES.map(ty => api('/api/v1/objects?' + new URLSearchParams({ type: ty, q, limite: 30 }).toString()).then(r => r.elements));
      reqs.push(api('/api/v1/search?' + new URLSearchParams({ q, limite: 60 }).toString()).then(r => r.elements.filter(o => CABLABLES.includes(o.type))));
      const vus = new Set();
      for (const l of await Promise.all(reqs)) for (const o of l) if (!vus.has(o.id) && o.present) { vus.add(o.id); res.push(o); }
    } catch (e) { res = []; }
    if (n !== etat.seq) return;
    put(listeEl, res.length ? res.slice(0, 40).map((o, i) => h('li', { role: 'option', id: `${idl}-${i}`, tabIndex: -1, class: 'lp-opt', dataset: { i: String(i) } },
      icObjet(o.type), h('span', { class: 'pc-txt' }, h('b', null, o.nom), h('span', { class: 'faible petit' }, [libObjet(o.type), o.equipement || o.cible, (o.attributs || {}).alias].filter(Boolean).join(' · ')))))
      : h('li', { class: 'lp-vide' }, t('cab.aucun_port')));
    listeEl._res = res;
    listeEl.hidden = false; saisie.setAttribute('aria-expanded', 'true');
  }
  function prendre(i) {
    const o = (listeEl._res || [])[i];
    if (!o) return;
    etat.port = { id: o.id, nom: o.nom, type: o.type, cible: o.cible, ref: o.ref };
    listeEl.hidden = true; saisie.setAttribute('aria-expanded', 'false'); saisie.value = '';
    montrer();
  }
  saisie.addEventListener('input', () => { clearTimeout(etat.minuterie); etat.minuterie = setTimeout(chercher, 250); });
  saisie.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown' && !listeEl.hidden) { ev.preventDefault(); const p = $('.lp-opt', listeEl); if (p) p.focus(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); if (!listeEl.hidden && (listeEl._res || []).length === 1) prendre(0); }
  });
  listeEl.addEventListener('click', ev => { const li = ev.target.closest('.lp-opt'); if (li) prendre(Number(li.dataset.i)); });
  listeEl.addEventListener('keydown', ev => {
    const li = ev.target.closest('.lp-opt');
    if (!li) return;
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); prendre(Number(li.dataset.i)); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); (li.nextElementSibling || li).focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (li.previousElementSibling) li.previousElementSibling.focus(); else saisie.focus(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); listeEl.hidden = true; saisie.focus(); }
  });
  montrer();
  return { el, valeur: () => etat.port, focus: () => (etat.port ? null : saisie.focus()) };
}
function dialogueCable(depuis = null) {
  const dl = fenetre(t('cab.declarer_titre'), { large: true });
  const err = erreurForm();
  const a = choixPort(t('cab.port_a'), depuis), b = choixPort(t('cab.port_b'), null);
  const iEtiq = entree({ maxLength: 80 });
  const iNote = h('textarea', { class: 'input', rows: 2, maxLength: 500 });
  const bt = h('button', { class: 'btn btn-primary', type: 'submit' }, ic('check'), t('cab.enregistrer'));
  const form = h('form', { class: 'form-pile', novalidate: true },
    h('p', { class: 'wiz-lead' }, t('cab.declarer_lead')),
    h('div', { class: 'form-2 ports-ab' }, a.el, b.el),
    h('div', { class: 'form-2' }, champ(t('cab.etiquette'), iEtiq, t('cab.etiquette_aide')), champ(t('cab.note'), iNote, t('cab.note_aide'))),
    h('div', { class: 'note' }, ic('lock'), h('span', null, t('cab.lecture_seule'))),
    err, h('div', { class: 'btn-ligne' }, bouton(t('commun.annuler'), { cls: 'btn-ghost', onclick: () => dl.fermer() }), bt));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const pa = a.valeur(), pb = b.valeur();
    if (!pa || !pb) { err.textContent = t('cab.err_ports'); return; }
    if (pa.id === pb.id) { err.textContent = t('cab.err_meme'); return; }
    envoyer(bt, err, async () => {
      const r = await api('/api/v1/cables', { method: 'POST', body: { a_id: pa.id, b_id: pb.id, etiquette: iEtiq.value.trim(), note: iNote.value.trim() } });
      dl.fermer(); toast(t('cab.cree', { a: r.a_nom, b: r.b_nom })); rafraichirCompteurs(); router();
    });
  });
  put(dl.el, form);
  setTimeout(() => (depuis ? b.focus() : a.focus()), 40);
}

/* ================================================================== 7. Cibles (#/targets) */
async function ecranCibles(params, signal) {
  const [cibles, ty] = await Promise.all([api('/api/v1/targets', { signal }), types()]);
  const actions = [h('a', { class: 'btn btn-ghost', href: '#/collections' }, ic('collecte'), t('nav.collectes'))];
  if (estOperateur() && cibles.some(c => c.type !== 'import' && c.actif)) actions.push(bouton(t('cible.collecter_tout'), { ico: 'play', onclick: ev => collecterTout(ev.currentTarget) }));
  if (estAdmin()) actions.push(bouton(t('cible.ajouter'), { ico: 'plus', cls: 'btn-primary', onclick: () => assistantCible(ty) }));
  const lignes = cibles.map(c => h('tr', { class: c.actif ? null : 'inactive' },
    h('td', null, pastilleCible(c), c.actif ? null : h('div', { class: 'faible petit' }, t('commun.inactif'))),
    h('td', { class: 'td-nom' }, icPlateforme(c.plateforme), ' ', h('b', null, c.nom), h('div', { class: 'faible petit' }, libPlateType(c)),
      c.type === 'import' ? null : h('div', { class: 'petit nowrap mono' }, c.hote + (c.port ? ':' + c.port : ''))),
    h('td', null, pastilleIdentite(c), c.type !== 'import' ? h('div', { class: 'faible petit' }, c.identifiants ? t('cible.ident_oui') : h('span', { class: 'warn-txt' }, t('cible.ident_non'))) : null),
    h('td', { class: 'num' }, c.nb_objets ? h('a', { href: ancre('objects', { cible: c.id }) }, nf(c.nb_objets)) : '0'),
    h('td', null, h('span', { class: 'nowrap' }, c.derniere_collecte ? relatif(c.derniere_collecte) : '—'),
      c.etat === 'erreur' ? h('div', { class: 'danger-txt petit erreur-cible', title: c.erreur || '' }, libErreur(c.erreur_cle)) : null),
    h('td', { class: 'td-actions' }, actionsCible(c, ty))));
  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl tbl-cibles' }, h('caption', { class: 'sr-only' }, t('nav.cibles')),
    h('thead', null, h('tr', null, [t('col.etat'), t('col.cible_adresse'), t('col.identite')].map(x => h('th', { scope: 'col' }, x)), h('th', { scope: 'col', class: 'num' }, t('col.objets')), h('th', { scope: 'col' }, t('col.derniere_collecte')), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t('col.actions'))))),
    h('tbody', null, lignes)));
  const corps = cibles.length ? table : videGrand('target', t('cible.vide_titre'), t('cible.vide_texte'),
    estAdmin() ? bouton(t('cible.ajouter'), { ico: 'plus', cls: 'btn-primary', onclick: () => assistantCible(ty) }) : null);
  const ko = cibles.filter(c => c.etat === 'erreur').length;
  const page = h('div', { class: 'page' }, entete(t('nav.cibles'), t('cible.sous', { n: nf(cibles.length), k: nf(ko) }), actions),
    h('div', { class: 'note note-bandeau' }, ic('eye'), h('span', null, h('b', null, t('cible.lecture_seule')), ' ', t('cible.lecture_seule_detail'))),
    h('section', { class: 'card' }, h('div', { class: 'card-body flush' }, corps)));
  return { node: page, monte: () => { if (params.get('ajout') === '1' && estAdmin()) { remplacerAncre('#/targets'); assistantCible(ty); } } };
}
function pastilleIdentite(c) {
  const o = c.options || {};
  if (c.type === 'snmp' && o.mac_ssh) {
    const ssh = c.cle_hote ? h('span', { class: 'pill pill-ok', title: t('cible.complement_ssh') + ' — ' + c.cle_hote }, ic('key'), t('cible.id_ssh_mac'))
      : h('span', { class: 'pill pill-warn', title: t('cible.complement_ssh') }, ic('alert'), t('cible.id_ssh_mac_aucune'));
    return h('span', { class: 'pills-identite' }, pastilleIdentite(Object.assign({}, c, { options: Object.assign({}, o, { mac_ssh: false }), cle_hote: null })), ssh);
  }
  if (c.type === 'import') return h('span', { class: 'pill' }, ic('file'), t('cible.id_fichier'));
  if (c.cle_hote) return h('span', { class: 'pill pill-ok', title: c.cle_hote }, ic('key'), t('cible.id_ssh'));
  if (c.moteur_snmp) return h('span', { class: 'pill pill-ok', title: groupes2(c.moteur_snmp) }, ic('key'), t('cible.id_snmp'));
  if ((c.options || {}).snmp_version === '2c') return h('span', { class: 'pill pill-warn' }, ic('alert'), t('cible.id_v2c'));
  if (c.verification === 'autorite') return h('span', { class: 'pill pill-ok' }, ic('lock'), t('cible.id_autorite'));
  if (c.empreinte) return h('span', { class: 'pill pill-ok', title: groupes2(c.empreinte) }, ic('lock'), t('cible.id_epingle'));
  return h('span', { class: 'pill pill-warn' }, ic('alert'), t('cible.id_aucune'));
}
function actionsCible(c, ty) {
  const z = h('div', { class: 'actions-ligne' });
  if (estOperateur() && c.type !== 'import') z.appendChild(h('button', { type: 'button', class: 'btn btn-sm', title: t('cible.collecter'), 'aria-label': t('cible.collecter_de', { c: c.nom }), onclick: ev => collecterCible(ev.currentTarget, c) }, ic('play')));
  if (estOperateur() && c.type === 'import') z.appendChild(h('button', { type: 'button', class: 'btn btn-sm', title: t('cible.importer'), 'aria-label': t('cible.importer_de', { c: c.nom }), onclick: () => dialogueImport(c, ty) }, ic('upload')));
  z.appendChild(h('a', { class: 'btn btn-sm btn-ghost', href: ancre('collections', { cible: c.id }), title: t('cible.historique'), 'aria-label': t('cible.historique_de', { c: c.nom }) }, ic('collecte')));
  if (estAdmin()) {
    z.appendChild(h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: t('commun.modifier'), 'aria-label': t('cible.modifier_de', { c: c.nom }), onclick: () => dialogueModifierCible(c, ty) }, ic('edit')));
    z.appendChild(h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-danger', title: t('commun.supprimer'), 'aria-label': t('cible.supprimer_de', { c: c.nom }), onclick: () => supprimerCible(c) }, ic('trash')));
  }
  return z;
}
function toastCollecte(nom, r) {
  if (r.etat === 'ok') toast(t('cible.collecte_ok', { c: nom, n: nf((r.totaux || {}).objets || 0), r: resumeTotaux(r.totaux) }));
  else toast(t('cible.collecte_ko', { c: nom, e: libErreur(r.erreur_cle) }), true);
}
async function collecterCible(btn, c) {
  btn.disabled = true;
  btn.classList.add('occupe');
  toast(t('cible.collecte_en_cours', { c: c.nom }));
  try { toastCollecte(c.nom, await api(`/api/v1/run/${c.id}`, { method: 'POST', body: {} })); rafraichirCompteurs(); router(); }
  catch (e) { toast(e.message, true); } finally { btn.disabled = false; btn.classList.remove('occupe'); }
}
async function supprimerCible(c) {
  if (!await confirmer(t('cible.suppr_titre', { c: c.nom }), t('cible.suppr_texte', { c: c.nom, n: nf(c.nb_objets) }), t('commun.supprimer'))) return;
  try { await api('/api/v1/targets/' + c.id, { method: 'DELETE' }); toast(t('cible.supprimee', { c: c.nom })); rafraichirCompteurs(); router(); }
  catch (e) { toast(e.message, true); }
}
/* import d'un fichier de collecte : 1. télécharger le script, 2. l'exécuter sur le système, 3. envoyer le fichier */
function dialogueImport(c, ty) {
  const dl = fenetre(t('imp.titre', { c: c.nom }), { large: true });
  const err = erreurForm();
  const fichier = h('input', { type: 'file', class: 'input input-fichier', accept: '.json,application/json' });
  // empreinte SHA-256 de chaque script, à comparer avant de le lancer
  const propres = (ty.collecteurs || []).filter(s_ => (c.plateforme === 'hyperv' ? /\.ps1$/ : ['linux', 'kvm'].includes(c.plateforme) ? /\.sh$/ : /./).test(s_.nom));
  const scripts = propres.length ? [h('ul', { class: 'scripts' }, propres.map(s_ => h('li', null, ic('terminal'),
    h('span', { class: 'sc-txt' }, h('span', { class: 'mono' }, s_.nom), h('span', { class: 'faible petit' }, t(/\.ps1$/.test(s_.nom) ? 'imp.script_ps1' : 'imp.script_sh')),
      s_.sha256 ? h('code', { class: 'mono sc-sha', title: 'SHA-256' }, 'SHA-256 ', s_.sha256) : null),
    h('span', { class: 'faible petit nowrap' }, octets(s_.taille)),
    bouton(t('commun.telecharger'), { ico: 'download', cls: 'btn-sm', onclick: ev => telecharger(ev.currentTarget, '/api/v1/collectors/' + encodeURIComponent(s_.nom), s_.nom) })))),
    h('p', { class: 'aide' }, t('imp.comparer_sha'))] : vide(t('imp.aucun_script'), 'info');
  const bt = h('button', { class: 'btn btn-primary', type: 'submit' }, ic('upload'), t('imp.envoyer'));
  const zone = h('div', { 'aria-live': 'polite' });
  const form = h('form', { class: 'form-pile', novalidate: true },
    h('ol', { class: 'etapes-import' },
      h('li', null, h('b', null, t('imp.e1')), h('p', { class: 'aide' }, t('imp.e1_aide')), scripts),
      h('li', null, h('b', null, t('imp.e2')), h('p', { class: 'aide' }, t('imp.e2_aide'))),
      h('li', null, h('b', null, t('imp.e3')), champ(t('imp.fichier'), fichier, t('imp.fichier_aide', { p: libPlateforme(c.plateforme) })))),
    h('div', { class: 'note' }, ic('lock'), h('span', null, t('imp.note'))),
    err, zone, h('div', { class: 'btn-ligne' }, bouton(t('commun.fermer'), { cls: 'btn-ghost', onclick: () => { dl.fermer(); router(); } }), bt));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const f = fichier.files[0];
    if (!f) { err.textContent = t('imp.err_fichier'); return; }
    if (f.size > 8 * 1024 * 1024) { err.textContent = t('imp.err_taille'); return; }
    envoyer(bt, err, async () => {
      const nomF = f.name.replace(/[^\x20-\x7e]/g, '_').slice(0, 120);
      const r = await api(`/api/v1/imports/${c.id}`, { method: 'POST', corpsBrut: await f.arrayBuffer(), headers: { 'X-Nom-Fichier': nomF } });
      const ok = r.etat === 'ok';
      put(zone, h('div', { class: 'resultat ' + (ok ? 'ok' : 'attention') }, ic(ok ? 'check' : 'alert'),
        h('span', null, h('b', null, ok ? t('imp.ok', { n: nf((r.totaux || {}).objets || 0) }) : libErreur(r.erreur_cle)), ' ', ok ? resumeTotaux(r.totaux) : '',
          ok ? h('div', null, h('a', { href: ancre('collection', { id: r.id }), onclick: () => dl.fermer() }, t('imp.voir_collecte'))) : null)));
      fichier.value = '';
      rafraichirCompteurs();
    });
  });
  put(dl.el, form);
}
/* relevé puis approbation de l'identité présentée (certificat TLS, clé d'hôte SSH, moteur SNMPv3) : aucun identifiant envoyé */
function blocApprobation(lire) {
  const zone = h('div', { class: 'approbation' });
  const etat = { identite: null };
  const caseOk = caseACocher('', false);
  const bt = bouton(t('cible.relever'), { ico: 'search', cls: 'btn-primary' });
  const res = h('div', { class: 'releve-res', 'aria-live': 'polite' });
  bt.addEventListener('click', async () => {
    etat.identite = null; caseOk.input.checked = false;
    put(res, chargement());
    bt.disabled = true;
    try {
      const f = await lire();
      etat.identite = f;
      const tr = f.transport;
      put(caseOk.el.lastChild, t('cible.approuver_' + tr));
      // coupure de ligne seulement entre deux octets
      const coupe = v => groupes2(v).split(':').flatMap((g, i) => (i ? [':', h('wbr'), g] : [g]));
      const valeur = tr === 'ssh' ? f.empreinte : tr === 'snmp' ? coupe(f.moteur) : coupe(f.empreinte);
      const brute = tr === 'ssh' ? f.empreinte : groupes2(tr === 'snmp' ? f.moteur : f.empreinte);
      const lignes = tr === 'ssh' ? [[t('cible.cle_type'), f.type || '—'], [t('cible.cle_bits'), f.bits ? nf(f.bits) : '—']]
        : tr === 'snmp' ? [[t('cible.snmp_version'), 'SNMPv3']]
          : [[t('cible.sujet'), f.sujet || '—'], [t('cible.noms'), (f.noms || []).join(', ') || '—'], [t('cible.emetteur'), (f.emetteur || '—') + (f.auto_signe ? ' — ' + t('cible.auto_signe') : '')],
            [t('cible.validite'), t('cible.du_au', { d1: fmtDate(f.debut), d2: fmtDate(f.fin) })], [t('cible.version_tls'), f.version_tls || '—']];
      put(res, h('div', { class: 'releve-carte' },
        h('div', { class: 'releve-emp' }, h('span', { class: 'lbl' }, t('cible.empreinte_' + tr)), h('code', { class: 'empreinte-grande' }, valeur),
          h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => copier(brute) }, ic('copy'), t('commun.copier'))),
        h('dl', { class: 'champs' }, lignes.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
        h('div', { class: 'note note-warn' }, ic('alert'), h('span', null, h('b', null, t('cible.approuver_avert')), ' ', t('cible.approuver_avert_' + tr))),
        caseOk.el));
    } catch (e) { put(res, h('div', { class: 'resultat ko', role: 'alert' }, ic('alert'), h('span', null, e.message))); }
    finally { bt.disabled = false; }
  });
  ajouter(zone, h('div', { class: 'btn-ligne btn-ligne-g' }, bt, h('span', { class: 'aide' }, t('cible.relever_aide'))), res);
  return {
    el: zone,
    approuvee: () => (etat.identite && caseOk.input.checked ? etat.identite : null),
    relevee: () => !!etat.identite,
    reinitialiser: () => { etat.identite = null; put(res); },
  };
}
/* options propres au type : version SNMP, MD5 / v2c acceptés, famille du switch, authentification Redfish, plafond de VM */
function champsOptions(typ, opts = {}) {
  const z = { el: h('div', { class: 'form-pile' }), lire: () => ({}), version: () => '3' };
  if (typ.transport === 'snmp') {
    const sV = choix([['3', t('cible.snmp_v3')], ['2c', t('cible.snmp_v2c')]], String(opts.snmp_version || '3'));
    const cMd5 = caseACocher(t('cible.md5_accepte'), !!opts.md5_accepte);
    const cV2 = caseACocher(t('cible.v2c_accepte'), !!opts.v2c_accepte);
    const zV2 = h('div', { class: 'note note-danger' }, ic('alert'), h('span', null, h('b', null, t('cible.v2c_avert')), ' ', t('cible.v2c_avert_detail'), h('div', { class: 'case-v2c' }, cV2.el)));
    const zMd5 = h('div', { class: 'champ' }, cMd5.el, h('div', { class: 'aide' }, t('cible.md5_aide')));
    const maj = () => { zV2.hidden = sV.value !== '2c'; zMd5.hidden = sV.value === '2c'; };
    sV.addEventListener('change', maj); maj();
    // complément SSH : table MAC des Cisco (un contexte SNMP par VLAN), clé d'hôte approuvée à l'étape suivante
    const cMac = caseACocher(t('cible.mac_ssh'), !!opts.mac_ssh, { class: 'opt-mac-ssh' });
    const iPs = entree({ type: 'number', min: 1, max: 65535, value: opts.port_ssh || '', class: 'input input-court' });
    const zPs = champ(t('cible.port_ssh'), iPs, t('cible.port_ssh_aide'));
    const zMac = h('div', { class: 'champ' }, cMac.el, h('div', { class: 'aide' }, t('cible.mac_ssh_aide')));
    const majMac = () => { zPs.hidden = !cMac.input.checked; };
    cMac.input.addEventListener('change', majMac); majMac();
    ajouter(z.el, champ(t('cible.snmp_version'), sV, t('cible.snmp_version_aide')), zMd5, zV2, zMac, zPs);
    // mac_ssh toujours envoyé (false compris) : la modification fusionne avec les options enregistrées ; port_ssh vide = absent
    const lireMac = () => (cMac.input.checked ? { mac_ssh: true, port_ssh: iPs.value === '' ? undefined : Number(iPs.value) } : { mac_ssh: false });
    z.lire = () => Object.assign(sV.value === '2c' ? { snmp_version: '2c', v2c_accepte: cV2.input.checked } : { snmp_version: '3', md5_accepte: cMd5.input.checked }, lireMac());
    z.valider = () => (!cMac.input.checked || iPs.value === '' || (Number.isInteger(Number(iPs.value)) && Number(iPs.value) >= 1 && Number(iPs.value) <= 65535) ? null : t('cible.err_port_ssh'));
    z.macSsh = () => cMac.input.checked;
    z.portSsh = () => (iPs.value === '' ? 22 : Number(iPs.value));
    z.caseMac = cMac.input; z.champPortSsh = iPs;
    z.version = () => sV.value;
    z.v2cAccepte = () => cV2.input.checked;
    z.selectVersion = sV;
    return z;
  }
  if (typ.id === 'ssh_switch') {
    const sF = choix([['', t('cible.famille_auto')], ['cisco_ios', t('cible.famille_ios')], ['dell_os10', t('cible.famille_os10')]], opts.famille || '');
    ajouter(z.el, champ(t('cible.famille'), sF, t('cible.famille_aide')));
    z.lire = () => (sF.value ? { famille: sF.value } : {});
    return z;
  }
  if (typ.id === 'winrm_hyperv') {
    // Kerberos : refusé par le serveur tant que python-gssapi est absent (image et appliance 0.0.2) ; proposé seulement
    // pour une cible déjà enregistrée ainsi, marqué indisponible
    const modesW = [['negotiate', t('cible.winrm_negotiate')], ['ntlm', t('cible.winrm_ntlm')]];
    if (opts.winrm_auth === 'kerberos') modesW.push(['kerberos', t('cible.winrm_kerberos_indispo')]);
    const sW = choix(modesW, opts.winrm_auth || 'negotiate');
    ajouter(z.el, champ(t('cible.winrm_auth'), sW, t('cible.winrm_auth_aide')),
      h('div', { class: 'note' }, ic('lock'), h('span', null, h('b', null, t('cible.winrm_https')), ' ', t('cible.winrm_https_detail'), ' ', h('code', { class: 'mono cmd-bloc' }, t('cible.winrm_https_cmd')))));
    z.lire = () => ({ winrm_auth: sW.value });
    return z;
  }
  if (typ.id === 'redfish') {
    const sA = choix([['session', t('cible.auth_session')], ['basic', t('cible.auth_basic')]], opts.auth || 'session');
    ajouter(z.el, champ(t('cible.auth_redfish'), sA, t('cible.auth_redfish_aide')));
    z.lire = () => ({ auth: sA.value });
    return z;
  }
  if (typ.id === 'vsphere' || typ.id === 'proxmox') {
    const iM = entree({ type: 'number', min: 0, max: 20000, value: opts.vm_max !== undefined && opts.vm_max !== null ? opts.vm_max : '', class: 'input input-court' });
    ajouter(z.el, champ(t('cible.vm_max'), iM, t('cible.vm_max_aide')));
    z.lire = () => (iM.value === '' ? {} : { vm_max: Number(iM.value) });
    z.valider = () => (iM.value === '' || (Number.isInteger(Number(iM.value)) && Number(iM.value) >= 0 && Number(iM.value) <= 20000) ? null : t('cible.err_vm_max'));
    return z;
  }
  return z;
}
/* identifiants selon le type : jeton (Proxmox) ou utilisateur + mot de passe ; clé SSH ; SNMPv3 (USM) ou communauté v2c */
function champsIdentifiants(typ, existe, versionSnmp = '3', macSsh = false) {
  const z = { el: h('div', { class: 'form-pile' }), lire: () => null, complet: () => true };
  const garde = existe ? t('cible.ident_garde') : null;
  const u = entree({ autocomplete: 'off', class: 'input' }), mdp = entree({ type: 'password', autocomplete: 'new-password' });
  if (typ.transport === 'snmp' && macSsh) {
    // SNMP + compte SSH de la table MAC : les identifiants se remplacent ensemble (un seul secret par cible)
    const snmp = champsIdentifiants(typ, existe, versionSnmp, false);
    const su = entree({ autocomplete: 'off', class: 'input' }), smdp = entree({ type: 'password', autocomplete: 'new-password' });
    const scle = h('textarea', { class: 'input mono', rows: 3, spellcheck: false }), sph = entree({ type: 'password', autocomplete: 'new-password' });
    ajouter(z.el, snmp.el, h('fieldset', { class: 'groupe' }, h('legend', null, t('cible.ident_ssh_mac')),
      h('p', { class: 'aide' }, t('cible.ident_ssh_mac_aide')),
      h('div', { class: 'form-2' }, champ(t('cible.utilisateur'), su, t('cible.utilisateur_ssh_aide')), champ(t('cible.mdp'), smdp, garde || t('cible.mdp_ssh_aide'))),
      h('div', { class: 'form-2' }, champ(t('cible.cle_privee'), scle, garde || t('cible.cle_privee_aide')), champ(t('cible.phrase'), sph, t('cible.phrase_aide')))),
      existe ? h('div', { class: 'note' }, ic('info'), h('span', null, t('cible.ident_bloc'))) : null);
    const sshSaisi = () => !!(su.value.trim() || smdp.value || scle.value.trim());
    const sshComplet = () => !!(su.value.trim() && (smdp.value || scle.value.trim()));
    z.lire = () => {
      const a = snmp.lire();
      if (!a && !sshSaisi()) return null;
      return Object.assign({}, a || {}, { ssh_utilisateur: su.value.trim() }, smdp.value ? { ssh_mot_de_passe: smdp.value } : {}, scle.value.trim() ? { ssh_cle_privee: scle.value.trim() + '\n' } : {}, sph.value ? { ssh_phrase: sph.value } : {});
    };
    z.complet = () => snmp.complet() && sshComplet();
    z.erreur = () => (!snmp.complet() ? (snmp.erreur ? snmp.erreur() : t('cible.err_ident')) : t('cible.err_ident_ssh_mac'));
    return z;
  }
  if (typ.transport === 'snmp') {
    if (versionSnmp === '2c') {
      const com = entree({ type: 'password', autocomplete: 'new-password', class: 'input mono' });
      ajouter(z.el, champ(t('cible.communaute'), com, garde || t('cible.communaute_aide')));
      z.lire = () => (com.value ? { communaute: com.value } : null);
      z.complet = () => !!com.value;
      z.erreur = () => t('cible.err_ident');
      return z;
    }
    const sAuth = choix(AUTH_SNMP.map(a => [a, a.toUpperCase() + (a === 'md5' ? ' — ' + t('cible.md5_deconseille') : a === 'sha' ? ' (SHA-1)' : '')]), 'sha256');
    const aMdp = entree({ type: 'password', autocomplete: 'new-password' });
    const sPriv = choix([['aes', t('cible.priv_aes')], ['aucun', t('cible.priv_aucun')]], 'aes');
    const pMdp = entree({ type: 'password', autocomplete: 'new-password' });
    const zP = champ(t('cible.priv_mdp'), pMdp, garde || t('cible.priv_mdp_aide'));
    const zSansPriv = h('div', { class: 'note note-warn', hidden: true }, ic('alert'), h('span', null, h('b', null, t('cible.priv_aucun_avert'))));
    sPriv.addEventListener('change', () => { zP.hidden = sPriv.value === 'aucun'; zSansPriv.hidden = sPriv.value !== 'aucun'; });
    ajouter(z.el, champ(t('cible.utilisateur_usm'), u, t('cible.utilisateur_usm_aide')),
      h('div', { class: 'form-2' }, champ(t('cible.auth_protocole'), sAuth, t('cible.auth_protocole_aide')), champ(t('cible.auth_mdp'), aMdp, garde || t('cible.auth_mdp_aide'))),
      h('div', { class: 'form-2' }, champ(t('cible.priv_protocole'), sPriv, t('cible.priv_protocole_aide')), zP), zSansPriv);
    z.lire = () => (u.value.trim() || aMdp.value ? Object.assign({ utilisateur: u.value.trim(), auth_protocole: sAuth.value, auth_mdp: aMdp.value, priv_protocole: sPriv.value }, sPriv.value === 'aes' && pMdp.value ? { priv_mdp: pMdp.value } : {}) : null);
    z.complet = () => !!(u.value.trim() && aMdp.value.length >= 8 && (sPriv.value === 'aucun' || pMdp.value.length >= 8));
    z.erreur = () => t('cible.err_ident_snmp');
    return z;
  }
  if (typ.transport === 'ssh') {
    const cle = h('textarea', { class: 'input mono', rows: 4, spellcheck: false }), phrase = entree({ type: 'password', autocomplete: 'new-password' });
    ajouter(z.el, h('div', { class: 'form-2' }, champ(t('cible.utilisateur'), u, t('cible.utilisateur_ssh_aide')), champ(t('cible.mdp'), mdp, garde || t('cible.mdp_ssh_aide'))),
      champ(t('cible.cle_privee'), cle, garde || t('cible.cle_privee_aide')), champ(t('cible.phrase'), phrase, t('cible.phrase_aide')));
    z.lire = () => (u.value.trim() || mdp.value || cle.value.trim() ? Object.assign({ utilisateur: u.value.trim() }, mdp.value ? { mot_de_passe: mdp.value } : {}, cle.value.trim() ? { cle_privee: cle.value.trim() + '\n' } : {}, phrase.value ? { phrase: phrase.value } : {}) : null);
    z.complet = () => !!(u.value.trim() && (mdp.value || cle.value.trim()));
    return z;
  }
  if (typ.id === 'proxmox') {
    const mode = choix([['jeton', t('cible.m_jeton')], ['mdp', t('cible.m_mdp')]], 'jeton');
    const jid = entree({ class: 'input mono' }), jet = entree({ type: 'password', autocomplete: 'new-password', class: 'input mono' });
    const zJ = h('div', { class: 'form-2' }, champ(t('cible.jeton_id'), jid, t('cible.jeton_id_aide')), champ(t('cible.jeton'), jet, garde || t('cible.jeton_aide')));
    const zM = h('div', { class: 'form-2', hidden: true }, champ(t('cible.utilisateur'), u, t('cible.utilisateur_aide_proxmox')), champ(t('cible.mdp'), mdp, garde || t('cible.mdp_aide')));
    mode.addEventListener('change', () => { zJ.hidden = mode.value !== 'jeton'; zM.hidden = mode.value === 'jeton'; });
    ajouter(z.el, champ(t('cible.m_auth'), mode), zJ, zM);
    z.lire = () => (mode.value === 'jeton' ? (jid.value.trim() || jet.value ? { jeton_id: jid.value.trim(), jeton: jet.value } : null) : (u.value.trim() || mdp.value ? { utilisateur: u.value.trim(), mot_de_passe: mdp.value } : null));
    z.complet = () => (mode.value === 'jeton' ? !!(jid.value.trim() && jet.value) : !!(u.value.trim() && mdp.value));
    return z;
  }
  ajouter(z.el, h('div', { class: 'form-2' }, champ(t('cible.utilisateur'), u, aCle('cible.utilisateur_aide_' + typ.id) ? t('cible.utilisateur_aide_' + typ.id) : t('cible.utilisateur_aide')), champ(t('cible.mdp'), mdp, garde || t('cible.mdp_aide'))));
  z.lire = () => (u.value.trim() || mdp.value ? { utilisateur: u.value.trim(), mot_de_passe: mdp.value } : null);
  z.complet = () => !!(u.value.trim() && mdp.value);
  return z;
}
/* ajout guidé : 1. type → 2. adresse et options → 3. identité (relever, approuver) → 4. identifiants et première
   collecte ; fichier importé : 1 → 2 (nom, plateforme) puis fenêtre d'import */
function assistantCible(ty) {
  const dl = fenetre(t('cible.ajout_titre'), { large: true });
  const etat = { etape: 0, typ: null, cible: null, options: {} };
  const corps = h('div', { class: 'assistant' });
  const frise = h('ol', { class: 'frise' });
  const zone = h('div', { class: 'assistant-zone' });
  ajouter(corps, frise, zone);
  put(dl.el, corps);
  const ETAPES = () => (etat.typ && etat.typ.id === 'import' ? ['cible.e_type', 'cible.e_import'] : ['cible.e_type', 'cible.e_adresse', 'cible.e_identite', 'cible.e_identifiants']);
  const dessinerFrise = () => put(frise, ETAPES().map((k, i) => h('li', { class: i === etat.etape ? 'cur' : i < etat.etape ? 'fait' : '', 'aria-current': i === etat.etape ? 'step' : null }, h('span', { class: 'n' }, i < etat.etape ? ic('check') : String(i + 1)), t(k))));
  const v2c = () => etat.typ && etat.typ.transport === 'snmp' && String((etat.cible || {}).options && etat.cible.options.snmp_version) === '2c';
  function etape1() {
    etat.etape = 0; dessinerFrise();
    const ORDRE = ['vsphere', 'proxmox', 'winrm_hyperv', 'xapi', 'ssh_linux', 'redfish', 'snmp', 'ssh_switch'];
    const rang = x => (ORDRE.indexOf(x.id) < 0 ? ORDRE.length + (x.id === 'import' ? 1 : 0) : ORDRE.indexOf(x.id));
    const cartes = [...ty.types].sort((a, b) => rang(a) - rang(b)).map(x => h('button', { type: 'button', class: 'svc' + (x.id === 'import' ? ' svc-import' : ''), onclick: () => { etat.typ = x; etat.cible = null; x.id === 'import' ? etapeImport() : etape2(); } },
      ic(x.id === 'import' ? 'upload' : ICONE_PLATEFORME[x.plateformes[0]] || 'autre'),
      h('span', { class: 'svc-txt' }, h('b', null, libType(x.id)), h('span', null, aCle('type.' + x.id + '_d') ? t('type.' + x.id + '_d') : x.plateformes.map(libPlateforme).join(', '))),
      x.port ? h('span', { class: 'svc-port mono' }, String(x.port)) : null,
      h('span', { class: 'pill svc-api ' + (x.transport === 'aucun' ? '' : 'pill-ok') }, t('cible.par_' + (['tls', 'ssh', 'snmp'].includes(x.transport) ? x.transport : 'fichier')))));
    put(zone, h('p', { class: 'wiz-lead' }, t('cible.type_lead')), h('div', { class: 'services' }, cartes), h('div', { class: 'btn-ligne' }, bouton(t('commun.annuler'), { cls: 'btn-ghost', onclick: () => dl.fermer() })));
    setTimeout(() => { const b = $('.svc', zone); if (b) b.focus(); }, 30);
  }
  function enTeteType() { return h('div', { class: 'svc-choisi' }, ic(etat.typ.id === 'import' ? 'upload' : ICONE_PLATEFORME[etat.typ.plateformes[0]] || 'autre'), h('b', null, libType(etat.typ.id)), h('span', { class: 'faible' }, aCle('type.' + etat.typ.id + '_d') ? t('type.' + etat.typ.id + '_d') : '')); }
  function etape2() {
    etat.etape = 1; dessinerFrise();
    const x = etat.typ;
    const err = erreurForm();
    const prec = etat.cible || {};
    const iHote = entree({ class: 'input mono', required: true, value: prec.hote || '' });
    const iPort = entree({ type: 'number', min: 1, max: 65535, value: prec.port || x.port || '' });
    const iNom = entree({ maxLength: 80, value: prec.nom || '' });
    const sPlat = choix(x.plateformes.map(p => [p, libPlateforme(p)]), prec.plateforme || x.plateformes[0]);
    const opts = champsOptions(x, prec.options || {});
    let nomTouche = !!prec.nom;
    iNom.addEventListener('input', () => { nomTouche = true; });
    iHote.addEventListener('input', () => { if (!nomTouche) iNom.value = iHote.value.trim(); });
    const suivant = bouton(t('commun.suivant'), { ico: 'chev-r', cls: 'btn-primary', type: 'submit' });
    const form = h('form', { class: 'form-pile', novalidate: true }, enTeteType(),
      h('div', { class: 'form-3' }, champ(t('cible.hote'), iHote, t('cible.hote_aide')), champ(t('cible.port'), iPort, t('cible.port_aide', { p: x.port || '—' })), champ(t('cible.nom'), iNom, t('cible.nom_aide'))),
      x.plateformes.length > 1 ? champ(t('col.plateforme'), sPlat) : null,
      opts.el.childNodes.length ? h('fieldset', { class: 'groupe' }, h('legend', null, t('cible.options')), opts.el) : null,
      err, h('div', { class: 'btn-ligne' }, bouton(t('commun.precedent'), { ico: 'chev-l', cls: 'btn-ghost', onclick: etape1 }), suivant));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const hote = iHote.value.trim(), port = iPort.value ? Number(iPort.value) : null;
      if (!/^[A-Za-z0-9:.[\]-]{1,253}$/.test(hote)) { err.textContent = t('cible.err_hote'); iHote.focus(); return; }
      if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) { err.textContent = t('cible.err_port'); iPort.focus(); return; }
      const ev2 = opts.valider ? opts.valider() : null;
      if (ev2) { err.textContent = ev2; return; }
      if (x.transport === 'snmp' && opts.version() === '2c' && !opts.v2cAccepte()) { err.textContent = t('cible.err_v2c'); return; }
      etat.cible = { nom: iNom.value.trim() || hote, type: x.id, plateforme: sPlat.value, hote, port, options: opts.lire() };
      etape3();
    });
    put(zone, form);
    setTimeout(() => iHote.focus(), 30);
  }
  function etape3() {
    etat.etape = 2; dessinerFrise();
    const x = etat.typ, c = etat.cible;
    const err = erreurForm();
    const tls = x.transport === 'tls';
    const suivant = bouton(t('commun.suivant'), { ico: 'chev-r', cls: 'btn-primary', type: 'submit' });
    const precedent = bouton(t('commun.precedent'), { ico: 'chev-l', cls: 'btn-ghost', onclick: etape2 });
    // cible SNMP avec la table MAC par SSH : clé d'hôte du port SSH relevée et approuvée en plus (« complement »: "ssh")
    const macSsh = x.transport === 'snmp' && !!(c.options || {}).mac_ssh;
    const apSsh = macSsh ? blocApprobation(() => api('/api/v1/targets/read-identity', { method: 'POST', body: Object.assign({}, c, { complement: 'ssh' }) })) : null;
    const zSsh = macSsh ? h('fieldset', { class: 'groupe groupe-identite' }, h('legend', null, t('cible.identite_ssh_titre', { p: (c.options || {}).port_ssh || 22 })),
      h('p', { class: 'aide' }, t('cible.identite_lead_ssh')), apSsh.el) : null;
    const prendreSsh = () => {
      if (!macSsh) return true;
      if (!apSsh.relevee()) { err.textContent = t('cible.err_relever_ssh'); return false; }
      const id = apSsh.approuvee();
      if (!id) { err.textContent = t('cible.err_approuver_ssh'); return false; }
      c.cle_hote = id.empreinte;
      return true;
    };
    if (v2c()) {
      const form = h('form', { class: 'form-pile', novalidate: true }, enTeteType(), h('div', { class: 'cible-resume mono' }, c.hote + (c.port ? ':' + c.port : '')),
        h('div', { class: 'note note-danger' }, ic('alert'), h('span', null, h('b', null, t('cible.v2c_sans_identite')), ' ', t('cible.v2c_sans_identite_detail'))),
        zSsh, err, h('div', { class: 'btn-ligne' }, precedent, suivant));
      form.addEventListener('submit', ev => { ev.preventDefault(); err.textContent = ''; delete c.empreinte; delete c.cle_hote; delete c.moteur_snmp; if (prendreSsh()) etape4(); });
      put(zone, form);
      return;
    }
    const sVerif = choix([['epingle', t('cible.v_epingle_long')], ['autorite', t('cible.v_autorite_long')]], 'epingle');
    const taPem = h('textarea', { class: 'input mono', rows: 4 });
    const zPem = champ(t('cible.autorites_pem'), taPem, t('cible.autorites_pem_aide'));
    const appro = blocApprobation(() => api('/api/v1/targets/read-identity', { method: 'POST', body: c }));
    const maj = () => { zPem.hidden = sVerif.value !== 'autorite'; appro.el.hidden = tls && sVerif.value !== 'epingle'; };
    sVerif.addEventListener('change', maj); maj();
    const form = h('form', { class: 'form-pile', novalidate: true }, enTeteType(),
      h('div', { class: 'cible-resume mono' }, c.hote + (c.port ? ':' + c.port : '')),
      h('p', { class: 'wiz-lead' }, t('cible.identite_lead_' + x.transport)),
      x.id === 'winrm_hyperv' ? h('div', { class: 'note note-cmd' }, ic('terminal'), h('span', null, t('cible.identite_winrm'), h('code', { class: 'mono cmd-bloc' }, t('cible.identite_winrm_cmd')), h('span', { class: 'aide' }, t('cible.identite_winrm_aide')))) : null,
      tls ? champ(t('cible.verification'), sVerif, t('cible.verification_aide')) : null, tls ? zPem : null,
      macSsh ? h('fieldset', { class: 'groupe groupe-identite' }, h('legend', null, t('cible.identite_snmp_titre')), appro.el) : appro.el, zSsh,
      err, h('div', { class: 'btn-ligne' }, precedent, suivant));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      err.textContent = '';
      delete c.empreinte; delete c.cle_hote; delete c.autorites_pem; delete c.moteur_snmp;
      if (tls && sVerif.value === 'autorite') {
        if (!taPem.value.includes('-----BEGIN CERTIFICATE-----')) { err.textContent = t('cible.err_pem'); taPem.focus(); return; }
        c.verification = 'autorite'; c.autorites_pem = taPem.value.trim();
      } else {
        if (!appro.relevee()) { err.textContent = t('cible.err_relever'); return; }
        const id = appro.approuvee();
        if (!id) { err.textContent = t('cible.err_approuver'); return; }
        if (tls) { c.verification = 'epingle'; c.empreinte = id.empreinte; } else if (x.transport === 'ssh') c.cle_hote = id.empreinte; else c.moteur_snmp = id.moteur;
      }
      if (prendreSsh()) etape4();
    });
    put(zone, form);
  }
  function etape4() {
    etat.etape = 3; dessinerFrise();
    const c = etat.cible;
    const err = erreurForm();
    const snmp = etat.typ.transport === 'snmp';
    const ids = champsIdentifiants(etat.typ, false, v2c() ? '2c' : '3', snmp && !!(c.options || {}).mac_ssh);
    const bt = bouton(t('cible.ajouter_collecter'), { ico: 'check', cls: 'btn-primary', type: 'submit' });
    const approuvee = (snmp ? null : c.cle_hote) || (c.moteur_snmp ? groupes2(c.moteur_snmp).slice(0, 23) + '…' : c.empreinte ? groupes2(c.empreinte).slice(0, 23) + '…' : null);
    const form = h('form', { class: 'form-pile', novalidate: true }, enTeteType(),
      v2c() ? h('div', { class: 'resultat attention' }, ic('alert'), h('span', null, h('b', null, t('cible.id_v2c')))) :
        h('div', { class: 'resultat ok' }, ic('lock'), h('span', null, h('b', null, t('cible.identite_approuvee')), ' ', approuvee ? mono(approuvee) : t('cible.id_autorite'))),
      snmp && c.cle_hote ? h('div', { class: 'resultat ok' }, ic('key'), h('span', null, h('b', null, t('cible.complement_ssh')), ' ', mono(c.cle_hote))) : null,
      h('p', { class: 'wiz-lead' }, t('cible.ident_lead')), ids.el,
      h('div', { class: 'note' }, ic('info'), h('span', null, t('cible.ident_note'))),
      err, h('div', { class: 'btn-ligne' }, bouton(t('commun.precedent'), { ico: 'chev-l', cls: 'btn-ghost', onclick: etape3 }), bt));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (!ids.complet()) { err.textContent = ids.erreur ? ids.erreur() : t('cible.err_ident'); return; }
      creer(Object.assign({}, c, { identifiants: ids.lire() }), bt, err, true);
    });
    put(zone, form);
    setTimeout(() => { const i = $('input, select', form); if (i) i.focus(); }, 30);
  }
  function etapeImport() {
    etat.etape = 1; dessinerFrise();
    const err = erreurForm();
    const iNom = entree({ maxLength: 80 });
    const sPlat = choix(PLATEFORMES.map(p => [p, libPlateforme(p)]), 'hyperv');
    const bt = bouton(t('cible.ajouter'), { ico: 'check', cls: 'btn-primary', type: 'submit' });
    const form = h('form', { class: 'form-pile', novalidate: true }, enTeteType(), h('p', { class: 'wiz-lead' }, t('cible.import_lead')),
      h('div', { class: 'form-2' }, champ(t('cible.nom'), iNom, t('cible.nom_import_aide')), champ(t('col.plateforme'), sPlat, t('cible.plateforme_import_aide'))),
      h('div', { class: 'note' }, ic('info'), h('span', null, t('cible.import_note'))),
      err, h('div', { class: 'btn-ligne' }, bouton(t('commun.precedent'), { ico: 'chev-l', cls: 'btn-ghost', onclick: etape1 }), bt));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      if (!iNom.value.trim()) { err.textContent = t('cible.err_nom'); iNom.focus(); return; }
      creer({ nom: iNom.value.trim(), type: 'import', plateforme: sPlat.value }, bt, err, false);
    });
    put(zone, form);
    setTimeout(() => iNom.focus(), 30);
  }
  async function creer(c, bt, err, collecter) {
    const cree = await envoyer(bt, err, () => api('/api/v1/targets', { method: 'POST', body: c }));
    if (!cree) return;
    if (!collecter) { dl.fermer(); toast(t('cible.creee', { c: cree.nom })); router(); dialogueImport(cree, ty); return; }
    put(zone, h('div', { class: 'dlg-pad' }, chargement(), h('p', { class: 'faible' }, t('cible.collecte_en_cours', { c: cree.nom }))));
    let r;
    try { r = await api(`/api/v1/run/${cree.id}`, { method: 'POST', body: {} }); } catch (e) { r = { etat: 'erreur', detail: e.message }; }
    const ok = r.etat === 'ok';
    put(zone, h('div', { class: 'form-pile' },
      h('div', { class: 'resultat ' + (ok ? 'ok' : 'attention') }, ic(ok ? 'check' : 'alert'), h('span', null, h('b', null, t('cible.creee', { c: cree.nom })), ' ',
        ok ? resumeTotaux(r.totaux) : t('cible.collecte_ko_court', { e: r.erreur_cle ? libErreur(r.erreur_cle) : r.detail }))),
      h('div', { class: 'btn-ligne' }, bouton(t('cible.autre'), { ico: 'plus', onclick: () => { etat.cible = null; etape1(); } }),
        ok ? h('a', { class: 'btn', href: ancre('objects', { cible: cree.id }), onclick: () => dl.fermer() }, ic('inventaire'), t('cible.voir_objets')) : null,
        bouton(t('commun.fermer'), { cls: 'btn-primary', onclick: () => { dl.fermer(); rafraichirCompteurs(); router(); } }))));
  }
  etape1();
}
function dialogueModifierCible(c, ty) {
  const dl = fenetre(t('cible.modif_titre', { c: c.nom }), { large: true });
  const err = erreurForm();
  const typ = ty.types.find(x => x.id === c.type) || { id: c.type, transport: c.cle_hote ? 'ssh' : 'tls', plateformes: [c.plateforme] };
  const reseau = c.type !== 'import';
  const iNom = entree({ value: c.nom, maxLength: 80 }), iHote = entree({ value: c.hote || '', class: 'input mono' }), iPort = entree({ type: 'number', min: 1, max: 65535, value: c.port || '' });
  const sPlat = choix((c.type === 'import' ? PLATEFORMES : typ.plateformes).map(p => [p, libPlateforme(p)]), c.plateforme);
  const cActif = caseACocher(t('cible.actif_lib'), c.actif);
  const opts = reseau ? champsOptions(typ, c.options || {}) : null;
  const vInit = String((c.options || {}).snmp_version || '3');
  const zIds = h('div');
  let ids = null;
  const dessinerIds = () => { ids = reseau ? champsIdentifiants(typ, c.identifiants, opts && opts.version ? opts.version() : '3', !!(opts && opts.macSsh && opts.macSsh())) : null; if (ids) put(zIds, ids.el); };
  dessinerIds();
  const lireBase = () => Object.assign({ nom: iNom.value.trim(), plateforme: sPlat.value, actif: cActif.input.checked }, reseau ? { options: Object.assign({}, c.options || {}, opts.lire()) } : {});
  const appro = reseau ? blocApprobation(() => api('/api/v1/targets/read-identity', { method: 'POST', body: Object.assign({ type: c.type, hote: iHote.value.trim(), port: Number(iPort.value) || null }, lireBase()) })) : null;
  const zIdent = reseau ? h('fieldset', { class: 'groupe', hidden: true }, h('legend', null, t('cible.nouvelle_identite')),
    h('div', { class: 'note note-danger' }, ic('alert'), h('b', null, t('cible.ident_effaces'))), appro.el) : null;
  const relire = caseACocher(t('cible.relire_identite'), false);
  // complément SSH d'une cible SNMP : clé d'hôte à (re)approuver si le complément est activé, l'adresse ou le port SSH changés
  const oInit = c.options || {};
  const apSsh = opts && opts.caseMac ? blocApprobation(() => api('/api/v1/targets/read-identity', { method: 'POST', body: Object.assign({ type: c.type, hote: iHote.value.trim(), port: Number(iPort.value) || null }, lireBase(), { complement: 'ssh' }) })) : null;
  const zIdentSsh = apSsh ? h('fieldset', { class: 'groupe', hidden: true }, h('legend', null, t('cible.nouvelle_identite_ssh')), h('p', { class: 'aide' }, t('cible.identite_lead_ssh')), apSsh.el) : null;
  const v2cMaintenant = () => typ.transport === 'snmp' && opts.version() === '2c';
  const hoteChange = () => iHote.value.trim() !== (c.hote || '') || String(Number(iPort.value) || '') !== String(c.port || '');
  const change = () => reseau && (hoteChange() || (typ.transport === 'snmp' && opts.version() !== vInit));
  const changeSsh = () => !!apSsh && opts.macSsh() && (!c.cle_hote || !oInit.mac_ssh || hoteChange() || relire.input.checked || (opts.lire().port_ssh ?? null) !== (oInit.port_ssh ?? null));
  const maj = () => {
    if (!reseau) return;
    const ch = (change() || relire.input.checked) && !v2cMaintenant();
    zIdent.hidden = !ch; if (ch) appro.reinitialiser();
    if (zIdentSsh) { const chS = changeSsh(); if (chS && zIdentSsh.hidden) apSsh.reinitialiser(); zIdentSsh.hidden = !chS; }
  };
  if (reseau) {
    iHote.addEventListener('change', maj); iPort.addEventListener('change', maj); relire.input.addEventListener('change', maj);
    if (opts.selectVersion) opts.selectVersion.addEventListener('change', () => { maj(); dessinerIds(); });
    if (opts.caseMac) { opts.caseMac.addEventListener('change', () => { maj(); dessinerIds(); }); opts.champPortSsh.addEventListener('change', maj); }
    maj();
  }
  const bt = h('button', { class: 'btn btn-primary', type: 'submit' }, ic('check'), t('commun.enregistrer'));
  const form = h('form', { class: 'form-pile', novalidate: true },
    h('div', { class: 'svc-choisi' }, ic(ICONE_PLATEFORME[c.plateforme] || 'autre'), h('b', null, libType(c.type)), pastilleIdentite(c)),
    h('div', { class: 'form-3' }, champ(t('cible.nom'), iNom), reseau ? champ(t('cible.hote'), iHote) : null, reseau ? champ(t('cible.port'), iPort) : null),
    h('div', { class: 'form-3' }, champ(t('col.plateforme'), sPlat), h('div', { class: 'champ champ-case' }, cActif.el)),
    reseau && opts.el.childNodes.length ? h('fieldset', { class: 'groupe' }, h('legend', null, t('cible.options')), opts.el) : null,
    reseau ? h('div', { class: 'note note-warn' }, ic('alert'), h('b', null, t('cible.modif_avert'))) : null,
    reseau && !(typ.transport === 'snmp' && vInit === '2c' && !oInit.mac_ssh) ? relire.el : null, zIdent, zIdentSsh,
    reseau ? h('fieldset', { class: 'groupe' }, h('legend', null, t('cible.e_identifiants')), h('p', { class: 'aide' }, c.identifiants ? t('cible.ident_garde_long') : h('span', { class: 'warn-txt' }, t('cible.ident_non'))), zIds) : null,
    err, h('div', { class: 'btn-ligne' }, bouton(t('commun.annuler'), { cls: 'btn-ghost', onclick: () => dl.fermer() }), bt));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const corps = lireBase();
    if (!corps.nom) { err.textContent = t('cible.err_nom'); iNom.focus(); return; }
    if (reseau) {
      corps.hote = iHote.value.trim(); corps.port = Number(iPort.value) || null;
      const ev2 = opts.valider ? opts.valider() : null;
      if (ev2) { err.textContent = ev2; return; }
      if (v2cMaintenant() && !opts.v2cAccepte()) { err.textContent = t('cible.err_v2c'); return; }
      if (!zIdent.hidden) {
        const id = appro.approuvee();
        if (!id) { err.textContent = appro.relevee() ? t('cible.err_approuver') : t('cible.err_relever'); return; }
        if (typ.transport === 'ssh') corps.cle_hote = id.empreinte;
        else if (typ.transport === 'snmp') corps.moteur_snmp = id.moteur;
        else { corps.empreinte = id.empreinte; corps.verification = 'epingle'; }
      }
      if (zIdentSsh && !zIdentSsh.hidden) {
        const id = apSsh.approuvee();
        if (!id) { err.textContent = apSsh.relevee() ? t('cible.err_approuver_ssh') : t('cible.err_relever_ssh'); return; }
        corps.cle_hote = id.empreinte;
      }
      const nouveaux = ids.lire();
      if (nouveaux) { if (!ids.complet()) { err.textContent = ids.erreur ? ids.erreur() : t('cible.err_ident'); return; } corps.identifiants = nouveaux; }
    }
    envoyer(bt, err, async () => {
      const r = await api('/api/v1/targets/' + c.id, { method: 'PUT', body: corps });
      toast(c.identifiants && !r.identifiants ? t('cible.modifiee_sans_ident', { c: r.nom }) : t('cible.modifiee', { c: r.nom }), c.identifiants && !r.identifiants);
      dl.fermer(); router();
    });
  });
  put(dl.el, form);
}

/* ================================================================== 8. Export (#/export) */
async function ecranExport(params) {
  const ty = await types();
  const typesConnus = Object.keys(ty.objets || {}).sort((a, b) => ORDRE_OBJETS.indexOf(a) - ORDRE_OBJETS.indexOf(b));
  const sType = choix([['', t('ob.tous_types')], ...typesConnus.map(x => [x, libObjet(x)])], params.get('type') || '');
  const nom = 'exp-format';
  const radio = (v, ico, titre, aide, coche) => h('label', { class: 'radio-carte' }, h('input', { type: 'radio', name: nom, value: v, checked: coche }), h('span', null, h('b', null, ic(ico), ' ', titre), h('span', { class: 'aide' }, aide)));
  const bt = bouton(t('exp.telecharger'), { ico: 'download', cls: 'btn-primary' });
  const form = h('div', { class: 'form-pile' },
    h('fieldset', { class: 'groupe' }, h('legend', null, t('exp.format')), h('div', { class: 'radios' }, radio('csv', 'file', t('exp.csv'), t('exp.csv_aide'), true), radio('json', 'export', t('exp.json'), t('exp.json_aide'), false))),
    champ(t('exp.type'), sType, t('exp.type_aide')),
    h('div', { class: 'note' }, ic('info'), h('span', null, t('exp.note'))),
    h('div', { class: 'btn-ligne btn-ligne-g' }, bt));
  bt.addEventListener('click', () => {
    const f = ($(`input[name="${nom}"]:checked`, form) || {}).value || 'csv';
    const q = new URLSearchParams({ format: f, langue: LANGUE });
    if (sType.value) q.set('type', sType.value);
    telecharger(bt, '/api/v1/export?' + q.toString(), `kartovia.${f}`);
  });
  return { node: h('div', { class: 'page' }, entete(t('nav.export'), t('exp.sous')), h('div', { class: 'grille grille-export' }, carte(t('exp.titre_carte'), 'export', form), carte(t('exp.contenu'), 'info', h('dl', { class: 'champs' },
    h('dt', null, t('exp.csv')), h('dd', null, t('exp.contenu_csv')), h('dt', null, t('exp.json')), h('dd', null, t('exp.contenu_json')))))) };
}

/* ================================================================== 9. Réglages (#/settings) */
const REGLAGES = [
  ['collecte', 'collecte', [['intervalle_collecte_h', 1, 720], ['delai_connexion_s', 2, 120]]],
  ['correlation', 'cable', [['macs_max_port', 1, 64]]],
  ['conservation', 'history', [['conservation_jours', 30, 3650], ['oubli_disparus_jours', 1, 3650], ['quota_cible_mio', 16, 1048576]]],
  ['alertes', 'alert', [['alerte_disparitions', 1, 100000], ['alerte_cible_muette_h', 1, 8760]]],
];
async function ecranReglages(params, signal) {
  const r = await api('/api/v1/settings', { signal });
  const err = erreurForm();
  const champs = {};
  const cartes = REGLAGES.map(([id, ico, liste]) => carte(t('reg.c_' + id), ico, h('div', { class: 'form-pile' }, liste.map(([k, a, b]) => {
    const i = entree({ type: 'number', min: a, max: b, value: r[k], class: 'input input-court' });
    champs[k] = [i, a, b];
    return champ(t('reg.' + k), i, t('reg.' + k + '_aide') + ' ' + t('reg.bornes', { a: nf(a), b: nf(b) }));
  }))));
  const bt = h('button', { class: 'btn btn-primary', type: 'submit' }, ic('check'), t('commun.enregistrer'));
  const form = h('form', { class: 'form-pile', novalidate: true }, h('div', { class: 'grille grille-reglages' }, cartes), err, h('div', { class: 'btn-ligne btn-ligne-g' }, bt));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const corps = {};
    for (const [k, [i, a, b]] of Object.entries(champs)) {
      const v = Number(i.value);
      if (i.value === '' || !Number.isInteger(v) || v < a || v > b) { err.textContent = t('reg.err_borne', { c: t('reg.' + k), a: nf(a), b: nf(b) }); i.setAttribute('aria-invalid', 'true'); i.focus(); return; }
      i.removeAttribute('aria-invalid');
      corps[k] = v;
    }
    envoyer(bt, err, async () => { await api('/api/v1/settings', { method: 'PUT', body: corps }); toast(t('reg.enregistres')); rafraichirCompteurs(); });
  });
  return { node: h('div', { class: 'page' }, entete(t('reg.titre'), t('reg.sous')), form) };
}

/* ================================================================== 10. Ports (#/ports, composant commun ports-view.js) */
async function ecranPorts() {
  if (!window.PORTS_DATA || !window.PortsView) throw new Error(t('ports.absent'));
  const zone = h('div', { class: 'card ports-vue' });
  const page = h('div', { class: 'page ports-page' }, entete(t('adm.ports')), zone);
  const theme = () => (document.documentElement.getAttribute('data-theme') === 'clair' ? 'light' : 'dark');
  let courant = theme();
  const rendre = () => window.PortsView.render(zone, window.PORTS_DATA, LANGUE === 'en' ? 'en' : 'fr', courant);
  const obs = new MutationObserver(() => { if (theme() !== courant) { courant = theme(); rendre(); } });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return { node: page, monte: rendre, detruire: () => obs.disconnect() };
}

/* ================================================================== démarrage */
function traduirePage() {
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-attr]').forEach(el => el.dataset.i18nAttr.split(/\s+/).forEach(p => { const [a, k] = p.split(':'); if (a && k) el.setAttribute(a, t(k)); }));
}
function majUtilisateur(moi) {
  K.moi = moi;
  MOI = moi;
  const nom = (moi && moi.utilisateur) || '?';
  $('#tb-nom').textContent = nom;
  $('#tb-role').textContent = moi ? libRole(moi.role) : '';
  $('#tb-avatar').textContent = nom.replace(/^.*\\/, '').replace(/@.*/, '').slice(0, 1).toUpperCase() || '?';
  $('#tb-user').title = t('tb.connecte', { u: nom });
  const adm = $('#nav-admin');
  adm.innerHTML = socleNavAdmin();                      // HTML du socle (libellés échappés par esc())
  adm.hidden = false;
  remplirMenuUtilisateur($('#menu-user'), moi);
}
function basculerMenu(ouvrir) {
  const menu = $('#menu-user'), bt = $('#tb-user');
  const ouvert = ouvrir === undefined ? menu.hidden : ouvrir;
  menu.hidden = !ouvert;
  bt.setAttribute('aria-expanded', String(ouvert));
  if (ouvert) { const p = $('[role="menuitem"]', menu); if (p) p.focus(); }
}
function fermerNavMobile() { document.body.classList.remove('nav-open'); $('#nav-scrim').hidden = true; }
let appliLancee = false, sessionExpiree = false, ancreRetour = '';
function entrerAppli(moi, a) {
  if (!moi) { afficherAcces(false, true); return; }
  sessionExpiree = false;
  majUtilisateur(moi);
  put($('#plein'));
  $('#plein').hidden = true;
  document.body.classList.remove('mode-plein');
  if (a && a !== '#' && a !== '#/' && location.hash !== a) history.replaceState(null, '', location.pathname + a);
  if (!appliLancee) {
    appliLancee = true;
    window.addEventListener('hashchange', () => { basculerMenu(false); router(); });
    setInterval(() => { if (!sessionExpiree && !document.hidden) rafraichirCompteurs(); }, 300000);
    setInterval(() => { if (!sessionExpiree && estAdmin()) chargerMaj(); }, 3600000);
  }
  if (estAdmin()) chargerMaj();
  api('/api/v1/health').then(s_ => { $('#tb-ver').textContent = 'v' + (s_.version || '?'); put($('#nav-foot'), t('nav.version', { v: s_.version || '?' })); }).catch(() => {});
  rafraichirCompteurs();
  router();
}
function sessionPerdue() {
  if (sessionExpiree || document.body.classList.contains('mode-plein')) return;
  sessionExpiree = true;
  ancreRetour = location.hash;
  if (K.vue && K.vue.detruire) K.vue.detruire();
  K.vue = null; K.seq++;
  basculerMenu(false);
  $$('.voile-dlg, .dlg').forEach(x => x.remove());
  afficherAcces(true);
}
async function afficherAcces(expiree = false, forcerConnexion = false) {
  document.body.classList.add('mode-plein');
  const plein = $('#plein');
  plein.hidden = false;
  let etat, statut = null;
  try {
    etat = await api('/api/v1/auth/methods', { publique: true });
    if (etat.needs_enrollment && !etat.connecte && !forcerConnexion) statut = await api('/api/v1/setup/status', { publique: true });
  } catch (e) {
    put(plein, h('div', { class: 'plein-erreur' }, blocErreur(e), bouton(t('commun.reessayer'), { ico: 'refresh', cls: 'btn-primary', onclick: () => afficherAcces(expiree) })));
    return;
  }
  const a = ancreRetour || location.hash;
  ancreRetour = '';
  if (etat.connecte) { entrerAppli(etat.connecte, a); return; }
  document.title = (statut ? t('wiz.titre_page') : t('cnx.titre')) + ' — kartovia';
  if (statut) ecranAssistant(plein, statut, { methodes: etat, surFin: (moi, vers) => entrerAppli(moi, vers || a) });
  else ecranConnexion(plein, etat, { ancre: a, expiree, surConnecte: moi => entrerAppli(moi, a) });
}
function demarrer() {
  traduirePage();
  const q = $('#tb-q');
  const indice = () => $('#tb-search').classList.toggle('rempli', !!q.value);
  q.addEventListener('input', indice);
  $('#tb-search').addEventListener('submit', ev => { ev.preventDefault(); const v = q.value.trim(); location.hash = ancre('search', { q: v }); });
  document.addEventListener('keydown', ev => {
    // « / » : aller à la recherche (hors champ de saisie)
    if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && !document.body.classList.contains('mode-plein')) { ev.preventDefault(); q.focus(); }
  });
  $('#nav-toggle').addEventListener('click', () => { const on = !document.body.classList.contains('nav-open'); document.body.classList.toggle('nav-open', on); $('#nav-scrim').hidden = !on; });
  $('#nav-scrim').addEventListener('click', fermerNavMobile);
  $('#nav-maj').addEventListener('click', () => { location.hash = '#/updates'; });
  $('#tb-user').addEventListener('click', ev => { ev.stopPropagation(); basculerMenu(); });
  $('#menu-user').addEventListener('click', ev => {
    ev.stopPropagation();
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    basculerMenu(false);
    if (b.dataset.act === 'deconnexion') deconnecterSocle();
    else if (b.dataset.act === 'compte') ouvrirMonCompte();
    else if (b.dataset.act === 'apropos') location.hash = '#/about';
  });
  document.addEventListener('click', () => { if (!$('#menu-user').hidden) basculerMenu(false); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#menu-user').hidden) { basculerMenu(false); $('#tb-user').focus(); } });
  const meta = () => { const m = document.querySelector('meta[name="color-scheme"]'); if (m) m.setAttribute('content', kyTheme.actuel() === 'clair' ? 'light' : 'dark'); };
  kyTheme.surChangement(meta); meta();
  const erreur = new URLSearchParams(location.search).get('erreur');
  if (erreur !== null) { ERREUR_RETOUR = erreur; history.replaceState(null, '', location.pathname + location.hash); }
  afficherAcces();
}

window.KARTOVIA = { sessionPerdue };
document.addEventListener('DOMContentLoaded', demarrer);
})();
