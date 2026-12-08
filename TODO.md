# Teamraum – Umsetzung

- [x] Team-Cockpit: Alle Teammitglieder mit nächstem und letztem Gespräch, offenen und überfälligen Massnahmen; Schnellzugriffe zum Planen und Starten. Responsive, ruhige Oberfläche mit gut lesbaren Status-Badges und Tastaturbedienung.
- [x] Planung: Nur Vorgesetzte legen Termine an, terminieren und verschieben sie. Keine Selbstbuchung und keine buchbaren Slots. Weekly 1-on-1, Jahresgespräch, Onboarding und Entwicklungsgespräch als anpassbare Vorlagen.
- [x] Vorbereitung: Geteilte Agenda mit Themen von beiden Beteiligten, Priorisierung und optionaler Vorbereitungsdeadline. Kontext aus offenen Massnahmen, letzten geteilten Notizen und Schwerpunkten. Offene Punkte ins nächste Gespräch übernehmen.
- [x] Durchführung: Ein-Seiten-Fokusansicht mit Agenda links und schnellen Notizen rechts, Filter für #massnahme, #feedback, #entwicklung und #hr. Live-Massnahmen mit Aufgabe, verantwortlicher Person (Vorgesetzte oder Mitarbeitende) und Fälligkeitsdatum. Optionaler Energie-/Auslastungs-/Blocker-Check.
- [x] Nachbereitung: Strukturiertes Protokoll per Klick aus geteilten Notizen und Massnahmen. Teilen und Bestätigen. Teamweite und personenbezogene Aufgabenübersicht für offene, erledigte und überfällige Massnahmen; chronologischer Verlauf pro Person.
- [x] Berechtigungen: Echte Anmeldung für persistente Daten, getrennte Arbeitsbereiche, private Notizen nur für Vorgesetzte. Mitarbeitenden-Freigaben enthalten ausschliesslich geteilte Agenda, Notizen und Massnahmen; keine Terminänderung. Fiktive lokale Demo klar kennzeichnen.
- [x] Lieferung: TypeScript, automatisierte Checks und HTTP-Bereitschaft prüfen. Eine unabhängige, lesende Durchsicht für die verbundenen Anwendungsbereiche. Funktionsstand als Checkpoint sichern.

## Prototyp-Grenzen

Historischer Stand der Erstauslieferung; die nachfolgenden Erweiterungsabschnitte beschreiben den aktuellen Funktionsumfang.

Mitarbeitende greifen über zufällige, 14 Tage gültige Freigabelinks auf genau ein Gespräch zu; dies ist kein persönlicher Identitätsnachweis. Vorgesetzte melden sich über Manus an und erhalten einen getrennten persistenten Arbeitsbereich. Die Demo ist lokal und enthält ausschliesslich fiktive Teamdaten. Private Notizen sind aus Freigaben, Protokollen und Exporten ausgeschlossen. Keine Kalender- oder E-Mail-Integration und keine automatische Zustellung. Vor echtem HR-Einsatz sind Datenschutz, Aufbewahrung und organisatorische Freigaben zu klären.

Datenmodell: Workspace mit Teammitgliedern, Gesprächen (Agenda, getrennte Notizen, Check-in), zugeordneten Massnahmen und Vorlagen. Persistenz über ownergebundenen JSON-Workspace mit atomarer Revision; Freigaben als gehashte, ablaufende Capabilities.

Prüfung: TypeScript erfolgreich, 60 automatisierte Tests erfolgreich, Produktionsbuild erfolgreich, HTTP-Health und Routenmanifest erreichbar. Unabhängiges Read-only-Review durchgeführt; bestätigte Integrations- und Kontrastbefunde korrigiert. Keine Browser-/Live-OAuth-End-to-End-Prüfung.

Funktionsstand als Checkpoint `63be53bb5af4d29e3e0a98965b76d50a98aa4285` gesichert. Veröffentlichung nicht ausgelöst.

## HR-Abschlussprozess – bestätigte Erweiterung

