// Guia de uso: de, fr, pt, pl, tr, ru. Se carga despues de text.js; lo que
// falte cae al ingles. Los nombres siguen los de la app en cada idioma.

GUIDE_TEXT.de = {
  title: 'Anleitung',
  lead: 'Alles, was Truck Dash kann, Bildschirm für Bildschirm. Truck Dash ist ein kostenloses Navi und Armaturenbrett für Euro Truck Simulator 2 und American Truck Simulator, auf dem Handy, einem Tablet oder einem zweiten Monitor. Kein Konto nötig.',
  openApp: 'App öffnen',
  demo: 'Demo ausprobieren',
  toc: 'Inhalt',
  backTop: 'Nach oben',
  privacy: 'Datenschutz',
  support: 'Unterstützen',
  h: {
    start: 'Erste Schritte',
    status: 'Die Statusanzeige',
    gps: 'Das Navi',
    panel: 'Das Infopanel',
    dash: 'Das Armaturenbrett',
    buttons: 'Das Lkw-Tastenfeld',
    settings: 'Einstellungen und die obere Leiste',
    devices: 'Mehrere Geräte gleichzeitig',
    convoy: 'Konvoi (Beta)',
    client: 'Der Client auf deinem PC',
    mapbuild: 'Meine Karte bauen: Karten-Mods, die wir nicht haben',
    overlay: 'Das Overlay im Spiel',
    account: 'Dein Konto (optional)',
    vtc: 'Virtuelle Speditionen (Beta)',
  },
  legend: { gps: 'Kartenschaltflächen', settings: 'Obere Leiste' },
  cap: {
    map: 'Querformat: die Karte mit der Route, das Infopanel und das Tastenfeld.',
    phone: 'Navigationsmodus auf dem Handy.',
    dash: 'Das Armaturenbrett im Vollbild.',
    overlay: 'Das Overlay über ETS2: nächste Abbiegung, Tempo und Limit, Restweg und Ankunft in Echtzeit und auf der Spieluhr.',
    mapbuild: 'Deine Karten-Mods, unter Einrichtung & Status.',
  },
  b: {
    start: `
<ol>
<li>Lade den Client von <a href="/">trucksim-dash.com</a> herunter und starte <code>TruckDash.exe</code> auf dem PC, auf dem du spielst. Er sitzt im Infobereich der Taskleiste, neben der Uhr.</li>
<li>Rechtsklick auf das Symbol, <b>Einrichtung &amp; Status</b> öffnen und bei deinem Spiel auf <b>Plugin installieren</b> klicken. War das Spiel offen, starte es neu.</li>
<li>Öffne auf dem Handy <a href="/app/">trucksim-dash.com/app</a> und gib den <b>Pairing-Code</b> ein, den der Client anzeigt. Das Handy muss nicht im selben WLAN sein.</li>
</ol>
<p>Der Code läuft nach 10 Minuten ab, wenn ihn niemand benutzt. Einmal verbunden, bleibt die Sitzung aktiv, bis du den Client beendest.</p>
<h3>Gleiches WLAN: geringste Latenz</h3>
<p>Einrichtung &amp; Status hat einen Bereich fürs gleiche WLAN mit einer lokalen Adresse und einem QR-Code. Steht dort, dass er aus ist (bei einer neuen Installation ist das so), klick auf <b>Einschalten</b>: Dann fragt Windows einmal, ob es durch die Firewall darf. Scanne den QR-Code mit dem Handy und du bist drin: ohne Pairing-Code, und es läuft weiter, auch wenn das Internet ausfällt. <b>Ausschalten</b> an derselben Stelle schließt ihn wieder.</p>
<div class="tip"><p>Nutze im Handy-Browser <b>Zum Startbildschirm hinzufügen</b>: Dann öffnet sich Truck Dash im Vollbild, wie eine App.</p></div>
<p>Kein Spiel zur Hand? Die <a href="/app/?demo=1">Demo</a> fährt eine Tour auf der echten ATS-Karte.</p>`,
    status: `
<p>Die Anzeige oben links in der App sagt dir bei jedem Schritt, was los ist:</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>Client läuft nicht</b>: Starte TruckDash.exe auf deinem PC oder sieh nach seinem Symbol in der Taskleiste.</span></li>
<li><span class="dot"></span><span><b>Warte auf das Spiel</b>: Der Client ist verbunden; öffne ETS2 oder ATS.</span></li>
<li><span class="dot bad"></span><span><b>Plugin nicht installiert</b>: Das Spiel läuft, sendet aber keine Daten. Einrichtung &amp; Status, Plugin installieren, dann das Spiel neu starten.</span></li>
<li><span class="dot"></span><span><b>Im Menü</b>: Steig in den Lkw und die Daten kommen.</span></li>
<li><span class="dot ok"></span><span><b>Live</b>: alles in Ordnung. Bei pausiertem Spiel steht dort <b>Pausiert</b>.</span></li>
<li><span class="dot bad"></span><span><b>Ungültiger oder abgelaufener Code</b>: Hol dir einen neuen über das Symbol in der Taskleiste, <b>Pairing-Code anzeigen</b>.</span></li>
</ul>`,
    gps: `
<p>Die Route zum Ziel deines Auftrags wird <b>automatisch</b> gezeichnet, sobald du einen Auftrag annimmst: Schnellaufträge und Frachtmarkt, auch die Autoaufträge aus Road Trip: Ford (Client 1.5.21 oder neuer). Sie folgt deiner Wahl in den Einstellungen: die schnellste, wie das Navi im Spiel, oder die kürzeste.</p>
<p>Beginnt der Auftrag bei einer anderen Firma, führt sie dich zuerst dorthin, um die Ladung oder den Auflieger abzuholen. Die Route zur Lieferung beginnt, sobald geladen oder angekuppelt ist.</p>
<p>Die <b>Routenübersicht</b> unten auf der Karte zeigt Reststrecke, Restzeit und Ankunftszeit mit einem Fortschrittsbalken, und wie weit dein nächster Halt entfernt ist und wann du dort bist, wenn du einen hinzugefügt hast. Der Pfeil verkleinert sie zu einem schmalen Fortschrittsbalken (antippen, um sie wieder zu öffnen), und der Knopf mit der durchgestrichenen Route entfernt die Route von der Karte. Der Knopf mit den sich teilenden Pfeilen zeigt andere Routen von deinem Standort aus, jede in ihrer eigenen Farbe auf der Karte und mit ihrer Fahrzeit. Tippe eine an, in der Liste oder auf der Karte, um ihr zu folgen, bis sich das Ziel ändert.</p>
<h3>Navigationsmodus</h3>
<p>Die Karte dreht sich mit deiner Fahrtrichtung und zeigt oben Anweisungen wie <i>Rechts halten auf I-15 Richtung Provo</i>. Wie nah sie dir folgt, stellst du in den Einstellungen ein, oder du lässt sie selbst zoomen: bei hohem Tempo weiter weg, in Städten näher. Mit zwei Fingern zoomen geht trotzdem; der Zentrieren-Knopf holt dich zurück.</p>
<p>An Kreuzungen mit mehreren Spuren zeigt sie auch, <b>welche Spuren passen</b>: ein Feld pro Spur mit ihren Pfeilen, und blau die, die zu deiner Abbiegung führen. Nimmt die Route eine <b>Fähre oder einen Zug</b>, steht dabei, welche: mit dem Namen des Zielhafens.</p>
<p>Unter der Abbiegung zeigt sie auch die <b>nächste Ampel</b> und den <b>nächsten Bahnübergang</b>, wenn sie nah sind, mit der Entfernung (<i>Ampel in 200 m</i>); das Overlay im Spiel und das für OBS ebenfalls. Sie stammen aus den Kreuzungen der Karte: Ein Mod, der eine Kreuzung neu baut, kann einige auslassen. Ausschalten lassen sie sich in den Einstellungen.</p>
<p>Ist im Setup <b>Dem Navi im Spiel folgen</b> an, geht die Route dorthin, wohin das Navi im Spiel führt. Truck Dash liest das aus deinem neuesten Spielstand: Änderst du das Navi, speichere mit <b>F5</b>. Die Karte erinnert dich, wenn es nötig ist. Mit einem Auftrag werden Wegpunkte, die du im Navi im Spiel hinzufügst (eine Tankstelle unterwegs), zu Stopps deiner Route, als blaue Stecknadeln: Speichere danach mit <b>F5</b>.</p>
<h3>Wegpunkte</h3>
<p>Tippe auf die Fahne und dann auf eine Stelle der Karte, bis zu 9 Stopps. Die App fragt, ob du den Punkt auch im Navi des Spiels gesetzt hast:</p>
<ul>
<li><b>Ja</b>: Die ETA des Spiels rechnet den Umweg schon mit, die App zeichnet nur die Route dorthin.</li>
<li><b>Nein</b>: Die App berechnet eigene Strecke und Zeit über den Punkt und zeigt sie als <i>über Wegpunkt</i> unter den ETAs.</li>
</ul>
<h3>In der Nähe suchen</h3>
<p>Die Lupe findet Tankstellen, Rastplätze, Werkstätten, Garagen, Lkw-Händler und Waagen in deiner Nähe, oder jede Firma und Stadt. Tippe auf ein Ergebnis und die Route führt dort vorbei. <b>Nächste Tankstelle</b> ist ein einziger Tipp. In ATS zeigt <b>Atlas</b> die Touristen-Tafeln und interessanten Orte von Road Trip, die auch auf der Karte erscheinen.</p>
<h3>Außerdem auf der Karte</h3>
<ul>
<li>Die <b>blaue Linie</b> hinter dem Lkw zeigt, wo du gefahren bist.</li>
<li>Mit <b>Meine Position teilen</b> siehst du andere Truck-Dash-Fahrer auf deiner Karte und erscheinst anonym auf der öffentlichen <a href="/live/">Live-Karte</a>, mit deiner Route, außer du deaktivierst <b>Auch meine Route auf der Live-Karte zeigen</b>. Abschalten kannst du das in den Einstellungen.</li>
<li><b>Karten-Mods</b> haben eigene Karten: ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia und TruckersMP. Die App erkennt sie im Spiel, oder du wählst sie mit dem Puzzle-Knopf. Nicht dabei? Siehe <a href="#mapbuild">Meine Karte bauen</a>.</li>
<li><b>DLCs</b> (in den Einstellungen): Entferne den Haken bei Karten-DLCs, die du nicht besitzt, dann meiden Routen ihre Straßen. Gibt es keinen Umweg, nutzt die Route sie trotzdem und sagt es dir. Ab Client 1.5.28 werden sie automatisch aus deinem Spiel gelesen.</li>
</ul>
<p>Alle Kartenschaltflächen lassen sich verschieben und in der Größe ändern: auf dem Handy lange drücken, oder in den Einstellungen <b>Schaltflächen verschieben</b>.</p>`,
    panel: `
<p>Im Querformat neben der Karte, auf dem Handy im Hochformat darunter (seitlich wischen für weitere Seiten).</p>
<h3>Reiter Daten</h3>
<ul>
<li>Geschwindigkeit, Tempolimit, Straßennummer und Tempomat-Geschwindigkeit.</li>
<li>Tankinhalt, Reichweite und Durchschnittsverbrauch, gemessen an deiner eigenen Fahrt, sobald du 15 km gefahren bist (bis dahin der Wert des Spiels).</li>
<li><b>Fahrt</b>: Start und Ziel, Ladung, ETA in Spielzeit, <b>ETA (real)</b> in echten Minuten, nächste Stadt, Spielzeit, Auftragsfrist, nächste Ruhepause mit deiner Müdigkeit und Auftragslohn. Der Lohn kann auch in deiner Währung angezeigt werden.</li>
<li><b>Lkw</b>: Modell, Kilometerstand, Verschleiß jedes Teils und Warnungen wie niedriger Luftdruck, hohe Wasser- oder Öltemperatur und schwache Batterie.</li>
<li><b>Sitzung</b>: bezahlte Maut, Strafen und Fähr- oder Zugfahrten, mit einem Zurücksetzen-Knopf.</li>
</ul>
<h3>Reiter Anzeigen</h3>
<p>Tacho, Drehzahlmesser mit Gang, Tankbalken, Kilometerstand und Reichweite.</p>
<h3>Mini-HUD</h3>
<p>Blende das Panel mit dem Knopf mit den drei Strichen aus und die Karte füllt den ganzen Bildschirm; Geschwindigkeit und Tempolimit bleiben in einer Ecke. In den Einstellungen wählst du, was das Mini-HUD noch zeigt: Tank, Reichweite, ETA, Reststrecke, nächste Ruhepause mit Müdigkeit, Tempomat, Navi-Anweisungen sowie Wochentag und Uhrzeit im Spiel.</p>`,
    dash: `
<p>Der Tacho-Knopf in der oberen Leiste öffnet ein Armaturenbrett im Vollbild:</p>
<ul>
<li>Ein Routenbalken, der markiert, wo du eine Pause brauchst.</li>
<li>Zu früh oder zu spät gegenüber der Auftragsfrist, und Lohn pro km.</li>
<li>Ob der Sprit bis zum Ziel reicht, und AdBlue.</li>
<li>Schaden jedes Teils von Lkw und Anhänger, und Ladungsschaden.</li>
<li>Öl-, Wasser- und Bremsentemperatur, Luft- und Öldruck, Batteriespannung.</li>
<li>Kontrollleuchten: Scheinwerfer, Blinker, Warnblinker, Rundumleuchte, Scheibenwischer, Motorbremse, Retarder, Differenzialsperre, Handbremse, Liftachse und Anhänger.</li>
<li>Summen der Sitzung: gefahrene Strecke, Zeit am Steuer, Durchschnitts- und Höchstgeschwindigkeit, verbrauchter Kraftstoff und Nettoeinnahmen.</li>
</ul>
<p>S, M und L ändern die Größe; das X führt zurück zur Karte.</p>
<h3>Stile</h3>
<p>Das Menü oben wählt das Aussehen: <b>Modern</b> (Karten), <b>Klassisch</b> (18 Zeigerinstrumente) und drei im Stil der Kabinen im Spiel: <b>Europäisch</b> (zwei große Rundinstrumente mit dem Display in der Mitte), <b>Digital</b> (ein ganzes Display) und <b>Amerikanisch</b> (weiße Instrumente mit Chromringen). Sie füllen den Bildschirm quer und hochkant, und auf einem 32:9-Streifen (etwa 2560×720) bekommen Fahrt und Lkw je ein Feld an der Seite.</p>
<h3>Auf der Karte</h3>
<p>In den Einstellungen setzt <b>Armaturenbrett auf der Karte</b> das europäische, digitale oder amerikanische Armaturenbrett in die GPS-Ansicht:</p>
<ul>
<li><b>Die Karte in der Mitte des Armaturenbretts</b>: die Karte sitzt an der Stelle des mittleren Displays. <b>Karte</b> und <b>Display</b> oben wechseln zwischen beiden; das Display zur Seite wischen, um zur Karte zurückzukehren.</li>
<li><b>Die Karte links im Armaturenbrett</b> und <b>rechts</b>: die Karte steht in voller Höhe an einer Seite des Armaturenbretts, wie das große Display mancher Lkw. <b>Karte</b> und <b>Display</b> funktionieren genauso.</li>
</ul>
<h3>Auf einem zweiten Bildschirm</h3>
<p>Öffne <a href="/dash/">trucksim-dash.com/dash</a> auf einem anderen Gerät (Tablet, altes Handy, zweiter Monitor) und gib denselben Pairing-Code ein. Navi und Armaturenbrett können gleichzeitig laufen. In den Einstellungen gibt es den Knopf <b>Link zum Armaturenbrett kopieren</b>.</p>`,
    buttons: `
<p>Der Gamepad-Knopf auf der Karte öffnet eine Reihe von Lkw-Befehlen. Tippe auf einen und der Client auf deinem PC macht es im Spiel für dich.</p>`,
    settings: `
<p>Das Zahnrad öffnet die Einstellungen:</p>
<ul>
<li><b>Einheiten</b> (km oder Meilen) und <b>Sprache</b>: English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Mini-HUD</b>: was angezeigt wird, wenn das Infopanel ausgeblendet ist.</li>
<li><b>Andere Fahrer in der Nähe</b>: deine Position teilen, oder die Markierungen der anderen ausblenden. Wenn du auf TruckersMP spielst, erscheinen die Spieler um dich herum mit Namen und Fahrtrichtung auf der Karte (auch die kannst du ausblenden).</li>
<li><b>Kartenschaltflächen</b>: dunkler Stil passend zur Karte, beim Fahren ausblenden (sie kommen bei Berührung zurück), und <b>Schaltflächen verschieben</b>: jeden Knopf oder jedes Panel ziehen, an der Ecke die Größe ändern, mit Raster und Zurücksetzen.</li>
<li><b>Echte Basiskarte</b>: Küsten, Seen, Flüsse, bebaute Flächen und Grenzen unter den Straßen (etwa 1 MB mehr). Die Grenzen sind die echten und blenden sich beim Heranzoomen aus: aus der Nähe kann ein Ort an einer Grenze ein wenig auf der falschen Seite liegen.</li>
<li><b>Sparmodus</b> für alte Handys und Tablets: leichtere Darstellung und auf Wunsch ganz ohne Routenberechnung, um am meisten Speicher zu sparen.</li>
<li><b>Routenpräferenz</b>: schnellste oder kürzeste.</li>
<li><b>Pausenhinweis</b>: wie lange vor der fälligen Pause (in Spielzeit) die Stimme und die Abkürzung zum nächsten Rastplatz kommen, 1 bis 3 Stunden.</li>
<li><b>Auftragslohn in deiner Währung</b>, neben den € oder $ des Spiels.</li>
<li><b>Farbe der Routenlinie</b>: Rot, Blau oder Grün.</li>
<li><b>Kartenzoom im Navigationsmodus</b>: fest oder automatisch je nach Tempo.</li>
<li><b>Sprachansagen</b>: im Navigationsmodus wird jede Abbiegung vorher und an der Abbiegung angesagt, dazu die Ankunft, ohne Straßennamen. Im Kreisverkehr sagt sie, welche Ausfahrt du nehmen sollst, und auch, wann du eine Fähre oder einen Zug nehmen musst.</li>
<li><b>Tasten belegen</b> für das Tastenfeld.</li>
<li><b>Armaturenbrett auf einem anderen Gerät</b>: den Link kopieren.</li>
<li><b>Fahrtenverlauf</b>: deine Lieferungen, nur auf diesem Gerät gespeichert.</li>
<li><b>Problem melden</b>, die Roadmap und das Changelog.</li>
</ul>
<p>Auf einem schmalen Handy wandern einige Knöpfe der oberen Leiste in die Einstellungen.</p>
<div class="tip"><p>Jede Lieferung wird auch im Kanal <b>#jobs</b> auf unserem <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> gepostet: Route, Lkw, Ladung, Strecke und Lohn, ohne Namen und ohne Konto.</p></div>`,
    devices: `
<p>Öffne Truck Dash auf so vielen Geräten, wie du willst, mit demselben <b>Pairing-Code</b>: das Handy in der Kabine, ein Tablet als Button-Box, der PC neben dem Spiel. Sie teilen sich eine Fahrt:</p>
<ul>
<li><b>Wegpunkte</b>: Was du auf einem Gerät hinzufügst, entfernst oder erreichst, erscheint innerhalb einer Sekunde auf den anderen. Tank- und Rastpausen auch.</li>
<li><b>Routeneinstellungen</b>: <b>Schnellste</b> oder <b>Kürzeste Strecke</b> und deine Karten-DLCs gelten auf allen Geräten gleichzeitig, also berechnen alle dieselbe Route.</li>
<li><b>Ansagen auf einem Gerät</b>: Aktiviere <b>Abbiegehinweise ansagen</b> (Einstellungen, Sprachansagen) auf dem Gerät, das du hören willst. Die anderen verstummen und zeigen, wo die Ansagen laufen, mit dem Knopf <b>Hier ansagen</b>, um sie zu holen. Schaltest du sie aus, spricht wieder jedes Gerät, auf dem sie an sind.</li>
</ul>
<div class="tip"><p>Dashboards über die Adresse im gleichen WLAN teilen das alles ab Client 1.5.35. Mit einem älteren Client nimm auf allen Geräten den Pairing-Code.</p></div>`,
    convoy: `
<p>Fahr mit Freunden und seht euch gegenseitig auf der Karte. Jeder nutzt sein eigenes Spiel und seinen Client: Ihr müsst nicht in derselben Multiplayer-Sitzung sein.</p>
<ul>
<li>Öffne den Konvoi-Knopf in der oberen Leiste, wähle einen Spitznamen und <b>Konvoi erstellen</b>, oder gib den 6-stelligen Code eines Freundes ein und <b>Beitreten</b>. Mit <b>Link kopieren</b> teilst du ihn auf Discord.</li>
<li>Die Mitglieder erscheinen auf der Karte und in einer Reihe von Karten: wie weit sie von dir weg sind, ihre Fahrt und ihr Lohn, falls sie ihn teilen.</li>
<li><b>Anführer folgen</b>, und <b>Route zeigen</b>, um zu sehen, wohin jemand fährt.</li>
<li><b>Kurznachrichten</b> von der Karte aus: Alles gut, Halt am nächsten Rastplatz, Brauche Sprit, Falle zurück, Wartet auf mich, Los geht's.</li>
<li>Freunde ohne Spiel können den Link öffnen und zuschauen.</li>
<li>Auf Wunsch wird am Ende eine Zusammenfassung im Truck-Dash-Discord gepostet. Danach wird nichts gespeichert.</li>
</ul>
<p>Der Konvoi braucht die Internetverbindung (trucksim-dash.com/app mit deinem Pairing-Code), nicht die Adresse im gleichen WLAN.</p>`,
    client: `
<p>Rechtsklick auf das Symbol in der Taskleiste, neben der Uhr:</p>
<ul>
<li><b>Einrichtung &amp; Status</b>: der Pairing-Code, der Modus fürs gleiche WLAN (<b>Einschalten</b>, dann Adresse und QR-Code), das Plugin für jedes Spiel (Steam-Installationen werden selbst gefunden; <b>Spielordner hinzufügen</b> für den Rest) und die Optionen.</li>
<li><b>Optionen</b>: mit Windows starten (öffnet das Armaturenbrett, wenn das Spiel startet), deine Tour im Discord-Profil zeigen, Truck Dash schließen, wenn das Spiel beendet wird, und das Armaturenbrett beim Start im Browser öffnen. Dort stellst du auch die Sprache des Clients ein (sonst folgt sie Windows).</li>
<li><b>Pairing-Code anzeigen</b>, und <b>Trennen</b>, das dir einen neuen Code gibt.</li>
<li><b>Nach Updates suchen</b>. Client und App melden sich auch, wenn eine neue Version da ist.</li>
<li><b>Logdatei anzeigen</b> und <b>Problem melden</b>.</li>
</ul>
<div class="tip"><p>Klappt etwas nicht? Frag auf unserem <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> und häng die Logdatei an: Die meisten Probleme sind in ein paar Nachrichten gelöst.</p></div>`,
    mapbuild: `
<p>Für einen Karten-Mod, der nicht auf unseren Servern ist (einen, den wir nicht haben, eine neuere Version als unsere oder eine Kombination, die wir nicht veröffentlichen), kann der Client die Karte auf deinem PC bauen, aus deinem Spiel und deinen aktiven Mods. Danach plant und führt dich die App darauf wie auf jeder anderen Karte.</p>
<h3>Schritt für Schritt</h3>
<ol>
<li>Spiel einmal mit den Mods, die du willst: Truck Dash liest aus dem Log des Spiels, welche aktiv sind, also baut es die deiner letzten Sitzung. Dann <b>schließ das Spiel</b>: Das Bauen braucht den Speicher, den das Spiel belegt.</li>
<li>Rechtsklick auf das Symbol in der Taskleiste, neben der Uhr, und öffne <b>Einrichtung &amp; Status</b>.</li>
<li>Klick unter <b>Deine Karten-Mods</b> auf <b>Meine Karte bauen</b>. Hat die App deinen Lkw oder das Ziel deines Auftrags außerhalb der Karte gesehen, steht das schon dort, und der Client meldet sich auch in der Taskleiste.</li>
<li>Warte, während Einrichtung & Status jeden Schritt zeigt (Kartenbauer laden, Spiel und Mods lesen, Karte zeichnen ...). Meist dauert es etwa 5 Minuten und braucht etwa 7 GB Speicher, mit vielen Karten-Mods mehr; beim ersten Mal lädt es auch den Kartenbauer (etwa 40 MB). <b>Abbrechen</b> stoppt es.</li>
<li>Wenn es fertig ist, steht dort <i>Karte auf diesem PC gebaut</i>, mit der Zahl der Städte. Öffne das Spiel und die App: Mit <b>Karten-Mods</b> auf <b>Automatisch</b> (der Puzzle-Knopf) nimmt die App diese Karte von selbst.</li>
</ol>
<h3>Wo du sie siehst</h3>
<ul>
<li>Auf diesem PC und auf jedem Handy oder Tablet in deinem WLAN im Modus fürs gleiche WLAN (siehe <a href="#start">Erste Schritte</a>).</li>
<li>Ein Handy, das von woanders mit dem Pairing-Code verbunden ist, behält die Karte von unseren Servern.</li>
<li>Sie gilt, solange dieselben Mods aktiv sind. Änderst du deine Karten-Mods, bietet Einrichtung & Status an, sie neu zu bauen.</li>
</ul>
<div class="tip"><p>Abgebrochen? Wenn du mittendrin das Spiel öffnest, stoppt das Bauen: Schließ das Spiel und klick noch einmal auf <b>Meine Karte bauen</b>. Reicht der Speicher nicht, schließ andere Programme oder nimm ein Profil mit weniger Karten-Mods. Für alles andere bringt <b>Problem melden</b> im Menü der Taskleiste das Ende des Logs vom Kartenbauer mit.</p></div>`,
    overlay: `
<p>Ein kleines Feld, das der Client über das Spiel legt: das Wichtigste, ohne den Blick von der Straße zu nehmen. Nur unter Windows, mit dem Spiel im Fenster oder im randlosen Vollbild.</p>
<ul>
<li><b>Tempo und Tempolimit</b>, direkt aus dem Spiel. Das Limit blinkt, wenn du zu schnell bist.</li>
<li><b>Nächste Abbiegung und nächste Stadt</b>, <b>Restweg</b> und <b>Ankunft</b> in Echtzeit. Das kommt vom Armaturenbrett, lass es also mit einer Route offen (Handy, Tablet oder dieser PC). Ohne es kommt der Restweg vom Navi des Spiels. An Kreuzungen mit mehreren Spuren erscheinen unter der Abbiegung die Spurpfeile, die für deine Abbiegung in Blau. Darunter die nächste Ampel und der nächste Bahnübergang, wenn sie nah sind, mit der Entfernung.</li>
<li><b>Ankunft auf der Spieluhr</b>, zum Vergleich mit der Lieferfrist. Das geht auch ohne Armaturenbrett.</li>
<li><b>Tank- und Ruhepausen</b>: ein Balken von deiner Position bis zum Ziel. Ein oranger Streifen zeigt, wo du tanken solltest, bevor der Tank leer ist, ein violetter, wo du zum Schlafen anhalten solltest. Ohne Streifen kommst du ohne Halt an.</li>
<li><b>Nächste Stopps</b>: wie weit die nächste Tankstelle und der nächste Rastplatz auf der Straße entfernt sind, mit oder ohne Route. So siehst du es, ohne etwas zu drücken (praktisch beim Streamen mit Moonlight oder mit nur einem Bildschirm). Der Rastplatz erscheint nur mit aktivierter Müdigkeit. Das kommt vom Dashboard, lass es also offen (auf dem Handy, einem Tablet oder diesem PC).</li>
</ul>
<h3>Einschalten</h3>
<p>In <b>Einrichtung &amp; Status</b>, Abschnitt <b>Overlay im Spiel</b>, oder im Menü des Tray-Symbols. Im Spiel blendest du es mit <b>Strg+Umschalt+O</b> ein und aus (zum Ändern in diesem Abschnitt auf das Kürzel klicken und eine andere Taste drücken: eine F-Taste geht allein, und F8 und F9 tun im Spiel nichts; Buchstaben und Zahlen brauchen Strg, Alt oder Umschalt).</p>
<p>Im selben Abschnitt wählst du die <b>Position</b> (eine Ecke, oder <b>Verschieben</b>, um es mit der Maus irgendwohin zu ziehen, auch auf einen anderen Monitor, dann <b>Fertig</b>), die <b>Größe</b>, die <b>Deckkraft</b> und <b>was es zeigt</b>: nächste Abbiegung, Tempo und Limit, Tempomat, Gang, Himmelsrichtung (N, NO...), Straßennummer, Restweg, die beiden Ankunftszeiten sowie Tank- und Ruhepausen. Die Straßennummer kommt vom Armaturenbrett und nur in ATS (die Schilder in ETS2 haben keine). Im Modus <b>Verschieben</b> änderst du die Größe auch an der Ecke unten rechts oder mit dem Mausrad. Die Texte folgen der Sprache des Armaturenbretts.</p>
<div class="tip"><p>Es nimmt dem Spiel nie den Fokus, und Klicks gehen hindurch. Es verschwindet, wenn du das Spiel verlässt oder pausierst. Mit eingeschalteter Sprachansage in den Einstellungen des Armaturenbretts sagt das Armaturenbrett die Abbiegungen auch an, solange das Overlay an ist.</p></div>
<div class="tip"><p>Du streamst? Unter <a href="/overlay/">trucksim-dash.com/overlay</a> erstellst du ein kostenloses Overlay für OBS mit derselben Auswahl: Tempo und Limit, nächste Abbiegung, Restweg und Ankunftszeiten. Die Abbiegung kommt auch hier vom Dashboard.</p></div>`,
    account: `
<p>Ein Konto speichert deinen Fahrtverlauf: jeden Auftrag, den du fährst, mit seiner Route auf einer Karte. Es ist optional und kostenlos, und alles andere in Truck Dash funktioniert auch ohne.</p>
<ol>
<li>Melde dich auf <a href="/account/">trucksim-dash.com/account</a> mit Discord, Google oder einer E-Mail und einem Passwort an. Bei E-Mail schicken wir dir einen 6-stelligen Code zur Bestätigung.</li>
<li>Öffne im Client <b>Einrichtung &amp; Status</b> und klicke auf <b>Konto verknüpfen</b>. Im Browser öffnet sich eine Seite: bestätigen, und der Client ist verknüpft.</li>
</ol>
<p>Ab dann wird jeder Auftrag beim Abliefern oder Stornieren gespeichert: die Route nach Geschwindigkeit eingefärbt, die Strecke (die des Spiels und die gemessene), Lohn, Kraftstoff, Maut, Bußgelder, Schaden, Fahrzeit und Schlafstunden, pünktlich oder verspätet, und die Länder oder Staaten, durch die du gefahren bist. In deinem Konto findest du das Fahrtenbuch (mit CSV-Export), Statistiken pro Spiel, Rekorde und Erfolge. <b>Mein Konto</b> im Tray-Menü bringt dich dorthin.</p>
<p>Die Seite <b>Karte</b> zeichnet jede gefahrene Fahrt auf die Karte des Spiels, nach Spiel und Jahr. Im Dezember und Januar zeigt dein Konto außerdem <b>dein Jahr</b>: Kilometer, Tage auf der Straße, Lieferungen, deine Karte, Favoriten, Rekorde und Erfolge, mit einem Bild zum Teilen.</p>
<h3>Gut zu wissen</h3>
<ul>
<li>Gespeichert wird erst, wenn du den Client verknüpfst. Dein Profil ist privat, außer du machst es in den <b>Einstellungen</b> öffentlich.</li>
<li>Jede Fahrt hat ihre eigene Seite mit eigener Adresse: Klicke auf die Städte einer Fahrt, um sie zu öffnen. Sie zeigt die Route auf der Karte des Spiels, die Geschwindigkeit unterwegs, Zeiten, Geld und Lkw und aktualisiert sich von selbst, solange die Fahrt läuft. Zum Teilen setze dort das Häkchen bei <b>Jeder mit dem Link kann diese Fahrt sehen</b>; bis dahin funktioniert der Link nur für dich und die Follower, die du angenommen hast.</li>
<li>Unter <b>Folge ich</b> kannst du anderen Fahrern über ihren Benutzernamen folgen. Sie müssen zustimmen, und wen du annimmst, sieht deine Fahrten mit Route, wo du gerade fährst und deine Erfolge, auch wenn dein Profil privat ist. Deine Notizen bleiben deine.</li>
<li>Lieferst du einen Auftrag bei geschlossenem Truck Dash ab, sehen wir die Lieferung nicht und die Fahrt gilt als <b>unvollständig</b>. Du kannst sie als storniert markieren, aber eine Lieferung kann nur das Spiel melden.</li>
<li>Eine Weile kein Internet? Nichts geht verloren: Der Client behält die Fahrt und schickt sie, sobald du wieder online bist.</li>
<li>Aufträge mit einem Geld-Mod werden markiert und nicht zu deinen Geldsummen gezählt.</li>
<li>In den <b>Einstellungen</b> kannst du alle deine Daten herunterladen oder dein Konto löschen.</li>
</ul>`,
    vtc: `
<p>Eine virtuelle Spedition (VTC) ist eine Gruppe von Fahrern, die unter demselben Namen fahren. Bei Truck Dash zählen deine Lieferungen von selbst für deine Firma: kein Fahrtenbuch zum Ausfüllen, keine Screenshots. Dafür brauchst du ein <a href="#account">Konto</a> mit verbundenem Client, und es ist kostenlos.</p>
<ol>
<li>Öffne <a href="/vtc/">trucksim-dash.com/vtc</a> oder <b>VTC</b> in deinem Konto, um die Firmen zu sehen. Bewirb dich auf der Seite einer Firma oder tritt mit einem Einladungslink bei. Du kannst auch deine eigene gründen.</li>
<li>Ab dann zählt jeder Auftrag, den du mit dem Client ablieferst, für die Firma: Strecke, Lohn, Stunden und die Route.</li>
</ol>
<h3>Für die Firma oder privat</h3>
<p>Jeder Auftrag zählt für die Firma oder ist privat. Das wählst du auf der Firmenseite (<b>Meine Fahrten zählen für</b>) und ab Client 1.5.50 auch im Tray-Menü, in <b>Einrichtung &amp; Status</b> und auf der Fahrtkarte des Dashboards. Du kannst es bis zur Ablieferung ändern. Von deinen privaten Fahrten sieht die Firma nichts, nicht einmal, dass du fährst.</p>
<h3>Die Firmenseite</h3>
<ul>
<li><b>Übersicht</b>: wer unterwegs ist, die letzten Ereignisse, die Monatsrangliste und die Erfolge.</li>
<li><b>Mitglieder</b>, <b>Rangliste</b> und <b>Statistiken</b>: Strecke, Lieferungen, Stunden, Pünktlichkeit, Sorgfalt, Tonnen und Verbrauch (nur Lkw), nach Woche, Monat oder Jahr. Auto- und Busaufträge zählen auch als Lieferungen.</li>
<li><b>Fahrten</b>: jede Lieferung für die Firma, mit Route und ob sie real oder race gefahren wurde. Ungewöhnliche (viel mehr km als geplant, ein Tempo, das kein Lkw erreicht) kommen in eine Prüfliste, und die Firma entscheidet.</li>
<li><b>Karte</b>: alles, was die Firma geliefert hat, eine Farbe pro Fahrer.</li>
<li><b>Live</b>: wer gerade für die Firma fährt, mit seiner Fahrt. Die Firma wählt, ob diese Karte öffentlich ist, ohne oder mit Namen, und jeder Fahrer kann die öffentliche in den <b>Einstellungen</b> verlassen. Fahrer erscheinen mit Client 1.5.50.</li>
</ul>
<h3>Events</h3>
<p>Im Tab <b>Events</b> der Firmenseite stehen die Konvois und Treffen, die die Firma plant: wann, wo ihr euch trefft und wohin es geht, auf TruckersMP oder im Einzelspieler. Antworte mit <b>Dabei</b>, <b>Vielleicht</b> oder <b>Kann nicht</b>, und mit <b>Zum Kalender hinzufügen</b> erscheinen sie in deiner Kalender-App.</p>
<ul>
<li>Die Teilnahme zählt über den Auftrag: ein Auftrag für die Firma von der Stadt des Treffpunkts zur Zielstadt, angenommen zwischen 60 Minuten vor und 90 Minuten nach dem Start. Lieferst du ihn ab, zählt er als abgeliefert. Sonst ist nichts zu tun.</li>
<li>Jedes Event hat einen Truck-Dash-Konvoi: <b>Konvoi öffnen</b> öffnet die Karte mit seinem Code, und wer zuerst beitritt, startet ihn.</li>
<li>Ab Client 1.5.51 zeigt das Dashboard das nächste Event auf der Karte <b>Firmen-Event</b>, von 24 Stunden vorher bis zum Ende: einen Countdown, <b>Zum Treffpunkt</b> (legt die Route zur Firma am Treffpunkt) und <b>Konvoi öffnen</b>. Zählen deine Aufträge als privat, sagt es dir die Karte, denn der Event-Auftrag zählt nur für die Firma. Windows erinnert dich 30 Minuten vorher. Events, auf die du mit <b>Kann nicht</b> geantwortet hast, erscheinen nicht.</li>
</ul>
<h3>Gut zu wissen</h3>
<ul>
<li>Wenn du einer Firma beitrittst, ist dein Profil öffentlich, solange du Mitglied bist. Wenn du austrittst, ist es wieder so wie vorher.</li>
<li>Inhaber und Manager legen Rollen mit Rechten, Ränge nach Strecke, Einladungen und die Discord-Kanäle der Firma fest und können ein Rekrutierungsbild mit QR-Code teilen.</li>
<li>Es ist eine Beta: Manches kann sich ändern. Sag uns auf unserem <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>, was du denkst.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Ein Knopf wird <b>blau</b>, wenn das im Lkw an ist (Motor läuft, Licht an, Anhänger angekuppelt, Tempomat gesetzt), so dient die Reihe auch als Statusanzeige.</p>
<h3>Deine Tasten</h3>
<p>Es gibt keine Tasten einzurichten: Die Knöpfe erreichen das Spiel direkt, auch wenn für die Aktion keine Taste belegt ist. <b>Tasten belegen</b> in den Einstellungen ist nur für den Fall, dass das nicht geht (ein Client vor 1.5.47 oder ein noch nicht aktualisiertes Plugin): Dann gehen sie als Tastendruck, mit den Tasten, die du im Spiel hast.</p>
<h3>Eigene Knöpfe</h3>
<p><b>Button hinzufügen</b> legt bis zu 3 eigene an: Gib eine Beschriftung ein und drücke die Taste (Kombinationen mit Strg, Umschalt und Alt gehen, ebenso F1 bis F24 und der Ziffernblock). Belege dann dieselbe Taste in der Steuerung des Spiels mit was du willst: Differenzialsperre, Retarder, Hupe, das Radio.</p>
<div class="tip"><p>Auf dem Handy im Hochformat ist das Tastenfeld eine weitere Seite des Infopanels: einfach hinwischen. Der Client muss laufen und das Spiel offen sein; in der Demo tun die Knöpfe nichts.</p></div>`,
  },
  ic: {
    recenterBtn: ['Zentrieren', 'Zurück zu deinem Lkw und zu deinem Navi-Zoom.'],
    fullscreenBtn: ['Vollbild', 'Blendet die obere Leiste und die Leisten des Handys aus.'],
    navToggleBtn: ['Navigationsmodus', 'Die Karte dreht sich mit und zeigt Anweisungen.'],
    tilt3dBtn: ['3D-Ansicht', 'Geneigte Ansicht, im Navigationsmodus.'],
    waypointBtn: ['Wegpunkt', 'Antippen, dann auf die Karte tippen. Bis zu 9.'],
    pipBtn: ["Schwebendes Fenster", "Chrome und Edge am PC: ein kleines Fenster mit nächster Abbiegung, Tempo und Ankunft, das über dem Spiel bleibt (randloses Vollbild)."],
    commandsToggleBtn: ['Lkw-Tastenfeld', 'Lkw-Befehle: Licht, Motor, Warnblinker und mehr.'],
    convoyMsgBtn: ['Konvoi-Nachricht', 'Kurznachrichten, solange du in einem Konvoi bist.'],
    panelToggleBtn: ['Infopanel', 'Ein- oder ausblenden; ausgeblendet übernimmt das Mini-HUD.'],
    poiBtn: ['In der Nähe suchen', 'Tankstellen, Rastplätze, Werkstätten, Firmen und mehr.'],
    dashBtn: ['Armaturenbrett', 'Instrumente im Vollbild.'],
    settingsBtn: ['Einstellungen', 'Alles aus der Liste oben.'],
    helpBtn: ['Kurze Tour', 'Zeigt die geführte Tour noch einmal.'],
    unitToggle: ['Einheiten', 'Kilometer oder Meilen.'],
    langSelect: ['Sprache', 'Acht Sprachen.'],
    modsBtn: ['Karten-Mods', 'Im Spiel erkannt oder von Hand gewählt.'],
    convoyBtn: ['Konvoi', 'Mit Freunden fahren.'],
    discordBtn: ['Discord', 'Die Community: Hilfe, Ideen und #jobs.'],
  },
  cmd: {
    cmdHazards: 'Warnblinker', cmdBeacon: 'Rundumleuchte', cmdHandbrake: 'Handbremse', cmdEngine: 'Motor',
    cmdTrailer: 'Anhänger', cmdCamera: 'Kamera', cmdCruise: 'Tempomat', cmdLights: 'Licht',
    cmdHighBeam: 'Fernlicht', cmdInfotainment: 'Infotainment', cmdLiftAxle: 'Liftachse', cmdWipers: 'Scheibenwischer',
    add: 'Button hinzufügen',
  },
};

