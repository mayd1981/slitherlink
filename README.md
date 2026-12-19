# Slitherlink

Slitherlink ist ein deutschsprachiges Logikrätsel als Single-File-PWA: eine
geschlossene Schleife entlang der Punkte zeichnen, ohne Verzweigungen oder
getrennte Teilschleifen. Kein Konto, keine Werbung, kein Tracking – einfach
spielen und offline weiterrätseln.

**Spielen:** https://mayd1981.github.io/slitherlink/
**Direkt:** https://mayd1981.github.io/slitherlink/Slitherlink.html

## Funktionen

- **Drei Größen:** 5×5 (Leicht), 7×7 (Mittel) und 10×10 (Schwer).
- **Eindeutige Rätsel:** Jedes neue Rätsel wird zufällig erzeugt und mit einem
  Solver auf genau eine Lösung geprüft. Drei geprüfte Fallback-Rätsel stehen
  bereit, falls die Generierung nicht abgeschlossen werden kann.
- **Werkzeuge:** Linien für Schleifenkanten und Kreuze für sicher nicht
  verwendete Kanten. Tippen schaltet um, Ziehen malt über mehrere Kanten.
- **Hilfen:** Undo für ganze Züge, Tipp für die nächste passende Kante, Timer
  und automatisches Speichern des laufenden Spiels.
- **Sieben Farbschemata:** Hell, Violett, Ozean, Wald sowie die drei dunklen
  Varianten Dunkel, Abendrot und Mitternacht. Die Auswahl wird gespeichert.
- **Barrierefrei:** Tastaturbedienung mit Pfeiltasten, sichtbarer Fokus,
  Screenreader-Zusammenfassung der Zahlen und Konflikte, Live-Ansagen,
  Kontraste nach WCAG und `prefers-reduced-motion`.
- **Installierbare PWA:** Manifest, Service Worker und Icons liegen im Repo;
  nach dem ersten Laden funktioniert das Spiel offline.
- **Lokal & privat:** Fortschritt, Theme und Bestwerte liegen nur auf dem Gerät
  (`localStorage`, Schlüssel `slitherlink.game.v1` und `slitherlink.theme`).

## Regeln

- Eine Zahl in einer Zelle gibt an, wie viele ihrer vier Kanten zur Schleife
  gehören.
- Alle gesetzten Linien müssen genau **eine einzige geschlossene Schleife**
  ohne Verzweigungen bilden.
- Kreuze sind optionale Notizen für Kanten, die nicht zur Schleife gehören.

## Steuerung

- **Touch/Maus:** Kante antippen oder über mehrere Kanten ziehen. Erneutes
  Antippen mit demselben Werkzeug löscht die Markierung.
- **Tastatur:** Pfeiltasten bewegen zwischen Kanten, `Enter`/`Leertaste` setzt
  das aktive Werkzeug, `L` wählt Linie, `X` wählt Kreuz, `Entf`/`Backspace`
  löscht, `Strg/Cmd+Z` macht rückgängig, `H` gibt einen Tipp.
- **Dialoge:** `Esc` schließt Regeln oder Bestätigungen.

## Als App installieren

- **Android (Chrome/Edge):** Seite öffnen → Menü (⋮) → **App installieren**
  bzw. **Zum Startbildschirm hinzufügen**.
- **iPhone (Safari):** Seite öffnen → Teilen-Symbol → **Zum Home-Bildschirm**.
- **Desktop:** Im Browser über die Adressleiste bzw. das Browsermenü
  installieren.

Nach einem Update einmal neu laden, damit der Service Worker die neue Fassung
lädt.

## Technik & Projektstruktur

- `Slitherlink.html` – das komplette Spiel mit HTML, CSS, Kernlogik,
  Oberfläche und eingebettetem Worker; keine externen Laufzeitabhängigkeiten.
- `index.html` – leitet auf `Slitherlink.html` weiter, damit die Wurzel-URL
  funktioniert.
- `manifest.webmanifest`, `sw.js`, `version.js`, `icons/` – PWA-Begleitdateien.
- `tests/slitherlink-core.test.js` – Geometrie, Regeln, Konflikte.
- `tests/slitherlink-solver.test.js` – eindeutige Lösungen und Budgetgrenzen.
- `tests/slitherlink-generator.test.js` – deterministische Generierung und
  geprüfte Fallback-Rätsel.
- `tests/slitherlink-state.test.js` – Spielstand, Undo, Tipps, Speichern und
  Validierung beschädigter Spielstände.
- `tests/slitherlink-themes.test.js` – sieben Themes und Kontrastprüfung.
- `tests/slitherlink-input.test.js` – Kantenbeschriftung, Navigation und
  Bedienoberfläche.
- `tests/slitherlink-workflow.test.js` – Worker-Protokoll und Spielablauf.
- `tests/slitherlink-pwa.test.js` – Manifest, Icons, Precache und
  Cache-Isolation.
- `tests/slitherlink.browser.js` – optionale echte Browser-Abnahme (Playwright,
  nicht Teil von `node --test tests/*.test.js`).

### Tests

```bash
node --test tests/*.test.js
```

Optionale Browser-Abnahme mit lokalem Edge/Chromium:

```bash
BROWSER_EXECUTABLE="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
NODE_PATH="$(npm root -g)" node tests/slitherlink.browser.js
```

### Versionierung & Deploy

- `version.js` ist die Versionsquelle (`self.SLITHERLINK_VERSION`). Bei jeder
  Änderung an ausgelieferten Dateien Version erhöhen (z. B. `1.0.1`).
- `sw.js` nutzt `CACHE_PREFIX = "slitherlink-"` und Cache
  `slitherlink-<Version>`. Beim Aktivieren werden nur eigene alte Caches
  gelöscht; fremde Apps auf `mayd1981.github.io` bleiben erhalten.
- Deployment: GitHub-Repo `mayd1981/slitherlink`, Branch `main`, GitHub Pages
  aus dem Root.