- [x] Offizielles bearbeitbares HR-Protokoll mit Firmenkopf, Name und Personalnummer, Abteilung/Funktion, vorgesetzter Person, Gesprächsdatum und Beurteilungszeitraum. Ergebnisse: Rückblick, Erfolge, Herausforderungen, gegenseitiges Feedback, Entwicklung. Nur gezielt übernommene geteilte Inhalte; private Notizen niemals übernehmen.
- [x] Ziele/Vereinbarungen mit Erfolgskriterium, verantwortlicher Person, Fälligkeit und Unterstützung. Stellungnahme und abweichende Sichtweisen der Mitarbeitenden festhalten. Entwurf wird vor Freigabe durch Vorgesetzte geprüft und bearbeitet.
- [x] Ablauf: Gespräch abschliessen → Protokoll prüfen → Mitarbeitende prüfen lassen → finalisieren → PDF für HR herunterladen → Übergabe separat dokumentieren. Bestätigung bedeutet gelesen/besprochen, nicht automatisch Einverständnis mit Bewertungen. Änderungen vorschlagen ist möglich.
- [x] Finalisierung erstellt eine unveränderliche Version mit Versionsnummer, Zeitstempel, Bestätigungsnachweis und Unterschriftsfeldern. Spätere Korrekturen erstellen neue Versionen mit Begründung. Alte Versionen bleiben abrufbar, Massnahmenänderungen verändern abgegebene Protokolle nicht.
- [x] Vertraulicher PDF-Export mit Umbrüchen, Seitenzahlen und Firmenkopf. Downloads gelten nicht als Übergabe. HR-Übergabe wird pro finaler Version mit Empfänger, Datum, Kanal und optionaler Referenz dokumentiert. Keine automatische externe Übermittlung.
- [x] Cockpit/HR-Übersicht zeigt Protokoll offen, zur Prüfung, Änderungswunsch, geprüft, finalisiert und an HR übergeben. Unnötige Weekly-Protokolle können explizit als nicht für HR erforderlich markiert werden.
- [x] Bestehende Daten bleiben kompatibel. Server erzwingt Eigentümerrechte, erlaubte Statuswechsel, revisionsgebundene Prüfung und Unveränderlichkeit finaler Versionen; Mitarbeitenden-Freigaben bleiben auf genau ein Gespräch begrenzt. Demo erlaubt lokalen Ablauf, klar als Simulation gekennzeichnet.
- [x] Typprüfung, HR-Vertrags-/Status-/Privatsphäretests, tatsächliche PDF-Erzeugung und bestehende Tests; eine unabhängige lesende Integrationsprüfung. Checkpoint ohne automatische Veröffentlichung.


### HR-Umsetzung und Prüfevidenz

Der neue Bereich «HR-Protokolle» ist in Cockpit, Navigation, Gesprächszusammenfassung und persönlicher Mitarbeitenden-Freigabe verbunden. Ein eigener offizieller Entwurf beginnt mit Stammdaten, ohne automatische Notizübernahme; nur ausgewählte geteilte Notizen können importiert werden. Erfolgskriterien, Zuständigkeit, Termin und Unterstützung werden pro Ziel geführt. Die Demo enthält einen ausdrücklich fiktiven vorbereiteten Entwurf und eine als Simulation gekennzeichnete Mitarbeitendenprüfung.

Dedizierte HR-Befehle verwenden dieselben ownergebundenen Datenbank-Locks und atomaren Workspace-Revisionen. Reguläres Speichern kann keine HR-Nachweise oder Versionen hinzufügen, verändern oder entfernen. Mitarbeitendenprüfung ist an die veröffentlichte Entwurfsrevision gebunden. Interne Entwürfe, private Notizen und HR-Empfänger-/Übergabedaten bleiben aus Capability-Freigaben ausgeschlossen. Während einer internen Korrektur ist nur die vorherige finale Fassung sichtbar. Alte Versionen bleiben unabhängig von veränderlichen Massnahmen erhalten.

136 automatisierte Tests in 9 Dateien bestehen, einschliesslich 40 HR-Vertrags-/Status-/Privatsphäretests, 9 Tests tatsächlicher PDF-Ausgaben sowie 4 Editor-Integrationsregressionen. TypeScript und Produktionsbuild bestehen. Ein synthetischer vollständiger Ablauf wurde ohne Datenbankzugriff durchgespielt: Freigabe → abweichende Sicht → Finalisierung → echte PDF-Erzeugung → Übergabe-Dokumentation → Korrektur; Snapshot blieb unverändert, keine doppelten Massnahmen. Entwurfs- und finale Demo-PDF wurden inhaltlich und als gerenderte Dokumentseiten geprüft; Unicode, Seitenzahlen, Nachweis und Unterschriftsbereich sind lesbar. HTTP-Health, Routenmanifest, HR-Seiten und beide PDF-Schriften sind erreichbar; nicht angemeldete HR-Mutation wird mit 401 abgewiesen.

Ein unabhängiger Read-only-Integrationsreview fand drei konkrete Befunde, die behoben wurden: Eingabesperre während Speichern/Freigeben verhindert Überschreiben während laufender Mutation; derselbe Zuordnungshelfer in Backend und Import verhindert doppelte Ziele im Korrekturentwurf; Übergaben älterer Versionen können versionsgebunden nachgetragen werden, ohne den aktuellen Korrekturstatus zu ändern. Die betroffenen Wege sind gezielt erneut geprüft, keine zweite Gesamtprüfung.

