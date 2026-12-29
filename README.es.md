<div align="center">

<img src="public/logo-mark.png" alt="ACRA Logo" width="120" />

# ACRA — Augmented Cyber (& Business) Risk Analysis

**Riesgos, cumplimiento, incidentes: un solo plan de acción.** La plataforma open-source de gestión de riesgos cibernéticos y de negocio, y de GRC — EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30, proyectos 360

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![EBIOS RM](https://img.shields.io/badge/M%C3%A9todo-EBIOS%20RM-red)](https://cyber.gouv.fr/la-methode-ebios-risk-manager)
[![Métodos](https://img.shields.io/badge/Métodos-EBIOS%20RM%20·%20ISO%2027005%20·%20ISO%2031000%20·%20NIST%20800--30-red)](#-métodos-de-análisis-configurables)
[![GRC](https://img.shields.io/badge/GRC-3%20líneas%20de%20defensa-green)](#️-módulo-grc--gobernanza-riesgos-y-cumplimiento)

**🌐 Langue / Language:** [🇫🇷 Français](README.md) · [🇬🇧 English](README.en.md) · [🇩🇪 Deutsch](README.de.md) · 🇪🇸 Español · [🇮🇹 Italiano](README.it.md)

💡 **¿Una idea, una necesidad, un error?** [Proponga una funcionalidad o informe de un problema](https://github.com/bdudout/acra/issues/new/choose) directamente en GitHub — se leen todas las propuestas.

</div>

---

## 🎯 Presentación

**ACRA — Augmented Cyber (& Business) Risk Analysis —** es una plataforma web autoalojada de **gestión de riesgos cibernéticos y de negocio (riesgo operacional, proyectos, fraude, externalización) y GRC** — el análisis EBIOS RM es solo uno de sus métodos. Permite a un equipo de seguridad — incluso sin gran experiencia — realizar análisis de riesgos con el método que elija y, después, gestionar el cumplimiento, los controles, los incidentes y los planes de acción en una sola herramienta:

- **Análisis de riesgos multimétodo**: **EBIOS Risk Manager** (ANSSI, por defecto), **ISO/IEC 27005:2022**, **ISO 31000:2018** y **NIST SP 800-30 Rev. 1**;
- **GRC completo, organizado en tres líneas de defensa**: registro de riesgos, cumplimiento multimarco, **madurez** (perfiles objetivo CMMI), exenciones, control permanente, auditoría interna, incidentes (DORA), KRI, registro RGPD, plan de acción unificado, pilotaje y dosieres de comité.

Cada módulo se activa por organización: una consultora puede limitarse al análisis de riesgos y un gran grupo activar toda la cadena de gobernanza.

### El objetivo: un solo plan de acción

Riesgo, requisito de cumplimiento, incidente, proveedor: todo termina en una acción. Con la IA, los análisis y los controles se multiplican, y las constataciones también. Sin precaución, cada una abre su propio miniplan.

ACRA hace lo contrario: **más constataciones, no más planes**.

- **Completar antes de crear**: si ya existe una acción parecida, ACRA la propone. Usted añade un *ajuste*, con su motivo y quién lo pide.
- **Una acción, una línea**: conserva todos sus orígenes (riesgo, requisito, constatación, incidente) y cuenta una sola vez.
- **El responsable lo ve todo**: una sola hoja de ruta con lo que se le pide, por qué y para cuándo. La organización puede exigir su acuerdo antes de aceptar un ajuste.
- **Solo la visión de conjunto**: el detalle de las tareas sigue en su herramienta de proyectos y el presupuesto en la contable. ACRA guarda sus referencias y exporta la hoja de ruta a Excel.

Antes, un **asistente metodológico** guía el análisis paso a paso con ejemplos clicables. Después, las exportaciones (PDF, Word, PowerPoint, Excel) están listas para el comité o el auditor. Necesidad detallada (en francés): [Un solo plan de acción](docs/specs/plan-action-unique.md).

### ¿Para quién?

| Perfil | Uso |
|--------|-----|
| 🔒 CISO y Risk Managers | Dirigir los análisis, aprobar, supervisar la cartera de riesgos |
| 🔍 Analistas de seguridad | Realizar los talleres, documentar los escenarios, planificar las medidas |
| 🏢 TI y Dirección | Leer las síntesis, seguir el tratamiento, validar los presupuestos de medidas |
| ✅ Cumplimiento, control permanente, auditoría | Evaluar marcos, dirigir la madurez, probar controles, seguir hallazgos |
| 🗄️ DPD | Llevar el registro de actividades de tratamiento (RGPD art. 30), detectar EIPD |
| 🎓 Estudiantes y formadores | Aprender EBIOS RM, ISO/IEC 27005 o NIST SP 800-30 con una herramienta concreta |

### Lo que diferencia a ACRA

- **Guía metodológica integrada**: cada campo dispone de un tooltip, un enlace a la guía ANSSI y ejemplos contextuales
- **Coherencia automática**: los elementos de un taller alimentan automáticamente los siguientes
- **Varios métodos, una herramienta**: EBIOS RM, ISO/IEC 27005, ISO 31000 y NIST SP 800-30, elegidos por instancia o por análisis
- **GRC completo**: del análisis de riesgos al plan de acción, pasando por el cumplimiento, la madurez, las exenciones, los controles, la auditoría y los incidentes — módulos activables por organización
- **15 marcos de medidas**: ISO 27001:2022, NIST CSF 2.0, NIST 800-53, CIS Controls v8, Higiene ANSSI, HDS, PCI-DSS, DORA, IEC 62443, SOC 2, NIST SSDF, RGS, ReCyF, TISAX/VDA-ISA, NCSC CAF v4.0 — desde una única interfaz
- **Guía sectorial y conformidad**: ejemplos de negocio adaptados al sector y subsector, recomendación de marcos, detección del estatus regulatorio (NIS2, OIV…) — [ver detalles](#-guía-sectorial-y-conformidad)
- **Método Flash (Club EBIOS)**: un recorrido guiado de los 5 talleres en una sola pasada, apoyándose en la capitalización (ejemplos, base de seguridad) — ideal para un primer análisis o un contexto restringido
- **Guías del Club EBIOS integradas**: el método Flash y la ficha de método 5 (peligrosidad de las partes interesadas) están implementados directamente en el recorrido
- **Madurez (perfiles objetivo CMMI)**: nivel actual y objetivo en cualquier marco de cumplimiento (incluidos NIST CSF 2.0 y NCSC CAF v4.0), brechas por dominio, acciones — [ver detalle](#-madurez--perfiles-objetivo-cmmi)
- **Actualizaciones integradas en la aplicación**: versión instalada y disponible en Administración → Versión, botón «Actualizar» (canales stable / beta, copia de seguridad y control de salud automáticos) o `scripts/update.sh` por línea de comandos — [ver detalle](#actualización)
- **100 % autoalojado**: tus datos nunca salen de tu infraestructura

---

## ✨ Funcionalidades

### 🧭 Métodos de análisis configurables

El **método de análisis** se configura a nivel de **instancia** (SUPER_ADMIN) y **por análisis** — **EBIOS RM sigue siendo el predeterminado**.

- **5 métodos**: **EBIOS RM** (ANSSI, 5 talleres) · **ISO/IEC 27005:2022** (proceso por fases) · **NIST SP 800-30 Rev. 1** (Prepare / Conduct / Communicate / Maintain) · **ISO 31000:2018** (apreciación simple) · **Análisis de proyecto 360** (ISO 31000:2018: riesgo operacional completo de un proyecto).
- **Recorrido de introducción directa** (ISO 31000 / 27005 / NIST): los riesgos se introducen directamente (impacto × probabilidad) en la escala de la organización, sin escenarios EBIOS; contexto editable, consejos de fase, sugerencias de riesgos sectoriales y transversales.
- **Tres niveles de riesgo**: **bruto** (inherente) → **actual** (con las medidas existentes) → **residual** (tras el plan de acción); propietario del riesgo, medidas y acciones por riesgo, evaluación frente al apetito de riesgo.
- **Informe por método** en PDF y Excel.

### 📋 Método EBIOS RM completo

- **5 talleres guiados** con biblioteca de ejemplos clicables (valores de negocio, fuentes de riesgo, escenarios, medidas…)
- **Método Flash (Club EBIOS)**: un recorrido rápido T1 → T2 → T3 → T4 → T5 en una sola pasada, capitalizando los ejemplos y la base de seguridad, para producir rápidamente una lista de riesgos y un plan de acción
- **Guía EBIOS RM interactiva** integrada con enlaces directos a las páginas de la guía oficial de la ANSSI
- **Matriz de riesgos** visual (gravedad × probabilidad) con niveles residuales y comparación antes/después de las medidas
- Criterios **DICT** (Disponibilidad, Integridad, Confidencialidad, Trazabilidad) sobre valores de negocio y activos de soporte
- Enlaces MITRE ATT&CK en los escenarios operativos
- **Mapa radar de los pares fuente de riesgo / objetivo perseguido** (Taller 2)
- **Operadores lógicos Y/O** en los modos operativos (Taller 4)
- **Tres métodos de evaluación de la probabilidad**: exprés, estándar, avanzado (puntuación por acción elemental y cálculo de la probabilidad global)
- **Categorización EBIOS de las medidas**: gobernanza, protección, defensa, resiliencia
- **Mención de protección** del documento de análisis (no protegida → confidencial), en la portada y las exportaciones
- **Versionado x.y** de los análisis e **historial de revisiones** (ciclo operativo/estratégico)
- **Cartografía de amenaza del ecosistema** (Taller 3, ficha de método 5 de ANSSI): peligrosidad de las partes interesadas calculada con 4 subcriterios, radar polar de 3 zonas, escalas configurables, marcado de terceros críticos — [ver detalle](#️-cartografía-de-amenaza-del-ecosistema-taller-3)
- **Servicios y actores terceros**: partes interesadas (*third-party management*) agregadas sobre todos los análisis, filtrables por zona y criticidad — [ver el detalle](#-terceros-servicios-entidades-y-contratos)

### 🔐 Seguridad y marcos

- Medidas de seguridad de **15 marcos**: ISO 27001:2022 · NIST CSF 2.0 · NIST 800-53 · CIS Controls v8 · Higiene ANSSI · HDS · PCI-DSS · DORA · IEC 62443 · SOC 2 · NIST SSDF · RGS · ReCyF · TISAX/VDA-ISA · NCSC CAF v4.0 + controles personalizados — controles **localizados en 5 idiomas**
- Política de contraseñas configurable (longitud, complejidad, caducidad, historial, bloqueo)
- **MFA** configurable (código de un solo uso por **correo electrónico** o **SMS**) con ventana de confirmación de 60 min para evitar bloqueos accidentales
- **SSO de empresa OIDC** (Azure AD, Okta, Google Workspace…) integrado en NextAuth — aprovisionamiento automático (JIT) de cuentas y **RBAC gobernado por el IdP**: asignación de **grupos** del IdP (AD / SailPoint) a los roles de ACRA, resincronizados en cada inicio de sesión. **SAML 2.0** en modo mantenimiento. **SCIM 2.0** (aprovisionamiento/desaprovisionamiento por el IdP)
- Pista de auditoría completa exportable (CSV)

### 👥 Colaboración y gobernanza

- **RBAC de 12 roles** que cubre las **3 líneas de defensa**: SUPER_ADMIN · ADMIN · CISO · RISK_MANAGER · DIRECCIÓN_DE_NEGOCIO · ANALISTA · LECTOR · **CONTROLADOR** (control permanente) · **CUMPLIMIENTO** · **DPD** (protección de datos) · **AUDITOR** (3ª línea) · **OPERATIVO** (1ª línea)
- **Multiorganización**: árbol de organizaciones con perímetros jerárquicos (nodo / subárbol); un ADMIN administra **solo las cuentas de su organización**, un SUPER_ADMIN gestiona la instancia
- Flujo de aprobación: envío → revisión → aprobación (CISO o Risk Manager), con **separación de funciones** — un aprobador no puede aprobar **su propio** análisis (principio de cuatro ojos) — y **autovalidación** para organizaciones de un solo usuario (despachos individuales, donde los cuatro ojos son imposibles)
- **Aceptación de riesgos residuales** por la **Dirección de negocio** (rol dedicado de solo lectura), distinta de la validación del análisis
- **Exenciones** — aceptación *temporal* de una no conformidad de la base de seguridad: vinculada a un control de un marco o a un riesgo, **justificada, compensada, acotada en el tiempo y supervisada**. Flujo configurable por organización (**autoservicio** / validación **CISO** / CISO + **Dirección de negocio**, segunda revisión opcional por el CISO de grupo), **alertas de vencimiento**, cierre con **pruebas** y un **registro de exenciones** transversal — un entregable de cumplimiento (ISO 27001, registro de excepciones DORA)
  - Dictamen del RSSI **favorable, favorable con reservas** o desfavorable; el solicitante puede **modificar** la solicitud antes de cualquier dictamen y **retirarla** durante la revisión (conservada para la auditoría)
- Compartición de acceso por análisis con permisos individuales
- Panel de administración: gestión de usuarios (perímetro de la organización), creación de cuentas, suspensión, registros de auditoría
- **Recuperación (papelera)**: un análisis eliminado por un usuario sigue siendo restaurable por un administrador durante **30 días** antes de su purga definitiva

### 📈 Madurez — perfiles objetivo CMMI

Módulo activable por organización (desactivado por defecto). La madurez es una **capa del cumplimiento**: mismo marco, mismos puntos de control, mismas acciones — el cumplimiento indica si un control se cumple; la madurez, en qué nivel está la organización y cuál persigue.

- **Escala CMMI de 0 a 5** (Incompleto → En optimización), etiquetas y definiciones **modificables por el ADMIN** en la configuración
- **Nivel objetivo global** (la «declaración de apetito», RAS) y un objetivo propio por punto si es necesario
- **Cuadro de mando** (lectura RAD): madurez media actual y objetivo, brechas por dominio, mayores brechas, acciones abiertas y con retraso, última revisión
- Cualquier marco activo puede llevar un perfil: **NIST CSF 2.0**, **NCSC CAF v4.0**, ISO 27001, DORA, marcos personalizados…
- Una brecha se convierte en una **acción del plan de acción unificado**, compartida con el cumplimiento (sin duplicados); historial por punto, exportación CSV

### 🧩 Análisis de proyecto 360

Riesgo operacional completo de un proyecto, enfoque **ISO 31000:2018**: cuestionario de cualificación sobre **seis dominios** (ciber, TI — arquitectura y mantenimiento —, proyecto, negocio, fraude, externalización) que propone los riesgos que estudiar; riesgos clasificados por dominio; **importación de los riesgos de un análisis ciber existente** (EBIOS RM, ISO/IEC 27005, NIST SP 800-30); **cuadro de mando por dominio**; aprobación por el **RSSI y el Risk Manager** (dos dictámenes distintos). Los proyectos se lanzan desde la pestaña **Proyectos** (módulo «Proyectos 360», activo por defecto, ajustable en Configuración → Funcionalidades); el cuestionario se **rellena previamente con los datos existentes** (análisis ciber, registro TIC, procesos, registro RGPD, DORA) y se proponen los riesgos del registro, sin crear duplicados. Un proyecto puede además **servir de punto de partida de un análisis cibernético** (botón en la pestaña Proyectos o selector al crear), y el **cuadro de mando GRC** sigue el avance, los plazos, la validación CISO + Risk Manager y los riesgos altos de todos los proyectos.

- **Creación estructurada**: nombre, objetivos, fecha de puesta en servicio, sector, **subsectores** y **patrones de arquitectura del SI**; riesgos y planes de acción presentes por defecto en cada proyecto (configurables por la organización).
- **Riesgos tipo para importar** en la fase de identificación: catálogo completo agrupado por origen (registro de la organización, subsectores, arquitectura, sector, riesgos comunes a todos), contexto modificable en el sitio, casillas e importación agrupada.
- **Página del proyecto**: meteorología fijada por el jefe de proyecto, indicadores, matriz **bruto / actual / residual** filtrable por categoría, riesgos numerados **R1, R2…** de forma estable (matriz, planes de acción, exportación), planes de acción por prioridad editables (responsable, plazo, estado, prioridad en color), curva de los planes pendientes frente a la puesta en servicio, validación y aceptación de los residuales en la página.
- **Exportación PowerPoint** de la revisión del proyecto: portada, síntesis ejecutiva, cartografías actual y residual, avance de los planes.
- **Proyectos y análisis cyber vinculados** en ambos sentidos («Asociar un análisis cyber», «Asociar un proyecto»), con cambio de vista; listas de análisis y de proyectos en **vista detallada o lista simple**.

### 🤝 Terceros: servicios, entidades y contratos

- **Servicios y actores terceros**: cada parte interesada estudiada en un análisis (servicio prestado, dependencia, actor del ecosistema), consolidada en todos los análisis, con su amenaza y su zona.
- **Entidades de terceros**: la persona jurídica (LEI, país, alias) que presta estos servicios; vincula los servicios de terceros de los análisis con los **contratos del registro TIC** y con sus ofertas y usos. Creación sin duplicados, fusión con vista previa, coincidencias propuestas (LEI, nombre, alias) pero nunca aplicadas sin un clic.
- **Importación de entidades desde los servicios de terceros**, **grafo de vínculos** de una entidad (servicios de terceros ↔ entidad ↔ contratos), vinculación y desvinculación de servicios de terceros y contratos.
- **Registro de información sobre TIC** (DORA, art. 28, apartado 3): importación guiada de contratos (CSV / Excel), contratos de grupo propuestos a las filiales y confirmados por ellas, cobertura de las ofertas por contrato.

### 🧭 Gobernanza del riesgo

- **Apetito de riesgo (RAS / RAD)**: declaración de apetito (umbrales por categoría, madurez objetivo) y cuadro de mando (riesgos por encima del apetito, brechas de madurez, KRI en alerta) con indicadores de estado
- **Pruebas de resiliencia operativa digital (DORA, artículos 24 a 26)**: programa anual, tipos de pruebas oficiales, hallazgos, funciones esenciales o importantes, vencimiento de la TLPT e **informe sobre la revisión del marco de gestión del riesgo relacionado con las TIC** (artículo 6, apartado 5) en Word
- **Proceso del mapa de riesgos**: el enfoque explicado paso a paso, modificable por la gobernanza, con el estado de revisión del mapa

### 📊 Exportación y reporting

- Exportación **PDF** estructurada de varias páginas (resumen ejecutivo, KPIs, talleres, medidas, anexos metodológicos)
- Exportación **Excel (.xlsx)** con todos los datos tabulares por pestaña
- Exportación **JSON** (copia de seguridad completa, reimportable) y **CSV** (datos tabulares)
- Importación de análisis desde JSON o CSV
- **Paquetes de comité** (PDF) con un **banner de «nivel de riesgo global»** (semáforo MAYOR / MODERADO / MENOR) y un **mapa de calor** de riesgo (gravedad × probabilidad) — el mensaje de un expediente de un vistazo

### 🗄️ Protección de datos (DPD / RGPD)

- **Registro de actividades de tratamiento (RAT — RGPD art. 30)**: registro por organización reservado al **DPD**, con **control de exhaustividad** (finalidad, categorías de personas/datos, destinatarios, plazo de conservación, medidas de seguridad, garantías de transferencia fuera de la UE)
- **Ayuda a la decisión EIPD (art. 35)**: detección automática de tratamientos que requieren una evaluación de impacto (datos de categorías especiales art. 9, observación sistemática a gran escala)
- **Tratamientos tipo para importar** línea por línea (registro modelo simplificado, 5 idiomas)

### 🤖 Registro de IA — algoritmos y sistemas de inteligencia artificial

Módulo activable por organización (desactivado por defecto), reservado a la gobernanza (ADMIN, RSSI, Risk Manager, Cumplimiento, DPD).

- Ficha por sistema: finalidad, proveedor, datos utilizados (incluidas categorías especiales), ayuda a la decisión o decisión automatizada, supervisión humana, controles de sesgos y deriva, **revisión anual** (retraso señalado), vínculo con el análisis de riesgos y la EIPD.
- **Clasificación indicativa** con arreglo al **Reglamento (UE) 2024/1689** (Reglamento de Inteligencia Artificial) — probable alto riesgo (anexo III), obligaciones de transparencia (art. 50) o por calificar — siempre presentada como **por verificar** por el asesor jurídico o el DPD.
- **Sistemas tipo para importar** (asistente de IA generativa, agente conversacional, preselección de candidaturas, detección de fraude, evaluación de la solvencia…), 5 idiomas.

### 🔌 Interoperabilidad y API

- **API pública v1** (REST, autenticación por clave — Bearer): lectura del **registro de riesgos**, los **controles** y los **incidentes**; especificación **OpenAPI** integrada
- **Importación masiva** por API (registro de riesgos, controles), con notificación de errores por línea
- **Webhooks salientes firmados** (HMAC): notificación a un sistema externo (SOAR/SIEM/ITSM) ante eventos (riesgo creado, incidente declarado…), con reintentos y protección anti-SSRF
- **SSO OIDC + SCIM** (véase *Seguridad*) para conectar la autenticación y el aprovisionamiento al directorio de la empresa

### 🤖 Asistentes de IA (servidor MCP)

Un asistente de IA (Claude, Codex, Mistral Vibe…) se conecta a ACRA mediante el **Model Context Protocol** con una
clave de organización. **Lee** el contexto, solicita las **recomendaciones calculadas por ACRA** (sin IA externa) y
**propone**; **nada se escribe sin validación humana** (menú *Propuestas MCP*, con los derechos habituales de cada
rol). Desactivado por defecto: interruptor de instancia (superadministrador) y de organización (administrador).

- **Lectura**: marcos de referencia y requisitos, taxonomía de riesgos, ejemplos por sector, subsectores y patrones
  de arquitectura de SI, catálogo sectorial, postura de riesgo, análisis y proyectos 360, regímenes de notificación
  de incidentes, campos DORA, pruebas de resiliencia
- **Recomendaciones**: riesgos y escenarios, plan de control
- **Propuestas**: proyecto 360; **nuevo análisis** redactado a partir de una expresión de necesidades o **recuperación
  de un análisis existente** (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30); **PSSI** importada como marco de
  medidas, documento de la biblioteca y seguimiento de conformidad; riesgos (valoraciones bruta / actual / residual,
  medidas y planes), medidas, planes de acción, evaluaciones de conformidad, importación en un análisis existente
- **Actividad MCP** (administrador): claves MCP y su estado, llamadas y errores en 30 días, herramientas más usadas,
  propuestas por clave, creación de una clave con el único derecho `mcp` y su comando de conexión, **revocación inmediata**
- Aislamiento estricto por organización, registro de cada llamada (`MCP_TOOL_INVOKED`) y de cada decisión,
  120 llamadas por minuto y por clave

```bash
claude mcp add --transport http acra https://<instance>/api/mcp --header "Authorization: Bearer $ACRA_MCP_KEY"
```

Guía de conexión para un asistente (clave, transporte, herramientas, errores, en francés):
[`docs/mcp-clients.md`](docs/mcp-clients.md).

### 🌐 UX y accesibilidad

- Interfaz en **5 idiomas**: Français · English · Deutsch · Español · Italiano
- **Autoguardado** en cada modificación (sin pérdida de datos)
- **Autocompletado** de campos repetitivos (organización, fuentes de riesgo, partes interesadas, medidas, valores de negocio, activos de soporte, entidad) a partir de los valores ya introducidos en el ámbito — homogeneiza las etiquetas y reduce la reescritura
- **Valores por defecto inteligentes**: organización precargada en un nuevo análisis; **vencimiento de las acciones calculado según su prioridad** (Crítica / Mayor / Moderada), plazos configurables por organización; marcos de referencia **premarcados según el sector**
- Panel con KPIs, gráficos, alertas de riesgos críticos, búsqueda global
- Tema claro / oscuro / automático
- Conforme a RGAA: navegación por teclado, ARIA, contrastes accesibles

---

## 🎬 Demo

![Demo ACRA — inicio, panel y módulos principales](docs/screenshots/acra-demo.gif)

## 📸 Vista previa de la interfaz

| | Tema claro | Tema oscuro |
|---|---|---|
| **Página de inicio** | ![](docs/screenshots/accueil-light.png) | ![](docs/screenshots/accueil-dark.png) |
| **Planes de acción** | ![](docs/screenshots/plans-action-light.png) | ![](docs/screenshots/plans-action-dark.png) |
| **Ficha de una acción (orígenes y ajustes)** | ![](docs/screenshots/plan-fiche-light.png) | ![](docs/screenshots/plan-fiche-dark.png) |
| **Hoja de ruta** | ![](docs/screenshots/plan-feuille-light.png) | ![](docs/screenshots/plan-feuille-dark.png) |
| **Panel** | ![](docs/screenshots/dashboard-light.png) | ![](docs/screenshots/dashboard-dark.png) |
| **Mis análisis** | ![](docs/screenshots/analyses-light.png) | ![](docs/screenshots/analyses-dark.png) |
| **Taller 1 — Encuadre y base** | ![](docs/screenshots/atelier1-light.png) | ![](docs/screenshots/atelier1-dark.png) |
| **Taller 5 — Tratamiento del riesgo** | ![](docs/screenshots/atelier5-light.png) | ![](docs/screenshots/atelier5-dark.png) |
| **Mapa de riesgos** | ![](docs/screenshots/risques-light.png) | ![](docs/screenshots/risques-dark.png) |
| **Taller 3 — Cartografía del ecosistema** | ![](docs/screenshots/ecosystem-radar-light.png) | ![](docs/screenshots/ecosystem-radar-dark.png) |
| **Proyecto 360** | ![](docs/screenshots/projet-360-light.png) | ![](docs/screenshots/projet-360-dark.png) |
| **Incidentes y pérdidas** | ![](docs/screenshots/grc-incidents-light.png) | ![](docs/screenshots/grc-incidents-dark.png) |
| **Cumplimiento** | ![](docs/screenshots/grc-conformite-light.png) | ![](docs/screenshots/grc-conformite-dark.png) |
| **Madurez** | ![](docs/screenshots/maturite-light.png) | ![](docs/screenshots/maturite-dark.png) |
| **Configuración (escalas y matriz)** | ![](docs/screenshots/configuration-light.png) | ![](docs/screenshots/configuration-dark.png) |
| **Administración** | ![](docs/screenshots/admin-light.png) | ![](docs/screenshots/admin-dark.png) |
| **Registro de auditoría** | ![](docs/screenshots/admin-audit-light.png) | ![](docs/screenshots/admin-audit-dark.png) |

---

## 🏛️ Módulo GRC — Gobernanza, Riesgos y Cumplimiento

Más allá del análisis de riesgos (EBIOS RM, ISO/IEC 27005, ISO 31000, NIST SP 800-30), ACRA incorpora una **base GRC completa** estructurada según el modelo de las **tres líneas de defensa**, pensada para entidades reguladas (banca, seguros, salud) y alineada con **DORA**, **NIS2** e **ISO/IEC 27001/27002**. Cada módulo se activa por organización; la navegación cambia automáticamente al «modo GRC» en cuanto un módulo de 2.ª/3.ª línea está activo.

Cinco menús: **Pilotaje**, **Gestión de riesgos**, **Registros** (riesgos, procesos, incidentes, TIC, RGPD, IA),
**Cumplimiento** y **Regulatorio** (DORA, seguimiento del regulador, pruebas de resiliencia, informes) — un sexto, **Control y auditoría**, aparece si se activan esos módulos.

**Contenido sectorial**: catálogos de procesos, riesgos, controles tipo, KRI y misiones de auditoría por sector (banca,
seguros, mutualidades, sanidad, protección social, sector público, industria, defensa, educación, agricultura,
inmobiliario, medios, turismo, asociaciones…) y por **patrón de arquitectura del SI** (24 patrones: exposición, zonas,
interconexiones, administración, puestos), importables línea por línea con su procedencia. El administrador puede
**reducir la lista de sectores propuestos** a su organización.

> Las capturas siguientes proceden del **conjunto de demostración realista** (sector bancario), anclado en amenazas públicas (ENISA Threat Landscape). Cargable y purgable: `npm run db:seed:demo` / `npm run db:seed:demo:purge` (en Docker: `docker compose exec app node .seed-runtime/seed-demo-realistic.cjs`, `--purge` para retirarlo).

### 📊 Pilotaje GRC — cuadro de mando consolidado

Vista de dirección que agrega, por subárbol de organizaciones, la **postura de riesgo** y el avance de los planes de acción: registro (altos/medios/bajos), pérdidas netas (LDC), incidentes abiertos, tasa de cumplimiento, anomalías de control, constataciones críticas, apetito, KRIs e incidentes **TIC mayores DORA**. Generación con un clic de los **paquetes de comité** y del **informe de control interno** (PDF/PPTX).

<img src="docs/screenshots/grc-pilotage-light.png" width="49%"> <img src="docs/screenshots/grc-pilotage-dark.png" width="49%">

### 📚 Marcos y requisitos — cumplimiento *demostrado*

Los **marcos incluidos** (ISO 27001, NIST CSF/800-53, CIS, ANSSI, HDS, PCI-DSS, DORA, IEC 62443, SOC 2, RGS, ReCyF…) y sus **marcos propios** (PSSI, políticas internas) desglosados en **puntos de control controlables y auditables**. Una **política de seguridad por defecto** (base DORA + ISO 27001/27002, con sus misiones) se inicializa con un clic. La **cobertura** de cada requisito se **deriva de los controles reales** y de las constataciones de auditoría — el cumplimiento se *demuestra*, no solo se declara.

<img src="docs/screenshots/grc-referentiels-light.png" width="49%"> <img src="docs/screenshots/grc-referentiels-dark.png" width="49%">

La **cobertura derivada** de un marco: el estado de cada requisito (conforme / parcial / anomalía / no cubierto) se calcula a partir de los **controles reales** que lo cubren y de las constataciones de auditoría — aquí la PSSI de StarBank cubierta por los controles permanentes.

### 🚨 Incidentes y pérdidas — reporting DORA (art. 19)

Declaración en 1.ª línea, calificación en 2.ª línea, pérdidas en lógica **LDC** (bruto, recuperaciones, neto). Cada incidente se **clasifica automáticamente según DORA** (menor / significativo / mayor); para los incidentes mayores, los **plazos de notificación del art. 19** (inicial / intermedio / final) se calculan y se siguen, y el **registro ITS** es exportable.

- **Notificaciones**: una pantalla única para DORA (campos y listas de valores del glosario oficial, complementos del anexo I del Reglamento de Ejecución (UE) 2025/302, exportación Excel y JSON) y los demás regímenes activados — NIS2, RGPD art. 33 (rúbricas, exportación), CRA art. 14, SEC 8-K, NYDFS 500.17, HIPAA, reguladores bancarios estadounidenses (36 h), FTC — con plazos en días o días hábiles, ficha informativa por régimen y recordatorios; la herramienta no transmite nada a la autoridad.
- **Incidentes tipo** (catálogo de 28 incidentes cyber y no cyber, adaptado a los sectores de la organización) para rellenar una notificación; un incidente puede afectar a **varios riesgos** del registro.
- **Eliminación recuperable**: un incidente eliminado puede ser restaurado tal cual por un administrador durante 30 días (trazas de auditoría y SIEM).

<img src="docs/screenshots/grc-incidents-light.png" width="49%"> <img src="docs/screenshots/grc-incidents-dark.png" width="49%">

### ✅ Control permanente (N1/N2) & 🔎 Auditoría interna (3.ª línea)

Biblioteca de **controles permanentes** vinculados a la malla (riesgo / proceso / requisito de marco), ejecutados periódicamente, con **eficacia observada** (bucle RCSA) y **campañas de control N1**. En la 3.ª línea, la **auditoría interna** planifica misiones, formula **constataciones** (criticidad + recomendación) y sigue su resolución; las recomendaciones del **regulador** (ACPR/BCE) se siguen en el mismo flujo.

> 🚧 Módulos **en proceso de ampliación**, activables por el administrador: evalúelos antes de un uso habitual.

### 🛡️ Cumplimiento & 🗂️ Biblioteca documental

Seguimiento del **cumplimiento** por marco (mapa de calor multi-organizaciones, exportación **SoA** CSV/PDF) y **biblioteca documental** GRC (PSSI, estrategias, políticas): depósito versionado, vinculado a un marco / riesgo / organización, descarga autenticada.

<img src="docs/screenshots/grc-conformite-light.png" width="49%"> <img src="docs/screenshots/grc-conformite-dark.png" width="49%">

<img src="docs/screenshots/grc-documents-light.png" width="49%">

### 📄 Producciones regulatorias listas para usar

- **RAS** — Risk Appetite Statement (PDF)
- **SoA** — Statement of Applicability / declaración de aplicabilidad (PDF)
- **Paquetes de comité** — Riesgos / Cumplimiento / Incidentes (PDF)
- **Informe anual de control interno** — 3 líneas de defensa + apartado de resiliencia DORA (PDF **y PPTX**)
- **Registro DORA ITS** de incidentes mayores (art. 19) y **registro de información de terceros TIC** (art. 28) — CSV
- **Mapa de riesgos** (PDF)

---

## 🚀 Inicio rápido (Docker)

**No se requiere ninguna instalación local de Node, npm o Prisma**: la imagen Docker
incluye todas las dependencias y el cliente Prisma, y aplica las migraciones
automáticamente al arrancar (servicio `migrator`).

```bash
git clone https://github.com/bdudout/acra.git
cd acra
make setup        # genera .env + secretos aleatorios (interactivo)
docker compose up -d
```

> ¿Sin `make`? Usa directamente: `./scripts/setup.sh` (o `npm run setup`).
> Instalación automatizada / CI (sin preguntas): `./scripts/setup.sh --auto`.
> **Windows**: vea la sección [🪟 Windows](#-windows) (instalador de prueba con un doble clic, o instalación desde el código con WSL).

`setup.sh` genera por ti secretos fuertes (`NEXTAUTH_SECRET`, contraseña de
PostgreSQL, `SECRETS_ENCRYPTION_KEY`) y **solo regenera los valores que faltan**
si se vuelve a ejecutar (detalles en la sección «Instalación detallada» más abajo).

**La aplicación está disponible en http://localhost:3000.**
Crea tu cuenta en `/auth/register` — **la primera cuenta creada se convierte
automáticamente en SUPER-ADMINISTRADOR de instancia**.

Para cargar los datos de demostración (opcional, nunca en producción):

```bash
docker compose exec app node .seed-runtime/seed.cjs
# Cuenta demo creada: admin@chu-metropole.fr / Acra@Admin2024!
# ⚠️ Solo para pruebas — cambia/elimina esta cuenta antes de cualquier puesta en producción
```

---

## 🪟 Windows

**Probar la última versión estable, sin compilar nada**: descargue
[`scripts/windows/Installer-ACRA.bat`](scripts/windows/Installer-ACRA.bat) («Download raw file») y haga doble clic.
Instala Docker Desktop si hace falta, descarga la imagen publicada de la release, genera los secretos, crea una cuenta
de administrador de prueba y abre http://localhost:3000. Guía del probador (en francés):
[docs/installation-windows-testeur.md](docs/installation-windows-testeur.md).

**Instalar desde el código fuente:**

| Requisito | Por qué |
|---|---|
| Windows 10 22H2 u 11, 64 bits, virtualización activada en la BIOS | Docker Desktop se apoya en WSL 2 |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (motor WSL 2) | contenedores de base de datos y aplicación |
| Una distribución **WSL** (recomendado) o [Git for Windows](https://git-scm.com/download/win) (Git Bash) | `scripts/setup.sh` y los scripts de explotación son bash; `make` no existe en Windows |
| 8 GB de RAM en el equipo, 4 GB asignados a Docker | la construcción de la imagen (Next.js) necesita por sí sola ≈ 2 GB |

```bash
# En una terminal WSL (o Git Bash)
git clone https://github.com/bdudout/acra.git && cd acra
./scripts/setup.sh --auto
docker compose up -d
docker compose exec app node scripts/create-admin.mjs admin@example.com SUPER_ADMIN
```

Los finales de línea de los scripts se fuerzan a LF con `.gitattributes`: un clon reciente funciona sin ajustes. Si una
copia antigua muestra `$'\r': command not found`, vuelva a clonar o ejecute `sed -i 's/\r$//' scripts/*.sh`.

---

## 📦 Instalación detallada

### Requisitos previos

| Herramienta | Versión mínima | Notas |
|-------------|----------------|-------|
| Docker Desktop | 4.x | o Docker Engine + Compose v2 |
| Memoria | 4 GB asignados a Docker (construcción de la imagen) | 8 GB en el equipo; la aplicación sola funciona con 1 GB |
| Puertos libres | 3000 (y 5432, publicado solo en 127.0.0.1) | configurables en `docker-compose.yml` |

> **Sin Docker** (desarrollo local): se requieren Node.js 20+ y PostgreSQL 14+ — ver [Desarrollo local](#-desarrollo-local).

---

### Paso 1 — Clonar el repositorio

```bash
git clone https://github.com/bdudout/acra.git
cd acra
```

---

### Paso 2 — Configurar el entorno (automatizado)

El script de setup crea el archivo `.env` y **genera secretos fuertes**. Es
**idempotente**: al reejecutarlo, conserva los valores ya definidos y solo completa lo que falta.

```bash
./scripts/setup.sh          # interactivo (pide la URL pública)
# o, sin ninguna interacción (secretos aleatorios, URL por defecto):
./scripts/setup.sh --auto
```

El script rellena automáticamente:

| Variable | Función | Generado por setup.sh |
|----------|---------|:---:|
| `NEXTAUTH_SECRET` | Firma de las sesiones JWT | ✅ aleatorio (48 B) |
| `POSTGRES_PASSWORD` | Contraseña de PostgreSQL | ✅ aleatorio (32 car.) |
| `SECRETS_ENCRYPTION_KEY` | Cifrado AES-256-GCM de los secretos en BD (OIDC, SMS, SMTP) | ✅ aleatorio (48 B) |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Clave de las Server Functions de Next.js, leída al construir la imagen: estable de una construcción a otra (precaución en instancia única, obligatoria en multiinstancia) | ✅ base64 de 32 B, **nunca se regenera** (ni con `--force`) |
| `AUDIT_CHAIN_KEY` | Clave de encadenamiento del registro de auditoría (HMAC-SHA256): guárdela en una bóveda y respáldela con los secretos; **no la cambie nunca** (las entradas ya selladas dejarían de ser verificables). Ausente en producción: advertencia al arrancar | ✅ base64 de 32 bytes, **nunca regenerada** (ni con `--force`) |
| `DATABASE_URL` | Conexión Prisma | ✅ derivada de las variables PostgreSQL |
| `POSTGRES_USER` / `POSTGRES_DB` | Identidad de la base | `acra_user` / `acra_rm` |
| `NEXTAUTH_URL` | URL pública | solicitada (por defecto `http://localhost:3000`) |

> **Multiinstancia (alta disponibilidad)**: `./scripts/setup.sh --profil ha` (o `--profil ha --auto` con los parámetros en el entorno) genera la clave de las Server Functions y la contraseña de Redis, pide la base de datos externa, el almacenamiento S3 y Redis, **valida antes de escribir** el `.env` (permisos `600`) y comprueba con `docker compose … config`. Procedimiento completo (en francés): [docs/deploiement-haute-disponibilite.md § 6](docs/deploiement-haute-disponibilite.md#6-procédure-de-déploiement).

> **Configuración manual** (alternativa): `cp .env.example .env` y luego reemplaza
> todos los valores `CHANGEZ_MOI`. Genera un secreto con `openssl rand -base64 48`.
>
> ⚠️ **Producción**: `NEXTAUTH_URL` debe ser **HTTPS**. Nunca hagas commit de `.env`
> (ya está en `.gitignore`). Si cambia `SECRETS_ENCRYPTION_KEY`, los secretos ya
> cifrados en la base deberán reintroducirse en la interfaz de administración.

---

### Paso 3 — Arrancar los servicios

```bash
docker compose up -d
```

Docker lanza 4 servicios:
- **`db`** — PostgreSQL 16 (puerto 5432, publicado solo en `127.0.0.1`)
- **`migrator`** — ejecuta `prisma migrate deploy` al arrancar (luego se detiene)
- **`app`** — Aplicación Next.js (puerto 3000)
- **`backup`** — copias de seguridad automáticas de PostgreSQL (rotación de 7 días)

Comprobar que todo funciona:

```bash
docker compose ps
# Todos los servicios deben estar en estado "running" (excepto migrator: "exited 0")

curl http://localhost:3000/api/health
# {"status":"ok","db":"connected","timestamp":"..."}
```

---

### Comandos útiles

```bash
# Ver los logs en tiempo real
docker compose logs -f app

# Detener los servicios
docker compose down

# Detener Y eliminar los volúmenes (borra la base de datos)
docker compose down -v

# Recompilar tras modificar el código
docker compose up -d --build

# Acceder a la base de datos vía psql (usa las credenciales del contenedor)
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'

# Ejecutar un seed de datos de demostración
docker compose exec app node .seed-runtime/seed.cjs

# Lanzar las migraciones manualmente
docker compose exec app npx prisma migrate deploy
```

---

### Actualización

Dos canales:
- **stable** — última versión validada (rama `stable`, alineada con la última release publicada);
- **beta** — última versión validada + cambios posteriores (rama `main`, versión `x.y.z-beta.n`).

```bash
scripts/update.sh stable   # o: scripts/update.sh beta
```

El script se niega a ejecutarse con cambios locales, hace una copia de la base
(`backups/`), actualiza el código solo por avance rápido, reconstruye, aplica las
migraciones y comprueba el estado; si falla, muestra el comando de vuelta atrás.
Equivalente manual: `git checkout stable && git pull && docker compose up -d --build`.

**Botón «Actualizar»** (Administración → Versión): un único comando en el servidor, con
el usuario que gestiona Docker:

```bash
scripts/update-agent.sh --install     # añade la tarea cron; en producción: --install -f docker-compose.yml -f docker-compose.production.yml
```

La aplicación no ejecuta ningún comando: deposita una solicitud que ejecuta el agente
(copia de seguridad, actualización, reconstrucción, comprobación de estado).
Desinstalación: `scripts/update-agent.sh --uninstall`.

**Instancia anterior a la v1.0.3** (sin estos scripts): una actualización manual, una sola
vez; después toman el relevo el botón y `scripts/update.sh`:

```bash
git fetch origin && git checkout stable && git pull   # o quedarse en main para la beta
scripts/update-agent.sh --install                      # opcional: activa el botón
docker compose up -d --build
```

**Punto de restauración y reversión automática.** Antes de cambiar nada, la actualización detiene la aplicación y crea un **punto de restauración verificado** (`scripts/acra-snapshot.sh`: volcado de la base en formato custom, documentos, sumas de verificación, clon de la base para una restauración rápida). Si falla la migración, el arranque o el control de salud, la **reversión es automática** (código, base, documentos) y el resultado aparece en Administración → Versión, que también lista los puntos y ofrece **«Volver a este punto»** (hay que escribir la versión para confirmar). Variables: `ACRA_BACKUP_DIR`, `ACRA_SNAPSHOT_KEEP`, `ACRA_BACKUP_AGE_RECIPIENT` (cifrado `age`), `ACRA_FAILED_DB_RETENTION_DAYS`. Espacio en disco necesario: aproximadamente 2 × la base + los documentos. Procedimiento manual: `docs/runbook-exploitation.md` § 6.

---

### Copia de seguridad y restauración

Las copias de PostgreSQL están automatizadas en `docker-compose.yml` (número de copias conservadas: `BACKUP_KEEP`, 7 por defecto).
**Administración → Versión** programa **copias diarias, semanales y mensuales** (3 copias por defecto, estimación del espacio
necesario), ofrece «Hacer copia ahora» y supervisa la **copia externa** de los puntos de restauración (directorio, comando o
almacenamiento compatible S3); **Administración → Almacenamiento** sigue el espacio ocupado y libera la caché sin impacto.
Procedimientos: `docs/runbook-exploitation.md`.

```bash
# Copia manual
docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup_$(date +%Y%m%d).sql

# Restauración
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"' < backup_20240115.sql
```

---

## 🔧 Desarrollo local

Para contribuir o personalizar ACRA sin Docker:

### Requisitos previos

- **Node.js** 20+ (`node --version`)
- **PostgreSQL** 14+ (o Docker solo para la BD)
- **npm** 10+

### Instalación

```bash
# 1. Clonar el repositorio
git clone https://github.com/bdudout/acra.git
cd acra

# 2. Instalar las dependencias (también genera el cliente Prisma vía postinstall)
npm install

# 3. Arrancar PostgreSQL vía Docker (la opción más simple)
docker run -d --name acra-db \
  -e POSTGRES_USER=acra_user \
  -e POSTGRES_PASSWORD=acra_secret \
  -e POSTGRES_DB=acra_rm \
  -p 5432:5432 postgres:16-alpine

# 4. Configurar el entorno (genera .env con secretos)
./scripts/setup.sh --auto
# En local sin Docker para la app, apunta la base a localhost:
sed -i 's/@db:5432/@localhost:5432/' .env

# 5. Aplicar las migraciones y generar el cliente Prisma
npx prisma migrate deploy
npx prisma generate

# 6. (Opcional) Cargar los datos de demostración
npx prisma db seed

# 7. Arrancar en modo desarrollo (hot reload)
npm run dev
```

La aplicación está disponible en **http://localhost:3000**

### Scripts disponibles

```bash
npm run dev          # Servidor de desarrollo (hot reload)
npm run build        # Build de producción
npm run start        # Servidor de producción (tras el build)
npm run setup        # (Re)genera el archivo .env (secretos faltantes)
npm test             # Pruebas unitarias Vitest (una vez)
npm run test:watch   # Pruebas en modo watch
npm run test:coverage # Informe de cobertura
npx tsc --noEmit     # Verificación TypeScript sin compilación
```

### Flujo TDD

> **TDD obligatorio**: cada nueva funcionalidad debe ir acompañada de una prueba escrita *antes* de la implementación. Ver [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
# 1. Escribir la prueba (debe fallar)
# → src/__tests__/unit/lib/mi-feature.test.ts

# 2. Lanzar en watch para ver el rojo
npm run test:watch

# 3. Implementar hasta el verde
# 4. Refactorizar
```

---

## 🏗️ Arquitectura

```
ebios-rm/
├── src/
│   ├── app/                          # Páginas Next.js (App Router)
│   │   ├── page.tsx                  # Landing page
│   │   ├── dashboard/                # Panel de KPIs
│   │   ├── analyses/                 # Lista, creación, detalle
│   │   │   └── [id]/atelier/[num]/  # Los 5 talleres EBIOS RM
│   │   ├── risques/                  # Vista global de riesgos
│   │   ├── actions/                  # Plan de acción global (filtros)
│   │   ├── auth/                     # Login / Register / Reset
│   │   ├── admin/                    # Administración (solo ADMIN)
│   │   │   ├── users/                # Gestión de usuarios
│   │   │   ├── security/             # Política MFA, SSO, contraseña
│   │   │   ├── audit/                # Registro de auditoría
│   │   │   └── config/               # Configuración de la organización
│   │   ├── configuration/            # Escalas, matriz, marcos
│   │   └── profile/                  # Perfil, idioma, tema
│   │   └── api/                      # Rutas API REST (Next.js)
│   ├── components/
│   │   ├── workshops/                # Atelier1.tsx → Atelier5.tsx
│   │   ├── Navbar.tsx                # Navegación principal + búsqueda
│   │   ├── RiskMatrix.tsx            # Matriz de riesgos interactiva
│   │   ├── WorkshopProgress.tsx      # Barra de progreso de talleres
│   │   ├── EbiosGuide.tsx            # Guía interactiva EBIOS RM
│   │   ├── FrameworkControlsPanel.tsx # Panel de medidas multi-marco
│   │   └── AnalysesChart.tsx         # Gráficos del panel
│   └── lib/
│       ├── ebios-data.ts             # Biblioteca EBIOS RM (sugerencias)
│       ├── frameworks-data.ts        # Controles ISO 27001, NIST, CIS…
│       ├── permissions.ts            # Matriz RBAC centralizada
│       ├── logger.ts                 # Logs estructurados Winston + audit trail
│       ├── useAutoSave.ts            # Hook React de autoguardado
│       ├── password-policy.ts        # Validación de política de contraseñas
│       ├── prisma.ts                 # Cliente Prisma singleton
│       └── i18n/                     # Traducciones (fr/en/de/es/it)
├── prisma/
│   ├── schema.prisma                 # Modelo de datos PostgreSQL
│   └── migrations/                   # Migraciones SQL versionadas
├── src/__tests__/                    # Pruebas unitarias Vitest
├── docker-compose.yml
├── Dockerfile
└── .env.example
```

### Stack técnico

| Capa | Tecnología | Versión |
|------|------------|---------|
| Framework | Next.js App Router (Server + Client Components) | 16 |
| Lenguaje | TypeScript strict | 5 |
| Base de datos | PostgreSQL | 16 |
| ORM | Prisma | 5 |
| Autenticación | NextAuth.js (credentials + JWT) | 4 |
| UI | Tailwind CSS | 4 |
| Exportación PDF | @react-pdf/renderer (servidor) | — |
| Exportación Excel | ExcelJS | — |
| Pruebas | Vitest + Testing Library | — |
| Logs | Winston (JSON estructurado) | — |
| Despliegue | Docker + Docker Compose | — |

---

## 🔒 Seguridad

### Medidas implementadas

- Contraseñas con hash **bcrypt** (coste 12)
- Sesiones **JWT** firmadas (`NEXTAUTH_SECRET`)
- Middleware de autenticación Next.js en todas las rutas protegidas
- **Cabeceras HTTP de seguridad**: X-Frame-Options, CSP, X-Content-Type-Options, Referrer-Policy, HSTS
- Validación de entradas del lado servidor: esquemas **Zod** (autenticación, políticas de administración) y **sanitizadores por lista blanca** en talleres e importaciones (anti asignación masiva, CWE-915)
- Aislamiento de datos por usuario + RBAC por análisis
- **Pista de auditoría completa** (tabla `AuditLog`) para todas las acciones sensibles, exportable a CSV
- Rate limiting en las rutas de autenticación
- **MFA** configurable con ventana de seguridad (autodesactivación si no se confirma en 60 min)
- **SSO** SAML 2.0 / OIDC configurable

### Checklist de producción

```bash
# 1. Generar todos los secretos (NEXTAUTH_SECRET, contraseña de PostgreSQL,
#    SECRETS_ENCRYPTION_KEY) con un solo comando — idempotente:
./scripts/setup.sh --auto

# 2. Definir la URL pública HTTPS en .env
#    NEXTAUTH_URL=https://acra.midominio.es   (HTTPS obligatorio)

# 3. Colocar detrás de un proxy inverso HTTPS (Nginx, Caddy, Traefik + TLS)

# 4. NO cargar el seed de demo en producción. Si se hizo por error:
#    inicia sesión en /admin/users y elimina/reinicia admin@chu-metropole.fr

# 5. Arrancar y comprobar el health check
docker compose up -d
curl https://tu-dominio.com/api/health
# {"status":"ok","db":"connected",...}
```

> La **primera cuenta** creada en `/auth/register` se convierte en **ADMINISTRADOR**.
> Créala inmediatamente tras el despliegue para evitar que un tercero se atribuya
> ese rol (el registro está abierto por defecto).

> Se ha realizado una auditoría de seguridad OWASP/WSTG completa de la aplicación. Ver el informe en [docs/](./docs/).

---

## 📖 Los 5 talleres EBIOS RM

| # | Taller | Descripción |
|---|--------|-------------|
| **T1** | Encuadre y base de seguridad | Alcance, misiones, valores de negocio (criterios DICT), activos de soporte, eventos temidos, marcos de seguridad |
| **T2** | Fuentes de riesgo | Identificación de atacantes, objetivos perseguidos (pares FR/OP), niveles de pertinencia P1/P2 |
| **T3** | Escenarios estratégicos | Ecosistema, **cartografía de amenaza de las partes interesadas** (radar de peligrosidad), caminos de ataque, medidas de seguridad del ecosistema |
| **T4** | Escenarios operativos | Acciones técnicas de los atacantes, probabilidad, enlaces MITRE ATT&CK |
| **T5** | Tratamiento del riesgo | Estrategias de tratamiento (reducción, transferencia, rechazo, aceptación), medidas por marco, riesgos residuales, plan de acción |

> **⚡ Método Flash (Club EBIOS)**: un recorrido rápido T1 → T2 → T3 → T4 → T5, disponible desde el panel. Conforme al enfoque «Flash» del Club EBIOS, todos los talleres se recorren en una sola pasada capitalizando los ejemplos y la base de seguridad, concentrándose en los escenarios más pertinentes (≈ 5 máx). La escala y la matriz siguen siendo las configuradas por el administrador. Ideal para un primer análisis o un contexto restringido.

---

## 🗺️ Cartografía de amenaza del ecosistema (Taller 3)

ACRA implementa la **ficha de método 5 de ANSSI / Club EBIOS** («estimar la peligrosidad de las partes interesadas») para priorizar los terceros del ecosistema: proveedores, prestadores, clientes, socios, reguladores.

El nivel de amenaza de un tercero se calcula a partir de **4 subcriterios** valorados en escalas cualitativas configurables:

```text
              Dependencia × Penetración             (exposición, ↑ amenaza)
amenaza  =  ───────────────────────────────────
              Madurez cibernética × Confianza        (fiabilidad, ↓ amenaza)
```

Los terceros se sitúan en un **radar polar**: cuanto más cerca del centro, mayor es la amenaza. Tres zonas de **igual anchura** — peligro / control / vigilancia — guían la priorización (los terceros en peligro o control son *críticos* y alimentan los escenarios estratégicos).

| Radar de amenaza | Esquema de cálculo (ayuda integrada) |
|---|---|
| ![Radar de amenaza del ecosistema](docs/screenshots/ecosystem-radar-light.png) | ![Cálculo del nivel de amenaza](docs/screenshots/ecosystem-formula-light.png) |

**Lectura del radar:**

- **Color** del punto = fiabilidad cibernética (rojo baja → verde alta)
- **Tamaño** del punto = exposición (mayor = más expuesto)
- **Anillos** = zonas de amenaza (peligro naranja · control amarillo · vigilancia verde)
- **★** = tercero marcado como *crítico* (manual)
- **Etiqueta** = nombre corto editable (clic o **doble clic** en el punto) o ref. `T1, T2…`
- Al pasar el cursor sobre un punto → detalle de los 4 subcriterios, exposición/fiabilidad y amenaza

**Terceros de rango 2 / 3 (profundidad del ecosistema)** — conforme a la ficha de método 5 del Club EBIOS, un tercero crítico puede descomponerse en **partes interesadas conexas** (p. ej. el alojador de un proveedor, el subcontratista de un socio). ACRA gestiona tres rangos de profundidad: desde un tercero crítico, el botón **«+ PP conexa»** añade una parte interesada de **rango 2**, a su vez divisible en **rango 3**. En el radar, una casilla **«Rangos 2/3»** muestra estos terceros conexos (ocultos por defecto), atenuados y **vinculados a su tercero padre mediante una línea de puntos**, con evitación automática de solapamientos de puntos y etiquetas. El resumen ejecutivo (PDF) se centra en los terceros de rango 1 para la legibilidad.

**Escalas configurables** — cada nivel de los 4 criterios (1→4 por defecto) puede renombrarse en `Configuración → Ecosistema`, con adición/eliminación de niveles (solo ADMIN). El radar se adapta automáticamente a la escala.

![Escalas de peligrosidad configurables](docs/screenshots/ecosystem-scales-light.png)

**Vista transversal de Terceros** — la página **Terceros** agrega las partes interesadas de **todos** los análisis, filtrables por zona y criticidad (★), para una gestión de terceros (*third-party management*) a escala de la organización. Un mismo tercero puede aparecer varias veces (su peligrosidad depende del alcance analizado).

![Vista transversal de terceros](docs/screenshots/tiers-light.png)

El radar, las estrellas de criticidad y la tabla de partes interesadas (4 subcriterios + columna *Crítico*) también están presentes en la **exportación PDF**.

---

## 🏛️ Arquitectura segura recomendada (buenas prácticas ANSSI)

ACRA trata datos sensibles (análisis de riesgos, cartografía del ecosistema). El despliegue debe seguir los principios de la **guía de higiene informática de ANSSI**: segmentación, defensa en profundidad, mínimo privilegio, autenticación fuerte, registro.

### Visión de conjunto — arquitectura de despliegue completa

El esquema siguiente reúne los componentes de un despliegue de producción: acceso de usuarios y de **asistentes de IA (MCP)**, identidad federada, **registro centralizado** hacia el SIEM y **copia de seguridad externa** verificada. Los casos 1 y 2 detallan después la exposición de red.

```mermaid
flowchart LR
  subgraph EXT["Usuarios y herramientas"]
    U["Usuarios<br/>(navegador)"]
    IA["Asistentes de IA<br/>locales o soberanos<br/>(Claude, Codex, Mistral…)"]
    IDP["IdP corporativo<br/>SSO OIDC + MFA"]
  end
  subgraph ZONE["Zona ACRA aislada"]
    RP["Proxy inverso TLS<br/>WAF, HSTS"]
    APP["ACRA (Next.js)<br/>RBAC 12 roles,<br/>pista de auditoría"]
    MCP["Servidor MCP<br/>/api/mcp"]
    API["API v1 + webhooks"]
    DB[("PostgreSQL<br/>red privada")]
    DOC[("Documentos<br/>disco o S3")]
    AG["Agente del host<br/>copias planificadas,<br/>actualizaciones"]
    BK[("Puntos de restauración<br/>cifrados (age)")]
  end
  subgraph SOC["Explotación y seguridad"]
    SIEM["SIEM<br/>Splunk HEC, Elastic,<br/>syslog-HTTP…"]
    OFF[("Copia externa<br/>carpeta montada, comando<br/>o almacenamiento S3")]
    SOAR["SOAR / ITSM"]
  end
  U -->|HTTPS| RP --> APP
  IA -->|"HTTPS + clave «mcp»"| RP --> MCP
  IDP -.->|"OIDC · SCIM"| APP
  APP --- MCP
  APP --- API
  APP --> DB
  APP --> DOC
  APP -->|"eventos de auditoría JSON<br/>por categoría"| SIEM
  API -->|"webhooks firmados HMAC"| SOAR
  AG -->|"diaria / semanal / mensual"| BK
  BK -->|"copia verificada"| OFF
```

**Asistentes de IA (MCP)** — ACRA no incorpora ninguna IA. Un asistente se conecta a `/api/mcp` con una clave de organización limitada al derecho `mcp`, creada y **revocable** por el administrador (página *Actividad MCP*). Lee, se apoya en las recomendaciones calculadas por ACRA y **propone**: nada se escribe sin validación humana. Preferir un modelo **local o soberano** para los datos sensibles: las respuestas de las herramientas se envían al proveedor del asistente. Guía (en francés): [`docs/mcp-clients.md`](docs/mcp-clients.md).

**Registro centralizado** — cada acción sensible (conexiones, cuentas, configuración, exportaciones, llamadas a herramientas MCP, decisiones sobre propuestas) alimenta la **pista de auditoría** y puede transferirse al **SIEM** en JSON (Splunk HEC, Elastic, syslog-HTTP, webhook de ingesta), **registro por registro** (autenticación, cuentas, configuración, datos, gobernanza). Destinos limitados por lista blanca (`SIEM_ALLOWED_HOSTS`); registros de la aplicación estructurados en la salida estándar para el colector del host.

**Copia de seguridad externa** — el agente del host crea **puntos de restauración** (base de datos + documentos), **cifrados** (`ACRA_BACKUP_AGE_RECIPIENT`), con planificación diaria, semanal y mensual y antes de cada actualización (vuelta atrás automática en caso de fallo). Cada punto se copia **fuera del servidor** (`ACRA_OFFSITE_DRIVER`: `fs` carpeta montada, `command` software de copia corporativo, `s3` almacenamiento compatible S3 mediante rclone), **se relee y se verifica**; un punto no cifrado nunca sale del servidor sin consentimiento explícito. El estado (último envío, retraso, fallo) aparece en *Administración › Versión*. Probar la restauración cada trimestre (`scripts/acra-offsite.sh fetch`).

### Caso 1 — Alojamiento interno *on-premises* (recomendado)

Alojamiento **en su centro de datos**, detrás de un cortafuegos, sin exposición directa a Internet. Escenario preferente para los datos más sensibles.

```mermaid
flowchart LR
  U["Puestos internos<br/>(LAN / VPN)"] -->|HTTPS / TLS 1.2+| FW["Cortafuegos + WAF"]
  subgraph DC["Centro de datos interno — zona de confianza segmentada"]
    FW --> RP["Reverse proxy TLS<br/>Nginx / Caddy / Traefik<br/>HSTS, cabeceras de seguridad"]
    RP --> APP["ACRA (Next.js)<br/>contenedor Docker"]
    IDP["IdP SSO<br/>SAML 2.0 / OIDC<br/>+ MFA admins"] -.->|federación| APP
    APP --> DB[("PostgreSQL<br/>red privada<br/>cifrado en reposo")]
    APP --> BK[("Copias de seguridad<br/>cifradas, fuera de línea")]
    APP --> SIEM["Registros / SIEM"]
  end
```

**Medidas clave:**
- Red **segmentada** (VLAN dedicada), aplicación **no expuesta** a Internet; acceso vía LAN o **VPN**.
- **Cortafuegos** + WAF en cabeza; reverse proxy terminando HTTPS en **TLS 1.2+** (`NEXTAUTH_URL=https://…`), **HSTS** activado.
- **SSO** (SAML/OIDC) + **MFA obligatoria para los administradores** (OTP correo/SMS).
- PostgreSQL **nunca expuesto públicamente**, **cifrado en reposo**, acceso restringido a la app.
- **Copias de seguridad cifradas**, regulares y probadas; secretos mediante una bóveda (`SECRETS_ENCRYPTION_KEY`).
- **Registro** centralizado (pista de auditoría de ACRA + registros Winston → SIEM); revisiones periódicas de acceso.

### Caso 2 — Alojamiento externo *PaaS / IaaS* (nube)

Si el alojamiento se hace en una nube externa (IaaS/PaaS), **reduzca la superficie de ataque** y refuerce la autenticación para **todas** las cuentas.

```mermaid
flowchart LR
  U["Usuarios"] -->|"VPN SSL **o** lista blanca de IP"| GW["Pasarela<br/>WAF + TLS"]
  subgraph CL["Nube PaaS / IaaS — zona expuesta"]
    GW --> APP["ACRA en contenedor"]
    IDP["IdP SSO + MFA<br/>para TODAS las cuentas"] -.->|federación| APP
    APP --> DB[("PostgreSQL gestionado<br/>acceso privado, cifrado")]
    APP --> SIEM["Registros exportados<br/>al SIEM"]
  end
```

**Medidas clave (además del caso 1):**
- Acceso restringido mediante **lista blanca de IP** **o** **VPN SSL** — sin acceso público abierto.
- **SSO + MFA para TODOS los usuarios** (no solo los administradores).
- **Base de datos gestionada en red privada** (nunca una IP pública), cifrado en tránsito y en reposo.
- Secretos en una **bóveda gestionada** (KMS / Secrets Manager); rotación regular.
- Registros exportados a un **SIEM**; alertas sobre eventos sensibles (inicios de sesión, exportaciones, eliminaciones).

### Lo que ACRA aporta para aplicar estas buenas prácticas

| Buena práctica ANSSI | Función de ACRA |
|---|---|
| Autenticación fuerte | **MFA** OTP correo/SMS, ámbito `ALL` o `ADMIN_ONLY` |
| Identidad federada | **SSO** SAML 2.0 / OIDC con aprovisionamiento automático |
| Mínimo privilegio | **RBAC** 12 roles (3 líneas de defensa) + compartición por análisis |
| Trazabilidad | **Pista de auditoría** completa, exportable a CSV |
| Registro centralizado | Transferencia al **SIEM** registro por registro, lista blanca de destinos |
| Copia externa | Puntos de restauración **cifrados**, copia externa **verificada** (carpeta, comando, S3) |
| IA controlada | Ninguna IA incorporada; **MCP**: clave dedicada revocable, validación humana, llamadas registradas |
| Confidencialidad en tránsito | HTTPS forzado + **cabeceras de seguridad** (CSP, HSTS, X-Frame-Options…) |
| Protección de secretos | Secretos cifrados (`SECRETS_ENCRYPTION_KEY`), bcrypt (coste 12) |
| Reversibilidad / tolerancia a errores | **Papelera de 30 días** (soft delete + recuperación admin) |
| Robustez de entradas | Zod + **sanitizadores por lista blanca** (anti asignación masiva) |

---

## 🧭 Guía sectorial y conformidad

ACRA adapta el enfoque al **contexto regulatorio y sectorial** de la organización, sin imponerlo nunca.

**Ejemplos adaptados al sector** — el sector elegido en el encuadre (y, para los sectores regulados, un **subsector**) alimenta bibliotecas de ejemplos de negocio específicos en los Talleres 1 a 3 (valores de negocio, activos de soporte, eventos temidos, fuentes de riesgo, escenarios, partes interesadas). **16 familias** cubren los 20 sectores: salud, banca/finanzas, industria y energía (incluidas las **renovables**: eólica/FV/BESS), transporte, telecom, administración pública, agroalimentario, inmobiliario/construcción, medios, turismo, asociaciones, jurídico, digital, educación/investigación, comercio, defensa. Los **subsectores** afinan aún más el contenido: un notario no ve los ejemplos propios de los abogados, el ferroviario difiere del aéreo, la construcción de la agencia inmobiliaria.

**Recomendación de marcos** — el sector, el **tamaño de la organización** (muy pequeña / pyme / gran empresa) y el subsector orientan los marcos recomendados (p. ej. Banca → DORA, Salud → HDS, Industria/Energía → IEC 62443, Administración → RGS, editor de software → NIST SSDF/SOC 2). DORA solo se propone a las entidades financieras reguladas (no a una fintech previa a la autorización).

**Módulo de conformidad (opcional, activable por organización)**

- **Cualificación** del análisis (criticidad, datos personales, exposición, RSSI interno…) que produce orientaciones;
- **Estatus regulatorio**: detección proactiva del régimen **NIS2** (entidad *esencial* / *importante* según el sector), marcadores **OSE / EEI / OIV** con selección de la **filial OIV** (12 sectores SAIV), señalización del **doble régimen OIV (LPM) + EEI (NIS2)** y de que **DORA prevalece sobre NIS2** para las finanzas;
- **Preparación NIS 2** (Francia, opción por organización): estatus sugerido con cuatro preguntas como máximo y luego confirmado, seis etapas, evaluación ReCyF v2.5 de la ANSSI (versión de trabajo) o de un marco ya utilizado, brechas vinculadas al plan de acción. Ayuda indicativa: los decretos de aplicación están pendientes;
- **obligaciones contextualizadas** (registro, notificación de incidentes al CSIRT/ANSSI — o al **CERT Santé/ANS** en salud, ejercicio de crisis SIIV…);
- **clasificación de la información** (marcador **IGI-1300**: NP / DR / Secreto / Alto Secreto);
- **alerta RGPD art. 9** ante datos sensibles;
- **notas de valorización** del informe: documentación del riesgo TIC (**DORA art. 8**), pieza de un expediente de **homologación de seguridad** (PSSIE / RGS / IGI 1300), evaluación **ORSA** (Solvencia II) para seguros;
- cobertura **NIS2 art. 21** del marco de medidas elegido.

**IA generativa** — los riesgos emergentes de la IA generativa (deepfakes, phishing asistido por IA, fuga de datos vía «Shadow AI», inyección de prompts) figuran en los ejemplos por defecto, en todos los sectores.

> Estos elementos son **documentales y no bloqueantes**: guían y alertan, pero el analista sigue siendo libre de elegir.

---

## 🏢 Multiorganización (jerárquica)

ACRA gestiona **varias organizaciones en una sola instancia**, en **árbol**. Una instalación cubre cuatro casos de uso:

| Caso de uso | Mecanismo |
|---|---|
| **Consultora** con varios clientes | Organizaciones **raíz aisladas**; un consultor es **miembro de varias** con un rol en cada una |
| **Gran grupo** (entidad + grupo) | **Jerarquía**; el RSSI de entidad tiene vista *entidad*, el de grupo una vista **consolidada** del subárbol |
| **Empresa multisede / multipaís** | Jerarquía empresa → sedes |
| **Filiales y subfiliales** | Árbol de **profundidad arbitraria** |

Cada miembro tiene un rol **por organización** y un alcance `NODE` o `SUBTREE`. El aislamiento está centralizado: cada vista filtra por la organización **activa** (selector en la cabecera). Cuando un alcance abarca varias organizaciones, el panel/riesgos/terceros muestran la **entidad de origen** de cada elemento.

**Configuración por organización** — cada una puede tener sus escalas de ecosistema, ejemplos, marcos y opciones; sin valor **hereda** de sus ancestros. Las **escalas de riesgo** son un ajuste de instancia (superadministrador): **comunes** (modo grupo) o **por organización** (modo consultor).

**Roles** — un rol de instancia **`SUPER_ADMIN`** gestiona las organizaciones; `ADMIN` pasa a ser administrador de una organización. La primera cuenta de una instalación nueva es SUPER_ADMIN; en una instancia existente el administrador más antiguo se promueve automáticamente al primer arranque. Cada organización recibe un **logotipo generado automáticamente**.

Administración: `Admin → Organizaciones` (solo superadministrador).

---

## 🌐 Internacionalización

La interfaz está disponible en **5 idiomas**, seleccionables en cualquier momento en el perfil:

| Código | Idioma | Completitud |
|--------|--------|-------------|
| `fr` | Français | ✅ 100 % (referencia) |
| `en` | English | ✅ 100 % |
| `de` | Deutsch | ✅ 100 % |
| `es` | Español | ✅ 100 % |
| `it` | Italiano | ✅ 100 % |

Para añadir un idioma, copia `src/lib/i18n/fr.ts`, traduce todas las claves y guarda el archivo con el código ISO 639-1 correspondiente. TypeScript verifica automáticamente que todas las claves estén presentes.

---

## 👥 Roles de usuario (RBAC)

| Rol | Crear análisis | Editar | Aprobar | Admin |
|-----|:---:|:---:|:---:|:---:|
| `ADMIN` | ✅ | ✅ todos | ✅ | ✅ |
| `RSSI` (CISO) | ✅ | ✅ propios + compartidos | ✅ | ❌ |
| `RISK_MANAGER` | ✅ | ✅ propios + compartidos | ✅ | ❌ |
| `ANALYSTE` (Analista) | ✅ | ✅ propios + compartidos | ❌ | ❌ |
| `DIRECTION_METIER` (Dir. de negocio) | ❌ | ❌ (lectura) | ❌ | ❌ — *acepta los riesgos residuales* |
| `ANALYSTE` (Analista) | ✅ | ✅ propios + compartidos | ❌ | ❌ |
| `LECTEUR` (Lector) | ❌ | ❌ | ❌ | ❌ |

**Roles GRC / 3 líneas de defensa** (lectura global del dispositivo + escritura en su módulo):

| Rol | Ámbito |
|------|-----------|
| `CONTROLEUR` | Control permanente (1ª/2ª línea) — ejecución y definición de controles |
| `CONFORMITE` | 2ª línea — cumplimiento, exenciones, campañas RCSA |
| `DPO` | Protección de datos — **Registro de actividades de tratamiento (RAT, RGPD art. 30)** |
| `AUDITEUR` | 3ª línea — auditoría interna (misiones, constataciones, recomendaciones) |
| `METIER` | Operativo 1ª línea — declaración de incidentes, ejecución de controles |

Los accesos también pueden concederse **análisis por análisis** (compartición puntual con cualquier usuario).

---

## 💾 Espacio en disco (Docker)

```bash
make docker-usage   # desglose del espacio usado por Docker (docker system df -v)
make docker-clean   # tras confirmación: contenedores detenidos del proyecto, imágenes huérfanas, caché de compilación por encima de 5 GB
make rebuild        # reconstrucción sin caché (make build usa la caché)
```

`make docker-clean` **nunca** elimina un volumen (base de datos, documentos, copias de seguridad). Los registros de los
contenedores se limitan a 3 × 10 MB por servicio, y una actualización correcta elimina las imágenes de ACRA anteriores a la versión previa (conservada para un retroceso rápido).

## 🛠️ Resolución de problemas

### La aplicación no arranca

```bash
# Comprobar el estado de los contenedores
docker compose ps

# Ver los logs detallados
docker compose logs app
docker compose logs migrator

# Comprobar que los puertos están libres
lsof -i :3000
lsof -i :5432
```

### Error de migración Prisma

```bash
# Forzar la resolución de la migración
docker compose exec app npx prisma migrate resolve --applied "nombre_migracion"
docker compose exec app npx prisma migrate deploy
```

### Problema de conexión a la base de datos

```bash
# Comprobar la conectividad
docker compose exec app npx prisma db execute --stdin <<< "SELECT 1;"

# Comprobar la variable DATABASE_URL en .env
docker compose exec app env | grep DATABASE
```

### Reiniciar completamente la aplicación

```bash
# ⚠️ Borra todos los datos
docker compose down -v
docker compose up -d
```

---

## 💡 Proponer una funcionalidad o informar de un problema

Sus comentarios orientan la hoja de ruta de ACRA. En GitHub, abra una [issue](https://github.com/bdudout/acra/issues/new/choose):

- **💡 Proponer una funcionalidad**: la necesidad de negocio, quién la usaría (RSSI, DPD, controlador…) y el resultado esperado;
- **🐞 Informar de un problema**: los pasos para reproducirlo, lo que se esperaba, la versión de ACRA y el navegador.

Antes de abrir una issue, revisar las [issues existentes](https://github.com/bdudout/acra/issues) evita duplicados — un 👍 en una issue existente ayuda a priorizar.
**Vulnerabilidad de seguridad**: no abra una issue pública, siga [SECURITY.md](./SECURITY.md).
Ningún dato real (análisis de riesgos, nombre de organización, datos personales) en una issue.

---

## 🤝 Contribuir

Ver [CONTRIBUTING.md](./CONTRIBUTING.md) para la guía completa.

**TL;DR:**
1. Hacer fork del repo y crear una rama `feature/mi-feature`
2. Escribir las pruebas primero (**TDD obligatorio** — ver CLAUDE.md)
3. Implementar y asegurarse de que `npm test` esté en verde
4. Añadir las traducciones en los **5 archivos i18n** si se añaden cadenas de UI
5. Ejecutar `npx tsc --noEmit` — cero errores TypeScript
6. Abrir una Pull Request con una descripción clara

---

## 📄 Licencia

MIT — ver [LICENSE](./LICENSE)

El método EBIOS RM es desarrollado y mantenido por la [ANSSI](https://cyber.gouv.fr/la-methode-ebios-risk-manager). Esta aplicación no está afiliada a la ANSSI.
