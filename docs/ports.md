# kartovia — Ports et flux réseau

kartovia inventorie les équipements en lecture seule par leur API (HTTPS, certificat approuvé), par WinRM HTTPS (hôtes Hyper-V), par SSH (clé d'hôte approuvée) ou par SNMP (switchs), ou reçoit le fichier d'un script de collecte envoyé par le navigateur. Aucun agent. Appliance : 443 seulement ; conteneur : HTTP sur 8080 derrière un reverse proxy TLS.

### Appliance immuable (.ova ou .iso)

VM sur VMware, Proxmox, Hyper-V, XCP-ng ou KVM, ou serveur physique : interface en HTTPS sur 443, connexions sortantes vers les équipements inventoriés et les services.

![Appliance immuable (.ova ou .iso)](images/ports-appliance-fr.svg)

### Conteneur Docker derrière un reverse proxy TLS

Interface par le proxy (SSO possible) ; mêmes connexions sortantes que l'appliance.

![Conteneur Docker derrière un reverse proxy TLS](images/ports-conteneur-fr.svg)

_TCP ━━ · UDP ╍╍ · Autre (série, Bluetooth, local…) ┈┈ — la flèche part de qui ouvre la connexion ; pastille en tirets : optionnel._

## Flux

| Source → Destination | Port | Protocole |
|---|---|---|
| Poste de l'administrateur → kartovia _(optionnel)_ — appliance : accès système, fermé d'usine, ouvert pour une durée | 22 | TCP |
| Navigateur → kartovia — interface et API en HTTPS, envoi des fichiers des scripts de collecte | 443 | TCP |
| Reverse proxy (conteneur) → Conteneur kartovia — conteneur : interface et API en HTTP | 8104 → 8080 | TCP |
| kartovia → vCenter, ESXi, BMC, XCP-ng _(optionnel)_ — API vSphere (SOAP), Redfish (iDRAC, iLO, XCC), XenAPI | 443 | TCP |
| kartovia → Proxmox VE _(optionnel)_ — API Proxmox VE (jeton) | 8006 | TCP |
| kartovia → Hôtes Hyper-V _(optionnel)_ — WinRM HTTPS en lecture, certificat de l'écouteur approuvé ; jamais HTTP 5985 | 5986 | TCP |
| kartovia → Linux, KVM, switchs _(optionnel)_ — SSH en lecture, clé d'hôte approuvée ; LLDP, tables MAC (dont complément SNMP) | 22 | TCP |
| kartovia → Switchs _(optionnel)_ — SNMP v2c / v3 en lecture : LLDP-MIB, BRIDGE-MIB, Q-BRIDGE-MIB, IF-MIB | 161 | UDP |
| kartovia → Serveur SMTP _(optionnel)_ — alertes par e-mail | 587 / 465 / 25 | TCP |
| Navigateur → Fournisseur OIDC _(optionnel)_ | 443 | TCP |
| kartovia → Fournisseur OIDC _(optionnel)_ | 443 | TCP |
| kartovia → Contrôleurs AD _(optionnel)_ — connexion par l'AD : LDAPS, ou LDAP + StartTLS | 636 / 389 | TCP |
| kartovia → NAS / serveur de sauvegarde _(optionnel)_ — sauvegarde de l'application vers un partage SMB 2/3 | 445 | TCP |
| kartovia → NAS / serveur de sauvegarde _(optionnel)_ — sauvegarde vers un export NFS v3 | 111 / 2049 + mountd | TCP |
| kartovia → NAS / serveur de sauvegarde _(optionnel)_ — sauvegarde vers un serveur SFTP (clé d'hôte épinglée) | 22 | TCP |
| kartovia → github.com / api.github.com _(optionnel)_ — mises à jour (images signées de l'appliance) | 443 | TCP |
| kartovia → security-tracker.debian.org, api.osv.dev _(optionnel)_ — suivi des vulnérabilités | 443 | TCP |
| kartovia → Serveurs NTP _(optionnel)_ — appliance | 123 | UDP |
| kartovia → Serveurs DNS — résolution des noms des équipements | 53 | UDP |
| kartovia → Serveur syslog _(optionnel)_ — renvoi des journaux (option) | 514 | UDP |

**À savoir**

- Aucun agent sur les équipements : kartovia se connecte à eux avec un compte en lecture seule. Les hôtes Hyper-V (sans WinRM HTTPS) et Linux / KVM que kartovia ne joint pas sont inventoriés par fichier : le script de collecte (PowerShell ou shell, en lecture seule) est lancé sur l'hôte, son fichier est envoyé depuis le navigateur sur 443 ; kartovia n'ouvre aucune connexion vers eux.
- Switchs Cisco IOS / IOS-XE inventoriés par SNMP : leur table MAC n'est publiée qu'un contexte SNMP par VLAN ; l'option « table MAC par SSH » de la cible la lit en plus par SSH (22 par défaut, port réglable), avec un compte en lecture seule et une clé d'hôte approuvée.
- kartovia n'écrit jamais sur un équipement : toutes les connexions vers les équipements sont des lectures.
- Appliance immuable : seul 443/TCP est ouvert (ping et réponse DHCP en plus) ; aucun port 80, SSH fermé d'usine (accès système). Le service écoute sur 8443, joignable seulement au travers de la redirection du pare-feu.

_Logos : Simple Icons (CC0). Les noms et logos cités sont des marques de leurs propriétaires respectifs, utilisés pour désigner les produits._

_Généré par tools/docs/schema-ports.py à partir de tools/docs/ports_data.py._