GUIDE_TEXT.fr = {
  title: "Guide d'utilisation",
  lead: "Tout ce que fait Truck Dash, écran par écran. Truck Dash est un GPS et un tableau de bord gratuits pour Euro Truck Simulator 2 et American Truck Simulator, sur ton téléphone, une tablette ou un second écran. Aucun compte nécessaire.",
  openApp: "Ouvrir l'appli",
  demo: 'Essayer la démo',
  toc: 'Sommaire',
  backTop: 'Haut de page',
  privacy: 'Confidentialité',
  support: 'Soutenir',
  h: {
    start: 'Pour commencer',
    status: "L'indicateur d'état",
    gps: 'Le GPS',
    panel: "Le panneau d'infos",
    dash: 'Le tableau de bord',
    buttons: 'La boîte à boutons',
    settings: 'Paramètres et barre du haut',
    devices: 'Plusieurs appareils à la fois',
    convoy: 'Convoi (bêta)',
    client: 'Le client sur ton PC',
    mapbuild: 'Construire ma carte : les mods de carte qu\'on n\'a pas',
    overlay: "L'overlay en jeu",
    account: 'Votre compte (facultatif)',
    vtc: 'Entreprises virtuelles (bêta)',
  },
  legend: { gps: 'Boutons de la carte', settings: 'Barre du haut' },
  cap: {
    map: "En paysage : la carte avec l'itinéraire, le panneau d'infos et la boîte à boutons.",
    phone: 'Le mode navigation sur un téléphone.',
    dash: 'Le tableau de bord en plein écran.',
    overlay: "L'overlay sur ETS2 : prochain virage, vitesse et limite, distance restante, et arrivée en temps réel et à l'horloge du jeu.",
    mapbuild: 'Tes mods de carte, dans Configuration et état.',
  },
  b: {
    start: `
<ol>
<li>Télécharge le client sur <a href="/">trucksim-dash.com</a> et lance <code>TruckDash.exe</code> sur le PC où tu joues. Il se loge dans la zone de notification, à côté de l'horloge.</li>
<li>Clic droit sur l'icône, ouvre <b>Configuration et état</b> et clique sur <b>Installer le plugin</b> pour ton jeu. Si le jeu était ouvert, redémarre-le.</li>
<li>Sur ton téléphone, ouvre <a href="/app/">trucksim-dash.com/app</a> et tape le <b>code d'appairage</b> affiché par le client. Le téléphone n'a pas besoin d'être sur le même Wi-Fi.</li>
</ol>
<p>Le code expire au bout de 10 minutes s'il n'est pas utilisé. Une fois connecté, la session dure jusqu'à ce que tu quittes le client.</p>
<h3>Même Wi-Fi : latence minimale</h3>
<p>Configuration et état a une section pour le même Wi-Fi, avec une adresse locale et un QR code. Si elle indique que c'est désactivé (c'est le cas après une nouvelle installation), clique <b>Activer</b> : Windows demande alors une fois l'autorisation dans le pare-feu. Scanne le QR code avec le téléphone et c'est parti : pas de code d'appairage, et ça continue de marcher même si internet coupe. <b>Désactiver</b>, au même endroit, le referme.</p>
<div class="tip"><p>Dans le navigateur du téléphone, utilise <b>Ajouter à l'écran d'accueil</b> : Truck Dash s'ouvre alors en plein écran, comme une appli.</p></div>
<p>Pas de jeu sous la main ? La <a href="/app/?demo=1">démo</a> joue un trajet sur la vraie carte d'ATS.</p>`,
    status: `
<p>L'indicateur en haut à gauche de l'appli te dit où tu en es à chaque étape :</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>Client non lancé</b> : lance TruckDash.exe sur ton PC, ou regarde son icône dans la zone de notification.</span></li>
<li><span class="dot"></span><span><b>En attente du jeu</b> : le client est connecté ; ouvre ETS2 ou ATS.</span></li>
<li><span class="dot bad"></span><span><b>Plugin non installé</b> : le jeu tourne mais n'envoie rien. Configuration et état, Installer le plugin, puis redémarre le jeu.</span></li>
<li><span class="dot"></span><span><b>Dans le menu</b> : monte dans le camion et les données arrivent.</span></li>
<li><span class="dot ok"></span><span><b>En direct</b> : tout va bien. Il affiche <b>En pause</b> quand le jeu est en pause.</span></li>
<li><span class="dot bad"></span><span><b>Code invalide ou expiré</b> : prends-en un nouveau depuis l'icône, <b>Afficher le code d'appairage</b>.</span></li>
</ul>`,
    gps: `
<p>L'itinéraire vers la destination de ta livraison se trace <b>tout seul</b> dès que tu prends un contrat : contrats rapides et marché du fret, y compris les livraisons de voitures de Road Trip: Ford (client 1.5.21 ou plus récent). Il suit ta préférence dans les Paramètres : le plus rapide, comme le GPS du jeu, ou le plus court.</p>
<p>Si le contrat commence dans une autre entreprise, il t'y conduit d'abord pour prendre la cargaison ou la remorque, et l'itinéraire vers la livraison commence une fois chargé ou attelé.</p>
<p>Le <b>résumé de l'itinéraire</b>, en bas de la carte, affiche la distance et le temps restants et l'heure d'arrivée, avec une barre de progression, ainsi que la distance et l'heure d'arrivée à ton prochain arrêt si tu en as ajouté un. La flèche le réduit à une fine barre de progression (touche-la pour le rouvrir), et le bouton à l'itinéraire barré efface l'itinéraire de la carte. Le bouton aux flèches qui se séparent montre d'autres itinéraires depuis ta position, chacun de sa couleur sur la carte avec sa durée. Touche-en un, dans la liste ou sur la carte, pour le suivre jusqu'au changement de destination.</p>
<h3>Mode navigation</h3>
<p>La carte tourne avec ton cap et affiche les indications en haut, par exemple <i>Serrez à droite sur I-15 vers Provo</i>. Tu choisis dans les Paramètres à quelle distance elle te suit, ou tu la laisses zoomer toute seule : plus loin à vive allure, plus près en ville. Tu peux toujours zoomer avec deux doigts ; le bouton recentrer te ramène.</p>
<p>Aux carrefours à plusieurs voies, elle montre aussi <b>quelles voies prendre</b> : une case par voie, avec ses flèches, et en bleu celles qui mènent à ton virage. Si l'itinéraire prend un <b>ferry ou un train</b>, il dit lequel, avec le nom du port d'arrivée.</p>
<p>Sous l'indication, elle montre aussi le <b>prochain feu</b> et le <b>prochain passage à niveau</b> quand ils sont proches, avec la distance (<i>Feu dans 200 m</i>) ; l'overlay en jeu et celui pour OBS aussi. Ils viennent des carrefours de la carte : un mod qui refait un carrefour peut en oublier. Vous pouvez les désactiver dans les Paramètres.</p>
<p>Avec <b>Suivre le GPS du jeu</b> activé dans Setup, l'itinéraire va là où va le GPS du jeu. Truck Dash le lit dans ta dernière sauvegarde : si tu changes le GPS, sauvegarde avec <b>F5</b>. La carte te le rappelle quand il le faut. Avec une mission, les étapes que tu ajoutes dans le GPS du jeu (une station-service sur le chemin) deviennent des arrêts de ton itinéraire, avec une épingle bleue : sauvegarde avec <b>F5</b> après les avoir ajoutées.</p>
<h3>Points de passage</h3>
<p>Touche le drapeau puis un endroit de la carte, jusqu'à 9 arrêts. L'appli demande si tu as aussi placé ce point dans le GPS du jeu :</p>
<ul>
<li><b>Oui</b> : l'ETA du jeu compte déjà le détour, l'appli dessine seulement l'itinéraire qui y passe.</li>
<li><b>Non</b> : l'appli calcule sa propre distance et son propre temps via ce point, affichés comme <i>via point de passage</i> sous les ETA.</li>
</ul>
<h3>Chercher à proximité</h3>
<p>La loupe trouve les stations-service, aires de repos, ateliers, garages, concessionnaires et stations de pesage autour de toi, ou n'importe quelle entreprise ou ville. Touche un résultat et l'itinéraire y passe. <b>Station-service la plus proche</b> tient en un seul geste. Dans ATS, <b>Atlas</b> liste les panneaux touristiques et points d’intérêt de Road Trip, aussi visibles sur la carte.</p>
<h3>Aussi sur la carte</h3>
<ul>
<li>La <b>ligne bleue</b> derrière le camion montre là où tu es passé.</li>
<li>Avec <b>Partager ma position</b> activé, tu vois les autres conducteurs Truck Dash sur ta carte et tu apparais de façon anonyme sur la <a href="/live/">carte en direct</a> publique, avec ton itinéraire, sauf si tu décoches <b>Afficher aussi mon itinéraire sur la carte en direct</b>. Ça se désactive dans les Paramètres.</li>
<li>Les <b>mods de carte</b> ont leur propre carte : ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia et TruckersMP. L'appli les détecte depuis le jeu, ou tu en choisis un avec le bouton puzzle. Pas dans la liste ? Voir <a href="#mapbuild">Construire ma carte</a>.</li>
<li><b>DLC</b> (dans les Paramètres) : décochez les DLC de carte que vous n’avez pas et les itinéraires évitent leurs routes. S’il n’y a pas d’autre chemin, l’itinéraire les emprunte quand même et le signale. Avec le client 1.5.28 ou plus récent, ils sont lus automatiquement depuis votre jeu.</li>
</ul>
<p>Chaque bouton de la carte peut être déplacé et redimensionné : appui long sur téléphone, ou <b>Déplacer les boutons</b> dans les Paramètres.</p>`,
    panel: `
<p>À côté de la carte en paysage, en dessous sur un téléphone tenu droit (fais glisser sur le côté pour les autres pages).</p>
<h3>Onglet Données</h3>
<ul>
<li>Vitesse, limitation, numéro de route et vitesse du régulateur.</li>
<li>Carburant, autonomie et consommation moyenne, mesurée sur ta propre conduite dès que tu as fait 15 km (avant, le chiffre du jeu).</li>
<li><b>Trajet</b> : départ et arrivée, cargaison, ETA en temps de jeu, <b>ETA réelle</b> en vraies minutes, prochaine ville, heure du jeu, échéance du contrat, prochaine pause avec ta fatigue et paie. La paie peut aussi s'afficher dans ta devise.</li>
<li><b>Camion</b> : modèle, compteur kilométrique, usure de chaque pièce et alertes comme pression d'air basse, eau ou huile trop chaudes et batterie faible.</li>
<li><b>Session</b> : péages, amendes et trajets en ferry ou en train, avec un bouton Réinitialiser.</li>
</ul>
<h3>Onglet Cadrans</h3>
<p>Compteur de vitesse, compte-tours avec le rapport engagé, jauge de carburant, compteur kilométrique et autonomie.</p>
<h3>Mini-HUD</h3>
<p>Masque le panneau avec le bouton à trois traits et la carte prend tout l'écran ; ta vitesse et la limitation restent dans un coin. Dans les Paramètres tu choisis ce que le mini-HUD affiche en plus : carburant, autonomie, ETA, distance restante, prochaine pause avec la fatigue, régulateur, indications du GPS et le jour et l'heure du jeu.</p>`,
    dash: `
<p>Le bouton compteur de la barre du haut ouvre un tableau de bord en plein écran :</p>
<ul>
<li>Une barre d'itinéraire qui indique où tu devras te reposer.</li>
<li>En avance ou en retard sur l'échéance, et la paie au km.</li>
<li>Si ton carburant suffit jusqu'à destination, et l'AdBlue.</li>
<li>Les dégâts de chaque pièce du camion et de la remorque, et ceux de la cargaison.</li>
<li>Températures d'huile, d'eau et de freins, pression d'air et d'huile, tension de la batterie.</li>
<li>Voyants : phares, clignotants, feux de détresse, gyrophare, essuie-glaces, frein moteur, ralentisseur, blocage du différentiel, frein à main, essieu relevable et remorque.</li>
<li>Totaux de la session : distance parcourue, temps au volant, vitesse moyenne et maximale, carburant consommé et revenu net.</li>
</ul>
<p>S, M et L changent la taille ; la croix revient à la carte.</p>
<h3>Styles</h3>
<p>Le menu du haut choisit l'apparence : <b>Moderne</b> (cartes), <b>Classique</b> (18 cadrans à aiguille) et trois à la manière des cabines du jeu : <b>Européen</b> (deux grands cadrans avec l'écran au milieu), <b>Numérique</b> (un seul grand écran) et <b>Américain</b> (cadrans blancs à cerclage chromé). Ils occupent tout l'écran en paysage et en portrait, et sur une bande 32:9 (comme 2560×720) le trajet et le camion ont chacun un panneau sur le côté.</p>
<h3>Sur la carte</h3>
<p>Dans Paramètres, <b>Tableau de bord sur la carte</b> place le tableau Européen, Numérique ou Américain dans la vue GPS :</p>
<ul>
<li><b>La carte au milieu du tableau de bord</b> : la carte prend la place de l'écran central. <b>Carte</b> et <b>Écran</b>, en haut, passent de l'un à l'autre ; faites glisser l'écran sur le côté pour revenir à la carte.</li>
<li><b>La carte à gauche du tableau de bord</b> et <b>à droite</b> : la carte occupe toute la hauteur d'un côté du tableau, comme le grand écran de certains camions. <b>Carte</b> et <b>Écran</b> fonctionnent de la même façon.</li>
</ul>
<h3>Sur un second écran</h3>
<p>Ouvre <a href="/dash/">trucksim-dash.com/dash</a> sur un autre appareil (tablette, vieux téléphone, second écran) et tape le même code d'appairage. Le GPS et le tableau de bord peuvent tourner en même temps. Les Paramètres ont un bouton <b>Copier le lien du tableau de bord</b>.</p>`,
    buttons: `
<p>Le bouton manette sur la carte ouvre une rangée de commandes du camion. Touche-en une et le client sur ton PC le fait dans le jeu à ta place.</p>`,
    settings: `
<p>L'engrenage ouvre les Paramètres :</p>
<ul>
<li><b>Unités</b> (km ou miles) et <b>langue</b> : English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Mini-HUD</b> : quoi afficher quand le panneau d'infos est masqué.</li>
<li><b>Autres conducteurs à proximité</b> : partager ta position, ou masquer les marqueurs des autres. Quand tu joues sur TruckersMP, les joueurs autour de toi apparaissent sur la carte avec leur nom et leur direction (tu peux aussi les masquer).</li>
<li><b>Boutons de la carte</b> : style sombre assorti à la carte, les estomper pendant la conduite (ils reviennent au toucher), et <b>Déplacer les boutons</b> : fais glisser n'importe quel bouton ou panneau, et son coin pour le redimensionner, avec une grille et un Réinitialiser.</li>
<li><b>Vrai fond de carte</b> : côtes, lacs, rivières, zones bâties et frontières sous les routes (environ 1 Mo de plus). Les frontières sont les vraies et s'effacent quand on zoome : de près, une ville sur une frontière peut se trouver un peu du mauvais côté.</li>
<li><b>Mode léger</b> pour les vieux téléphones et tablettes : rendu allégé et, si besoin, sans calcul d'itinéraire pour économiser le plus de mémoire.</li>
<li><b>Préférence d'itinéraire</b> : le plus rapide ou le plus court.</li>
<li><b>Alerte de repos</b> : combien de temps avant la pause obligatoire (en temps de jeu) arrivent la voix et le raccourci vers l'aire de repos la plus proche, de 1 à 3 heures.</li>
<li><b>Paie dans ta devise</b>, à côté des € ou $ du jeu.</li>
<li><b>Couleur de l'itinéraire</b> : rouge, bleu ou vert.</li>
<li><b>Zoom de la carte en mode navigation</b> : fixe, ou automatique selon ta vitesse.</li>
<li><b>Guidage vocal</b> : en mode navigation, annonce chaque virage à l’avance puis au virage, ainsi que l’arrivée, sans noms de routes. Aux ronds-points, il indique quelle sortie prendre, et il annonce aussi quand prendre un ferry ou un train.</li>
<li><b>Réassigner les touches</b> de la boîte à boutons.</li>
<li><b>Tableau de bord sur un autre appareil</b> : copier son lien.</li>
<li><b>Historique des trajets</b> : tes livraisons, enregistrées uniquement sur cet appareil.</li>
<li><b>Signaler un problème</b>, la feuille de route et le journal des versions.</li>
</ul>
<p>Sur un téléphone étroit, certains boutons de la barre du haut passent dans les Paramètres.</p>
<div class="tip"><p>Chaque livraison est aussi publiée dans le salon <b>#jobs</b> de notre <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> : trajet, camion, cargaison, distance et paie, sans nom ni compte.</p></div>`,
    devices: `
<p>Ouvre Truck Dash sur autant d'appareils que tu veux avec le même <b>code d'appairage</b> : le téléphone dans la cabine, une tablette comme boîte à boutons, le PC à côté du jeu. Ils partagent un seul trajet :</p>
<ul>
<li><b>Points de passage</b> : ceux que tu ajoutes, retires ou atteins sur un appareil apparaissent sur les autres en une seconde. Les arrêts carburant et repos aussi.</li>
<li><b>Réglages d'itinéraire</b> : <b>Le plus rapide</b> ou <b>Distance la plus courte</b> et tes DLC de carte s'appliquent à tous les appareils à la fois, donc ils calculent tous le même itinéraire.</li>
<li><b>La voix sur un seul appareil</b> : coche <b>Annoncer les indications</b> (Paramètres, Guidage vocal) sur l'appareil que tu veux entendre. Les autres se taisent et indiquent où est la voix, avec un bouton <b>Annoncer ici</b> pour la récupérer. Si tu la coupes, chaque appareil où elle est activée reparle.</li>
</ul>
<div class="tip"><p>Les tableaux ouverts avec l'adresse du même Wi-Fi partagent tout cela à partir du client 1.5.35. Avec un client plus ancien, utilise le code d'appairage sur tous les appareils.</p></div>`,
    convoy: `
<p>Roule avec tes amis et voyez-vous sur la carte. Chacun utilise son propre jeu et son client : pas besoin d'être dans la même session multijoueur.</p>
<ul>
<li>Ouvre le bouton convoi dans la barre du haut, choisis un pseudo et <b>Créer un convoi</b>, ou tape le code à 6 caractères d'un ami et <b>Rejoindre</b>. <b>Copier le lien</b> pour le coller sur Discord.</li>
<li>Les membres apparaissent sur la carte et dans une rangée de cartes : leur distance, leur trajet et leur paie s'ils choisissent de la partager.</li>
<li><b>Suivre le chef</b>, et <b>Voir l'itinéraire</b> pour savoir où va chacun.</li>
<li><b>Messages rapides</b> depuis la carte : Tout va bien, Arrêt à la prochaine aire, Besoin de carburant, Je prends du retard, Attendez-moi, C'est parti.</li>
<li>Les amis sans le jeu peuvent ouvrir le lien et regarder.</li>
<li>Si tu veux, un résumé est publié sur le Discord de Truck Dash à la fin du convoi. Rien n'est gardé ensuite.</li>
</ul>
<p>Le convoi a besoin de la connexion par internet (trucksim-dash.com/app avec ton code), pas de l'adresse du même Wi-Fi.</p>`,
    client: `
<p>Clic droit sur l'icône de la zone de notification, à côté de l'horloge :</p>
<ul>
<li><b>Configuration et état</b> : le code d'appairage, le mode même Wi-Fi (<b>Activer</b>, puis son adresse et son QR code), le plugin de chaque jeu (les installations Steam sont trouvées toutes seules ; <b>Ajouter le dossier du jeu</b> pour les autres) et les options.</li>
<li><b>Options</b> : lancer avec Windows (ouvre le tableau de bord au démarrage du jeu), afficher ton trajet sur ton profil Discord, fermer Truck Dash quand le jeu se ferme, et ouvrir le tableau de bord dans le navigateur au démarrage. Tu y choisis aussi la langue du client (sinon elle suit celle de Windows).</li>
<li><b>Afficher le code d'appairage</b>, et <b>Déconnecter</b>, qui te donne un nouveau code.</li>
<li><b>Rechercher des mises à jour</b>. Le client et l'appli te préviennent aussi quand une nouvelle version sort.</li>
<li><b>Voir le fichier journal</b> et <b>Signaler un problème</b>.</li>
</ul>
<div class="tip"><p>Quelque chose ne marche pas ? Demande sur notre <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> en joignant le fichier journal : la plupart des problèmes se règlent en quelques messages.</p></div>`,
    mapbuild: `
<p>Pour un mod de carte qui n'est pas sur nos serveurs (un qu'on n'a pas, une version plus récente que la nôtre ou une combinaison qu'on ne publie pas), le client peut construire la carte sur ton PC, à partir de ton jeu et de tes mods actifs. L'appli calcule ensuite tes itinéraires et te guide dessus comme sur n'importe quelle autre carte.</p>
<h3>Étape par étape</h3>
<ol>
<li>Joue une fois avec les mods que tu veux : Truck Dash lit dans le journal du jeu lesquels sont actifs, donc il construit ceux de ta dernière partie. Ensuite <b>ferme le jeu</b> : construire la carte demande la mémoire qu'utilise le jeu.</li>
<li>Clic droit sur l'icône de la zone de notification, à côté de l'horloge, puis ouvre <b>Configuration et état</b>.</li>
<li>Dans <b>Tes mods de carte</b>, clique sur <b>Construire ma carte</b>. Si l'appli a vu ton camion, ou la destination de ta mission, hors de la carte, la section le dit déjà, et le client te prévient aussi depuis la zone de notification.</li>
<li>Patiente pendant que Configuration et état affiche chaque étape (téléchargement du constructeur de carte, lecture du jeu et de tes mods, dessin de la carte...). Ça prend en général environ 5 minutes et 7 Go de mémoire, plus avec beaucoup de mods de carte ; la première fois, il télécharge aussi le constructeur de carte (environ 40 Mo). <b>Annuler</b> l'arrête.</li>
<li>Quand c'est fini, la section indique <i>Carte construite sur ce PC</i>, avec son nombre de villes. Ouvre le jeu et l'appli : avec <b>Mods de carte</b> sur <b>Automatique</b> (le bouton puzzle), l'appli utilise cette carte toute seule.</li>
</ol>
<h3>Où tu la vois</h3>
<ul>
<li>Sur ce PC, et sur tout téléphone ou tablette de ton Wi-Fi en mode même Wi-Fi (voir <a href="#start">Pour commencer</a>).</li>
<li>Un téléphone connecté avec le code d'appairage depuis ailleurs garde la carte de nos serveurs.</li>
<li>Elle sert tant que les mêmes mods sont actifs. Si tu changes tes mods de carte, Configuration et état propose de la reconstruire.</li>
</ul>
<div class="tip"><p>Ça s'est arrêté ? Ouvrir le jeu en plein milieu arrête la construction : ferme le jeu et clique à nouveau sur <b>Construire ma carte</b>. S'il manque de mémoire, ferme d'autres programmes ou essaie un profil avec moins de mods de carte. Pour tout le reste, <b>Signaler un problème</b> dans le menu de la zone de notification joint la fin du journal du constructeur.</p></div>`,
    overlay: `
<p>Un petit cadre que le client dessine par-dessus le jeu, pour voir l'essentiel sans quitter la route des yeux. Windows uniquement, avec le jeu en fenêtre ou en plein écran sans bordure.</p>
<ul>
<li><b>Vitesse et limitation</b>, directement depuis le jeu. La limite clignote quand tu la dépasses.</li>
<li><b>Prochain virage et prochaine ville</b>, <b>distance restante</b> et <b>arrivée</b> en temps réel. Ils viennent du tableau de bord : garde-le ouvert avec un itinéraire (téléphone, tablette ou ce PC). Sans lui, la distance restante vient du GPS du jeu. Aux carrefours à plusieurs voies, les flèches de voie s'affichent sous le virage, celles de ton virage en bleu. En dessous, le prochain feu et le prochain passage à niveau quand ils sont proches, avec la distance.</li>
<li><b>Arrivée à l'horloge du jeu</b>, à comparer avec le délai de la mission. Elle marche sans le tableau de bord.</li>
<li><b>Arrêts carburant et repos</b> : une barre de ta position jusqu'à la destination. Une bande orange indique où faire le plein avant que le réservoir soit vide, une violette où t'arrêter pour dormir. Sans bande, tu arrives sans t'arrêter.</li>
<li><b>Station et aire les plus proches</b> : la distance par la route jusqu'à la station-service et l'aire de repos les plus proches, avec ou sans itinéraire, pour la voir sans rien toucher (pratique en jouant avec Moonlight ou avec un seul écran). L'aire de repos ne s'affiche qu'avec la fatigue activée. Ces données viennent du tableau de bord : laisse-le ouvert (sur ton téléphone, une tablette ou ce PC).</li>
</ul>
<h3>L'activer</h3>
<p>Dans <b>Configuration et état</b>, section <b>Overlay en jeu</b>, ou depuis le menu de l'icône. En jeu, <b>Ctrl+Maj+O</b> l'affiche et le cache (pour le changer, clique sur le raccourci dans cette section et appuie sur une autre touche : une touche F marche seule, et F8 et F9 ne font rien dans le jeu ; les lettres et les chiffres vont avec Ctrl, Alt ou Maj).</p>
<p>La même section règle sa <b>position</b> (un coin, ou <b>Déplacer</b> pour le faire glisser à la souris où tu veux, y compris sur un autre écran, puis <b>Terminé</b>), sa <b>taille</b>, son <b>opacité</b> et <b>ce qu'il affiche</b> : prochain virage, vitesse et limite, régulateur de vitesse, rapport engagé, cap (N, NE...), numéro de route, distance restante, les deux heures d'arrivée et les arrêts carburant et repos. Le numéro de route vient du tableau de bord et seulement dans ATS (les panneaux d'ETS2 ne l'indiquent pas). En mode <b>Déplacer</b>, tu peux aussi le redimensionner par le coin en bas à droite ou avec la molette. Ses textes suivent la langue du tableau de bord.</p>
<div class="tip"><p>Il ne prend jamais le focus du jeu et les clics le traversent. Il se cache quand tu quittes le jeu ou le mets en pause. Avec le guidage vocal activé dans les Réglages du tableau de bord, le tableau de bord annonce aussi les virages tant que l'overlay est actif.</p></div>
<div class="tip"><p>Tu streames ? Sur <a href="/overlay/">trucksim-dash.com/overlay</a>, tu crées un overlay gratuit pour OBS avec les mêmes choix : vitesse et limite, prochain virage, distance restante et heures d'arrivée. Le virage vient là aussi du tableau de bord.</p></div>`,
    account: `
<p>Un compte garde votre historique de conduite : chaque mission que vous faites, avec son itinéraire sur une carte. Il est facultatif et gratuit, et tout le reste de Truck Dash fonctionne pareil sans compte.</p>
<ol>
<li>Connectez-vous sur <a href="/account/">trucksim-dash.com/account</a> avec Discord, Google, ou un e-mail et un mot de passe. Avec un e-mail, nous vous envoyons un code à 6 chiffres pour le confirmer.</li>
<li>Dans le client, ouvrez <b>Configuration et état</b> et cliquez sur <b>Lier un compte</b>. Une page s'ouvre dans le navigateur : confirmez, et le client est lié.</li>
</ol>
<p>Dès lors, chaque mission est enregistrée à la livraison ou à l'annulation : l'itinéraire coloré selon la vitesse, la distance (celle du jeu et celle mesurée), la paie, le carburant, les péages, les amendes, les dégâts, le temps de conduite et les heures de sommeil, à l'heure ou en retard, et les pays ou États traversés. Votre compte contient le carnet de route (avec export CSV), des statistiques par jeu, des records et des succès. <b>Mon compte</b>, dans le menu de la zone de notification, vous y mène.</p>
<p>La page <b>Carte</b> dessine tous tes trajets sur la carte du jeu, par jeu et par année. En décembre et en janvier, ton compte montre aussi <b>ton année</b> : kilomètres, jours sur la route, livraisons, ta carte, favoris, records et succès, avec une image à partager.</p>
<h3>Bon à savoir</h3>
<ul>
<li>Rien n'est enregistré avant de lier le client. Votre profil est privé, sauf si vous le rendez public dans les <b>Paramètres</b>.</li>
<li>Chaque trajet a sa propre page, avec son adresse : cliquez sur les villes d’un trajet pour l’ouvrir. Elle montre l’itinéraire sur la carte du jeu, la vitesse tout au long, les durées, l’argent et le camion, et se met à jour toute seule tant que le trajet est en cours. Pour la partager, cochez-y <b>Toute personne ayant le lien peut voir ce trajet</b> ; d’ici là, le lien ne marche que pour vous et les abonnés que vous avez acceptés.</li>
<li>Dans <b>Abonnements</b>, vous pouvez suivre d’autres conducteurs par leur nom d’utilisateur. Il faut leur accord, et les personnes que vous acceptez voient vos trajets avec leur itinéraire, où vous êtes quand vous conduisez et vos succès, même si votre profil est privé. Vos notes restent à vous.</li>
<li>Si vous livrez une mission avec Truck Dash fermé, nous ne voyons pas la livraison et le trajet apparaît comme <b>inachevé</b>. Vous pouvez le marquer comme annulé, mais seul le jeu peut signaler une livraison.</li>
<li>Pas d'internet pendant un moment ? Rien n'est perdu : le client garde le trajet et l'envoie dès que vous êtes de nouveau en ligne.</li>
<li>Les missions avec un mod d'argent sont marquées et exclues de vos totaux d'argent.</li>
<li>Dans les <b>Paramètres</b>, vous pouvez télécharger toutes vos données ou supprimer votre compte.</li>
</ul>`,
    vtc: `
<p>Une entreprise virtuelle (VTC) est un groupe de chauffeurs qui roulent sous le même nom. Sur Truck Dash, vos livraisons comptent toutes seules pour votre entreprise : pas de carnet à remplir, pas de captures d’écran. Il faut un <a href="#account">compte</a> avec le client lié, et c’est gratuit.</p>
<ol>
<li>Ouvrez <a href="/vtc/">trucksim-dash.com/vtc</a>, ou <b>VTC</b> dans votre compte, pour voir les entreprises. Postulez sur la page d’une entreprise ou rejoignez-la avec un lien d’invitation. Vous pouvez aussi fonder la vôtre.</li>
<li>Ensuite, chaque mission livrée avec le client compte pour l’entreprise : distance, paie, heures et itinéraire.</li>
</ol>
<h3>Pour l’entreprise ou personnel</h3>
<p>Chaque mission compte pour l’entreprise ou est personnelle. Vous le choisissez sur la page de l’entreprise (<b>Mes trajets comptent pour</b>) et, à partir du client 1.5.50, aussi dans le menu de la barre des tâches, dans <b>Configuration et état</b> et sur la carte du trajet du tableau de bord. Vous pouvez le changer jusqu’à la livraison. L’entreprise ne voit rien de vos trajets personnels, pas même que vous conduisez.</p>
<h3>La page de l’entreprise</h3>
<ul>
<li><b>Aperçu</b> : qui est sur la route, l’activité récente, le classement du mois et les succès.</li>
<li><b>Membres</b>, <b>Classement</b> et <b>Stats</b> : distance, livraisons, heures, ponctualité, soin, tonnes et consommation (camions seulement), par semaine, mois ou année. Les missions en voiture et en autocar comptent aussi comme livraisons.</li>
<li><b>Trajets</b> : chaque livraison faite pour l’entreprise, avec son itinéraire et si elle a été conduite en réel ou en course. Les inhabituelles (bien plus de km que prévu, une vitesse qu’aucun camion n’atteint) vont dans une file de vérification et l’entreprise décide.</li>
<li><b>Carte</b> : tout ce que l’entreprise a livré, une couleur par chauffeur.</li>
<li><b>En direct</b> : qui roule pour l’entreprise en ce moment, avec son trajet. L’entreprise choisit si cette carte est publique, sans noms ou avec noms, et chaque chauffeur peut quitter la carte publique dans les <b>Réglages</b>. Les chauffeurs apparaissent avec le client 1.5.50.</li>
</ul>
<h3>Événements</h3>
<p>L’onglet <b>Événements</b> de la page de l’entreprise regroupe les convois et les rendez-vous qu’elle organise : quand, où se retrouver et où aller, sur TruckersMP ou en solo. Répondez <b>J'y vais</b>, <b>Peut-être</b> ou <b>Je ne peux pas</b>, et avec <b>Ajouter au calendrier</b> ils apparaissent dans votre application de calendrier.</p>
<ul>
<li>La participation se compte par la mission : une mission pour l’entreprise de la ville du rendez-vous à celle de destination, prise entre 60 minutes avant et 90 minutes après le début. La livrer compte comme livrée. Rien d’autre à faire.</li>
<li>Chaque événement a un convoi Truck Dash : <b>Ouvrir le convoi</b> ouvre la carte avec son code, et le premier qui le rejoint le lance.</li>
<li>À partir du client 1.5.51, le tableau de bord affiche le prochain événement sur une carte <b>Événement de l’entreprise</b>, de 24 heures avant jusqu’à la fin : un compte à rebours, <b>Aller au point de rendez-vous</b> (met l’itinéraire vers l’entreprise du rendez-vous) et <b>Ouvrir le convoi</b>. Si vos missions comptent comme personnelles, la carte vous le dit, car la mission de l’événement ne compte que pour l’entreprise. Windows vous le rappelle 30 minutes avant. Les événements auxquels vous avez répondu <b>Je ne peux pas</b> n’apparaissent pas.</li>
</ul>
<h3>Bon à savoir</h3>
<ul>
<li>Rejoindre une entreprise rend votre profil public tant que vous êtes membre. En partant, il redevient comme avant.</li>
<li>Les propriétaires et responsables définissent les rôles et leurs droits, les grades selon la distance, les invitations et les salons Discord de l’entreprise, et peuvent partager une image de recrutement avec QR code.</li>
<li>C’est une bêta : des choses peuvent changer. Dites-nous ce que vous en pensez sur notre <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Un bouton devient <b>bleu</b> quand la fonction est active sur ton camion (moteur allumé, phares, remorque attelée, régulateur enclenché) : la rangée sert aussi de tableau d'état.</p>
<h3>Tes touches</h3>
<p>Il n'y a pas de touches à configurer : les boutons arrivent directement au jeu, même si l'action n'a pas de touche assignée. <b>Réassigner les touches</b>, dans les Paramètres, ne sert que quand ce n'est pas possible (un client d'avant la 1.5.47, ou le plugin pas encore à jour) : ils partent alors comme des touches, avec celles que tu as dans le jeu.</p>
<h3>Boutons perso</h3>
<p><b>Ajouter un bouton</b> en crée jusqu'à 3 : donne-lui un nom et appuie sur la touche (les combinaisons avec Ctrl, Maj et Alt marchent, ainsi que F1 à F24 et le pavé numérique). Assigne ensuite cette même touche à ce que tu veux dans les commandes du jeu : blocage du différentiel, ralentisseur, klaxon, la radio.</p>
<div class="tip"><p>Sur un téléphone tenu droit, la boîte à boutons est une page de plus du panneau d'infos : fais glisser jusqu'à elle. Le client doit tourner avec le jeu ouvert ; dans la démo, les boutons ne font rien.</p></div>`,
  },
  ic: {
    recenterBtn: ['Recentrer', 'Revient sur ton camion et sur ton zoom de navigation.'],
    fullscreenBtn: ['Plein écran', 'Masque la barre du haut et celles du téléphone.'],
    navToggleBtn: ['Mode navigation', 'La carte tourne avec toi et donne les indications.'],
    tilt3dBtn: ['Vue 3D', 'Vue inclinée, en mode navigation.'],
    waypointBtn: ['Point de passage', 'Touche-le, puis touche la carte. Jusqu’à 9.'],
    pipBtn: ["Fenêtre flottante", "Chrome et Edge sur PC : une petite fenêtre avec le prochain virage, la vitesse et l’arrivée, qui reste au-dessus du jeu (plein écran sans bordure)."],
    commandsToggleBtn: ['Boîte à boutons', 'Commandes du camion : phares, moteur, détresse et plus.'],
    convoyMsgBtn: ['Message au convoi', 'Messages rapides, quand tu es dans un convoi.'],
    panelToggleBtn: ["Panneau d'infos", "L'affiche ou le masque ; masqué, le mini-HUD prend le relais."],
    poiBtn: ['Chercher à proximité', 'Carburant, aires de repos, ateliers, entreprises et plus.'],
    dashBtn: ['Tableau de bord', 'Instruments en plein écran.'],
    settingsBtn: ['Paramètres', 'Tout ce qui est dans la liste ci-dessus.'],
    helpBtn: ['Visite rapide', 'Rejoue la visite guidée de l’écran.'],
    unitToggle: ['Unités', 'Kilomètres ou miles.'],
    langSelect: ['Langue', 'Huit langues.'],
    modsBtn: ['Mods de carte', 'Détectés depuis le jeu, ou choisis à la main.'],
    convoyBtn: ['Convoi', 'Rouler avec des amis.'],
    discordBtn: ['Discord', 'La communauté : aide, idées et #jobs.'],
  },
  cmd: {
    cmdHazards: 'Détresse', cmdBeacon: 'Gyrophare', cmdHandbrake: 'Frein à main', cmdEngine: 'Moteur',
    cmdTrailer: 'Remorque', cmdCamera: 'Caméra', cmdCruise: 'Régulateur', cmdLights: 'Phares',
    cmdHighBeam: 'Pleins phares', cmdInfotainment: 'Infotainment', cmdLiftAxle: 'Essieu relevable', cmdWipers: 'Essuie-glaces',
    add: 'Ajouter un bouton',
  },
};

