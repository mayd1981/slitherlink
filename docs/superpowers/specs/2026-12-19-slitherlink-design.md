# Slitherlink als eigenständige PWA

**Datum:** 2026-12-19
**Status:** Am 2026-12-19 freigegeben
**Größe:** Projekt

## Absicht und Nutzen

Zusätzlich zur vorhandenen Sudoku-App soll ein eigenständiges Slitherlink-Spiel entstehen. Es richtet sich an dieselben Nutzer: deutschsprachig, touch-first, ohne Konto und ohne Ablenkung durch Werbung oder externe Dienste. Das Spiel soll sich wie die vorhandene App anfühlen, auf Android installierbar sein und nach dem ersten Besuch offline funktionieren.

## Ziele

- Ein vollständiges, selbst generiertes Slitherlink mit eindeutiger Lösung.
- Spiellogik, Styles und UI in **einer einzigen HTML-Datei**, ohne externe Libraries oder Laufzeit-Nachladen von Code.
- Eigenständige, installierbare PWA für Android und Desktop inklusive Offline-Betrieb.
- Touch-, Maus- und Tastaturbedienung sowie verständliche deutsche Regeln.
- Bestehendes Sudoku darf funktional nicht verändert oder in seiner Offline-Version beeinträchtigt werden.

## Nicht-Ziele und Anti-Ziele

- Keine Integration in die Sudoku-Startseite und keine gemeinsame Spielauswahl.
- Keine Online-Bestenliste, Accounts, Server-API, Werbung oder Analyse.
- Keine externen Schriftarten, Bilder, CDN-Abhängigkeiten oder Build-Tools zur Laufzeit.
- Keine unbeaufsichtigt langen oder endlosen Generierungs-Schleifen.
- Ein Rätsel ohne nachweislich eindeutige Lösung ist ein Fehler, auch wenn eine Lösung bekannt ist.

## Randbedingungen

- Die vorhandene App besteht aus `sudoku.html`, `manifest.webmanifest`, `sw.js`, `version.js` und Icons. Ihr Service Worker besitzt den Root-Scope.
- Ein zweiter Service Worker im Root-Scope würde die Sudoku-Registrierung ersetzen. Die neue App erhält deshalb ein eigenes Verzeichnis und einen eigenen Scope.
- „Single HTML“ bezieht sich auf das komplette Spiel. Manifest, Service Worker, Versionsdatei und Icons sind die technisch erforderlichen PWA-Begleitdateien.
- Die Installation über Android setzt HTTPS bzw. localhost und einen unterstützten Browser voraus. Eine lokale `file://`-Datei ist nicht dasselbe wie eine installierbare PWA.
- Vorhandene Tests verwenden `node:test` ohne zusätzliche Pakete.

## Betrachtete Ansätze

1. **Eigenständige Slitherlink-PWA – ausgewählt**
   Eine eigene App mit einer HTML-Spieldatei und eigenen PWA-Begleitdateien. Vorteil: wie Sudoku installierbar und offline nutzbar, ohne Sudoku zu verändern. Nachteil: nicht wörtlich nur eine Datei.
2. **Wörtlich nur eine HTML-Datei**
   Maximal einfach weiterzugeben, aber keine zuverlässig installierbare Offline-PWA auf Android. Für das ausdrücklich gewünschte Installationsziel nicht geeignet.
3. **Integration in Sudokumay**
   Gemeinsame Installation und Spielauswahl, aber Änderungen an Startseite, Manifest und Service Worker sowie mehr Kopplung zwischen den Spielen. Nicht ausgewählt.

## Festgelegte Umsetzung

### Dateistruktur und Isolation

Im Repository-Root:

- `Slitherlink.html`: vollständiges Spiel inklusive inline CSS, JavaScript und SVG-Erzeugung.
- `index.html`: leitet auf `Slitherlink.html` weiter.
- `manifest.webmanifest`: Name `Slitherlink`, `start_url: ./Slitherlink.html`, `scope: ./`, eigene App-ID, `display: standalone` und 192/512/maskable Icons.
- `sw.js`: eigener Cache mit Präfix `slitherlink-`; löscht ausschließlich eigene alte Versionen.
- `version.js`: eigene Versionsvariable.
- `icons/`: eigenes SVG sowie PNG- und maskable Icons.

Die App ist über `./` bzw. direkt über `./Slitherlink.html` erreichbar.

### Sichtbare Oberfläche

