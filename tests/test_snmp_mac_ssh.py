# SPDX-License-Identifier: AGPL-3.0-or-later
"""Table MAC d'un switch Cisco inventorié en SNMP, lue en plus par SSH (option mac_ssh, 0.0.2) : IOS / IOS-XE ne
publient BRIDGE-MIB qu'une instance par VLAN (contexte SNMP par VLAN), la table lue sans contexte est vide. Agent
SNMP et serveur SSH jetables sur 127.0.0.1 ; clé d'hôte approuvée exigée avant tout identifiant SSH ; analyseur
borné de ssh_switch ; adresses rangées sur les ports de même nom puis corrélées (adresses MAC vues)."""
import pytest
from app.coffre import Coffre
from app.connecteurs import ErreurConnecteur, Objet, Releve
from app.connecteurs.snmp_switch import SNMPSwitch
from app.db import Base, maintenant
from app.inventaire import Inventaire
from outils_snmp import AgentSNMP, arbre_switch
from outils_ssh import ServeurSSH
from sorties_switch import IOS_MAC

SECRET = {"utilisateur": "lecteur", "auth_protocole": "sha256", "auth_mdp": "mot-de-passe-auth",
          "priv_protocole": "aes", "priv_mdp": "mot-de-passe-priv",
          "ssh_utilisateur": "audit", "ssh_mot_de_passe": "secret-de-test"}


def arbre_cisco() -> dict:
    """Switch de arbre_switch() présenté comme un Catalyst : ports Gi1/0/1-4, table MAC vide sans contexte VLAN."""
    t = {k: v for k, v in arbre_switch().items() if not k.startswith("1.3.6.1.2.1.17.7.1.2.2.1.")}
    t["1.3.6.1.2.1.1.1.0"] = b"Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E4"
    t["1.3.6.1.2.1.1.2.0"] = (1, 3, 6, 1, 4, 1, 9, 1, 1208)
    for i in range(1, 5):
        t[f"1.3.6.1.2.1.31.1.1.1.1.{i}"] = f"Gi1/0/{i}".encode()
        t[f"1.3.6.1.2.1.2.2.1.2.{i}"] = f"GigabitEthernet1/0/{i}".encode()
        t[f"1.0.8802.1.1.2.1.3.7.1.3.{i}"] = f"Gi1/0/{i}".encode()
    return t


def _cible(agent, ssh, **options):
    return {"hote": "127.0.0.1", "port": agent.port, "moteur_snmp": agent.moteur.hex(), "cle_hote": ssh.empreinte(),
            "options": {"snmp_version": "3", "mac_ssh": True, "port_ssh": ssh.port, **options}}


def _ports(rel):
    return {o.nom: o for o in rel.objets if o.type == "port_switch"}


def test_table_mac_lue_par_ssh():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, IOS_MAC, "")}) as s:
        rel = SNMPSwitch(_cible(a, s), SECRET).collecter()
    p = _ports(rel)
    assert p["Gi1/0/1"].mesures["macs_vues"] == ["02:00:00:00:04:00", "02:00:00:0b:00:01"]
    assert p["Gi1/0/3"].mesures["macs_vues"] == ["02:00:00:00:05:00"] and p["Gi1/0/3"].mesures["nb_macs"] == 1
    assert p["Gi1/0/2"].mesures["macs_vues"] == []                       # entrée STATIC ignorée
    assert s.recues == ["show mac address-table"] and s.auths == [("audit", "password")]
    assert not any("par SSH" in x for x in rel.avertissements)            # Po1 (agrégat) ignoré sans avertissement


def test_sans_option_aucune_connexion_ssh():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, IOS_MAC, "")}) as s:
        c = _cible(a, s)
        c["options"].pop("mac_ssh")
        rel = SNMPSwitch(c, SECRET).collecter()
    assert s.recues == [] and s.auths == [] and _ports(rel)["Gi1/0/1"].mesures["macs_vues"] == []