GUIDE_TEXT.pt = {
  title: 'Guia de uso',
  lead: 'Tudo o que o Truck Dash faz, tela por tela. O Truck Dash é um GPS e painel grátis para Euro Truck Simulator 2 e American Truck Simulator, no celular, num tablet ou num segundo monitor. Não precisa de conta.',
  openApp: 'Abrir o app',
  demo: 'Testar a demo',
  toc: 'Conteúdo',
  backTop: 'Voltar ao topo',
  privacy: 'Privacidade',
  support: 'Apoiar',
  h: {
    start: 'Primeiros passos',
    status: 'O indicador de status',
    gps: 'O GPS',
    panel: 'O painel de informações',
    dash: 'O painel de instrumentos',
    buttons: 'A botoeira',
    settings: 'Configurações e a barra de cima',
    devices: 'Vários dispositivos ao mesmo tempo',
    convoy: 'Comboio (beta)',
    client: 'O cliente no seu PC',
    mapbuild: 'Montar meu mapa: mods de mapa que não temos',
    overlay: 'O overlay no jogo',
    account: 'Sua conta (opcional)',
    vtc: 'Empresas virtuais (beta)',
  },
  legend: { gps: 'Botões do mapa', settings: 'Barra de cima' },
  cap: {
    map: 'Na horizontal: o mapa com a rota, o painel de informações e a botoeira.',
    phone: 'Modo navegação no celular.',
    dash: 'O painel de instrumentos em tela cheia.',
    overlay: 'O overlay sobre o ETS2: próxima curva, velocidade e limite, distância restante, e chegada no horário real e no relógio do jogo.',
    mapbuild: 'Seus mods de mapa, em Configuração e status.',
  },
  b: {
    start: `
<ol>
<li>Baixe o cliente em <a href="/">trucksim-dash.com</a> e abra o <code>TruckDash.exe</code> no PC onde você joga. Ele fica na bandeja do sistema, ao lado do relógio.</li>
<li>Clique com o botão direito no ícone, abra <b>Configuração e status</b> e clique em <b>Instalar plugin</b> no seu jogo. Se o jogo estava aberto, reinicie.</li>
<li>No celular, abra <a href="/app/">trucksim-dash.com/app</a> e digite o <b>código de pareamento</b> que o cliente mostra. O celular não precisa estar na mesma Wi-Fi.</li>
</ol>
<p>O código expira depois de 10 minutos se ninguém usar. Depois de conectado, a sessão dura até você fechar o cliente.</p>
<h3>Mesma Wi-Fi: a menor latência</h3>
<p>Configuração e status tem uma seção para a mesma Wi-Fi, com um endereço local e um QR code. Se ela disser que está desligado (uma instalação nova começa assim), clique em <b>Ligar</b>: aí o Windows pergunta uma vez se pode liberar no firewall. Escaneie o QR code com o celular e pronto: sem código de pareamento, e continua funcionando mesmo se a internet cair. <b>Desligar</b>, no mesmo lugar, fecha de novo.</p>
<div class="tip"><p>No navegador do celular use <b>Adicionar à tela inicial</b>: o Truck Dash passa a abrir em tela cheia, como um app.</p></div>
<p>Sem o jogo por perto? A <a href="/app/?demo=1">demo</a> faz uma viagem no mapa real do ATS.</p>`,
    status: `
<p>O indicador no canto superior esquerdo do app diz o que está acontecendo em cada passo:</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>Cliente não está rodando</b>: abra o TruckDash.exe no PC, ou veja o ícone dele na bandeja.</span></li>
<li><span class="dot"></span><span><b>Esperando o jogo</b>: o cliente está conectado; abra o ETS2 ou o ATS.</span></li>
<li><span class="dot bad"></span><span><b>Plugin não instalado</b>: o jogo está aberto mas não manda dados. Configuração e status, Instalar plugin, e reinicie o jogo.</span></li>
<li><span class="dot"></span><span><b>No menu</b>: entre no caminhão e os dados começam a chegar.</span></li>
<li><span class="dot ok"></span><span><b>Ao vivo</b>: tudo certo. Mostra <b>Pausado</b> enquanto o jogo está pausado.</span></li>
<li><span class="dot bad"></span><span><b>Código inválido ou expirado</b>: pegue um novo no ícone da bandeja, <b>Mostrar código de pareamento</b>.</span></li>
</ul>`,
    gps: `
<p>A rota até o destino do frete é desenhada <b>sozinha</b> assim que você pega um frete: fretes rápidos e mercado de fretes, incluindo os fretes de carro do Road Trip: Ford (cliente 1.5.21 ou mais novo). Ela segue a sua preferência nas Configurações: a mais rápida, como o GPS do jogo, ou a mais curta.</p>
<p>Se o frete começa em outra empresa, primeiro ela te leva até lá para buscar a carga ou o reboque, e a rota até a entrega começa quando estiver carregado ou engatado.</p>
<p>O <b>resumo da rota</b>, embaixo do mapa, mostra a distância e o tempo que faltam e a hora de chegada, com uma barra de progresso, e quanto falta para a sua próxima parada e a que horas você chega nela, se adicionou uma. A seta reduz ele a uma barrinha de progresso (toque nela para abrir de novo), e o botão da rota riscada apaga a rota do mapa. O botão das setas que se separam mostra outras rotas a partir de onde você está, cada uma com sua cor no mapa e quanto tempo leva. Toque em uma, na lista ou no mapa, para segui-la até o destino mudar.</p>
<h3>Modo navegação</h3>
<p>O mapa gira com a sua direção e mostra as instruções no alto, como <i>Mantenha-se à direita na I-15 sentido Provo</i>. Nas Configurações você escolhe o quão perto ele te acompanha, ou deixa no automático: mais longe em alta velocidade, mais perto na cidade. Dá para dar zoom com os dedos; o botão de centralizar te traz de volta.</p>
<p>Nos cruzamentos com várias faixas, também mostra <b>quais faixas usar</b>: uma caixa por faixa, com as setas, e em azul as que levam à sua curva. Se a rota pega uma <b>balsa ou um trem</b>, ele diz qual, pelo porto de destino.</p>
<p>Abaixo da indicação, também mostra o <b>próximo semáforo</b> e a <b>próxima passagem de nível</b> quando estão perto, com a distância (<i>Semáforo em 200 m</i>); o overlay no jogo e o do OBS também. Eles vêm dos cruzamentos do mapa: um mod que refaz um cruzamento pode deixar algum de fora. Dá para desligar nas Configurações.</p>
<p>Com <b>Seguir o GPS do jogo</b> ligado no Setup, a rota vai para onde o GPS do jogo está indo. O Truck Dash lê isso do seu último save: se você mudar o GPS, salve com <b>F5</b>. O mapa te lembra quando precisa. Com um trabalho, os waypoints que você adiciona no GPS do jogo (um posto no caminho) viram paradas da sua rota, com um alfinete azul: salve com <b>F5</b> depois de adicioná-los.</p>
<h3>Waypoints</h3>
<p>Toque na bandeira e depois num ponto do mapa, até 9 paradas. O app pergunta se você também marcou esse ponto no GPS do jogo:</p>
<ul>
<li><b>Sim</b>: o ETA do jogo já conta o desvio, então o app só desenha a rota passando por ali.</li>
<li><b>Não</b>: o app calcula a própria distância e tempo passando pelo ponto, mostrados como <i>via waypoint</i> embaixo dos ETAs.</li>
</ul>
<h3>Buscar por perto</h3>
<p>A lupa encontra postos, áreas de descanso, oficinas, garagens, concessionárias e balanças perto de você, ou qualquer empresa ou cidade. Toque num resultado e a rota passa por ali. <b>Posto mais próximo</b> é um toque só. No ATS, <b>Atlas</b> lista as placas turísticas e pontos de interesse do Road Trip, que também aparecem no mapa.</p>
<h3>Também no mapa</h3>
<ul>
<li>A <b>linha azul</b> atrás do caminhão mostra por onde você passou.</li>
<li>Com <b>Compartilhar minha posição</b> ligado, você vê outros motoristas do Truck Dash no seu mapa e aparece como motorista anônimo no <a href="/live/">mapa ao vivo</a> público, com a sua rota, a menos que desmarque <b>Mostrar também minha rota no mapa ao vivo</b>. Dá para desligar nas Configurações.</li>
<li>Os <b>mods de mapa</b> têm mapa próprio: ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia e TruckersMP. O app detecta pelo jogo, ou você escolhe com o botão do quebra-cabeça. Não está na lista? Veja <a href="#mapbuild">Montar meu mapa</a>.</li>
<li><b>DLCs</b> (em Configurações): desmarque os DLCs de mapa que você não tem e as rotas evitam as estradas deles. Se não houver como contornar, a rota usa mesmo assim e avisa. Com o cliente 1.5.28 ou mais novo, eles são lidos do seu jogo sozinhos.</li>
</ul>
<p>Todos os botões do mapa podem ser movidos e redimensionados: segure um no celular, ou use <b>Mover os botões</b> nas Configurações.</p>`,
    panel: `
<p>Ao lado do mapa na horizontal, embaixo dele no celular em pé (deslize para o lado para ver mais páginas).</p>
<h3>Aba Dados</h3>
<ul>
<li>Velocidade, limite, número da rodovia e velocidade do piloto automático.</li>
<li>Combustível, autonomia e consumo médio, medido com a sua direção depois de 15 km (até lá, o valor do jogo).</li>
<li><b>Viagem</b>: origem e destino, carga, ETA no jogo, <b>ETA real</b> em minutos de verdade, próxima cidade, hora do jogo, prazo do frete, próximo descanso com sua fadiga e pagamento. O pagamento também pode aparecer na sua moeda.</li>
<li><b>Caminhão</b>: modelo, hodômetro, desgaste de cada peça e alertas como pressão de ar baixa, água ou óleo quentes demais e bateria fraca.</li>
<li><b>Sessão</b>: pedágios, multas e viagens de balsa ou trem, com um botão para zerar.</li>
</ul>
<h3>Aba Painel</h3>
<p>Velocímetro, conta-giros com a marcha, barra de combustível, hodômetro e autonomia.</p>
<h3>Mini-HUD</h3>
<p>Esconda o painel com o botão de três linhas e o mapa ocupa a tela toda; a velocidade e o limite ficam num canto. Nas Configurações você escolhe o que mais o mini-HUD mostra: combustível, autonomia, ETA, distância restante, próximo descanso com a fadiga, piloto automático, instruções do GPS e o dia e a hora do jogo.</p>`,
    dash: `
<p>O botão de velocímetro na barra de cima abre um painel de instrumentos em tela cheia:</p>
<ul>
<li>Uma barra da rota que marca onde você vai precisar descansar.</li>
<li>Adiantado ou atrasado em relação ao prazo, e pagamento por km.</li>
<li>Se o combustível chega até o destino, e o AdBlue.</li>
<li>Dano de cada peça do caminhão e do reboque, e dano da carga.</li>
<li>Temperatura do óleo, da água e dos freios, pressão de ar e de óleo, tensão da bateria.</li>
<li>Luzes do painel: faróis, setas, pisca-alerta, giroflex, limpadores, freio motor, retarder, bloqueio do diferencial, freio de mão, eixo elevável e reboque.</li>
<li>Totais da sessão: distância rodada, tempo ao volante, velocidade média e máxima, combustível gasto e ganho líquido.</li>
</ul>
<p>S, M e L mudam o tamanho; o X volta para o mapa.</p>
<h3>Estilos</h3>
<p>O menu de cima escolhe o visual: <b>Moderno</b> (cartões), <b>Clássico</b> (18 mostradores de ponteiro) e três no estilo das cabines do jogo: <b>Europeu</b> (dois mostradores grandes com a tela no meio), <b>Digital</b> (uma tela inteira) e <b>Americano</b> (mostradores brancos com aro cromado). Eles ocupam a tela na horizontal e na vertical, e numa faixa 32:9 (como 2560×720) a viagem e o caminhão ganham um painel de cada lado.</p>
<h3>No mapa</h3>
<p>Em Configurações, <b>Painel no mapa</b> coloca o painel Europeu, Digital ou Americano na tela do GPS:</p>
<ul>
<li><b>O mapa no meio do painel</b>: o mapa fica no lugar da tela do meio. <b>Mapa</b> e <b>Tela</b>, em cima, trocam entre os dois; deslize a tela para o lado para voltar ao mapa.</li>
<li><b>O mapa à esquerda do painel</b> e <b>à direita</b>: o mapa ocupa a altura toda de um lado do painel, como a tela grande de alguns caminhões. <b>Mapa</b> e <b>Tela</b> funcionam igual.</li>
</ul>
<h3>Numa segunda tela</h3>
<p>Abra <a href="/dash/">trucksim-dash.com/dash</a> em outro aparelho (tablet, celular antigo, segundo monitor) e digite o mesmo código de pareamento. O GPS e o painel podem rodar ao mesmo tempo. Nas Configurações há o botão <b>Copiar o link do painel</b>.</p>`,
    buttons: `
<p>O botão de controle no mapa abre uma fileira de comandos do caminhão. Toque num e o cliente no seu PC faz isso no jogo por você.</p>`,
    settings: `
<p>A engrenagem abre as Configurações:</p>
<ul>
<li><b>Unidades</b> (km ou milhas) e <b>idioma</b>: English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Mini-HUD</b>: o que mostrar quando o painel de informações está oculto.</li>
<li><b>Outros motoristas por perto</b>: compartilhar sua posição, ou esconder os marcadores dos outros. Quando você joga no TruckersMP, os jogadores ao seu redor aparecem no mapa com o nome e a direção (também dá para escondê-los).</li>
<li><b>Botões do mapa</b>: estilo escuro para combinar com o mapa, esmaecer ao dirigir (voltam ao tocar), e <b>Mover os botões</b>: arraste qualquer botão ou painel, e o canto para redimensionar, com grade e um Restaurar.</li>
<li><b>Mapa base real</b>: litoral, lagos, rios, áreas urbanas e divisas embaixo das estradas (cerca de 1 MB a mais). As divisas são as reais e somem ao aproximar: de perto, uma cidade na divisa pode ficar um pouco do lado errado.</li>
<li><b>Modo leve</b> para celulares e tablets antigos: desenho mais leve e, se quiser, sem cálculo de rota, para economizar o máximo de memória.</li>
<li><b>Preferência de rota</b>: a mais rápida ou a mais curta.</li>
<li><b>Aviso de descanso</b>: quanto tempo antes da hora de descansar (em tempo de jogo) aparecem a voz e o atalho para a área de descanso mais próxima, de 1 a 3 horas.</li>
<li><b>Pagamento na sua moeda</b>, ao lado do € ou $ do jogo.</li>
<li><b>Cor da linha da rota</b>: vermelho, azul ou verde.</li>
<li><b>Zoom do mapa no modo navegação</b>: fixo, ou automático com a sua velocidade.</li>
<li><b>Orientação por voz</b>: no modo navegação, avisa cada curva com antecedência e de novo na curva, além da chegada, sem nomes de estradas. Nas rotatórias, diz qual saída pegar, e também avisa quando pegar uma balsa ou um trem.</li>
<li><b>Remapear teclas</b> da botoeira.</li>
<li><b>Painel em outro aparelho</b>: copiar o link.</li>
<li><b>Histórico de viagens</b>: suas entregas, salvas só neste aparelho.</li>
<li><b>Relatar um problema</b>, o roadmap e o changelog.</li>
</ul>
<p>Num celular estreito, alguns botões da barra de cima vão para as Configurações.</p>
<div class="tip"><p>Cada entrega também é publicada no canal <b>#jobs</b> do nosso <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>: rota, caminhão, carga, distância e pagamento, sem nome e sem conta.</p></div>`,
    devices: `
<p>Abra o Truck Dash em quantos dispositivos quiser com o mesmo <b>código de pareamento</b>: o celular na cabine, um tablet como caixa de botões, o PC ao lado do jogo. Eles compartilham uma só viagem:</p>
<ul>
<li><b>Waypoints</b>: os que você adiciona, remove ou alcança em um dispositivo aparecem nos outros em um segundo. As paradas de combustível e descanso também.</li>
<li><b>Ajustes de rota</b>: <b>Mais rápida</b> ou <b>Menor distância</b> e os DLC do mapa valem para todos os dispositivos ao mesmo tempo, então todos calculam a mesma rota.</li>
<li><b>A voz em um só dispositivo</b>: marque <b>Falar as instruções</b> (Configurações, Orientação por voz) no dispositivo que você quer ouvir. Os outros ficam em silêncio e mostram onde está a voz, com um botão <b>Falar aqui</b> para trazê-la. Se você desligar, volta a falar cada dispositivo que tiver a voz ligada.</li>
</ul>
<div class="tip"><p>Painéis abertos pelo endereço da mesma Wi-Fi compartilham tudo isso a partir do cliente 1.5.35. Com um cliente mais antigo, use o código de pareamento em todos os dispositivos.</p></div>`,
    convoy: `
<p>Dirija com amigos e vejam uns aos outros no mapa. Cada um usa o próprio jogo e cliente: não precisa estar na mesma sessão multiplayer.</p>
<ul>
<li>Abra o botão de comboio na barra de cima, escolha um apelido e <b>Criar comboio</b>, ou digite o código de 6 caracteres de um amigo e <b>Entrar</b>. <b>Copiar link</b> para colar no Discord.</li>
<li>Os membros aparecem no mapa e numa fileira de cartões: a que distância estão, a viagem deles e o pagamento, se escolherem compartilhar.</li>
<li><b>Seguir o líder</b>, e <b>Ver rota</b> para saber para onde cada um vai.</li>
<li><b>Mensagens rápidas</b> pelo mapa: Tudo certo, Parada na próxima área, Preciso de combustível, Estou ficando para trás, Me esperem, Vamos.</li>
<li>Amigos sem o jogo podem abrir o link e assistir.</li>
<li>Se quiser, um resumo é publicado no Discord do Truck Dash quando o comboio termina. Depois disso nada fica guardado.</li>
</ul>
<p>O comboio precisa da conexão pela internet (trucksim-dash.com/app com o seu código), não do endereço da mesma Wi-Fi.</p>`,
    client: `
<p>Clique com o botão direito no ícone da bandeja, ao lado do relógio:</p>
<ul>
<li><b>Configuração e status</b>: o código de pareamento, o modo da mesma Wi-Fi (<b>Ligar</b>, depois o endereço e o QR code), o plugin de cada jogo (instalações da Steam são encontradas sozinhas; <b>Adicionar pasta do jogo</b> para as outras) e as opções.</li>
<li><b>Opções</b>: iniciar com o Windows (abre o painel quando o jogo inicia), mostrar sua viagem no seu perfil do Discord, fechar o Truck Dash quando o jogo fechar, e abrir o painel no navegador ao iniciar. Ali também fica o idioma do cliente (segue o do Windows, a menos que você escolha outro).</li>
<li><b>Mostrar código de pareamento</b>, e <b>Desconectar</b>, que te dá um código novo.</li>
<li><b>Verificar atualizações</b>. O cliente e o app também avisam quando sai uma versão nova.</li>
<li><b>Ver arquivo de log</b> e <b>Relatar um problema</b>.</li>
</ul>
<div class="tip"><p>Algo não funciona? Pergunte no nosso <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> e anexe o arquivo de log: a maioria dos problemas se resolve em poucas mensagens.</p></div>`,
    mapbuild: `
<p>Para um mod de mapa que não está nos nossos servidores (um que não temos, uma versão mais nova que a nossa ou uma combinação que não publicamos), o cliente pode montar o mapa no seu PC, a partir do seu jogo e dos seus mods ativos. Depois o app calcula rotas e te guia nele como em qualquer outro mapa.</p>
<h3>Passo a passo</h3>
<ol>
<li>Jogue uma vez com os mods que você quer: o Truck Dash lê no log do jogo quais estão ativos, então monta os da sua última sessão. Depois <b>feche o jogo</b>: montar o mapa precisa da memória que o jogo usa.</li>
<li>Clique com o botão direito no ícone da bandeja, ao lado do relógio, e abra <b>Configuração e status</b>.</li>
<li>Em <b>Seus mods de mapa</b>, clique em <b>Montar meu mapa</b>. Se o app viu seu caminhão, ou o destino da sua entrega, fora do mapa, essa seção já diz isso, e o cliente também avisa pela bandeja.</li>
<li>Espere enquanto Configuração e status mostra cada passo (baixando o montador de mapas, lendo o jogo e seus mods, desenhando o mapa...). Costuma levar uns 5 minutos e uns 7 GB de memória, mais com muitos mods de mapa; na primeira vez ele também baixa o montador de mapas (uns 40 MB). <b>Cancelar</b> interrompe.</li>
<li>Quando termina, a seção diz <i>Mapa montado neste PC</i>, com quantas cidades ele tem. Abra o jogo e o app: com <b>Mods de mapa</b> em <b>Automático</b> (o botão do quebra-cabeça), o app usa esse mapa sozinho.</li>
</ol>
<h3>Onde aparece</h3>
<ul>
<li>Nesse PC, e em qualquer celular ou tablet da sua Wi-Fi no modo da mesma Wi-Fi (veja <a href="#start">Primeiros passos</a>).</li>
<li>Um celular conectado com o código de pareamento de outro lugar continua com o mapa dos nossos servidores.</li>
<li>Ele vale enquanto os mesmos mods estiverem ativos. Se você trocar seus mods de mapa, Configuração e status oferece montar de novo.</li>
</ul>
<div class="tip"><p>Parou? Abrir o jogo no meio interrompe a montagem: feche o jogo e clique em <b>Montar meu mapa</b> de novo. Se faltar memória, feche outros programas ou tente um perfil com menos mods de mapa. Para qualquer outra coisa, <b>Relatar um problema</b> no menu da bandeja leva o final do log do montador.</p></div>`,
    overlay: `
<p>Um quadro que o cliente desenha sobre o jogo, para ver o essencial sem tirar os olhos da estrada. Só no Windows, com o jogo em janela ou em tela cheia sem bordas.</p>
<ul>
<li><b>Velocidade e limite</b>, direto do jogo. O limite pisca quando você passa dele.</li>
<li><b>Próxima curva e próxima cidade</b>, <b>distância restante</b> e <b>chegada</b> no horário real. Vêm do painel, então deixe-o aberto com uma rota (celular, tablet ou este PC). Sem ele, a distância restante vem do GPS do próprio jogo. Em cruzamentos com várias faixas, as setas de faixa aparecem embaixo da curva, com as da sua curva em azul. Abaixo delas, o próximo semáforo e a próxima passagem de nível quando estão perto, com a distância.</li>
<li><b>Chegada no relógio do jogo</b>, para comparar com o prazo da entrega. Esta funciona sem o painel.</li>
<li><b>Paradas para combustível e descanso</b>: uma barra de onde você está até o destino. Uma listra laranja marca onde abastecer antes de o tanque secar, e uma roxa, onde parar para dormir. Sem listra, você chega sem parar.</li>
<li><b>Paradas próximas</b>: a que distância pela estrada ficam o posto de combustível e a área de descanso mais próximos, com ou sem rota, para ver sem tocar em nada (útil ao jogar pelo Moonlight ou com uma só tela). A área de descanso só aparece com a fadiga ligada. Isso vem do painel, então deixe-o aberto (no celular, em um tablet ou neste PC).</li>
</ul>
<h3>Como ligar</h3>
<p>Em <b>Configuração e status</b>, seção <b>Overlay no jogo</b>, ou pelo menu da bandeja. No jogo, <b>Ctrl+Shift+O</b> mostra e esconde (para mudar, clique no atalho dessa seção e aperte outra tecla: uma tecla F funciona sozinha, e F8 e F9 não fazem nada no jogo; letras e números precisam de Ctrl, Alt ou Shift).</p>
<p>Na mesma seção você escolhe a <b>posição</b> (um canto, ou <b>Mover</b> para arrastar com o mouse para onde quiser, inclusive para outro monitor, e depois <b>Pronto</b>), o <b>tamanho</b>, a <b>opacidade</b> e <b>o que ele mostra</b>: a próxima curva, velocidade e limite, piloto automático, marcha, rumo (N, NE...), número da rodovia, distância restante, os dois horários de chegada e as paradas para combustível e descanso. O número da rodovia vem do painel e só no ATS (as placas do ETS2 não trazem). No modo <b>Mover</b> você também muda o tamanho pelo canto inferior direito ou com a roda do mouse. Os textos seguem o idioma do painel.</p>
<div class="tip"><p>Ele nunca tira o foco do jogo e os cliques passam através dele. Some quando você sai do jogo ou pausa. Com a orientação por voz ligada nas Configurações do painel, o painel também fala as curvas enquanto o overlay está ligado.</p></div>
<div class="tip"><p>Faz lives? Em <a href="/overlay/">trucksim-dash.com/overlay</a> você monta um overlay grátis para o OBS com as mesmas opções: velocidade e limite, próxima curva, distância restante e horários de chegada. A curva também vem do painel.</p></div>`,
    account: `
<p>Uma conta guarda seu histórico de direção: cada entrega que você faz, com a rota num mapa. É opcional e grátis, e todo o resto do Truck Dash funciona igual sem ela.</p>
<ol>
<li>Entre em <a href="/account/">trucksim-dash.com/account</a> com Discord, Google, ou um e-mail e uma senha. Com e-mail, enviamos um código de 6 dígitos para confirmar o endereço.</li>
<li>No cliente, abra <b>Configuração e status</b> e clique em <b>Vincular conta</b>. Uma página abre no navegador: confirme, e o cliente fica vinculado.</li>
</ol>
<p>A partir daí, cada entrega é salva quando você entrega ou cancela: a rota colorida pela velocidade, a distância (a do jogo e a que medimos), o pagamento, o combustível, os pedágios, as multas, o dano, o tempo ao volante e as horas de sono, se chegou no prazo ou atrasado, e os países ou estados por onde passou. Sua conta tem o diário de bordo (com exportação CSV), estatísticas por jogo, recordes e conquistas. <b>Minha conta</b>, no menu da bandeja, leva você até lá.</p>
<p>A página <b>Mapa</b> desenha todas as suas viagens no mapa do jogo, por jogo e por ano. Em dezembro e janeiro sua conta também mostra <b>seu ano</b>: quilômetros, dias na estrada, entregas, seu mapa, favoritos, recordes e conquistas, com uma imagem para compartilhar.</p>
<h3>Bom saber</h3>
<ul>
<li>Nada é salvo até você vincular o cliente. Seu perfil é privado, a menos que você o torne público em <b>Configurações</b>.</li>
<li>Cada viagem tem sua própria página, com seu endereço: clique nas cidades de uma viagem para abri-la. Ela mostra a rota no mapa do jogo, a velocidade ao longo do caminho, os tempos, o dinheiro e o caminhão, e se atualiza sozinha enquanto a viagem está em andamento. Para compartilhar, marque ali <b>Qualquer pessoa com o link pode ver esta viagem</b>; até lá, o link só funciona para você e para os seguidores que aceitou.</li>
<li>Em <b>Seguindo</b> você pode seguir outros motoristas pelo nome de usuário. É preciso que aceitem, e quem você aceitar vê suas viagens com a rota, onde você está enquanto dirige e suas conquistas, mesmo com o perfil privado. Suas notas continuam só suas.</li>
<li>Se você entregar com o Truck Dash fechado, não vemos a entrega e a viagem aparece como <b>sem terminar</b>. Você pode marcá-la como cancelada, mas só o jogo pode informar uma entrega.</li>
<li>Ficou sem internet um tempo? Nada se perde: o cliente guarda a viagem e envia quando a conexão voltar.</li>
<li>Entregas com um mod de dinheiro ficam marcadas e fora dos seus totais de dinheiro.</li>
<li>Em <b>Configurações</b> você pode baixar todos os seus dados ou excluir a conta.</li>
</ul>`,
    vtc: `
<p>Uma empresa virtual (VTC) é um grupo de motoristas que dirigem com o mesmo nome. No Truck Dash suas entregas contam sozinhas para a sua empresa: sem planilhas para preencher, sem capturas de tela. Precisa de uma <a href="#account">conta</a> com o cliente vinculado, e é grátis.</p>
<ol>
<li>Abra <a href="/vtc/">trucksim-dash.com/vtc</a>, ou <b>VTC</b> na sua conta, para ver as empresas. Candidate-se na página de uma empresa ou entre com um link de convite. Você também pode fundar a sua.</li>
<li>A partir daí, cada frete que você entrega com o cliente conta para a empresa: distância, pagamento, horas e o percurso.</li>
</ol>
<h3>Para a empresa ou pessoal</h3>
<p>Cada frete conta para a empresa ou é pessoal. Você escolhe na página da empresa (<b>Minhas viagens contam para</b>) e, a partir do cliente 1.5.50, também no menu da bandeja, em <b>Configuração e status</b> e no cartão da viagem do painel. Dá para mudar até entregar. Das suas viagens pessoais a empresa não vê nada, nem que você está dirigindo.</p>
<h3>A página da empresa</h3>
<ul>
<li><b>Resumo</b>: quem está na estrada, as últimas atividades, o ranking do mês e as conquistas.</li>
<li><b>Membros</b>, <b>Ranking</b> e <b>Estatísticas</b>: distância, entregas, horas, pontualidade, cuidado, toneladas e consumo (só caminhões), por semana, mês ou ano. Fretes de carro e de ônibus também contam como entregas.</li>
<li><b>Viagens</b>: cada entrega feita para a empresa, com o percurso e se foi dirigida em real ou race. As estranhas (muito mais km que o planejado, uma velocidade que nenhum caminhão alcança) vão para uma fila de revisão e a empresa decide.</li>
<li><b>Mapa</b>: tudo o que a empresa entregou, uma cor por motorista.</li>
<li><b>Ao vivo</b>: quem está dirigindo para a empresa agora, com a viagem. A empresa escolhe se este mapa é público, sem nomes ou com nomes, e cada motorista pode sair do público em <b>Configurações</b>. Os motoristas aparecem com o cliente 1.5.50.</li>
</ul>
<h3>Eventos</h3>
<p>A aba <b>Eventos</b> da página da empresa tem os comboios e encontros que a empresa organiza: quando, onde vocês se encontram e para onde vão, no TruckersMP ou no modo solo. Responda <b>Vou</b>, <b>Talvez</b> ou <b>Não posso</b>, e com <b>Adicionar ao calendário</b> eles aparecem no seu app de calendário.</p>
<ul>
<li>A participação é contada pelo frete: um frete para a empresa da cidade do encontro até a do destino, pego entre 60 minutos antes e 90 minutos depois do início. Entregá-lo conta como entregue. Não precisa fazer mais nada.</li>
<li>Cada evento tem um comboio do Truck Dash: <b>Abrir o comboio</b> abre o mapa com o código dele, e o primeiro que entra o inicia.</li>
<li>A partir do cliente 1.5.51, o painel mostra o próximo evento no cartão <b>Evento da empresa</b>, desde 24 horas antes até o fim: a contagem regressiva, <b>Ir ao ponto de encontro</b> (põe a rota até a empresa do encontro) e <b>Abrir o comboio</b>. Se os seus fretes contam como pessoais, o cartão avisa, porque o frete do evento só conta para a empresa. O Windows avisa 30 minutos antes. Os eventos para os quais você respondeu <b>Não posso</b> não aparecem.</li>
</ul>
<h3>Bom saber</h3>
<ul>
<li>Entrar em uma empresa deixa seu perfil público enquanto você for membro. Quando você sai, ele volta a ser como era.</li>
<li>Donos e gerentes definem cargos com permissões, patentes por distância, convites e os canais do Discord da empresa, e podem compartilhar uma imagem de recrutamento com QR code.</li>
<li>É uma beta: algumas coisas podem mudar. Conte o que achou no nosso <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Um botão fica <b>azul</b> quando aquilo está ligado no seu caminhão (motor funcionando, faróis acesos, reboque engatado, piloto automático ativo), então a fileira também serve de painel de status.</p>
<h3>Suas teclas</h3>
<p>Não há teclas para configurar: os botões chegam direto ao jogo, mesmo que a ação não tenha tecla. <b>Remapear teclas</b>, nas Configurações, é só para quando não dá (um cliente anterior ao 1.5.47, ou o plugin ainda não atualizado): aí eles vão como teclas, com as que você tem no jogo.</p>
<h3>Botões personalizados</h3>
<p><b>Adicionar botão</b> cria até 3 seus: dê um nome e aperte a tecla (combinações com Ctrl, Shift e Alt funcionam, assim como F1 a F24 e o teclado numérico). Depois associe a mesma tecla ao que quiser nos controles do jogo: bloqueio do diferencial, retarder, buzina, o rádio.</p>
<div class="tip"><p>No celular em pé, a botoeira é mais uma página do painel de informações: deslize até ela. O cliente precisa estar rodando com o jogo aberto; na demo os botões não fazem nada.</p></div>`,
  },
  ic: {
    recenterBtn: ['Centralizar', 'Volta para o seu caminhão e para o zoom de navegação.'],
    fullscreenBtn: ['Tela cheia', 'Esconde a barra de cima e as do celular.'],
    navToggleBtn: ['Modo navegação', 'O mapa gira com você e dá instruções.'],
    tilt3dBtn: ['Visão 3D', 'Visão inclinada, no modo navegação.'],
    waypointBtn: ['Waypoint', 'Toque nele e depois no mapa. Até 9.'],
    pipBtn: ["Janela flutuante", "Chrome e Edge no PC: uma janelinha com a próxima curva, a velocidade e a chegada que fica por cima do jogo (tela cheia sem bordas)."],
    commandsToggleBtn: ['Botoeira', 'Comandos do caminhão: faróis, motor, pisca-alerta e mais.'],
    convoyMsgBtn: ['Mensagem ao comboio', 'Mensagens rápidas, enquanto você está num comboio.'],
    panelToggleBtn: ['Painel de informações', 'Mostra ou esconde; escondido, o mini-HUD assume.'],
    poiBtn: ['Buscar por perto', 'Postos, descanso, oficinas, empresas e mais.'],
    dashBtn: ['Painel', 'Painel de instrumentos em tela cheia.'],
    settingsBtn: ['Configurações', 'Tudo o que está na lista acima.'],
    helpBtn: ['Tour rápido', 'Repete o tour guiado da tela.'],
    unitToggle: ['Unidades', 'Quilômetros ou milhas.'],
    langSelect: ['Idioma', 'Oito idiomas.'],
    modsBtn: ['Mods de mapa', 'Detectados pelo jogo, ou escolhidos à mão.'],
    convoyBtn: ['Comboio', 'Dirigir com amigos.'],
    discordBtn: ['Discord', 'A comunidade: ajuda, ideias e #jobs.'],
  },
  cmd: {
    cmdHazards: 'Pisca-alerta', cmdBeacon: 'Giroflex', cmdHandbrake: 'Freio de mão', cmdEngine: 'Motor',
    cmdTrailer: 'Reboque', cmdCamera: 'Câmera', cmdCruise: 'Cruise', cmdLights: 'Faróis',
    cmdHighBeam: 'Farol alto', cmdInfotainment: 'Infotainment', cmdLiftAxle: 'Eixo elevável', cmdWipers: 'Limpadores',
    add: 'Adicionar botão',
  },
};

