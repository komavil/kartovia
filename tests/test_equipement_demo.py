# SPDX-License-Identifier: AGPL-3.0-or-later
"""Équipement de démonstration (tools/demo/equipement.py) : 127.0.0.1 seulement, certificat auto-signé neuf à chaque
lancement, identité relevée par kartovia comme celle d'un vrai équipement (identite.relever_tls), aucune donnée
servie après la poignée de main."""
import socket
import ssl
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "demo"))
from equipement import NOM, EquipementDemo  # noqa: E402

from app.identite import relever_tls  # noqa: E402


def test_identite_relevee_et_rien_servi():
    with EquipementDemo() as eq, EquipementDemo() as autre:
        assert eq.sock.getsockname()[0] == "127.0.0.1"
        r = relever_tls("127.0.0.1", eq.port, 3)
        assert r["empreinte"] == eq.empreinte != autre.empreinte
        assert r["sujet"] == NOM and r["auto_signe"] and NOM in r["noms"]
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
        with socket.create_connection(("127.0.0.1", eq.port), 3) as s, ctx.wrap_socket(s) as t:
            t.sendall(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
            try:
                assert t.recv(100) == b""
            except (ConnectionResetError, ssl.SSLError):
                pass
