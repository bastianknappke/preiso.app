import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { formatEuro } from '@/services/basket-optimizer';
import type { ScannedReceipt } from '@/types/preiso';

type ScanMode = 'barcode' | 'receipt';

const SAMPLE_EANS = [
  { label: 'Coca-Cola Kiste', ean: '5449000054227' },
  { label: 'Lavazza 1 kg', ean: '8000070022409' },
  { label: 'Oatly Barista', ean: '7394376616501' },
];

export default function ScanScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { postalCode, findOrFetchProductByEan, ingestReceiptPhoto } = usePreiso();

  const [mode, setMode] = useState<ScanMode>('barcode');
  const [permission, requestPermission] = useCameraPermissions();
  const [scannedLock, setScannedLock] = useState(false);
  const [manualEan, setManualEan] = useState('');
  const [loadingEan, setLoadingEan] = useState(false);

  const [receiptStore, setReceiptStore] = useState('EDEKA');
  const [aiConsent, setAiConsent] = useState(false);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ScannedReceipt | null>(null);

  const handleResolveEan = async (rawCode: string) => {
    const clean = rawCode.replace(/\D/g, '');
    if (clean.length < 8 || loadingEan) {
      return;
    }
    setLoadingEan(true);
    const product = await findOrFetchProductByEan(clean);
    setLoadingEan(false);

    if (product) {
      setScannedLock(false);
      router.push(`/product/${product.id}`);
    } else {
      Alert.alert(
        'Produkt nicht erkannt',
        `Für Barcode ${clean} wurden weder lokal noch bei Open Food Facts Daten gefunden.`,
        [{ text: 'OK', onPress: () => setScannedLock(false) }]
      );
    }
  };

  const reportReceiptIssue = (title: string, message: string) => {
    setReceiptError(message);
    if (Platform.OS !== 'web') {
      Alert.alert(title, message);
    }
  };

  const prepareReceiptPayload = async (
    asset: ImagePicker.ImagePickerAsset
  ): Promise<{ imageBase64: string; mimeType: string } | { error: string }> => {
    let base64 = asset.base64 ?? undefined;
    let mimeType = asset.mimeType ?? 'image/jpeg';

    if (asset.uri) {
      try {
        const actions: ImageManipulator.Action[] =
          asset.width && asset.width > 1400 ? [{ resize: { width: 1400 } }] : [];
        const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
          compress: 0.72,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        });
        if (manipulated.base64) {
          base64 = manipulated.base64;
          mimeType = 'image/jpeg';
        }
      } catch {
        // Fall back to original asset payload if manipulation is unavailable on this runtime
      }
    }

    if (!base64) {
      return { error: 'Das Foto konnte nicht gelesen werden.' };
    }

    const stripped = base64.replace(/^data:[^;]+;base64,/i, '');
    if (stripped.length > 4_000_000) {
      return {
        error:
          'Das Bild ist trotz Komprimierung noch zu groß. Bitte fotografiere den Beleg etwas kompakter.',
      };
    }

    return { imageBase64: stripped, mimeType };
  };

  const handleReceiptCapture = async (source: 'camera' | 'library' | 'demo') => {
    if (scanningReceipt) return;
    setReceiptError(null);

    let imageUri: string | undefined;
    let imageBase64: string | undefined;
    let mimeType: string | undefined;

    if ((source === 'camera' || source === 'library') && !aiConsent) {
      reportReceiptIssue(
        'KI-Einwilligung erforderlich',
        'Bitte bestätige zuerst die Einwilligung zur KI-Auswertung (DSGVO) unterhalb des Eingabefelds.'
      );
      return;
    }

    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        reportReceiptIssue('Kamerazugriff fehlt', 'Bitte erlaube den Kamerazugriff für Kassenbons.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        quality: 0.75,
        base64: true,
        allowsEditing: false,
      });
      if (res.canceled || !res.assets[0]) return;
      imageUri = res.assets[0].uri;
      const prepared = await prepareReceiptPayload(res.assets[0]);
      if ('error' in prepared) {
        reportReceiptIssue('Foto zu groß / unlesbar', prepared.error);
        return;
      }
      imageBase64 = prepared.imageBase64;
      mimeType = prepared.mimeType;
    } else if (source === 'library') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        reportReceiptIssue('Zugriff fehlt', 'Bitte erlaube den Zugriff auf Fotos.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.75,
      });
      if (res.canceled || !res.assets[0]) return;
      imageUri = res.assets[0].uri;
      const prepared = await prepareReceiptPayload(res.assets[0]);
      if ('error' in prepared) {
        reportReceiptIssue('Foto zu groß / unlesbar', prepared.error);
        return;
      }
      imageBase64 = prepared.imageBase64;
      mimeType = prepared.mimeType;
    }

    setScanningReceipt(true);
    try {
      const receipt = await ingestReceiptPhoto({
        storeName: receiptStore.trim() || 'EDEKA',
        branchLabel: `PLZ ${postalCode} · Kassenbon-OCR`,
        imageUri,
        imageBase64,
        mimeType,
      });
      setLastReceipt(receipt);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Bitte nur einen gültigen, gut lesbaren Kassenbon ohne sensible Personendaten hochladen.';
      reportReceiptIssue('Beleg nicht übernommen', message);
    } finally {
      setScanningReceipt(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Preiso Scanner</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Barcode am Regal prüfen oder Kassenbon mit der Community teilen
          </Text>
        </View>

        <View
          style={[
            styles.modeSwitch,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Pressable
            onPress={() => setMode('barcode')}
            style={[
              styles.modeBtn,
              mode === 'barcode' ? { backgroundColor: theme.primary } : null,
            ]}>
            <Ionicons
              name="barcode-outline"
              size={18}
              color={mode === 'barcode' ? theme.primaryText : theme.text}
            />
            <Text
              style={[
                styles.modeBtnText,
                { color: mode === 'barcode' ? theme.primaryText : theme.text },
              ]}>
              Barcode-Scan
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setMode('receipt')}
            style={[
              styles.modeBtn,
              mode === 'receipt' ? { backgroundColor: theme.primary } : null,
            ]}>
            <Ionicons
              name="receipt-outline"
              size={18}
              color={mode === 'receipt' ? theme.primaryText : theme.text}
            />
            <Text
              style={[
                styles.modeBtnText,
                { color: mode === 'receipt' ? theme.primaryText : theme.text },
              ]}>
              Kassenbon-Scan
            </Text>
          </Pressable>
        </View>

        {mode === 'barcode' ? (
          <View style={styles.sectionGap}>
            <View
              style={[
                styles.cameraBox,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              {Platform.OS === 'web' ? (
                <View style={styles.cameraFallback}>
                  <Ionicons name="camera-outline" size={34} color={theme.textSecondary} />
                  <Text style={[styles.fallbackTitle, { color: theme.text }]}>
                    Live-Kamera auf iOS & Android
                  </Text>
                  <Text style={[styles.fallbackText, { color: theme.textSecondary }]}>
                    Im Web-Preview kannst du unten direkt eine EAN testen (inkl. Open Food Facts Live-Abfrage).
                  </Text>
                </View>
              ) : !permission?.granted ? (
                <View style={styles.cameraFallback}>
                  <Ionicons name="camera-outline" size={34} color={theme.primary} />
                  <Text style={[styles.fallbackTitle, { color: theme.text }]}>
                    Kamerazugriff für Barcodes
                  </Text>
                  <Text style={[styles.fallbackText, { color: theme.textSecondary }]}>
                    Scanne EAN-Codes direkt am Supermarktregal.
                  </Text>
                  <Pressable
                    onPress={requestPermission}
                    style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
                    <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                      Kamera freigeben
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <CameraView
                  style={styles.cameraView}
                  facing="back"
                  barcodeScannerSettings={{
                    barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
                  }}
                  onBarcodeScanned={
                    scannedLock
                      ? undefined
                      : (result) => {
                          setScannedLock(true);
                          handleResolveEan(result.data);
                        }
                  }
                />
              )}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                EAN / GTIN manuell prüfen
              </Text>
              <View style={styles.inputRow}>
                <TextInput
                  value={manualEan}
                  onChangeText={(txt) => setManualEan(txt.replace(/\D/g, ''))}
                  placeholder="z. B. 5449000054227"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
                  ]}
                />
                <Pressable
                  onPress={() => handleResolveEan(manualEan)}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
                  {loadingEan ? (
                    <ActivityIndicator color={theme.primaryText} />
                  ) : (
                    <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>Prüfen</Text>
                  )}
                </Pressable>
              </View>

              <Text style={[styles.sampleLabel, { color: theme.textSecondary }]}>
                Schnelltest:
              </Text>
              <View style={styles.sampleRow}>
                {SAMPLE_EANS.map((sample) => (
                  <Pressable
                    key={sample.ean}
                    onPress={() => handleResolveEan(sample.ean)}
                    style={[styles.sampleChip, { backgroundColor: theme.backgroundSelected }]}>
                    <Text style={[styles.sampleChipText, { color: theme.primary }]}>
                      {sample.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.sectionGap}>
            <View
              style={[
                styles.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                1 Kassenbon = alle Filialpreise aktuell
              </Text>
              <Text style={[styles.fallbackText, { color: theme.textSecondary, textAlign: 'left' }]}>
                Preiso liest Artikel & Preise vom Bon aus, zeigt dir sofort mögliches Sparpotenzial und aktualisiert die Preise für PLZ {postalCode}.
              </Text>

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Markt (optional)</Text>
              <TextInput
                value={receiptStore}
                onChangeText={setReceiptStore}
                placeholder="z. B. EDEKA, REWE, Lidl, Kaufland"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
                ]}
              />

              <Pressable
                onPress={() => setAiConsent((prev) => !prev)}
                style={[
                  styles.consentRow,
                  {
                    backgroundColor: theme.background,
                    borderColor: aiConsent ? theme.primary : theme.border,
                  },
                ]}>
                <Ionicons
                  name={aiConsent ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={aiConsent ? theme.primary : theme.textSecondary}
                />
                <View style={styles.consentTextWrap}>
                  <Text style={[styles.consentTitle, { color: theme.text }]}>
                    KI-Kassenbon-Auswertung erlauben (DSGVO)
                  </Text>
                  <Text style={[styles.consentSub, { color: theme.textSecondary }]}>
                    Foto wird zur Artikelerkennung an Gemini gesendet. Bitte keine Karten-/Kontodaten mitfotografieren.{' '}
                    <Text
                      onPress={(e) => {
                        e.stopPropagation();
                        router.push('/legal');
                      }}
                      style={{ color: theme.primary, fontWeight: '700' }}>
                      Details
                    </Text>
                  </Text>
                </View>
              </Pressable>

              <View style={styles.receiptActions}>
                <Pressable
                  disabled={scanningReceipt}
                  onPress={() => handleReceiptCapture('camera')}
                  style={[
                    styles.primaryBtn,
                    styles.flexBtn,
                    { backgroundColor: theme.primary, opacity: scanningReceipt ? 0.6 : 1 },
                  ]}>
                  <Ionicons name="camera" size={18} color={theme.primaryText} />
                  <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                    Bon fotografieren
                  </Text>
                </Pressable>

                <Pressable
                  disabled={scanningReceipt}
                  onPress={() => handleReceiptCapture('library')}
                  style={[
                    styles.secondaryBtn,
                    styles.flexBtn,
                    {
                      backgroundColor: theme.backgroundSelected,
                      opacity: scanningReceipt ? 0.6 : 1,
                    },
                  ]}>
                  <Ionicons name="images-outline" size={18} color={theme.primary} />
                  <Text style={[styles.secondaryBtnText, { color: theme.primary }]}>Foto wählen</Text>
                </Pressable>
              </View>

              {scanningReceipt ? (
                <View
                  style={[
                    styles.loadingBox,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                  ]}>
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
                    KI liest Kassenbon & vergleicht Preise...
                  </Text>
                </View>
              ) : null}

              {receiptError ? (
                <View
                  style={[
                    styles.loadingBox,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.danger },
                  ]}>
                  <Ionicons name="alert-circle" size={16} color={theme.danger} />
                  <Text style={[styles.loadingText, { color: theme.danger }]}>{receiptError}</Text>
                </View>
              ) : null}

              <Pressable
                disabled={scanningReceipt}
                onPress={() => handleReceiptCapture('demo')}
                style={[
                  styles.demoLinkBtn,
                  { borderColor: theme.border, opacity: scanningReceipt ? 0.6 : 1 },
                ]}>
                <Text style={[styles.demoLinkText, { color: theme.text }]}>
                  Test-Kassenbon sofort simulieren
                </Text>
              </Pressable>
            </View>

            {lastReceipt ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                ]}>
                <View style={styles.receiptResultHeader}>
                  <View>
                    <Text style={[styles.cardTitle, { color: theme.text }]}>
                      {lastReceipt.storeName} · {formatEuro(lastReceipt.totalPaid)}
                    </Text>
                    <Text style={[styles.sampleLabel, { color: theme.textSecondary }]}>
                      {lastReceipt.branchLabel} · {lastReceipt.items.length} Artikel in Datenbank übernommen
                    </Text>
                  </View>
                  <Text style={[styles.savingsValue, { color: theme.primary }]}>
                    Sparpotenzial {formatEuro(lastReceipt.potentialSavings)}
                  </Text>
                </View>

                {lastReceipt.items.map((line) => (
                  <View
                    key={line.id}
                    style={[styles.receiptLine, { borderTopColor: theme.border }]}>
                    <View style={styles.receiptLineInfo}>
                      <Text style={[styles.lineName, { color: theme.text }]}>
                        {line.matchedName}
                      </Text>
                      {line.bestKnownPrice !== undefined && line.bestKnownPrice < line.paidPrice ? (
                        <Text style={[styles.lineHint, { color: theme.primary }]}>
                          Günstiger: {formatEuro(line.bestKnownPrice)} bei {line.bestKnownStore}
                        </Text>
                      ) : (
                        <Text style={[styles.lineHint, { color: theme.textSecondary }]}>
                          Top-Preis für diese Region
                        </Text>
                      )}
                    </View>
                    <Text style={[styles.linePrice, { color: theme.text }]}>
                      {formatEuro(line.paidPrice)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    alignItems: 'center',
  },
  scroll: {
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  scrollContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: 32,
    gap: 14,
  },
  header: {
    gap: 2,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
  },
  modeSwitch: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionGap: {
    gap: 14,
  },
  cameraBox: {
    height: 240,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  cameraView: {
    flex: 1,
  },
  cameraFallback: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  fallbackTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  fallbackText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.three,
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  flexBtn: {
    flex: 1,
  },
  sampleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sampleChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  sampleChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  receiptActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  loadingText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    marginTop: 4,
  },
  consentTextWrap: {
    flex: 1,
    gap: 2,
  },
  consentTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  consentSub: {
    fontSize: 11,
    lineHeight: 16,
  },
  demoLinkBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  demoLinkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  receiptResultHeader: {
    gap: 4,
  },
  savingsValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  receiptLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  receiptLineInfo: {
    flex: 1,
    gap: 2,
  },
  lineName: {
    fontSize: 14,
    fontWeight: '700',
  },
  lineHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  linePrice: {
    fontSize: 14,
    fontWeight: '800',
  },
});
