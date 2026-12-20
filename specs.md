
---

## Spec 1: km-Stand direkt updaten

**Ziel:** Der aktuelle Stand lässt sich auf dem Dashboard per Antippen aktualisieren, ohne Tank- oder Service-Eintrag.

**Vorgehen**
1. **Datenmodell:** Neue Tabelle `km_updates` (id, vehicle_id, km, date, optional Notiz). Migration ergänzen, an Export/Import und PDF-Export anbinden. Schema-Version im Export erhöhen, alte Backups müssen importierbar bleiben.
2. **Aktueller Stand:** Zentral ableiten als Maximum aus Basis-km, Tankungen, Services, Fahrzeugkosten mit km und km-Updates. Alle Stellen, die den Stand brauchen, nutzen diese eine Funktion (Dashboard, Service-Fälligkeit, Kosten/km).
3. **Modal:** Kilometerkarte auf dem Dashboard antippbar. Bottom-Sheet im bestehenden Modal-Stil (Handle, runterziehen bricht ab). Felder: km (vorausgefüllt mit aktuellem Stand), Datum (Default heute).
4. **Validierung:** Neuer Wert unter dem aktuellen Stand: Warnung mit Bestätigung (Tippfehler oder Tacho-Tausch). Wert unter Basis-km blockieren. Eintrag mit km unter dem aktuellen Stand senkt den Stand nie.
5. **Bearbeiten/Löschen:** km-Updates später editierbar und löschbar (über die Timeline). Nach Änderung Stand und Statistiken neu berechnen.

**Fertig, wenn**
- Update erscheint sofort auf dem Dashboard und in den Kosten/km.
- Export, Import und Backup enthalten die Updates.
- Löschen des höchsten Updates setzt den Stand korrekt zurück.

---

## Spec 2: Dashboard-Anpassungen

**Ziel:** Fälligkeiten vollständig anzeigen, kleine Zusatzinfos ergänzen.

**Vorgehen**
1. **Service-Fälligkeit (Bugfix):** Beide Restwerte berechnen und beide anzeigen, wenn beide Intervalle gesetzt sind (`in 800 km · in 5 Tagen`). Nur ein Intervall: nur dieses. Format wie bei überfälligem Service vereinheitlichen. Ist einer der Werte überfällig, die Überfälligkeit hervorheben.
2. **Veralteter Stand:** Ist der letzte Stand älter als X Tage (Wert festlegen, z.B. 30), dezenter Hinweis an der Kilometerkarte ("Stand vom 12.03."). Fälligkeiten in km hängen daran.
3. **Letzte Tankung:** Ø Verbrauch dieser Füllung ergänzen, plus Trendpfeil gegenüber der vorherigen. Nur anzeigen, wenn genug Daten vorhanden sind, sonst weglassen.
4. **Kosten-Zeile (klein):** "Dieser Monat: X €", antippbar zur Kostenübersicht. Keine neue große Karte. Zählt nur tatsächlich gebuchte Kosten, keine geplanten.
5. **Leerzustand:** Steht nichts an, ruhiger Hinweis ("Alles in Ordnung") statt leerer Karten.
6. **Fun Fact:** Beibehalten, bei Platzmangel als Erstes streichen.

**Fertig, wenn**
- Service mit beiden Intervallen zeigt beide Werte.
- Dashboard ohne Daten (neues Fahrzeug) zeigt keine kaputten Werte, kein "0 €/km", Platzhalter ist "–".
- Alles bleibt ohne Scrollen auf einem kleinen Handy erreichbar oder sinnvoll gekürzt.

---

## Spec 3: Timeline-Page

**Ziel:** Neue Seite pro Fahrzeug, die alle Ereignisse chronologisch zeigt (neueste oben), mit km-Stand und Datum als Hauptinfos.

**Daten**
1. **Keine eigene Speicher-Tabelle.** Eine Abfrage über Tankungen, Services, Fahrzeugkosten (inkl. wiederkehrend, nur gebuchte) und km-Updates vereinen, in ein gemeinsames `TimelineItem`-Mapping (Typ, ID, Datum, km oder leer, Kurzinfo, Notiz).
2. **Sortierung:** Datum absteigend, bei gleichem Datum km absteigend.
3. **Performance:** Paginiert laden (keyset), virtualisierte Liste (FlashList). Suche per `LIKE` auf Titel und Notizen.
4. **Plausibilität:** Einträge, bei denen km nicht zur Datumsreihenfolge passt, markieren.

**Layout (von links nach rechts)**
1. **Datumsblock** (schmal, z.B. "12. MÄR"), beim Scrollen leicht scanbar.
2. **Linie mit Punkt:** Icon-Badge in Typfarbe. Einträge ohne km: hohler Punkt. Warnfall: roter Punkt.
3. **Karte, zweizeilig:** Zeile 1 km-Stand (fett), Zeile 2 Kurzinfo ("12 L · 41 €"). Ohne km: "km –". Antippen öffnet den Eintrag.

**Abstände und Rhythmus**
- Karten ca. 12 bis 16 px auseinander, innen ca. 12 px Padding.
- **Abstandslabel** ("+191 km · 9 Tage") als kleiner Text auf der Linie zwischen Karten, keine eigene Zeile. Nur zwischen km-verknüpften Einträgen.
- **Monatstrenner:** schmale Textzeile auf der Linie (z.B. "MÄRZ 2026", gedämpft), ca. 24 px davor, 8 px danach. Jahreswechsel fett in Akzentfarbe. Kein Sticky-Header, keine Mini-Summe.
- **Start/Ende:** Oben "Heute / aktueller Stand", ganz unten "Kauf" mit Basis-km und Kaufpreis.
- Optional: Hervorhebung bei runden Ständen (50.000, 100.000).

**Suche und Filter**
- Schlanke Leiste oben (Such-Icon, Filter-Icon), blendet beim Runterscrollen aus, beim Hochscrollen wieder ein.
- Filter als Bottom-Sheet mit Handle: Typ (Mehrfachauswahl), Schalter "Einträge ohne km anzeigen" (Default **an**), optional Zeitraum.
- Aktive Filter als einzeilige, horizontal scrollbare Chips.
- Bei aktiver Suche oder Filter Abstandslabels ausblenden.
- Filter-Zustand nur im Component-State, beim erneuten Öffnen zurückgesetzt.
- Leerer Zustand: "Keine Einträge" plus Button "Filter zurücksetzen".

**Einstieg:** Von Dashboard oder Fahrzeugmenü aus erreichbar. Einträge aus der Timeline bearbeiten/löschen und danach Liste aktualisieren.

**Fertig, wenn**
- Alle Eintragstypen erscheinen korrekt, auch Einträge ohne km.
- Flüssiges Scrollen mit mehreren tausend Einträgen.
- Suche und Filter verdecken die Liste nicht dauerhaft.
- Ein bearbeiteter oder gelöschter Eintrag ist sofort in der Timeline sichtbar (keine doppelte Datenhaltung).

---
