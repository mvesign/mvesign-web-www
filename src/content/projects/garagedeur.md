---
title: Garagedeur met ESPHome
description: 'Een ESP32 met een relais en twee reed-contacten maakt de garagedeur zichtbaar en bedienbaar in Home Assistant. Met firmware in ESPHome, een doos in OpenSCAD en tests in CI.'
year: 2026
stack: [ESP32, ESPHome, Home Assistant, OpenSCAD, Docker Compose]
---
## Aanleiding

De garagedeur heeft een elektrische aandrijving, een Marantec Comfort 220, met een afstandsbediening en een knop aan de muur. Ik wilde in Home Assistant zien of de deur open of dicht is, hem kunnen openen en sluiten, en een melding krijgen als hij opengaat. Dat doet nu een ESP32 met een relais en twee reed-contacten, in een geprinte doos aan het plafond, bij de motorkop.

Eén eis stond voorop: de knop aan de muur blijft rechtstreeks op de aandrijving zitten. Valt de ESP32, de wifi of Home Assistant weg, dan werkt de deur zoals altijd.

## Opzet

- **Bediening.** De aandrijving heeft een ingang voor een externe drukknop: een potentiaalvrij contact. Elke puls zet de deur een stap verder: open, stop, dicht, stop. Een relais op de ESP32 staat parallel aan de knop aan de muur, en doet precies wat die knop doet.
- **Stand.** Die ingang meldt niets terug. Daarom zitten er twee reed-contacten op de rail, een bij elke eindstand, met de magneten op de slede.
- **Firmware.** ESPHome, met één YAML-bestand per apparaat en een gedeeld pakket voor wifi, updates via wifi en diagnose. Het dashboard van ESPHome draait als stack op mijn [home server](/projects/home-server/). Daar bouw en flash ik de firmware. De configuratie staat in Git, en een wijziging gaat met een pull request.

## De stand uit twee contacten

Twee contacten zeggen alleen of de deur in een eindstand staat. De beweging leidt de firmware af uit welk contact *loslaat*. Laat het contact *dicht* los, dan gaat de deur open; laat het contact *open* los, dan gaat hij dicht.

```yaml
on_release:
  - cover.template.publish:
      id: deur
      state: OPEN
      current_operation: OPENING
  - script.execute: looptijd_timer
```

Komt de deur niet binnen de looptijd in een eindstand, dan is hij halverwege gestopt. Een timer met `mode: restart` zet de beweging dan op stil. De cover kent geen positie, dus een deur die halverwege stilstaat, staat er als open. Dat klopt ook: hij is niet dicht.

Staan beide contacten tegelijk aan, dan verandert de stand niet, en komt er een waarschuwing in de log: dat is kortsluiting of een verkeerde aansluiting. Na een herstart leest de firmware alleen het contact *dicht*: aan is dicht, uit is open. Een herstart stuurt nooit een puls.

## Eén puls, nooit twee

Elke puls naar de aandrijving gaat via één script:

```yaml
- id: puls
  mode: single
  then:
    - switch.turn_on: relais
    - delay: ${pulsduur}
    - switch.turn_off: relais
    - delay: ${pulsrust}
```

Met `mode: single` doet een tik tijdens de puls of de rust daarna niets. Een dubbele tik op de telefoon geeft dus geen "open en meteen weer stop". Het relais gaat in de firmware zelf weer uit, ook als de verbinding met Home Assistant halverwege wegvalt.

Ook de hardware houdt het relais uit. De pin van het relais heeft een pull-down van 10 kΩ, zodat de ingang van de relaismodule niet zweeft terwijl de ESP32 opstart of wordt geflasht. Daarna zet de firmware hem uit (`restore_mode: ALWAYS_OFF`). Geen van de gebruikte pinnen is een strapping-pin. De ingangen van de reed-contacten hebben een pull-up en een condensator van 100 nF, tegen storing op kabels van een paar meter, en een wisseling telt pas na 100 ms.

## Openen en sluiten, zonder Stop

In Home Assistant is de deur een cover van het type `garage`. *Openen* geeft alleen een puls als de deur dicht is, *Sluiten* alleen als hij open op de eindstand staat. Staat hij halverwege, dan is de richting van de volgende puls niet zeker. Beide knoppen doen dan niets, en zetten een waarschuwing in de log.

