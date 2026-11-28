# Etikettierer

Web-App zum Gestalten und Drucken von Etiketten auf dem Brother PT-P910BT (36-mm-Band) über die iOS-App Smooth Print.

Seite: https://gitripperxxx.github.io/etikettierer/

## Funktionen (v1)
- Mehrzeiliger Text, Schrift automatisch oder manuell, fett, Sans/Mono/Serif, links/mittig
- Rahmen (Linie, abgerundet), Länge automatisch oder fest
- Vorlagen (lokal im Browser gespeichert)
- Druck: PDF (360 dpi, schwarz/weiß) per `brotherwebprint://print?...&fileattach=<Base64>` an Smooth Print

## Dateien
- `index.html`, `app.js`, `pdf.js`: die App
- `spike.html`: erster Test der Druckübergabe

## Band scannen
Foto der Kassettenbeschriftung (z. B. „TZc-631 12mm" oder „BLACK ON YELLOW") → OCR im Browser (Tesseract.js, lokal unter `vendor/`) → Breite, Bandfarbe und Schriftfarbe werden gesetzt. Die Vorschau zeigt die Farben, gedruckt wird immer schwarz auf weiß.
