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
import { PreisoLogo } from '@/components/preiso/PreisoLogo';
import { ProductCard } from '@/components/preiso/ProductCard';
import { WelcomeOnboardingModal } from '@/components/preiso/WelcomeOnboardingModal';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { fetchAutoDetectedLocation } from '@/services/api';
import { filterOffersByScope, formatEuro, getOfferTotalPrice } from '@/services/basket-optimizer';
import { PRO_RADIUS_OPTIONS, STANDARD_RADIUS_OPTIONS } from '@/services/pro';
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
    catalogTotalCount,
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
    try {
      let coords: { lat: number; lng: number } | undefined;

      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        coords = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            reject,
            { enableHighAccuracy: false, timeout: 7000 }
          );
        });
      } else {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            'Standort nicht freigegeben',
            'Du kannst deine Postleitzahl auch direkt oben antippen und ändern.'
          );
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
      } else {
        Alert.alert('Standort erkannt', 'Postleitzahl konnte nicht eindeutig ermittelt werden.');
      }
    } catch {
      const ipFallback = await fetchAutoDetectedLocation();
      if (ipFallback?.postalCode) {
        setPostalCode(ipFallback.postalCode);
      } else if (Platform.OS !== 'web') {
        Alert.alert('Hinweis', 'Standort konnte gerade nicht automatisch ermittelt werden.');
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
        <View style={styles.topHeader}>
          <PreisoLogo size={isCompact ? 34 : 42} compact={isCompact} isPro={isPro} />

          <View style={[styles.headerActions, isCompact ? styles.headerActionsCompact : null]}>
            <Pressable
              onPress={() => setShowOnboarding(true)}
              accessibilityLabel="Wie Preiso funktioniert"
              style={[
                styles.legalBtn,
                isCompact ? styles.legalBtnCompact : null,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Ionicons name="help-circle-outline" size={isCompact ? 17 : 18} color={theme.text} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/legal')}
              accessibilityLabel="Rechtliches und Datenschutz"
              style={[
                styles.legalBtn,
                isCompact ? styles.legalBtnCompact : null,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Ionicons name="shield-checkmark-outline" size={isCompact ? 17 : 18} color={theme.text} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/scan')}
              style={[
                styles.scanShortcut,
                isCompact ? styles.scanShortcutCompact : null,
                { backgroundColor: theme.primary },
              ]}>
              <Ionicons name="barcode-outline" size={16} color={theme.primaryText} />
              <Text style={[styles.scanShortcutText, { color: theme.primaryText }]}>Scan</Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.locationBar,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <View style={styles.locationLeft}>
            <Ionicons name="location-outline" size={17} color={theme.primary} />
            <Text style={[styles.plzPrefix, { color: theme.textSecondary }]}>PLZ</Text>
            <TextInput
              value={postalCode}
              onChangeText={(txt) => setPostalCode(txt.replace(/\D/g, '').slice(0, 5))}
              keyboardType="number-pad"
              maxLength={5}
              style={[styles.plzInput, { color: theme.text }]}
              accessibilityLabel="Postleitzahl"
            />
            {loadingLocation ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Text style={[styles.cityLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                {cityName}
              </Text>
            )}
            <Pressable
              onPress={handleLocateMe}
              style={[styles.gpsPill, { backgroundColor: theme.backgroundSelected }]}>
              {locating ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <>
                  <Ionicons name="navigate-outline" size={14} color={theme.primary} />
                  <Text style={[styles.gpsText, { color: theme.primary }]}>GPS</Text>
                </>
              )}
            </Pressable>
          </View>

          <View style={styles.radiusGroup}>
            {(isPro ? PRO_RADIUS_OPTIONS : STANDARD_RADIUS_OPTIONS).map((km) => {
              const active = radiusKm === km;
              return (
                <Pressable
                  key={km}
                  onPress={() => setRadiusKm(km)}
                  style={[
                    styles.radiusChip,
                    {
                      backgroundColor: active ? theme.primary : theme.background,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.radiusText,
                      { color: active ? theme.primaryText : theme.textSecondary },
                    ]}>
                    {km} km
                  </Text>
                </Pressable>
              );
            })}
            {!isPro ? (
              <Pressable
                onPress={() => router.push('/pro')}
                style={[styles.proRadiusPill, { backgroundColor: theme.backgroundSelected }]}>
                <Ionicons name="sparkles" size={11} color={theme.primary} />
                <Text style={[styles.proRadiusText, { color: theme.primary }]}>Pro 50 km</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <Ionicons name="search" size={18} color={theme.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleEanSearchIfNumeric}
            placeholder="Produkt, Marke oder EAN..."
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
          />
          {searchingLive ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : query.length > 0 ? (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>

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
                style={[
                  styles.categoryPill,
                  {
                    backgroundColor: active ? theme.primary : theme.backgroundElement,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.categoryText,
                    { color: active ? theme.primaryText : theme.text },
                  ]}>
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.catalogMetaRow}>
          <Text style={[styles.catalogMetaText, { color: theme.textSecondary }]}>
            {query.trim()
              ? `${filteredProducts.length} Treffer (${catalogTotalCount.toLocaleString('de-DE')} Produkte mit Preis)`
              : `${selectedCategory === 'Alle' ? 'Gesamtkatalog' : selectedCategory}: ${filteredProducts.length.toLocaleString('de-DE')} von ${categoryInfo.totalCount.toLocaleString('de-DE')} mit Preis`}
          </Text>
          {!query.trim() && categoryInfo.hasMore ? (
            <Pressable onPress={() => void loadMoreCatalogProducts(selectedCategory)}>
              <Text style={[styles.catalogLoadLink, { color: theme.primary }]}>
                {loadingMoreProducts ? 'Lädt…' : '+30 laden'}
              </Text>
            </Pressable>
          ) : null}
        </View>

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
              if (!showDeals && !showRegionBanner) return undefined;
              return (
                <View style={styles.listHeaderWrap}>
                  {showDeals ? (
                    <View style={styles.dealsSection}>
                      <View style={styles.dealsTitleRow}>
                        <Ionicons name="flame" size={16} color={theme.primary} />
                        <Text style={[styles.dealsTitle, { color: theme.text }]}>
                          Top-Deals heute in {cityName}
                        </Text>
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
                              style={[
                                styles.dealCard,
                                {
                                  backgroundColor: theme.backgroundElement,
                                  borderColor: theme.border,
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
                                  style={[
                                    styles.dealAddBtn,
                                    {
                                      backgroundColor:
                                        qty > 0 ? theme.primary : theme.backgroundSelected,
                                    },
                                  ]}>
                                  <Text
                                    style={[
                                      styles.dealAddBtnText,
                                      { color: qty > 0 ? theme.primaryText : theme.primary },
                                    ]}>
                                    {qty > 0 ? `${qty}×` : '+'}
                                  </Text>
                                </Pressable>
                              </View>
                              <View style={styles.dealBodyRow}>
                                {deal.product.imageUrl ? (
                                  <Image
                                    source={{ uri: deal.product.imageUrl }}
                                    style={[styles.dealThumb, { backgroundColor: theme.background }]}
                                    contentFit="contain"
                                  />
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
                        { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                      ]}>
                      <Ionicons name="sparkles-outline" size={18} color={theme.primary} />
                      <View style={styles.regionBannerTextWrap}>
                        <Text style={[styles.regionBannerTitle, { color: theme.text }]}>
                          {cityName} ({postalCode}) · {radiusKm} km Umkreis
                        </Text>
                        <Text style={[styles.regionBannerSub, { color: theme.textSecondary }]}>
                          Online-Preise aktiv · Noch keine lokalen Meldungen hier – scanne einen Kassenbon oder melde einen Regalpreis!
                        </Text>
                      </View>
                    </Pressable>
                  ) : null}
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
            <View style={{ gap: 12 }}>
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
                      Weitere 30 von {categoryInfo.totalCount.toLocaleString('de-DE')} Produkten laden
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
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Kein Treffer in der lokalen Liste
              </Text>
              <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                Tippe eine 8- bis 13-stellige EAN ein oder nutze den Barcode-Scanner für eine Live-Abfrage.
              </Text>
              {query.replace(/\D/g, '').length >= 8 ? (
                <Pressable
                  onPress={handleEanSearchIfNumeric}
                  style={[styles.lookupBtn, { backgroundColor: theme.primary }]}>
                  {lookingUpEan ? (
                    <ActivityIndicator color={theme.primaryText} />
                  ) : (
                    <Text style={[styles.lookupBtnText, { color: theme.primaryText }]}>
                      EAN live bei Open Food Facts suchen
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          }
        />
      </View>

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
    paddingTop: Spacing.two,
    gap: 12,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  logoTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  scanShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  scanShortcutCompact: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  headerActionsCompact: {
    gap: 5,
  },
  legalBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  legalBtnCompact: {
    width: 34,
    height: 34,
  },
  scanShortcutText: {
    fontSize: 13,
    fontWeight: '700',
  },
  locationBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    rowGap: 6,
    columnGap: 6,
  },
  locationLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  plzPrefix: {
    fontSize: 12,
    fontWeight: '600',
  },
  plzInput: {
    fontSize: 14,
    fontWeight: '700',
    width: 50,
    paddingVertical: 2,
  },
  cityLabel: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    maxWidth: 110,
  },
  gpsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  gpsText: {
    fontSize: 12,
    fontWeight: '700',
  },
  radiusGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  proRadiusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proRadiusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  radiusChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  radiusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  categoryScroll: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 40,
  },
  categoryRow: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    gap: 12,
    paddingBottom: 24,
  },
  emptyState: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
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
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  lookupBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  regionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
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
  catalogMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  catalogMetaText: {
    fontSize: 12,
    fontWeight: '600',
  },
  catalogLoadLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadMoreBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  listHeaderWrap: {
    gap: 12,
  },
  dealsSection: {
    gap: 8,
  },
  dealsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dealsTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  dealsScrollRow: {
    gap: 10,
    paddingVertical: 2,
  },
  dealCard: {
    width: 214,
    borderRadius: 16,
    borderWidth: 1,
    padding: 11,
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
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
  },
  dealAddBtn: {
    minWidth: 26,
    height: 26,
    borderRadius: 999,
    paddingHorizontal: 7,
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
    gap: 9,
  },
  dealThumb: {
    width: 38,
    height: 38,
    borderRadius: 8,
  },
  dealInfo: {
    flex: 1,
    gap: 2,
  },
  dealName: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
  },
  dealPrice: {
    fontSize: 13,
    fontWeight: '800',
  },
});
