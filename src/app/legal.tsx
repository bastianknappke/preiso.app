import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { ScreenHeader } from '@/components/preiso/ScreenHeader';
import { Elevation, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import {
  getAdConsentState,
  openAdPrivacyOptions,
  subscribeAdConsentState,
} from '@/services/admob';

type LegalTab = 'impressum' | 'datenschutz' | 'transparenz' | 'nutzung';

export default function LegalScreen() {
  const { width } = useWindowDimensions();
  const isCompact = width < 440;
  const theme = useTheme();
  const { resetLocalAppData } = usePreiso();
  const [tab, setTab] = useState<LegalTab>('impressum');
  const [resetDone, setResetDone] = useState(false);
  const [consentState, setConsentState] = useState(getAdConsentState);

  useEffect(() => {
    return subscribeAdConsentState(setConsentState);
  }, []);

  const handleResetLocalData = () => {
    resetLocalAppData();
    setResetDone(true);
    Alert.alert(
      'Lokale Daten gelöscht',
      'Einkaufszettel, gescannte Bons, Preisalarme, aktive Coupons und Standort-Einstellung wurden lokal zurückgesetzt.'
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Rechtliches & Infos" />
      <ScrollView
        style={[styles.scroll, { backgroundColor: theme.background }]}
        contentContainerStyle={styles.scrollContent}>
        <View style={styles.innerWrap}>
          <View
            style={[
              styles.tabSwitch,
              isCompact ? styles.tabSwitchWrap : null,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            {(
              [
                { key: 'impressum', label: 'Impressum' },
                { key: 'datenschutz', label: 'Datenschutz' },
                { key: 'transparenz', label: 'PAngV & KI' },
                { key: 'nutzung', label: 'Nutzung' },
              ] as const
            ).map((item) => {
              const active = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setTab(item.key)}
                  style={[
                    styles.tabBtn,
                    isCompact ? styles.tabBtnGrid : null,
                    active ? { backgroundColor: theme.primary } : null,
                  ]}>
                  <Text
                    style={[
                      styles.tabBtnText,
                      { color: active ? theme.primaryText : theme.text },
                    ]}
                    numberOfLines={1}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

        {tab === 'impressum' ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Text style={[styles.heading, { color: theme.text }]}>Impressum (§ 5 DDG)</Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Bastian Knappke (Einzelunternehmen / Kleinunternehmer gemäß § 19 UStG){'\n'}
              Kreuzbergring 43{'\n'}
              97453 Schonungen, Deutschland
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              Kontakt (§ 5 Abs. 1 Nr. 2 DDG)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              E-Mail: kontakt@preiso.app{'\n'}
              Kontaktformular / Web: https://www.preiso.app/kontakt
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              Umsatzsteuer & Register
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Kleinunternehmen gemäß § 19 UStG (keine Ausweisung der Umsatzsteuer; keine USt-IdNr. und kein Handelsregistereintrag).
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              Verantwortlich i. S. d. § 18 Abs. 2 MStV
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Bastian Knappke, Kreuzbergring 43, 97453 Schonungen
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              Verbraucherstreitbeilegung (§ 36 VSBG)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Wir sind weder bereit noch verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.
            </Text>
          </View>
        ) : null}

        {tab === 'datenschutz' ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Text style={[styles.heading, { color: theme.text }]}>
              Datenschutzerklärung (DSGVO)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Stand: Dezember 2026 · Diese Hinweise informieren nach Art. 13 DSGVO transparent über Datenverarbeitungen bei Nutzung von Preiso (inkl. einwilligungsbasierter Bannerwerbung via Google AdMob in den nativen Apps).
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              1. Verantwortlicher (Art. 4 Nr. 7 DSGVO)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Bastian Knappke, Kreuzbergring 43, 97453 Schonungen, Deutschland (https://www.preiso.app). Datenschutz-Anfragen jederzeit an: kontakt@preiso.app.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              2. Standort & Postleitzahl (Art. 6 Abs. 1 lit. a / b DSGVO)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              GPS-Zugriff erfolgt ausschließlich nach ausdrücklicher Gerätefreigabe zur Ermittlung deiner PLZ (Widerruf jederzeit in den Systemeinstellungen). Alternativ kannst du jede PLZ manuell ohne GPS eingeben. Zur Umkreisberechnung nutzen wir unseren EU-Datenbankserver (Neon PostgreSQL, Frankfurt am Main) sowie OpenPLZ und OpenStreetMap (Nominatim / Photon).
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              3. Kamera, Barcode-Suche & Smart-Einkaufszettel
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              • Barcode-Scan & Produktsuche (Art. 6 Abs. 1 lit. b DSGVO): Es werden nur die EAN/GTIN oder Suchbegriffe abgefragt.{'\n'}
              • Kassenbon-KI (Art. 6 Abs. 1 lit. a DSGVO): Hochgeladene Bon-Fotos werden ausschließlich nach deiner expliziten Opt-in-Einwilligung im Scan-Tab an die Google Gemini API übermittelt. Bitte fotografiere keine persönlichen Karten-, IBAN- oder Kundenkonto-Daten am Bon-Ende mit.{'\n'}
              • Smart-Einkaufszettel (Art. 6 Abs. 1 lit. b / f DSGVO): Eingegebene Einkaufslisten-Texte werden zur Mengenerkennung & Produktzuordnung an unser Backend und ggf. Google Gemini übermittelt – bitte keine Klarnamen oder privaten Daten eingeben.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              4. Werbung, Google AdMob, UMP & Apple ATT (Art. 6 Abs. 1 lit. a DSGVO / § 25 TDDDG)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              In den nativen Mobil-Apps (Android & iOS) schalten wir ab Version 1.1.0 dezente Bannerwerbung über Google AdMob (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland). AdMob wird erst nach Abfrage über die Google User Messaging Platform (UMP) und auf iOS zusätzlich gemäß Apples App Tracking Transparency (ATT) initialisiert. Dabei können – abhängig von deiner Auswahl – Geräte-/Werbe-IDs (Android Werbe-ID bzw. iOS IDFA), ungefähre IP-basierte Standortangaben sowie Anzeigen-Interaktionen verarbeitet werden. Du kannst deine Einwilligung jederzeit hier oder in den Geräteeinstellungen mit Wirkung für die Zukunft widerrufen.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              5. Empfänger, EU-Server & Drittlandtransfer (Art. 44 ff. DSGVO)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Produkt-, Filial- und Preisdaten liegen auf EU-Servern in Frankfurt am Main (AWS eu-central-1, Neon). Bei optionalen KI-Funktionen über Google Gemini (Google LLC) sowie beim globalen AdMob-Abruf über Google LLC kann eine Übermittlung in die USA auf Grundlage von EU-Standardvertragsklauseln (SCC) bzw. EU-US Data Privacy Framework erfolgen.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              6. Speicherdauer & Betroffenenrechte (Art. 15–21, 77 DSGVO)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Einkaufszettel, Alarme und Bon-Historie verbleiben nur lokal auf deinem Gerät, bis du sie löschst. Gemeldete anonyme Regal-/Bonpreise bleiben ohne Personenbezug zur Preisaktualisierung gespeichert. Es findet keine automatisierte Entscheidungsfindung (Art. 22 DSGVO) statt. Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerruf erteilter Einwilligungen (Art. 7 Abs. 3 DSGVO) sowie Beschwerde bei einer Datenschutzaufsichtsbehörde (z. B. BayLDA, Ansbach).
            </Text>

            {consentState.privacyOptionsRequired ? (
              <Pressable
                onPress={() => void openAdPrivacyOptions()}
                style={[
                  styles.resetBtn,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}>
                <Ionicons name="shield-checkmark-outline" size={16} color={theme.primary} />
                <Text style={[styles.resetBtnText, { color: theme.text }]}>
                  Werbe- & Datenschutz-Einwilligung ändern
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={handleResetLocalData}
              style={[
                styles.resetBtn,
                {
                  backgroundColor: resetDone ? theme.backgroundSelected : theme.background,
                  borderColor: theme.primary,
                },
              ]}>
              <Ionicons name="trash-outline" size={16} color={theme.primary} />
              <Text style={[styles.resetBtnText, { color: theme.primary }]}>
                {resetDone
                  ? 'Lokale App-Daten zurückgesetzt ✓'
                  : 'Lokale Zettel-, Bon- & Standortdaten zurücksetzen'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {tab === 'transparenz' ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Text style={[styles.heading, { color: theme.text }]}>
              Preisangaben (PAngV), KI & Lizenzen
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              1. Preistransparenz (§ 7 PAngV) & Unverbindlichkeit
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              • Alle Preise sind unverbindliche Orientierungswerte aus Partner-Feeds, Prospekten oder Community-Scans und tragen Quelle sowie Zeitstempel. Maßgeblich ist stets der Preis an der Ladenkasse bzw. im Checkout des verlinkten Online-Shops.{'\n'}
              • Online-Preise werden inkl. ausgewiesener Standard-Versandkosten dargestellt.{'\n'}
              • Bei pfandpflichtigen Getränken gelten die angezeigten Preise zzgl. gesetzlichem Pfand (§ 7 PAngV).{'\n'}
              • Coupons & Rabatte gelten nur gemäß den jeweiligen Händlerbedingungen (z. B. Mindestbestellwert, App-Aktivierung).
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              2. Werbung, Partnerlinks & Ranking (§ 5a UWG / § 6 DDG)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Shop-Links mit der Kennzeichnung „Partnerlink *“ oder „Anzeige“ können Affiliate-Links (z. B. über Awin, TradeTracker, Adcell oder Amazon) sein, bei denen Preiso im Verkaufsfall eine Provision erhält. Das Preisranking erfolgt stets unabhängig und objektiv nach Gesamtpreis (Produktpreis + Versand).
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              3. KI-Transparenz (EU AI Act Art. 50)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Die Erkennung fotografierter Kassenbons, das Zerlegen von Einkaufszettel-Texten sowie die semantische Ähnlichkeitssuche nutzen KI-Sprach- und Embedding-Modelle. Ergebnisse sind automatische Vorschläge – bitte Positionen und Preise vor der Verwendung kurz prüfen.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              4. Offene Datenquellen & Lizenzen (ODbL / CC-BY-SA)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              • Produktstammdaten: Open Food Facts, Open Beauty Facts & Open Products Facts (ODbL – Open Database License).{'\n'}
              • Offene Kassenbon-/Filialpreise: Open Prices (prices.openfoodfacts.org, ODbL / CC-BY-SA).{'\n'}
              • Geodaten, Filialstandorte & Umkreisauflösung: © OpenStreetMap-Mitwirkende (ODbL) & OpenPLZ API.
            </Text>
          </View>
        ) : null}

        {tab === 'nutzung' ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Text style={[styles.heading, { color: theme.text }]}>
              Nutzungsbedingungen & DSA-Hinweise
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              1. Leistungsgegenstand (kein eigener Shop)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Preiso ist ein unentgeltliches Informations- und Einkaufszettel-Werkzeug für Verbraucher. Kaufverträge über Produkte kommen ausschließlich direkt im stationären Handel oder im jeweiligen verlinkten Online-Shop zustande – nicht mit Preiso.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              2. Marken- & Kennzeichenrechte (§ 23 MarkenG)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Genannte Handelsketten und Marken (z. B. Lidl, REWE, ALDI, Netto, EDEKA, Kaufland, dm, Rossmann, OBI, BAUHAUS, HORNBACH, toom, MediaMarkt, SATURN, Amazon) sind Eigentum der jeweiligen Rechteinhaber und dienen ausschließlich der sachlichen Verbraucherinformation zur Preis- und Sortimentszuordnung.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              3. Community-Meldungen, Freistellung & Meldekanal (Art. 16 DSA)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Bei Regalpreis- oder Kassenbon-Meldungen dürfen ausschließlich selbst festgestellte, wahrheitsgemäße Preise ohne rechtswidrige Inhalte oder fremde personenbezogene Daten übermittelt werden. Verletzt ein Nutzer hierbei schuldhaft Rechte Dritter, stellt er Preiso auf erstes Anfordern von entsprechenden Ansprüchen Dritter im gesetzlich zulässigen Umfang frei. Unrichtige Preise, abgelaufene Coupons oder mögliche Rechtsverstöße können jederzeit an kontakt@preiso.app oder über https://www.preiso.app/kontakt gemeldet werden und werden unverzüglich geprüft und entfernt.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              4. Ausschluss der Gewährleistung für fremde Preise, Produktdaten, Allergene & KI
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Preiso agiert ausschließlich als unentgeltlicher technischer Informationsdienst ohne allgemeine Vorabprüfungs- oder Überwachungspflicht (Art. 8 DSA). Preiso übernimmt keinerlei Gewähr für Aktualität, Richtigkeit oder Vollständigkeit von Händlerpreisen, Verfügbarkeiten, Filial-Entfernungen, Coupon-Bedingungen, errechneten Sparpotenzialen sowie automatischen KI-Vorschlägen (Smart-Einkaufszettel / Kassenbon-OCR). Ebenso wird keine Haftung für Produktbeschreibungen, Packungsgrößen, Nährwerte oder Allergene aus Drittquellen (z. B. Open Food / Beauty / Products Facts) übernommen – maßgeblich ist stets die jeweilige Produktverpackung sowie der Endpreis im Markt bzw. Online-Checkout.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              5. Maximal zulässige Haftungsbeschränkung (§ 309 Nr. 7 BGB)
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Bei unentgeltlicher Nutzung der App ist die Haftung für leichte Fahrlässigkeit ausgeschlossen, soweit keine wesentlichen Vertragspflichten (Kardinalpflichten) verletzt werden; bei leicht fahrlässiger Verletzung einer Kardinalpflicht ist die Haftung auf den vertragstypischen, vorhersehbaren Schaden begrenzt. Eine Haftung für entgangenen Gewinn, mittelbare Schäden, Folgeschäden oder technische Ausfälle außerhalb unseres Einflussbereichs besteht bei leichter Fahrlässigkeit nicht. Zwingende gesetzliche Haftung – nämlich für Vorsatz, grobe Fahrlässigkeit, Schäden an Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz – bleibt nach deutschem Recht (§ 309 Nr. 7 BGB) unberührt, da ein vollständiger Ausschluss insoweit gesetzlich unwirksam wäre.
            </Text>

            <Text style={[styles.subheading, { color: theme.text }]}>
              6. Haftung für externe Links & Händler-Websites
            </Text>
            <Text style={[styles.paragraph, { color: theme.textSecondary }]}>
              Für Inhalte, Preisänderungen, Verfügbarkeiten und Bestellabwicklung verlinkter Online-Shops oder Partnerangebote sind ausschließlich deren jeweilige Betreiber verantwortlich. Kauf- und Gewährleistungsansprüche bestehen ausschließlich gegenüber dem jeweiligen Händler.
            </Text>
          </View>
        ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    padding: Spacing.three,
    paddingBottom: 40,
  },
  innerWrap: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: 14,
  },
  tabSwitch: {
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  tabSwitchWrap: {
    flexWrap: 'wrap',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnGrid: {
    flex: 0,
    flexBasis: '48.8%',
    flexGrow: 1,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 10,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
  },
  subheading: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  paragraph: {
    fontSize: 13,
    lineHeight: 20,
  },
  resetBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  resetBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
