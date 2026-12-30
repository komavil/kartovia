# SPDX-License-Identifier: AGPL-3.0-or-later
"""API des nouveautés 0.0.2 : cible Hyper-V par WinRM (identité TLS du port 5986 exigée, authentification
negotiate / ntlm / kerberos seulement), complément SSH d'une cible SNMP (table MAC des Cisco : clé d'hôte approuvée
exigée, relevée par read-identity « complement »: "ssh", redemandée quand le port SSH change, identifiants ssh_*
contrôlés et jamais renvoyés). Données dans tmp_path, serveurs jetables sur 127.0.0.1."""
import json

from outils import ServeurTLSBrut, empreinte, feuille
from outils_ssh import ServeurSSH
from test_api import client  # noqa: F401 - fixture partagée

E = "ab" * 32
CLE = "SHA256:" + "A" * 43
SNMP = {"nom": "sw-cisco", "type": "snmp", "plateforme": "reseau", "hote": "192.0.2.20",
        "moteur_snmp": "80001f8880aabbccdd"}


def test_cible_winrm_identite_tls_exigee(client):
    base = {"nom": "hv01", "type": "winrm_hyperv", "plateforme": "hyperv", "hote": "192.0.2.30"}
    assert client.post("/api/v1/targets", json=base).json()["key"] == "kl.identite_requise"
    r = client.post("/api/v1/targets", json=base | {"empreinte": E, "options": {"winrm_auth": "ntlm"},
                                                    "identifiants": {"utilisateur": "EX\\lecteur",
                                                                     "mot_de_passe": "Mdp-42-x"}})
    assert r.status_code == 200, r.text
    assert r.json()["empreinte"] == E and "Mdp-42-x" not in json.dumps(client.get("/api/v1/targets").json())
    for auth in ("basic", "credssp", "certificate"):
        r = client.post("/api/v1/targets", json=base | {"nom": f"hv-{auth}", "empreinte": E,
                                                        "options": {"winrm_auth": auth}})
        assert r.status_code == 400, auth
    assert client.post("/api/v1/targets", json=base | {"nom": "hv-x", "plateforme": "linux",
                                                       "empreinte": E}).status_code == 400


def test_kerberos_refuse_sans_gssapi(client, monkeypatch):
    """Revue 0.0.2 KL2-SYS-02 : Kerberos indisponible sur ce système = refusé à l'enregistrement."""
    from app.connecteurs import winrm_hyperv
    monkeypatch.setattr(winrm_hyperv, "kerberos_disponible", lambda: False)
    base = {"nom": "hv-krb", "type": "winrm_hyperv", "plateforme": "hyperv", "hote": "192.0.2.31", "empreinte": E}
    r = client.post("/api/v1/targets", json=base | {"options": {"winrm_auth": "kerberos"}})
    assert r.status_code == 400 and "Kerberos" in r.text
    assert client.post("/api/v1/targets", json=base | {"options": {"winrm_auth": "negotiate"}}).status_code == 200


def test_read_identity_winrm_port_5986_par_defaut(client):
    cert, k = feuille("hv01")
    with ServeurTLSBrut([cert], k) as s:
        r = client.post("/api/v1/targets/read-identity", json={"type": "winrm_hyperv", "plateforme": "hyperv",
                                                                "hote": "127.0.0.1", "port": s.port})
    assert r.status_code == 200 and r.json()["empreinte"] == empreinte(cert)
    assert client.main.TYPES["winrm_hyperv"].port_defaut == 5986


