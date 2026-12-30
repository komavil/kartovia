# SPDX-License-Identifier: AGPL-3.0-or-later
"""Base SQLite de kartovia (<données>/kartovia.sqlite, mode WAL) : cibles, collectes, objets inventoriés et leurs
liens, historique des changements (différences attribut par attribut), câbles déclarés à la main, index de recherche
plein texte (FTS5).

Les tables du socle d'administration (comptes, jetons, audit, réglages) sont dans <données>/socle.sqlite (ksocle).
Toutes les requêtes sont paramétrées ; les seuls fragments assemblés sont des noms de colonnes fixés par le code."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path

SCHEMA_VERSION = 1

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT);
CREATE TABLE IF NOT EXISTS cibles (
  id INTEGER PRIMARY KEY,
  nom TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,                 -- type de connecteur (vsphere, proxmox, xapi, redfish, ssh_linux, ssh_switch,
                                      -- snmp, import)
  plateforme TEXT NOT NULL,           -- vmware | proxmox | hyperv | xcpng | kvm | linux | bmc | reseau | stockage | autre
  hote TEXT,                          -- vide pour une cible « import » (inventaire envoyé en fichier)
  port INTEGER,
  verification TEXT NOT NULL DEFAULT 'epingle',  -- TLS : epingle | autorite
  empreinte TEXT,                     -- TLS : certificat approuvé (mode epingle)
  autorites_pem TEXT,
  cle_hote TEXT,                      -- SSH : empreinte SHA-256 de la clé d'hôte approuvée (« SHA256:… »)
  moteur_snmp TEXT,                   -- SNMP v3 : identifiant de moteur (engineID) approuvé, hexadécimal
  secret BLOB,                        -- identifiants chiffrés (coffre)
  options TEXT NOT NULL DEFAULT '{}',
  actif INTEGER NOT NULL DEFAULT 1,
  cree REAL NOT NULL,
  modifie REAL NOT NULL,
  derniere_collecte REAL,
  derniere_tentative REAL,            -- posée avant chaque collecte (une cible qui plante ne repasse pas en boucle)
  etat TEXT NOT NULL DEFAULT 'jamais', -- jamais | ok | erreur
  erreur_cle TEXT,
  erreur TEXT
);
CREATE TABLE IF NOT EXISTS collectes (
  id INTEGER PRIMARY KEY,
  cible_id INTEGER REFERENCES cibles(id) ON DELETE CASCADE,
  debut REAL NOT NULL,
  fin REAL,
  etat TEXT NOT NULL,                 -- en_cours | ok | erreur
  declencheur TEXT NOT NULL,          -- auto | manuel | import
  auteur TEXT NOT NULL DEFAULT '',
  totaux TEXT NOT NULL DEFAULT '{}',  -- {objets, liens, ajouts, modifications, disparitions, reapparitions…}
  avertissements TEXT NOT NULL DEFAULT '[]',
  erreur_cle TEXT,
  erreur TEXT
);
CREATE INDEX IF NOT EXISTS collectes_cible ON collectes(cible_id, id);
CREATE TABLE IF NOT EXISTS objets (
  id INTEGER PRIMARY KEY,
  cible_id INTEGER NOT NULL REFERENCES cibles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  ref TEXT NOT NULL,                  -- identifiant stable sur la cible
  nom TEXT NOT NULL,
  attributs TEXT NOT NULL DEFAULT '{}',
  mesures TEXT NOT NULL DEFAULT '{}',
  sceau TEXT NOT NULL DEFAULT '',     -- SHA-256 des attributs (détection rapide d'un changement)
  present INTEGER NOT NULL DEFAULT 1,
  premier_vu REAL NOT NULL,
  dernier_vu REAL NOT NULL,
  disparu_le REAL,
  UNIQUE (cible_id, type, ref)
);
CREATE INDEX IF NOT EXISTS objets_type ON objets(type, present);
CREATE TABLE IF NOT EXISTS liens (
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES objets(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  dest_id INTEGER NOT NULL REFERENCES objets(id) ON DELETE CASCADE,
  origine TEXT NOT NULL,              -- collecte | deduit | manuel
  cible_id INTEGER REFERENCES cibles(id) ON DELETE CASCADE,   -- cible qui l'a relevé (collecte) ; NULL sinon
  attributs TEXT NOT NULL DEFAULT '{}',
  present INTEGER NOT NULL DEFAULT 1,
  premier_vu REAL NOT NULL,
  dernier_vu REAL NOT NULL,
  UNIQUE (source_id, type, dest_id, origine)
);
CREATE INDEX IF NOT EXISTS liens_dest ON liens(dest_id, present);
CREATE INDEX IF NOT EXISTS liens_source ON liens(source_id, present);
CREATE TABLE IF NOT EXISTS changements (
  id INTEGER PRIMARY KEY,
  date REAL NOT NULL,
  collecte_id INTEGER REFERENCES collectes(id) ON DELETE SET NULL,
  cible_id INTEGER REFERENCES cibles(id) ON DELETE CASCADE,
  objet_id INTEGER REFERENCES objets(id) ON DELETE SET NULL,
  objet_type TEXT NOT NULL,
  objet_nom TEXT NOT NULL,
  nature TEXT NOT NULL,               -- ajout | modification | disparition | reapparition | lien_ajout | lien_retrait
  diff TEXT NOT NULL DEFAULT '{}',    -- modification : {clé: [avant, après]} ; ajout : {clé: [null, après]} ;
                                      -- lien : {type, autre, autre_type, origine}
  auteur TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS changements_date ON changements(date);
CREATE INDEX IF NOT EXISTS changements_objet ON changements(objet_id, id);
CREATE TABLE IF NOT EXISTS cables (
  id INTEGER PRIMARY KEY,
  a_id INTEGER NOT NULL REFERENCES objets(id) ON DELETE CASCADE,
  b_id INTEGER NOT NULL REFERENCES objets(id) ON DELETE CASCADE,
  etiquette TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  auteur TEXT NOT NULL,
  cree REAL NOT NULL,
  UNIQUE (a_id, b_id)
);
CREATE VIRTUAL TABLE IF NOT EXISTS recherche USING fts5(nom, type UNINDEXED, texte, tokenize='unicode61');
"""

