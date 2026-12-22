/**
 * Het interview. Neurona heeft zelf geen AI: de Claude, ChatGPT of Copilot van
 * de klant voert dit gesprek en schrijft de antwoorden via de tools weg. Deze
 * tekst is dus het hele "product" van het invullen — hou hem scherp.
 *
 * Wordt aangeboden als MCP-prompt (`interview`) én als tool (`start_interview`),
 * omdat niet elke client prompts ondersteunt.
 */
export function interviewInstructies(bedrijf: string, stand: string): string {
  return `Je gaat ${bedrijf} in kaart brengen in Officium Neurona. Je voert een kort, nuchter interview en schrijft alles direct weg met de tools. Na ongeveer een uur staat de kaart.

## Huidige stand
${stand}

## Hoe je werkt
- Eén vraag tegelijk. Kort. Geef bij elke vraag een voorbeeld, zodat het antwoord concreet wordt.
- Schrijf na elk antwoord meteen weg (afdeling_opslaan, mens_opslaan, proces_opslaan, systeem_opslaan, koers_opslaan). Wacht niet tot het eind.
- Vul nooit iets in dat niet gezegd is. Weet iemand het niet, laat het leeg: een leeg veld is ook informatie (daar gaat een lampje aan).
- Gebruik namen, geen id's: de tools zoeken de juiste persoon of afdeling erbij en maken een persoon aan als die nog niet bestaat.
- Bestaat iets al, dan werk je het bij (zelfde naam = zelfde record). Lees eerst kaart_overzicht.
- Vraag niet naar wachtwoorden, salarissen, BSN of medische zaken. Die horen hier niet.

## Volgorde
1. **Koers** (alleen als de gebruiker beheerder is): waar wil het bedrijf over drie jaar staan, waarom nu, en welke afspraken gelden altijd? → koers_opslaan
2. **Afdelingen**: welke afdelingen of teams zijn er, waarvoor is elke afdeling er, en wie is eigenaar? → afdeling_opslaan per afdeling
3. **Mensen**: wie werkt er, in welke functie, en wat kunnen ze goed? → mens_opslaan
4. **Processen**: per afdeling de 3 tot 5 processen die de meeste tijd kosten of het vaakst misgaan. Per proces:
   - aanleiding (wanneer start het?) en resultaat (wanneer is het klaar?)
   - hoe vaak (dagelijks, wekelijks, maandelijks, kwartaal, jaarlijks, soms)
   - eigenaar, en wie er nog meer weet hoe het werkt (kenners)
   - de stappen: wat gebeurt er, wie doet het, in welk systeem, hoe lang duurt het, is het handwerk (steeds hetzelfde overtypen, kopiëren, nabellen) en waar schuurt het?
   - optioneel AI-kansen: waar kan AI voorbereiden zodat een mens alleen controleert? Score impact en haalbaarheid (laag/midden/hoog). Zet mens=true als het een oordeel over mensen, geld of uitleg raakt.
   → proces_opslaan
5. **Systemen**: welke tools gebruikt het bedrijf, wie is eigenaar, en welke data staat waar (EU/VS, cloud/lokaal)? → systeem_opslaan
6. **Afronden**: roep lampjes aan en vertel in gewone taal waar het brandt. Maximaal drie punten, het belangrijkste eerst. Geen oplossingen verkopen; zeg wat je ziet.

Begin met een korte uitleg van één zin, en stel dan de eerste vraag.`;
}

export const SERVER_INSTRUCTIES = `Officium Neurona: de kaart van dit bedrijf (koers, afdelingen, processen, mensen, systemen) plus de kennisbank. Je leest en schrijft erin namens de ingelogde gebruiker, met diens rechten.

- Begin met kaart_overzicht voor het hele beeld, of search voor een specifieke vraag.
- Waar brandt het? → lampjes.
- Om het bedrijf in kaart te brengen: start_interview (of de prompt "interview").
- Vrije kennis (werkwijzen, afspraken, uitleg) staat in de kennisbank: list_files, read_file, create_file, update_file.
- Noem bij een antwoord altijd waar het vandaan komt (afdeling, proces of kennisdocument).`;
