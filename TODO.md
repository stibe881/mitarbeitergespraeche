# Teamraum – Umsetzung

- [x] Team-Cockpit: Alle Teammitglieder mit nächstem und letztem Gespräch, offenen und überfälligen Massnahmen; Schnellzugriffe zum Planen und Starten. Responsive, ruhige Oberfläche mit gut lesbaren Status-Badges und Tastaturbedienung.
- [x] Planung: Nur Vorgesetzte legen Termine an, terminieren und verschieben sie. Keine Selbstbuchung und keine buchbaren Slots. Weekly 1-on-1, Jahresgespräch, Onboarding und Entwicklungsgespräch als anpassbare Vorlagen.
- [x] Vorbereitung: Geteilte Agenda mit Themen von beiden Beteiligten, Priorisierung und optionaler Vorbereitungsdeadline. Kontext aus offenen Massnahmen, letzten geteilten Notizen und Schwerpunkten. Offene Punkte ins nächste Gespräch übernehmen.
- [x] Durchführung: Ein-Seiten-Fokusansicht mit Agenda links und schnellen Notizen rechts, Filter für #massnahme, #feedback, #entwicklung und #hr. Live-Massnahmen mit Aufgabe, verantwortlicher Person (Vorgesetzte oder Mitarbeitende) und Fälligkeitsdatum. Optionaler Energie-/Auslastungs-/Blocker-Check.
- [x] Nachbereitung: Strukturiertes Protokoll per Klick aus geteilten Notizen und Massnahmen. Teilen und Bestätigen. Teamweite und personenbezogene Aufgabenübersicht für offene, erledigte und überfällige Massnahmen; chronologischer Verlauf pro Person.
- [x] Berechtigungen: Echte Anmeldung für persistente Daten, getrennte Arbeitsbereiche, private Notizen nur für Vorgesetzte. Mitarbeitenden-Freigaben enthalten ausschliesslich geteilte Agenda, Notizen und Massnahmen; keine Terminänderung. Fiktive lokale Demo klar kennzeichnen.
- [x] Lieferung: TypeScript, automatisierte Checks und HTTP-Bereitschaft prüfen. Eine unabhängige, lesende Durchsicht für die verbundenen Anwendungsbereiche. Funktionsstand als Checkpoint sichern.

## Prototyp-Grenzen

Mitarbeitende greifen über zufällige, 14 Tage gültige Freigabelinks auf genau ein Gespräch zu; dies ist kein persönlicher Identitätsnachweis. Vorgesetzte melden sich über Manus an und erhalten einen getrennten persistenten Arbeitsbereich. Die Demo ist lokal und enthält ausschliesslich fiktive Teamdaten. Private Notizen sind aus Freigaben, Protokollen und Exporten ausgeschlossen. Keine Kalender- oder E-Mail-Integration und keine automatische Zustellung. Vor echtem HR-Einsatz sind Datenschutz, Aufbewahrung und organisatorische Freigaben zu klären.

Datenmodell: Workspace mit Teammitgliedern, Gesprächen (Agenda, getrennte Notizen, Check-in), zugeordneten Massnahmen und Vorlagen. Persistenz über ownergebundenen JSON-Workspace mit atomarer Revision; Freigaben als gehashte, ablaufende Capabilities.

Prüfung: TypeScript erfolgreich, 60 automatisierte Tests erfolgreich, Produktionsbuild erfolgreich, HTTP-Health und Routenmanifest erreichbar. Unabhängiges Read-only-Review durchgeführt; bestätigte Integrations- und Kontrastbefunde korrigiert. Keine Browser-/Live-OAuth-End-to-End-Prüfung.

Funktionsstand als Checkpoint `63be53bb5af4d29e3e0a98965b76d50a98aa4285` gesichert. Veröffentlichung nicht ausgelöst.
