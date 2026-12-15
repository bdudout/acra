# Tester ACRA sur un poste Windows (dernière version stable)

Pour un testeur : un fichier à double-cliquer installe la **dernière version stable publiée** (actuellement
**v1.0.5**, image Docker officielle identifiée par son empreinte) sur son poste, crée un compte administrateur de
test et ouvre ACRA dans le navigateur. Rien n'est construit sur le poste, aucun dépôt Git n'est cloné.

## Ce qu'il faut

| | |
|---|---|
| Windows | 10 (22H2) ou 11, 64 bits, processeur x86-64 (Intel / AMD). Sur processeur ARM (Snapdragon), l'image tourne en émulation, plus lentement. |
| Mémoire | 8 Go de RAM conseillés (Docker Desktop + base + application) |
| Disque | environ 6 Go libres (Docker Desktop compris) |
| Logiciel | **Docker Desktop** — l'installeur propose de l'installer s'il manque. Gratuit pour un usage personnel ou une petite structure ; **abonnement payant obligatoire dans une entreprise de plus de 250 salariés ou de plus de 10 M$ de chiffre d'affaires** (vérifier avec le service informatique sur un poste professionnel) |
| Droits | administrateur du poste **pour installer Docker Desktop** (une seule fois) ; la virtualisation doit être active dans le BIOS (c'est le cas sur la plupart des PC récents) |
| Réseau | accès Internet à `ghcr.io` et `docker.io` pour le premier téléchargement (≈ 350 Mo : image ACRA 223 Mo compressés + PostgreSQL) |

## Installation : un double-clic

1. Télécharger **`Installer-ACRA.bat`** (bouton « Download raw file » sur la page GitHub du fichier :
   `scripts/windows/Installer-ACRA.bat`). Si le navigateur signale un fichier potentiellement dangereux, choisir
   « Conserver ».
2. Double-cliquer dessus. Si Windows affiche « Windows a protégé votre ordinateur » : **Informations
   complémentaires → Exécuter quand même** (le fichier vient d'Internet et n'est pas signé).
3. Si Docker Desktop n'est pas installé, répondre **O** : il s'installe, puis **redémarrer le PC**, ouvrir Docker
   Desktop une fois (accepter les conditions ; installer ou mettre à jour WSL s'il le demande ; la connexion à un
   compte Docker est facultative) et **double-cliquer de nouveau** sur `Installer-ACRA.bat`.
4. Attendre le message **« ACRA v1.0.5 est prêt »** (5 à 10 minutes la première fois). Le navigateur s'ouvre sur
   http://localhost:3000. L'identifiant et le mot de passe du compte de test sont affichés et enregistrés dans
   `%USERPROFILE%\ACRA-test\identifiants-ACRA.txt`. Aucun code par e-mail n'est demandé à la connexion (double
   authentification désactivée par défaut).

La v1.0.5 ne contient pas de données de démonstration : le testeur crée sa propre organisation et ses analyses
depuis l'interface. À partir de la prochaine version stable, un jeu réaliste (banque, assurance, santé) se charge en
une commande, dans une fenêtre PowerShell ouverte dans `%USERPROFILE%\ACRA-test` :
`docker compose exec app node .seed-runtime/seed-demo-realistic.cjs` (ajouter `--purge` pour le retirer).

## Utilisation au quotidien

| Action | Comment |
|---|---|
| Relancer ACRA (après un redémarrage du PC) | double-cliquer de nouveau sur `Installer-ACRA.bat` : rien n'est effacé, le compte n'est pas recréé |
| Arrêter ACRA | `%USERPROFILE%\ACRA-test\Arreter-ACRA.bat` |
| Tout supprimer (application **et** données) | `%USERPROFILE%\ACRA-test\Supprimer-ACRA.bat` (confirmation demandée) |

## Sécurité du poste de test

- L'application n'écoute que sur le poste lui-même (`127.0.0.1:3000`) ; la base n'est pas exposée.
- Les secrets (base, sessions, chiffrement) sont tirés au hasard à l'installation et restent dans
  `%USERPROFILE%\ACRA-test\.env`.
- Instance de **test** : ne pas y saisir de données réelles sensibles (pas de sauvegarde automatique, HTTP local).

## En cas de problème

| Symptôme | Que faire |
|---|---|
| « Docker Desktop ne répond pas » | ouvrir Docker Desktop, attendre « Engine running », relancer l'installeur |
| « Le port 3000 est déjà utilisé » | fermer le logiciel qui l'occupe (autre serveur web de développement), relancer |
| « Téléchargement impossible » | réseau d'entreprise : configurer le proxy dans Docker Desktop (Settings → Resources → Proxies) |
| Le fichier `.bat` ne se lance pas (stratégie d'entreprise) | la stratégie du poste bloque les scripts ; utiliser un poste personnel ou demander une dérogation |
| Impossible de se connecter, ou pas de fichier `identifiants-ACRA.txt` | le seul compte est `admin@acra.test` (aucun compte de démonstration). Relancer `Installer-ACRA.bat` : il crée le compte si le fichier d'identifiants manque. Pour fixer soi-même un mot de passe : PowerShell dans `%USERPROFILE%\ACRA-test`, puis `docker compose exec app node scripts/create-admin.mjs admin@acra.test SUPER_ADMIN` (mot de passe demandé, 8 caractères au moins). Après trop d'échecs, le compte est verrouillé quelques minutes : `docker compose restart app` |
| ACRA ne répond pas après 5 minutes | l'installeur affiche les dernières lignes du journal ; les transmettre à l'équipe ACRA |

## Fonctionnement (pour l'équipe ACRA)

`Installer-ACRA.bat` contient un script PowerShell (Windows PowerShell 5.1, présent sur tout Windows 10/11). Il
écrit dans `%USERPROFILE%\ACRA-test` un `compose.yaml` minimal à trois services — `db` (PostgreSQL 16), `migrator`
(`prisma migrate deploy`) et `app` — tous deux sur l'image de la release
(`ghcr.io/bdudout/acra@sha256:…`, voir `release.json` de la release), puis lance `docker compose up -d`, attend
`/api/health` et crée l'administrateur avec `scripts/create-admin.mjs` (mot de passe transmis par variable
d'environnement). **Mettre à jour la version** : changer `$Version` et `$Image` en tête du script à chaque nouvelle
release stable (valeurs dans `release.json`).