Grenzen: keine Browser-/Live-OAuth-/echte MySQL-End-to-End-Prüfung. Persönlicher Link ist kein verifizierter Identitätsnachweis und keine digitale Unterschrift. PDF-Download übermittelt keine Unterlagen. Die tatsächliche Übergabe an HR erfolgt weiterhin manuell über den betrieblichen Kanal und wird nur dokumentiert. Keine automatische Veröffentlichung ausgelöst; Erweiterung wird als Checkpoint gesichert.

## Zusammenarbeit, HR-Eingang und verbindliche Nachverfolgung – bestätigt

- [x] Eigene Mitarbeitendenzugänge über echte Manus-Anmeldung. Einladung für genau eine Person, Annahme mit angemeldetem Konto und anschliessende ausdrückliche Freigabe durch Vorgesetzte; vorher keine Gesprächsdaten. Mitarbeitende sehen gesammelt nur eigene freigegebene Gespräche, Ziele und offizielle Protokolle. Keine Selbstbuchung und keine Terminänderung. Zugriff jederzeit widerrufbar.
- [x] Geschützter HR-Eingang mit eigener HR-Rolle. Vorgesetzte übergeben ausschliesslich eine bestehende finale Protokollversion. HR sieht nur offizielle unveränderliche Dokumente, keine privaten Führungsnotizen, Gesprächsrohdaten oder internen Korrekturentwürfe. Eingang bestätigen oder fehlende Angaben mit Rückmeldung melden. «Übergeben» bleibt getrennt von «durch HR empfangen»; Korrekturen bleiben neue Versionen.
- [x] Zentrale Ansicht «Wer ist am Zug?» mit verlinkten nächsten Schritten: Vorbereitung, Protokoll ergänzen, Mitarbeitendenprüfung, Änderungswunsch, Finalisierung, HR-Eingang und fällige/blockierte Ziele. In-App-Erinnerungen mit einstellbaren Vorlauf-/Prüffristen, aktualisiert aus persistenten Daten; keine vorgetäuschten E-Mails oder Push-Nachrichten.
- [x] Ziele beim nächsten Gespräch automatisch als bisherige Vereinbarungen mit Termin und Fortschritt anzeigen. Neben offen/erledigt auch in Arbeit und blockiert, mit kurzer Fortschritts-/Blockerbegründung und benötigter Unterstützung. Mitarbeitende können nur eigene zugewiesene Ziele aktualisieren. Finale HR-Versionen ändern sich dadurch nicht.
- [x] Firmenangaben, hochladbares Firmenlogo, Standardabteilung und Gesprächsregeln einmalig hinterlegen. Pro Gesprächsart HR-Pflicht voreinstellen (Jahresgespräch ja, Weekly bei Bedarf). Neue HR-Entwürfe übernehmen passende Stammdaten; bestehende finale Versionen bleiben unverändert. Gesprächsvorlagen weiter anpassbar.
- [x] Rollen und Zugriffe serverseitig prüfen. Nachvollziehbares Änderungs-/Zugriffsprotokoll ohne private Notiztexte. Einstellbare betriebliche Aufbewahrungsfrist, Übersicht fälliger abgeschlossener Unterlagen und explizite Archivierung; keine automatische Löschung oder Behauptung rechtlicher Konformität. Archivierung widerruft Freigabelinks und entfernt Unterlagen aus aktiven Mitarbeitendenansichten. HR-Zugriff ist niemals Zugriff auf den gesamten Workspace.
- [x] Bestehende Daten und persönliche Freigabelinks bleiben kompatibel; sichere Rollen-/Scope-/Versionstests, Typprüfung, Produktionsbuild, HTTP-Bereitschaft und ein unabhängiger lesender Integrationsreview. Erweiterung als Checkpoint sichern; nicht automatisch veröffentlichen. Echte Einladungen oder Nachrichten nicht während Tests versenden.

### Umsetzung und abschliessende Prüfevidenz

Die neuen Bereiche «Mein Bereich», «HR-Eingang», «Zugriffe verwalten», «Nächste Schritte», «Firma & Regeln» sowie «Datenschutz & Verlauf» sind über 20 Seitenrouten mit den bestehenden Gesprächen und offiziellen Protokollen verbunden. Kontoeinladungen und neue Gesprächsfreigaben sind sieben Tage gültig; bestehende Gesprächslinks behalten ihre gespeicherte Ablaufzeit. Einladungen werden ausschliesslich als kopierbare Links erstellt. Kontozuordnungen brauchen stets die ausdrückliche Aktivierung durch die vorgesetzte Person. Rollen werden nach Erwerb des gemeinsamen Workspace-Locks erneut geprüft, damit Widerruf und parallele Zugriffe sicher getrennt bleiben.