De cover heeft geen Stop. Een stop-puls naar een deur die al stilstaat, zet hem juist in beweging. Daarvoor is er een aparte Staptoets, die altijd één puls geeft, net als de knop aan de muur. Op de kaart in Home Assistant vraagt die eerst om bevestiging.

## De print en de doos

Alles is gesoldeerd of zit in een schroefklem; er zitten geen losse steekdraadjes in. De ESP32 staat op headers op een experimenteerprint van 7 × 9 cm, en de relaismodule hangt met drie gesoldeerde draadjes aan de print.

![De print van bovenaf: de ESP32-devkit in twee headers, met de weerstanden en condensatoren, de schroefklem voor de reed-contacten en de draden naar de relaismodule](./garagedeur/print.svg)

De tekening is op schaal, op het raster van 2,54 mm, en van bovenaf gezien. De draden zitten aan de onderkant van de print, en zijn erdoorheen getekend. Bij het solderen is dat de valkuil: aan de onderkant is alles gespiegeld.

De doos is ontworpen in OpenSCAD, met de maten van de onderdelen als parameters. Botsen twee maten, dan mislukt een `assert()`, en komt er geen STL. De CI rendert bak en deksel met `--hardwarnings`, en controleert of elk onderdeel één dicht stuk is: een gesloten oppervlak, zonder losse delen. Een extra test rendert een doos die te laag is, en verwacht dat die geweigerd wordt. Zo weet ik dat de asserts werken.

## Testen

Bij elke wijziging test de CI de firmware, in het image van ESPHome zelf, met nep-secrets:

- elk apparaat is geldig volgens `esphome config`;
- elk apparaat heeft een vast adres, en elk adres komt maar één keer voor;
- elk apparaat heeft precies één check in Gatus, en elke check hoort bij een apparaat;
- de versie van ESPHome in de test is dezelfde als die van het dashboard.

Op de werkbank zit het relais nog los van de aandrijving. Daar klikt het relais één keer per puls, wisselen de contacten met een magneet, en blijft het relais stil als de USB-kabel eruit en er weer in gaat. In de garage loopt een vaste lijst de rest langs: openen en sluiten vanuit Home Assistant, de Staptoets halverwege, de afstandsbediening, een herstart terwijl de deur dicht is, en de melding op elke telefoon. De looptijd in de firmware is de gemeten tijd van dicht tot open, plus 5 seconden.

## Home Assistant

Bij elke opening krijgt elk toestel met de Companion-app een melding. De trigger is het contact *dicht* dat van aan naar uit gaat, dus elke opening telt: via Home Assistant, de knop aan de muur of de afstandsbediening. Door `from: "on"` geeft een herstart van de ESP32 geen valse melding, omdat de entiteit dan eerst onbeschikbaar wordt. De toestellen worden bij elke melding opnieuw opgezocht, zodat een nieuwe telefoon vanzelf meedoet.

In Home Assistant kan elke gewone gebruiker elke entiteit bedienen. Het dashboard Homepage heeft een token voor Home Assistant, en heeft zelf geen login. Dat token hoort daarom bij een gebruiker die alleen mag lezen. Anders kan dat token de garagedeur openen.

## Keuzes

- **Parallel aan de knop, niet ertussen.** Zo blijft de deur werken zonder ESP32, wifi of Home Assistant.
- **De systeembus blijft ongebruikt.** De aandrijving heeft er een, maar het protocol is van Marantec en niet openbaar. De ingang voor een drukknop is wel gedocumenteerd, en een relais is genoeg.
- **Reed-contacten op de rail.** Ze zien de slede, niet de deur. Wie de deur met de noodontgrendeling loskoppelt en met de hand opent, krijgt geen melding. Dat neem ik voor lief.
- **Een draadbreuk lijkt op "niet dicht".** Een reed-contact sluit als de magneet ervoor zit. Breekt een draad, dan komt er een melding, en blijft een opening niet onopgemerkt.
- **PETG of ASA, geen PLA.** PLA wordt zacht boven ongeveer 55 °C, en onder het dak van een garage wordt het 's zomers warm.
