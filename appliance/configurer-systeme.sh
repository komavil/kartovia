#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Réglages de l'image de l'appli kartovia, exécutés dans la racine de construction (chroot, socle dessous) par
# build-appli.sh. Usage : configurer-systeme.sh <version>
# Tout ce qui est écrit ici part dans l'image de l'appli : seulement des fichiers à elle. Les fichiers du socle qu'elle
# remplace sont ceux de socle/repris ; nom, fuseau, réseau et /etc/hosts viennent de la configuration signée, appliquée
# à chaque démarrage (kartovia-socle-config). Comptes : sysusers.d/kartovia.conf (service kartovia, uid/gid 973, sans shell ni
# mot de passe).
set -e
V="$1"
chown -R root:root /usr/lib/kartovia /usr/lib/kartovia-socle /etc/nftables.conf
chmod -R u=rwX,go=rX /usr/lib/kartovia /usr/lib/kartovia-socle
chmod 644 /etc/nftables.conf
systemd-sysusers /usr/lib/sysusers.d/kartovia.conf
# état de l'appli (persistant : disque de données, SOCLE_PERSISTE) ; droits remis à chaque démarrage par kartovia-premier
mkdir -p /etc/kartovia /var/lib/kartovia /var/lib/kartovia-coupure
chmod 700 /etc/kartovia /var/lib/kartovia-coupure
chmod 755 /var/lib/kartovia
# unités communes (service, moteur root, configuration, coupure sur faille) fabriquées par ksocle : la commande rend celles à activer
UNITES="$(kartovia-ctl unites /etc/systemd/system)"
systemctl enable $UNITES nftables.service
chown root:root /etc/systemd/system/kartovia*
chmod 644 /etc/systemd/system/kartovia*.service /etc/systemd/system/kartovia*.path /etc/systemd/system/kartovia*.timer
# bannière : /etc/issue minimal, le détail (adresse, empreinte, compte, code de premier accès, secours) est écrit par
# kartovia-premier dans /etc/issue.d/kartovia.issue
# sans numéro de version : /etc n'est pas remplacé par la voie « services », un fichier changé ici l'écarterait à chaque version
printf '\nkartovia \\l\n' > /etc/issue
mkdir -p /etc/issue.d
printf '\nInterface : https://\\4/\n\n' > /etc/issue.d/kartovia.issue
echo "$V" > /usr/lib/kartovia/VERSION
