// The interface in German, French or Italian. Peak names, route descriptions and other data stay in
// English. Translations are machine-drafted; corrections are welcome through "Report a problem".
//
// Rather than threading t() through every template, a MutationObserver swaps any text node or label
// attribute whose whole text is a known English string (or matches a pattern below), as the page draws
// it. English visitors pay nothing: the observer only runs when another language is chosen.

export type Lang = "en" | "de" | "fr" | "it";
export const LANGS: { code: Lang; name: string }[] = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "it", name: "Italiano" },
];
const KEY = "mountain-map-lang-v1";

/** [English, German, French, Italian] */
const WORDS: [string, string, string, string][] = [
  // Top bar, search, map
  ["Skip to map", "Zur Karte springen", "Aller à la carte", "Vai alla mappa"],
  ["Back to world", "Zurück zur Welt", "Retour au monde", "Torna al mondo"],
  ["Search mountains…", "Berge suchen…", "Chercher un sommet…", "Cerca montagne…"],
  ["Search mountains and countries", "Berge und Länder suchen", "Chercher des sommets et des pays", "Cerca montagne e paesi"],
  ["Matching mountains", "Passende Berge", "Sommets trouvés", "Montagne trovate"],
  ["List", "Liste", "Liste", "Elenco"],
  ["Trip", "Tour", "Sortie", "Gita"],
  ["Filters", "Filter", "Filtres", "Filtri"],
  ["Filter mountains", "Berge filtern", "Filtrer les sommets", "Filtra le montagne"],
  ["Close filters", "Filter schließen", "Fermer les filtres", "Chiudi i filtri"],
  ["Difficulty key", "Legende der Schwierigkeit", "Légende des difficultés", "Legenda della difficoltà"],
  ["Map", "Karte", "Carte", "Mappa"],
  ["Click a highlighted country to explore its mountains.", "Klicke auf ein hervorgehobenes Land, um seine Berge zu sehen.", "Cliquez sur un pays en couleur pour voir ses sommets.", "Fai clic su un paese evidenziato per vederne le montagne."],
  ["Zoom to these", "Auf diese zoomen", "Zoomer sur ceux-ci", "Zoom su queste"],
  ["Estimated", "Geschätzt", "Estimé", "Stimato"],
  // Difficulty and gear
  ["Easy", "Leicht", "Facile", "Facile"],
  ["Moderate", "Mittel", "Modéré", "Moderato"],
  ["Challenging", "Anspruchsvoll", "Exigeant", "Impegnativo"],
  ["Serious", "Ernst", "Sérieux", "Serio"],
  ["Technical", "Technisch", "Technique", "Tecnico"],
  ["Not rated", "Nicht bewertet", "Non évalué", "Non valutato"],
  ["Not rated yet", "Noch nicht bewertet", "Pas encore évalué", "Non ancora valutato"],
  ["No difficulty worked out yet", "Noch keine Schwierigkeit ermittelt", "Difficulté pas encore établie", "Difficoltà non ancora stabilita"],
  ["Helmet", "Helm", "Casque", "Casco"],
  ["Via ferrata set", "Klettersteigset", "Kit de via ferrata", "Kit da ferrata"],
  ["Crampons and ice axe", "Steigeisen und Pickel", "Crampons et piolet", "Ramponi e piccozza"],
  ["Rope and harness", "Seil und Gurt", "Corde et baudrier", "Corda e imbrago"],
  ["Good path all the way, no steep or exposed ground", "Durchgehend guter Weg, nichts Steiles oder Ausgesetztes", "Bon sentier tout du long, sans passage raide ni exposé", "Buon sentiero fino in cima, niente di ripido o esposto"],
  ["Steep or rough mountain paths; sure footing needed", "Steile oder raue Bergwege; Trittsicherheit nötig", "Sentiers de montagne raides ou rocailleux ; pied sûr nécessaire", "Sentieri ripidi o accidentati; serve passo sicuro"],
  ["Rough, pathless or remote ground, exposed in places; occasional use of hands", "Raues, wegloses oder abgelegenes Gelände, stellenweise ausgesetzt; gelegentlich Hände nötig", "Terrain accidenté, sans sentier ou isolé, exposé par endroits ; mains parfois nécessaires", "Terreno accidentato, senza sentiero o isolato, esposto a tratti; a volte si usano le mani"],
  ["Scrambling, exposure, fixed cables or via ferrata; a slip could be serious", "Kraxeln, Ausgesetztheit, Drahtseile oder Klettersteig; ein Ausrutscher kann ernste Folgen haben", "Passages d'escalade facile, exposition, câbles ou via ferrata ; une glissade peut être grave", "Arrampicata facile, esposizione, cavi o ferrata; una scivolata può essere grave"],
  ["Glacier travel or roped climbing: mountaineering skills, rope and specialist gear", "Gletscher oder Seilklettern: Hochtourenkönnen, Seil und Spezialausrüstung", "Glacier ou escalade encordée : technique d'alpinisme, corde et matériel spécialisé", "Ghiacciaio o arrampicata in cordata: tecnica alpinistica, corda e attrezzatura specifica"],
  // Filters
  ["Difficulty (summer)", "Schwierigkeit (Sommer)", "Difficulté (été)", "Difficoltà (estate)"],
  ["Height", "Höhe", "Altitude", "Altezza"],
  ["From", "Von", "De", "Da"],
  ["to", "bis", "à", "a"],
  ["lowest", "niedrigste", "la plus basse", "la più bassa"],
  ["highest", "höchste", "la plus haute", "la più alta"],
  ["Your day", "Dein Tag", "Votre journée", "La tua giornata"],
  ["Time", "Zeit", "Durée", "Durata"],
  ["Good in", "Gut im", "Bien en", "Adatto a"],
  ["Weather", "Wetter", "Météo", "Meteo"],
  ["Any length", "Beliebige Dauer", "Toute durée", "Qualsiasi durata"],
  ["Climb", "Aufstieg", "Dénivelé", "Dislivello"],
  ["Any climb", "Beliebiger Aufstieg", "Tout dénivelé", "Qualsiasi dislivello"],
  ["Any distance", "Beliebige Strecke", "Toute distance", "Qualsiasi distanza"],
  ["Any month", "Jeder Monat", "Tout mois", "Qualsiasi mese"],
  ["Any weather", "Jedes Wetter", "Toute météo", "Qualsiasi meteo"],
  ["Checking the forecast…", "Wetterbericht wird geprüft…", "Vérification des prévisions…", "Controllo delle previsioni…"],
  ["Gear you'll take", "Deine Ausrüstung", "Votre matériel", "L'attrezzatura che porti"],
  ["Walking gear is assumed. Untick anything you won't carry to hide the peaks that need it.", "Wanderausrüstung wird vorausgesetzt. Entferne den Haken bei allem, was du nicht mitnimmst, um Gipfel auszublenden, die es brauchen.", "L'équipement de randonnée est supposé. Décochez ce que vous n'emporterez pas pour masquer les sommets qui en ont besoin.", "Si presume l'attrezzatura da escursionismo. Togli la spunta a ciò che non porterai per nascondere le cime che lo richiedono."],
  ["Route information", "Routeninformation", "Informations sur l'itinéraire", "Informazioni sull'itinerario"],
  ["Written route", "Beschriebene Route", "Itinéraire rédigé", "Itinerario descritto"],
  ["Estimated from map data", "Aus Kartendaten geschätzt", "Estimé d'après la carte", "Stimato dai dati della mappa"],
  ["Climbed", "Bestiegen", "Gravis", "Saliti"],
  ["All peaks", "Alle Gipfel", "Tous les sommets", "Tutte le cime"],
  ["Not climbed yet", "Noch nicht bestiegen", "Pas encore gravis", "Non ancora saliti"],
  ["Your climbed list stays in this browser. Export it to back it up or move it to another device.", "Deine Liste bestiegener Gipfel bleibt in diesem Browser. Exportiere sie als Sicherung oder für ein anderes Gerät.", "Votre liste de sommets gravis reste dans ce navigateur. Exportez-la pour la sauvegarder ou la transférer sur un autre appareil.", "L'elenco delle cime salite resta in questo browser. Esportalo per salvarlo o spostarlo su un altro dispositivo."],
  ["Export CSV", "CSV exportieren", "Exporter en CSV", "Esporta CSV"],
  ["Export JSON", "JSON exportieren", "Exporter en JSON", "Esporta JSON"],
  ["Import…", "Importieren…", "Importer…", "Importa…"],
  ["Reset", "Zurücksetzen", "Réinitialiser", "Azzera"],
  ["Show peaks", "Gipfel zeigen", "Voir les sommets", "Mostra le cime"],
  ["No peaks match", "Keine Gipfel passen", "Aucun sommet ne correspond", "Nessuna cima corrisponde"],
  ["Done", "Fertig", "Terminé", "Fatto"],
  ["January", "Januar", "janvier", "gennaio"],
  ["February", "Februar", "février", "febbraio"],
  ["March", "März", "mars", "marzo"],
  ["April", "April", "avril", "aprile"],
  ["May", "Mai", "mai", "maggio"],
  ["June", "Juni", "juin", "giugno"],
  ["July", "Juli", "juillet", "luglio"],
  ["August", "August", "août", "agosto"],
  ["September", "September", "septembre", "settembre"],
  ["October", "Oktober", "octobre", "ottobre"],
  ["November", "November", "novembre", "novembre"],
  ["December", "Dezember", "décembre", "dicembre"],
  // List
  ["Peak list", "Gipfelliste", "Liste des sommets", "Elenco delle cime"],
  ["Make list taller", "Liste vergrößern", "Agrandir la liste", "Ingrandisci l'elenco"],
  ["Filter by name or region", "Nach Name oder Region filtern", "Filtrer par nom ou région", "Filtra per nome o regione"],
  ["Filter the list by name or region", "Liste nach Name oder Region filtern", "Filtrer la liste par nom ou région", "Filtra l'elenco per nome o regione"],
  ["Close list", "Liste schließen", "Fermer la liste", "Chiudi l'elenco"],
  ["Sort by", "Sortieren nach", "Trier par", "Ordina per"],
  ["Name", "Name", "Nom", "Nome"],
  ["Prominence", "Prominenz", "Proéminence", "Prominenza"],
  ["Difficulty", "Schwierigkeit", "Difficulté", "Difficoltà"],
  ["Distance from me", "Entfernung von mir", "Distance depuis ma position", "Distanza da me"],
  ["On the map only", "Nur auf der Karte", "Seulement sur la carte", "Solo sulla mappa"],
  ["Peaks", "Gipfel", "Sommets", "Cime"],
  ["Finding your location…", "Standort wird gesucht…", "Recherche de votre position…", "Ricerca della posizione…"],
  ["No peaks match the filters. Loosen them to see more.", "Keine Gipfel passen zu den Filtern. Lockere sie, um mehr zu sehen.", "Aucun sommet ne correspond aux filtres. Élargissez-les pour en voir plus.", "Nessuna cima corrisponde ai filtri. Allargali per vederne di più."],
  ["No peaks match that name.", "Kein Gipfel mit diesem Namen.", "Aucun sommet de ce nom.", "Nessuna cima con questo nome."],
  // Countries card
  ["Countries with mountain data", "Länder mit Bergdaten", "Pays avec des données", "Paesi con dati sulle montagne"],
  ["Hide", "Ausblenden", "Masquer", "Nascondi"],
  ["Show", "Zeigen", "Afficher", "Mostra"],
  ["Find a country", "Land suchen", "Chercher un pays", "Cerca un paese"],
  ["Find a country in the list", "Land in der Liste suchen", "Chercher un pays dans la liste", "Cerca un paese nell'elenco"],
  ["Grey countries on the map have no mountain data yet. More are being added.", "Graue Länder haben noch keine Bergdaten. Weitere kommen hinzu.", "Les pays en gris n'ont pas encore de données. D'autres arrivent.", "I paesi in grigio non hanno ancora dati. Altri sono in arrivo."],
  ["About Mountain Map: the data, safety and privacy", "Über Mountain Map: Daten, Sicherheit und Datenschutz", "À propos de Mountain Map : données, sécurité et vie privée", "Informazioni su Mountain Map: dati, sicurezza e privacy"],
  ["Europe", "Europa", "Europe", "Europa"],
  ["Asia", "Asien", "Asie", "Asia"],
  ["Africa", "Afrika", "Afrique", "Africa"],
  ["North America", "Nordamerika", "Amérique du Nord", "Nord America"],
  ["South America", "Südamerika", "Amérique du Sud", "Sud America"],
  ["Oceania", "Ozeanien", "Océanie", "Oceania"],
  ["Language", "Sprache", "Langue", "Lingua"],
  ["Translated automatically. Peak names and route descriptions are in English.", "Automatisch übersetzt. Gipfelnamen und Routenbeschreibungen sind auf Englisch.", "Traduction automatique. Les noms des sommets et les descriptions d'itinéraires sont en anglais.", "Traduzione automatica. I nomi delle cime e le descrizioni degli itinerari sono in inglese."],
  // Peak panel
  ["Close details", "Details schließen", "Fermer la fiche", "Chiudi i dettagli"],
  ["Close (Esc)", "Schließen (Esc)", "Fermer (Échap)", "Chiudi (Esc)"],
  ["Make details taller", "Details vergrößern", "Agrandir la fiche", "Ingrandisci i dettagli"],
  ["Make details smaller", "Details verkleinern", "Réduire la fiche", "Riduci i dettagli"],
  ["Previous peak", "Vorheriger Gipfel", "Sommet précédent", "Cima precedente"],
  ["Next peak", "Nächster Gipfel", "Sommet suivant", "Cima successiva"],
  ["Previous peak (←)", "Vorheriger Gipfel (←)", "Sommet précédent (←)", "Cima precedente (←)"],
  ["Next peak (→)", "Nächster Gipfel (→)", "Sommet suivant (→)", "Cima successiva (→)"],
  ["Summit", "Gipfel", "Sommet", "Vetta"],
  ["Nearest town", "Nächster Ort", "Ville la plus proche", "Centro più vicino"],
  ["Units", "Einheiten", "Unités", "Unità"],
  ["Summary", "Überblick", "Résumé", "Sintesi"],
  ["Normal route", "Normalweg", "Voie normale", "Via normale"],
  ["Start", "Start", "Départ", "Partenza"],
  ["Parking", "Parkplatz", "Parking", "Parcheggio"],
  ["Distance", "Strecke", "Distance", "Distanza"],
  ["Ascent", "Aufstieg", "Dénivelé", "Dislivello"],
  ["Typical time", "Übliche Zeit", "Durée habituelle", "Tempo tipico"],
  ["Gear", "Ausrüstung", "Matériel", "Attrezzatura"],
  ["Summer", "Sommer", "Été", "Estate"],
  ["Winter", "Winter", "Hiver", "Inverno"],
  ["When to go", "Wann gehen", "Quand y aller", "Quando andare"],
  ["Hazards", "Gefahren", "Dangers", "Pericoli"],
  ["Links", "Links", "Liens", "Link"],
  ["Guidebooks and route reports", "Führer und Tourenberichte", "Topos et comptes rendus", "Guide e relazioni"],
  ["Encyclopedia", "Lexikon", "Encyclopédie", "Enciclopedia"],
  ["Huts", "Hütten", "Refuges", "Rifugi"],
  ["Webcams", "Webcams", "Webcams", "Webcam"],
  ["Other", "Sonstiges", "Autres", "Altro"],
  ["Links and tools", "Links und Werkzeuge", "Liens et outils", "Link e strumenti"],
  ["Nearby peaks", "Gipfel in der Nähe", "Sommets proches", "Cime vicine"],
  ["Specialist gear needed in summer:", "Im Sommer nötige Spezialausrüstung:", "Matériel spécialisé nécessaire en été :", "Attrezzatura specifica necessaria in estate:"],
  ["Walking gear only in summer.", "Im Sommer nur Wanderausrüstung.", "En été, équipement de randonnée seulement.", "In estate basta l'attrezzatura da escursionismo."],
  ["Conditions change. Check a current guidebook, map and mountain forecast before you go.",
    "Die Verhältnisse ändern sich. Prüfe vor dem Aufbruch einen aktuellen Führer, eine Karte und den Bergwetterbericht.",
    "Les conditions changent. Consultez un topo récent, une carte et la météo montagne avant de partir.",
    "Le condizioni cambiano. Prima di partire consulta una guida aggiornata, una mappa e il meteo in montagna."],
  ["No one has written up this mountain yet. Its route, time and difficulty are worked out automatically from OpenStreetMap paths, elevation data and route grades listed on Camptocamp, and may be badly wrong. Check a current guidebook, map and mountain forecast before you go.",
    "Für diesen Berg gibt es noch keine Beschreibung. Route, Zeit und Schwierigkeit werden automatisch aus OpenStreetMap-Wegen, Höhendaten und Camptocamp-Bewertungen ermittelt und können stark danebenliegen. Prüfe vor dem Aufbruch einen aktuellen Führer, eine Karte und den Bergwetterbericht.",
    "Personne n'a encore décrit ce sommet. L'itinéraire, la durée et la difficulté sont calculés automatiquement à partir des sentiers OpenStreetMap, des données d'altitude et des cotations de Camptocamp, et peuvent être très faux. Consultez un topo récent, une carte et la météo montagne avant de partir.",
    "Nessuno ha ancora descritto questa montagna. Itinerario, tempo e difficoltà sono ricavati automaticamente dai sentieri di OpenStreetMap, dai dati altimetrici e dalle valutazioni di Camptocamp, e possono essere molto sbagliati. Prima di partire consulta una guida aggiornata, una mappa e il meteo in montagna."],
  ["Verified", "Geprüft", "Vérifié", "Verificato"],
  ["No description yet", "Noch keine Beschreibung", "Pas encore de description", "Nessuna descrizione per ora"],
  ["Not drafted yet", "Noch nicht verfasst", "Pas encore rédigé", "Non ancora redatto"],
  ["Unknown", "Unbekannt", "Inconnu", "Sconosciuto"],
  ["Copy link", "Link kopieren", "Copier le lien", "Copia link"],
  ["Copy coordinates", "Koordinaten kopieren", "Copier les coordonnées", "Copia coordinate"],
  ["Copied", "Kopiert", "Copié", "Copiato"],
  ["Couldn't copy", "Kopieren fehlgeschlagen", "Copie impossible", "Copia non riuscita"],
  ["Print route card", "Routenkarte drucken", "Imprimer la fiche", "Stampa la scheda"],
  ["Download GPX", "GPX herunterladen", "Télécharger le GPX", "Scarica GPX"],
  ["For GPS watches and map apps", "Für GPS-Uhren und Karten-Apps", "Pour montres GPS et applis de cartes", "Per orologi GPS e app di mappe"],
  ["Show route on map", "Route auf der Karte zeigen", "Voir l'itinéraire sur la carte", "Mostra l'itinerario sulla mappa"],
  ["Search Wikipedia", "In Wikipedia suchen", "Chercher sur Wikipédia", "Cerca su Wikipedia"],
  ["Mountain forecast", "Bergwetter", "Météo montagne", "Meteo in montagna"],
  ["Report a problem", "Problem melden", "Signaler un problème", "Segnala un problema"],
  ["About this data", "Über diese Daten", "À propos des données", "Informazioni sui dati"],
  ["Mark as climbed", "Als bestiegen markieren", "Marquer comme gravi", "Segna come salita"],
  ["✓ Climbed", "✓ Bestiegen", "✓ Gravi", "✓ Salita"],
  ["on", "am", "le", "il"],
  ["Date climbed (optional)", "Datum der Besteigung (optional)", "Date de l'ascension (facultatif)", "Data della salita (facoltativa)"],
  ["+ Add to trip", "+ Zur Tour hinzufügen", "+ Ajouter à la sortie", "+ Aggiungi alla gita"],
  ["✓ In your trip", "✓ In deiner Tour", "✓ Dans votre sortie", "✓ Nella tua gita"],
  // Forecast
  ["Summit forecast", "Gipfelwetter", "Prévisions au sommet", "Previsioni in vetta"],
  ["Forecast at the summit height", "Vorhersage auf Gipfelhöhe", "Prévisions à l'altitude du sommet", "Previsioni alla quota della vetta"],
  ["Loading forecast…", "Vorhersage wird geladen…", "Chargement des prévisions…", "Caricamento delle previsioni…"],
  ["Open the mountain forecast", "Bergwetter öffnen", "Ouvrir la météo montagne", "Apri il meteo in montagna"],
  ["Day", "Tag", "Jour", "Giorno"],
  ["Weather and wind", "Wetter und Wind", "Temps et vent", "Tempo e vento"],
  ["Temperature", "Temperatur", "Température", "Temperatura"],
  ["Today", "Heute", "Aujourd'hui", "Oggi"],
  ["Tomorrow", "Morgen", "Demain", "Domani"],
  ["Clear", "Klar", "Dégagé", "Sereno"],
  ["Partly cloudy", "Teils bewölkt", "Partiellement nuageux", "Parzialmente nuvoloso"],
  ["Cloudy", "Bewölkt", "Nuageux", "Nuvoloso"],
  ["Fog", "Nebel", "Brouillard", "Nebbia"],
  ["Drizzle", "Nieselregen", "Bruine", "Pioviggine"],
  ["Rain", "Regen", "Pluie", "Pioggia"],
  ["Snow", "Schnee", "Neige", "Neve"],
  ["Thunderstorms", "Gewitter", "Orages", "Temporali"],
  ["Mixed", "Wechselhaft", "Variable", "Variabile"],
  // Trip and climbs
  ["Your trip", "Deine Tour", "Votre sortie", "La tua gita"],
  ["Shared trip", "Geteilte Tour", "Sortie partagée", "Gita condivisa"],
  ["Close trip", "Tour schließen", "Fermer la sortie", "Chiudi la gita"],
  ["Peaks in order", "Gipfel der Reihe nach", "Sommets dans l'ordre", "Cime in ordine"],
  ["Show on map", "Auf der Karte zeigen", "Voir sur la carte", "Mostra sulla mappa"],
  ["Copy trip link", "Tour-Link kopieren", "Copier le lien de la sortie", "Copia il link della gita"],
  ["Print trip", "Tour drucken", "Imprimer la sortie", "Stampa la gita"],
  ["Start by today", "Aufbruch heute bis", "Départ aujourd'hui avant", "Partenza oggi entro"],
  ["Any time: the sun doesn't set today", "Jederzeit: die Sonne geht heute nicht unter", "À toute heure : le soleil ne se couche pas aujourd'hui", "A qualsiasi ora: oggi il sole non tramonta"],
  ["Peaks near me", "Gipfel in meiner Nähe", "Sommets près de moi", "Cime vicino a me"],
  ["Finding your location…", "Standort wird ermittelt…", "Recherche de votre position…", "Ricerca della posizione…"],
  ["Clear trip", "Tour leeren", "Vider la sortie", "Svuota la gita"],
  ["Save for offline", "Offline speichern", "Enregistrer hors ligne", "Salva offline"],
  ["Saving for offline…", "Wird offline gespeichert…", "Enregistrement hors ligne…", "Salvataggio offline…"],
  ["Use this trip instead", "Stattdessen diese Tour", "Utiliser cette sortie", "Usa questa gita"],
  ["Add them to my trip", "Zu meiner Tour hinzufügen", "Les ajouter à ma sortie", "Aggiungile alla mia gita"],
  ["Saved as your trip.", "Als deine Tour gespeichert.", "Enregistrée comme votre sortie.", "Salvata come tua gita."],
  ["Added to your trip.", "Zu deiner Tour hinzugefügt.", "Ajouté à votre sortie.", "Aggiunte alla tua gita."],
  ["Your climbs", "Deine Besteigungen", "Vos ascensions", "Le tue salite"],
  ["Close your climbs", "Besteigungen schließen", "Fermer vos ascensions", "Chiudi le tue salite"],
  ["By country", "Nach Land", "Par pays", "Per paese"],
  ["Most recent", "Zuletzt", "Les plus récentes", "Le più recenti"],
  ["Last ticked", "Zuletzt abgehakt", "Derniers cochés", "Ultime segnate"],
  ["Share as picture", "Als Bild teilen", "Partager en image", "Condividi come immagine"],
];

