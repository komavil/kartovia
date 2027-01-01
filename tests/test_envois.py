# SPDX-License-Identifier: AGPL-3.0-or-later
"""Taille des envois : ksocle coupe tout corps au-delà de la limite commune ; les routes qui reçoivent un fichier sont
déclarées dans `socle.envois`. De vrais envois plus grands que cette limite passent, le reste rend 413."""
import importlib
import json
import os

import pytest

from test_api import client as _client, demo

MIO = 1 << 20


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("KARTOVIA_REAUTH_PASSERELLE", "1")          # preuve d'identité portée par la passerelle du test
    yield from _client.__wrapped__(tmp_path, monkeypatch)


def test_connexion_bornee(client):
    r = client.post("/api/v1/auth/login", content=b"x" * (3 * MIO), headers={"Accept-Language": "fr"})
    assert r.status_code == 413 and r.json()["key"] == "corps.trop_grand"


def test_sauvegarde_de_plus_de_1_mio_restauree(client, tmp_path, monkeypatch):
    """Sauvegarde de 4 Mio créée, téléchargée, renvoyée, appliquée, puis relue au démarrage suivant."""
    sv, donnees = client.main.socle.sauvegarde, client.main.DONNEES
    gros = os.urandom(4 * MIO)                                    # ne se compresse pas
    (donnees / "essai.bin").write_bytes(gros)
    phrase = "phrase-de-sauvegarde-2027"
    nom = client.post("/api/v1/appbackup/create", json={"passphrase": phrase}).json()["nom"]
    kbak = client.get(f"/api/v1/appbackup/files/{nom}").content
    assert len(kbak) > 4 * MIO
    (donnees / "essai.bin").write_bytes(b"change depuis")
    r = client.post("/api/v1/appbackup/restore/upload", content=kbak)
    assert r.status_code == 200 and r.json()["taille"] == len(kbak), r.text
    rid = r.json()["id"]
    assert client.post("/api/v1/appbackup/restore/preview", json={"id": rid, "passphrase": phrase}).status_code == 200
    monkeypatch.setattr(sv, "quitter", lambda *a: None)
    r = client.post("/api/v1/appbackup/restore/apply", json={"id": rid})
    assert r.status_code == 200, r.text
    importlib.reload(client.main)
    assert (donnees / "essai.bin").read_bytes() == gros


def test_script_de_collecte_de_plus_de_1_mio(client):
    for plateforme in ("hyperv", "kvm"):
        cid = client.post("/api/v1/targets", json={"nom": plateforme, "type": "import",
                                                   "plateforme": plateforme}).json()["id"]
        f = demo.fichier(plateforme, [demo.o("vm", f"v{i}", f"vm-{i}", {"notes": "x" * 3000}) for i in range(1000)], [])
        brut = json.dumps(f).encode()
        assert len(brut) > 2 * MIO                                # plus que le JSON ordinaire aussi
        r = client.post(f"/api/v1/imports/{cid}", content=brut)
        assert r.status_code == 200, r.text
        assert client.get("/api/v1/objects", params={"cible": cid}).json()["total"] == 1000


def test_script_de_collecte_trop_grand(client):
    cid = client.post("/api/v1/targets", json={"nom": "h", "type": "import", "plateforme": "hyperv"}).json()["id"]
    r = client.post(f"/api/v1/imports/{cid}", content=b" " * (client.main.importation.LIMITE_FICHIER + 1))
    assert r.status_code == 413 and r.json()["key"] == "import.trop_gros"