Die additive Migration `0002_teamraum_portals` wurde geprüft und angewandt. Alle drei neuen Tabellen für Zugänge, offizielle Übergaben und Audit sind per lesender Schemaabfrage bestätigt; bestehende Gespräche wurden nicht ersetzt. HR-Empfang und Korrekturrückmeldungen stehen getrennt neben der eigentlichen Übergabe. Archivierung erhält offizielle Dokumente, sperrt Änderungen und widerruft persönliche Links; es gibt keine automatische Harddelete-Funktion.

257 automatisierte Tests in 15 Dateien bestehen, darunter 76 neue Portal-Rollen-/Scope-/Transaktionsprüfungen, 31 Firmen-/Logo-/Zielfortschrittstests, sieben Erinnerungstests sowie sieben gezielte UI-Integrationsregressionen. Reguläre Typprüfung und vollständige strikte Typprüfung einschliesslich Tests (153 Dateien) sind ohne Diagnose; Produktionsbuild und `git diff --check` bestehen. Bestehende Build-Hinweise zu Plattformscript, Zod-Kommentaren und Bundlegrösse sind nicht blockierend. HTTP-Health, Routenmanifest, neue Seiten und PDF-Schriften antworten erfolgreich; unangemeldete Portalabfragen werden mit 401 abgewiesen.

Ein synthetischer tatsächlicher PDF-Export mit eingebettetem Firmenlogo, Umlauten, finaler Version und kontogebundenem Prüfweg wurde erzeugt, textextrahiert und auf allen drei Seiten visuell kontrolliert. Wiederholte Exporte desselben finalen Snapshots bleiben byte-stabil, unabhängig von veränderlichen Firmenangaben.

Ein einziger unabhängiger Read-only-Integrationsreview ergab keine bestätigte kritische Rollen-/Snapshot-Leckage, aber vier konkrete Integrationsbefunde. Alle sind behoben: Neue Mitarbeitendenänderungen werden beim Fensterfokus und alle 30 Sekunden als neue Serverrevision erkannt; bewusste Übernahme ist jederzeit erreichbar und ersetzt keine lokalen Formulare ungefragt. Derselbe aktuelle HR-Übergabestand versorgt Glocke und Cockpit. Unterstützung wird zwischen HR-Zielen und neuen Massnahmen übernommen und bei bestehenden laufenden Zielen erhalten. Ziel-Erinnerungen öffnen die richtige Mitarbeitendenfilterung. Die betroffenen Wege sind gezielt erneut geprüft, keine zweite Gesamtprüfung.

Grenzen und Inbetriebnahme: Keine Browser-, Live-OAuth- oder echte MySQL-End-to-End-Prüfung; automatisierte Persistenztests verwenden ausschliesslich In-Memory-Mocks, keine Personaldaten. Keine echten Einladungen, HR-Übergaben, E-Mails oder Push-Nachrichten während der Prüfung. Die Anwendung erinnert ausschliesslich in der App. Für die Nutzung sind Firmenvorgaben und tatsächliche Konto-/HR-Freigaben einzurichten. Ein angemeldetes Konto ist keine rechtssichere digitale Unterschrift; betriebliche Datenschutz- und Aufbewahrungsvorgaben bleiben abzuklären. Auto-Publish ist ausgeschaltet; keine Veröffentlichung der Erweiterung ausgelöst.

## Eigenständiger Betrieb und Microsoft-Anmeldung

- [x] Manus-Plattformabhängigkeiten entfernt (Anmeldung, Laufzeitkonfiguration, ungenutzte Speicher-/KI-/Karten-Helfer). Anmeldung über Microsoft Entra ID (OpenID Connect mit PKCE, ein Mandant); Konten werden über die Microsoft-Objekt-ID geführt. Frühere Textstellen zu «Manus-Anmeldung» in diesem Dokument beschreiben den historischen Stand.
- [x] `dist/` ist ohne `node_modules` lauffähig und wendet Migrationen beim Start an; geprüft gegen MariaDB 10.11. Einrichtung: `DEPLOYMENT.md`.
- [ ] Erstinbetriebnahme auf Hetzner und Anmeldung gegen den echten Microsoft-Mandanten (nicht aus der Entwicklungsumgebung prüfbar).