def test_snmp_mac_ssh_cle_hote_exigee(client, monkeypatch):
    journal = []
    monkeypatch.setattr(client.main, "audit_journal",
                        lambda req, action, objet="", detail=None, resultat="ok": journal.append((action, detail)))
    m = {"options": {"mac_ssh": True}}
    assert client.post("/api/v1/targets", json=SNMP | m).json()["key"] == "kl.identite_requise"
    r = client.post("/api/v1/targets", json=SNMP | m | {"cle_hote": CLE, "identifiants": {
        "utilisateur": "lecteur", "auth_mdp": "a" * 12, "priv_mdp": "p" * 12, "ssh_utilisateur": "audit",
        "ssh_mot_de_passe": "Ssh-42-x"}})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["cle_hote"] == CLE and c["moteur_snmp"] == "80001f8880aabbccdd"
    assert "Ssh-42-x" not in json.dumps(client.get(f"/api/v1/targets/{c['id']}").json())
    # port SSH changé sans redonner la clé : redemandée ; quand la clé change, seuls les ssh_* sont effacés (revue
    # 0.0.2 KL2-APP-01 : les identifiants SNMP restent liés au moteur SNMPv3 approuvé, inchangé)
    r = client.put(f"/api/v1/targets/{c['id']}", json={"options": {"mac_ssh": True, "port_ssh": 2222}})
    assert r.json()["key"] == "kl.identite_requise"
    r = client.put(f"/api/v1/targets/{c['id']}", json={"options": {"mac_ssh": True, "port_ssh": 2222},
                                                        "cle_hote": "SHA256:" + "B" * 43})
    assert r.status_code == 200 and r.json()["identifiants"] is True
    assert set(_secret(client, c["id"])) == {"utilisateur", "auth_mdp", "priv_mdp"}
    # ssh_* redonnés seuls : les identifiants SNMP sont gardés
    r = client.put(f"/api/v1/targets/{c['id']}", json={"identifiants": {"ssh_utilisateur": "audit",
                                                                         "ssh_mot_de_passe": "Ssh-43-y"}})
    assert r.status_code == 200
    assert set(_secret(client, c["id"])) == {"utilisateur", "auth_mdp", "priv_mdp", "ssh_utilisateur",
                                             "ssh_mot_de_passe"}
    # mac_ssh coupé : clé d'hôte et ssh_* effacés, SNMP gardé ; options changées au journal d'audit (KL2-APP-03)
    r = client.put(f"/api/v1/targets/{c['id']}", json={"options": {"mac_ssh": False}})
    assert r.status_code == 200 and r.json()["cle_hote"] is None
    assert set(_secret(client, c["id"])) == {"utilisateur", "auth_mdp", "priv_mdp"}
    assert journal[-1][0] == "target.update"
    assert journal[-1][1]["options_changees"] == {"mac_ssh": False, "port_ssh": None}
    # moteur SNMPv3 changé : tout est effacé
    r = client.put(f"/api/v1/targets/{c['id']}", json={"moteur_snmp": "80001f8880ccddeeff"})
    assert r.status_code == 200 and r.json()["identifiants"] is False
    # sans mac_ssh : pas de clé d'hôte gardée
    r = client.post("/api/v1/targets", json=SNMP | {"nom": "sw2", "cle_hote": CLE})
    assert r.status_code == 200 and r.json()["cle_hote"] is None


def _secret(client, cid):
    m = client.main
    return m.coffre.dechiffrer(m.base.un("SELECT secret FROM cibles WHERE id=?", (cid,))["secret"],
                               f"cibles:secret:{cid}")


def test_options_booleennes_typees_et_complement_snmp_seulement(client):
    """Revue 0.0.2 KL2-APP-02 / KL2-APP-04 : « false » en texte valait vrai (v2c, MD5 acceptés) ; mac_ssh, port_ssh et
    ssh_* refusés hors cible SNMP."""
    for k in ("v2c_accepte", "md5_accepte", "mac_ssh"):
        for x in ("false", "0", 1):
            r = client.post("/api/v1/targets", json=SNMP | {"nom": f"sw-{k}-{x}", "options": {k: x}})
            assert r.status_code == 400 and k in r.text, (k, x)
    vs = {"nom": "vc", "type": "vsphere", "plateforme": "vmware", "hote": "192.0.2.40", "empreinte": E}
    for o in ({"mac_ssh": True}, {"port_ssh": 22}):
        assert client.post("/api/v1/targets", json=vs | {"options": o}).status_code == 400, o
    r = client.post("/api/v1/targets", json=vs | {"identifiants": {"utilisateur": "u", "ssh_mot_de_passe": "x" * 9}})
    assert r.status_code == 400
    assert client.post("/api/v1/targets", json=vs | {"identifiants": {"utilisateur": "u",
                                                                      "mot_de_passe": "x" * 9}}).status_code == 200


def test_snmp_port_ssh_et_cle_privee_controles(client):
    for port in ("22", 0, 70000, True):
        r = client.post("/api/v1/targets", json=SNMP | {"nom": f"p{port}", "cle_hote": CLE,
                                                        "options": {"mac_ssh": True, "port_ssh": port}})
        assert r.status_code == 400, port
    r = client.post("/api/v1/targets", json=SNMP | {"nom": "k", "cle_hote": CLE, "options": {"mac_ssh": True},
                                                    "identifiants": {"ssh_utilisateur": "a",
                                                                     "ssh_cle_privee": "pas une clé"}})
    assert r.status_code == 400 and "unreadable SSH private key" in r.json()["detail"]


def test_read_identity_complement_ssh(client):
    with ServeurSSH({}) as s:
        r = client.post("/api/v1/targets/read-identity", json={
            "type": "snmp", "plateforme": "reseau", "hote": "127.0.0.1", "complement": "ssh",
            "options": {"mac_ssh": True, "port_ssh": s.port}})
        assert r.status_code == 200, r.text
        assert r.json()["empreinte"] == s.empreinte() and r.json()["complement"] == "ssh"
        assert s.auths == []                                          # relevé seulement, aucun identifiant
    r = client.post("/api/v1/targets/read-identity", json={"type": "vsphere", "plateforme": "vmware",
                                                            "hote": "127.0.0.1", "complement": "ssh"})
    assert r.status_code == 400
    r = client.post("/api/v1/targets/read-identity", json={"type": "snmp", "plateforme": "reseau",
                                                            "hote": "127.0.0.1", "complement": "tls"})
    assert r.status_code == 400