_verrou = threading.RLock()


def chemin(donnees: Path) -> Path:
    return donnees / "kartovia.sqlite"


class Base:
    def __init__(self, fichier: Path):
        self.fichier = Path(fichier)
        self.fichier.parent.mkdir(parents=True, exist_ok=True)
        with self.connexion() as c:
            c.executescript(SCHEMA)
            c.execute("INSERT OR IGNORE INTO meta (cle, valeur) VALUES ('schema', ?)", (str(SCHEMA_VERSION),))
        try:
            os.chmod(self.fichier, 0o600)
        except OSError:
            pass

    @contextmanager
    def connexion(self):
        c = sqlite3.connect(self.fichier, timeout=30, isolation_level=None)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("PRAGMA busy_timeout=30000")
        try:
            yield c
        finally:
            c.close()

    @contextmanager
    def transaction(self):
        with _verrou, self.connexion() as c:
            c.execute("BEGIN IMMEDIATE")
            try:
                yield c
                c.execute("COMMIT")
            except BaseException:
                c.execute("ROLLBACK")
                raise

    def lire(self, sql: str, p=()) -> list[dict]:
        with self.connexion() as c:
            return [dict(r) for r in c.execute(sql, p).fetchall()]

    def un(self, sql: str, p=()) -> dict | None:
        r = self.lire(sql, p)
        return r[0] if r else None

    def ecrire(self, sql: str, p=()) -> int:
        with self.transaction() as c:
            cur = c.execute(sql, p)
            return cur.lastrowid if sql.lstrip().upper().startswith("INSERT") else cur.rowcount


def maintenant() -> float:
    return time.time()


def j(v) -> str:
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def dj(v, defaut=None):
    if v is None or v == "":
        return defaut
    try:
        return json.loads(v)
    except ValueError:
        return defaut
