@echo off
rem ACRA - installation de test sur Windows (Docker Desktop requis). Double-cliquer ce fichier.
rem Le script PowerShell est a la fin de ce fichier, apres le marqueur ; il est lu puis execute.
chcp 65001 >nul
set "ACRA_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = Get-Content -LiteralPath $env:ACRA_BAT -Raw -Encoding UTF8; $m = '#' + '__PS__'; $i = $s.IndexOf($m); Invoke-Expression $s.Substring($i + $m.Length)"
echo.
pause
exit /b
#__PS__
# ─── ACRA : installation de test de la dernière version stable (Windows + Docker Desktop) ───
# Idempotent : relancer ce fichier redémarre ACRA sans rien effacer ni recréer le compte.
# Tout est installé dans %USERPROFILE%\ACRA-test ; l'application n'écoute que sur 127.0.0.1:3000.
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$Version = 'v1.0.5'
$Image   = 'ghcr.io/bdudout/acra@sha256:5438be71c908e7a88318f3a07edbafbab0e07c8f63118b0f7c4cfa5c7a4eff97'
$Dossier = Join-Path $env:USERPROFILE 'ACRA-test'
$Url     = 'http://localhost:3000'
$Email   = 'admin@acra.test'

function Etape([string]$m) { Write-Host ''; Write-Host "==> $m" -ForegroundColor Cyan }
function Echec([string]$m) { Write-Host ''; Write-Host "ERREUR : $m" -ForegroundColor Red; exit 1 }
function Secret([int]$n) {
  $b = New-Object byte[] $n
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString('x2') })
}
# Fichiers écrits en UTF-8 sans BOM et fins de ligne LF (lus par Docker Compose).
function Ecrire([string]$chemin, [string]$texte) {
  [IO.File]::WriteAllText($chemin, ($texte -replace "`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
}
function DockerPret { docker info *> $null; return ($LASTEXITCODE -eq 0) }

Write-Host "ACRA $Version - installation de test sur ce poste Windows" -ForegroundColor Green

Etape 'Vérification de Docker Desktop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host "Docker Desktop n'est pas installé : il est nécessaire pour faire tourner ACRA."
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    $r = Read-Host 'Installer Docker Desktop maintenant (droits administrateur demandés) ? O/N'
    if ($r -match '^[oOyY]') {
      winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements
      Write-Host ''
      Write-Host "Installation lancée. Redémarrez l'ordinateur, ouvrez Docker Desktop une première fois" -ForegroundColor Yellow
      Write-Host '(acceptez les conditions), puis double-cliquez de nouveau sur Installer-ACRA.bat.' -ForegroundColor Yellow
      exit 0
    }
  }
  Echec 'Installez Docker Desktop (https://www.docker.com/products/docker-desktop/), redémarrez, puis relancez ce fichier.'
}
if (-not (DockerPret)) {
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $exe) { Start-Process $exe }
  Write-Host 'Démarrage de Docker Desktop (jusqu''à 3 minutes)' -NoNewline
  $t = 0
  while (-not (DockerPret) -and $t -lt 180) { Start-Sleep -Seconds 5; $t += 5; Write-Host '.' -NoNewline }
  Write-Host ''
  if (-not (DockerPret)) { Echec 'Docker Desktop ne répond pas. Ouvrez-le, attendez « Engine running », puis relancez ce fichier.' }
}
docker compose version *> $null
if ($LASTEXITCODE -ne 0) { Echec 'Docker Compose v2 introuvable : mettez Docker Desktop à jour.' }
Write-Host 'Docker Desktop est prêt.'

Etape "Préparation du dossier $Dossier"
New-Item -ItemType Directory -Force -Path $Dossier | Out-Null
Set-Location $Dossier
$fichierEnv = Join-Path $Dossier '.env'
$premiere = -not (Test-Path $fichierEnv)
if ($premiere) {
  $pg = Secret 24
  Ecrire $fichierEnv @"
POSTGRES_USER=acra_user
POSTGRES_PASSWORD=$pg
POSTGRES_DB=acra_rm
DATABASE_URL=postgresql://acra_user:$pg@db:5432/acra_rm
NEXTAUTH_SECRET=$(Secret 32)
NEXTAUTH_URL=$Url
SECRETS_ENCRYPTION_KEY=$(Secret 32)
"@
  Write-Host 'Secrets aléatoires générés (fichier .env, propre à ce poste).'
}
# Version figée par l'empreinte de l'image publiée pour la release (aucune construction locale).
$compose = @'
name: acra-test
services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 5s
      retries: 30
  migrator:
    image: __IMAGE__
    restart: "no"
    environment:
      DATABASE_URL: ${DATABASE_URL}
    command: ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]
    depends_on:
      db:
        condition: service_healthy
  app:
    image: __IMAGE__
    restart: unless-stopped
    environment:
      DATABASE_URL: ${DATABASE_URL}
      NEXTAUTH_SECRET: ${NEXTAUTH_SECRET}
      NEXTAUTH_URL: ${NEXTAUTH_URL}
      SECRETS_ENCRYPTION_KEY: ${SECRETS_ENCRYPTION_KEY}
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - documents_data:/app/.data/documents
    depends_on:
      db:
        condition: service_healthy
      migrator:
        condition: service_completed_successfully