GUIDE_TEXT.pl = {
  title: 'Przewodnik',
  lead: 'Wszystko, co potrafi Truck Dash, ekran po ekranie. Truck Dash to darmowy GPS i deska rozdzielcza do Euro Truck Simulator 2 i American Truck Simulator, na telefonie, tablecie albo drugim monitorze. Konto nie jest potrzebne.',
  openApp: 'Otwórz aplikację',
  demo: 'Wypróbuj demo',
  toc: 'Spis treści',
  backTop: 'Do góry',
  privacy: 'Prywatność',
  support: 'Wesprzyj',
  h: {
    start: 'Pierwsze kroki',
    status: 'Wskaźnik stanu',
    gps: 'GPS',
    panel: 'Panel informacji',
    dash: 'Deska rozdzielcza',
    buttons: 'Przyciski ciężarówki',
    settings: 'Ustawienia i górny pasek',
    devices: 'Kilka urządzeń naraz',
    convoy: 'Konwój (beta)',
    client: 'Klient na twoim PC',
    mapbuild: 'Zbuduj moją mapę: mody map, których nie mamy',
    overlay: 'Nakładka w grze',
    account: 'Twoje konto (opcjonalne)',
    vtc: 'Wirtualne firmy (beta)',
  },
  legend: { gps: 'Przyciski mapy', settings: 'Górny pasek' },
  cap: {
    map: 'Poziomo: mapa z trasą, panel informacji i przyciski ciężarówki.',
    phone: 'Tryb nawigacji na telefonie.',
    dash: 'Deska rozdzielcza na pełnym ekranie.',
    overlay: 'Nakładka nad ETS2: następny skręt, prędkość i limit, pozostały dystans oraz przyjazd w czasie rzeczywistym i według zegara gry.',
    mapbuild: 'Twoje mody map w oknie Konfiguracja i stan.',
  },
  b: {
    start: `
<ol>
<li>Pobierz klienta ze strony <a href="/">trucksim-dash.com</a> i uruchom <code>TruckDash.exe</code> na komputerze, na którym grasz. Działa w zasobniku systemowym, obok zegara.</li>
<li>Kliknij ikonę prawym przyciskiem, otwórz <b>Konfiguracja i stan</b> i kliknij <b>Zainstaluj wtyczkę</b> przy swojej grze. Jeśli gra była otwarta, uruchom ją ponownie.</li>
<li>Na telefonie otwórz <a href="/app/">trucksim-dash.com/app</a> i wpisz <b>kod parowania</b>, który pokazuje klient. Telefon nie musi być w tej samej sieci Wi-Fi.</li>
</ol>
<p>Nieużyty kod wygasa po 10 minutach. Po połączeniu sesja trwa, dopóki nie zamkniesz klienta.</p>
<h3>Ta sama sieć Wi-Fi: najmniejsze opóźnienie</h3>
<p>Konfiguracja i stan ma sekcję dla tej samej sieci Wi-Fi, z adresem lokalnym i kodem QR. Jeśli jest tam napisane, że jest wyłączony (tak jest po nowej instalacji), kliknij <b>Włącz</b>: wtedy Windows raz zapyta o zgodę w zaporze. Zeskanuj kod QR telefonem i gotowe: bez kodu parowania, a działa dalej nawet bez internetu. <b>Wyłącz</b> w tym samym miejscu zamyka go z powrotem.</p>
<div class="tip"><p>W przeglądarce telefonu użyj <b>Dodaj do ekranu głównego</b>: Truck Dash otworzy się wtedy na pełnym ekranie, jak aplikacja.</p></div>
<p>Nie masz gry pod ręką? <a href="/app/?demo=1">Demo</a> odtwarza trasę na prawdziwej mapie ATS.</p>`,
    status: `
<p>Wskaźnik w lewym górnym rogu aplikacji mówi, co się dzieje na każdym etapie:</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>Klient nie działa</b>: uruchom TruckDash.exe na komputerze albo sprawdź jego ikonę w zasobniku.</span></li>
<li><span class="dot"></span><span><b>Czekam na grę</b>: klient jest połączony; uruchom ETS2 albo ATS.</span></li>
<li><span class="dot bad"></span><span><b>Wtyczka nie zainstalowana</b>: gra działa, ale nie wysyła danych. Konfiguracja i stan, Zainstaluj wtyczkę, a potem uruchom grę ponownie.</span></li>
<li><span class="dot"></span><span><b>W menu</b>: wsiądź do ciężarówki i dane zaczną płynąć.</span></li>
<li><span class="dot ok"></span><span><b>Na żywo</b>: wszystko działa. Gdy gra jest wstrzymana, widać <b>Pauza</b>.</span></li>
<li><span class="dot bad"></span><span><b>Nieprawidłowy lub wygasły kod</b>: weź nowy z ikony w zasobniku, <b>Pokaż kod parowania</b>.</span></li>
</ul>`,
    gps: `
<p>Trasa do celu zlecenia rysuje się <b>sama</b>, gdy tylko weźmiesz zlecenie: szybkie zlecenia i giełda frachtów, w tym zlecenia z samochodami z Road Trip: Ford (klient 1.5.21 lub nowszy). Trasa uwzględnia twój wybór w Ustawieniach: najszybsza, jak GPS w grze, albo najkrótsza.</p>
<p>Jeśli zlecenie zaczyna się w innej firmie, najpierw prowadzi cię tam po ładunek albo naczepę, a trasa do dostawy zaczyna się po załadunku lub podpięciu.</p>
<p><b>Podsumowanie trasy</b> na dole mapy pokazuje pozostały dystans, pozostały czas i godzinę przyjazdu, z paskiem postępu, a jeśli dodasz przystanek, także odległość do najbliższego i godzinę dojazdu. Strzałka zwija je do cienkiego paska postępu (dotknij go, by otworzyć ponownie), a przycisk z przekreśloną trasą usuwa trasę z mapy. Przycisk z rozchodzącymi się strzałkami pokazuje inne trasy z miejsca, w którym jesteś, każdą w innym kolorze na mapie i z czasem przejazdu. Dotknij jednej, na liście albo na mapie, aby nią jechać, dopóki nie zmieni się cel.</p>
<h3>Tryb nawigacji</h3>
<p>Mapa obraca się zgodnie z kierunkiem jazdy i pokazuje wskazówki u góry, np. <i>Trzymaj się prawej na I-15 w kierunku Provo</i>. W Ustawieniach wybierzesz, jak blisko mapa za tobą podąża, albo włączysz przybliżenie automatyczne: dalej przy dużej prędkości, bliżej w mieście. Nadal możesz przybliżać dwoma palcami; przycisk wyśrodkowania przywraca widok.</p>
<p>Na skrzyżowaniach z kilkoma pasami pokazuje też, <b>których pasów użyć</b>: jedno pole na pas, ze strzałkami, a na niebiesko te, które prowadzą do twojego skrętu. Jeśli trasa prowadzi przez <b>prom lub pociąg</b>, mapa mówi który, podając port docelowy.</p>
<p>Pod manewrem pokazuje też <b>najbliższą sygnalizację świetlną</b> i <b>przejazd kolejowy</b>, gdy są blisko, z odległością (<i>Światła za 200 m</i>); nakładka w grze i overlay do OBS również. Pochodzą ze skrzyżowań mapy: mod, który przebudowuje skrzyżowanie, może niektóre pominąć. Można je wyłączyć w Ustawieniach.</p>
<p>Z włączoną w Setup opcją <b>Podążaj za GPS-em w grze</b> trasa prowadzi tam, dokąd GPS w grze. Truck Dash odczytuje to z najnowszego zapisu: jeśli zmienisz cel w GPS-ie, zapisz grę klawiszem <b>F5</b>. Mapa przypomni, gdy będzie trzeba. Ze zleceniem punkty trasy dodane w GPS-ie w grze (stacja paliw po drodze) stają się przystankami na twojej trasie, z niebieską pinezką: po ich dodaniu zapisz grę klawiszem <b>F5</b>.</p>
<h3>Punkty trasy</h3>
<p>Dotknij flagi, a potem miejsca na mapie, maksymalnie 9 przystanków. Aplikacja zapyta, czy ustawiłeś ten punkt także w GPS gry:</p>
<ul>
<li><b>Tak</b>: ETA gry już uwzględnia objazd, więc aplikacja tylko rysuje trasę przez ten punkt.</li>
<li><b>Nie</b>: aplikacja liczy własny dystans i czas przez ten punkt i pokazuje je jako <i>przez punkt trasy</i> pod ETA.</li>
</ul>
<h3>Szukaj w pobliżu</h3>
<p>Lupa znajduje stacje paliw, parkingi, serwisy, garaże, dealerów ciężarówek i wagi w pobliżu, albo dowolną firmę czy miasto. Dotknij wyniku, a trasa poprowadzi przez to miejsce. <b>Najbliższa stacja paliw</b> to jedno dotknięcie. W ATS <b>Atlas</b> pokazuje tablice turystyczne i ciekawe miejsca z Road Trip, widoczne też na mapie.</p>
<h3>Także na mapie</h3>
<ul>
<li><b>Niebieska linia</b> za ciężarówką pokazuje, gdzie jechałeś.</li>
<li>Z włączonym <b>Udostępniaj moją pozycję</b> widzisz innych kierowców Truck Dash na swojej mapie i pojawiasz się anonimowo na publicznej <a href="/live/">mapie na żywo</a>, razem z trasą, chyba że odznaczysz <b>Pokazuj też moją trasę na mapie na żywo</b>. Możesz to wyłączyć w Ustawieniach.</li>
<li><b>Mody map</b> mają własne mapy: ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia i TruckersMP. Aplikacja wykrywa je z gry, albo wybierasz jedną przyciskiem z puzzlem. Nie ma go na liście? Zobacz <a href="#mapbuild">Zbuduj moją mapę</a>.</li>
<li><b>DLC</b> (w Ustawieniach): odznacz DLC z mapami, których nie masz, a trasy ominą ich drogi. Jeśli nie da się ich objechać, trasa i tak przez nie poprowadzi i da znać. Z klientem 1.5.28 lub nowszym są odczytywane z gry automatycznie.</li>
</ul>
<p>Każdy przycisk mapy można przesunąć i zmienić jego rozmiar: przytrzymaj go na telefonie albo użyj <b>Przesuń przyciski</b> w Ustawieniach.</p>`,
    panel: `
<p>Obok mapy w poziomie, pod nią na telefonie trzymanym pionowo (przesuń w bok, by zobaczyć kolejne strony).</p>
<h3>Karta Dane</h3>
<ul>
<li>Prędkość, ograniczenie, numer drogi i prędkość tempomatu.</li>
<li>Paliwo, zasięg i średnie spalanie, mierzone na podstawie twojej jazdy po przejechaniu 15 km (do tego czasu wartość z gry).</li>
<li><b>Trasa</b>: start i cel, ładunek, ETA w czasie gry, <b>ETA rzeczywisty</b> w prawdziwych minutach, następne miasto, czas gry, termin zlecenia, następny odpoczynek z poziomem zmęczenia i zapłata. Zapłatę można też pokazać w twojej walucie.</li>
<li><b>Ciężarówka</b>: model, licznik, zużycie każdej części i ostrzeżenia, np. niskie ciśnienie powietrza, za wysoka temperatura wody lub oleju, słaby akumulator.</li>
<li><b>Sesja</b>: opłaty drogowe, mandaty oraz przeprawy promem lub pociągiem, z przyciskiem Resetuj.</li>
</ul>
<h3>Karta Zegary</h3>
<p>Prędkościomierz, obrotomierz z biegiem, pasek paliwa, licznik i zasięg.</p>
<h3>Mini-HUD</h3>
<p>Ukryj panel przyciskiem z trzema kreskami, a mapa zajmie cały ekran; prędkość i ograniczenie zostaną w rogu. W Ustawieniach wybierasz, co jeszcze pokazuje mini-HUD: paliwo, zasięg, ETA, pozostały dystans, następny odpoczynek ze zmęczeniem, tempomat, wskazówki GPS oraz dzień i godzinę w grze.</p>`,
    dash: `
<p>Przycisk z prędkościomierzem na górnym pasku otwiera deskę rozdzielczą na pełnym ekranie:</p>
<ul>
<li>Pasek trasy, który zaznacza, gdzie trzeba będzie odpocząć.</li>
<li>Czy zdążysz przed terminem, i zapłata za km.</li>
<li>Czy paliwa wystarczy do celu, oraz AdBlue.</li>
<li>Uszkodzenia każdej części ciężarówki i naczepy oraz ładunku.</li>
<li>Temperatura oleju, wody i hamulców, ciśnienie powietrza i oleju, napięcie akumulatora.</li>
<li>Kontrolki: światła, kierunkowskazy, światła awaryjne, kogut, wycieraczki, hamulec silnikowy, retarder, blokada mechanizmu różnicowego, hamulec ręczny, oś podnoszona i naczepa.</li>
<li>Podsumowanie sesji: przejechany dystans, czas za kierownicą, średnia i maksymalna prędkość, zużyte paliwo i zysk netto.</li>
</ul>
<p>S, M i L zmieniają rozmiar; X wraca do mapy.</p>
<h3>Style</h3>
<p>Menu na górze wybiera wygląd: <b>Nowoczesny</b> (karty), <b>Klasyczny</b> (18 wskaźników ze wskazówkami) i trzy w stylu kabin z gry: <b>Europejski</b> (dwa duże zegary z ekranem pośrodku), <b>Cyfrowy</b> (jeden cały ekran) i <b>Amerykański</b> (białe zegary z chromowanymi obwódkami). Wypełniają ekran w poziomie i w pionie, a na pasku 32:9 (np. 2560×720) trasa i ciężarówka dostają po panelu z boku.</p>
<h3>Na mapie</h3>
<p>W Ustawieniach <b>Deska na mapie</b> umieszcza deskę Europejską, Cyfrową lub Amerykańską w widoku GPS:</p>
<ul>
<li><b>Mapa na środku deski</b>: mapa zajmuje miejsce środkowego ekranu. <b>Mapa</b> i <b>Ekran</b> u góry przełączają między nimi; przesuń ekran w bok, żeby wrócić do mapy.</li>
<li><b>Mapa po lewej stronie deski</b> i <b>po prawej</b>: mapa zajmuje całą wysokość z jednej strony deski, jak duży ekran w niektórych ciężarówkach. <b>Mapa</b> i <b>Ekran</b> działają tak samo.</li>
</ul>
<h3>Na drugim ekranie</h3>
<p>Otwórz <a href="/dash/">trucksim-dash.com/dash</a> na innym urządzeniu (tablet, stary telefon, drugi monitor) i wpisz ten sam kod parowania. GPS i deska rozdzielcza mogą działać jednocześnie. W Ustawieniach jest przycisk <b>Skopiuj link do deski rozdzielczej</b>.</p>`,
    buttons: `
<p>Przycisk z padem na mapie otwiera rząd poleceń ciężarówki. Dotknij jednego, a klient na komputerze zrobi to w grze za ciebie.</p>`,
    settings: `
<p>Zębatka otwiera Ustawienia:</p>
<ul>
<li><b>Jednostki</b> (km lub mile) i <b>język</b>: English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Mini-HUD</b>: co pokazywać, gdy panel informacji jest ukryty.</li>
<li><b>Inni kierowcy w pobliżu</b>: udostępniaj swoją pozycję albo ukryj znaczniki innych. Gdy grasz na TruckersMP, gracze wokół ciebie pojawiają się na mapie z nazwą i kierunkiem jazdy (ich też możesz ukryć).</li>
<li><b>Przyciski mapy</b>: ciemny styl pasujący do mapy, przygaszanie podczas jazdy (wracają po dotknięciu) i <b>Przesuń przyciski</b>: przeciągnij dowolny przycisk lub panel, a jego róg, by zmienić rozmiar, z siatką i przyciskiem Przywróć.</li>
<li><b>Prawdziwa mapa bazowa</b>: wybrzeża, jeziora, rzeki, tereny zabudowane i granice pod drogami (około 1 MB więcej). Granice są prawdziwe i znikają przy przybliżaniu: z bliska miasto przy granicy może leżeć trochę po złej stronie.</li>
<li><b>Tryb lekki</b> dla starych telefonów i tabletów: lżejsze rysowanie i opcjonalnie bez wyznaczania trasy, by oszczędzić najwięcej pamięci.</li>
<li><b>Preferencja trasy</b>: najszybsza lub najkrótsza.</li>
<li><b>Przypomnienie o odpoczynku</b>: jak długo przed wymaganym odpoczynkiem (w czasie gry) odzywa się głos i pojawia się skrót do najbliższego parkingu, od 1 do 3 godzin.</li>
<li><b>Zapłata w twojej walucie</b>, obok € lub $ z gry.</li>
<li><b>Kolor linii trasy</b>: czerwony, niebieski lub zielony.</li>
<li><b>Przybliżenie mapy w trybie nawigacji</b>: stałe albo automatyczne, zależne od prędkości.</li>
<li><b>Wskazówki głosowe</b>: w trybie nawigacji zapowiadają każdy skręt z wyprzedzeniem i ponownie przy skręcie, a także przyjazd, bez nazw dróg. Na rondzie mówią, którym zjazdem zjechać, a także kiedy wjechać na prom lub pociąg.</li>
<li><b>Zmień klawisze</b> przycisków ciężarówki.</li>
<li><b>Deska rozdzielcza na innym urządzeniu</b>: skopiuj link.</li>
<li><b>Historia tras</b>: twoje dostawy, zapisane tylko na tym urządzeniu.</li>
<li><b>Zgłoś problem</b>, plan rozwoju i lista zmian.</li>
</ul>
<p>Na wąskim telefonie część przycisków z górnego paska przenosi się do Ustawień.</p>
<div class="tip"><p>Każda dostawa trafia też na kanał <b>#jobs</b> na naszym <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discordzie</a>: trasa, ciężarówka, ładunek, dystans i zapłata, bez nazwy i bez konta.</p></div>`,
    devices: `
<p>Otwórz Truck Dash na dowolnej liczbie urządzeń z tym samym <b>kodem parowania</b>: telefon w kabinie, tablet jako panel przycisków, PC obok gry. Wszystkie dzielą jedną trasę:</p>
<ul>
<li><b>Punkty trasy</b>: te, które dodasz, usuniesz lub osiągniesz na jednym urządzeniu, w ciągu sekundy pojawiają się na pozostałych. Postoje na tankowanie i odpoczynek też.</li>
<li><b>Ustawienia trasy</b>: <b>Najszybsza</b> lub <b>Najkrótszy dystans</b> i DLC mapy obowiązują na wszystkich urządzeniach naraz, więc wszystkie wyznaczają tę samą trasę.</li>
<li><b>Głos na jednym urządzeniu</b>: zaznacz <b>Odczytuj wskazówki</b> (Ustawienia, Wskazówki głosowe) na urządzeniu, którego chcesz słuchać. Pozostałe milkną i pokazują, gdzie jest głos, z przyciskiem <b>Czytaj tutaj</b>, żeby go przenieść. Gdy go wyłączysz, znów mówi każde urządzenie, na którym jest włączony.</li>
</ul>
<div class="tip"><p>Panele otwarte przez adres w tej samej sieci Wi-Fi dzielą to wszystko od klienta 1.5.35. Ze starszym klientem użyj kodu parowania na wszystkich urządzeniach.</p></div>`,
    convoy: `
<p>Jedź ze znajomymi i widzcie się nawzajem na mapie. Każdy ma własną grę i klienta: nie musicie być w tej samej sesji multiplayer.</p>
<ul>
<li>Otwórz przycisk konwoju na górnym pasku, wybierz pseudonim i <b>Utwórz konwój</b>, albo wpisz 6-znakowy kod znajomego i <b>Dołącz</b>. <b>Kopiuj link</b>, żeby wkleić go na Discordzie.</li>
<li>Członkowie pojawiają się na mapie i w rzędzie kart: jak daleko są, ich trasa i zapłata, jeśli zechcą ją pokazać.</li>
<li><b>Jedź za liderem</b>, i <b>Pokaż trasę</b>, żeby zobaczyć, dokąd ktoś jedzie.</li>
<li><b>Szybkie wiadomości</b> z mapy: Wszystko gra, Postój na następnym parkingu, Potrzebuję paliwa, Zostaję w tyle, Poczekajcie na mnie, Jedziemy.</li>
<li>Znajomi bez gry mogą otworzyć link i oglądać.</li>
<li>Jeśli chcesz, po zakończeniu konwoju podsumowanie trafi na Discorda Truck Dash. Potem nic nie jest przechowywane.</li>
</ul>
<p>Konwój wymaga połączenia przez internet (trucksim-dash.com/app z twoim kodem), a nie adresu w tej samej sieci Wi-Fi.</p>`,
    client: `
<p>Kliknij prawym przyciskiem ikonę w zasobniku, obok zegara:</p>
<ul>
<li><b>Konfiguracja i stan</b>: kod parowania, tryb tej samej sieci Wi-Fi (<b>Włącz</b>, potem adres i kod QR), wtyczka dla każdej gry (instalacje ze Steam są wykrywane same; <b>Dodaj folder gry</b> dla pozostałych) i opcje.</li>
<li><b>Opcje</b>: uruchamiaj z Windows (otwiera deskę rozdzielczą, gdy startuje gra), pokazuj trasę w profilu Discord, zamykaj Truck Dash razem z grą i otwieraj deskę rozdzielczą w przeglądarce przy starcie. Tam też wybierzesz język klienta (domyślnie taki jak w Windows).</li>
<li><b>Pokaż kod parowania</b>, oraz <b>Rozłącz</b>, które daje nowy kod.</li>
<li><b>Sprawdź aktualizacje</b>. Klient i aplikacja same też dają znać o nowej wersji.</li>
<li><b>Pokaż plik dziennika</b> i <b>Zgłoś problem</b>.</li>
</ul>
<div class="tip"><p>Coś nie działa? Zapytaj na naszym <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discordzie</a> i dołącz plik dziennika: większość problemów rozwiązujemy w kilku wiadomościach.</p></div>`,
    mapbuild: `
<p>Dla moda mapy, którego nie ma na naszych serwerach (takiego, którego nie mamy, nowszej wersji niż nasza albo połączenia, którego nie publikujemy), klient może zbudować mapę na twoim PC, z twojej gry i aktywnych modów. Potem aplikacja wyznacza trasy i prowadzi cię po niej jak po każdej innej mapie.</p>
<h3>Krok po kroku</h3>
<ol>
<li>Zagraj raz z modami, które chcesz: Truck Dash odczytuje z dziennika gry, które są aktywne, więc buduje te z twojej ostatniej sesji. Potem <b>zamknij grę</b>: budowanie mapy potrzebuje pamięci, której używa gra.</li>
<li>Kliknij prawym przyciskiem ikonę w zasobniku, obok zegara, i otwórz <b>Konfiguracja i stan</b>.</li>
<li>W części <b>Twoje mody map</b> kliknij <b>Zbuduj moją mapę</b>. Jeśli aplikacja widziała twoją ciężarówkę albo cel zlecenia poza mapą, ta część już o tym mówi, a klient daje też znać z zasobnika.</li>
<li>Poczekaj, aż okno pokaże kolejne kroki (pobieranie kreatora map, odczyt gry i modów, rysowanie mapy...). Zwykle trwa to około 5 minut i zajmuje około 7 GB pamięci, więcej przy wielu modach map; za pierwszym razem pobiera też kreator map (około 40 MB). <b>Anuluj</b> przerywa.</li>
<li>Gdy skończy, ta część pokazuje <i>Mapa zbudowana na tym PC</i> z liczbą miast. Otwórz grę i aplikację: z <b>Mody map</b> ustawionym na <b>Automatycznie</b> (przycisk z puzzlem) aplikacja sama używa tej mapy.</li>
</ol>
<h3>Gdzie ją widać</h3>
<ul>
<li>Na tym PC i na każdym telefonie lub tablecie w twojej sieci Wi-Fi w trybie tej samej sieci (zobacz <a href="#start">Pierwsze kroki</a>).</li>
<li>Telefon połączony kodem parowania z innego miejsca zostaje przy mapie z naszych serwerów.</li>
<li>Działa, dopóki aktywne są te same mody. Jeśli zmienisz mody map, okno zaproponuje zbudowanie jej od nowa.</li>
</ul>
<div class="tip"><p>Przerwało się? Otwarcie gry w trakcie zatrzymuje budowanie: zamknij grę i kliknij <b>Zbuduj moją mapę</b> jeszcze raz. Jeśli zabraknie pamięci, zamknij inne programy albo spróbuj profilu z mniejszą liczbą modów map. W każdej innej sprawie <b>Zgłoś problem</b> w menu zasobnika dołącza koniec dziennika kreatora.</p></div>`,
    overlay: `
<p>Małe okienko, które klient rysuje nad grą: to, co najważniejsze, bez odrywania wzroku od drogi. Tylko Windows, z grą w oknie lub w pełnym ekranie bez ramek.</p>
<ul>
<li><b>Prędkość i ograniczenie</b>, prosto z gry. Limit miga, gdy go przekroczysz.</li>
<li><b>Następny skręt i następne miasto</b>, <b>pozostały dystans</b> i <b>przyjazd</b> w czasie rzeczywistym. Pochodzą z pulpitu, więc miej go otwartego z trasą (telefon, tablet lub ten PC). Bez niego pozostały dystans bierze się z GPS gry. Na skrzyżowaniach z kilkoma pasami pod skrętem pojawiają się strzałki pasów, te dla twojego skrętu na niebiesko. Pod nimi najbliższa sygnalizacja świetlna i przejazd kolejowy, gdy są blisko, z odległością.</li>
<li><b>Przyjazd według zegara gry</b>, do porównania z terminem zlecenia. Działa bez pulpitu.</li>
<li><b>Postoje na paliwo i odpoczynek</b>: pasek od miejsca, w którym jesteś, do celu. Pomarańczowy odcinek pokazuje, gdzie zatankować, zanim skończy się paliwo, a fioletowy, gdzie zatrzymać się na sen. Bez odcinków dojedziesz bez postoju.</li>
<li><b>Najbliższe postoje</b>: jak daleko drogą są najbliższa stacja paliw i parking, z trasą lub bez, żeby widzieć to bez dotykania czegokolwiek (przydatne przy graniu przez Moonlight lub na jednym ekranie). Parking widać tylko z włączonym zmęczeniem. Te dane pochodzą z panelu, więc zostaw go otwartego (na telefonie, tablecie lub tym PC).</li>
</ul>
<h3>Włączanie</h3>
<p>W <b>Konfiguracja i stan</b>, sekcja <b>Nakładka w grze</b>, albo z menu ikony w zasobniku. W grze <b>Ctrl+Shift+O</b> ją pokazuje i ukrywa (żeby go zmienić, kliknij skrót w tej sekcji i naciśnij inny klawisz: klawisz F działa sam, a F8 i F9 nic w grze nie robią; litery i cyfry wymagają Ctrl, Alt lub Shift).</p>
<p>W tej samej sekcji ustawisz <b>położenie</b> (róg ekranu albo <b>Przesuń</b>, żeby przeciągnąć ją myszą w dowolne miejsce, także na inny monitor, a potem <b>Gotowe</b>), <b>rozmiar</b>, <b>krycie</b> i <b>co pokazuje</b>: następny skręt, prędkość i limit, tempomat, bieg, kierunek (N, NE...), numer drogi, pozostały dystans, obie godziny przyjazdu oraz postoje na paliwo i odpoczynek. Numer drogi przychodzi z pulpitu i tylko w ATS (znaki w ETS2 go nie mają). W trybie <b>Przesuń</b> zmienisz też rozmiar, ciągnąc prawy dolny róg albo kółkiem myszy. Jej teksty są w języku pulpitu.</p>
<div class="tip"><p>Nigdy nie zabiera grze fokusu, a kliknięcia przez nią przechodzą. Znika, gdy wychodzisz z gry albo ją pauzujesz. Z włączonymi wskazówkami głosowymi w Ustawieniach pulpitu pulpit mówi też o skrętach, gdy nakładka jest włączona.</p></div>
<div class="tip"><p>Streamujesz? Na <a href="/overlay/">trucksim-dash.com/overlay</a> zrobisz darmową nakładkę do OBS z tymi samymi opcjami: prędkość i limit, następny skręt, pozostały dystans i godziny przyjazdu. Skręt też pochodzi z pulpitu.</p></div>`,
    account: `
<p>Konto przechowuje historię twojej jazdy: każde zlecenie, które wykonasz, z trasą na mapie. Jest opcjonalne i darmowe, a cała reszta Truck Dash działa tak samo bez niego.</p>
<ol>
<li>Zaloguj się na <a href="/account/">trucksim-dash.com/account</a> przez Discord, Google albo e-mail i hasło. Przy e-mailu wysyłamy 6-cyfrowy kod do potwierdzenia adresu.</li>
<li>W kliencie otwórz <b>Konfiguracja i stan</b> i kliknij <b>Powiąż konto</b>. W przeglądarce otworzy się strona: potwierdź i klient jest powiązany.</li>
</ol>
<p>Od tej chwili każde zlecenie zapisuje się przy dostarczeniu lub anulowaniu: trasa pokolorowana według prędkości, dystans (z gry i zmierzony przez nas), zarobek, paliwo, opłaty drogowe, mandaty, uszkodzenia, czas jazdy i godziny snu, na czas czy spóźnione, oraz kraje lub stany, przez które jechałeś. Na koncie masz dziennik (z eksportem do CSV), statystyki dla każdej gry, rekordy i osiągnięcia. <b>Moje konto</b> w menu w zasobniku prowadzi prosto tam.</p>
<p>Strona <b>Mapa</b> rysuje wszystkie twoje trasy na mapie gry, według gry i roku. W grudniu i styczniu konto pokazuje też <b>twój rok</b>: kilometry, dni w trasie, dostawy, twoją mapę, ulubione, rekordy i osiągnięcia, z obrazkiem do udostępnienia.</p>
<h3>Warto wiedzieć</h3>
<ul>
<li>Nic nie jest zapisywane, dopóki nie powiążesz klienta. Twój profil jest prywatny, chyba że udostępnisz go publicznie w <b>Ustawieniach</b>.</li>
<li>Każdy przejazd ma własną stronę z własnym adresem: kliknij miasta przejazdu, aby ją otworzyć. Pokazuje trasę na mapie gry, prędkość po drodze, czasy, pieniądze i ciężarówkę, i sama się odświeża, dopóki przejazd trwa. Aby ją udostępnić, zaznacz tam <b>Każdy, kto ma link, może zobaczyć ten przejazd</b>; do tego czasu link działa tylko dla ciebie i zaakceptowanych obserwujących.</li>
<li>W <b>Obserwowanych</b> możesz obserwować innych kierowców po nazwie użytkownika. Muszą to zaakceptować, a osoby, które zaakceptujesz, widzą twoje trasy z przebiegiem, gdzie jesteś podczas jazdy i twoje osiągnięcia, nawet przy prywatnym profilu. Notatki zostają tylko twoje.</li>
<li>Jeśli dostarczysz zlecenie przy zamkniętym Truck Dash, nie widzimy dostarczenia i trasa jest oznaczona jako <b>niedokończona</b>. Możesz oznaczyć ją jako anulowaną, ale dostarczenie może zgłosić tylko gra.</li>
<li>Nie masz przez chwilę internetu? Nic nie ginie: klient zachowuje trasę i wysyła ją, gdy wrócisz do sieci.</li>
<li>Zlecenia z modem pieniędzy są oznaczone i nie wliczają się do sum pieniędzy.</li>
<li>W <b>Ustawieniach</b> możesz pobrać wszystkie swoje dane albo usunąć konto.</li>
</ul>`,
    vtc: `
<p>Wirtualna firma (VTC) to grupa kierowców, którzy jeżdżą pod jedną nazwą. W Truck Dash twoje dostawy liczą się dla firmy same: bez wypełniania dziennika i bez zrzutów ekranu. Potrzebne jest <a href="#account">konto</a> z połączonym klientem, a całość jest darmowa.</p>
<ol>
<li>Otwórz <a href="/vtc/">trucksim-dash.com/vtc</a> albo <b>VTC</b> na swoim koncie, żeby zobaczyć firmy. Złóż podanie na stronie firmy albo dołącz przez link z zaproszeniem. Możesz też założyć własną.</li>
<li>Od tej pory każde zlecenie dostarczone z klientem liczy się dla firmy: dystans, zapłata, godziny i trasa.</li>
</ol>
<h3>Dla firmy albo prywatnie</h3>
<p>Każde zlecenie liczy się dla firmy albo jest prywatne. Wybierasz to na stronie firmy (<b>Moje trasy liczą się dla</b>), a od klienta 1.5.50 także w menu w zasobniku, w oknie <b>Konfiguracja i stan</b> i na karcie trasy na pulpicie. Możesz to zmienić do dostawy. Z twoich prywatnych tras firma nie widzi nic, nawet tego, że jedziesz.</p>
<h3>Strona firmy</h3>
<ul>
<li><b>Przegląd</b>: kto jest w trasie, ostatnie wydarzenia, ranking miesiąca i osiągnięcia.</li>
<li><b>Członkowie</b>, <b>Ranking</b> i <b>Statystyki</b>: dystans, dostawy, godziny, punktualność, staranność, tony i spalanie (tylko ciężarówki), w tygodniu, miesiącu albo roku. Zlecenia z autem i autobusem też liczą się jako dostawy.</li>
<li><b>Trasy</b>: każda dostawa dla firmy, z trasą i tym, czy była jechana jako real czy race. Nietypowe (dużo więcej km niż w planie, prędkość, jakiej nie osiąga żadna ciężarówka) trafiają do kolejki do sprawdzenia i firma decyduje.</li>
<li><b>Mapa</b>: wszystko, co firma dostarczyła, jeden kolor na kierowcę.</li>
<li><b>Na żywo</b>: kto teraz jedzie dla firmy, z trasą. Firma wybiera, czy ta mapa jest publiczna, bez nazw czy z nazwami, a każdy kierowca może zniknąć z publicznej w <b>Ustawieniach</b>. Kierowcy pojawiają się z klientem 1.5.50.</li>
</ul>
<h3>Wydarzenia</h3>
<p>Karta <b>Wydarzenia</b> na stronie firmy ma konwoje i zbiórki, które firma planuje: kiedy, gdzie się spotykacie i dokąd jedziecie, na TruckersMP albo w trybie dla jednego gracza. Odpowiedz <b>Idę</b>, <b>Może</b> albo <b>Nie mogę</b>, a przez <b>Dodaj do kalendarza</b> pojawią się w twojej aplikacji kalendarza.</p>
<ul>
<li>Udział liczy się po zleceniu: zlecenie dla firmy z miasta zbiórki do miasta docelowego, wzięte od 60 minut przed do 90 minut po starcie. Dostarczenie go liczy się jako dostawa. Nic więcej nie trzeba robić.</li>
<li>Każde wydarzenie ma konwój Truck Dash: <b>Otwórz konwój</b> otwiera mapę z jego kodem, a pierwszy, kto dołączy, go zaczyna.</li>
<li>Od klienta 1.5.51 pulpit pokazuje najbliższe wydarzenie na karcie <b>Wydarzenie firmy</b>, od 24 godzin przed do końca: odliczanie, <b>Jedź do miejsca zbiórki</b> (ustawia trasę do firmy, przy której jest zbiórka) i <b>Otwórz konwój</b>. Jeśli twoje zlecenia liczą się jako prywatne, karta o tym mówi, bo zlecenie z wydarzenia liczy się tylko dla firmy. Windows przypomina 30 minut wcześniej. Wydarzeń, na które odpowiedziałeś <b>Nie mogę</b>, tam nie ma.</li>
</ul>
<h3>Warto wiedzieć</h3>
<ul>
<li>Dołączenie do firmy sprawia, że twój profil jest publiczny, dopóki jesteś członkiem. Po odejściu wraca do poprzedniego ustawienia.</li>
<li>Właściciele i menedżerowie ustawiają role z uprawnieniami, rangi według dystansu, zaproszenia i kanały Discorda firmy oraz mogą udostępnić obrazek rekrutacyjny z kodem QR.</li>
<li>To wersja beta: coś może się zmienić. Napisz nam, co myślisz, na naszym <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Przycisk robi się <b>niebieski</b>, gdy dana rzecz jest włączona w ciężarówce (silnik pracuje, światła włączone, naczepa podpięta, tempomat ustawiony), więc rząd przycisków służy też jako panel stanu.</p>
<h3>Twoje klawisze</h3>
<p>Nie ma klawiszy do ustawiania: przyciski trafiają prosto do gry, nawet gdy czynność nie ma przypisanego klawisza. <b>Zmień klawisze</b> w Ustawieniach jest tylko na wypadek, gdy to niemożliwe (klient starszy niż 1.5.47 albo jeszcze nie zaktualizowana wtyczka): wtedy idą jako naciśnięcia klawiszy, tych, które masz w grze.</p>
<h3>Własne przyciski</h3>
<p><b>Dodaj przycisk</b> tworzy do 3 własnych: nadaj nazwę i naciśnij klawisz (działają kombinacje z Ctrl, Shift i Alt, a także F1 do F24 i klawiatura numeryczna). Potem przypisz ten sam klawisz do czegokolwiek w sterowaniu gry: blokady mechanizmu różnicowego, retardera, klaksonu, radia.</p>
<div class="tip"><p>Na telefonie trzymanym pionowo przyciski ciężarówki są kolejną stroną panelu informacji: przesuń do niej. Klient musi działać przy otwartej grze; w demo przyciski nic nie robią.</p></div>`,
  },
  ic: {
    recenterBtn: ['Wyśrodkuj', 'Wraca do ciężarówki i do twojego przybliżenia nawigacji.'],
    fullscreenBtn: ['Pełny ekran', 'Ukrywa górny pasek i paski telefonu.'],
    navToggleBtn: ['Tryb nawigacji', 'Mapa obraca się z tobą i daje wskazówki.'],
    tilt3dBtn: ['Widok 3D', 'Pochylony widok, w trybie nawigacji.'],
    waypointBtn: ['Punkt trasy', 'Dotknij, a potem dotknij mapy. Do 9.'],
    pipBtn: ["Pływające okno", "Chrome i Edge na PC: małe okno z następnym skrętem, prędkością i godziną przyjazdu, które zostaje nad grą (pełny ekran bez ramki)."],
    commandsToggleBtn: ['Przyciski ciężarówki', 'Polecenia: światła, silnik, awaryjne i więcej.'],
    convoyMsgBtn: ['Wiadomość do konwoju', 'Szybkie wiadomości, gdy jesteś w konwoju.'],
    panelToggleBtn: ['Panel informacji', 'Pokazuje lub ukrywa; po ukryciu działa mini-HUD.'],
    poiBtn: ['Szukaj w pobliżu', 'Paliwo, parkingi, serwisy, firmy i więcej.'],
    dashBtn: ['Deska rozdzielcza', 'Wskaźniki na pełnym ekranie.'],
    settingsBtn: ['Ustawienia', 'Wszystko z listy powyżej.'],
    helpBtn: ['Krótki przewodnik', 'Ponownie pokazuje przewodnik po ekranie.'],
    unitToggle: ['Jednostki', 'Kilometry lub mile.'],
    langSelect: ['Język', 'Osiem języków.'],
    modsBtn: ['Mody map', 'Wykryte z gry albo wybrane ręcznie.'],
    convoyBtn: ['Konwój', 'Jazda ze znajomymi.'],
    discordBtn: ['Discord', 'Społeczność: pomoc, pomysły i #jobs.'],
  },
  cmd: {
    cmdHazards: 'Awaryjne', cmdBeacon: 'Kogut', cmdHandbrake: 'Hamulec ręczny', cmdEngine: 'Silnik',
    cmdTrailer: 'Naczepa', cmdCamera: 'Kamera', cmdCruise: 'Tempomat', cmdLights: 'Światła',
    cmdHighBeam: 'Światła drogowe', cmdInfotainment: 'Infotainment', cmdLiftAxle: 'Oś podnoszona', cmdWipers: 'Wycieraczki',
    add: 'Dodaj przycisk',
  },
};

