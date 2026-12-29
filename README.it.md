<div align="center">

<img src="public/logo-mark.png" alt="ACRA Logo" width="120" />

# ACRA — Augmented Cyber (& Business) Risk Analysis

**Rischi, conformità, incidenti: un solo piano d'azione.** La piattaforma open-source di gestione dei rischi cyber e di business, e di GRC — EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30, progetti 360

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Metodi](https://img.shields.io/badge/Metodi-EBIOS%20RM%20·%20ISO%2027005%20·%20ISO%2031000%20·%20NIST%20800--30-red)](#-metodi-di-analisi-configurabili)
[![GRC](https://img.shields.io/badge/GRC-3%20linee%20di%20difesa-green)](#️-modulo-grc--governance-rischi-e-conformità)
[![ANSSI](https://img.shields.io/badge/Compatibile-ISO%2027005-green)](https://www.iso.org/standard/75281.html)

**🌐 Langue / Language:** [🇫🇷 Français](README.md) · [🇬🇧 English](README.en.md) · [🇩🇪 Deutsch](README.de.md) · [🇪🇸 Español](README.es.md) · 🇮🇹 Italiano

💡 **Un’idea, un’esigenza, un bug?** [Proponete una funzionalità o segnalate un problema](https://github.com/bdudout/acra/issues/new/choose) direttamente su GitHub — ogni proposta viene letta.

</div>

---

## 🎯 Panoramica

**ACRA — Augmented Cyber (& Business) Risk Analysis —** è una piattaforma web self-hosted di **gestione dei rischi cyber e di business (rischio operativo, progetti, frode, esternalizzazione) e GRC** — l'analisi EBIOS RM è solo uno dei suoi metodi. Consente a un team di sicurezza — anche senza grande esperienza — di condurre analisi dei rischi con il metodo scelto e poi di gestire conformità, controlli, incidenti e piani d'azione in un unico strumento:

- **Analisi dei rischi multi-metodo**: **EBIOS Risk Manager** (ANSSI, predefinito), **ISO/IEC 27005:2022**, **ISO 31000:2018** e **NIST SP 800-30 Rev. 1**;
- **GRC completa, organizzata nelle tre linee di difesa**: registro dei rischi, conformità multi-framework, **maturità** (profili obiettivo CMMI), deroghe, controllo permanente, audit interno, incidenti (DORA), KRI, registro GDPR, piano d'azione unificato, pilotaggio e dossier per i comitati.

Ogni modulo è attivabile per organizzazione: una società di consulenza può limitarsi all'analisi dei rischi, un grande gruppo attivare l'intera catena di governance.

### L'obiettivo: un solo piano d'azione

Rischio, requisito di conformità, incidente, fornitore: tutto porta a un'azione. Con l'IA le analisi e i controlli si moltiplicano, e anche i rilievi. Senza precauzioni, ognuno apre il proprio mini-piano.

ACRA fa il contrario: **più rilievi, non più piani**.

- **Completare prima di creare**: se esiste già un'azione simile, ACRA la propone. Aggiungete un *adeguamento*, con il motivo e chi lo chiede.
- **Un'azione, una riga**: conserva tutte le sue origini (rischio, requisito, rilievo, incidente) e conta una sola volta.
- **Il responsabile vede tutto**: una sola roadmap con ciò che gli viene chiesto, perché ed entro quando. L'organizzazione può richiedere il suo accordo prima di accettare un adeguamento.
- **Solo la visione d'insieme**: il dettaglio delle attività resta nello strumento di progetto, il budget in quello contabile. ACRA ne conserva i riferimenti ed esporta la roadmap in Excel.

A monte, un **assistente metodologico** guida l'analisi passo dopo passo con esempi cliccabili. A valle, le esportazioni (PDF, Word, PowerPoint, Excel) sono pronte per il comitato o l'auditor. Esigenza dettagliata (in francese): [Un solo piano d'azione](docs/specs/plan-action-unique.md).

### Per chi?

| Profilo | Utilizzo |
|---------|----------|
| 🔒 CISO e Risk Manager | Guidare le analisi, approvare, supervisionare il portafoglio rischi |
| 🔍 Analisti di sicurezza | Condurre i workshop, documentare gli scenari, pianificare le misure |
| 🏢 IT e Direzione | Leggere le sintesi, seguire il trattamento, validare i budget delle misure |
| ✅ Conformità, controllo permanente, audit | Valutare i framework, guidare la maturità, testare i controlli, seguire i rilievi |
| 🗄️ DPO | Tenere il registro dei trattamenti (GDPR art. 30), individuare le DPIA |
| 🎓 Studenti e formatori | Imparare EBIOS RM, ISO/IEC 27005 o NIST SP 800-30 con uno strumento concreto |

### Cosa distingue ACRA

- **Guida metodologica integrata**: ogni campo dispone di un tooltip, un link alla guida ANSSI ed esempi contestuali
- **Coerenza automatica**: gli elementi di un workshop alimentano automaticamente i successivi
- **Più metodi, un solo strumento**: EBIOS RM, ISO/IEC 27005, ISO 31000 e NIST SP 800-30, scelti per istanza o per analisi
- **GRC completa**: dall'analisi dei rischi al piano d'azione, passando per conformità, maturità, deroghe, controlli, audit e incidenti — moduli attivabili per organizzazione
- **15 framework di misure**: ISO 27001:2022, NIST CSF 2.0, NIST 800-53, CIS Controls v8, Igiene ANSSI, HDS, PCI-DSS, DORA, IEC 62443, SOC 2, NIST SSDF, RGS, ReCyF, TISAX/VDA-ISA, NCSC CAF v4.0 — da un'unica interfaccia
- **Guida settoriale e conformità**: esempi di business adattati al settore e al sotto-settore, raccomandazione di framework, rilevamento dello stato regolamentare (NIS2, OIV…) — [dettagli](#-guida-settoriale-e-conformità)
- **Metodo Flash (Club EBIOS)**: un percorso guidato dei 5 workshop in un'unica passata, basandosi sulla capitalizzazione (esempi, base di sicurezza) — ideale per una prima analisi o un contesto vincolato
- **Guide del Club EBIOS integrate**: il metodo Flash e la scheda metodo 5 (pericolosità delle parti interessate) sono implementati direttamente nel percorso
- **Maturità (profili obiettivo CMMI)**: livello attuale e obiettivo su qualsiasi framework di conformità (tra cui NIST CSF 2.0 e NCSC CAF v4.0), lacune per dominio, azioni — [vedi dettaglio](#-maturità--profili-obiettivo-cmmi)
- **Aggiornamenti integrati nell'applicazione**: versione installata e disponibile in Amministrazione → Versione, pulsante «Aggiorna» (canali stable / beta, backup e controllo di salute automatici) o `scripts/update.sh` da riga di comando — [vedi dettaglio](#aggiornamento)
- **100% self-hosted**: i tuoi dati non lasciano mai la tua infrastruttura

---

## ✨ Funzionalità

### 🧭 Metodi di analisi configurabili

Il **metodo di analisi** è configurabile a livello di **istanza** (SUPER_ADMIN) e **per analisi** — **EBIOS RM resta il predefinito**.

- **5 metodi**: **EBIOS RM** (ANSSI, 5 workshop) · **ISO/IEC 27005:2022** (processo per fasi) · **NIST SP 800-30 Rev. 1** (Prepare / Conduct / Communicate / Maintain) · **ISO 31000:2018** (valutazione semplice) · **Analisi di progetto 360** (ISO 31000:2018: rischio operativo completo di un progetto).
- **Percorso a inserimento diretto** (ISO 31000 / 27005 / NIST): i rischi sono inseriti direttamente (impatto × probabilità) sulla scala dell'organizzazione, senza scenari EBIOS; contesto modificabile, consigli di fase, suggerimenti di rischi settoriali e trasversali.
- **Tre livelli di rischio**: **lordo** (inerente) → **attuale** (con le misure esistenti) → **residuo** (dopo il piano d'azione); proprietario del rischio, misure e azioni per rischio, valutazione rispetto alla propensione al rischio.
- **Report per metodo** in PDF ed Excel.

### 📋 Metodo EBIOS RM completo

- **5 workshop guidati** con libreria di esempi cliccabili (valori di business, fonti di rischio, scenari, misure…)
- **Metodo Flash (Club EBIOS)**: un percorso rapido W1 → W2 → W3 → W4 → W5 in un'unica passata, capitalizzando gli esempi e la base di sicurezza, per produrre rapidamente un elenco di rischi e un piano d'azione
- **Guida EBIOS RM interattiva** integrata con link diretti alle pagine della guida ufficiale ANSSI
- **Matrice dei rischi** visiva (gravità × probabilità) con livelli residui e confronto prima/dopo le misure
- Criteri **DICT** (Disponibilità, Integrità, Riservatezza, Tracciabilità) su valori di business e beni di supporto
- Link MITRE ATT&CK sugli scenari operativi
- **Mappa radar delle coppie sorgente di rischio / obiettivo perseguito** (Workshop 2)
- **Operatori logici E/O** nelle modalità operative (Workshop 4)
- **Tre metodi di valutazione della verosimiglianza**: espresso, standard, avanzato (valutazione per azione elementare e calcolo della verosimiglianza globale)
- **Categorizzazione EBIOS delle misure**: governance, protezione, difesa, resilienza
- **Menzione di protezione** del documento di analisi (non protetta → riservata), in copertina e nelle esportazioni
- **Versionamento x.y** delle analisi e **cronologia delle revisioni** (ciclo operativo/strategico)
- **Mappa di minaccia dell'ecosistema** (Workshop 3, scheda metodo 5 ANSSI): pericolosità delle parti interessate calcolata su 4 sotto-criteri, radar polare a 3 zone, scale configurabili, marcatura dei terzi critici — [vedi dettaglio](#️-mappa-di-minaccia-dellecosistema-workshop-3)
- **Servizi e attori terzi**: parti interessate (*third-party management*) aggregate su tutte le analisi, filtrabili per zona e criticità — [vedi il dettaglio](#-terze-parti-servizi-entità-e-contratti)

### 🔐 Sicurezza e framework

- Misure di sicurezza da **15 framework**: ISO 27001:2022 · NIST CSF 2.0 · NIST 800-53 · CIS Controls v8 · Igiene ANSSI · HDS · PCI-DSS · DORA · IEC 62443 · SOC 2 · NIST SSDF · RGS · ReCyF · TISAX/VDA-ISA · NCSC CAF v4.0 + controlli personalizzati — controlli **localizzati in 5 lingue**
- Politica delle password configurabile (lunghezza, complessità, scadenza, cronologia, blocco)
- **MFA** configurabile (codice monouso via **e-mail** o **SMS**) con finestra di conferma di 60 min per evitare blocchi accidentali
- **SSO aziendale OIDC** (Azure AD, Okta, Google Workspace…) integrato in NextAuth — provisioning automatico (JIT) degli account e **RBAC guidato dall'IdP**: mappatura dei **gruppi** dell'IdP (AD / SailPoint) sui ruoli ACRA, risincronizzati a ogni accesso. **SAML 2.0** sviluppato in modalità manutenzione. **SCIM 2.0** (provisioning/deprovisioning da parte dell'IdP)
- Audit trail completo esportabile (CSV)

### 👥 Collaborazione e governance

- **RBAC a 12 ruoli** che copre le **3 linee di difesa**: SUPER_ADMIN · ADMIN · CISO · RISK_MANAGER · DIREZIONE_AZIENDALE · ANALISTA · LETTORE · **CONTROLLORE** (controllo permanente) · **CONFORMITÀ** · **DPO** (protezione dei dati) · **AUDITOR** (3ª linea) · **OPERATIVO** (1ª linea)
- **Multi-organizzazione**: albero delle organizzazioni con perimetri gerarchici (nodo / sottoalbero); un ADMIN amministra **solo gli account della propria organizzazione**, un SUPER_ADMIN gestisce l'istanza
- Flusso di approvazione: invio → revisione → approvazione (CISO o Risk Manager), con **separazione dei compiti** — un approvatore non può approvare la **propria** analisi (principio dei quattro occhi) — e **autovalidazione** per le organizzazioni mono-utente (studi individuali, dove i quattro occhi sono impossibili)
- **Accettazione dei rischi residui** da parte della **Direzione aziendale** (ruolo dedicato in sola lettura), distinta dalla validazione dell'analisi
- **Deroghe** — accettazione *temporanea* di una non conformità della base di sicurezza: collegata a un controllo di un framework o a un rischio, **motivata, compensata, limitata nel tempo e monitorata**. Flusso configurabile per organizzazione (**autonomia** / validazione **CISO** / CISO + **Direzione aziendale**, seconda revisione opzionale del CISO di gruppo), **avvisi di scadenza**, chiusura con **prove** e un **registro delle deroghe** trasversale — un deliverable di conformità (ISO 27001, registro delle eccezioni DORA)
  - Parere RSSI **favorevole, favorevole con riserve** o sfavorevole; il richiedente può **modificare** la richiesta prima di qualsiasi parere e **ritirarla** durante la revisione (conservata per l'audit)
- Condivisione dell'accesso per analisi con permessi individuali
- Dashboard di amministrazione: gestione utenti (perimetro dell'organizzazione), creazione account, sospensione, log di audit
- **Recupero (cestino)**: un'analisi eliminata da un utente resta ripristinabile da un amministratore per **30 giorni** prima della cancellazione definitiva

### 📈 Maturità — profili obiettivo CMMI

Modulo attivabile per organizzazione (disattivato per impostazione predefinita). La maturità è uno **strato della conformità**: stesso framework, stessi punti di controllo, stesse azioni — la conformità dice se un controllo è rispettato, la maturità a quale livello si trova l'organizzazione e quale persegue.

- **Scala CMMI da 0 a 5** (Incompleto → In ottimizzazione), etichette e definizioni **modificabili dall'ADMIN** nella configurazione
- **Livello obiettivo globale** (la «dichiarazione di propensione», RAS) e un obiettivo specifico per punto se necessario
- **Cruscotto** (lettura RAD): maturità media attuale e obiettivo, lacune per dominio, lacune maggiori, azioni aperte e in ritardo, ultima revisione
- Qualsiasi framework attivo può avere un profilo: **NIST CSF 2.0**, **NCSC CAF v4.0**, ISO 27001, DORA, framework personalizzati…
- Una lacuna diventa un'**azione del piano d'azione unificato**, condivisa con la conformità (senza duplicati); cronologia per punto, export CSV

### 🧩 Analisi di progetto 360

Rischio operativo completo di un progetto, approccio **ISO 31000:2018**: questionario di qualificazione su **sei domini** (cyber, IT — architettura e manutenzione —, progetto, business, frode, esternalizzazione) che propone i rischi da studiare; rischi classificati per dominio; **importazione dei rischi da un’analisi cyber esistente** (EBIOS RM, ISO/IEC 27005, NIST SP 800-30); **cruscotto per dominio**; approvazione da parte di **RSSI e Risk Manager** (due pareri distinti). I progetti si avviano dalla scheda **Progetti** (modulo «Progetti 360», attivo per impostazione predefinita, regolabile in Configurazione → Funzionalità); il questionario è **precompilato a partire dai dati esistenti** (analisi cyber, registro TIC, processi, registro GDPR, DORA) e vengono proposti i rischi del registro, senza creare duplicati. Un progetto può inoltre **essere il punto di partenza di un'analisi cyber** (pulsante nella scheda Progetti o selettore alla creazione), e il **cruscotto GRC** monitora avanzamento, scadenze, validazione CISO + Risk Manager e rischi elevati di tutti i progetti.

- **Creazione strutturata**: nome, obiettivi, data di messa in servizio, settore, **sottosettori** e **pattern di architettura del SI**; rischi e piani d’azione presenti per impostazione predefinita in ogni progetto (configurabili dall’organizzazione).
- **Rischi tipo da importare** nella fase di identificazione: catalogo completo raggruppato per origine (registro dell’organizzazione, sottosettori, architettura, settore, rischi comuni a tutti), contesto modificabile sul posto, caselle di selezione e importazione raggruppata.
- **Pagina del progetto**: meteo impostato dal capo progetto, indicatori, matrice **lordo / attuale / residuo** filtrabile per categoria, rischi numerati **R1, R2…** in modo stabile (matrice, piani d’azione, esportazione), piani d’azione per priorità modificabili (responsabile, scadenza, stato, priorità a colori), curva dei piani rimanenti rispetto alla messa in servizio, convalida e accettazione dei residui sulla pagina.
- **Esportazione PowerPoint** della revisione del progetto: copertina, sintesi esecutiva, mappe attuale e residua, avanzamento dei piani.
- **Progetti e analisi cyber collegati** nei due sensi («Associa un’analisi cyber», «Associa un progetto»), con cambio di vista; elenchi delle analisi e dei progetti in **vista dettagliata o elenco semplice**.

### 🤝 Terze parti: servizi, entità e contratti

- **Servizi e attori terzi**: ogni parte interessata studiata in un’analisi (servizio reso, dipendenza, attore dell’ecosistema), consolidata su tutte le analisi, con la sua minaccia e la sua zona.
- **Entità di terze parti**: la persona giuridica (LEI, paese, alias) che eroga questi servizi; collega i servizi di terze parti delle analisi ai **contratti del registro ICT** e alle sue offerte e utilizzi. Creazione senza duplicati, fusione con anteprima, corrispondenze proposte (LEI, nome, alias) ma mai applicate senza un clic.
- **Importazione delle entità dai servizi di terze parti**, **grafo dei collegamenti** di un’entità (servizi di terze parti ↔ entità ↔ contratti), collegamento e scollegamento di servizi di terze parti e contratti.
- **Registro delle informazioni sulle TIC** (DORA, art. 28, paragrafo 3): importazione guidata dei contratti (CSV / Excel), contratti di gruppo proposti alle controllate e da esse confermati, copertura delle offerte per contratto.

### 🧭 Governance del rischio

- **Propensione al rischio (RAS / RAD)**: dichiarazione di propensione (soglie per categoria, maturità obiettivo) e cruscotto (rischi oltre la propensione, lacune di maturità, KRI in allerta) con indicatori di stato
- **Test di resilienza operativa digitale (DORA, articoli da 24 a 26)**: programma annuale, tipi di test ufficiali, rilievi, funzioni essenziali o importanti, scadenza del TLPT e **relazione in merito al riesame del quadro per la gestione dei rischi informatici** (articolo 6, paragrafo 5) in Word
- **Processo della mappa dei rischi**: l’approccio spiegato passo dopo passo, modificabile dalla governance, con lo stato di revisione della mappa

### 📊 Esportazione e reporting

- Esportazione **PDF** strutturata su più pagine (sintesi esecutiva, KPI, workshop, misure, appendici metodologiche)
- Esportazione **Excel (.xlsx)** con tutti i dati tabellari per foglio
- Esportazione **JSON** (backup completo, reimportabile) e **CSV** (dati tabellari)
- Importazione di analisi da JSON o CSV
- **Pacchetti per i comitati** (PDF) con un **banner «livello di rischio complessivo»** (semaforo MAGGIORE / MODERATO / MINORE) e una **heatmap** di rischio (gravità × probabilità) — il messaggio di un dossier a colpo d'occhio

### 🗄️ Protezione dei dati (DPO / GDPR)

- **Registro delle attività di trattamento (RoPA — GDPR art. 30)**: registro per organizzazione riservato al **DPO**, con **controllo di completezza** (finalità, categorie di persone/dati, destinatari, periodo di conservazione, misure di sicurezza, garanzie per il trasferimento extra-UE)
- **Supporto alla decisione DPIA (art. 35)**: rilevamento automatico dei trattamenti che richiedono una valutazione d'impatto (dati particolari art. 9, monitoraggio sistematico su larga scala)
- **Trattamenti tipo da importare** riga per riga (registro modello semplificato, 5 lingue)

### 🤖 Registro IA — algoritmi e sistemi di intelligenza artificiale

Modulo attivabile per organizzazione (disattivato per impostazione predefinita), riservato alla governance (ADMIN, CISO, Risk Manager, Conformità, DPO).

- Scheda per sistema: finalità, fornitore, dati utilizzati (comprese le categorie particolari), supporto alla decisione o decisione automatizzata, sorveglianza umana, controlli di distorsioni e deriva, **revisione annuale** (ritardo segnalato), collegamento all’analisi dei rischi e alla DPIA.
- **Classificazione indicativa** ai sensi del **regolamento (UE) 2024/1689** (regolamento sull’intelligenza artificiale) — probabile alto rischio (allegato III), obblighi di trasparenza (art. 50) o da qualificare — sempre presentata come **da verificare** con il consulente legale o il DPO.
- **Sistemi tipo da importare** (assistente di IA generativa, agente conversazionale, preselezione delle candidature, rilevamento delle frodi, valutazione del merito creditizio…), 5 lingue.

### 🔌 Interoperabilità e API

- **API pubblica v1** (REST, autenticazione tramite chiave — Bearer): lettura del **registro dei rischi**, dei **controlli** e degli **incidenti**; specifica **OpenAPI** integrata
- **Importazione massiva** tramite API (registro dei rischi, controlli), con segnalazione degli errori per riga
- **Webhook in uscita firmati** (HMAC): notifica a un sistema esterno (SOAR/SIEM/ITSM) al verificarsi di eventi (rischio creato, incidente dichiarato…), con ritentativi e protezione anti-SSRF
- **SSO OIDC + SCIM** (vedi *Sicurezza*) per collegare l'autenticazione e il provisioning alla directory aziendale

### 🤖 Assistenti IA (server MCP)

Un assistente IA (Claude, Codex, Mistral Vibe…) si collega ad ACRA tramite il **Model Context Protocol** con una
chiave dell'organizzazione. **Legge** il contesto, chiede le **raccomandazioni calcolate da ACRA** (senza IA esterna)
e **propone**; **nulla viene scritto senza validazione umana** (menu *Proposte MCP*, con i diritti abituali di ogni
ruolo). Disattivato per impostazione predefinita: interruttore d'istanza (super amministratore) e d'organizzazione
(amministratore).

- **Lettura**: quadri di riferimento e requisiti, tassonomia dei rischi, esempi per settore, sottosettori e pattern di
  architettura del SI, catalogo settoriale, postura di rischio, analisi e progetti 360, regimi di notifica degli
  incidenti, campi DORA, test di resilienza
- **Raccomandazioni**: rischi e scenari, piano di controllo
- **Proposte**: progetto 360; **nuova analisi** redatta a partire da un'espressione dei bisogni o **ripresa di
  un'analisi esistente** (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30); **PSSI** importata come quadro di
  misure, documento della biblioteca e monitoraggio della conformità; rischi (valutazioni lorda / attuale / residua,
  misure e piani), misure, piani d'azione, valutazioni di conformità, importazione in un'analisi esistente
- **Attività MCP** (amministratore): chiavi MCP e relativo stato, chiamate ed errori su 30 giorni, strumenti più
  usati, proposte per chiave, creazione di una chiave con il solo diritto `mcp` e il comando di connessione,
  **revoca immediata**
- Isolamento rigoroso per organizzazione, registrazione di ogni chiamata (`MCP_TOOL_INVOKED`) e di ogni decisione,
  120 chiamate al minuto per chiave

```bash
claude mcp add --transport http acra https://<instance>/api/mcp --header "Authorization: Bearer $ACRA_MCP_KEY"
```

Guida di connessione per un assistente (chiave, trasporto, strumenti, errori, in francese):
[`docs/mcp-clients.md`](docs/mcp-clients.md).

### 🌐 UX e accessibilità

- Interfaccia in **5 lingue**: Français · English · Deutsch · Español · Italiano
- **Salvataggio automatico** a ogni modifica (nessuna perdita di dati)
- **Autocompletamento** dei campi ripetitivi (organizzazione, sorgenti di rischio, parti interessate, misure, valori aziendali, beni di supporto, entità) a partire dai valori già inseriti nel perimetro — uniforma le etichette e riduce la ridigitazione
- **Valori predefiniti intelligenti**: organizzazione precompilata in una nuova analisi; **scadenza delle azioni calcolata in base alla priorità** (Critica / Maggiore / Moderata), tempi configurabili per organizzazione; framework di riferimento **preselezionati in base al settore**
- Dashboard con KPI, grafici, avvisi sui rischi critici, ricerca globale
- Tema chiaro / scuro / automatico
- Conforme a RGAA: navigazione da tastiera, ARIA, contrasti accessibili

---

## 🎬 Demo

![Demo ACRA — pagina iniziale, dashboard e moduli principali](docs/screenshots/acra-demo.gif)

## 📸 Anteprima dell'interfaccia

| | Tema chiaro | Tema scuro |
|---|---|---|
| **Pagina iniziale** | ![](docs/screenshots/accueil-light.png) | ![](docs/screenshots/accueil-dark.png) |
| **Piani d'azione** | ![](docs/screenshots/plans-action-light.png) | ![](docs/screenshots/plans-action-dark.png) |
| **Scheda di un'azione (origini e adeguamenti)** | ![](docs/screenshots/plan-fiche-light.png) | ![](docs/screenshots/plan-fiche-dark.png) |
| **Roadmap** | ![](docs/screenshots/plan-feuille-light.png) | ![](docs/screenshots/plan-feuille-dark.png) |
| **Dashboard** | ![](docs/screenshots/dashboard-light.png) | ![](docs/screenshots/dashboard-dark.png) |
| **Le mie analisi** | ![](docs/screenshots/analyses-light.png) | ![](docs/screenshots/analyses-dark.png) |
| **Workshop 1 — Inquadramento e base** | ![](docs/screenshots/atelier1-light.png) | ![](docs/screenshots/atelier1-dark.png) |
| **Workshop 5 — Trattamento del rischio** | ![](docs/screenshots/atelier5-light.png) | ![](docs/screenshots/atelier5-dark.png) |
| **Mappatura dei rischi** | ![](docs/screenshots/risques-light.png) | ![](docs/screenshots/risques-dark.png) |
| **Workshop 3 — Mappa dell'ecosistema** | ![](docs/screenshots/ecosystem-radar-light.png) | ![](docs/screenshots/ecosystem-radar-dark.png) |
| **Progetto 360** | ![](docs/screenshots/projet-360-light.png) | ![](docs/screenshots/projet-360-dark.png) |
| **Incidenti e perdite** | ![](docs/screenshots/grc-incidents-light.png) | ![](docs/screenshots/grc-incidents-dark.png) |
| **Conformità** | ![](docs/screenshots/grc-conformite-light.png) | ![](docs/screenshots/grc-conformite-dark.png) |
| **Maturità** | ![](docs/screenshots/maturite-light.png) | ![](docs/screenshots/maturite-dark.png) |
| **Configurazione (scale e matrice)** | ![](docs/screenshots/configuration-light.png) | ![](docs/screenshots/configuration-dark.png) |
| **Amministrazione** | ![](docs/screenshots/admin-light.png) | ![](docs/screenshots/admin-dark.png) |
| **Registro di audit** | ![](docs/screenshots/admin-audit-light.png) | ![](docs/screenshots/admin-audit-dark.png) |

---

## 🏛️ Modulo GRC — Governance, Rischi e Conformità

Oltre all'analisi dei rischi (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30), ACRA integra una **base GRC completa** strutturata secondo il modello delle **tre linee di difesa**, pensata per le entità regolamentate (banche, assicurazioni, sanità) e allineata a **DORA**, **NIS2** e **ISO/IEC 27001/27002**. Ogni modulo è attivabile per organizzazione; la navigazione passa automaticamente alla «modalità GRC» non appena un modulo di 2ª/3ª linea è attivo.

Cinque menu: **Pilotaggio**, **Gestione dei rischi**, **Registri** (rischi, processi, incidenti, ICT, GDPR, IA),
**Conformità** e **Regolamentare** (DORA, seguito del regolatore, test di resilienza, report) — un sesto, **Controllo e audit**, appare se questi moduli sono attivati.

**Contenuti settoriali**: cataloghi di processi, rischi, controlli tipo, KRI e missioni di audit per settore (banca,
assicurazione, mutue, sanità, protezione sociale, settore pubblico, industria, difesa, istruzione, agricoltura,
immobiliare, media, turismo, associazioni…) e per **pattern di architettura del SI** (24 pattern: esposizione, zone,
interconnessioni, amministrazione, postazioni), importabili riga per riga con la loro provenienza. L’amministratore può
**ridurre l’elenco dei settori proposti** alla propria organizzazione.

> Gli screenshot seguenti provengono dal **set di dati demo realistico** (settore bancario), ancorato a minacce pubbliche (ENISA Threat Landscape). Caricabile e poi eliminabile: `npm run db:seed:demo` / `npm run db:seed:demo:purge` (in Docker: `docker compose exec app node .seed-runtime/seed-demo-realistic.cjs`, `--purge` per rimuoverlo).

### 📊 Pilotaggio GRC — cruscotto consolidato

Vista direzionale che aggrega, per sottoalbero di organizzazioni, la **postura di rischio** e l'avanzamento dei piani d'azione: registro (alti/medi/bassi), perdite nette (LDC), incidenti aperti, tasso di conformità, anomalie di controllo, constatazioni critiche, appetito, KRI e incidenti **TIC gravi DORA**. Generazione con un clic dei **pacchetti per i comitati** e del **rapporto di controllo interno** (PDF/PPTX).

<img src="docs/screenshots/grc-pilotage-light.png" width="49%"> <img src="docs/screenshots/grc-pilotage-dark.png" width="49%">

### 📚 Framework e requisiti — conformità *dimostrata*

I **framework forniti** (ISO 27001, NIST CSF/800-53, CIS, ANSSI, HDS, PCI-DSS, DORA, IEC 62443, SOC 2, RGS, ReCyF…) e i vostri **framework propri** (PSSI, politiche interne) declinati in **punti di controllo controllabili e verificabili**. Una **politica di sicurezza predefinita** (base DORA + ISO 27001/27002, con le sue missioni) si inizializza con un clic. La **copertura** di ogni requisito è **derivata dai controlli reali** e dalle constatazioni di audit — la conformità è *dimostrata*, non solo dichiarata.

<img src="docs/screenshots/grc-referentiels-light.png" width="49%"> <img src="docs/screenshots/grc-referentiels-dark.png" width="49%">

La **copertura derivata** di un framework: lo stato di ogni requisito (conforme / parziale / anomalia / non coperto) è calcolato a partire dai **controlli reali** che lo coprono e dalle constatazioni di audit — qui la PSSI di StarBank coperta dai controlli permanenti.

### 🚨 Incidenti e perdite — reporting DORA (art. 19)

Dichiarazione in 1ª linea, qualificazione in 2ª linea, perdite in logica **LDC** (lordo, recuperi, netto). Ogni incidente è **classificato automaticamente secondo DORA** (minore / significativo / grave); per gli incidenti gravi, le **scadenze di notifica dell'art. 19** (iniziale / intermedia / finale) sono calcolate e monitorate, e il **registro ITS** è esportabile.

- **Notifiche**: un’unica schermata per DORA (campi ed elenchi di valori del glossario ufficiale, integrazioni dell’allegato I del regolamento di esecuzione (UE) 2025/302, esportazione Excel e JSON) e gli altri regimi attivati — NIS2, GDPR art. 33 (rubriche, esportazione), CRA art. 14, SEC 8-K, NYDFS 500.17, HIPAA, autorità bancarie statunitensi (36 h), FTC — con termini in giorni o giorni lavorativi, scheda informativa per regime e solleciti; lo strumento non trasmette nulla all’autorità.
- **Incidenti tipo** (catalogo di 28 incidenti cyber e non cyber, adattato ai settori dell’organizzazione) per precompilare una notifica; un incidente può riguardare **più rischi** del registro.
- **Eliminazione recuperabile**: un incidente eliminato può essere ripristinato tale e quale da un amministratore per 30 giorni (tracce di audit e SIEM).

<img src="docs/screenshots/grc-incidents-light.png" width="49%"> <img src="docs/screenshots/grc-incidents-dark.png" width="49%">

### ✅ Controllo permanente (N1/N2) & 🔎 Audit interno (3ª linea)

Biblioteca di **controlli permanenti** collegati alla maglia (rischio / processo / requisito di framework), eseguiti periodicamente, con **efficacia osservata** (ciclo RCSA) e **campagne di controllo N1**. In 3ª linea, l'**audit interno** pianifica missioni, formula **constatazioni** (criticità + raccomandazione) e ne segue la risoluzione; le raccomandazioni del **regolatore** (ACPR/BCE) sono monitorate nello stesso flusso.

> 🚧 Moduli **in fase di arricchimento**, attivabili dall'amministratore: da valutare prima di un uso corrente.

### 🛡️ Conformità & 🗂️ Biblioteca documentale

Monitoraggio della **conformità** per framework (heatmap multi-organizzazione, esportazione **SoA** CSV/PDF) e **biblioteca documentale** GRC (PSSI, strategie, politiche): deposito versionato, collegato a un framework / rischio / organizzazione, download autenticato.

<img src="docs/screenshots/grc-conformite-light.png" width="49%"> <img src="docs/screenshots/grc-conformite-dark.png" width="49%">

<img src="docs/screenshots/grc-documents-light.png" width="49%">

### 📄 Produzioni regolamentari pronte all'uso

- **RAS** — Risk Appetite Statement (PDF)
- **SoA** — Statement of Applicability / dichiarazione di applicabilità (PDF)
- **Pacchetti per i comitati** — Rischi / Conformità / Incidenti (PDF)
- **Rapporto annuale di controllo interno** — 3 linee di difesa + sezione resilienza DORA (PDF **e PPTX**)
- **Registro DORA ITS** degli incidenti gravi (art. 19) e **registro informativo dei terzi TIC** (art. 28) — CSV
- **Cartografia dei rischi** (PDF)

---

## 🚀 Avvio rapido (Docker)

**Non è richiesta alcuna installazione locale di Node, npm o Prisma**: l'immagine Docker
include tutte le dipendenze e il client Prisma, e applica le migrazioni
automaticamente all'avvio (servizio `migrator`).

```bash
git clone https://github.com/bdudout/acra.git
cd acra
make setup        # genera .env + secret casuali (interattivo)
docker compose up -d
```

> Niente `make`? Usa direttamente: `./scripts/setup.sh` (o `npm run setup`).
> Installazione automatizzata / CI (nessuna domanda): `./scripts/setup.sh --auto`.
> **Windows**: veda la sezione [🪟 Windows](#-windows) (installer di prova con un doppio clic, oppure installazione dal codice con WSL).

`setup.sh` genera per te secret robusti (`NEXTAUTH_SECRET`, password PostgreSQL,
`SECRETS_ENCRYPTION_KEY`) e **rigenera solo i valori mancanti** se rilanciato
(dettagli nella sezione «Installazione dettagliata» più sotto).

**L'applicazione è disponibile su http://localhost:3000.**
Crea il tuo account su `/auth/register` — **il primo account creato diventa
automaticamente SUPER-AMMINISTRATORE di istanza**.

Per caricare i dati dimostrativi (facoltativo, mai in produzione):

```bash
docker compose exec app node .seed-runtime/seed.cjs
# Account demo creato: admin@chu-metropole.fr / Acra@Admin2024!
# ⚠️ Solo per test — modifica/elimina questo account prima di qualsiasi messa in produzione
```

---

## 🪟 Windows

**Provare l'ultima versione stabile, senza compilare nulla**: scarichi
[`scripts/windows/Installer-ACRA.bat`](scripts/windows/Installer-ACRA.bat) («Download raw file») e faccia doppio clic.
Installa Docker Desktop se necessario, scarica l'immagine pubblicata della release, genera i segreti, crea un account
amministratore di prova e apre http://localhost:3000. Guida per il tester (in francese):
[docs/installation-windows-testeur.md](docs/installation-windows-testeur.md).

**Installare dal codice sorgente:**

| Prerequisito | Perché |
|---|---|
| Windows 10 22H2 o 11, 64 bit, virtualizzazione attivata nel BIOS | Docker Desktop si basa su WSL 2 |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (motore WSL 2) | container di database e applicazione |
| Una distribuzione **WSL** (consigliato) o [Git for Windows](https://git-scm.com/download/win) (Git Bash) | `scripts/setup.sh` e gli script di esercizio sono bash; `make` non esiste su Windows |
| 8 GB di RAM sul computer, di cui 4 GB assegnati a Docker | la costruzione dell'immagine (Next.js) richiede da sola ≈ 2 GB |

```bash
# In un terminale WSL (o Git Bash)
git clone https://github.com/bdudout/acra.git && cd acra
./scripts/setup.sh --auto
docker compose up -d
docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN
```

I fine riga degli script sono imposti in LF da `.gitattributes`: un clone recente funziona senza modifiche. Se una
copia vecchia mostra `$'\r': command not found`, cloni di nuovo o esegua `sed -i 's/\r$//' scripts/*.sh`.

---

## 📦 Installazione dettagliata

### Prerequisiti

| Strumento | Versione minima | Note |
|-----------|-----------------|------|
| Docker Desktop | 4.x | o Docker Engine + Compose v2 |
| Memoria | 4 GB assegnati a Docker (costruzione dell'immagine) | 8 GB sul computer; l'applicazione da sola gira con 1 GB |
| Porte libere | 3000 (e 5432, pubblicata solo su 127.0.0.1) | configurabili in `docker-compose.yml` |

> **Senza Docker** (sviluppo locale): richiesti Node.js 20+ e PostgreSQL 14+ — vedi [Sviluppo locale](#-sviluppo-locale).

---

### Passo 1 — Clonare il repository

```bash
git clone https://github.com/bdudout/acra.git
cd acra
```

---

### Passo 2 — Configurare l'ambiente (automatizzato)

Lo script di setup crea il file `.env` e **genera secret robusti**. È
**idempotente**: rilanciato, conserva i valori già definiti e completa solo ciò che manca.

```bash
./scripts/setup.sh          # interattivo (chiede l'URL pubblico)
# oppure, senza alcuna interazione (secret casuali, URL predefinito):
./scripts/setup.sh --auto
```

Lo script compila automaticamente:

| Variabile | Ruolo | Generato da setup.sh |
|-----------|-------|:---:|
| `NEXTAUTH_SECRET` | Firma delle sessioni JWT | ✅ casuale (48 B) |
| `POSTGRES_PASSWORD` | Password PostgreSQL | ✅ casuale (32 car.) |
| `SECRETS_ENCRYPTION_KEY` | Cifratura AES-256-GCM dei secret nel DB (OIDC, SMS, SMTP) | ✅ casuale (48 B) |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Chiave delle Server Functions di Next.js, letta alla costruzione dell'immagine: stabile da una build all'altra (precauzione in istanza singola, obbligatoria in multi-istanza) | ✅ base64 di 32 B, **mai rigenerata** (nemmeno con `--force`) |
| `AUDIT_CHAIN_KEY` | Chiave di concatenamento del registro di audit (HMAC-SHA256): conservarla in un vault e salvarla insieme ai segreti; **non cambiarla mai** (le voci già sigillate diventerebbero non verificabili). Assente in produzione: avviso all'avvio | ✅ base64 di 32 byte, **mai rigenerata** (nemmeno con `--force`) |
| `DATABASE_URL` | Connessione Prisma | ✅ derivata dalle variabili PostgreSQL |
| `POSTGRES_USER` / `POSTGRES_DB` | Identità del database | `acra_user` / `acra_rm` |
| `NEXTAUTH_URL` | URL pubblico | richiesto (predefinito `http://localhost:3000`) |

> **Multi-istanza (alta disponibilità)**: `./scripts/setup.sh --profil ha` (o `--profil ha --auto` con i parametri nell'ambiente) genera la chiave delle Server Functions e la password Redis, chiede il database esterno, lo storage S3 e Redis, **convalida prima di scrivere** il `.env` (permessi `600`) e verifica con `docker compose … config`. Procedura completa (in francese): [docs/deploiement-haute-disponibilite.md § 6](docs/deploiement-haute-disponibilite.md#6-procédure-de-déploiement).

> **Configurazione manuale** (alternativa): `cp .env.example .env` poi sostituisci
> tutti i valori `CHANGEZ_MOI`. Genera un secret con `openssl rand -base64 48`.
>
> ⚠️ **Produzione**: `NEXTAUTH_URL` deve essere **HTTPS**. Non fare mai commit di `.env`
> (già in `.gitignore`). Se `SECRETS_ENCRYPTION_KEY` cambia, i secret già cifrati nel
> database dovranno essere reinseriti nell'interfaccia di amministrazione.

---

### Passo 3 — Avviare i servizi

```bash
docker compose up -d
```

Docker avvia 4 servizi:
- **`db`** — PostgreSQL 16 (porta 5432, pubblicata solo su `127.0.0.1`)
- **`migrator`** — esegue `prisma migrate deploy` all'avvio (poi si arresta)
- **`app`** — Applicazione Next.js (porta 3000)
- **`backup`** — backup automatici di PostgreSQL (rotazione 7 giorni)

Verificare che tutto sia operativo:

```bash
docker compose ps
# Tutti i servizi devono essere in stato "running" (tranne migrator: "exited 0")

curl http://localhost:3000/api/health
# {"status":"ok","db":"connected","timestamp":"..."}
```

---

### Comandi utili

```bash
# Vedere i log in tempo reale
docker compose logs -f app

# Arrestare i servizi
docker compose down

# Arrestare E rimuovere i volumi (cancella il database)
docker compose down -v

# Ricostruire dopo modifiche al codice
docker compose up -d --build

# Accedere al database via psql (usa le credenziali del container)
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'

# Eseguire un seed di dati dimostrativi
docker compose exec app node .seed-runtime/seed.cjs

# Lanciare le migrazioni manualmente
docker compose exec app npx prisma migrate deploy
```

---

### Aggiornamento

Due canali:
- **stable** — ultima versione convalidata (branch `stable`, allineato all'ultima release pubblicata);
- **beta** — ultima versione convalidata + modifiche successive (branch `main`, versione `x.y.z-beta.n`).

```bash
scripts/update.sh stable   # oppure: scripts/update.sh beta
```

Lo script si rifiuta di procedere in presenza di modifiche locali, salva il database
(`backups/`), aggiorna il codice solo in fast-forward, ricostruisce, applica le
migrazioni e verifica lo stato; in caso di errore mostra il comando per tornare indietro.
Equivalente manuale: `git checkout stable && git pull && docker compose up -d --build`.

**Pulsante «Aggiorna»** (Amministrazione → Versione): un solo comando sul server, con
l'utente che gestisce Docker:

```bash
scripts/update-agent.sh --install     # aggiunge il job cron; in produzione: --install -f docker-compose.yml -f docker-compose.production.yml
```

L'applicazione non esegue alcun comando: deposita una richiesta che l'agente esegue
(backup, aggiornamento, ricostruzione, controllo dello stato). Disinstallazione:
`scripts/update-agent.sh --uninstall`.

**Istanza precedente alla v1.0.3** (senza questi script): un aggiornamento manuale, una
sola volta; poi subentrano il pulsante e `scripts/update.sh`:

```bash
git fetch origin && git checkout stable && git pull   # oppure restare su main per la beta
scripts/update-agent.sh --install                      # facoltativo: attiva il pulsante
docker compose up -d --build
```

**Punto di ripristino e rollback automatico.** Prima di modificare qualsiasi cosa, l'aggiornamento arresta l'applicazione e crea un **punto di ripristino verificato** (`scripts/acra-snapshot.sh`: dump del database in formato custom, documenti, checksum, clone del database per un ripristino rapido). Se migrazione, avvio o controllo di integrità falliscono, il **rollback è automatico** (codice, database, documenti) e l'esito compare in Amministrazione → Versione, che elenca anche i punti e offre **«Torna a questo punto»** (per confermare si digita la versione). Variabili: `ACRA_BACKUP_DIR`, `ACRA_SNAPSHOT_KEEP`, `ACRA_BACKUP_AGE_RECIPIENT` (cifratura `age`), `ACRA_FAILED_DB_RETENTION_DAYS`. Spazio su disco necessario: circa 2 × il database + i documenti. Procedura manuale: `docs/runbook-exploitation.md` § 6.

---

### Backup e ripristino

I backup di PostgreSQL sono automatizzati in `docker-compose.yml` (numero di copie conservate: `BACKUP_KEEP`, 7 per impostazione predefinita).
**Amministrazione → Versione** pianifica **backup giornalieri, settimanali e mensili** (3 copie per impostazione predefinita,
stima dello spazio necessario), propone «Esegui backup ora» e sorveglia la **copia esterna** dei punti di ripristino
(directory, comando o storage compatibile S3); **Amministrazione → Archiviazione** segue lo spazio occupato e libera la cache
senza impatto. Procedure: `docs/runbook-exploitation.md`.

```bash
# Backup manuale
docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup_$(date +%Y%m%d).sql

# Ripristino
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"' < backup_20240115.sql
```

---

## 🔧 Sviluppo locale

Per contribuire o personalizzare ACRA senza Docker:

### Prerequisiti

- **Node.js** 20+ (`node --version`)
- **PostgreSQL** 14+ (o Docker solo per il DB)
- **npm** 10+

### Installazione

```bash
# 1. Clonare il repository
git clone https://github.com/bdudout/acra.git
cd acra

# 2. Installare le dipendenze (genera anche il client Prisma via postinstall)
npm install

# 3. Avviare PostgreSQL via Docker (l'opzione più semplice)
docker run -d --name acra-db \
  -e POSTGRES_USER=acra_user \
  -e POSTGRES_PASSWORD=acra_secret \
  -e POSTGRES_DB=acra_rm \
  -p 5432:5432 postgres:16-alpine

# 4. Configurare l'ambiente (genera .env con i secret)
./scripts/setup.sh --auto
# In locale senza Docker per l'app, punta il DB su localhost:
sed -i 's/@db:5432/@localhost:5432/' .env

# 5. Applicare le migrazioni e generare il client Prisma
npx prisma migrate deploy
npx prisma generate

# 6. (Facoltativo) Caricare i dati dimostrativi
npx prisma db seed

# 7. Avviare in modalità sviluppo (hot reload)
npm run dev
```

L'applicazione è disponibile su **http://localhost:3000**

### Script disponibili

```bash
npm run dev          # Server di sviluppo (hot reload)
npm run build        # Build di produzione
npm run start        # Server di produzione (dopo il build)
npm run setup        # (Ri)genera il file .env (secret mancanti)
npm test             # Test unitari Vitest (una volta)
npm run test:watch   # Test in modalità watch
npm run test:coverage # Report di copertura
npx tsc --noEmit     # Verifica TypeScript senza compilazione
```

### Flusso TDD

> **TDD obbligatorio**: ogni nuova funzionalità deve essere accompagnata da un test scritto *prima* dell'implementazione. Vedi [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
# 1. Scrivere il test (deve fallire)
# → src/__tests__/unit/lib/mia-feature.test.ts

# 2. Lanciare in watch per vedere il rosso
npm run test:watch

# 3. Implementare fino al verde
# 4. Refactoring
```

---

## 🏗️ Architettura

```
ebios-rm/
├── src/
│   ├── app/                          # Pagine Next.js (App Router)
│   │   ├── page.tsx                  # Landing page
│   │   ├── dashboard/                # Dashboard KPI
│   │   ├── analyses/                 # Elenco, creazione, dettaglio
│   │   │   └── [id]/atelier/[num]/  # I 5 workshop EBIOS RM
│   │   ├── risques/                  # Vista globale dei rischi
│   │   ├── actions/                  # Piano d'azione globale (filtri)
│   │   ├── auth/                     # Login / Register / Reset
│   │   ├── admin/                    # Amministrazione (solo ADMIN)
│   │   │   ├── users/                # Gestione utenti
│   │   │   ├── security/             # Politica MFA, SSO, password
│   │   │   ├── audit/                # Registro di audit
│   │   │   └── config/               # Configurazione organizzazione
│   │   ├── configuration/            # Scale, matrice, framework
│   │   └── profile/                  # Profilo, lingua, tema
│   │   └── api/                      # Route API REST (Next.js)
│   ├── components/
│   │   ├── workshops/                # Atelier1.tsx → Atelier5.tsx
│   │   ├── Navbar.tsx                # Navigazione principale + ricerca
│   │   ├── RiskMatrix.tsx            # Matrice dei rischi interattiva
│   │   ├── WorkshopProgress.tsx      # Barra di avanzamento dei workshop
│   │   ├── EbiosGuide.tsx            # Guida interattiva EBIOS RM
│   │   ├── FrameworkControlsPanel.tsx # Pannello misure multi-framework
│   │   └── AnalysesChart.tsx         # Grafici della dashboard
│   └── lib/
│       ├── ebios-data.ts             # Libreria EBIOS RM (suggerimenti)
│       ├── frameworks-data.ts        # Controlli ISO 27001, NIST, CIS…
│       ├── permissions.ts            # Matrice RBAC centralizzata
│       ├── logger.ts                 # Log strutturati Winston + audit trail
│       ├── useAutoSave.ts            # Hook React di salvataggio automatico
│       ├── password-policy.ts        # Validazione della politica password
│       ├── prisma.ts                 # Client Prisma singleton
│       └── i18n/                     # Traduzioni (fr/en/de/es/it)
├── prisma/
│   ├── schema.prisma                 # Modello dati PostgreSQL
│   └── migrations/                   # Migrazioni SQL versionate
├── src/__tests__/                    # Test unitari Vitest
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

### Stack tecnico

| Livello | Tecnologia | Versione |
|---------|------------|----------|
| Framework | Next.js App Router (Server + Client Components) | 16 |
| Linguaggio | TypeScript strict | 5 |
| Database | PostgreSQL | 16 |
| ORM | Prisma | 5 |
| Autenticazione | NextAuth.js (credentials + JWT) | 4 |
| UI | Tailwind CSS | 4 |
| Esportazione PDF | @react-pdf/renderer (server-side) | — |
| Esportazione Excel | ExcelJS | — |
| Test | Vitest + Testing Library | — |
| Log | Winston (JSON strutturato) | — |
| Deployment | Docker + Docker Compose | — |

---

## 🔒 Sicurezza

### Misure in atto

- Password con hash **bcrypt** (costo 12)
- Sessioni **JWT** firmate (`NEXTAUTH_SECRET`)
- Middleware di autenticazione Next.js su tutte le route protette
- **Header HTTP di sicurezza**: X-Frame-Options, CSP, X-Content-Type-Options, Referrer-Policy, HSTS
- Validazione degli input lato server: schemi **Zod** (autenticazione, policy di amministrazione) e **sanitizzatori per allowlist** su workshop e importazioni (anti mass-assignment, CWE-915)
- Isolamento dei dati per utente + RBAC per analisi
- **Audit trail completo** (tabella `AuditLog`) per tutte le azioni sensibili, esportabile in CSV
- Rate limiting sulle route di autenticazione
- **MFA** configurabile con finestra di sicurezza (auto-disattivazione se non confermata entro 60 min)
- **SSO** SAML 2.0 / OIDC configurabile

### Checklist di produzione

```bash
# 1. Generare tutti i secret (NEXTAUTH_SECRET, password PostgreSQL,
#    SECRETS_ENCRYPTION_KEY) con un solo comando — idempotente:
./scripts/setup.sh --auto

# 2. Definire l'URL pubblico HTTPS in .env
#    NEXTAUTH_URL=https://acra.miodominio.it   (HTTPS obbligatorio)

# 3. Posizionare dietro un reverse proxy HTTPS (Nginx, Caddy, Traefik + TLS)

# 4. NON caricare il seed demo in produzione. Se è stato fatto per errore:
#    accedi a /admin/users ed elimina/reimposta admin@chu-metropole.fr

# 5. Avviare e verificare l'health check
docker compose up -d
curl https://tuo-dominio.com/api/health
# {"status":"ok","db":"connected",...}
```

> Il **primo account** creato su `/auth/register` diventa **AMMINISTRATORE**.
> Crealo immediatamente dopo il deployment per evitare che un terzo si attribuisca
> quel ruolo (la registrazione è aperta per impostazione predefinita).

> È stato condotto un audit di sicurezza OWASP/WSTG completo sull'applicazione. Vedi il report in [docs/](./docs/).

---

## 📖 I 5 workshop EBIOS RM

| # | Workshop | Descrizione |
|---|----------|-------------|
| **W1** | Inquadramento e base di sicurezza | Perimetro, missioni, valori di business (criteri DICT), beni di supporto, eventi temuti, framework di sicurezza |
| **W2** | Fonti di rischio | Identificazione degli attaccanti, obiettivi mirati (coppie FR/OM), livelli di pertinenza P1/P2 |
| **W3** | Scenari strategici | Ecosistema, **mappa di minaccia delle parti interessate** (radar di pericolosità), percorsi di attacco, misure di sicurezza dell'ecosistema |
| **W4** | Scenari operativi | Azioni tecniche degli attaccanti, probabilità, link MITRE ATT&CK |
| **W5** | Trattamento del rischio | Strategie di trattamento (riduzione, trasferimento, rifiuto, accettazione), misure per framework, rischi residui, piano d'azione |

> **⚡ Metodo Flash (Club EBIOS)**: un percorso rapido W1 → W2 → W3 → W4 → W5, disponibile dalla dashboard. Conformemente all'approccio «Flash» del Club EBIOS, tutti i workshop vengono svolti in un'unica passata capitalizzando gli esempi e la base di sicurezza, concentrandosi sugli scenari più pertinenti (≈ 5 max). La scala e la matrice restano quelle configurate dall'amministratore. Ideale per una prima analisi o un contesto vincolato.

---

## 🗺️ Mappa di minaccia dell'ecosistema (Workshop 3)

ACRA implementa la **scheda metodo 5 di ANSSI / Club EBIOS** («stimare la pericolosità delle parti interessate») per prioritizzare i terzi dell'ecosistema: fornitori, prestatori, clienti, partner, regolatori.

Il livello di minaccia di un terzo si calcola a partire da **4 sotto-criteri** valutati su scale qualitative configurabili:

```text
              Dipendenza × Penetrazione             (esposizione, ↑ minaccia)
minaccia =  ───────────────────────────────────
              Maturità cyber × Fiducia               (affidabilità, ↓ minaccia)
```

I terzi sono posizionati su un **radar polare**: più un punto è vicino al centro, maggiore è la minaccia. Tre zone di **uguale ampiezza** — pericolo / controllo / sorveglianza — guidano la prioritizzazione (i terzi in pericolo o controllo sono *critici* e alimentano gli scenari strategici).

| Radar di minaccia | Schema di calcolo (aiuto integrato) |
|---|---|
| ![Radar di minaccia dell'ecosistema](docs/screenshots/ecosystem-radar-light.png) | ![Calcolo del livello di minaccia](docs/screenshots/ecosystem-formula-light.png) |

**Lettura del radar:**

- **Colore** del punto = affidabilità cyber (rosso bassa → verde alta)
- **Dimensione** del punto = esposizione (più grande = più esposto)
- **Anelli** = zone di minaccia (pericolo arancione · controllo giallo · sorveglianza verde)
- **★** = terzo contrassegnato come *critico* (manuale)
- **Etichetta** = nome breve modificabile (clic o **doppio clic** sul punto) o rif. `T1, T2…`
- Passando sopra un punto → dettaglio dei 4 sotto-criteri, esposizione/affidabilità e minaccia

**Terze parti di rango 2 / 3 (profondità dell'ecosistema)** — conformemente alla scheda metodo 5 del Club EBIOS, una terza parte critica può essere scomposta in **parti interessate connesse** (es. l'host di un fornitore, il subappaltatore di un partner). ACRA gestisce tre ranghi di profondità: da una terza parte critica, il pulsante **«+ PP connessa»** aggiunge una parte interessata di **rango 2**, a sua volta divisibile in **rango 3**. Nel radar, una casella **«Ranghi 2/3»** mostra queste terze parti connesse (nascoste per impostazione predefinita), attenuate e **collegate alla terza parte padre da una linea tratteggiata**, con prevenzione automatica delle sovrapposizioni di punti ed etichette. La sintesi esecutiva (PDF) resta focalizzata sulle terze parti di rango 1 per la leggibilità.

**Scale configurabili** — ogni livello dei 4 criteri (1→4 per impostazione predefinita) può essere rinominato in `Configurazione → Ecosistema`, con aggiunta/rimozione di livelli (solo ADMIN). Il radar si adatta automaticamente alla scala.

![Scale di pericolosità configurabili](docs/screenshots/ecosystem-scales-light.png)

**Vista trasversale Terzi** — la pagina **Terzi** aggrega le parti interessate di **tutte** le analisi, filtrabili per zona e criticità (★), per una gestione dei terzi (*third-party management*) a livello di organizzazione. Uno stesso terzo può comparire più volte (la sua pericolosità dipende dal perimetro analizzato).

![Vista trasversale dei terzi](docs/screenshots/tiers-light.png)

Il radar, le stelle di criticità e la tabella delle parti interessate (4 sotto-criteri + colonna *Critico*) sono presenti anche nell'**esportazione PDF**.

---

## 🏛️ Architettura sicura raccomandata (buone pratiche ANSSI)

ACRA tratta dati sensibili (analisi dei rischi, mappatura dell'ecosistema). Il deployment deve seguire i principi della **guida all'igiene informatica di ANSSI**: segmentazione, difesa in profondità, privilegio minimo, autenticazione forte, registrazione.

### Panoramica — architettura di distribuzione completa

Lo schema seguente riunisce i componenti di una distribuzione di produzione: accesso degli utenti e degli **assistenti IA (MCP)**, identità federata, **registrazione centralizzata** verso il SIEM e **backup esterno** verificato. I casi 1 e 2 descrivono poi l'esposizione di rete.

```mermaid
flowchart LR
  subgraph EXT["Utenti e strumenti"]
    U["Utenti<br/>(browser)"]
    IA["Assistenti IA<br/>locali o sovrani<br/>(Claude, Codex, Mistral…)"]
    IDP["IdP aziendale<br/>SSO OIDC + MFA"]
  end
  subgraph ZONE["Zona ACRA segregata"]
    RP["Reverse proxy TLS<br/>WAF, HSTS"]
    APP["ACRA (Next.js)<br/>RBAC 12 ruoli,<br/>audit trail"]
    MCP["Server MCP<br/>/api/mcp"]
    API["API v1 + webhook"]
    DB[("PostgreSQL<br/>rete privata")]
    DOC[("Documenti<br/>disco o S3")]
    AG["Agente host<br/>backup pianificati,<br/>aggiornamenti"]
    BK[("Punti di ripristino<br/>cifrati (age)")]
  end
  subgraph SOC["Esercizio e sicurezza"]
    SIEM["SIEM<br/>Splunk HEC, Elastic,<br/>syslog-HTTP…"]
    OFF[("Backup esterno<br/>cartella montata, comando<br/>o storage S3")]
    SOAR["SOAR / ITSM"]
  end
  U -->|HTTPS| RP --> APP
  IA -->|"HTTPS + chiave «mcp»"| RP --> MCP
  IDP -.->|"OIDC · SCIM"| APP
  APP --- MCP
  APP --- API
  APP --> DB
  APP --> DOC
  APP -->|"eventi di audit JSON<br/>per categoria"| SIEM
  API -->|"webhook firmati HMAC"| SOAR
  AG -->|"giornaliero / settimanale / mensile"| BK
  BK -->|"copia verificata"| OFF
```

**Assistenti IA (MCP)** — ACRA non incorpora alcuna IA. Un assistente si collega a `/api/mcp` con una chiave dell'organizzazione limitata al diritto `mcp`, creata e **revocabile** dall'amministratore (pagina *Attività MCP*). Legge, si basa sulle raccomandazioni calcolate da ACRA e **propone**: nulla viene scritto senza validazione umana. Preferire un modello **locale o sovrano** per i dati sensibili: le risposte degli strumenti vengono inviate al fornitore dell'assistente. Guida (in francese): [`docs/mcp-clients.md`](docs/mcp-clients.md).

**Registrazione centralizzata** — ogni azione sensibile (accessi, account, configurazione, esportazioni, chiamate agli strumenti MCP, decisioni sulle proposte) alimenta l'**audit trail** e può essere inoltrata al **SIEM** in JSON (Splunk HEC, Elastic, syslog-HTTP, webhook di ingestione), **registro per registro** (autenticazione, account, configurazione, dati, governance). Destinazioni limitate da allowlist (`SIEM_ALLOWED_HOSTS`); log applicativi strutturati sull'output standard per il collettore dell'host.

**Backup esterno** — l'agente host crea **punti di ripristino** (database + documenti), **cifrati** (`ACRA_BACKUP_AGE_RECIPIENT`), con pianificazione giornaliera, settimanale e mensile e prima di ogni aggiornamento (rollback automatico in caso di errore). Ogni punto viene copiato **fuori dal server** (`ACRA_OFFSITE_DRIVER`: `fs` cartella montata, `command` software di backup aziendale, `s3` storage compatibile S3 tramite rclone), **riletto e verificato**; un punto non cifrato non lascia mai il server senza consenso esplicito. Lo stato (ultimo invio, ritardo, errore) è visibile in *Amministrazione › Versione*. Testare il ripristino ogni trimestre (`scripts/acra-offsite.sh fetch`).

### Caso 1 — Hosting interno *on-premises* (raccomandato)

Hosting **nel proprio datacenter**, dietro un firewall, senza esposizione diretta su Internet. Scenario da preferire per i dati più sensibili.

```mermaid
flowchart LR
  U["Postazioni interne<br/>(LAN / VPN)"] -->|HTTPS / TLS 1.2+| FW["Firewall + WAF"]
  subgraph DC["Datacenter interno — zona di fiducia segmentata"]
    FW --> RP["Reverse proxy TLS<br/>Nginx / Caddy / Traefik<br/>HSTS, header di sicurezza"]
    RP --> APP["ACRA (Next.js)<br/>container Docker"]
    IDP["IdP SSO<br/>SAML 2.0 / OIDC<br/>+ MFA admin"] -.->|federazione| APP
    APP --> DB[("PostgreSQL<br/>rete privata<br/>cifrato at rest")]
    APP --> BK[("Backup<br/>cifrati, offline")]
    APP --> SIEM["Log / SIEM"]
  end
```

**Misure chiave:**
- Rete **segmentata** (VLAN dedicata), applicazione **non esposta** su Internet; accesso via LAN o **VPN**.
- **Firewall** + WAF a monte; reverse proxy che termina HTTPS in **TLS 1.2+** (`NEXTAUTH_URL=https://…`), **HSTS** attivo.
- **SSO** (SAML/OIDC) + **MFA obbligatoria per gli amministratori** (OTP e-mail/SMS).
- PostgreSQL **mai esposto pubblicamente**, **cifrato at rest**, accesso ristretto all'app.
- **Backup cifrati**, regolari e testati; segreti tramite un vault (`SECRETS_ENCRYPTION_KEY`).
- **Registrazione** centralizzata (audit trail di ACRA + log Winston → SIEM); revisioni periodiche degli accessi.

### Caso 2 — Hosting esterno *PaaS / IaaS* (cloud)

Se l'hosting avviene su un cloud esterno (IaaS/PaaS), **ridurre la superficie di attacco** e rafforzare l'autenticazione per **tutti** gli account.

```mermaid
flowchart LR
  U["Utenti"] -->|"VPN SSL **oppure** allowlist di IP"| GW["Gateway<br/>WAF + TLS"]
  subgraph CL["Cloud PaaS / IaaS — zona esposta"]
    GW --> APP["ACRA containerizzato"]
    IDP["IdP SSO + MFA<br/>per TUTTI gli account"] -.->|federazione| APP
    APP --> DB[("PostgreSQL gestito<br/>accesso privato, cifrato")]
    APP --> SIEM["Log esportati<br/>verso SIEM"]
  end
```

**Misure chiave (in aggiunta al caso 1):**
- Accesso ristretto tramite **allowlist di IP** **oppure** **VPN SSL** — nessun accesso pubblico aperto.
- **SSO + MFA per TUTTI gli utenti** (non solo gli admin).
- **Database gestito in rete privata** (mai un IP pubblico), cifratura in transito e at rest.
- Segreti in un **vault gestito** (KMS / Secrets Manager); rotazione regolare.
- Log esportati verso un **SIEM**; alerting sugli eventi sensibili (accessi, esportazioni, eliminazioni).

### Ciò che ACRA fornisce per applicare queste buone pratiche

| Buona pratica ANSSI | Funzione di ACRA |
|---|---|
| Autenticazione forte | **MFA** OTP e-mail/SMS, ambito `ALL` o `ADMIN_ONLY` |
| Identità federata | **SSO** SAML 2.0 / OIDC con auto-provisioning |
| Privilegio minimo | **RBAC** 12 ruoli (3 linee di difesa) + condivisione per analisi |
| Tracciabilità | **Audit trail** completo, esportabile in CSV |
| Registrazione centralizzata | Inoltro al **SIEM** registro per registro, allowlist delle destinazioni |
| Backup esterno | Punti di ripristino **cifrati**, copia esterna **verificata** (cartella, comando, S3) |
| IA governata | Nessuna IA incorporata; **MCP**: chiave dedicata revocabile, validazione umana, chiamate registrate |
| Riservatezza in transito | HTTPS forzato + **header di sicurezza** (CSP, HSTS, X-Frame-Options…) |
| Protezione dei segreti | Segreti cifrati (`SECRETS_ENCRYPTION_KEY`), bcrypt (costo 12) |
| Reversibilità / tolleranza agli errori | **Cestino di 30 giorni** (soft delete + recupero admin) |
| Robustezza degli input | Zod + **sanitizzatori per allowlist** (anti mass-assignment) |

---

## 🧭 Guida settoriale e conformità

ACRA adatta l'approccio al **contesto normativo e settoriale** dell'organizzazione, senza mai imporlo.

**Esempi adattati al settore** — il settore scelto in fase di inquadramento (e, per i settori regolamentati, un **sotto-settore**) alimenta librerie di esempi di business mirati nei Workshop da 1 a 3 (valori di business, asset di supporto, eventi temuti, fonti di rischio, scenari, parti interessate). **16 famiglie** coprono i 20 settori: sanità, banca/finanza, industria ed energia (incluse le **rinnovabili**: eolico/FV/BESS), trasporti, telecom, pubblica amministrazione, agroalimentare, immobiliare/edilizia, media, turismo, associazioni, legale, digitale, istruzione/ricerca, commercio, difesa. I **sotto-settori** affinano ulteriormente i contenuti: un notaio non vede gli esempi propri degli avvocati, il ferroviario differisce dall'aereo, l'edilizia dall'agenzia immobiliare.

**Raccomandazione dei framework** — il settore, la **dimensione dell'organizzazione** (micro / PMI / grande) e il sotto-settore orientano i framework raccomandati (es. Banca → DORA, Sanità → HDS, Industria/Energia → IEC 62443, Amministrazione → RGS, produttore software → NIST SSDF/SOC 2). DORA è proposto solo alle entità finanziarie regolamentate (non a una fintech pre-autorizzazione).

**Modulo Conformità (opzionale, attivabile per organizzazione)**

- **Qualificazione** dell'analisi (criticità, dati personali, esposizione, RSSI interno…) che produce orientamenti;
- **Stato regolamentare**: rilevamento proattivo del regime **NIS2** (entità *essenziale* / *importante* per settore), marcatori **OSE / EEI / OIV** con selezione del **settore OIV** (12 settori SAIV), segnalazione del **doppio regime OIV (LPM) + EEI (NIS2)** e del fatto che **DORA prevale su NIS2** per la finanza;
- **Preparazione NIS 2** (Francia, opzione per organizzazione): stato suggerito con al massimo quattro domande e poi confermato, sei fasi, valutazione ReCyF v2.5 dell'ANSSI (versione di lavoro) o di un quadro già seguito, scostamenti collegati al piano d'azione. Aiuto indicativo: i decreti attuativi sono attesi;
- **obblighi contestualizzati** (registrazione, notifica di incidente al CSIRT/ANSSI — o al **CERT Santé/ANS** per la sanità, esercitazione di crisi SIIV…);
- **classificazione delle informazioni** (marcatore **IGI-1300**: NP / DR / Segreto / Top Secret);
- **allerta GDPR art. 9** in presenza di dati sensibili;
- **note di valorizzazione** del rapporto: documentazione del rischio ICT (**DORA art. 8**), parte di un fascicolo di **omologazione di sicurezza** (PSSIE / RGS / IGI 1300), valutazione **ORSA** (Solvency II) per l'assicurazione;
- copertura **NIS2 art. 21** del framework di misure scelto.

**IA generativa** — i rischi emergenti legati all'IA generativa (deepfake, phishing assistito da IA, fuga di dati via «Shadow AI», prompt injection) sono inclusi negli esempi predefiniti, in tutti i settori.

> Questi elementi sono **documentali e non bloccanti**: guidano e allertano, ma l'analista resta libero di scegliere.

---

## 🏢 Multi-organizzazione (gerarchica)

ACRA gestisce **più organizzazioni in una sola istanza**, disposte ad **albero**. Un'installazione copre quattro casi d'uso:

| Caso d'uso | Meccanismo |
|---|---|
| **Società di consulenza** con più clienti | Organizzazioni **radice isolate**; un consulente è **membro di più** organizzazioni con un ruolo in ciascuna |
| **Grande gruppo** (entità + gruppo) | **Gerarchia**; il RSSI di entità ha una vista *entità*, quello di gruppo una vista **consolidata** del sottoalbero |
| **Azienda multi-sede / multi-paese** | Gerarchia azienda → sedi |
| **Filiali e sotto-filiali** | Albero di **profondità arbitraria** |

Ogni membro ha un ruolo **per organizzazione** e un ambito `NODE` o `SUBTREE`. L'isolamento è centralizzato: ogni vista filtra per l'organizzazione **attiva** (selettore nell'intestazione). Quando un ambito copre più organizzazioni, dashboard/rischi/terze parti mostrano l'**entità d'origine** di ogni elemento.

**Configurazione per organizzazione** — ognuna può avere proprie scale dell'ecosistema, esempi, framework e opzioni; senza valore **eredita** dagli antenati. Le **scale di rischio** sono un'impostazione di istanza (super-amministratore): **comuni** (modalità gruppo) o **per organizzazione** (modalità consulente).

**Ruoli** — un ruolo di istanza **`SUPER_ADMIN`** gestisce le organizzazioni; `ADMIN` diventa amministratore di un'organizzazione. Il primo account di una nuova installazione è SUPER_ADMIN; su un'istanza esistente l'amministratore più anziano viene promosso automaticamente al primo avvio. Ogni organizzazione riceve un **logo generato automaticamente**.

Amministrazione: `Admin → Organizzazioni` (solo super-amministratore).

---

## 🌐 Internazionalizzazione

L'interfaccia è disponibile in **5 lingue**, selezionabili in qualsiasi momento nel profilo:

| Codice | Lingua | Completezza |
|--------|--------|-------------|
| `fr` | Français | ✅ 100% (riferimento) |
| `en` | English | ✅ 100% |
| `de` | Deutsch | ✅ 100% |
| `es` | Español | ✅ 100% |
| `it` | Italiano | ✅ 100% |

Per aggiungere una lingua, copia `src/lib/i18n/fr.ts`, traduci tutte le chiavi e salva il file con il codice ISO 639-1 corrispondente. TypeScript verifica automaticamente che tutte le chiavi siano presenti.

---

## 👥 Ruoli utente (RBAC)

| Ruolo | Creare analisi | Modificare | Approvare | Admin |
|-------|:---:|:---:|:---:|:---:|
| `ADMIN` | ✅ | ✅ tutte | ✅ | ✅ |
| `RSSI` (CISO) | ✅ | ✅ proprie + condivise | ✅ | ❌ |
| `RISK_MANAGER` | ✅ | ✅ proprie + condivise | ✅ | ❌ |
| `DIRECTION_METIER` (Direzione az.) | ❌ | ❌ (lettura) | ❌ | ❌ — *accetta i rischi residui* |
| `ANALYSTE` (Analista) | ✅ | ✅ proprie + condivise | ❌ | ❌ |
| `LECTEUR` (Lettore) | ❌ | ❌ | ❌ | ❌ |

**Ruoli GRC / 3 linee di difesa** (lettura globale del dispositivo + scrittura sul proprio modulo):

| Ruolo | Perimetro |
|------|-----------|
| `CONTROLEUR` | Controllo permanente (1ª/2ª linea) — esecuzione e definizione dei controlli |
| `CONFORMITE` | 2ª linea — conformità, deroghe, campagne RCSA |
| `DPO` | Protezione dei dati — **Registro delle attività di trattamento (RoPA, GDPR art. 30)** |
| `AUDITEUR` | 3ª linea — audit interno (missioni, constatazioni, raccomandazioni) |
| `METIER` | Operativo 1ª linea — dichiarazione degli incidenti, esecuzione dei controlli |

Gli accessi possono anche essere concessi **analisi per analisi** (condivisione puntuale con qualsiasi utente).

---

## 💾 Spazio su disco (Docker)

```bash
make docker-usage   # ripartizione dello spazio usato da Docker (docker system df -v)
make docker-clean   # dopo conferma: container fermi del progetto, immagini orfane, cache di build oltre 5 GB
make rebuild        # ricostruzione senza cache (make build usa la cache)
```

`make docker-clean` **non** elimina mai un volume (database, documenti, backup). I log dei container sono limitati a
3 × 10 MB per servizio e un aggiornamento riuscito elimina le immagini ACRA precedenti alla versione precedente (conservata per un rollback rapido).

## 🛠️ Risoluzione dei problemi

### L'applicazione non si avvia

```bash
# Verificare lo stato dei container
docker compose ps

# Vedere i log dettagliati
docker compose logs app
docker compose logs migrator

# Verificare che le porte siano libere
lsof -i :3000
lsof -i :5432
```

### Errore di migrazione Prisma

```bash
# Forzare la risoluzione della migrazione
docker compose exec app npx prisma migrate resolve --applied "nome_migrazione"
docker compose exec app npx prisma migrate deploy
```

### Problema di connessione al database

```bash
# Verificare la connettività
docker compose exec app npx prisma db execute --stdin <<< "SELECT 1;"

# Verificare la variabile DATABASE_URL in .env
docker compose exec app env | grep DATABASE
```

### Reimpostare completamente l'applicazione

```bash
# ⚠️ Cancella tutti i dati
docker compose down -v
docker compose up -d
```

---

## 💡 Proporre una funzionalità o segnalare un problema

Il vostro riscontro orienta la roadmap di ACRA. Su GitHub, aprite una [issue](https://github.com/bdudout/acra/issues/new/choose):

- **💡 Proporre una funzionalità**: l’esigenza di business, chi la userebbe (CISO, DPO, controllore…) e il risultato atteso;
- **🐞 Segnalare un problema**: i passaggi per riprodurlo, cosa ci si aspettava, la versione di ACRA e il browser.

Prima di aprire una issue, uno sguardo alle [issue esistenti](https://github.com/bdudout/acra/issues) evita i duplicati — un 👍 su una issue esistente aiuta a dare priorità.
**Vulnerabilità di sicurezza**: non aprite una issue pubblica, seguite [SECURITY.md](./SECURITY.md).
Nessun dato reale (analisi dei rischi, nome dell’organizzazione, dati personali) in una issue.

---

## 🤝 Contribuire

Vedi [CONTRIBUTING.md](./CONTRIBUTING.md) per la guida completa.

**TL;DR:**
1. Fai il fork del repo e crea un branch `feature/mia-feature`
2. Scrivi prima i test (**TDD obbligatorio** — vedi CLAUDE.md)
3. Implementa e assicurati che `npm test` sia verde
4. Aggiungi le traduzioni nei **5 file i18n** se vengono aggiunte stringhe UI
5. Esegui `npx tsc --noEmit` — zero errori TypeScript
6. Apri una Pull Request con una descrizione chiara

---

## 📄 Licenza

MIT — vedi [LICENSE](./LICENSE)

Il metodo EBIOS RM è sviluppato e mantenuto dall'[ANSSI](https://cyber.gouv.fr/la-methode-ebios-risk-manager). Questa applicazione non è affiliata all'ANSSI.