Die App übernimmt die ruhige Kartenoptik, Abstände, Dialoge und Statusanzeige der Sudoku-App, erhält aber eine eigene Slitherlink-Identität.

```text
Slitherlink                 Zeit 00:00   Tipps 0
7×7 · Mittel

[ Linie ] [ Kreuz ]       ← aktives Werkzeug
┌ · · · · · · ┐
·   2       1 ·          ← SVG-Raster, Linien und Kreuze
· · · 3 · · · ·
└ · · · · · · ┘

[↶ Undo] [✦ Tipp] [? Regeln]
[Größe: 7×7] [Theme] [+ Neues Spiel]
```

- Größen: **5×5**, **7×7** und **10×10**. Die Bezeichnungen leicht/mittel/schwer beschreiben primär die Rastergröße, kein garantiertes menschliches Schwierigkeitsrating.
- **Sieben Themes, davon drei dunkle:** hell sind **Hell, Violett, Ozean und Wald**; dunkel sind **Dunkel, Abendrot und Mitternacht**. Abendrot wird dafür gegenüber der Sudoku-App als dunkles Theme umgesetzt. Anfangs folgt die Auswahl der Systemeinstellung, danach wird sie lokal gespeichert.
- Timer und Tipp-Zähler; keine Fehlerbegrenzung und kein Game Over. Die Zeit wird während der geöffneten Runde aus `Date.now()` berechnet und regelmäßig gespeichert; Zeit bei geschlossener App wird nicht nachträglich addiert.
- Dialoge für Regeln, Generierung, Lösungsbestätigung und bestätigtes Verwerfen eines laufenden Spiels.
- Lokale Speicherung von Puzzle, Lösung, Kantenzuständen, Werkzeug, Verlauf, Zeit, Tipp-Zähler und abgeschlossenem Status. Beschädigte oder unpassende Speicherstände werden verworfen statt die App zu blockieren.

### Regeln und Bedienlogik

- Ein N×N-Raster besitzt (N+1)² Punkte und 2N(N+1) mögliche Kanten.
- Eine Zahl 0–3 in einer Zelle gibt an, wie viele ihrer vier Kanten zur finalen Schleife gehören. Der Generator vermeidet degenerierte Schleifen, die alle vier Kanten einer Zelle verwenden.
- Für die Eindeutigkeit zählen eine leere Kante und ein Kreuz gleich: beide gehören nicht zur Schleife.
- Gesucht ist **eine einzige geschlossene Schleife** ohne Verzweigungen; unbenutzte Punkte haben Grad 0, benutzte Grad 2.
- Zwei Werkzeuge: **Linie** und **Kreuz**. Kreuze sind Notizen für sicher nicht verwendete Kanten und für die Lösung nicht zwingend erforderlich.
- Tippen schaltet eine Kante zwischen leer und dem aktiven Werkzeug um. Eine Markierung des anderen Werkzeugs wird ersetzt.
- Ziehen malt denselben Anfangszustand über alle berührten Kanten. Der Board-Bereich verhindert dabei seitliches Scrollen; die übrige Seite bleibt normal scrollbar.
- Trefferflächen erfüllen WCAG 2.2 mit mindestens 24×24 CSS-Pixeln oder ausreichendem Abstand; bei 5×5 und 7×7 werden möglichst 44×44 erreicht. Bei 10×10 werden keine überlappenden 44-Pixel-Flächen erzeugt, weil sie die Auswahl mehrdeutig machen würden.
- Undo umfasst Kantenänderungen und Tipp-Änderungen. „Neues Spiel“ fragt bei vorhandenem Fortschritt nach.
- Offensichtlich unmögliche Zustände werden markiert: zu viele Linien an einer Zahl, eine Zahl ist auch mit allen verbleibenden offenen Kanten nicht mehr erreichbar, oder ein Punkt überschreitet Grad 2. Es gibt keine Strafpunkte.
- Gewonnen ist automatisch, sobald alle Zahlen erfüllt sind und sämtliche gesetzten Linien genau eine geschlossene Schleife bilden. Leere Kanten zählen dabei als nicht verwendet.
- Ein Tipp korrigiert oder setzt eine Kante anhand der gespeicherten eindeutigen Lösung, markiert sie als Tipp und erhöht den Tipp-Zähler.

### Tastatur und Barrierefreiheit

