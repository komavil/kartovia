<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/kartovia-logo-sombre.svg">
    <img alt="kartovia" src="docs/logo/kartovia-logo-clair.svg" height="64">
  </picture>
</h1>

**by [Komavil](https://komavil.eu)** · [GitHub](https://github.com/komavil) · [YouTube](https://www.youtube.com/@komavil)

**The map of your infrastructure**: what runs, where, plugged into what, and what changed.
Version 0.0.1-alpha. *[Français](README.fr.md)*

| Dashboard | Network diagram |
|---|---|
| ![Dashboard](docs/images/dashboard-en-dark.png) | ![Network diagram](docs/images/network-diagram-en-dark.png) |

## Install

[Latest release](https://github.com/komavil/kartovia/releases)

| System | File |
|---|---|
| VMware | `kartovia-<version>.ova` |
| Proxmox VE, Hyper-V, XCP-ng, KVM, server | `kartovia-<version>-amd64.iso` |
| USB drive, no installation | `kartovia-<version>-usb-amd64.img.xz` |
| Docker | `ghcr.io/komavil/kartovia` |

```sh
git clone https://github.com/komavil/kartovia && cd kartovia/deploiement && cp .env.exemple .env && docker compose up -d
```

## Features

- **Inventory**, automatic and read-only
- **Diagrams**: network, physical, virtual, VLAN
- **Cabling**, found or declared
- **Search** by name, IP, MAC or serial number
- **History** of changes
- **Alerts** by e-mail
- **Export** to CSV and JSON
- **Sign-in**: local accounts, two-factor codes, Active Directory, Keycloak
- **Backup**, encrypted, by hand or scheduled
- **Updates** from the interface
- **Theme**: light or dark
- **Languages**: English, French

## Works with

VMware vSphere, Proxmox VE, Hyper-V, XCP-ng, KVM, Linux, iDRAC, iLO, XCC, Cisco and Dell OS10 switches, Redfish storage arrays.

Tried in simulation only, not yet on real equipment.

## Documentation

[Network ports](docs/ports.en.md) · [Build](docs/building.md) · [Changelog](CHANGELOG.md)

## License

[AGPL-3.0-or-later](LICENSE) — Gregory Roche and Claude Code.

> **Artificial intelligence is amazing — don't trust it.** Written with the help of an AI: check your backups 😊
