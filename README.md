# Teamraum – Gute Gespräche. Klarer Fokus.

Mitarbeitergespräche vorbereiten, führen und nachverfolgen. React, Express, tRPC und Drizzle auf MariaDB/MySQL; Anmeldung über Microsoft Entra ID (Single Sign-on).

- `pnpm dev`: Entwicklungsserver auf `PORT` (Standard 3000).
- `pnpm build`: erzeugt `dist/` – Server (`index.js`, alle Abhängigkeiten eingebunden), Oberfläche (`public/`) und SQL-Migrationen (`drizzle/`). `pnpm start` startet daraus.
- `pnpm check` / `pnpm test`: Typprüfung und Tests.
- `pnpm db:push`: neue Schemaänderung als Migration erzeugen und anwenden. Beim Start wendet der Server ausstehende Migrationen selbst an (`SKIP_MIGRATIONS=1` schaltet das ab).

Konfiguration über Umgebungsvariablen oder eine `.env` im Arbeitsverzeichnis, Vorlage in [.env.example](.env.example). Einrichtung auf Hetzner Webhosting und in Microsoft Entra ID: [DEPLOYMENT.md](DEPLOYMENT.md).