- Sichtbarer Fokus, ausreichend Kontrast (Text mindestens 4,5:1, UI und wesentliche Linien mindestens 3:1) und `prefers-reduced-motion`.
- Die Kanten besitzen accessibles Namen inklusive Position und Zustand; Änderungen werden über eine polite Live-Region angesagt.
- Eine Kante ist per Tab erreichbar; Pfeiltasten bewegen den Fokus geometrisch zwischen Kanten. Enter/Leertaste wendet das aktive Werkzeug an, `L` wählt Linie, `X` Kreuz, Entf/Backspace leert eine Kante, `Strg/Cmd+Z` macht Undo und `H` gibt einen Tipp.
- Dialoge fangen den Fokus ein, unterstützen Escape und geben den Fokus danach zurück. Das Spielfeld hinter einem modalen Dialog ist inert.
- Zahlen, Linien, Kreuze und Fehler werden nicht allein über Farbe unterschieden.

### Generierung und Prüfung

- Empfohlener Weg: eine zufällige einzelne, nicht degenerierte Schleife erzeugen, daraus Zahlen ableiten und Zahlen schrittweise entfernen, solange ein Solver weiterhin genau eine Lösung nachweist.
- Der Solver zählt Lösungen nur bis zur Grenze 2 und kombiniert Zell- und Punktbedingungen mit Backtracking sowie einem Knoten-/Zeitbudget. Auch vorzeitige separate Schleifen und offene oder verzweigte Endzustände werden erkannt.
- Eine Zahlenentfernung wird nur übernommen, wenn die Eindeutigkeit tatsächlich bewiesen wurde. Bei ausgeschöpftem Budget bleibt die letzte bewiesene Version erhalten oder der Kandidat wird verworfen.
- Die Generierung darf die Oberfläche nicht dauerhaft blockieren; ein eingebetteter Web Worker oder eine gleichwertige unterbrechbare Ausführung ist vorzuziehen. Schnelles Umschalten darf keine älteren Generierungen später überschreiben.
- Für jede Größe existiert ein geprüftes eingebettetes Fallback-Rätsel. Es wird nur bei Worker-/Generierungsfehlern verwendet und ist ebenfalls auf Eindeutigkeit getestet.
- Der Generator akzeptiert einen injizierbaren Zufallsgenerator bzw. Seed für reproduzierbare Tests.

### Offline und Installation

- Der Service Worker speichert beim Installieren alle eigenen App-Dateien und Icons. Später gilt dasselbe schnelle Verhalten mit Cache und Aktualisierung im Hintergrund wie bei Sudoku.
- Beim Aktivieren werden nur Cache-Namen mit `slitherlink-` und nicht der aktuellen Version gelöscht.
- Die Registrierung erfolgt nur unter HTTP(S), nicht unter `file:`.
- Die Regeln enthalten einen kurzen Hinweis, dass die Installation über das Browsermenü erfolgt und ein erster Online-Besuch für die Offline-Nutzung nötig ist.

## Dem Builder überlassene Entscheidungen

- Konkrete Farbwerte, SVG-Koordinaten und DOM-Struktur.
- Konkreter Algorithmus für zufällige Schleifen und die interne Solver-Datenstruktur, solange Korrektheit, Eindeutigkeit und Budgets eingehalten werden.
- Genaue Zielbereiche für Zahlenanzahl und Generierungsbudgets je Größe.
- Menge und Inhalt der Fallback-Rätsel sowie die genaue Formulierung kurzer Hilfstexte.
- Sinnvolle Limits für Undo-Verlauf und Speicher-Schreibfrequenz.

## Abnahmekriterien

1. Alle drei Größen erzeugen reproduzierbar testbare Rätsel mit genau einer Lösung; die mitgelieferte Lösung erfüllt alle Regeln.
2. Linien und Kreuze funktionieren per Touch, Maus und Tastatur; Undo, Tipp, Timer, Speichern/Wiederherstellen und Gewinnerkennung funktionieren.
3. Mehrere getrennte Schleifen, offene Linien und Grad größer 2 werden nicht als Sieg akzeptiert.
4. Die App ist über `Slitherlink.html` mit eigenem Manifest installierbar; nach dem ersten Laden funktioniert ein Reload offline. Sudoku und sein Service Worker bleiben unverändert und funktionsfähig.
5. Mindestens 360×800 Mobile- und Desktop-Viewport, dunkles Theme, Tastaturfokus und reduzierte Bewegung werden in einem realen Browser geprüft.
6. Neue Unit-/PWA-/Kontrasttests und alle vorhandenen Tests laufen mit `node --test tests/*.test.js` erfolgreich durch.
