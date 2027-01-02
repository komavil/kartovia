<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/kartovia-logo-sombre.svg">
    <img alt="kartovia" src="docs/logo/kartovia-logo-clair.svg" height="64">
  </picture>
</h1>

**by [Komavil](https://komavil.eu)** · [GitHub](https://github.com/komavil) · [YouTube](https://www.youtube.com/@komavil)

**La carte de l'infrastructure** : ce qui tourne, où, branché sur quoi, et ce qui a changé.
Version 0.0.1-alpha. *[English](README.md)*

| Tableau de bord | Schéma réseau |
|---|---|
| ![Tableau de bord](docs/images/dashboard-fr-dark.png) | ![Schéma réseau](docs/images/network-diagram-fr-dark.png) |

## Installation

[Dernière version](https://github.com/komavil/kartovia/releases)

| Système | Fichier |
|---|---|
| VMware | `kartovia-<version>.ova` |
| Proxmox VE, Hyper-V, XCP-ng, KVM, serveur | `kartovia-<version>-amd64.iso` |
| Clé USB, sans installation | `kartovia-<version>-usb-amd64.img.xz` |
| Docker | `ghcr.io/komavil/kartovia` |

```sh
git clone https://github.com/komavil/kartovia && cd kartovia/deploiement && cp .env.exemple .env && docker compose up -d
```

## Fonctions

- **Inventaire** automatique, en lecture seule
- **Schémas** : réseau, physique, virtuel, VLAN
- **Câblage** trouvé ou déclaré
- **Recherche** par nom, IP, MAC ou numéro de série
- **Historique** des changements
- **Alertes** par e-mail
- **Export** CSV et JSON
- **Connexion** : comptes locaux, double authentification, Active Directory, Keycloak
- **Sauvegarde** chiffrée, à la main ou planifiée
- **Mises à jour** depuis l'interface
- **Thème** : clair ou sombre
- **Langues** : français, anglais

## Compatible avec

VMware vSphere, Proxmox VE, Hyper-V, XCP-ng, KVM, Linux, iDRAC, iLO, XCC, switchs Cisco et Dell OS10, baies Redfish.

Essayé en simulation seulement, pas encore sur de vrais équipements.

## Documentation

[Ports réseau](docs/ports.md) · [Construction](docs/building.md) · [Versions](CHANGELOG.md)

## Licence

[AGPL-3.0-or-later](LICENSE) — Gregory Roche et Claude Code.

> **L'intelligence artificielle est formidable, ne lui faites pas confiance.** Écrit avec l'aide d'une IA : vérifiez vos sauvegardes 😊