/** Sentences with numbers or names in them. */
const PATTERNS: [RegExp, Record<Exclude<Lang, "en">, string>][] = [
  [/^([\d,]+) peaks$/, { de: "$1 Gipfel", fr: "$1 sommets", it: "$1 cime" }],
  [/^([\d,]+) of ([\d,]+) peaks$/, { de: "$1 von $2 Gipfeln", fr: "$1 sur $2 sommets", it: "$1 di $2 cime" }],
  [/^Showing ([\d,]+) of ([\d,]+)$/, { de: "$1 von $2 sichtbar", fr: "$1 sur $2 affichés", it: "$1 di $2 mostrate" }],
  [/^Show ([\d,]+) peaks?$/, { de: "$1 Gipfel zeigen", fr: "Voir $1 sommets", it: "Mostra $1 cime" }],
  [/^Up to ([\d,.]+ (?:m|ft|km|mi))$/, { de: "Bis $1", fr: "Jusqu'à $1", it: "Fino a $1" }],
  [/^(\d\d:\d\d) to be down an hour before sunset \((\d\d:\d\d)\)$/, { de: "$1, um eine Stunde vor Sonnenuntergang ($2) unten zu sein", fr: "$1 pour redescendre une heure avant le coucher du soleil ($2)", it: "$1 per tornare un'ora prima del tramonto ($2)" }],
  [/^Before sunrise \((\d\d:\d\d)\): the route is longer than today's daylight$/, { de: "Vor Sonnenaufgang ($1): die Route ist länger als das heutige Tageslicht", fr: "Avant le lever du soleil ($1) : l'itinéraire dépasse la durée du jour", it: "Prima dell'alba ($1): l'itinerario è più lungo della luce di oggi" }],
  [/^Up to (\d+) hours$/, { de: "Bis $1 Stunden", fr: "Jusqu'à $1 heures", it: "Fino a $1 ore" }],
  [/^([\d,]+) need it$/, { de: "$1 brauchen es", fr: "$1 en ont besoin", it: "$1 lo richiedono" }],
  [/^Loading (.+)…$/, { de: "$1 wird geladen…", fr: "Chargement : $1…", it: "Caricamento: $1…" }],
  [/^Loading (.+)… (\d+%|[\d.]+ MB)$/, { de: "$1 wird geladen… $2", fr: "Chargement : $1… $2", it: "Caricamento: $1… $2" }],
  [/^✓ ([\d,]+) of ([\d,]+) climbed$/, { de: "✓ $1 von $2 bestiegen", fr: "✓ $1 sur $2 gravis", it: "✓ $1 di $2 salite" }],
  [/^Dry and not too windy at the summit: no rain, snow, fog or storms forecast, at most a (\d+)% chance of any, and gusts under (\d+) km\/h\. A computer forecast, not a mountain forecast\.$/,
    { de: "Trocken und nicht zu windig am Gipfel: kein Regen, Schnee, Nebel oder Gewitter vorhergesagt, höchstens $1 % Wahrscheinlichkeit dafür und Böen unter $2 km/h. Eine Computervorhersage, kein Bergwetterbericht.",
      fr: "Sec et pas trop venté au sommet : ni pluie, ni neige, ni brouillard, ni orage prévus, au plus $1 % de risque, et rafales sous $2 km/h. Une prévision automatique, pas un bulletin montagne.",
      it: "Asciutto e non troppo ventoso in vetta: niente pioggia, neve, nebbia o temporali previsti, al massimo il $1% di probabilità, e raffiche sotto $2 km/h. Una previsione automatica, non un bollettino di montagna." }],
  [/^Trip, (\d+) peaks?$/, { de: "Tour, $1 Gipfel", fr: "Sortie, $1 sommets", it: "Gita, $1 cime" }],
];

const INDEX: Record<Lang, number> = { en: 0, de: 1, fr: 2, it: 3 };

let lang: Lang = "en";
export const currentLang = () => lang;

function pick(): Lang {
  const saved = localStorage.getItem(KEY) as Lang | null;
  if (saved && saved in INDEX) return saved;
  // Arrived from a translated country page (/de/c/CH/): use its language.
  const fromPage = location.pathname.match(/\/(de|fr|it)\/c\/[A-Za-z]{2,3}\//)?.[1] as Lang | undefined;
  if (fromPage) return fromPage;
  const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
  return (nav in INDEX ? nav : "en") as Lang;
}

let dict = new Map<string, string>();
function tr(text: string): string | undefined {
  const hit = dict.get(text);
  if (hit !== undefined) return hit;
  if (!/\d|Loading/.test(text)) return undefined;
  for (const [re, out] of PATTERNS) if (re.test(text)) return text.replace(re, out[lang as Exclude<Lang, "en">]);
  return undefined;
}

/** Translate a string in code (for text the observer can't see, such as the share picture). */
export const t = (english: string) => (lang === "en" ? english : tr(english) ?? english);

const ATTRS = ["aria-label", "placeholder", "title"];
const SKIP = ".leaflet-map-pane, [lang='en'], script, style";

// What each translated node said in English, so the language can be changed back without a reload.
const textWas = new WeakMap<Text, { en: string; out: string }>();
const attrWas = new WeakMap<Element, Map<string, { en: string; out: string }>>();
const touched = new Set<WeakRef<Node>>();

function textNode(n: Text) {
  const raw = n.data;
  const was = textWas.get(n);
  if (was && raw === was.out) return; // our own translation
  const s = raw.trim();
  if (s.length < 2 || s.length > 400) return;
  const out = tr(s);
  if (out !== undefined && out !== s) {
    const next = raw.replace(s, out);
    textWas.set(n, { en: raw, out: next });
    touched.add(new WeakRef(n));
    n.data = next;
  }
}
function element(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const was = attrWas.get(el)?.get(a);
    if (was && v === was.out) continue;
    const out = tr(v.trim());
    if (out !== undefined && out !== v) {
      if (!attrWas.has(el)) attrWas.set(el, new Map());
      attrWas.get(el)!.set(a, { en: v, out });
      touched.add(new WeakRef(el));
      el.setAttribute(a, out);
    }
  }
}
function restoreEnglish() {
  for (const ref of touched) {
    const n = ref.deref();
    if (!n) continue;
    if (n instanceof Text) {
      const was = textWas.get(n);
      if (was && n.data === was.out) n.data = was.en;
      textWas.delete(n);
    } else if (n instanceof Element) {
      for (const [a, was] of attrWas.get(n) ?? []) if (n.getAttribute(a) === was.out) n.setAttribute(a, was.en);
      attrWas.delete(n);
    }
  }
  touched.clear();
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const p = root.parentElement;
    if (p && !p.closest(SKIP)) textNode(root as Text);
    return;
  }
  if (!(root instanceof Element) || root.closest(SKIP)) return;
  element(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n instanceof Element && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = it.nextNode(); n; n = it.nextNode()) n.nodeType === Node.TEXT_NODE ? textNode(n as Text) : element(n as Element);
}

