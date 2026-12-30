# SPDX-License-Identifier: AGPL-3.0-or-later
"""kartovia : cartographie vivante de l'infrastructure (CMDB) — inventaire automatique en lecture seule des
hyperviseurs, systèmes, switchs, BMC et baies, câblage déduit de LLDP / CDP et des tables MAC, schémas générés,
historique des changements avec différences, recherche."""
import os as _os
import sys as _sys

_VENDOR = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), '_vendor')
if _VENDOR not in _sys.path:
    _sys.path.insert(0, _VENDOR)       # ksocle figé (docs/ksocle.md) : prioritaire sur toute copie installée