GUIDE_TEXT.tr = {
  title: 'Kullanım kılavuzu',
  lead: 'Truck Dash ile yapabileceğin her şey, ekran ekran. Truck Dash, Euro Truck Simulator 2 ve American Truck Simulator için telefonda, tablette veya ikinci bir monitörde çalışan ücretsiz bir GPS ve gösterge panelidir. Hesap gerekmez.',
  openApp: 'Uygulamayı aç',
  demo: 'Demoyu dene',
  toc: 'İçindekiler',
  backTop: 'Başa dön',
  privacy: 'Gizlilik',
  support: 'Destekle',
  h: {
    start: 'Başlarken',
    status: 'Durum göstergesi',
    gps: 'GPS',
    panel: 'Bilgi paneli',
    dash: 'Gösterge paneli',
    buttons: 'Kamyon düğme kutusu',
    settings: 'Ayarlar ve üst çubuk',
    devices: 'Aynı anda birden fazla cihaz',
    convoy: 'Konvoy (beta)',
    client: 'Bilgisayarındaki istemci',
    mapbuild: 'Haritamı oluştur: bizde olmayan harita modları',
    overlay: 'Oyun içi katman',
    account: 'Hesabın (isteğe bağlı)',
    vtc: 'Sanal şirketler (beta)',
  },
  legend: { gps: 'Harita düğmeleri', settings: 'Üst çubuk' },
  cap: {
    map: 'Yatay: rotalı harita, bilgi paneli ve düğme kutusu.',
    phone: 'Telefonda navigasyon modu.',
    dash: 'Tam ekran gösterge paneli.',
    overlay: 'ETS2 üzerinde katman: sonraki dönüş, hız ve sınır, kalan mesafe, gerçek saatle ve oyun saatiyle varış.',
    mapbuild: 'Kurulum ve durum içinde harita modların.',
  },
  b: {
    start: `
<ol>
<li>İstemciyi <a href="/">trucksim-dash.com</a> adresinden indir ve oyunu oynadığın bilgisayarda <code>TruckDash.exe</code> dosyasını çalıştır. Saatin yanındaki sistem tepsisinde durur.</li>
<li>Tepsi simgesine sağ tıkla, <b>Kurulum ve durum</b> penceresini aç ve oyunun için <b>Eklentiyi yükle</b> düğmesine tıkla. Oyun açıksa yeniden başlat.</li>
<li>Telefonunda <a href="/app/">trucksim-dash.com/app</a> adresini aç ve istemcinin gösterdiği <b>eşleştirme kodunu</b> yaz. Telefonun aynı Wi-Fi ağında olması gerekmez.</li>
</ol>
<p>Kod kullanılmazsa 10 dakika sonra geçersiz olur. Bağlandıktan sonra oturum, istemciyi kapatana kadar sürer.</p>
<h3>Aynı Wi-Fi: en düşük gecikme</h3>
<p>Kurulum ve durum penceresinde aynı Wi-Fi için yerel bir adres ve bir QR kod içeren bir bölüm var. Kapalı olduğunu söylüyorsa (yeni kurulum böyle başlar) <b>Aç</b>'a tıkla: Windows o zaman güvenlik duvarı için bir kez izin ister. QR kodu telefonla tara ve hazırsın: eşleştirme kodu yok, internet kesilse bile çalışmaya devam eder. Aynı yerdeki <b>Kapat</b> onu yeniden kapatır.</p>
<div class="tip"><p>Telefonun tarayıcısında <b>Ana ekrana ekle</b> seçeneğini kullan: Truck Dash artık bir uygulama gibi tam ekran açılır.</p></div>
<p>Oyun yanında değil mi? <a href="/app/?demo=1">Demo</a>, gerçek ATS haritasında bir yolculuk oynatır.</p>`,
    status: `
<p>Uygulamanın sol üstündeki gösterge her adımda ne olduğunu söyler:</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>İstemci çalışmıyor</b>: bilgisayarında TruckDash.exe dosyasını çalıştır veya tepsideki simgesine bak.</span></li>
<li><span class="dot"></span><span><b>Oyun bekleniyor</b>: istemci bağlı; ETS2 veya ATS'yi aç.</span></li>
<li><span class="dot bad"></span><span><b>Eklenti yüklü değil</b>: oyun açık ama veri göndermiyor. Kurulum ve durum, Eklentiyi yükle, sonra oyunu yeniden başlat.</span></li>
<li><span class="dot"></span><span><b>Menüde</b>: kamyona bin, veriler gelmeye başlar.</span></li>
<li><span class="dot ok"></span><span><b>Canlı</b>: her şey yolunda. Oyun duraklatıldığında <b>Duraklatıldı</b> yazar.</span></li>
<li><span class="dot bad"></span><span><b>Geçersiz veya süresi dolmuş kod</b>: tepsi simgesinden yenisini al, <b>Eşleştirme kodunu göster</b>.</span></li>
</ul>`,
    gps: `
<p>Bir iş aldığın anda, işin varış noktasına giden rota <b>otomatik olarak</b> çizilir: hızlı işler ve yük pazarı, Road Trip: Ford'daki araba taşıma işleri de dahil (istemci 1.5.21 veya daha yenisi). Rota, Ayarlar'daki tercihine uyar: oyunun GPS'i gibi en hızlı veya en kısa.</p>
<p>İş başka bir firmada başlıyorsa, rota önce yükü ya da dorseyi almak için seni oraya götürür; teslimat rotası yükleme bitince ya da dorse bağlanınca başlar.</p>
<p>Haritanın altındaki <b>rota özeti</b> kalan mesafeyi, kalan süreyi ve varış saatini bir ilerleme çubuğuyla gösterir; bir durak eklediysen sonraki durağa kalan mesafeyi ve varış saatini de gösterir. Ok onu ince bir ilerleme çubuğuna küçültür (tekrar açmak için çubuğa dokun); üstü çizili rota düğmesi ise rotayı haritadan kaldırır. Ayrılan oklu düğme bulunduğun yerden diğer rotaları gösterir; her biri haritada kendi renginde ve ne kadar sürdüğüyle. Hedef değişene kadar izlemek için listede ya da haritada birine dokun.</p>
<h3>Navigasyon modu</h3>
<p>Harita gidiş yönünle birlikte döner ve üstte <i>I-15 üzerinden Provo yönüne sağdan devam et</i> gibi yönlendirmeler gösterir. Ne kadar yakından takip edeceğini Ayarlar'da seçersin ya da otomatiğe bırakırsın: hızlıyken daha uzak, şehirde daha yakın. İki parmakla yakınlaştırmaya devam edebilirsin; ortalama düğmesi seni geri getirir.</p>
<p>Birden fazla şeritli kavşaklarda <b>hangi şeritlerin uygun olduğunu</b> da gösterir: her şerit için oklarıyla bir kutu, dönüşüne götürenler mavi. Rota <b>feribot ya da tren</b> kullanıyorsa hangisi olduğunu varış limanının adıyla söyler.</p>
<p>Yönlendirmenin altında, yakın olduklarında <b>bir sonraki trafik ışığını</b> ve <b>hemzemin geçidi</b> de mesafesiyle gösterir (<i>200 m sonra trafik ışığı</i>); oyun içi katman ve OBS overlay'i de gösterir. Haritadaki kavşaklardan gelirler: bir kavşağı yeniden yapan bir mod bazılarını atlayabilir. Ayarlar'dan kapatabilirsin.</p>
<p>Setup'ta <b>Oyun içi GPS'i takip et</b> açıksa rota, oyun içi GPS'in gittiği yere gider. Truck Dash bunu son kaydından okur: GPS'i değiştirirsen <b>F5</b> ile kaydet. Gerektiğinde harita hatırlatır. Bir işin varken oyun içi GPS'e eklediğin ara noktalar (yoldaki bir benzinlik) rotanda mavi iğneyle durak olur: ekledikten sonra <b>F5</b> ile kaydet.</p>
<h3>Ara noktalar</h3>
<p>Bayrağa, sonra haritada bir yere dokun; en fazla 9 durak. Uygulama, bu noktayı oyunun kendi GPS'inde de işaretleyip işaretlemediğini sorar:</p>
<ul>
<li><b>Evet</b>: oyunun varış süresi sapmayı zaten hesaba katar; uygulama yalnızca rotayı oradan geçirerek çizer.</li>
<li><b>Hayır</b>: uygulama o noktadan geçen kendi mesafe ve süresini hesaplar ve varış sürelerinin altında <i>ara nokta üzerinden</i> olarak gösterir.</li>
</ul>
<h3>Yakında ara</h3>
<p>Büyüteç yakınındaki benzin istasyonlarını, dinlenme alanlarını, servisleri, garajları, kamyon bayilerini ve kantarları, ya da herhangi bir şirketi veya şehri bulur. Bir sonuca dokun, rota oradan geçsin. <b>En yakın benzin istasyonu</b> tek dokunuş. ATS’de <b>Atlas</b>, Road Trip’in turist panolarını ve ilgi çekici yerlerini listeler; bunlar haritada da görünür.</p>
<h3>Haritada ayrıca</h3>
<ul>
<li>Kamyonun arkasındaki <b>mavi çizgi</b> geçtiğin yolu gösterir.</li>
<li><b>Konumumu paylaş</b> açıkken haritanda diğer Truck Dash sürücülerini görürsün ve herkese açık <a href="/live/">canlı haritada</a> anonim bir sürücü olarak, rotanla birlikte görünürsün (<b>Rotamı da canlı haritada göster</b> işaretini kaldırmadıkça). Ayarlar'dan kapatabilirsin.</li>
<li><b>Harita modlarının</b> kendi haritaları var: ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia ve TruckersMP. Uygulama bunları oyundan algılar ya da yapboz düğmesiyle kendin seçersin. Listede yok mu? <a href="#mapbuild">Haritamı oluştur</a> bölümüne bak.</li>
<li><b>DLC'ler</b> (Ayarlar'da): sahip olmadığın harita DLC'lerinin işaretini kaldır, rotalar onların yollarından kaçınır. Başka yol yoksa rota yine de kullanır ve bunu söyler. İstemci 1.5.28 veya daha yenisiyle oyunundan kendiliğinden okunur.</li>
</ul>
<p>Tüm harita düğmeleri taşınabilir ve boyutları değiştirilebilir: telefonda birine uzun bas ya da Ayarlar'da <b>Düğmeleri taşı</b> seçeneğini kullan.</p>`,
    panel: `
<p>Yatayda haritanın yanında, telefon dikken haritanın altında (diğer sayfalar için yana kaydır).</p>
<h3>Veriler sekmesi</h3>
<ul>
<li>Hız, hız sınırı, yol numarası ve hız sabitleyici hızı.</li>
<li>Yakıt, menzil ve ortalama tüketim; 15 km sürdükten sonra kendi sürüşünden ölçülür (o zamana kadar oyunun değeri).</li>
<li><b>Yolculuk</b>: çıkış ve varış, yük, oyun içi varış, gerçek dakikalarla <b>gerçek varış</b>, sonraki şehir, oyun saati, iş teslim süresi, yorgunluğunla birlikte sonraki mola ve iş ücreti. Ücret kendi para biriminde de gösterilebilir.</li>
<li><b>Kamyon</b>: model, kilometre sayacı, her parçanın aşınması ve düşük hava basıncı, yüksek su veya yağ sıcaklığı, zayıf akü gibi uyarılar.</li>
<li><b>Oturum</b>: ödenen geçiş ücretleri, cezalar ve feribot ya da tren yolculukları; sıfırlama düğmesiyle.</li>
</ul>
<h3>Göstergeler sekmesi</h3>
<p>Hız göstergesi, vitesle birlikte devir saati, yakıt çubuğu, kilometre sayacı ve menzil.</p>
<h3>Mini-HUD</h3>
<p>Paneli üç çizgili düğmeyle gizle, harita tüm ekranı kaplasın; hızın ve hız sınırı bir köşede kalır. Mini-HUD'un başka neler göstereceğini Ayarlar'da seçersin: yakıt, menzil, varış süresi, kalan mesafe, yorgunlukla sonraki mola, hız sabitleyici, GPS yönlendirmeleri ve oyundaki gün ve saat.</p>`,
    dash: `
<p>Üst çubuktaki gösterge düğmesi tam ekran bir gösterge paneli açar:</p>
<ul>
<li>Nerede dinlenmen gerekeceğini işaretleyen bir rota çubuğu.</li>
<li>Teslim süresine göre erken mi geç mi kaldığın ve km başına ücret.</li>
<li>Yakıtın varışa yetip yetmediği ve AdBlue.</li>
<li>Kamyon ve dorsenin her parçasının hasarı ve yük hasarı.</li>
<li>Yağ, su ve fren sıcaklıkları, hava ve yağ basıncı, akü voltajı.</li>
<li>Uyarı lambaları: farlar, sinyaller, dörtlüler, tepe lambası, silecekler, motor freni, retarder, diferansiyel kilidi, el freni, kaldırma dingili ve dorse.</li>
<li>Oturum toplamları: sürülen mesafe, direksiyonda geçen süre, ortalama ve azami hız, harcanan yakıt ve net kazanç.</li>
</ul>
<p>S, M ve L boyutu değiştirir; X haritaya döner.</p>
<h3>Stiller</h3>
<p>Üstteki menü görünümü seçer: <b>Modern</b> (kartlar), <b>Klasik</b> (18 ibreli gösterge) ve oyundaki kabinler tarzında üç tane: <b>Avrupa</b> (ortada ekranlı iki büyük gösterge), <b>Dijital</b> (tek bir tam ekran) ve <b>Amerikan</b> (krom çerçeveli beyaz göstergeler). Yatayda ve dikeyde ekranı doldururlar; 32:9 bir şeritte (2560×720 gibi) yolculuk ve tır her iki yanda birer panel alır.</p>
<h3>Haritada</h3>
<p>Ayarlar'daki <b>Haritada gösterge paneli</b>, Avrupa, Dijital veya Amerikan paneli GPS görünümüne koyar:</p>
<ul>
<li><b>Harita gösterge panelinin ortasında</b>: harita orta ekranın yerini alır. Üstteki <b>Harita</b> ve <b>Ekran</b> ikisi arasında geçiş yapar; haritaya dönmek için ekranı yana kaydır.</li>
<li><b>Harita gösterge panelinin solunda</b> ve <b>sağında</b>: harita, bazı tırlardaki büyük ekran gibi panelin bir yanında tam boy durur. <b>Harita</b> ve <b>Ekran</b> aynı şekilde çalışır.</li>
</ul>
<h3>İkinci ekranda</h3>
<p>Başka bir cihazda (tablet, eski bir telefon, ikinci monitör) <a href="/dash/">trucksim-dash.com/dash</a> adresini aç ve aynı eşleştirme kodunu yaz. GPS ve gösterge paneli aynı anda çalışabilir. Ayarlar'da <b>Panel bağlantısını kopyala</b> düğmesi var.</p>`,
    buttons: `
<p>Haritadaki oyun kolu düğmesi bir sıra kamyon komutu açar. Birine dokun, bilgisayarındaki istemci bunu oyunda senin yerine yapar.</p>`,
    settings: `
<p>Dişli düğmesi Ayarlar'ı açar:</p>
<ul>
<li><b>Birimler</b> (km veya mil) ve <b>dil</b>: English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Mini-HUD</b>: bilgi paneli gizliyken ne gösterileceği.</li>
<li><b>Yakındaki diğer sürücüler</b>: konumunu paylaş ya da diğerlerinin işaretlerini gizle. TruckersMP'de oynarken etrafındaki oyuncular adları ve gittikleri yönle haritada görünür (onları da gizleyebilirsin).</li>
<li><b>Harita düğmeleri</b>: haritaya uyan koyu stil, sürerken soluklaştırma (dokununca geri gelir) ve <b>Düğmeleri taşı</b>: herhangi bir düğmeyi veya paneli sürükle, köşesinden boyutunu değiştir; ızgara ve Sıfırla ile.</li>
<li><b>Gerçek altlık harita</b>: yolların altında kıyı şeridi, göller, nehirler, yerleşim alanları ve sınırlar (yaklaşık 1 MB daha). Sınırlar gerçek sınırlardır ve yakınlaştırınca kaybolur: yakından bakınca sınırdaki bir şehir biraz yanlış tarafta görünebilir.</li>
<li><b>Hafif mod</b> eski telefonlar ve tabletler için: daha hafif çizim ve istersen hiç rota hesaplamadan, en fazla belleği korumak için.</li>
<li><b>Rota tercihi</b>: en hızlı veya en kısa.</li>
<li><b>Mola uyarısı</b>: mola zamanından ne kadar önce (oyun saatiyle) sesin ve en yakın dinlenme alanına giden kısayolun geleceği, 1 ile 3 saat arası.</li>
<li><b>Kendi para biriminde ücret</b>, oyunun € veya $ değerinin yanında.</li>
<li><b>Rota çizgisi rengi</b>: kırmızı, mavi veya yeşil.</li>
<li><b>Navigasyon modunda harita yakınlaştırması</b>: sabit ya da hızına göre otomatik.</li>
<li><b>Sesli yönlendirme</b>: navigasyon modunda her dönüşü önceden ve dönüşte tekrar, ayrıca varışı, yol adları olmadan söyler. Türkçede cihazının sesini kullanır. Döner kavşaklarda hangi çıkıştan çıkacağını, feribota ya da trene ne zaman bineceğini de söyler.</li>
<li>Düğme kutusu için <b>Tuş ata</b>.</li>
<li><b>Başka bir cihazda gösterge paneli</b>: bağlantısını kopyala.</li>
<li><b>Yolculuk geçmişi</b>: teslimatların, yalnızca bu cihazda saklanır.</li>
<li><b>Sorun bildir</b>, yol haritası ve sürüm notları.</li>
</ul>
<p>Dar bir telefonda üst çubuktaki bazı düğmeler Ayarlar'a taşınır.</p>
<div class="tip"><p>Her teslimat ayrıca <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> sunucumuzdaki <b>#jobs</b> kanalında paylaşılır: rota, kamyon, yük, mesafe ve ücret; isim veya hesap olmadan.</p></div>`,
    devices: `
<p>Truck Dash'i aynı <b>eşleştirme kodu</b> ile istediğin kadar cihazda aç: kabindeki telefon, buton kutusu olarak bir tablet, oyunun yanındaki PC. Hepsi aynı yolculuğu paylaşır:</p>
<ul>
<li><b>Ara noktalar</b>: bir cihazda eklediğin, sildiğin veya ulaştığın ara noktalar bir saniye içinde diğerlerinde de görünür. Yakıt ve mola durakları da.</li>
<li><b>Rota ayarları</b>: <b>En hızlı</b> veya <b>En kısa mesafe</b> ve harita DLC'lerin tüm cihazlarda aynı anda geçerli olur, böylece hepsi aynı rotayı hesaplar.</li>
<li><b>Ses tek cihazda</b>: duymak istediğin cihazda <b>Yol tariflerini seslendir</b> seçeneğini işaretle (Ayarlar, Sesli yönlendirme). Diğerleri susar ve sesin nerede olduğunu gösterir; sesi almak için <b>Burada oku</b> düğmesi vardır. Kapatırsan, sesi açık olan her cihaz yeniden konuşur.</li>
</ul>
<div class="tip"><p>Aynı Wi-Fi adresiyle açılan paneller tüm bunları istemci 1.5.35'ten itibaren paylaşır. Daha eski bir istemciyle tüm cihazlarda eşleştirme kodunu kullan.</p></div>`,
    convoy: `
<p>Arkadaşlarınla sür ve birbirinizi haritada görün. Herkes kendi oyununu ve istemcisini kullanır: aynı çok oyunculu oturumda olmanız gerekmez.</p>
<ul>
<li>Üst çubuktaki konvoy düğmesini aç, bir takma ad seç ve <b>Konvoy oluştur</b>, ya da bir arkadaşının 6 karakterli kodunu yaz ve <b>Katıl</b>. <b>Bağlantıyı kopyala</b> ve Discord'a yapıştır.</li>
<li>Üyeler haritada ve bir kart sırasında görünür: sana olan uzaklıkları, yolculukları ve paylaşmayı seçerlerse ücretleri.</li>
<li><b>Lideri takip et</b> ve birinin nereye gittiğini görmek için <b>Rotayı göster</b>.</li>
<li>Haritadan <b>hızlı mesajlar</b>: Her şey yolunda, Sonraki dinlenme alanında dur, Yakıt lazım, Geride kalıyorum, Beni bekleyin, Hadi gidelim.</li>
<li>Oyunu olmayan arkadaşlar bağlantıyı açıp izleyebilir.</li>
<li>İstersen konvoy bittiğinde Truck Dash Discord'unda bir özet paylaşılır. Sonrasında hiçbir şey saklanmaz.</li>
</ul>
<p>Konvoy, aynı Wi-Fi adresi değil, internet bağlantısı (eşleştirme koduyla trucksim-dash.com/app) gerektirir.</p>`,
    client: `
<p>Saatin yanındaki tepsi simgesine sağ tıkla:</p>
<ul>
<li><b>Kurulum ve durum</b>: eşleştirme kodu, aynı Wi-Fi modu (<b>Aç</b>, sonra adresi ve QR kodu), her oyun için eklenti (Steam kurulumları kendiliğinden bulunur; diğerleri için <b>Oyun klasörü ekle</b>) ve seçenekler.</li>
<li><b>Seçenekler</b>: Windows ile başlat (oyun başlayınca gösterge panelini açar), yolculuğunu Discord profilinde göster, oyun kapanınca Truck Dash'i kapat ve açılışta gösterge panelini tarayıcıda aç. İstemcinin dili de oradan seçilir (seçmezsen Windows'unkini kullanır).</li>
<li><b>Eşleştirme kodunu göster</b> ve sana yeni bir kod veren <b>Bağlantıyı kes</b>.</li>
<li><b>Güncellemeleri denetle</b>. İstemci ve uygulama yeni bir sürüm çıktığında da haber verir.</li>
<li><b>Günlük dosyasını göster</b> ve <b>Sorun bildir</b>.</li>
</ul>
<div class="tip"><p>Bir şey çalışmıyor mu? <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> sunucumuzda sor ve günlük dosyasını ekle: sorunların çoğu birkaç mesajda çözülür.</p></div>`,
    mapbuild: `
<p>Sunucularımızda olmayan bir harita modu için (bizde olmayan bir mod, bizimkinden yeni bir sürüm ya da yayınlamadığımız bir birleşim), istemci haritayı oyunundan ve etkin modlarından senin bilgisayarında oluşturabilir. Sonra uygulama o haritada da her haritada olduğu gibi rota çizer ve seni yönlendirir.</p>
<h3>Adım adım</h3>
<ol>
<li>İstediğin modlarla bir kez oyna: Truck Dash hangilerinin etkin olduğunu oyunun günlüğünden okur, yani son oturumundaki modları oluşturur. Sonra <b>oyunu kapat</b>: haritayı oluşturmak oyunun kullandığı belleğe ihtiyaç duyar.</li>
<li>Saatin yanındaki tepsi simgesine sağ tıkla ve <b>Kurulum ve durum</b>'u aç.</li>
<li><b>Harita modların</b> bölümünde <b>Haritamı oluştur</b>'a tıkla. Uygulama tırını ya da işinin varış yerini haritanın dışında gördüyse bu bölüm bunu zaten söyler, istemci de tepsiden haber verir.</li>
<li>Kurulum ve durum her adımı gösterirken bekle (harita oluşturucu indiriliyor, oyun ve modların okunuyor, harita çiziliyor...). Genellikle 5 dakika kadar sürer ve 7 GB kadar bellek kullanır, çok harita moduyla daha fazla; ilk seferde harita oluşturucuyu da indirir (40 MB kadar). <b>İptal</b> durdurur.</li>
<li>Bitince bölümde şehir sayısıyla birlikte <i>harita bu bilgisayarda oluşturuldu</i> yazar. Oyunu ve uygulamayı aç: <b>Harita modları</b> <b>Otomatik</b> ise (yapboz düğmesi) uygulama bu haritayı kendiliğinden kullanır.</li>
</ol>
<h3>Nerede görünür</h3>
<ul>
<li>O bilgisayarda ve aynı Wi-Fi modunda Wi-Fi ağındaki her telefon ya da tablette (bkz. <a href="#start">Başlarken</a>).</li>
<li>Başka bir yerden eşleştirme koduyla bağlanan telefon, sunucularımızdaki haritayla devam eder.</li>
<li>Aynı modlar etkin olduğu sürece kullanılır. Harita modlarını değiştirirsen Kurulum ve durum yeniden oluşturmayı önerir.</li>
</ul>
<div class="tip"><p>Durdu mu? Oluşturma sırasında oyunu açmak işlemi durdurur: oyunu kapat ve yeniden <b>Haritamı oluştur</b>'a tıkla. Bellek yetmezse başka programları kapat ya da daha az harita modu olan bir profil dene. Başka her şey için tepsi menüsündeki <b>Sorun bildir</b>, harita oluşturucunun günlüğünün sonunu da ekler.</p></div>`,
    overlay: `
<p>İstemcinin oyunun üzerine çizdiği küçük bir kutu: gözünü yoldan ayırmadan önemli bilgiler. Yalnızca Windows'ta, oyun pencerede veya kenarlıksız tam ekrandayken.</p>
<ul>
<li><b>Hız ve hız sınırı</b>, doğrudan oyundan. Sınırı aşınca sınır işareti yanıp söner.</li>
<li><b>Sonraki dönüş ve sonraki şehir</b>, <b>kalan mesafe</b> ve gerçek saatle <b>varış</b>. Bunlar panodan gelir, bu yüzden panoyu bir rotayla açık tut (telefon, tablet veya bu PC). Pano yoksa kalan mesafe oyunun kendi GPS'inden gelir. Birden fazla şeritli kavşaklarda dönüşün altında şerit okları çıkar; senin dönüşünün okları mavidir. Altında, yakın olduklarında bir sonraki trafik ışığı ve hemzemin geçit, mesafesiyle birlikte.</li>
<li><b>Oyun saatine göre varış</b>, işin teslim süresiyle karşılaştırmak için. Bu, pano olmadan da çalışır.</li>
<li><b>Yakıt ve mola durakları</b>: bulunduğun yerden varış noktasına kadar bir çubuk. Turuncu bant, depo bitmeden nerede yakıt alman gerektiğini, mor bant da uyumak için nerede durman gerektiğini gösterir. Bant yoksa durmadan varırsın.</li>
<li><b>En yakın istasyon ve mola yeri</b>: en yakın yakıt istasyonu ve dinlenme alanının yol üzerinden uzaklığı, rotalı ya da rotasız; hiçbir şeye dokunmadan görürsün (Moonlight ile oynarken veya tek ekranda işe yarar). Dinlenme alanı yalnızca yorgunluk açıkken görünür. Bu bilgiler panelden gelir, o yüzden paneli açık bırak (telefonda, tablette veya bu bilgisayarda).</li>
</ul>
<h3>Açmak için</h3>
<p><b>Kurulum ve durum</b> içinde <b>Oyun içi katman</b> bölümünden ya da tepsi menüsünden. Oyunda <b>Ctrl+Shift+O</b> onu gösterir ve gizler (değiştirmek için o bölümdeki kısayola tıkla ve başka bir tuşa bas: F tuşları tek başına çalışır, F8 ve F9 oyunda bir şey yapmaz; harfler ve rakamlar Ctrl, Alt ya da Shift ile kullanılır).</p>
<p>Aynı bölümde <b>konumunu</b> (bir köşe ya da fareyle istediğin yere, başka bir monitöre bile sürüklemek için <b>Taşı</b>, sonra <b>Tamam</b>), <b>boyutunu</b>, <b>opaklığını</b> ve <b>neyi gösterdiğini</b> seçersin: sonraki dönüş, hız ve sınır, hız sabitleyici, vites, yön (K, KD...), yol numarası, kalan mesafe, iki varış saati, yakıt ve mola durakları. Yol numarası panodan gelir ve yalnızca ATS'de vardır (ETS2 tabelalarında yok). <b>Taşı</b> modunda sağ alt köşeden ya da fare tekerleğiyle boyutunu da değiştirebilirsin. Yazıları panonun dilini izler.</p>
<div class="tip"><p>Oyunun odağını asla almaz ve tıklamalar içinden geçer. Oyundan çıkınca ya da oyunu duraklatınca gizlenir. Panonun Ayarlar'ında sesli yönlendirme açıksa, katman açıkken pano dönüşleri de söyler.</p></div>
<div class="tip"><p>Yayın mı yapıyorsun? <a href="/overlay/">trucksim-dash.com/overlay</a> adresinde aynı seçeneklerle OBS için ücretsiz bir overlay hazırlarsın: hız ve sınır, sonraki dönüş, kalan mesafe ve varış saatleri. Dönüş burada da panelden gelir.</p></div>`,
    account: `
<p>Bir hesap sürüş geçmişini saklar: sürdüğün her iş, haritadaki rotasıyla. İsteğe bağlı ve ücretsizdir; Truck Dash'in geri kalanı hesapsız da aynı şekilde çalışır.</p>
<ol>
<li><a href="/account/">trucksim-dash.com/account</a> adresinde Discord, Google veya bir e-posta ve şifreyle giriş yap. E-postayla giriş yaparsan adresi doğrulamak için 6 haneli bir kod göndeririz.</li>
<li>İstemcide <b>Kurulum ve durum</b>u aç ve <b>Hesap bağla</b>ya tıkla. Tarayıcıda bir sayfa açılır: onayla, istemci bağlanmış olur.</li>
</ol>
<p>Bundan sonra her iş teslim ettiğinde veya iptal ettiğinde kaydedilir: hıza göre renklendirilmiş rota, mesafe (oyununki ve bizim ölçtüğümüz), kazanç, yakıt, geçiş ücretleri, cezalar, hasar, sürüş süresi ve uyku saatleri, zamanında mı geç mi, ve geçtiğin ülkeler veya eyaletler. Hesabında seyir defteri (CSV dışa aktarma ile), her oyun için istatistikler, rekorlar ve başarımlar var. Sistem tepsisi menüsündeki <b>Hesabım</b> seni oraya götürür.</p>
<p><b>Harita</b> sayfası, sürdüğün tüm seferleri oyuna ve yıla göre oyunun haritasına çizer. Aralık ve ocakta hesabın ayrıca <b>yılını</b> gösterir: kilometreler, yoldaki günler, teslimatlar, haritan, favorilerin, rekorların ve başarımların, paylaşmak için bir görselle.</p>
<h3>Bilmekte fayda var</h3>
<ul>
<li>İstemciyi bağlayana kadar hiçbir şey kaydedilmez. Profilin, <b>Ayarlar</b>'dan herkese açık yapmadığın sürece gizlidir.</li>
<li>Her seferin kendi adresi olan bir sayfası var: açmak için seferin şehirlerine tıkla. Oyunun haritasında rotayı, yol boyunca hızı, süreleri, parayı ve kamyonu gösterir ve sefer sürerken kendiliğinden güncellenir. Paylaşmak için orada <b>Bağlantıya sahip herkes bu seferi görebilir</b> kutusunu işaretle; o zamana kadar bağlantı yalnızca sende ve kabul ettiğin takipçilerde çalışır.</li>
<li><b>Takip</b> bölümünden diğer sürücüleri kullanıcı adıyla takip edebilirsin. Onaylamaları gerekir; kabul ettiğin kişiler profilin gizli olsa bile seferlerini rotalarıyla, sürerken nerede olduğunu ve başarımlarını görür. Notların sende kalır.</li>
<li>Bir işi Truck Dash kapalıyken teslim edersen teslimatı göremeyiz ve sefer <b>tamamlanmadı</b> olarak görünür. İptal edildi olarak işaretleyebilirsin, ama teslimatı yalnızca oyun bildirebilir.</li>
<li>Bir süre internetin mi yok? Hiçbir şey kaybolmaz: istemci seferi saklar ve bağlantı gelince gönderir.</li>
<li>Para modu kullanılan işler işaretlenir ve para toplamlarına katılmaz.</li>
<li><b>Ayarlar</b>'dan tüm verilerini indirebilir veya hesabını silebilirsin.</li>
</ul>`,
    vtc: `
<p>Sanal şirket (VTC), aynı isimle sürüş yapan bir sürücü grubudur. Truck Dash'te teslimatların kendiliğinden şirketin için sayılır: doldurulacak kayıt defteri yok, ekran görüntüsü yok. İstemcisi bağlı bir <a href="#account">hesap</a> gerekir ve ücretsizdir.</p>
<ol>
<li>Şirketleri görmek için <a href="/vtc/">trucksim-dash.com/vtc</a> adresini ya da hesabındaki <b>VTC</b> bağlantısını aç. Bir şirketin sayfasından başvur ya da bir davet bağlantısıyla katıl. Kendi şirketini de kurabilirsin.</li>
<li>Bundan sonra istemciyle teslim ettiğin her iş şirket için sayılır: mesafe, ödeme, saatler ve rota.</li>
</ol>
<h3>Şirket için ya da kişisel</h3>
<p>Her iş şirket için sayılır ya da kişiseldir. Bunu şirket sayfasında seçersin (<b>Seferlerim şuraya sayılır</b>); istemci 1.5.50'den itibaren sistem tepsisi menüsünde, <b>Kurulum ve durum</b> penceresinde ve panodaki sefer kartında da seçebilirsin. Teslim edene kadar değiştirebilirsin. Şirket kişisel seferlerinden hiçbir şey görmez, sürüş yaptığını bile.</p>
<h3>Şirket sayfası</h3>
<ul>
<li><b>Genel bakış</b>: kim yolda, son olaylar, ayın sıralaması ve başarımlar.</li>
<li><b>Üyeler</b>, <b>Sıralama</b> ve <b>İstatistikler</b>: mesafe, teslimatlar, saatler, zamanında teslim, özen, ton ve yakıt tüketimi (yalnızca kamyon), haftalık, aylık ya da yıllık. Araba ve otobüs işleri de teslimat sayılır.</li>
<li><b>Seferler</b>: şirket için yapılan her teslimat, rotası ve gerçekçi mi yarış mı sürüldüğüyle. Olağandışı olanlar (planlanandan çok daha fazla km, hiçbir kamyonun ulaşamayacağı bir hız) inceleme sırasına düşer ve şirket karar verir.</li>
<li><b>Harita</b>: şirketin teslim ettiği her şey, her sürücüye bir renk.</li>
<li><b>Canlı</b>: şu anda şirket için kimin sürdüğü, seferiyle birlikte. Şirket bu haritanın herkese açık olup olmayacağını, isimsiz ya da isimli, seçer; her sürücü <b>Ayarlar</b> bölümünden herkese açık haritadan çıkabilir. Sürücüler istemci 1.5.50 ile görünür.</li>
</ul>
<h3>Etkinlikler</h3>
<p>Şirket sayfasındaki <b>Etkinlikler</b> sekmesinde şirketin planladığı konvoylar ve buluşmalar var: ne zaman, nerede buluşulacağı ve nereye gidileceği, TruckersMP'de ya da tek oyunculu. <b>Geliyorum</b>, <b>Belki</b> ya da <b>Gelemem</b> diye cevap ver; <b>Takvime ekle</b> ile takvim uygulamanda görünürler.</p>
<ul>
<li>Katılım iş üzerinden sayılır: buluşma şehrinden varış şehrine şirket için bir iş, başlangıçtan 60 dakika önce ile 90 dakika sonra arasında alınmış. Teslim edersen teslim edildi sayılır. Başka bir şey yapmana gerek yok.</li>
<li>Her etkinliğin bir Truck Dash konvoyu var: <b>Konvoyu aç</b> haritayı onun koduyla açar, ilk katılan konvoyu başlatır.</li>
<li>İstemci 1.5.51'den itibaren pano bir sonraki etkinliği <b>Şirket etkinliği</b> kartında gösterir, 24 saat öncesinden bitene kadar: geri sayım, <b>Buluşma noktasına git</b> (rotayı buluşmanın olduğu şirkete koyar) ve <b>Konvoyu aç</b>. İşlerin kişisel sayılıyorsa kart bunu söyler, çünkü etkinlik işi sadece şirket için sayılır. Windows 30 dakika önce hatırlatır. <b>Gelemem</b> dediğin etkinlikler görünmez.</li>
</ul>
<h3>Bilmekte fayda var</h3>
<ul>
<li>Bir şirkete katılmak, üye olduğun sürece profilini herkese açık yapar. Ayrıldığında önceki haline döner.</li>
<li>Sahipler ve yöneticiler yetkili görevleri, mesafeye göre rütbeleri, davetleri ve şirketin Discord kanallarını ayarlar; QR kodlu bir işe alım görseli de paylaşabilirler.</li>
<li>Bu bir beta: bazı şeyler değişebilir. Ne düşündüğünü <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> sunucumuzda anlat.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Bir düğme, o şey kamyonunda açıkken <b>maviye</b> döner (motor çalışıyor, farlar açık, dorse bağlı, hız sabitleyici ayarlı); yani sıra aynı zamanda bir durum paneli.</p>
<h3>Tuşların</h3>
<p>Ayarlanacak tuş yok: düğmeler, eyleme tuş atanmamış olsa bile doğrudan oyuna ulaşır. Ayarlar'daki <b>Tuş ata</b> yalnızca bu mümkün olmadığında işe yarar (1.5.47'den eski bir istemci ya da henüz güncellenmemiş eklenti): o zaman oyundaki tuşlarınla tuş basışı olarak gider.</p>
<h3>Özel düğmeler</h3>
<p><b>Düğme ekle</b> ile kendine ait en fazla 3 düğme oluştur: bir ad ver ve tuşa bas (Ctrl, Shift ve Alt kombinasyonları, F1-F24 ve sayısal tuş takımı çalışır). Sonra aynı tuşu oyunun kontrollerinde istediğin şeye ata: diferansiyel kilidi, retarder, korna, radyo.</p>
<div class="tip"><p>Telefon dikken düğme kutusu bilgi panelinin bir sayfasıdır: ona kaydır. İstemci, oyun açıkken çalışıyor olmalı; demoda düğmeler bir şey yapmaz.</p></div>`,
  },
  ic: {
    recenterBtn: ['Ortala', 'Kamyonuna ve navigasyon yakınlaştırmana döner.'],
    fullscreenBtn: ['Tam ekran', 'Üst çubuğu ve telefonun çubuklarını gizler.'],
    navToggleBtn: ['Navigasyon modu', 'Harita seninle döner ve yön gösterir.'],
    tilt3dBtn: ['3B görünüm', 'Eğik görünüm, navigasyon modunda.'],
    waypointBtn: ['Ara nokta', 'Dokun, sonra haritaya dokun. En fazla 9.'],
    pipBtn: ["Yüzen pencere", "PC’de Chrome ve Edge: bir sonraki dönüş, hız ve varış saatini gösteren, oyunun üstünde kalan küçük bir pencere (kenarlıksız tam ekran)."],
    commandsToggleBtn: ['Düğme kutusu', 'Kamyon komutları: farlar, motor, dörtlüler ve daha fazlası.'],
    convoyMsgBtn: ['Konvoy mesajı', 'Konvoydayken hızlı mesajlar.'],
    panelToggleBtn: ['Bilgi paneli', 'Gösterir veya gizler; gizliyken mini-HUD devreye girer.'],
    poiBtn: ['Yakında ara', 'Yakıt, dinlenme, servis, şirketler ve daha fazlası.'],
    dashBtn: ['Gösterge paneli', 'Tam ekran göstergeler.'],
    settingsBtn: ['Ayarlar', 'Yukarıdaki listedeki her şey.'],
    helpBtn: ['Hızlı tur', 'Ekranın tanıtım turunu yeniden gösterir.'],
    unitToggle: ['Birimler', 'Kilometre veya mil.'],
    langSelect: ['Dil', 'Sekiz dil.'],
    modsBtn: ['Harita modları', 'Oyundan algılanır veya elle seçilir.'],
    convoyBtn: ['Konvoy', 'Arkadaşlarla sürüş.'],
    discordBtn: ['Discord', 'Topluluk: yardım, fikirler ve #jobs.'],
  },
  cmd: {
    cmdHazards: 'Dörtlüler', cmdBeacon: 'Tepe lambası', cmdHandbrake: 'El freni', cmdEngine: 'Motor',
    cmdTrailer: 'Dorse', cmdCamera: 'Kamera', cmdCruise: 'Hız sabitleyici', cmdLights: 'Farlar',
    cmdHighBeam: 'Uzun farlar', cmdInfotainment: 'Bilgi-eğlence', cmdLiftAxle: 'Kaldırma dingili', cmdWipers: 'Silecekler',
    add: 'Düğme ekle',
  },
};

