# Betrieb auf Hetzner Webhosting L mit Microsoft-Anmeldung

Die Anwendung läuft als Node.js-Prozess, den konsoleH dauerhaft startet (ab Webhosting L). Auf den Server kommt nur der Ordner `dist/`; `node_modules` und ein Build auf dem Server sind nicht nötig. Die Datenbanktabellen legt die Anwendung beim ersten Start selbst an.

Reihenfolge: zuerst Hetzner (Teil 1), dann Microsoft (Teil 2), dann die Werte eintragen und starten (Teil 3). Die Adresse der Anwendung heisst unten `https://magespraeche.example.ch` – überall durch die echte Subdomain ersetzen.

## 1. Hetzner vorbereiten

1. **Domain und SSL**: In konsoleH die Domain (oder Subdomain) wählen und unter *SSL/HTTPS* ein Let's-Encrypt-Zertifikat aktivieren. Ohne HTTPS funktioniert die Anmeldung nicht.
2. **Datenbank**: Unter *Datenbanken* eine MariaDB/MySQL-Datenbank anlegen. Hostname, Datenbankname, Benutzer und Passwort notieren. Der Hostname ist nicht `localhost`, sondern der in konsoleH angezeigte Datenbankserver.
3. **Dateien**: `dist/` bauen (`pnpm build`) oder als Artefakt `teamraum-dist` aus dem GitHub-Workflow *Build* herunterladen. Den **Inhalt** von `dist/` per SFTP in einen neuen Ordner `magespraeche` im Home-Verzeichnis (also `~/magespraeche`, nicht `~/public_html/magespraeche`) laden – nicht nach `public_html`. Danach liegen dort `index.js`, `public/` und `drizzle/`.

## 2. Microsoft Entra ID einrichten

