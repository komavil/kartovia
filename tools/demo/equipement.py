# SPDX-License-Identifier: AGPL-3.0-or-later
"""Équipement de démonstration factice et local, pour capturer l'écran d'approbation d'identité d'une cible sans
joindre aucun équipement réel : un serveur TLS jetable sur 127.0.0.1 (port libre), certificat auto-signé généré à
chaque lancement (clé EC P-256 en mémoire, jamais écrite ailleurs que dans un dossier temporaire effacé), qui ne
fait que la poignée de main (aucune donnée HTTP servie, aucun identifiant attendu).

  - par l'outil de captures : `with EquipementDemo() as eq: … eq.port, eq.empreinte …` (tools/demo/captures.py) ;
  - à la main :  .venv/bin/python tools/demo/equipement.py   (affiche le port et l'empreinte, Ctrl-C pour arrêter)

Nom présenté : hv-demo-01.example.org (domaine réservé à la documentation, RFC 2606)."""
from __future__ import annotations

import datetime as dt
import hashlib
import socket
import ssl
import sys
import tempfile
import threading
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

NOM = "hv-demo-01.example.org"


def certificat(nom: str = NOM, jours: int = 365):
    k = ec.generate_private_key(ec.SECP256R1())
    sujet = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, nom),
                       x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Exemple")])
    maintenant = dt.datetime.now(dt.timezone.utc)
    c = (x509.CertificateBuilder().subject_name(sujet).issuer_name(sujet).public_key(k.public_key())
         .serial_number(x509.random_serial_number())
         .not_valid_before(maintenant - dt.timedelta(days=1)).not_valid_after(maintenant + dt.timedelta(days=jours))
         .add_extension(x509.SubjectAlternativeName([x509.DNSName(nom), x509.DNSName("localhost")]), critical=False)
         .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
         .sign(k, hashes.SHA256()))
    return c, k


class EquipementDemo:
    """Serveur TLS de démonstration : poignée de main puis fermeture, sur 127.0.0.1 seulement."""

    def __init__(self, nom: str = NOM):
        cert, k = certificat(nom)
        self.empreinte = hashlib.sha256(cert.public_bytes(serialization.Encoding.DER)).hexdigest()
        self.ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        with tempfile.TemporaryDirectory() as d:
            pc, pk = Path(d) / "c.pem", Path(d) / "k.pem"
            pc.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
            pk.write_bytes(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                           serialization.NoEncryption()))
            self.ctx.load_cert_chain(pc, pk)
        self.sock = socket.socket()
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen(8)
        self.port = self.sock.getsockname()[1]
        self.fin = threading.Event()
        self.fil = threading.Thread(target=self._boucle, daemon=True)

    def _boucle(self):
        self.sock.settimeout(0.2)
        while not self.fin.is_set():
            try:
                c, _ = self.sock.accept()
            except OSError:
                continue
            threading.Thread(target=self._un, args=(c,), daemon=True).start()

    def _un(self, c):
        try:
            c.settimeout(3)
            s = self.ctx.wrap_socket(c, server_side=True)
            s.close()
        except (OSError, ssl.SSLError):
            pass
        finally:
            c.close()

    def __enter__(self):
        self.fil.start()
        return self

    def __exit__(self, *a):
        self.fin.set()
        self.sock.close()


if __name__ == "__main__":
    with EquipementDemo() as eq:
        print(f"équipement de démonstration : 127.0.0.1:{eq.port}  SHA-256 {eq.empreinte}  (Ctrl-C pour arrêter)")
        try:
            eq.fil.join()
        except KeyboardInterrupt:
            sys.exit(0)