GUIDE_TEXT.ru = {
  title: 'Руководство',
  lead: 'Всё, что умеет Truck Dash, экран за экраном. Truck Dash — бесплатный GPS и панель приборов для Euro Truck Simulator 2 и American Truck Simulator на телефоне, планшете или втором мониторе. Аккаунт не нужен.',
  openApp: 'Открыть приложение',
  demo: 'Попробовать демо',
  toc: 'Содержание',
  backTop: 'Наверх',
  privacy: 'Конфиденциальность',
  support: 'Поддержать',
  h: {
    start: 'Начало работы',
    status: 'Индикатор состояния',
    gps: 'GPS',
    panel: 'Панель информации',
    dash: 'Панель приборов',
    buttons: 'Кнопки грузовика',
    settings: 'Настройки и верхняя панель',
    devices: 'Несколько устройств сразу',
    convoy: 'Конвой (бета)',
    client: 'Клиент на вашем ПК',
    mapbuild: 'Собрать мою карту: моды карт, которых у нас нет',
    overlay: 'Оверлей в игре',
    account: 'Ваш аккаунт (необязательно)',
    vtc: 'Виртуальные компании (бета)',
  },
  legend: { gps: 'Кнопки на карте', settings: 'Верхняя панель' },
  cap: {
    map: 'Горизонтально: карта с маршрутом, панель информации и кнопки грузовика.',
    phone: 'Режим навигации на телефоне.',
    dash: 'Панель приборов на весь экран.',
    overlay: 'Оверлей поверх ETS2: следующий поворот, скорость и ограничение, оставшееся расстояние и прибытие по реальному времени и по часам игры.',
    mapbuild: 'Ваши моды карт в окне «Настройка и состояние».',
  },
  b: {
    start: `
<ol>
<li>Скачайте клиент с <a href="/">trucksim-dash.com</a> и запустите <code>TruckDash.exe</code> на ПК, где вы играете. Он работает в области уведомлений, рядом с часами.</li>
<li>Щёлкните значок правой кнопкой, откройте <b>Настройка и состояние</b> и нажмите <b>Установить плагин</b> для своей игры. Если игра была открыта, перезапустите её.</li>
<li>На телефоне откройте <a href="/app/">trucksim-dash.com/app</a> и введите <b>код сопряжения</b>, который показывает клиент. Телефону не обязательно быть в той же сети Wi-Fi.</li>
</ol>
<p>Неиспользованный код истекает через 10 минут. После подключения сессия длится, пока вы не закроете клиент.</p>
<h3>Та же сеть Wi-Fi: минимальная задержка</h3>
<p>В окне «Настройка и состояние» есть раздел для той же сети Wi-Fi с локальным адресом и QR-кодом. Если там написано, что он выключен (так бывает после новой установки), нажмите <b>Включить</b>: тогда Windows один раз спросит разрешение в брандмауэре. Отсканируйте QR-код телефоном, и всё: без кода сопряжения, и работает даже без интернета. <b>Выключить</b> там же снова его закрывает.</p>
<div class="tip"><p>В браузере телефона выберите <b>Добавить на главный экран</b>: Truck Dash будет открываться на весь экран, как приложение.</p></div>
<p>Игры нет под рукой? <a href="/app/?demo=1">Демо</a> показывает рейс на настоящей карте ATS.</p>`,
    status: `
<p>Индикатор в левом верхнем углу приложения показывает, что происходит на каждом шаге:</p>
<ul class="chips">
<li><span class="dot bad"></span><span><b>Клиент не запущен</b>: запустите TruckDash.exe на ПК или проверьте его значок в области уведомлений.</span></li>
<li><span class="dot"></span><span><b>Ожидание игры</b>: клиент подключён; откройте ETS2 или ATS.</span></li>
<li><span class="dot bad"></span><span><b>Плагин не установлен</b>: игра открыта, но данные не приходят. «Настройка и состояние», «Установить плагин», затем перезапустите игру.</span></li>
<li><span class="dot"></span><span><b>В меню</b>: сядьте в грузовик, и данные начнут поступать.</span></li>
<li><span class="dot ok"></span><span><b>Онлайн</b>: всё в порядке. Когда игра на паузе, видно <b>Пауза</b>.</span></li>
<li><span class="dot bad"></span><span><b>Неверный или истёкший код</b>: получите новый через значок, <b>Показать код сопряжения</b>.</span></li>
</ul>`,
    gps: `
<p>Маршрут до пункта назначения заказа рисуется <b>автоматически</b>, как только вы берёте заказ: быстрые заказы и биржа грузов, включая перевозку автомобилей из Road Trip: Ford (клиент 1.5.21 или новее). Он учитывает ваш выбор в настройках: самый быстрый, как GPS в игре, или самый короткий.</p>
<p>Если заказ начинается в другой компании, маршрут сначала ведёт туда за грузом или прицепом, а маршрут до доставки начинается после погрузки или сцепки.</p>
<p><b>Сводка маршрута</b> внизу карты показывает оставшееся расстояние, оставшееся время и время прибытия с полосой прогресса, а если вы добавили остановку, то и расстояние до ближайшей и время прибытия на неё. Стрелка сворачивает её в тонкую полосу прогресса (нажмите на полосу, чтобы развернуть), а кнопка с перечёркнутым маршрутом убирает маршрут с карты. Кнопка с расходящимися стрелками показывает другие маршруты от места, где вы находитесь, каждый своим цветом на карте и со временем в пути. Нажмите на маршрут в списке или на карте, чтобы ехать по нему, пока не сменится пункт назначения.</p>
<h3>Режим навигации</h3>
<p>Карта поворачивается по направлению движения и показывает подсказки сверху, например <i>Держитесь правее на I-15 в сторону Provo</i>. Насколько близко она следует за вами, выбирается в настройках, или включите автоматический масштаб: дальше на скорости, ближе в городе. Масштабировать двумя пальцами по-прежнему можно; кнопка центрирования вернёт вид.</p>
<p>На перекрёстках с несколькими полосами она также показывает, <b>какие полосы подходят</b>: по клетке на полосу со стрелками, и синим те, что ведут к вашему повороту. Если маршрут идёт через <b>паром или поезд</b>, карта говорит, какой именно, по названию порта прибытия.</p>
<p>Под манёвром она также показывает <b>ближайший светофор</b> и <b>железнодорожный переезд</b>, когда они близко, с расстоянием (<i>Светофор через 200 м</i>); оверлей в игре и оверлей для OBS тоже. Они берутся из перекрёстков карты: мод, который перестраивает перекрёсток, может пропустить некоторые. Их можно выключить в Настройках.</p>
<p>Если в Setup включено <b>Следовать за GPS в игре</b>, маршрут ведёт туда же, куда GPS в игре. Truck Dash читает это из последнего сохранения: если вы изменили цель GPS, сохранитесь клавишей <b>F5</b>. Карта напомнит, когда нужно. С заказом точки маршрута, добавленные в GPS в игре (заправка по пути), становятся остановками вашего маршрута с синей меткой: после добавления сохранитесь клавишей <b>F5</b>.</p>
<h3>Путевые точки</h3>
<p>Нажмите на флажок, затем на место на карте, до 9 остановок. Приложение спросит, поставили ли вы эту точку и в GPS игры:</p>
<ul>
<li><b>Да</b>: ETA игры уже учитывает объезд, приложение только рисует маршрут через точку.</li>
<li><b>Нет</b>: приложение само считает расстояние и время через точку и показывает их как <i>через путевую точку</i> под ETA.</li>
</ul>
<h3>Найти рядом</h3>
<p>Лупа находит заправки, стоянки для отдыха, сервисы, гаражи, дилеров грузовиков и весовые пункты рядом с вами, а также любую компанию или город. Нажмите на результат, и маршрут пройдёт через это место. <b>Ближайшая заправка</b> находится одним нажатием. В ATS раздел <b>Атлас</b> показывает туристические стенды и достопримечательности Road Trip, они видны и на карте.</p>
<h3>Ещё на карте</h3>
<ul>
<li><b>Синяя линия</b> за грузовиком показывает, где вы проехали.</li>
<li>С включённым <b>Делиться моей позицией</b> вы видите других водителей Truck Dash на своей карте и анонимно отображаетесь на публичной <a href="/live/">живой карте</a>, вместе с вашим маршрутом, если не снять галочку <b>Показывать и мой маршрут на живой карте</b>. Это отключается в настройках.</li>
<li>У <b>модов карт</b> свои карты: ProMods, Coast to Coast, ProMods Canada, Western/Eastern Canada Expansion, ATS Expansion, Reforma, RusMap, Roextended, Grand Utopia и TruckersMP. Приложение определяет их по игре, или вы выбираете вручную кнопкой с пазлом. Нет в списке? См. <a href="#mapbuild">Собрать мою карту</a>.</li>
<li><b>DLC</b> (в Настройках): снимите отметки с картографических DLC, которых у вас нет, и маршруты будут объезжать их дороги. Если объезда нет, маршрут всё равно пройдёт по ним и предупредит. С клиентом 1.5.28 и новее они читаются из игры сами.</li>
</ul>
<p>Любую кнопку на карте можно переместить и изменить её размер: удерживайте её на телефоне или выберите <b>Переместить кнопки</b> в настройках.</p>`,
    panel: `
<p>Рядом с картой в горизонтальном положении, под ней на телефоне в вертикальном (листайте вбок, чтобы увидеть другие страницы).</p>
<h3>Вкладка «Данные»</h3>
<ul>
<li>Скорость, ограничение скорости, номер дороги и скорость круиз-контроля.</li>
<li>Топливо, запас хода и средний расход, измеренный по вашей езде после первых 15 км (до этого значение из игры).</li>
<li><b>Рейс</b>: откуда и куда, груз, ETA по игровому времени, <b>ETA (реальное)</b> в настоящих минутах, следующий город, игровое время, срок заказа, следующий отдых с уровнем усталости и оплата. Оплату можно показывать и в вашей валюте.</li>
<li><b>Грузовик</b>: модель, одометр, износ каждой детали и предупреждения: низкое давление воздуха, высокая температура воды или масла, слабый аккумулятор.</li>
<li><b>Сессия</b>: оплаченные платные дороги, штрафы и поездки на пароме или поезде, с кнопкой сброса.</li>
</ul>
<h3>Вкладка «Приборы»</h3>
<p>Спидометр, тахометр с передачей, полоса топлива, одометр и запас хода.</p>
<h3>Мини-HUD</h3>
<p>Скройте панель кнопкой с тремя полосками, и карта займёт весь экран; скорость и ограничение останутся в углу. В настройках вы выбираете, что ещё показывает мини-HUD: топливо, запас хода, ETA, оставшееся расстояние, следующий отдых с усталостью, круиз-контроль, подсказки GPS и день и время в игре.</p>`,
    dash: `
<p>Кнопка со спидометром на верхней панели открывает панель приборов на весь экран:</p>
<ul>
<li>Полоса маршрута, на которой отмечено, где придётся отдохнуть.</li>
<li>Опережение или опоздание относительно срока заказа и оплата за км.</li>
<li>Хватит ли топлива до места назначения, и AdBlue.</li>
<li>Повреждения каждой детали грузовика и прицепа, и повреждение груза.</li>
<li>Температура масла, воды и тормозов, давление воздуха и масла, напряжение аккумулятора.</li>
<li>Индикаторы: фары, поворотники, аварийка, маячок, дворники, моторный тормоз, ретардер, блокировка дифференциала, ручник, подъёмная ось и прицеп.</li>
<li>Итоги сессии: пройденное расстояние, время за рулём, средняя и максимальная скорость, израсходованное топливо и чистый доход.</li>
</ul>
<p>S, M и L меняют размер; крестик возвращает к карте.</p>
<h3>Стили</h3>
<p>Меню вверху выбирает вид: <b>Современный</b> (карточки), <b>Классический</b> (18 стрелочных приборов) и три в духе кабин из игры: <b>Европейский</b> (два больших прибора с экраном посередине), <b>Цифровой</b> (один большой экран) и <b>Американский</b> (белые приборы в хромированных ободках). Они занимают весь экран в горизонтальном и вертикальном положении, а на полосе 32:9 (например, 2560×720) у поездки и грузовика появляется по панели по бокам.</p>
<h3>На карте</h3>
<p>В Настройках пункт <b>Приборная панель на карте</b> показывает Европейскую, Цифровую или Американскую панель в окне GPS:</p>
<ul>
<li><b>Карта в середине панели</b>: карта занимает место центрального экрана. <b>Карта</b> и <b>Экран</b> вверху переключают между ними; смахните экран в сторону, чтобы вернуться к карте.</li>
<li><b>Карта слева на панели</b> и <b>справа</b>: карта во всю высоту с одной стороны панели, как большой экран в некоторых грузовиках. <b>Карта</b> и <b>Экран</b> работают так же.</li>
</ul>
<h3>На втором экране</h3>
<p>Откройте <a href="/dash/">trucksim-dash.com/dash</a> на другом устройстве (планшет, старый телефон, второй монитор) и введите тот же код сопряжения. GPS и панель приборов могут работать одновременно. В настройках есть кнопка <b>Скопировать ссылку на панель</b>.</p>`,
    buttons: `
<p>Кнопка с геймпадом на карте открывает ряд команд грузовика. Нажмите одну, и клиент на ПК сделает это в игре за вас.</p>`,
    settings: `
<p>Шестерёнка открывает настройки:</p>
<ul>
<li><b>Единицы</b> (км или мили) и <b>язык</b>: English, Español, Deutsch, Français, Português, Polski, Türkçe, Русский.</li>
<li><b>Мини-HUD</b>: что показывать, когда панель информации скрыта.</li>
<li><b>Другие водители рядом</b>: делиться своей позицией или скрыть метки других. Если вы играете в TruckersMP, игроки рядом с вами появляются на карте с именем и направлением движения (их тоже можно скрыть).</li>
<li><b>Кнопки на карте</b>: тёмный стиль под цвет карты, приглушение во время езды (возвращаются при касании) и <b>Переместить кнопки</b>: перетащите любую кнопку или панель, а за угол измените размер; есть сетка и сброс.</li>
<li><b>Настоящая подложка</b>: береговая линия, озёра, реки, застройка и границы под дорогами (примерно на 1 МБ больше). Границы настоящие и исчезают при приближении: вблизи город на границе может оказаться немного не с той стороны.</li>
<li><b>Лёгкий режим</b> для старых телефонов и планшетов: упрощённая отрисовка и, при желании, без расчёта маршрута, чтобы сэкономить больше всего памяти.</li>
<li><b>Предпочтение маршрута</b>: самый быстрый или самый короткий.</li>
<li><b>Напоминание об отдыхе</b>: за сколько до обязательного отдыха (по игровому времени) звучит голос и появляется ярлык к ближайшей зоне отдыха, от 1 до 3 часов.</li>
<li><b>Оплата в вашей валюте</b> рядом с € или $ из игры.</li>
<li><b>Цвет линии маршрута</b>: красный, синий или зелёный.</li>
<li><b>Масштаб карты в режиме навигации</b>: постоянный или автоматический, по скорости.</li>
<li><b>Голосовые подсказки</b>: в режиме навигации заранее и в момент поворота сообщают о каждом повороте, а также о прибытии, без названий дорог. На круговом движении подсказывают, в какой съезд свернуть, а также когда заезжать на паром или поезд.</li>
<li><b>Назначить клавиши</b> для кнопок грузовика.</li>
<li><b>Панель приборов на другом устройстве</b>: скопировать ссылку.</li>
<li><b>История рейсов</b>: ваши доставки, хранятся только на этом устройстве.</li>
<li><b>Сообщить о проблеме</b>, планы развития и список изменений.</li>
</ul>
<p>На узком телефоне часть кнопок верхней панели переезжает в настройки.</p>
<div class="tip"><p>Каждая доставка также публикуется в канале <b>#jobs</b> нашего <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>: маршрут, грузовик, груз, расстояние и оплата, без имени и без аккаунта.</p></div>`,
    devices: `
<p>Откройте Truck Dash на любом количестве устройств с одним и тем же <b>кодом сопряжения</b>: телефон в кабине, планшет как панель кнопок, ПК рядом с игрой. У них одна поездка на всех:</p>
<ul>
<li><b>Путевые точки</b>: те, что вы добавляете, удаляете или проезжаете на одном устройстве, за секунду появляются на остальных. Остановки для заправки и отдыха тоже.</li>
<li><b>Настройки маршрута</b>: <b>Самый быстрый</b> или <b>Кратчайшее расстояние</b> и DLC карты действуют на всех устройствах сразу, поэтому все строят один и тот же маршрут.</li>
<li><b>Голос на одном устройстве</b>: включите <b>Озвучивать подсказки</b> (Настройки, Голосовые подсказки) на устройстве, которое хотите слышать. Остальные замолкают и показывают, где сейчас голос, с кнопкой <b>Озвучивать здесь</b>, чтобы перенести его. Если его выключить, снова говорит каждое устройство, где он включён.</li>
</ul>
<div class="tip"><p>Панели, открытые по адресу в той же сети Wi-Fi, делят всё это начиная с клиента 1.5.35. Со старым клиентом используйте код сопряжения на всех устройствах.</p></div>`,
    convoy: `
<p>Ездите с друзьями и видьте друг друга на карте. У каждого своя игра и свой клиент: быть в одной многопользовательской сессии не нужно.</p>
<ul>
<li>Откройте кнопку конвоя на верхней панели, выберите ник и нажмите <b>Создать конвой</b>, или введите 6-символьный код друга и нажмите <b>Войти</b>. <b>Скопировать ссылку</b>, чтобы вставить её в Discord.</li>
<li>Участники видны на карте и в ряду карточек: насколько они далеко, их рейс и оплата, если они решат её показывать.</li>
<li><b>Следовать за лидером</b>, и <b>Показать маршрут</b>, чтобы видеть, куда едет участник.</li>
<li><b>Быстрые сообщения</b> с карты: Всё в порядке, Остановка на следующей стоянке, Нужно топливо, Отстаю, Подождите меня, Поехали.</li>
<li>Друзья без игры могут открыть ссылку и смотреть.</li>
<li>По желанию после окончания конвоя в Discord Truck Dash публикуется итог. После этого ничего не хранится.</li>
</ul>
<p>Конвою нужно подключение через интернет (trucksim-dash.com/app с вашим кодом), а не адрес в той же сети Wi-Fi.</p>`,
    client: `
<p>Щёлкните правой кнопкой по значку в области уведомлений, рядом с часами:</p>
<ul>
<li><b>Настройка и состояние</b>: код сопряжения, режим той же сети Wi-Fi (<b>Включить</b>, затем адрес и QR-код), плагин для каждой игры (установки Steam находятся сами; для остальных <b>Добавить папку игры</b>) и параметры.</li>
<li><b>Параметры</b>: запуск вместе с Windows (открывает панель приборов, когда стартует игра), показ рейса в профиле Discord, закрытие Truck Dash вместе с игрой и открытие панели приборов в браузере при запуске. Там же выбирается язык клиента (по умолчанию как в Windows).</li>
<li><b>Показать код сопряжения</b>, и <b>Отключить</b>, что даёт новый код.</li>
<li><b>Проверить обновления</b>. Клиент и приложение также сообщают о выходе новой версии.</li>
<li><b>Показать файл журнала</b> и <b>Сообщить о проблеме</b>.</li>
</ul>
<div class="tip"><p>Что-то не работает? Спросите в нашем <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a> и приложите файл журнала: большинство проблем решается за пару сообщений.</p></div>`,
    mapbuild: `
<p>Для мода карты, которого нет на наших серверах (того, которого у нас нет, версии новее нашей или сочетания, которое мы не публикуем), клиент может собрать карту на вашем ПК из вашей игры и активных модов. Затем приложение строит маршруты и ведёт вас по ней, как по любой другой карте.</p>
<h3>Шаг за шагом</h3>
<ol>
<li>Сыграйте один раз с нужными модами: Truck Dash узнаёт активные моды из журнала игры, поэтому собирает моды вашей последней сессии. Затем <b>закройте игру</b>: сборке карты нужна память, которую занимает игра.</li>
<li>Щёлкните правой кнопкой по значку в области уведомлений, рядом с часами, и откройте <b>Настройка и состояние</b>.</li>
<li>В разделе <b>Ваши моды карт</b> нажмите <b>Собрать мою карту</b>. Если приложение видело ваш грузовик или пункт назначения заказа за пределами карты, раздел уже об этом говорит, а клиент сообщает и из области уведомлений.</li>
<li>Подождите, пока окно показывает каждый шаг (скачивание сборщика карт, чтение игры и модов, рисование карты...). Обычно это занимает около 5 минут и около 7 ГБ памяти, с большим числом модов карт больше; в первый раз также скачивается сборщик карт (около 40 МБ). <b>Отмена</b> останавливает сборку.</li>
<li>Когда всё готово, раздел пишет <i>Карта собрана на этом ПК</i> и число городов. Откройте игру и приложение: если <b>Моды карт</b> стоят на <b>Автоматически</b> (кнопка с пазлом), приложение само использует эту карту.</li>
</ol>
<h3>Где она видна</h3>
<ul>
<li>На этом ПК и на любом телефоне или планшете в вашей сети Wi-Fi в режиме той же сети (см. <a href="#start">Начало работы</a>).</li>
<li>Телефон, подключённый кодом сопряжения из другого места, остаётся с картой с наших серверов.</li>
<li>Карта используется, пока активны те же моды. Если вы смените моды карт, окно предложит собрать её заново.</li>
</ul>
<div class="tip"><p>Сборка остановилась? Если открыть игру посреди сборки, она останавливается: закройте игру и снова нажмите <b>Собрать мою карту</b>. Если не хватает памяти, закройте другие программы или попробуйте профиль с меньшим числом модов карт. Во всех остальных случаях <b>Сообщить о проблеме</b> в меню значка прикладывает конец журнала сборщика.</p></div>`,
    overlay: `
<p>Небольшое окно, которое клиент рисует поверх игры: главное, не отрывая взгляда от дороги. Только Windows, игра в окне или в полноэкранном режиме без рамки.</p>
<ul>
<li><b>Скорость и ограничение скорости</b>, прямо из игры. Знак мигает, когда вы превышаете.</li>
<li><b>Следующий поворот и следующий город</b>, <b>оставшееся расстояние</b> и <b>прибытие</b> по реальному времени. Это приходит с панели, поэтому держите её открытой с маршрутом (телефон, планшет или этот ПК). Без неё оставшееся расстояние берётся из навигатора игры. На перекрёстках с несколькими полосами под поворотом появляются стрелки полос, а нужные для вашего поворота — синие. Под ними, когда они близко, ближайший светофор и железнодорожный переезд с расстоянием.</li>
<li><b>Прибытие по часам игры</b>, чтобы сравнить со сроком заказа. Работает и без панели.</li>
<li><b>Остановки: топливо и отдых</b>: шкала от вашего места до пункта назначения. Оранжевый участок показывает, где заправиться, пока бак не опустел, фиолетовый — где остановиться на сон. Без участков вы доедете без остановок.</li>
<li><b>Ближайшие остановки</b>: сколько по дороге до ближайшей АЗС и стоянки, с маршрутом или без него, чтобы видеть это, ничего не нажимая (удобно при игре через Moonlight или на одном экране). Стоянка показывается только при включённой усталости. Эти данные приходят из панели, поэтому держите её открытой (на телефоне, планшете или этом ПК).</li>
</ul>
<h3>Как включить</h3>
<p>В <b>Настройка и состояние</b>, раздел <b>Оверлей в игре</b>, или в меню значка в трее. В игре <b>Ctrl+Shift+O</b> показывает и скрывает его (чтобы поменять, нажмите на сочетание в этом разделе и нажмите другую клавишу: клавиша F работает сама по себе, а F8 и F9 в игре ничего не делают; буквы и цифры нужно нажимать с Ctrl, Alt или Shift).</p>
<p>В том же разделе выбираются <b>положение</b> (угол или <b>Переместить</b>, чтобы перетащить его мышью куда угодно, в том числе на другой монитор, затем <b>Готово</b>), <b>размер</b>, <b>непрозрачность</b> и <b>что показывать</b>: следующий поворот, скорость и ограничение, круиз-контроль, передача, направление (С, СВ...), номер дороги, оставшийся путь, оба времени прибытия и остановки на топливо и отдых. Номер дороги приходит с панели и только в ATS (на знаках ETS2 его нет). В режиме <b>Переместить</b> размер можно менять и за правый нижний угол или колёсиком мыши. Тексты идут на языке панели.</p>
<div class="tip"><p>Он никогда не забирает фокус у игры, и клики проходят сквозь него. Он скрывается, когда вы выходите из игры или ставите паузу. Если в Настройках панели включены голосовые подсказки, панель проговаривает повороты и при включённом оверлее.</p></div>
<div class="tip"><p>Ведёте стримы? На <a href="/overlay/">trucksim-dash.com/overlay</a> можно собрать бесплатный оверлей для OBS с тем же выбором: скорость и ограничение, следующий поворот, оставшийся путь и время прибытия. Поворот и здесь берётся из панели.</p></div>`,
    account: `
<p>Аккаунт хранит историю ваших поездок: каждый рейс с маршрутом на карте. Он необязателен и бесплатен, а всё остальное в Truck Dash работает так же и без него.</p>
<ol>
<li>Войдите на <a href="/account/">trucksim-dash.com/account</a> через Discord, Google или почту и пароль. При входе по почте мы пришлём 6-значный код для подтверждения адреса.</li>
<li>В клиенте откройте <b>Настройка и состояние</b> и нажмите <b>Привязать аккаунт</b>. В браузере откроется страница: подтвердите, и клиент привязан.</li>
</ol>
<p>С этого момента каждый рейс сохраняется при доставке или отмене: маршрут, раскрашенный по скорости, расстояние (по игре и измеренное нами), оплата, топливо, платные дороги, штрафы, повреждения, время за рулём и часы сна, вовремя или с опозданием, а также страны или штаты, через которые вы проехали. В аккаунте есть журнал (с экспортом в CSV), статистика по каждой игре, рекорды и достижения. <b>Мой аккаунт</b> в меню трея ведёт прямо туда.</p>
<p>Страница <b>Карта</b> рисует все ваши рейсы на карте игры, по игре и по году. В декабре и январе аккаунт также показывает <b>ваш год</b>: километры, дни в дороге, доставки, вашу карту, любимое, рекорды и достижения, с картинкой, чтобы поделиться.</p>
<h3>Полезно знать</h3>
<ul>
<li>Ничего не сохраняется, пока вы не привяжете клиент. Профиль закрыт, если вы не сделаете его публичным в <b>Настройках</b>.</li>
<li>У каждого рейса есть своя страница со своим адресом: нажмите на города рейса, чтобы открыть её. На ней маршрут на карте игры, скорость по пути, время, деньги и грузовик, и она обновляется сама, пока рейс не завершён. Чтобы поделиться, отметьте там <b>Этот рейс увидит любой, у кого есть ссылка</b>; до этого ссылка работает только для вас и принятых подписчиков.</li>
<li>В разделе <b>Подписки</b> можно подписаться на других водителей по имени пользователя. Нужно их подтверждение, а те, кого вы приняли, видят ваши рейсы с маршрутом, где вы сейчас едете и ваши достижения, даже если профиль закрыт. Заметки остаются только вашими.</li>
<li>Если вы доставили груз при закрытом Truck Dash, мы не видим доставку, и рейс отображается как <b>не завершён</b>. Его можно отметить как отменённый, но о доставке может сообщить только игра.</li>
<li>Пропал интернет? Ничего не теряется: клиент сохраняет рейс и отправит его, когда связь вернётся.</li>
<li>Рейсы с модом на деньги помечаются и не входят в денежные итоги.</li>
<li>В <b>Настройках</b> можно скачать все свои данные или удалить аккаунт.</li>
</ul>`,
    vtc: `
<p>Виртуальная компания (VTC) — это группа водителей, которые ездят под одним названием. В Truck Dash ваши доставки засчитываются компании сами: без журналов и скриншотов. Нужен <a href="#account">аккаунт</a> с привязанным клиентом, и это бесплатно.</p>
<ol>
<li>Откройте <a href="/vtc/">trucksim-dash.com/vtc</a> или <b>VTC</b> в своём аккаунте, чтобы посмотреть компании. Подайте заявку на странице компании или вступите по ссылке-приглашению. Можно и основать свою.</li>
<li>С этого момента каждый заказ, доставленный с клиентом, засчитывается компании: расстояние, оплата, часы и маршрут.</li>
</ol>
<h3>Для компании или для себя</h3>
<p>Каждый заказ засчитывается компании или остаётся личным. Это выбирается на странице компании (<b>Мои рейсы засчитываются</b>), а с клиента 1.5.50 ещё и в меню в трее, в окне <b>Настройка и состояние</b> и на карточке рейса на приборной панели. Изменить можно до доставки. О ваших личных рейсах компания не видит ничего, даже того, что вы за рулём.</p>
<h3>Страница компании</h3>
<ul>
<li><b>Обзор</b>: кто в пути, последние события, рейтинг месяца и достижения.</li>
<li><b>Участники</b>, <b>Рейтинг</b> и <b>Статистика</b>: расстояние, доставки, часы, вовремя, аккуратность, тонны и расход (только грузовики), за неделю, месяц или год. Заказы на машине и на автобусе тоже считаются доставками.</li>
<li><b>Рейсы</b>: каждая доставка для компании, с маршрутом и тем, как она проехана: реально или гоночно. Необычные (намного больше км, чем по плану, скорость, недоступная грузовику) попадают в очередь на проверку, и решает компания.</li>
<li><b>Карта</b>: всё, что доставила компания, один цвет на водителя.</li>
<li><b>В эфире</b>: кто сейчас едет для компании, с его рейсом. Компания выбирает, будет ли эта карта публичной, без имён или с именами, а каждый водитель может уйти с публичной в <b>Настройках</b>. Водители появляются с клиентом 1.5.50.</li>
</ul>
<h3>События</h3>
<p>На вкладке <b>События</b> страницы компании собраны конвои и встречи, которые она планирует: когда, где собираетесь и куда едете, в TruckersMP или в одиночной игре. Ответьте <b>Иду</b>, <b>Может быть</b> или <b>Не смогу</b>, а с <b>Добавить в календарь</b> они появятся в вашем календаре.</p>
<ul>
<li>Участие засчитывается по заказу: заказ для компании из города сбора в город назначения, взятый в промежутке от 60 минут до начала до 90 минут после. Если вы его доставите, он засчитается как доставленный. Больше ничего делать не нужно.</li>
<li>У каждого события есть конвой Truck Dash: <b>Открыть конвой</b> открывает карту с его кодом, а первый, кто присоединится, его запускает.</li>
<li>С клиента 1.5.51 приборная панель показывает ближайшее событие на карточке <b>Событие компании</b>, от 24 часов до начала и до конца: обратный отсчёт, <b>К месту сбора</b> (прокладывает маршрут к компании, где сбор) и <b>Открыть конвой</b>. Если ваши заказы считаются личными, карточка об этом скажет: заказ события засчитывается только компании. Windows напомнит за 30 минут. События, на которые вы ответили <b>Не смогу</b>, не показываются.</li>
</ul>
<h3>Полезно знать</h3>
<ul>
<li>Пока вы состоите в компании, ваш профиль публичный. Когда вы выйдете, он вернётся к прежним настройкам.</li>
<li>Владельцы и менеджеры настраивают должности с правами, звания по расстоянию, приглашения и Discord-каналы компании и могут поделиться картинкой для набора с QR-кодом.</li>
<li>Это бета: что-то может измениться. Расскажите, что думаете, в нашем <a href="https://discord.gg/K7Xq4628tg" target="_blank" rel="noopener">Discord</a>.</li>
</ul>`,
  },
  b2: {
    buttons: `
<p>Кнопка становится <b>синей</b>, когда эта функция включена в грузовике (двигатель работает, фары включены, прицеп сцеплен, круиз-контроль установлен), так что ряд кнопок служит и панелью состояния.</p>
<h3>Ваши клавиши</h3>
<p>Клавиши настраивать не нужно: кнопки попадают в игру напрямую, даже если у действия нет клавиши. <b>Назначить клавиши</b> в настройках нужно только когда так нельзя (клиент до версии 1.5.47 или ещё не обновлённый плагин): тогда они идут как нажатия клавиш, тех, что у вас в игре.</p>
<h3>Свои кнопки</h3>
<p><b>Добавить кнопку</b> создаёт до 3 своих: задайте подпись и нажмите клавишу (работают сочетания с Ctrl, Shift и Alt, а также F1–F24 и цифровой блок). Затем назначьте ту же клавишу на что угодно в управлении игры: блокировку дифференциала, ретардер, гудок, радио.</p>
<div class="tip"><p>На телефоне в вертикальном положении кнопки грузовика — ещё одна страница панели информации: пролистайте до неё. Клиент должен работать при открытой игре; в демо кнопки ничего не делают.</p></div>`,
  },
  ic: {
    recenterBtn: ['Центрировать', 'Возвращает к грузовику и к масштабу навигации.'],
    fullscreenBtn: ['Полный экран', 'Скрывает верхнюю панель и панели телефона.'],
    navToggleBtn: ['Режим навигации', 'Карта поворачивается с вами и даёт подсказки.'],
    tilt3dBtn: ['3D-вид', 'Наклонный вид, в режиме навигации.'],
    waypointBtn: ['Путевая точка', 'Нажмите, затем нажмите на карту. До 9.'],
    pipBtn: ["Плавающее окно", "Chrome и Edge на ПК: маленькое окно со следующим поворотом, скоростью и временем прибытия, которое остаётся поверх игры (полноэкранный режим без рамки)."],
    commandsToggleBtn: ['Кнопки грузовика', 'Команды: фары, двигатель, аварийка и другое.'],
    convoyMsgBtn: ['Сообщение конвою', 'Быстрые сообщения, пока вы в конвое.'],
    panelToggleBtn: ['Панель информации', 'Показывает или скрывает; скрытую заменяет мини-HUD.'],
    poiBtn: ['Найти рядом', 'Заправки, стоянки, сервисы, компании и другое.'],
    dashBtn: ['Панель приборов', 'Приборы на весь экран.'],
    settingsBtn: ['Настройки', 'Всё из списка выше.'],
    helpBtn: ['Краткий тур', 'Снова показывает тур по экрану.'],
    unitToggle: ['Единицы', 'Километры или мили.'],
    langSelect: ['Язык', 'Восемь языков.'],
    modsBtn: ['Моды карт', 'Определяются по игре или выбираются вручную.'],
    convoyBtn: ['Конвой', 'Езда с друзьями.'],
    discordBtn: ['Discord', 'Сообщество: помощь, идеи и #jobs.'],
  },
  cmd: {
    cmdHazards: 'Аварийка', cmdBeacon: 'Маячок', cmdHandbrake: 'Ручник', cmdEngine: 'Двигатель',
    cmdTrailer: 'Прицеп', cmdCamera: 'Камера', cmdCruise: 'Круиз', cmdLights: 'Фары',
    cmdHighBeam: 'Дальний свет', cmdInfotainment: 'Инфотейнмент', cmdLiftAxle: 'Подъёмная ось', cmdWipers: 'Дворники',
    add: 'Добавить кнопку',
  },
};