Im [Entra Admin Center](https://entra.microsoft.com) als Administrator:

1. *Identität → Anwendungen → App-Registrierungen → Neue Registrierung*
   - Name: `Teamraum`
   - Unterstützte Kontotypen: **Nur Konten in diesem Organisationsverzeichnis** (einzelner Mandant)
   - Umleitungs-URI: Plattform **Web**, `https://magespraeche.example.ch/api/auth/callback`
2. Auf der Übersichtsseite **Anwendungs-ID (Client)** und **Verzeichnis-ID (Mandant)** kopieren.
3. *Zertifikate & Geheimnisse → Neuer geheimer Clientschlüssel*. Den **Wert** (nicht die ID) sofort kopieren; er wird nur einmal angezeigt. Ablaufdatum notieren: nach Ablauf schlägt jede Anmeldung fehl, bis ein neuer Wert in `MS_CLIENT_SECRET` eingetragen ist.
4. *API-Berechtigungen*: Die vorhandene Berechtigung `User.Read` genügt. **Administratorzustimmung erteilen** anklicken, damit Mitarbeitende keine Zustimmungsabfrage sehen.
5. Empfohlen, um den Kreis der Nutzenden zu begrenzen: *Unternehmensanwendungen → Teamraum → Eigenschaften → Zuweisung erforderlich: Ja*, danach unter *Benutzer und Gruppen* die berechtigten Personen oder Gruppen zuweisen. Ohne diese Einstellung kann sich jedes Konto des Mandanten anmelden und erhält einen eigenen, leeren Arbeitsbereich.

## 3. Node.js in konsoleH aktivieren

Domain wählen, Menü *Node.js*:

| Feld | Wert |
| --- | --- |
| Skriptpfad | `index.js` |
| Arbeitsverzeichnis | `magespraeche` |
| Logdatei | `magespraeche/app.log` |
| Memory Limit | `512` MB |
| Version | `22` (oder `24`) |

Umgebungsvariablen:

| Name | Wert |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_URL` | `https://magespraeche.example.ch` |
| `DATABASE_URL` | `mysql://BENUTZER:PASSWORT@DATENBANKHOST:3306/DATENBANKNAME` |
| `SESSION_SECRET` | zufällige Zeichenfolge, mindestens 32 Zeichen (`openssl rand -base64 48`) |
| `MS_TENANT_ID` | Verzeichnis-ID (Mandant) |
| `MS_CLIENT_ID` | Anwendungs-ID (Client) |
| `MS_CLIENT_SECRET` | Wert des geheimen Clientschlüssels |

Sonderzeichen im Datenbankpasswort müssen in `DATABASE_URL` URL-kodiert sein (`@` → `%40`, `#` → `%23`, `/` → `%2F`). Statt der Eingabe im Formular kann eine Datei `magespraeche/.env` nach dem Muster von `.env.example` verwendet werden.

*Einstellungen speichern*, dann *Aktivieren*. Achtung: Hetzner schaltet für diese Domain alle anderen Webanwendungen (PHP, HTML) ab. Liegt dort bereits eine Website, eine eigene Subdomain für Teamraum verwenden.

## 4. Prüfen

- `https://magespraeche.example.ch/api/health` zeigt `{"status":"ok"}`.
- `magespraeche/app.log` enthält `Database schema is up to date` und `Server listening on …`.
- Auf der Startseite *Mit Microsoft anmelden*: Weiterleitung zu Microsoft und zurück in die Anwendung.

| Anzeichen | Ursache |
| --- | --- |
| Log: `Microsoft sign-in disabled, check: …` | Die genannten Variablen fehlen oder haben ein falsches Format (IDs sind GUIDs, `APP_URL` ohne Pfad und ohne Schrägstrich am Ende). |
| Microsoft meldet `AADSTS50011` | Die Umleitungs-URI in der App-Registrierung stimmt nicht exakt mit `APP_URL` + `/api/auth/callback` überein. |
| Microsoft meldet `AADSTS7000215` oder `AADSTS7000222` | `MS_CLIENT_SECRET` ist falsch (ID statt Wert) oder abgelaufen. |
| Microsoft meldet `AADSTS50105` | Die Person ist der Unternehmensanwendung nicht zugewiesen. |
| Log: `ECONNREFUSED`, `ENOTFOUND` oder `Access denied` beim Start | `DATABASE_URL` prüfen: Hostname aus konsoleH, Passwort kodiert. |
| Domain antwortet nicht, obwohl das Log `Server listening` zeigt | Siehe «Port» unten. |

**Port**: Die Hetzner-Dokumentation nennt keinen Port; ihr Beispiel überlässt die Wahl dem System. Genau so verhält sich die Anwendung, solange `PORT` nicht gesetzt ist. Verlangt Hetzner doch einen bestimmten Port oder Socket, diesen als Umgebungsvariable `PORT` eintragen.

## Aktualisieren

Neuen Inhalt von `dist/` hochladen (alte Dateien in `public/assets` vorher löschen) und die Anwendung in konsoleH neu starten (deaktivieren, aktivieren). Neue Datenbankmigrationen werden beim Start angewendet.

## Daten und Sicherung

- Die Datenbank startet leer. Daten aus der früheren Manus-Umgebung werden nicht übernommen: Die dortigen Konten gibt es unter Microsoft nicht, und der JSON-Export in den Einstellungen lässt sich nicht wieder einlesen. Sollen bestehende Arbeitsbereiche erhalten bleiben, müssen sie aus der alten Datenbank übertragen und den Microsoft-Konten zugeordnet werden.
- Konten werden über die unveränderliche Microsoft-Objekt-ID erkannt, nicht über die E-Mail-Adresse. Eine Namens- oder Adressänderung behält den Arbeitsbereich.
- Eine Sitzung gilt zwölf Stunden; danach meldet Microsoft ohne erneute Passworteingabe wieder an. Abmelden beendet die Sitzung in Teamraum, nicht bei Microsoft.
- Hetzner sichert das Webhosting täglich. Vor Aktualisierungen zusätzlich die Datenbank über phpMyAdmin exportieren.