def test_cle_hote_differente_collecte_refusee_sans_identifiant():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, IOS_MAC, "")}) as s:
        c = _cible(a, s) | {"cle_hote": "SHA256:" + "A" * 43}
        with pytest.raises(ErreurConnecteur) as e:
            SNMPSwitch(c, SECRET).collecter()
    assert e.value.cle == "connecteur.ssh.cle_hote_differente" and s.auths == []


def test_cle_hote_non_approuvee_refusee():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({}) as s:
        c = _cible(a, s) | {"cle_hote": None}
        with pytest.raises(ErreurConnecteur) as e:
            SNMPSwitch(c, SECRET).collecter()
    assert e.value.cle == "connecteur.ssh.cle_hote_requise" and s.auths == []


def test_identifiants_ssh_refuses_inventaire_snmp_garde():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({}, mot_de_passe="autre") as s:
        rel = SNMPSwitch(_cible(a, s), SECRET).collecter()
    assert len(_ports(rel)) == 4 and any("table MAC par SSH : non lue" in x for x in rel.avertissements)


def test_commande_refusee_et_switch_non_reconnu():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, "% Invalid input\n", "")}) as s:
        rel = SNMPSwitch(_cible(a, s), SECRET).collecter()
    assert any("refusée" in x for x in rel.avertissements)
    t = arbre_cisco() | {"1.3.6.1.2.1.1.1.0": b"Switch de test 4 ports"}
    with AgentSNMP(t) as a, ServeurSSH({}) as s:
        rel = SNMPSwitch(_cible(a, s), SECRET).collecter()
    assert s.auths == [] and any("non reconnu" in x for x in rel.avertissements)


def test_port_ssh_invalide():
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({}) as s:
        with pytest.raises(ErreurConnecteur) as e:
            SNMPSwitch(_cible(a, s, port_ssh="22"), SECRET).collecter()
    assert e.value.cle == "connecteur.snmp.cible_invalide"


def test_sortie_hostile_bornee():
    hostile = "  10    0200.0000.0400    DYNAMIC     Gi9/9/9\n" * 2000 + " " * 100000 + "\n"
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, hostile, "")}) as s:
        rel = SNMPSwitch(_cible(a, s), SECRET).collecter()
    assert len(_ports(rel)) == 4                                           # ports inconnus jamais créés
    assert any("absents de l'IF-MIB" in x for x in rel.avertissements)


def test_mac_vue_ajoutee_a_la_correlation(tmp_path):
    with AgentSNMP(arbre_cisco()) as a, ServeurSSH({"show mac address-table": (0, IOS_MAC, "")}) as s:
        rel_sw = SNMPSwitch(_cible(a, s), SECRET).collecter()
    b = Base(tmp_path / "k.sqlite")
    t = maintenant()
    for nom, typ, plat in (("hv", "import", "hyperv"), ("sw", "snmp", "reseau")):
        b.ecrire("INSERT INTO cibles (nom, type, plateforme, hote, cree, modifie) VALUES (?, ?, ?, '192.0.2.1', ?, ?)",
                 (nom, typ, plat, t, t))
    inv = Inventaire(b, Coffre(b"\x01" * 32), {}, lambda: {"macs_max_port": 3})
    r = Releve()
    h = r.ajouter(Objet("hote", "hv01", "hv01", {}))
    v = r.ajouter(Objet("vm", "vm-1", "vm-exemple", {"macs": ["02:00:00:00:05:00"]}))
    r.lier(v, "heberge_par", h)
    inv.enregistrer(1, None, r)
    inv.enregistrer(2, None, rel_sw)
    inv.correler()
    liens = b.lire("SELECT s.nom AS s, d.nom AS d FROM liens l JOIN objets s ON s.id=l.source_id JOIN objets d ON "
                   "d.id=l.dest_id WHERE l.type='mac_vue_sur' AND l.present=1")
    assert [(x["s"], x["d"]) for x in liens] == [("vm-exemple", "Gi1/0/3")]
