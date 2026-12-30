# SPDX-License-Identifier: AGPL-3.0-or-later
"""Connecteur Hyper-V par WinRM (winrm_hyperv) contre un faux écouteur WinRM local (127.0.0.1, HTTPS, certificat
auto-signé jetable) : identité approuvée avant tout identifiant (aucun octet HTTP vers un certificat d'une autre
empreinte), proxys de l'environnement ignorés, HTTP en clair refusé, Basic / CredSSP refusés, réponses bornées et
compression refusée, refus d'authentification lisible et sans secret ; le même script que l'import
(windows-hyperv.ps1, paramètre -Flux) et la même analyse (importation.lire), sortie hostile refusée."""
import hashlib
import json

import pytest
from app import importation
from app.connecteurs import ErreurConnecteur, charger, verifier_releve, winrm_hyperv
from outils import ServeurTLS, feuille, pem
from outils_connecteurs import cible, cible_autre_empreinte

U, P = "KARTO\\lecteur", "mdp-winrm-de-test"
charger()


def _connecteur(c, secret=None):
    return winrm_hyperv.WinRMHyperV(c, {"utilisateur": U, "mot_de_passe": P} if secret is None else secret)


def _refus_401(req):
    return 401, b"", {"WWW-Authenticate": "Negotiate"}


@pytest.fixture
def serveur():
    cert, k = feuille("hv01.exemple.test")
    with ServeurTLS([cert], k, {("POST", "/wsman"): _refus_401}) as s:
        s.cert = cert
        yield s


def _collecte_hyperv() -> dict:
    return {"format": "kartovia-collecte", "version": 1, "plateforme": "hyperv", "collecteur": "windows-hyperv",
            "version_collecteur": "0.0.2", "date": "2026-12-28T10:00:00Z",
            "objets": [{"type": "hote", "ref": "hv01.exemple.test", "nom": "hv01",
                        "attributs": {"plateforme": "hyperv", "serie": "SN-HV-01", "macs": ["00:15:5D:00:00:01"]}},
                       {"type": "vm", "ref": "4b1c6e8a-0000-4000-8000-000000000001", "nom": "vm-exemple",
                        "attributs": {"plateforme": "hyperv", "vcpu": 2}, "mesures": {"etat": "Running"}}],
            "liens": [{"source": ["vm", "4b1c6e8a-0000-4000-8000-000000000001"], "type": "heberge_par",
                       "dest": ["hote", "hv01.exemple.test"]}]}


def test_enregistre_comme_cible_tls_hyperv():
    t = charger()["winrm_hyperv"]
    assert t.transport == "tls" and t.port_defaut == 5986 and t.plateformes == ("hyperv",)


def test_empreinte_differente_aucun_octet_http(serveur):
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible_autre_empreinte(serveur)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.empreinte_differente"
    assert serveur.recues == []                     # ni requête, ni jeton de négociation : rien après la poignée TLS


def test_autorite_inconnue_refusee(serveur):
    autre, _ = feuille("autre-ca")
    c = {"hote": "127.0.0.1", "port": serveur.port, "verification": "autorite", "autorites_pem": pem(autre)}
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(c).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.certificat_refuse" and serveur.recues == []


def test_identifiants_refuses_lisible_sans_secret(serveur):
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible(serveur, serveur.cert)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.auth_refusee"
    assert serveur.recues and all(r["chemin"] == "/wsman" for r in serveur.recues)
    tout = repr(serveur.recues)
    assert P not in tout and P not in e.value.detail
    assert all(r["entetes"].get("User-Agent") == "kartovia" for r in serveur.recues)


def test_proxy_de_l_environnement_ignore(serveur, monkeypatch):
    for v in ("HTTPS_PROXY", "https_proxy", "ALL_PROXY"):
        monkeypatch.setenv(v, "http://127.0.0.1:9")
    monkeypatch.setenv("REQUESTS_CA_BUNDLE", "/nexistepas")
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible(serveur, serveur.cert)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.auth_refusee" and serveur.recues   # joint en direct


@pytest.mark.parametrize("auth", ["basic", "credssp", "certificate", "xx"])
def test_basic_credssp_refuses(serveur, auth):
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible(serveur, serveur.cert, winrm_auth=auth)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.cible_invalide" and serveur.recues == []


def test_kerberos_indisponible_refuse_avant_connexion(serveur, monkeypatch):
    """Revue 0.0.2 KL2-SYS-02 : sans python-gssapi, « kerberos » est refusé avant tout octet (il partait sur le
    réseau puis échouait en « injoignable »)."""
    monkeypatch.setattr(winrm_hyperv, "kerberos_disponible", lambda: False)
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible(serveur, serveur.cert, winrm_auth="kerberos")).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.cible_invalide" and "Kerberos" in str(e.value.detail)
    assert serveur.recues == []