let observer: MutationObserver | null = null;

/** Point "About" links at the About page in this language (about.html, about.de.html, …). */
function aboutLinks(l: Lang, root: ParentNode = document) {
  for (const a of root.querySelectorAll<HTMLAnchorElement>("a[href*='about']")) {
    const href = a.getAttribute("href")!;
    const m = href.match(/^(.*?)about(?:\.(?:de|fr|it))?\.html$/);
    if (m) a.setAttribute("href", `${m[1]}${l === "en" ? "about.html" : `about.${l}.html`}`);
  }
}

/** Show the interface in a language, now and on later visits. */
export function setLang(l: Lang, save = true) {
  if (save) localStorage.setItem(KEY, l);
  restoreEnglish();
  lang = l;
  document.documentElement.lang = l;
  const note = document.getElementById("lang-note");
  if (note) note.hidden = l === "en";
  aboutLinks(l);
  if (l === "en") return;
  const i = INDEX[l];
  dict = new Map(WORDS.map((w) => [w[0], w[i]]));
  walk(document.body);
  observer ??= new MutationObserver((records) => {
    if (lang === "en") return;
    for (const r of records) {
      if (r.type === "childList")
        r.addedNodes.forEach((n) => {
          walk(n);
          if (n instanceof Element) aboutLinks(lang, n);
        });
      else if (r.type === "characterData") walk(r.target);
      else if (r.type === "attributes") element(r.target as Element);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Call once, before the app draws. */
export function initI18n() {
  const sel = document.getElementById("lang") as HTMLSelectElement | null;
  const l = pick();
  if (sel) {
    sel.innerHTML = LANGS.map((x) => `<option value="${x.code}" lang="${x.code}"${x.code === l ? " selected" : ""}>${x.name}</option>`).join("");
    // Applied in place, so arrowing through the choices (which fires change on some systems) is harmless.
    sel.addEventListener("change", () => setLang(sel.value as Lang));
  }
  setLang(l, false);
}
