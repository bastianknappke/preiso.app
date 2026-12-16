import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/preiso/AdBanner';
import { LocationSheetModal } from '@/components/preiso/LocationSheetModal';
import { PreisoLogo } from '@/components/preiso/PreisoLogo';
import { ProductCard } from '@/components/preiso/ProductCard';
import { WelcomeOnboardingModal } from '@/components/preiso/WelcomeOnboardingModal';
import { BottomTabInset, Elevation, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { fetchAutoDetectedLocation } from '@/services/api';
import { filterOffersByScope, formatEuro, getOfferTotalPrice } from '@/services/basket-optimizer';
import type { ProductCategory } from '@/types/preiso';

const CATEGORIES: Array<'Alle' | ProductCategory> = [
  'Alle',
  'Getränke',
  'Lebensmittel',
  'Haushalt',
  'Drogerie',
  'Elektronik',
  'Baumarkt',
];

const ONBOARDING_STORAGE_KEY = 'preiso_kassenbon_onboarding_v1';

export default function DiscoverScreen() {
  const { width } = useWindowDimensions();
  const isCompact = width < 430;
  const theme = useTheme();
  const router = useRouter();
  const {
    postalCode,
    setPostalCode,
    cityName,
    loadingLocation,
    radiusKm,
    setRadiusKm,
    isPro,
    products,
    loadingMoreProducts,
    getCategoryCatalogInfo,
    ensureCategoryCatalogLoaded,
    loadMoreCatalogProducts,
    basket,
    addToBasket,
    findOrFetchProductByEan,
    searchLiveCatalog,
  } = usePreiso();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Alle' | ProductCategory>('Alle');
  const [locating, setLocating] = useState(false);
  const [lookingUpEan, setLookingUpEan] = useState(false);
  const [searchingLive, setSearchingLive] = useState(false);
  const [remoteMatches, setRemoteMatches] = useState<typeof products>([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showLocationSheet, setShowLocationSheet] = useState(false);
  const [locationFeedback, setLocationFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    offerIpFallback?: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
      .then((seen) => {
        if (!cancelled && seen !== '1') {
          setShowOnboarding(true);
        }
      })
      .catch(() => {
        // Ignore storage read failure on restricted environments
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const closeOnboarding = (goToScan = false) => {
    setShowOnboarding(false);
    void AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, '1').catch(() => {
      // Ignore storage write failure
    });
    if (goToScan) {
      router.push('/scan');
    }
  };

  const categoryInfo = getCategoryCatalogInfo(selectedCategory);

  const topDeals = useMemo(() => {
    const deals: Array<{
      product: (typeof products)[number];
      bestPrice: number;
      bestStore: string;
      saving: number;
    }> = [];

    for (const product of products) {
      if (product.offers.length < 2) continue;
      const scoped = filterOffersByScope(product.offers, 'all', radiusKm);
      if (scoped.length < 2) continue;
      const cheapest = getOfferTotalPrice(scoped[0]);
      const highest = getOfferTotalPrice(scoped[scoped.length - 1]);
      const saving = Number((highest - cheapest).toFixed(2));
      if (saving >= 0.5) {
        deals.push({
          product,
          bestPrice: cheapest,
          bestStore: scoped[0].storeName,
          saving,
        });
      }
    }
    return deals.sort((a, b) => b.saving - a.saving).slice(0, 6);
  }, [products, radiusKm]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchingLive(false);
      setRemoteMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingLive(true);
      const hits = await searchLiveCatalog(trimmed, selectedCategory);
      if (!cancelled) {
        setRemoteMatches(hits);
        setSearchingLive(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, selectedCategory, searchLiveCatalog]);

  const basketQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of basket) {
      map.set(entry.productId, entry.quantity);
    }
    return map;
  }, [basket]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const localMatches = products.filter((item) => {
      if (item.offers.length === 0) {
        return false;
      }
      if (selectedCategory !== 'Alle' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.ean.includes(q)
      );
    });

    if (!q || remoteMatches.length === 0) {
      return localMatches;
    }

    const byEan = new Map(products.map((p) => [p.ean, p]));
    const seenEans = new Set(localMatches.map((p) => p.ean));
    const combined = [...localMatches];

    for (const hit of remoteMatches) {
      if (hit.offers.length === 0) {
        continue;
      }
      if (selectedCategory !== 'Alle' && hit.category !== selectedCategory) {
        continue;
      }
      if (!seenEans.has(hit.ean)) {
        seenEans.add(hit.ean);
        combined.push(byEan.get(hit.ean) ?? hit);
      }
    }
    return combined;
  }, [products, selectedCategory, query, remoteMatches]);

  const handleLocateMe = async () => {
    setLocating(true);
    setLocationFeedback(null);
    try {
      let coords: { lat: number; lng: number } | undefined;

      if (Platform.OS === 'web') {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          setLocationFeedback({
            type: 'error',
            text: 'Dieser Browser unterstützt keine GPS-/WLAN-Ortung. Bitte PLZ direkt eingeben.',
          });
          return;
        }
        coords = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            reject,
            { enableHighAccuracy: false, timeout: 4500, maximumAge: 300000 }
          );
        });
      } else {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setLocationFeedback({
            type: 'error',
            text: 'Standortfreigabe nicht erteilt. Bitte PLZ oben direkt eingeben.',
          });
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      }

      const detected = await fetchAutoDetectedLocation(coords);
      if (detected?.postalCode) {
        setPostalCode(detected.postalCode);
        setLocationFeedback({
          type: 'success',
          text: `Standort erkannt: ${detected.postalCode} ${detected.city}`,
        });
      } else {
        setLocationFeedback({
          type: 'error',
          text: 'Koordinaten konnten keiner deutschen PLZ zugeordnet werden. Bitte PLZ eintippen.',
        });
      }
    } catch (err) {
      const geoErr = err as { code?: number } | undefined;
      if (geoErr?.code === 1) {
        setLocationFeedback({
          type: 'error',
          text: 'Standort im Browser blockiert. Bitte Freigabe erlauben oder PLZ direkt eintippen.',
          offerIpFallback: true,
        });
      } else if (geoErr?.code === 3) {
        setLocationFeedback({
          type: 'error',
          text: 'Dieser Browser liefert gerade kein GPS/WLAN-Signal (in Safari/Chrome oder der App verfügbar). Bitte PLZ direkt eintippen.',
          offerIpFallback: true,
        });
      } else {
        setLocationFeedback({
          type: 'error',
          text: 'Geräte-Standort gerade nicht verfügbar. Bitte PLZ (z. B. 97453) direkt eintippen.',
          offerIpFallback: true,
        });
      }
    } finally {
      setLocating(false);
    }
  };

  const handleIpLocationFallback = async () => {
    setLocating(true);
    setLocationFeedback(null);
    try {
      const ipDetected = await fetchAutoDetectedLocation();
      if (ipDetected?.postalCode) {
        setPostalCode(ipDetected.postalCode);
        setLocationFeedback({
          type: 'success',
          text: `Ungefähr über Internet-IP erkannt: ${ipDetected.postalCode} ${ipDetected.city} (bei Bedarf oben anpassen).`,
        });
      } else {
        setLocationFeedback({
          type: 'error',
          text: 'IP-Standort konnte gerade nicht ermittelt werden. Bitte PLZ direkt eintippen.',
        });
      }
    } finally {
      setLocating(false);
    }
  };

  const handleEanSearchIfNumeric = async () => {
    const digits = query.replace(/\D/g, '');
    if (digits.length < 8 || filteredProducts.length > 0) {
      return;
    }
    setLookingUpEan(true);
    const found = await findOrFetchProductByEan(digits);
    setLookingUpEan(false);
    if (found) {
      router.push(`/product/${found.id}`);
    } else {
      Alert.alert('Nicht gefunden', `Keine Produktdaten für EAN ${digits} gefunden.`);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.innerWrap}>
        {/* Quiet 2030 Top Bar */}
        <View style={styles.topHeader}>
          <PreisoLogo size={isCompact ? 32 : 36} compact={isCompact} isPro={isPro} />

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                setLocationFeedback(null);
                setShowLocationSheet(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Standort und Suchradius ändern"
              style={({ pressed }) => [
                styles.locationTrigger,
                Elevation.card,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <Ionicons name="location" size={13} color={theme.primary} />
              <Text style={[styles.locationTriggerText, { color: theme.text }]} numberOfLines={1}>
                {isCompact
                  ? `${postalCode || 'PLZ'} · ${radiusKm} km`
                  : `${cityName} · ${radiusKm} km`}
              </Text>
              <Ionicons name="chevron-down" size={12} color={theme.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => setShowOnboarding(true)}
              accessibilityLabel="Wie Preiso funktioniert"
              hitSlop={6}
              style={({ pressed }) => [
                styles.iconAction,
                { backgroundColor: theme.backgroundMuted, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="help-outline" size={17} color={theme.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/legal')}
              accessibilityLabel="Rechtliches und Datenschutz"
              hitSlop={6}
              style={({ pressed }) => [
                styles.iconAction,
                { backgroundColor: theme.backgroundMuted, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="shield-checkmark-outline" size={16} color={theme.textSecondary} />
            </Pressable>
          </View>
        </View>

        {/* Hero Search Pill with Integrated Scan Trigger */}
        <View
          style={[
            styles.searchBox,
            Elevation.card,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Ionicons name="search" size={18} color={theme.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleEanSearchIfNumeric}
            placeholder="Produkt, Marke oder EAN suchen…"
            placeholderTextColor={theme.textTertiary}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
          />
          {searchingLive ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.textTertiary} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => router.push('/scan')}
            accessibilityLabel="Barcode oder Kassenbon scannen"
            style={({ pressed }) => [
              styles.inlineScanBtn,
              { backgroundColor: theme.backgroundSelected, opacity: pressed ? 0.75 : 1 },
            ]}>
            <Ionicons name="scan-outline" size={17} color={theme.primary} />
          </Pressable>
        </View>

        {/* Clean Borderless Category Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
          style={styles.categoryScroll}>
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <Pressable
                key={category}
                onPress={() => {
                  setSelectedCategory(category);
                  if (!query.trim()) {
                    void ensureCategoryCatalogLoaded(category);
                  }
                }}
                style={({ pressed }) => [
                  styles.categoryPill,
                  {
                    backgroundColor: active ? theme.text : theme.backgroundMuted,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}>
                <Text
                  style={[
                    styles.categoryText,
                    { color: active ? theme.backgroundElement : theme.textSecondary },
                  ]}>
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {query.trim().length > 0 ? (
          <Text style={[styles.searchCountLine, { color: theme.textSecondary }]}>
            {filteredProducts.length} Treffer in {cityName} ({radiusKm} km)
          </Text>
        ) : null}

        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (!query.trim() && categoryInfo.hasMore && !loadingMoreProducts) {
              void loadMoreCatalogProducts(selectedCategory);
            }
          }}
          ListHeaderComponent={
            (() => {
              const showDeals = !query.trim() && selectedCategory === 'Alle' && topDeals.length > 0;
              const showRegionBanner =
                !loadingLocation &&
                postalCode.length === 5 &&
                filteredProducts.length > 0 &&
                !filteredProducts.some((item) =>
                  item.offers.some(
                    (o) =>
                      o.storeType !== 'online' &&
                      (o.distanceKm === null || o.distanceKm <= radiusKm)
                  )
                );

              return (
                <View style={styles.listHeaderWrap}>
                  {showDeals ? (
                    <View style={styles.dealsSection}>
                      <View style={styles.sectionHeaderRow}>
                        <Text style={[styles.sectionTitle, { color: theme.text }]}>
                          Top-Deals in {cityName}
                        </Text>
                        {!isPro ? (
                          <Pressable
                            onPress={() => router.push('/pro')}
                            style={[
                              styles.proChipSmall,
                              { backgroundColor: theme.backgroundSelected },
                            ]}>
                            <Ionicons name="sparkles" size={11} color={theme.primary} />
                            <Text style={[styles.proChipSmallText, { color: theme.primary }]}>
                              50 km Radar
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.dealsScrollRow}>
                        {topDeals.map((deal) => {
                          const qty = basketQtyMap.get(deal.product.id) ?? 0;
                          return (
                            <Pressable
                              key={deal.product.id}
                              onPress={() => router.push(`/product/${deal.product.id}`)}
                              style={({ pressed }) => [
                                styles.dealCard,
                                Elevation.card,
                                {
                                  backgroundColor: theme.backgroundElement,
                                  borderColor: theme.border,
                                  opacity: pressed ? 0.92 : 1,
                                },
                              ]}>
                              <View style={styles.dealTopRow}>
                                <View
                                  style={[
                                    styles.dealSavingBadge,
                                    { backgroundColor: theme.backgroundSelected },
                                  ]}>
                                  <Text style={[styles.dealSavingText, { color: theme.primary }]}>
                                    -{formatEuro(deal.saving)}
                                  </Text>
                                </View>
                                <Pressable
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    addToBasket(deal.product.id, 1);
                                  }}
                                  hitSlop={6}
                                  style={[
                                    styles.dealAddBtn,
                                    {
                                      backgroundColor:
                                        qty > 0 ? theme.primary : theme.backgroundMuted,
                                    },
                                  ]}>
                                  <Text
                                    style={[
                                      styles.dealAddBtnText,
                                      { color: qty > 0 ? theme.primaryText : theme.text },
                                    ]}>
                                    {qty > 0 ? `${qty}×` : '+'}
                                  </Text>
                                </Pressable>
                              </View>
                              <View style={styles.dealBodyRow}>
                                {deal.product.imageUrl ? (
                                  <View
                                    style={[
                                      styles.dealThumbWrap,
                                      { backgroundColor: theme.backgroundMuted },
                                    ]}>
                                    <Image
                                      source={{ uri: deal.product.imageUrl }}
                                      style={styles.dealThumb}
                                      contentFit="contain"
                                    />
                                  </View>
                                ) : null}
                                <View style={styles.dealInfo}>
                                  <Text
                                    style={[styles.dealName, { color: theme.text }]}
                                    numberOfLines={2}>
                                    {deal.product.name}
                                  </Text>
                                  <Text style={[styles.dealPrice, { color: theme.primary }]}>
                                    {formatEuro(deal.bestPrice)}{' '}
                                    <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>
                                      · {deal.bestStore}
                                    </Text>
                                  </Text>
                                </View>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  ) : null}

                  {showRegionBanner ? (
                    <Pressable
                      onPress={() => router.push('/scan')}
                      style={[
                        styles.regionBanner,
                        { backgroundColor: theme.backgroundSelected },
                      ]}>
                      <Ionicons name="sparkles-outline" size={18} color={theme.primary} />
                      <View style={styles.regionBannerTextWrap}>
                        <Text style={[styles.regionBannerTitle, { color: theme.text }]}>
                          {cityName} · {radiusKm} km Umkreis
                        </Text>
                        <Text style={[styles.regionBannerSub, { color: theme.textSecondary }]}>
                          Online-Preise aktiv. Scanne einen Kassenbon, um lokale Filialpreise hinzuzufügen.
                        </Text>
                      </View>
                    </Pressable>
                  ) : null}

                  <Text style={[styles.feedHeading, { color: theme.text }]}>
                    {selectedCategory === 'Alle' ? 'Preisvergleich' : selectedCategory}
                  </Text>
                </View>
              );
            })()
          }
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              radiusKm={radiusKm}
              basketQty={basketQtyMap.get(item.id) ?? 0}
              onPress={() => router.push(`/product/${item.id}`)}
              onAddToBasket={() => addToBasket(item.id, 1)}
            />
          )}
          ListFooterComponent={
            <View style={styles.footerWrap}>
              {!query.trim() && categoryInfo.hasMore ? (
                <Pressable
                  onPress={() => void loadMoreCatalogProducts(selectedCategory)}
                  style={[
                    styles.loadMoreBtn,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                  ]}>
                  {loadingMoreProducts ? (
                    <ActivityIndicator size="small" color={theme.primary} />
                  ) : (
                    <Text style={[styles.loadMoreBtnText, { color: theme.primary }]}>
                      Weitere 30 Produkte laden ({categoryInfo.totalCount.toLocaleString('de-DE')})
                    </Text>
                  )}
                </Pressable>
              ) : null}
              <AdBanner placement="discover" />
            </View>
          }
          ListEmptyComponent={
            <View
              style={[
                styles.emptyState,
                Elevation.card,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Ionicons name="search-outline" size={28} color={theme.textTertiary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Kein Treffer in dieser Auswahl
              </Text>
              <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                Tippe eine 8- bis 13-stellige EAN ein oder nutze den Scanner für eine Live-Abfrage.
              </Text>
              {query.replace(/\D/g, '').length >= 8 ? (
                <Pressable
                  onPress={handleEanSearchIfNumeric}
                  style={[styles.lookupBtn, { backgroundColor: theme.primary }]}>
                  {lookingUpEan ? (
                    <ActivityIndicator color={theme.primaryText} />
                  ) : (
                    <Text style={[styles.lookupBtnText, { color: theme.primaryText }]}>
                      EAN live suchen
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          }
        />
      </View>

      <LocationSheetModal
        visible={showLocationSheet}
        postalCode={postalCode}
        cityName={cityName}
        radiusKm={radiusKm}
        isPro={isPro}
        locating={locating}
        loadingLocation={loadingLocation}
        feedback={locationFeedback}
        onChangePostalCode={(next) => {
          setLocationFeedback(null);
          setPostalCode(next);
        }}
        onChangeRadius={setRadiusKm}
        onDetectGps={() => void handleLocateMe()}
        onDetectIpFallback={() => void handleIpLocationFallback()}
        onOpenPro={() => router.push('/pro')}
        onClose={() => setShowLocationSheet(false)}
      />

      <WelcomeOnboardingModal
        visible={showOnboarding}
        cityName={cityName}
        postalCode={postalCode}
        onDismiss={() => closeOnboarding(false)}
        onScanNow={() => closeOnboarding(true)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    alignItems: 'center',
  },
  innerWrap: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three,
    paddingTop: 10,
    gap: 12,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  locationTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 1,
  },
  locationTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    maxWidth: 138,
  },
  iconAction: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 7,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    minWidth: 0,
  },
  inlineScanBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  categoryScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  categoryRow: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  categoryPill: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 999,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  searchCountLine: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  listContent: {
    gap: 10,
    paddingBottom: BottomTabInset + 16,
  },
  listHeaderWrap: {
    gap: 14,
    marginTop: 2,
  },
  dealsSection: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  proChipSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proChipSmallText: {
    fontSize: 11,
    fontWeight: '800',
  },
  dealsScrollRow: {
    gap: 10,
    paddingVertical: 2,
  },
  dealCard: {
    width: 204,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 9,
  },
  dealTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dealSavingBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dealSavingText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dealAddBtn: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealAddBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  dealBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dealThumbWrap: {
    width: 42,
    height: 42,
    borderRadius: 10,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dealThumb: {
    width: '100%',
    height: '100%',
  },
  dealInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dealName: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
    letterSpacing: -0.1,
  },
  dealPrice: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  regionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 13,
  },
  regionBannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  regionBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  regionBannerSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  feedHeading: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
    paddingTop: 2,
  },
  footerWrap: {
    gap: 12,
    marginTop: 6,
  },
  loadMoreBtn: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyState: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  lookupBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  lookupBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
