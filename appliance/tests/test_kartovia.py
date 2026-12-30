# SPDX-License-Identifier: AGPL-3.0-or-later
"""Appliance kartovia, partie propre (appliance/kartovia_socle/__init__.py) : un seul port public, 443 ; scripts de collecte livrés dans l'image. Le moteur commun est essayé par appliance/tests/commun.

Lancer : python3 -m pytest appliance/tests -q (depuis la racine du dépôt)."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / 'commun'))
from test_appliance import APPLIANCE, D, app_conf  # noqa: E402,F401  (fixture env)


def test_declaration():
    assert (D.nom, D.uid, D.var_donnees, app_conf()['SOCLE_LABEL']) == ('kartovia', 973, 'KARTOVIA_DONNEES', 'KARTOV')


def test_cle_de_publication_figee(tmp_path):
    r = subprocess.run(['gpg', '--homedir', str(tmp_path), '--batch', '--show-keys', '--with-colons',
                        str(APPLIANCE / 'socle/kartovia-publication.gpg')], capture_output=True, text=True)
    assert '375E3DE3291FA929F024A251C4806393CA4F1C45' in r.stdout


def test_port_443_seul():
    assert D.redirections == {('tcp', 443): 8443}
    t = (APPLIANCE / 'nftables.conf').read_text()
    assert 'udp dport' not in t.replace('udp sport 67 udp dport 68', '')
    assert 'ct status dnat tcp dport 8443 accept' in t
    assert 'dport 80' not in t and '8081' not in t
    # sortie non filtrée : SNMP 161/UDP vers les switchs documenté, aucune chaîne de sortie qui le couperait
    assert '161/UDP SNMP' in t and 'hook output' not in t


def test_image_avec_collecteurs_et_paramiko():
    b = (APPLIANCE / 'build-appli.sh').read_text()
    assert 'scanner' not in b and 'segno' not in b and 'dnspython' not in b
    assert 'python3-paramiko' in b and 'python3-yaml' not in b and 'KARTOVIA_DONNEES=$d' in b and 'backend/app/main.py' in b
    assert 'collecteurs' in b
