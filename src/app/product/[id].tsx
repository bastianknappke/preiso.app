import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { OfferBadge } from '@/components/preiso/OfferBadge';
import { ScreenHeader } from '@/components/preiso/ScreenHeader';
import { StorePicker } from '@/components/preiso/StorePicker';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import {
  filterOffersByScope,
  formatEuro,
  getOfferTotalPrice,
  type OfferScope,
} from '@/services/basket-optimizer';

export default function ProductDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    products,
    loadingLocation,
    radiusKm,
    basket,
    addToBasket,
    reportCommunityPrice,
    upsertAlert,
    findOrFetchProductByEan,
  } = usePreiso();

  const product = useMemo(() => products.find((p) => p.id === id), [products, id]);
  const basketQty = useMemo(
    () => basket.find((b) => b.productId === id)?.quantity ?? 0,
    [basket, id]
  );

  const [scope, setScope] = useState<OfferScope>('all');
  const [reportStore, setReportStore] = useState('Lidl');
  const [reportPrice, setReportPrice] = useState('');
  const [alertPriceInput, setAlertPriceInput] = useState('');
  const [resolvingDeepLink, setResolvingDeepLink] = useState(false);

  useEffect(() => {
    if (product || loadingLocation || !id) return;
    const maybeEan = id.replace(/^(off-|op-|feed-)/, '').replace(/\D/g, '');
    if (maybeEan.length < 8) return;
    let cancelled = false;
    setResolvingDeepLink(true);
    void findOrFetchProductByEan(maybeEan).finally(() => {
      if (!cancelled) setResolvingDeepLink(false);
    });
    return () => {
      cancelled = true;
    };
  }, [product, loadingLocation, id, findOrFetchProductByEan]);

  if (!product) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <ScreenHeader title="Preisvergleich" />
        <View style={[styles.centered, { backgroundColor: theme.background }]}>
          {loadingLocation || resolvingDeepLink ? (
            <>
              <ActivityIndicator size="small" color={theme.primary} />
              <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                Lade Produktdaten &amp; Preise...
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>Produkt nicht gefunden</Text>
              <Pressable
                onPress={() => router.replace('/')}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                  Zurück zur Übersicht
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    );
  }

  const offers = filterOffersByScope(product.offers, scope, radiusKm);
  const bestTotal = offers[0] ? getOfferTotalPrice(offers[0]) : null;

  const handleSubmitPriceReport = async () => {
    const parsed = Number(reportPrice.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0 || !reportStore.trim()) {
      Alert.alert('Ungültige Eingabe', 'Bitte Marktname und gültigen Preis (z. B. 12,49) eingeben.');
      return;
    }
    const result = await reportCommunityPrice({
      productId: product.id,
      storeName: reportStore.trim(),
      price: parsed,
    });
    if (!result.ok) {
      Alert.alert(
        'Meldung abgelehnt',
        result.error ?? 'Dieser Preis oder Marktname konnte nicht übernommen werden.'
      );
      return;
    }
    setReportPrice('');
    Alert.alert(
      'Danke für deinen Hinweis!',
      `${formatEuro(parsed)} bei ${reportStore.trim()} ist jetzt für die Community sichtbar.`
    );
  };

  const handleSetAlert = () => {
    const fallback = bestTotal ? Number((bestTotal * 0.9).toFixed(2)) : 9.99;
    const parsed = alertPriceInput.trim()
      ? Number(alertPriceInput.replace(',', '.'))
      : fallback;

    if (!Number.isFinite(parsed) || parsed <= 0) {
      Alert.alert('Ungültiger Zielpreis', 'Bitte einen gültigen Zielpreis angeben.');
      return;
    }
    upsertAlert(product.id, parsed, 'both');
    setAlertPriceInput('');
    Alert.alert(
      'Preisalarm aktiviert',
      `Wir melden uns, sobald ${product.name} lokal oder online unter ${formatEuro(parsed)} fällt.`
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Preisvergleich" />
      <ScrollView
        style={[styles.scroll, { backgroundColor: theme.background }]}
        contentContainerStyle={styles.scrollContent}>
      <View style={styles.innerWrap}>
        <View
          style={[
            styles.headerCard,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Text style={[styles.brandText, { color: theme.primary }]}>
            {product.brand} · {product.category}
          </Text>
          <Text style={[styles.titleText, { color: theme.text }]}>{product.name}</Text>
          <Text style={[styles.metaText, { color: theme.textSecondary }]}>
            {product.packageSize} · EAN {product.ean}
          </Text>

          <View style={styles.actionRow}>
            <Pressable
              onPress={() => addToBasket(product.id, 1)}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
              <Ionicons name="checkbox-outline" size={18} color={theme.primaryText} />
              <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                {basketQty > 0
                  ? `Auf dem Einkaufszettel (${basketQty}×)`
                  : 'Auf den Einkaufszettel'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.scopeRow}>
          {(
            [
              { key: 'all', label: 'Alle (Lokal + Online)' },
              { key: 'local', label: `Lokal (${radiusKm} km)` },
              { key: 'online', label: 'Nur Online' },
            ] as const
          ).map((tab) => {
            const active = scope === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setScope(tab.key)}
                style={[
                  styles.scopeChip,
                  {
                    backgroundColor: active ? theme.primary : theme.backgroundElement,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.scopeText,
                    { color: active ? theme.primaryText : theme.text },
                  ]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Preise nach Gesamtpreis ({offers.length})
          </Text>

          {offers.length === 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                Noch keine Preise für diesen Filter vorhanden – melde unten den ersten Preis im Regal!
              </Text>
            </View>
          ) : (
            offers.map((offer, idx) => {
              const total = getOfferTotalPrice(offer);
              return (
                <View
                  key={offer.id}
                  style={[
                    styles.offerCard,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: idx === 0 ? theme.primary : theme.border,
                    },
                  ]}>
                  <View style={styles.offerLeft}>
                    <View style={styles.offerStoreRow}>
                      <Text style={[styles.offerStore, { color: theme.text }]}>
                        {offer.storeName}
                      </Text>
                      <OfferBadge source={offer.source} />
                    </View>
                    <Text style={[styles.offerBranch, { color: theme.textSecondary }]}>
                      {offer.branchLabel}
                    </Text>
                    <Text style={[styles.offerFreshness, { color: theme.textSecondary }]}>
                      {offer.freshnessLabel}
                      {offer.validUntilLabel ? ` · ${offer.validUntilLabel}` : ''}
                      {offer.deliveryEtaLabel ? ` · ${offer.deliveryEtaLabel}` : ''}
                    </Text>
                  </View>

                  <View style={styles.offerRight}>
                    <Text style={[styles.offerTotal, { color: theme.text }]}>
                      {formatEuro(total)}
                    </Text>
                    <Text style={[styles.offerShipping, { color: theme.textSecondary }]}>
                      {offer.storeType === 'online'
                        ? offer.shippingCost === 0
                          ? 'Gratis Versand'
                          : `inkl. ${formatEuro(offer.shippingCost)} Versand`
                        : offer.unitPriceLabel}
                    </Text>
                    {offer.affiliateUrl ? (
                      <Pressable
                        onPress={() => void Linking.openURL(offer.affiliateUrl!)}
                        style={[styles.shopLinkBtn, { backgroundColor: theme.backgroundSelected }]}>
                        <Text style={[styles.shopLinkText, { color: theme.primary }]}>
                          Partnerlink * →
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
          {offers.some((o) => Boolean(o.affiliateUrl)) ? (
            <Text style={[styles.offerFreshness, { color: theme.textSecondary }]}>
              * Partnerlink / Anzeige (§ 6 DDG) · Sortierung objektiv nach Gesamtpreis (Preis + Versand).
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Preis im Regal melden (Community)
          </Text>
          <View style={styles.formRow}>
            <StorePicker
              value={reportStore}
              onChangeText={setReportStore}
              placeholder="Markt (z. B. Lidl)"
              compact
              containerStyle={styles.storePickerInline}
              accessibilityLabel="Markt für Preismeldung wählen oder eingeben"
            />
            <TextInput
              value={reportPrice}
              onChangeText={setReportPrice}
              placeholder="Preis (€)"
              placeholderTextColor={theme.textSecondary}
              keyboardType="decimal-pad"
              style={[
                styles.priceInput,
                { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
              ]}
            />
            <Pressable
              onPress={handleSubmitPriceReport}
              style={[styles.smallBtn, { backgroundColor: theme.primary }]}>
              <Text style={[styles.smallBtnText, { color: theme.primaryText }]}>Melden</Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Preisalarm (Lokal & Online)
          </Text>
          <View style={styles.formRow}>
            <TextInput
              value={alertPriceInput}
              onChangeText={setAlertPriceInput}
              placeholder={
                bestTotal
                  ? `z. B. ${formatEuro(Number((bestTotal * 0.9).toFixed(2)))}`
                  : 'Zielpreis (€)'
              }
              placeholderTextColor={theme.textSecondary}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
              ]}
            />
            <Pressable
              onPress={handleSetAlert}
              style={[styles.smallBtn, { backgroundColor: theme.backgroundSelected }]}>
              <Text style={[styles.smallBtnText, { color: theme.primary }]}>Alarm aktivieren</Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/legal')}
          style={[styles.legalFooter, { borderColor: theme.border }]}>
          <Text style={[styles.legalFooterText, { color: theme.textSecondary }]}>
            Preise unverbindlich (Kassen-/Checkout-Preis maßgeblich) inkl. Versandkosten; bei Pfandware zzgl. gesetzlichem Pfand (§ 7 PAngV). Impressum, Datenschutz & KI-Hinweise →
          </Text>
        </Pressable>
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
  },
  headerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.three,
    gap: 6,
  },
  brandText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 13,
  },
  actionRow: {
    marginTop: 8,
    flexDirection: 'row',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  scopeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scopeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  scopeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  offerCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  offerLeft: {
    flex: 1,
    gap: 3,
  },
  offerStoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  offerStore: {
    fontSize: 15,
    fontWeight: '800',
  },
  offerBranch: {
    fontSize: 12,
    fontWeight: '500',
  },
  offerFreshness: {
    fontSize: 11,
  },
  offerRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  offerTotal: {
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  offerShipping: {
    fontSize: 11,
  },
  shopLinkBtn: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  shopLinkText: {
    fontSize: 11,
    fontWeight: '700',
  },
  formRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minWidth: 115,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  storePickerInline: {
    flex: 1,
    minWidth: 130,
  },
  priceInput: {
    width: 82,
    minWidth: 74,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  smallBtn: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 10,
    flexShrink: 0,
  },
  smallBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  legalFooter: {
    borderTopWidth: 1,
    paddingTop: 12,
    paddingBottom: 4,
  },
  legalFooterText: {
    fontSize: 11,
    lineHeight: 16,
  },
});
