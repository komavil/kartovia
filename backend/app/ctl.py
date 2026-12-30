# SPDX-License-Identifier: AGPL-3.0-or-later
"""kartovia-ctl (installé dans l'image : /usr/local/bin/kartovia-ctl) : secours du compte administrateur.

    docker exec kartovia kartovia-ctl enroll-code [--new]
    docker exec kartovia kartovia-ctl reset-admin
    docker exec kartovia kartovia-ctl version
"""
import sys
from pathlib import Path

from ksocle.admin.ctl import secours

# app.main n'est jamais importé ici : il ouvrirait et migrerait les bases, dans une commande au délai court
if __name__ == "__main__":
    sys.exit(secours("kartovia", str(Path(__file__).with_name("main.py"))))