def test_journal_de_pypsrp_borne():
    """Revue 0.0.2 KL2-SYS-04 : les avertissements de pypsrp (sortie non XML de l'hôte recopiée sans borne) ne vont
    pas au journal."""
    import logging
    assert not logging.getLogger("pypsrp.serializer").isEnabledFor(logging.WARNING)
    assert not logging.getLogger("spnego").isEnabledFor(logging.WARNING)


def test_identifiants_manquants(serveur):
    with pytest.raises(ErreurConnecteur) as e:
        _connecteur(cible(serveur, serveur.cert), {}).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.auth_refusee" and serveur.recues == []


def test_reponse_trop_grosse(monkeypatch):
    cert, k = feuille("hv01")
    monkeypatch.setattr(winrm_hyperv, "LIMITE_REPONSE", 4096)
    with ServeurTLS([cert], k, {("POST", "/wsman"): lambda r: (401, b"x" * 10000,
                                                                {"WWW-Authenticate": "Negotiate"})}) as s:
        with pytest.raises(ErreurConnecteur) as e:
            _connecteur(cible(s, cert)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.sortie_trop_grosse"


def test_reponse_compressee_refusee():
    cert, k = feuille("hv01")
    with ServeurTLS([cert], k, {("POST", "/wsman"): lambda r: (401, b"\x1f\x8b", {"Content-Encoding": "gzip",
                                                                               "WWW-Authenticate": "Negotiate"})}) as s:
        with pytest.raises(ErreurConnecteur) as e:
            _connecteur(cible(s, cert)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.reponse_invalide"


def test_redirection_refusee():
    cert, k = feuille("hv01")
    with ServeurTLS([cert], k, {("POST", "/wsman"): lambda r: (302, b"", {"Location": "https://ailleurs.test/"})}) \
            as s:
        with pytest.raises(ErreurConnecteur) as e:
            _connecteur(cible(s, cert)).collecter()
    assert e.value.cle == "connecteur.winrm_hyperv.reponse_invalide" and len(s.recues) == 1


def test_http_en_clair_refuse():
    with pytest.raises(ErreurConnecteur) as e:
        winrm_hyperv._Refus().send(None)
    assert e.value.cle == "connecteur.winrm_hyperv.cible_invalide"


# ------------------------------------------------------------------------------- même script, même analyse
def test_script_flux_meme_modele_que_l_import(serveur, monkeypatch):
    vu = {}

    def executer(self, wsman, script):
        vu["script"] = script
        t = json.dumps(_collecte_hyperv())
        return [t[i:i + 100] for i in range(0, len(t), 100)]          # morceaux comme -Flux
    monkeypatch.setattr(winrm_hyperv.WinRMHyperV, "executer", executer)
    r = verifier_releve(_connecteur(cible(serveur, serveur.cert)).collecter())
    assert vu["script"] == winrm_hyperv.SCRIPT.read_text(encoding="utf-8")
    assert {(o.type, o.ref) for o in r.objets} == {("hote", "hv01.exemple.test"),
                                                   ("vm", "4b1c6e8a-0000-4000-8000-000000000001")}
    assert [li.type for li in r.liens] == ["heberge_par"]
    attendu, _ = importation.lire(json.dumps(_collecte_hyperv()).encode(), "hyperv")
    assert [(o.type, o.ref, o.attributs) for o in r.objets] == [(o.type, o.ref, o.attributs) for o in attendu.objets]
    assert any(hashlib.sha256(winrm_hyperv.SCRIPT.read_bytes()).hexdigest()[:16] in a for a in r.avertissements)


def test_script_a_le_mode_flux_et_reste_en_lecture_seule():
    s = winrm_hyperv.SCRIPT.read_text(encoding="utf-8")
    assert "[switch]$Flux" in s and "if ($Flux)" in s and "Write-Output $json.Substring" in s
    i = s.index("if ($Flux)")
    assert s.index("[IO.File]::Open") > i                 # aucune écriture de fichier avant le retour en mode -Flux
    import re
    code = "\n".join(li for li in s.split("#>", 1)[1].splitlines() if not li.lstrip().startswith("#"))
    verbes = set(re.findall(r"\b([A-Z][a-z]+)-(?:VM|Cluster|Net|Cim)\w*", code))
    assert verbes <= {"Get"}, verbes


@pytest.mark.parametrize("sortie,cas", [
    ([], "reponse_invalide"),
    ([1, 2], "reponse_invalide"),
    (["pas du json"], "reponse_invalide"),
    ([json.dumps({**_collecte_hyperv(), "plateforme": "reseau"})], "reponse_invalide"),
    ([json.dumps({**_collecte_hyperv(), "objets": [{"type": "port_switch", "ref": "p", "nom": "p"}]})],
     "reponse_invalide"),
    ([json.dumps({**_collecte_hyperv(), "liens": [{"source": ["vm", "x"], "type": "cable", "dest": ["hote", "y"]}]})],
     "reponse_invalide"),
])
def test_sortie_hostile_refusee(sortie, cas):
    with pytest.raises(ErreurConnecteur) as e:
        winrm_hyperv.analyser(sortie)
    assert e.value.cle == f"connecteur.winrm_hyperv.{cas}"


def test_sortie_trop_grosse(monkeypatch):
    monkeypatch.setattr(winrm_hyperv, "LIMITE_SORTIE", 1000)
    with pytest.raises(ErreurConnecteur) as e:
        winrm_hyperv.analyser(["x" * 600, "y" * 600])
    assert e.value.cle == "connecteur.winrm_hyperv.sortie_trop_grosse"


# ------------------------------------------------------------- NTLM complet et jeton de liaison de canal (CBT)
def _ecouteur_ntlm(cert, k, cbt_attendu: bytes, etat: dict):
    """Faux écouteur : authentification Negotiate / NTLM réelle côté serveur (pyspnego, base de comptes
    NTLM_USER_FILE), jeton de liaison de canal exigé ; une fois authentifié, 403 (session refusée)."""
    import base64

    import spnego
    from spnego.channel_bindings import GssChannelBindings

    def f(req):
        a = req["entetes"].get("Authorization", "")
        if not a.startswith("Negotiate "):
            return 401, b"", {"WWW-Authenticate": "Negotiate"}
        if etat.get("ctx") is None:
            etat["ctx"] = spnego.server(protocol="negotiate",
                                        channel_bindings=GssChannelBindings(application_data=cbt_attendu))
        try:
            out = etat["ctx"].step(base64.b64decode(a.split(" ", 1)[1]))
        except Exception as e:  # noqa: BLE001 - échec d'authentification côté serveur
            etat["erreur"] = type(e).__name__
            return 401, b"", {}
        if not etat["ctx"].complete:
            return 401, b"", {"WWW-Authenticate": "Negotiate " + base64.b64encode(out).decode()}
        etat["client"] = etat["ctx"].client_principal
        return 403, b"", {}
    return f


def _cbt(cert) -> bytes:
    from cryptography.hazmat.primitives import hashes, serialization
    der = cert.public_bytes(serialization.Encoding.DER)
    from cryptography import x509
    h = hashes.Hash(hashes.SHA256())
    h.update(x509.load_der_x509_certificate(der).public_bytes(serialization.Encoding.DER))
    return b"tls-server-end-point:" + h.finalize()


@pytest.fixture
def comptes_ntlm(tmp_path, monkeypatch):
    f = tmp_path / "ntlm"
    f.write_text(f"KARTO:lecteur:{P}\n")
    monkeypatch.setenv("NTLM_USER_FILE", str(f))


def test_ntlm_avec_cbt_accepte(comptes_ntlm):
    cert, k = feuille("hv01")
    etat = {}
    with ServeurTLS([cert], k, {("POST", "/wsman"): _ecouteur_ntlm(cert, k, _cbt(cert), etat)}) as s:
        with pytest.raises(ErreurConnecteur) as e:
            _connecteur(cible(s, cert)).collecter()
    assert etat.get("client", "").lower() == "karto\\lecteur", etat          # authentifié, CBT vérifié
    assert e.value.cle == "connecteur.winrm_hyperv.droits_insuffisants"
    assert P not in repr(s.recues)


def test_ntlm_cbt_d_un_autre_certificat_refuse(comptes_ntlm):
    """L'écouteur attend le CBT d'un autre certificat (relais NTLM par un intercepteur) : authentification refusée."""
    cert, k = feuille("hv01")
    autre, _ = feuille("autre")
    etat = {}
    with ServeurTLS([cert], k, {("POST", "/wsman"): _ecouteur_ntlm(cert, k, _cbt(autre), etat)}) as s:
        with pytest.raises(ErreurConnecteur) as e:
            _connecteur(cible(s, cert)).collecter()
    assert "client" not in etat and etat.get("erreur")
    assert e.value.cle == "connecteur.winrm_hyperv.auth_refusee"
