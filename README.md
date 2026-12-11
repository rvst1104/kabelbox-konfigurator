# Kabelbox nach Maß

**Online:** https://rvst1104.github.io/kabelbox-konfigurator/ · Code: https://github.com/rvst1104/kabelbox-konfigurator

Ein Web-Konfigurator für Kabelboxen, die eine Steckdosenleiste samt Netzteilen verstecken. Man gibt die Maße ein (oder lässt sie aus der Leiste berechnen), wählt Deckel, Kabeldurchlässe und eine Ausführung und bekommt alle Fertigungsdaten: STL-Dateien, Laser-Zeichnungen, Zuschnittliste, bemaßten Bauplan, Kostenschätzung und eine Bauanleitung. Das Modell ist durchgehend parametrisch, jede Änderung baut alle Teile neu auf.

## Ausführungen
| Stufe | Aufbau | Ausgabe | Beispiel 400 × 160 × 140 mm (innen) |
|---|---|---|---|
| **Hybrid** (€) | 8 gedruckte Eckverbinder + 4 Deckel-Zentrierwinkel, Platten (HDF, MDF, Sperrholz) aus dem Baumarkt-Zuschnitt | `verbinder.zip` (STL), `zuschnitt.csv`, `bauplan.svg` | ca. 25 €, ~46 g PETG, ~2 h Druck |
| **3D-Druck** (€) | Alle Wände gedruckt. Wände über der Druckfläche werden mit Schwalbenschwanz-Puzzle geteilt. | `druckteile.zip` (STL je Teil + Plattenbelegung), `teile.csv` | ca. 32 €, **~1 kg PETG, ~47 h Druck** |
| **Lasercut** (€€) | Pappel-Sperrholz mit Fingerzinken, Kerf einstellbar | `alle_teile.svg` (eine Datei für Online-Dienste), `laser.zip` (dazu SVG + DXF je Platte), `teile.csv` | ca. 58 € beim Online-Dienst inkl. Versand, ca. 28 € im Makerspace |
| **Massivholz** (€€€) | Leimholz oder Multiplex, gedübelt oder geschraubt | `bauplan.svg`, `zuschnitt.csv` | ca. 65 € Material |

Bei jeder Stufe gibt es zusätzlich `anleitung.md` und `konfiguration.json`. Die Preise sind Richtwerte und lassen sich im Reiter „Kosten“ anpassen.

### Preisabgleich Lasercut (Stand Dezember 2026)
Die Standardbox (400 × 160 × 140 mm, Pappel-Sperrholz 4 mm, Deckel oben) wurde mit den Dateien aus dem Tool bei zwei Diensten hochgeladen:

| Dienst | Dateien | Preis | Versand |
|---|---|---|---|
| [cutcraft.de](https://cutcraft.de/pages/konfigurator) | alle Teile in **einer** Datei | 47,41 € | 9,95 € |
| cutcraft.de | zwei Plattendateien | 67,04 € | 9,95 € |
| [formulor.de](https://formulor.de/dateien) | zwei Platten 790 × 384 mm | 105,83 € | 5,90 € |

Das Tool rechnet im Modus „Online-Laserdienst“ mit belegter Fläche × Materialpreis × 1,2, 1,90 € je Meter Schnitt, 15 € Grundgebühr je Datei und 10 € Versand, also nah am günstigeren Angebot. Im Modus „Makerspace“ zählen ganze Platten und 0,80 € je Meter. cutcraft erwartet **rote** Schnittlinien, Formulor **blaue**; die Farbe ist unter „Feineinstellungen“ umschaltbar.

Massivholz zum Vergleich: Buche-Leimholz 18 mm kostet im Baumarkt als ganze Platte etwa 40–50 €/m², online zugeschnitten etwa 80–100 €/m² plus Versand.

## Deckel
- **Oben abnehmbar:** liegt auf, Zentrierleisten innen.
- **Klappe vorne:** Die Frontplatte sitzt eingerückt zwischen den Seiten und dreht unten auf einer Achse. Bei Lasercut und 3D-Druck sind das zwei angeschnittene Zapfen, die in runde Löcher der Seitenwände greifen (kein Leim). Bei Massivholz sind es zwei Messingstäbe oder Holzdübel Ø 8 mm, von außen durch die Seiten gesteckt und nur dort verleimt. Zu hält sie mit 4 Neodym-Magneten (Ø 10 × 3 mm) an zwei Anschlagklötzen oben innen; die Klötze verhindern auch, dass die Klappe nach innen fällt. Offen liegt sie etwas über 90° nach vorne. Kein Klavierband nötig.
- **Schieber seitlich:** läuft in zwei Leisten und wird zur Seite herausgezogen.
- **Schieber vorne:** läuft in Leisten an den Seitenwänden, die Front ist um eine Plattenstärke niedriger, der Deckel wird nach vorne herausgezogen. Gut, wenn die Box zwischen Möbeln steht.

## Bedienung
1. `index.html` über einen Webserver öffnen (ES-Module laufen nicht über `file://`), z. B. `python3 -m http.server` im Ordner.
2. Maße eingeben: innen oder außen umschaltbar. Der **Assistent** rechnet aus Leistenlänge, -breite, -höhe und Anzahl Netzteile ein Innenmaß mit Luft.
3. Die Vorschau bleibt immer sichtbar (am Handy oben). Im Bereich **Gestalten** führen die Reiter Maße, Bauart, Deckel und Extras durch die Einstellungen, im Bereich **Ergebnis** liegen Teile, Anleitung, Kosten und Dateien. Preis und Dateien-Knopf stehen immer in der Leiste (am Handy unten).
4. Vorschau prüfen: Deckel öffnen, Explosionsansicht per Schieberegler. Pläne lassen sich antippen und groß ansehen.
5. Dateien herunterladen.

Alle Eingaben werden lokal im Browser gespeichert (`localStorage`).

## Einschränkungen
- **Hybrid** kann keine Klappe (die Drehachse braucht Löcher in den Seitenplatten); bei dieser Wahl wird automatisch der abnehmbare Deckel genommen (mit Hinweis).
- Die **Passung der Eckverbinder** (Standard 0,25 mm Spiel je Seite) ist geschätzt. Zuerst **einen Verbinder probedrucken** und mit der echten Platte testen, dann bei Bedarf das Spiel unter „Feineinstellungen“ anpassen. Baumarkt-MDF schwankt oft um ±0,2 mm.
- Beim **Komplett-Druck** werden Deckel und Wände ab ~250 mm geteilt. Die Schnitte weichen Griffloch, Lüftung und Griffmulde aus; notfalls wird ein Teil mehr erzeugt.
- Die Laser-Zeichnung geht von **800 × 450 mm** Platten aus (änderbar). Den Kerf beim Laser-Dienst erfragen.

## Druckeinstellungen
- **PETG oder ASA, kein PLA.** Netzteile werden warm, PLA wird schon ab etwa 55 °C weich.
- Eckverbinder: 0,2 mm Schicht, 3 Wände, 25 % Infill. Wandteile: 0,2 mm Schicht, 4 Wände, 15 % Infill. Alle Teile liegen schon richtig auf der Druckfläche, Stützen sind nicht nötig.
- Druckfläche: 256 mm (Bambu X1/P1/P2), einstellbar.

## Sicherheit
- Belüftung eingeschaltet lassen. Ganz geschlossene Boxen mit Netzteilen werden zu warm.
- Keine Mehrfachleisten hintereinanderstecken.
- Die Kabeldurchlässe sind unten rund ausgeschnitten. Gesägte oder gelaserte Kanten trotzdem kurz entgraten.

## Technik
| Datei | Inhalt |
|---|---|
| `index.html`, `css/app.css` | Oberfläche |
| `js/model.js` | Parameter, Presets, Platten, Zinken, Verbinder, Teilung für die Druckfläche, Kosten, Schritte |
| `js/geom2d.js` | 2D-Booleans und Offsets (Clipper) |
| `js/mesh.js` | Extrusion, orthogonale Volumenkörper, STL, Prüfung auf geschlossene Netze |
| `js/export.js` | ZIP, DXF (R12), SVG-Zeichnungen, CSV, Nesting |
| `js/files.js` | Zuschnittliste, Anleitung, Dateiliste je Stufe |
| `js/viewer.js` | 3D-Vorschau (three.js) |
| `js/app.js` | Zustand, Bedienung, Ergebnis-Reiter, Downloads |

Abhängigkeiten kommen per CDN (jsDelivr): three.js 0.170.0 und clipper-lib 6.4.2. Es gibt keinen Build-Schritt.

## Öffentlich bereitstellen
Als Claude-Artifact funktionieren Downloads nur für Personen aus der eigenen Organisation. Für alle anderen läuft die Seite auf **GitHub Pages** (Repository `rvst1104/kabelbox-konfigurator`, Branch `main`, Ordner `/`). Für ein Update den Ordnerinhalt ins Repository kopieren und pushen; Pages baut die Seite in etwa einer Minute neu. Außerhalb von Claude nutzt die Seite automatisch normale Browser-Downloads.

## Lizenz
MIT, siehe [`LICENSE`](LICENSE). Die generierten Dateien (STL, SVG, DXF, Pläne) darfst du frei nutzen, auch für eigene Projekte und zum Weitergeben.

Fremdbibliotheken, per CDN geladen und nicht im Repository: [three.js](https://github.com/mrdoob/three.js) (MIT) und [clipper-lib](https://www.npmjs.com/package/clipper-lib) (Boost Software License 1.0).
