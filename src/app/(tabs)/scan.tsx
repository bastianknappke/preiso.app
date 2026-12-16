import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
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

import { StorePicker } from '@/components/preiso/StorePicker';
import { BottomTabInset, Elevation, MaxContentWidth, Spacing } from '@/constants/theme';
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

  const [receiptStore, setReceiptStore] = useState('');
  const [aiConsent, setAiConsent] = useState(false);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [scanStage, setScanStage] = useState<'preparing' | 'uploading' | 'matching' | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ScannedReceipt | null>(null);
  const [uploadJustSucceeded, setUploadJustSucceeded] = useState(false);

  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const resultAnchorY = useRef(0);

  const scrollToFeedback = () => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, resultAnchorY.current - 12),
        animated: true,
      });
    }, 80);
  };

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
    setUploadJustSucceeded(false);
    scrollToFeedback();
    if (Platform.OS !== 'web') {
      Alert.alert(title, message);
    }
  };

  const prepareReceiptPayload = async (
    asset: ImagePicker.ImagePickerAsset
  ): Promise<{ imageBase64: string; mimeType: string } | { error: string }> => {
    let base64 = asset.base64 ?? undefined;
    let mimeType = asset.mimeType ?? 'image/jpeg';

    if (!base64 && asset.uri?.startsWith('data:')) {
      const m = /^data:([^;]+);base64,(.+)$/i.exec(asset.uri);
      if (m) {
        mimeType = m[1] || mimeType;
        base64 = m[2];
      }
    }

    const rawStripped = base64 ? base64.replace(/^data:[^;]+;base64,/i, '') : '';
    const isAlreadySharpAndCompact =
      Boolean(rawStripped) &&
      rawStripped.length <= 2_400_000 &&
      (!asset.width || asset.width <= 1400);

    // Keep narrow/digital receipts (like Lidl Plus eBons) razor sharp if already under 2.4 MB;
    // only downscale & recompress large high-MP camera photos.
    if (asset.uri && !isAlreadySharpAndCompact) {
      try {
        const actions: ImageManipulator.Action[] =
          asset.width && asset.width > 1600 ? [{ resize: { width: 1600 } }] : [];
        const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
          compress: 0.84,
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
    setUploadJustSucceeded(false);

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
        quality: 0.85,
        base64: true,
        allowsEditing: false,
      });
      if (res.canceled || !res.assets[0]) return;
      imageUri = res.assets[0].uri;
      setPreviewUri(res.assets[0].uri);
      setScanningReceipt(true);
      setScanStage('preparing');
      scrollToFeedback();

      const prepared = await prepareReceiptPayload(res.assets[0]);
      if ('error' in prepared) {
        setScanningReceipt(false);
        setScanStage(null);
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
        quality: 0.85,
      });
      if (res.canceled || !res.assets[0]) return;
      imageUri = res.assets[0].uri;
      setPreviewUri(res.assets[0].uri);
      setScanningReceipt(true);
      setScanStage('preparing');
      scrollToFeedback();

      const prepared = await prepareReceiptPayload(res.assets[0]);
      if ('error' in prepared) {
        setScanningReceipt(false);
        setScanStage(null);
        reportReceiptIssue('Foto zu groß / unlesbar', prepared.error);
        return;
      }
      imageBase64 = prepared.imageBase64;
      mimeType = prepared.mimeType;
    } else {
      setPreviewUri(null);
      setScanningReceipt(true);
    }

    setScanStage('uploading');
    const stageTimer = setTimeout(() => {
      setScanStage('matching');
    }, 2400);

    try {
      const receipt = await ingestReceiptPhoto({
        storeName: receiptStore.trim() || (source === 'demo' ? 'EDEKA' : ''),
        branchLabel: `PLZ ${postalCode} · Kassenbon-OCR`,
        imageUri,
        imageBase64,
        mimeType,
      });
      setLastReceipt(receipt);
      setUploadJustSucceeded(true);
      scrollToFeedback();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Bitte nur einen gültigen, gut lesbaren Kassenbon ohne sensible Personendaten hochladen.';
      reportReceiptIssue('Beleg nicht übernommen', message);
    } finally {
      clearTimeout(stageTimer);
      setScanningReceipt(false);
      setScanStage(null);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Scanner</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Barcode prüfen oder Kassenbon mit KI erfassen
          </Text>
        </View>

        <View
          style={[
            styles.modeSwitch,
            { backgroundColor: theme.backgroundMuted },
          ]}>
          <Pressable
            onPress={() => setMode('barcode')}
            style={[
              styles.modeBtn,
              mode === 'barcode'
                ? [Elevation.card, { backgroundColor: theme.backgroundElement }]
                : null,
            ]}>
            <Ionicons
              name="barcode-outline"
              size={17}
              color={mode === 'barcode' ? theme.primary : theme.textSecondary}
            />
            <Text
              style={[
                styles.modeBtnText,
                { color: mode === 'barcode' ? theme.text : theme.textSecondary },
              ]}>
              Barcode
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setMode('receipt')}
            style={[
              styles.modeBtn,
              mode === 'receipt'
                ? [Elevation.card, { backgroundColor: theme.backgroundElement }]
                : null,
            ]}>
            <Ionicons
              name="receipt-outline"
              size={17}
              color={mode === 'receipt' ? theme.primary : theme.textSecondary}
            />
            <Text
              style={[
                styles.modeBtnText,
                { color: mode === 'receipt' ? theme.text : theme.textSecondary },
              ]}>
              Kassenbon (KI)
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
              <StorePicker
                value={receiptStore}
                onChangeText={setReceiptStore}
                placeholder="Automatisch vom Bon oder Markt wählen..."
                allowAutoOption
                accessibilityLabel="Markt für Kassenbon wählen oder eingeben"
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

              <View
                onLayout={(e) => {
                  resultAnchorY.current = e.nativeEvent.layout.y;
                }}
              />

              {scanningReceipt ? (
                <View
                  style={[
                    styles.progressCard,
                    { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                  ]}>
                  <View style={styles.progressHeader}>
                    <ActivityIndicator size="small" color={theme.primary} />
                    <Text style={[styles.progressTitle, { color: theme.text }]}>
                      Kassenbon wird analysiert...
                    </Text>
                  </View>

                  <View style={styles.progressBody}>
                    {previewUri ? (
                      <Image
                        source={{ uri: previewUri }}
                        style={[styles.receiptThumb, { borderColor: theme.border }]}
                        contentFit="cover"
                      />
                    ) : null}
                    <View style={styles.progressSteps}>
                      <View style={styles.stepRow}>
                        <Ionicons
                          name={scanStage === 'preparing' ? 'sync' : 'checkmark-circle'}
                          size={16}
                          color={theme.primary}
                        />
                        <Text style={[styles.stepText, { color: theme.text }]}>
                          {scanStage === 'preparing'
                            ? 'Foto wird optimiert...'
                            : 'Foto vorbereitet & hochgeladen'}
                        </Text>
                      </View>
                      <View style={styles.stepRow}>
                        <Ionicons
                          name={
                            scanStage === 'matching'
                              ? 'checkmark-circle'
                              : scanStage === 'uploading'
                                ? 'sync'
                                : 'ellipse-outline'
                          }
                          size={16}
                          color={
                            scanStage === 'uploading' || scanStage === 'matching'
                              ? theme.primary
                              : theme.textSecondary
                          }
                        />
                        <Text
                          style={[
                            styles.stepText,
                            {
                              color:
                                scanStage === 'uploading' || scanStage === 'matching'
                                  ? theme.text
                                  : theme.textSecondary,
                            },
                          ]}>
                          KI erkennt Artikel, Mengen &amp; Rabatte
                        </Text>
                      </View>
                      <View style={styles.stepRow}>
                        <Ionicons
                          name={scanStage === 'matching' ? 'sync' : 'ellipse-outline'}
                          size={16}
                          color={scanStage === 'matching' ? theme.primary : theme.textSecondary}
                        />
                        <Text
                          style={[
                            styles.stepText,
                            {
                              color: scanStage === 'matching' ? theme.text : theme.textSecondary,
                            },
                          ]}>
                          Markt- &amp; Online-Preise werden verglichen
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              ) : null}

              {receiptError ? (
                <View
                  style={[
                    styles.loadingBox,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.danger },
                  ]}>
                  <Ionicons name="alert-circle" size={18} color={theme.danger} />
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
                  { backgroundColor: theme.backgroundElement, borderColor: theme.primary },
                ]}>
                {uploadJustSucceeded ? (
                  <View
                    style={[
                      styles.successBanner,
                      { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                    ]}>
                    <Ionicons name="checkmark-circle" size={22} color={theme.primary} />
                    <View style={styles.successBannerText}>
                      <Text style={[styles.successTitle, { color: theme.primary }]}>
                        Kassenbon erfolgreich hochgeladen &amp; analysiert!
                      </Text>
                      <Text style={[styles.successSub, { color: theme.textSecondary }]}>
                        Alle erkannten Stückpreise sind jetzt gespeichert und in „Bons &amp; Alarme“ abrufbar.
                      </Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.receiptResultHeader}>
                  <View style={styles.receiptKpiRow}>
                    <View style={[styles.kpiBox, { backgroundColor: theme.background }]}>
                      <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>Markt</Text>
                      <Text style={[styles.kpiVal, { color: theme.text }]} numberOfLines={1}>
                        {lastReceipt.storeName}
                      </Text>
                    </View>
                    <View style={[styles.kpiBox, { backgroundColor: theme.background }]}>
                      <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
                        Positionen
                      </Text>
                      <Text style={[styles.kpiVal, { color: theme.text }]}>
                        {lastReceipt.items.length} (
                        {lastReceipt.items.reduce((sum, i) => sum + (i.quantity ?? 1), 0)} Stk)
                      </Text>
                    </View>
                    <View style={[styles.kpiBox, { backgroundColor: theme.background }]}>
                      <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>Summe</Text>
                      <Text style={[styles.kpiVal, { color: theme.text }]}>
                        {formatEuro(lastReceipt.totalPaid)}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.sampleLabel, { color: theme.textSecondary }]}>
                    {lastReceipt.branchLabel} · {lastReceipt.dateLabel}
                  </Text>
                  <Text
                    style={[
                      styles.savingsValue,
                      {
                        color:
                          lastReceipt.potentialSavings > 0 ? theme.primary : theme.textSecondary,
                      },
                    ]}>
                    {lastReceipt.potentialSavings > 0
                      ? `Sparpotenzial bei anderen Märkten: ${formatEuro(lastReceipt.potentialSavings)}`
                      : 'Top eingekauft – kein günstigeres Angebot bei anderen Märkten bekannt'}
                  </Text>
                </View>

                {lastReceipt.items.map((line) => {
                  const qty = line.quantity && line.quantity > 1 ? line.quantity : 1;
                  const unitPrice = line.unitPrice ?? Number((line.paidPrice / qty).toFixed(2));
                  const hasCheaperOtherStore =
                    line.bestKnownPrice !== undefined &&
                    line.bestKnownPrice < unitPrice - 0.02 &&
                    Boolean(line.bestKnownStore);
                  return (
                    <View
                      key={line.id}
                      style={[styles.receiptLine, { borderTopColor: theme.border }]}>
                      <View style={styles.receiptLineInfo}>
                        <Text style={[styles.lineName, { color: theme.text }]}>
                          {qty > 1 ? `${qty}× ${line.matchedName}` : line.matchedName}
                        </Text>
                        {hasCheaperOtherStore ? (
                          <Text style={[styles.lineHint, { color: theme.primary }]}>
                            {qty > 1 ? `je ${formatEuro(unitPrice)} · ` : ''}
                            Günstiger: je {formatEuro(line.bestKnownPrice!)} bei {line.bestKnownStore}
                          </Text>
                        ) : (
                          <Text style={[styles.lineHint, { color: theme.textSecondary }]}>
                            {qty > 1
                              ? `je ${formatEuro(unitPrice)} · Top-Preis für diese Region`
                              : 'Top-Preis für diese Region'}
                          </Text>
                        )}
                      </View>
                      <View style={styles.linePriceCol}>
                        <Text style={[styles.linePrice, { color: theme.text }]}>
                          {formatEuro(line.paidPrice)}
                        </Text>
                        {qty > 1 ? (
                          <Text style={[styles.lineUnitSub, { color: theme.textSecondary }]}>
                            {qty} × {formatEuro(unitPrice)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}

                <View style={styles.resultActionsRow}>
                  <Pressable
                    onPress={() => router.push('/alarme')}
                    style={[styles.secondaryBtn, styles.flexBtn, { backgroundColor: theme.backgroundSelected }]}>
                    <Ionicons name="receipt-outline" size={16} color={theme.primary} />
                    <Text style={[styles.secondaryBtnText, { color: theme.primary }]}>
                      Im Spar-Hub ansehen
                    </Text>
                  </Pressable>
                </View>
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
    paddingTop: 12,
    paddingBottom: BottomTabInset + 16,
    gap: 14,
  },
  header: {
    gap: 2,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  modeSwitch: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
  },
  modeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionGap: {
    gap: 14,
  },
  cameraBox: {
    height: 230,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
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
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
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
  linePriceCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  linePrice: {
    fontSize: 14,
    fontWeight: '800',
  },
  lineUnitSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  progressCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 10,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  progressBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  receiptThumb: {
    width: 48,
    height: 68,
    borderRadius: 8,
    borderWidth: 1,
    flexShrink: 0,
  },
  progressSteps: {
    flex: 1,
    gap: 6,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
  },
  successBannerText: {
    flex: 1,
    gap: 2,
  },
  successTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  successSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  receiptKpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  kpiVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  resultActionsRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
});