volumes:
  postgres_data:
  documents_data:
'@
Ecrire (Join-Path $Dossier 'compose.yaml') ($compose -replace '__IMAGE__', $Image)
# Scripts d'aide : fins de ligne Windows (CRLF), texte ASCII pour cmd.
[IO.File]::WriteAllText((Join-Path $Dossier 'Arreter-ACRA.bat'), "@echo off`r`ncd /d `"%~dp0`"`r`ndocker compose stop`r`npause`r`n")
[IO.File]::WriteAllText((Join-Path $Dossier 'Supprimer-ACRA.bat'), "@echo off`r`necho Supprime ACRA de test ET toutes ses donnees (base, documents).`r`nset /p ok=Confirmer en tapant OUI : `r`nif /I not `"%ok%`"==`"OUI`" exit /b`r`ncd /d `"%~dp0`"`r`ndocker compose down -v`r`npause`r`n")

$enCours = docker compose ps -q app 2>$null
if (-not $enCours) {
  $occupe = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
  if ($occupe) { Echec 'Le port 3000 est déjà utilisé par un autre logiciel sur ce poste. Libérez-le puis relancez.' }
}

Etape "Téléchargement d'ACRA $Version (quelques minutes la première fois)"
docker compose pull
if ($LASTEXITCODE -ne 0) { Echec 'Téléchargement impossible : vérifiez la connexion Internet (proxy d''entreprise ?).' }

Etape 'Démarrage de la base et de l''application'
docker compose up -d
if ($LASTEXITCODE -ne 0) { Echec 'Démarrage impossible. Détail : docker compose logs (dans le dossier ACRA-test).' }
Write-Host 'Attente de la disponibilité (jusqu''à 5 minutes)' -NoNewline
$pret = $false
for ($t = 0; $t -lt 300 -and -not $pret; $t += 5) {
  try {
    $rep = Invoke-WebRequest "$Url/api/health" -UseBasicParsing -TimeoutSec 5
    if ($rep.StatusCode -eq 200) { $pret = $true; break }
  } catch {}
  Start-Sleep -Seconds 5
  Write-Host '.' -NoNewline
}
Write-Host ''
if (-not $pret) {
  docker compose logs --tail 40 migrator app
  Echec 'ACRA ne répond pas. Les dernières lignes du journal sont affichées ci-dessus.'
}

$fichierIds = Join-Path $Dossier 'identifiants-ACRA.txt'
# Compte créé tant que le fichier d'identifiants n'existe pas : si un premier lancement s'est arrêté avant cette
# étape (Docker lent, délai dépassé), le lancement suivant crée le compte. create-admin.mjs met à jour le compte
# s'il existe déjà (nouveau mot de passe), sans doublon.
if (-not (Test-Path $fichierIds)) {
  Etape 'Création du compte administrateur de test'
  $mdp = 'Acra-' + (Secret 8)
  # Mot de passe transmis par variable d'environnement (jamais sur la ligne de commande).
  $env:ACRA_ADMIN_PASSWORD = $mdp
  docker compose exec -T -e ACRA_ADMIN_PASSWORD app node scripts/create-admin.mjs $Email SUPER_ADMIN
  $code = $LASTEXITCODE
  if ($code -ne 0) {
    # Repli pour les versions de Compose qui ne reprennent pas une variable nommée sans valeur.
    docker compose exec -T -e "ACRA_ADMIN_PASSWORD=$mdp" app node scripts/create-admin.mjs $Email SUPER_ADMIN
    $code = $LASTEXITCODE
  }
  Remove-Item Env:\ACRA_ADMIN_PASSWORD
  if ($code -ne 0) { Echec 'Création du compte impossible (voir le message ci-dessus).' }
  Ecrire $fichierIds "ACRA $Version - compte de test`nAdresse : $Url`nIdentifiant : $Email`nMot de passe : $mdp`n"
}

Write-Host ''
Write-Host "ACRA $Version est prêt : $Url" -ForegroundColor Green
if (Test-Path $fichierIds) {
  Write-Host ''
  Get-Content $fichierIds -Encoding UTF8 | ForEach-Object { Write-Host "   $_" -ForegroundColor Yellow }
  Write-Host "   (conservés dans $fichierIds)"
}
Write-Host ''
Write-Host "Arrêter : $Dossier\Arreter-ACRA.bat   -   Relancer : ce même fichier   -   Tout effacer : $Dossier\Supprimer-ACRA.bat"
Start-Process $Url
