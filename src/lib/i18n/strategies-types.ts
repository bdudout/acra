// Stratégies types livrées avec ACRA (textes d'ACRA, sans reprise d'une norme). Même structure dans les cinq langues (testé).
import type { CleModele } from '../strategie-modeles-cles'

type Axe = readonly [string, string, readonly string[]]
type Type = { nom: string; desc: string; axes: readonly Axe[] }

export const STRATEGIES_TYPES: Record<'fr' | 'en' | 'de' | 'es' | 'it', Record<CleModele, Type>> = {
  fr: {
    ESSENTIEL: { nom: 'L’essentiel en un an', desc: 'Pour une petite structure ou un premier plan.', axes: [
      ['Protéger les accès', 'Éviter qu’un mot de passe volé suffise à entrer.', ['Activer la double authentification sur la messagerie et les comptes sensibles', 'Retirer les accès devenus inutiles']],
      ['Sauvegarder et redémarrer', 'Pouvoir repartir après une panne ou une attaque.', ['Garder une sauvegarde hors ligne des données importantes', 'Tester une restauration complète']],
      ['Tenir les équipements à jour', 'Fermer les failles connues.', ['Tenir la liste des équipements et des logiciels', 'Appliquer rapidement les mises à jour de sécurité']],
      ['Réagir à un incident', 'Savoir quoi faire et qui appeler.', ['Écrire la marche à suivre et la liste des contacts', 'S’exercer une fois par an']],
      ['Sensibiliser les équipes', 'Faire de chacun un relais.', ['Former les nouveaux arrivants', 'Faire connaître le moyen de signaler un message suspect']],
    ] },
    CYBER: { nom: 'Programme cybersécurité sur trois ans', desc: 'Pour structurer la sécurité de toute l’organisation.', axes: [
      ['Gouvernance et risques', 'Décider sur la base des risques.', ['Tenir à jour les analyses de risques des activités importantes', 'Rendre compte à la direction chaque trimestre']],
      ['Identités et accès', 'Le bon accès, pour la bonne personne, au bon moment.', ['Généraliser la double authentification', 'Revoir les droits à privilèges régulièrement']],
      ['Protection des systèmes et des données', 'Réduire la surface d’attaque.', ['Corriger les vulnérabilités critiques dans les délais fixés', 'Classer et protéger les données sensibles']],
      ['Détection et réponse', 'Voir vite, agir vite.', ['Superviser les systèmes importants', 'Tester la gestion d’un incident majeur']],
      ['Fournisseurs et partenaires', 'Maîtriser les dépendances.', ['Évaluer les fournisseurs importants', 'Inscrire les exigences de sécurité dans les contrats']],
      ['Continuité et reprise', 'Maintenir les services essentiels.', ['Fixer les délais de reprise des services importants', 'Prouver la reprise par un test annuel']],
    ] },
    RESILIENCE: { nom: 'Résilience et continuité', desc: 'Pour maintenir l’activité pendant une crise.', axes: [
      ['Connaître les activités critiques', 'Savoir ce qui ne doit pas s’arrêter.', ['Recenser les processus critiques et leurs dépendances', 'Fixer l’interruption maximale acceptable']],
      ['Préparer la continuité', 'Avoir un mode de secours.', ['Rédiger les plans de continuité et de reprise', 'Protéger les sauvegardes d’une attaque']],
      ['Sécuriser les fournisseurs critiques', 'Ne pas dépendre d’un seul maillon.', ['Repérer les fournisseurs difficiles à remplacer', 'Préparer une solution de sortie']],
      ['S’entraîner et tester', 'Un plan non testé n’est pas un plan.', ['Organiser un exercice de crise par an', 'Corriger les écarts constatés']],
      ['Piloter et améliorer', 'Apprendre de chaque événement.', ['Suivre quelques indicateurs de résilience', 'Tirer les enseignements de chaque incident']],
    ] },
  },
  en: {
    ESSENTIEL: { nom: 'The essentials in one year', desc: 'For a small organisation or a first plan.', axes: [
      ['Protect access', 'Make sure a stolen password is not enough to get in.', ['Turn on two-factor authentication for email and sensitive accounts', 'Remove access that is no longer needed']],
      ['Back up and restart', 'Be able to recover after a failure or an attack.', ['Keep an offline backup of important data', 'Test a full restore']],
      ['Keep equipment up to date', 'Close known weaknesses.', ['Keep a list of equipment and software', 'Apply security updates quickly']],
      ['Respond to an incident', 'Know what to do and whom to call.', ['Write down the steps and the contact list', 'Run an exercise once a year']],
      ['Raise awareness', 'Make everyone part of the defence.', ['Train new joiners', 'Tell everyone how to report a suspicious message']],
    ] },
    CYBER: { nom: 'Three-year cybersecurity programme', desc: 'To structure security across the organisation.', axes: [
      ['Governance and risk', 'Decide on the basis of risk.', ['Keep risk analyses of important activities up to date', 'Report to management every quarter']],
      ['Identity and access', 'The right access, for the right person, at the right time.', ['Roll out two-factor authentication everywhere', 'Review privileged rights regularly']],
      ['Protection of systems and data', 'Reduce the attack surface.', ['Fix critical vulnerabilities within the agreed time', 'Classify and protect sensitive data']],
      ['Detection and response', 'See fast, act fast.', ['Monitor important systems', 'Test the handling of a major incident']],
      ['Suppliers and partners', 'Keep dependencies under control.', ['Assess important suppliers', 'Include security requirements in contracts']],
      ['Continuity and recovery', 'Keep essential services running.', ['Set recovery times for important services', 'Prove recovery with a yearly test']],
    ] },
    RESILIENCE: { nom: 'Resilience and continuity', desc: 'To keep operating during a crisis.', axes: [
      ['Know the critical activities', 'Know what must not stop.', ['List critical processes and their dependencies', 'Set the maximum acceptable interruption']],
      ['Prepare continuity', 'Have a fallback mode.', ['Write continuity and recovery plans', 'Protect backups from an attack']],
      ['Secure critical suppliers', 'Do not rely on a single link.', ['Identify suppliers that are hard to replace', 'Prepare an exit solution']],
      ['Train and test', 'An untested plan is not a plan.', ['Run one crisis exercise a year', 'Fix the gaps found']],
      ['Steer and improve', 'Learn from every event.', ['Track a few resilience indicators', 'Draw lessons from every incident']],
    ] },
  },
  de: {
    ESSENTIEL: { nom: 'Das Wesentliche in einem Jahr', desc: 'Für kleine Organisationen oder einen ersten Plan.', axes: [
      ['Zugänge schützen', 'Ein gestohlenes Passwort darf nicht genügen.', ['Zwei-Faktor-Authentifizierung für E-Mail und sensible Konten aktivieren', 'Nicht mehr benötigte Zugänge entfernen']],
      ['Sichern und wieder anlaufen', 'Nach Ausfall oder Angriff neu starten können.', ['Eine Offline-Sicherung wichtiger Daten aufbewahren', 'Eine vollständige Wiederherstellung testen']],
      ['Geräte aktuell halten', 'Bekannte Schwachstellen schließen.', ['Eine Liste der Geräte und Programme führen', 'Sicherheitsupdates zügig einspielen']],
      ['Auf Vorfälle reagieren', 'Wissen, was zu tun und wer anzurufen ist.', ['Ablauf und Kontaktliste aufschreiben', 'Einmal im Jahr üben']],
      ['Mitarbeitende sensibilisieren', 'Alle einbeziehen.', ['Neue Mitarbeitende schulen', 'Den Meldeweg für verdächtige Nachrichten bekannt machen']],
    ] },
    CYBER: { nom: 'Cybersicherheitsprogramm über drei Jahre', desc: 'Um die Sicherheit der ganzen Organisation zu strukturieren.', axes: [
      ['Steuerung und Risiken', 'Risikobasiert entscheiden.', ['Risikoanalysen wichtiger Tätigkeiten aktuell halten', 'Der Leitung vierteljährlich berichten']],
      ['Identitäten und Zugänge', 'Der richtige Zugang für die richtige Person zur richtigen Zeit.', ['Zwei-Faktor-Authentifizierung überall einführen', 'Privilegierte Rechte regelmäßig prüfen']],
      ['Schutz von Systemen und Daten', 'Die Angriffsfläche verringern.', ['Kritische Schwachstellen fristgerecht beheben', 'Sensible Daten einstufen und schützen']],
      ['Erkennung und Reaktion', 'Schnell erkennen, schnell handeln.', ['Wichtige Systeme überwachen', 'Den Umgang mit einem schweren Vorfall testen']],
      ['Lieferanten und Partner', 'Abhängigkeiten beherrschen.', ['Wichtige Lieferanten bewerten', 'Sicherheitsanforderungen in Verträge aufnehmen']],
      ['Kontinuität und Wiederanlauf', 'Wesentliche Dienste aufrechterhalten.', ['Wiederanlaufzeiten wichtiger Dienste festlegen', 'Den Wiederanlauf jährlich durch einen Test belegen']],
    ] },
    RESILIENCE: { nom: 'Resilienz und Kontinuität', desc: 'Um den Betrieb in einer Krise aufrechtzuerhalten.', axes: [
      ['Kritische Tätigkeiten kennen', 'Wissen, was nicht stillstehen darf.', ['Kritische Prozesse und ihre Abhängigkeiten erfassen', 'Die maximal hinnehmbare Unterbrechung festlegen']],
      ['Kontinuität vorbereiten', 'Einen Notbetrieb haben.', ['Kontinuitäts- und Wiederanlaufpläne erstellen', 'Sicherungen vor einem Angriff schützen']],
      ['Kritische Lieferanten absichern', 'Nicht von einem einzigen Glied abhängen.', ['Schwer ersetzbare Lieferanten ermitteln', 'Eine Ausstiegslösung vorbereiten']],
      ['Üben und testen', 'Ein ungetesteter Plan ist kein Plan.', ['Eine Krisenübung pro Jahr durchführen', 'Festgestellte Lücken schließen']],
      ['Steuern und verbessern', 'Aus jedem Ereignis lernen.', ['Einige Resilienz-Kennzahlen verfolgen', 'Aus jedem Vorfall Lehren ziehen']],
    ] },
  },
  es: {
    ESSENTIEL: { nom: 'Lo esencial en un año', desc: 'Para una estructura pequeña o un primer plan.', axes: [
      ['Proteger los accesos', 'Que una contraseña robada no baste para entrar.', ['Activar la doble autenticación en el correo y las cuentas sensibles', 'Retirar los accesos que ya no son necesarios']],
      ['Guardar copias y reanudar', 'Poder recuperarse tras una avería o un ataque.', ['Conservar una copia sin conexión de los datos importantes', 'Probar una restauración completa']],
      ['Mantener los equipos al día', 'Cerrar los fallos conocidos.', ['Mantener la lista de equipos y programas', 'Aplicar rápidamente las actualizaciones de seguridad']],
      ['Reaccionar ante un incidente', 'Saber qué hacer y a quién llamar.', ['Escribir los pasos a seguir y la lista de contactos', 'Hacer un ejercicio al año']],
      ['Sensibilizar a los equipos', 'Implicar a todos.', ['Formar a las nuevas incorporaciones', 'Dar a conocer cómo notificar un mensaje sospechoso']],
    ] },
    CYBER: { nom: 'Programa de ciberseguridad a tres años', desc: 'Para estructurar la seguridad de toda la organización.', axes: [
      ['Gobernanza y riesgos', 'Decidir a partir de los riesgos.', ['Mantener al día los análisis de riesgos de las actividades importantes', 'Informar a la dirección cada trimestre']],
      ['Identidades y accesos', 'El acceso adecuado, para la persona adecuada, en el momento adecuado.', ['Generalizar la doble autenticación', 'Revisar periódicamente los derechos con privilegios']],
      ['Protección de sistemas y datos', 'Reducir la superficie de ataque.', ['Corregir las vulnerabilidades críticas en los plazos fijados', 'Clasificar y proteger los datos sensibles']],
      ['Detección y respuesta', 'Ver rápido, actuar rápido.', ['Supervisar los sistemas importantes', 'Probar la gestión de un incidente grave']],
      ['Proveedores y socios', 'Controlar las dependencias.', ['Evaluar a los proveedores importantes', 'Incluir los requisitos de seguridad en los contratos']],
      ['Continuidad y recuperación', 'Mantener los servicios esenciales.', ['Fijar los plazos de recuperación de los servicios importantes', 'Demostrar la recuperación con una prueba anual']],
    ] },
    RESILIENCE: { nom: 'Resiliencia y continuidad', desc: 'Para mantener la actividad durante una crisis.', axes: [
      ['Conocer las actividades críticas', 'Saber qué no debe detenerse.', ['Inventariar los procesos críticos y sus dependencias', 'Fijar la interrupción máxima aceptable']],
      ['Preparar la continuidad', 'Disponer de un modo de emergencia.', ['Redactar los planes de continuidad y de recuperación', 'Proteger las copias de seguridad frente a un ataque']],
      ['Asegurar a los proveedores críticos', 'No depender de un solo eslabón.', ['Identificar a los proveedores difíciles de sustituir', 'Preparar una solución de salida']],
      ['Entrenarse y probar', 'Un plan sin probar no es un plan.', ['Organizar un ejercicio de crisis al año', 'Corregir las desviaciones detectadas']],
      ['Dirigir y mejorar', 'Aprender de cada suceso.', ['Seguir algunos indicadores de resiliencia', 'Extraer lecciones de cada incidente']],
    ] },
  },
  it: {
    ESSENTIEL: { nom: 'L’essenziale in un anno', desc: 'Per una piccola struttura o un primo piano.', axes: [
      ['Proteggere gli accessi', 'Una password rubata non deve bastare per entrare.', ['Attivare l’autenticazione a due fattori sulla posta e sugli account sensibili', 'Rimuovere gli accessi non più necessari']],
      ['Salvare e ripartire', 'Poter ripartire dopo un guasto o un attacco.', ['Conservare un backup offline dei dati importanti', 'Testare un ripristino completo']],
      ['Tenere aggiornati i dispositivi', 'Chiudere le falle note.', ['Tenere l’elenco dei dispositivi e dei software', 'Applicare rapidamente gli aggiornamenti di sicurezza']],
      ['Reagire a un incidente', 'Sapere che cosa fare e chi chiamare.', ['Scrivere la procedura e l’elenco dei contatti', 'Fare un’esercitazione all’anno']],
      ['Sensibilizzare le persone', 'Coinvolgere tutti.', ['Formare i nuovi arrivati', 'Far conoscere come segnalare un messaggio sospetto']],
    ] },
    CYBER: { nom: 'Programma di cybersicurezza su tre anni', desc: 'Per strutturare la sicurezza di tutta l’organizzazione.', axes: [
      ['Governance e rischi', 'Decidere in base ai rischi.', ['Tenere aggiornate le analisi dei rischi delle attività importanti', 'Riferire alla direzione ogni trimestre']],
      ['Identità e accessi', 'L’accesso giusto, alla persona giusta, al momento giusto.', ['Estendere a tutti l’autenticazione a due fattori', 'Riesaminare regolarmente i diritti privilegiati']],
      ['Protezione dei sistemi e dei dati', 'Ridurre la superficie di attacco.', ['Correggere le vulnerabilità critiche nei tempi stabiliti', 'Classificare e proteggere i dati sensibili']],
      ['Rilevamento e risposta', 'Vedere in fretta, agire in fretta.', ['Monitorare i sistemi importanti', 'Testare la gestione di un incidente grave']],
      ['Fornitori e partner', 'Tenere sotto controllo le dipendenze.', ['Valutare i fornitori importanti', 'Inserire i requisiti di sicurezza nei contratti']],
      ['Continuità e ripristino', 'Mantenere i servizi essenziali.', ['Fissare i tempi di ripristino dei servizi importanti', 'Dimostrare il ripristino con un test annuale']],
    ] },
    RESILIENCE: { nom: 'Resilienza e continuità', desc: 'Per mantenere l’attività durante una crisi.', axes: [
      ['Conoscere le attività critiche', 'Sapere che cosa non deve fermarsi.', ['Censire i processi critici e le loro dipendenze', 'Fissare l’interruzione massima accettabile']],
      ['Preparare la continuità', 'Disporre di una modalità di emergenza.', ['Redigere i piani di continuità e di ripristino', 'Proteggere i backup da un attacco']],
      ['Mettere in sicurezza i fornitori critici', 'Non dipendere da un solo anello.', ['Individuare i fornitori difficili da sostituire', 'Preparare una soluzione di uscita']],
      ['Esercitarsi e testare', 'Un piano non testato non è un piano.', ['Organizzare un’esercitazione di crisi all’anno', 'Correggere gli scostamenti rilevati']],
      ['Guidare e migliorare', 'Imparare da ogni evento.', ['Seguire alcuni indicatori di resilienza', 'Trarre insegnamenti da ogni incidente']],
    ] },
  },
}
