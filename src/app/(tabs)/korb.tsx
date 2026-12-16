import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/preiso/AdBanner';
import { OfferBadge } from '@/components/preiso/OfferBadge';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { formatEuro, getBestOffer, getOfferForStore, getOfferTotalPrice } from '@/services/basket-optimizer';
import type { ProductItem } from '@/types/preiso';

const QUICK_BUNDLES = [
  {
    id: 'test',
    label: '✨ Beispiel: 2x Spezi, Nutella, 3x Skyr, Brötchen',
    text: '2x Spezi, Nutella, 3x Skyr, Brötchen',
  },
  {
    id: 'breakfast',
    label: '☕ Frühstück',
    text: 'Vollmilch, Lavazza Kaffee, Nutella, Brötchen',
  },
  {
    id: 'party',
    label: '🎉 Party & Getränke',
    text: 'Coca-Cola Kiste, 2x Paulaner Spezi, Red Bull',
  },
  {
    id: 'diy',
    label: '🎨 Renovieren',
    text: 'Alpinaweiß Wandfarbe, tesa Malerband, Kleben statt bohren',
  },
] as const;

const GROCERY_STORES = [
  { id: 'Lidl', label: 'Lidl' },
  { id: 'REWE', label: 'REWE' },
  { id: 'ALDI', label: 'ALDI' },
  { id: 'Netto', label: 'Netto' },
  { id: 'Kaufland', label: 'Kaufland' },
  { id: 'EDEKA', label: 'EDEKA' },
] as const;

const DRUGSTORE_STORES = [{ id: 'dm', label: 'dm' }] as const;

const HARDWARE_STORES = [
  { id: 'OBI', label: 'OBI' },
  { id: 'BAUHAUS', label: 'BAUHAUS' },
  { id: 'HORNBACH', label: 'HORNBACH' },
  { id: 'toom', label: 'toom' },
] as const;

const ELECTRONICS_STORES = [
  { id: 'MediaMarkt', label: 'MediaMarkt' },
  { id: 'SATURN', label: 'SATURN' },
] as const;

export default function ShoppingListScreen() {
  const theme = useTheme();
  const router = useRouter();
  const {
    postalCode,
    cityName,
    products,
    basket,
    customListItems,
    radiusKm,
    targetStore,
    setTargetStore,
    rematchingStore,
    coupons,
    enabledCouponIds,
    couponSavings,
    basketOptimization,
    targetStoreTrip,
    toggleCoupon,
    addToBasket,
    setBasketQuantity,
    toggleBasketChecked,
    swapBasketProduct,
    addSmartShoppingInput,
    toggleCustomListChecked,
    setCustomListQuantity,
    clearCheckedItems,
    searchLiveCatalog,
  } = usePreiso();

  const [smartInput, setSmartInput] = useState('');
  const [resolvingSmart, setResolvingSmart] = useState(false);
  const [suggestions, setSuggestions] = useState<ProductItem[]>([]);
  const [lastSmartSummary, setLastSmartSummary] = useState<string | null>(null);
  const [shoppingMode, setShoppingMode] = useState(false);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const activeItems = useMemo(
    () =>
      basket
        .map((entry) => ({ entry, product: productMap.get(entry.productId) }))
        .filter((pair): pair is { entry: typeof basket[number]; product: ProductItem } =>
          Boolean(pair.product)
        )
        .sort((a, b) => Number(Boolean(a.entry.checked)) - Number(Boolean(b.entry.checked))),
    [basket, productMap]
  );

  const sortedCustomItems = useMemo(
    () => [...customListItems].sort((a, b) => Number(a.checked) - Number(b.checked)),
    [customListItems]
  );

  const hasCheckedItems = useMemo(
    () => basket.some((b) => b.checked) || customListItems.some((c) => c.checked),
    [basket, customListItems]
  );

  const checkProgress = useMemo(() => {
    const total = activeItems.length + sortedCustomItems.length;
    const checked =
      activeItems.filter((i) => i.entry.checked).length +
      sortedCustomItems.filter((c) => c.checked).length;
    const remainingEstimate = activeItems.reduce((sum, item) => {
      if (item.entry.checked) return sum;
      const offer =
        targetStore !== 'Alle'
          ? getOfferForStore(item.product, targetStore, radiusKm) ??
            getBestOffer(item.product, 'all', radiusKm)
          : getBestOffer(item.product, 'all', radiusKm);
      return sum + (offer ? getOfferTotalPrice(offer) * item.entry.quantity : 0);
    }, 0);
    const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
    return {
      total,
      checked,
      pct,
      remainingEstimate: Number(remainingEstimate.toFixed(2)),
    };
  }, [activeItems, sortedCustomItems, targetStore, radiusKm]);

  const handleShareList = async () => {
    const lines: string[] = [
      `Preiso Einkaufszettel (${cityName} ${postalCode}${targetStore !== 'Alle' ? ` · Zielmarkt: ${targetStore}` : ''})`,
      '',
    ];
    for (const { entry, product } of activeItems) {
      const offer =
        targetStore !== 'Alle'
          ? getOfferForStore(product, targetStore, radiusKm) ??
            getBestOffer(product, 'all', radiusKm)
          : getBestOffer(product, 'all', radiusKm);
      const prefix = entry.checked ? '✓' : '☐';
      lines.push(
        `${prefix} ${entry.quantity}× ${product.name}` +
          (offer ? ` (${formatEuro(getOfferTotalPrice(offer))} · ${offer.storeName})` : '')
      );
    }
    for (const custom of sortedCustomItems) {
      lines.push(`${custom.checked ? '✓' : '☐'} ${custom.quantity}× ${custom.title}`);
    }
    const text = lines.join('\n');
    try {
      await Share.share({ message: text });
    } catch {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setLastSmartSummary('Einkaufszettel in die Zwischenablage kopiert');
      }
    }
  };

  const listScope = useMemo(() => {
    const uncheckedProducts = activeItems.filter((i) => !i.entry.checked).map((i) => i.product);
    const uncheckedCustom = sortedCustomItems.filter((c) => !c.checked);
    const isEmpty = uncheckedProducts.length === 0 && uncheckedCustom.length === 0;

    const hasGrocery =
      isEmpty ||
      uncheckedProducts.some(
        (p) =>
          p.category === 'Lebensmittel' ||
          p.category === 'Getränke' ||
          p.category === 'Haushalt' ||
          p.offers.some((o) => o.storeType === 'supermarket' || o.storeType === 'discount')
      ) ||
      uncheckedCustom.some((c) => c.category !== 'Baumarkt' && c.category !== 'Elektronik');

    const hasDrugstore = uncheckedProducts.some(
      (p) =>
        p.category === 'Drogerie' ||
        p.category === 'Haushalt' ||
        p.offers.some((o) => o.storeType === 'drugstore')
    );

    const hasHardware =
      uncheckedProducts.some(
        (p) => p.category === 'Baumarkt' || p.offers.some((o) => o.storeType === 'hardware')
      ) || uncheckedCustom.some((c) => c.category === 'Baumarkt');

    const hasElectronics =
      uncheckedProducts.some(
        (p) => p.category === 'Elektronik' || p.offers.some((o) => o.storeType === 'electronics')
      ) || uncheckedCustom.some((c) => c.category === 'Elektronik');

    const hasOnline =
      isEmpty || uncheckedProducts.some((p) => p.offers.some((o) => o.storeType === 'online'));

    return { hasGrocery, hasDrugstore, hasHardware, hasElectronics, hasOnline };
  }, [activeItems, sortedCustomItems]);

  const visibleTargetStoreOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [
      { id: 'Alle', label: 'Bester Mix (Smart-Split)' },
    ];
    if (listScope.hasGrocery) opts.push(...GROCERY_STORES);
    if (listScope.hasDrugstore) opts.push(...DRUGSTORE_STORES);
    if (listScope.hasHardware) opts.push(...HARDWARE_STORES);
    if (listScope.hasElectronics) opts.push(...ELECTRONICS_STORES);
    if (listScope.hasOnline) opts.push({ id: 'Amazon', label: 'Amazon' });
    return opts;
  }, [listScope]);

  const visibleStoreSet = useMemo(
    () => new Set(visibleTargetStoreOptions.map((o) => o.id.toLowerCase())),
    [visibleTargetStoreOptions]
  );

  useEffect(() => {
    if (targetStore !== 'Alle' && !visibleStoreSet.has(targetStore.toLowerCase())) {
      setTargetStore('Alle');
    }
  }, [targetStore, visibleStoreSet, setTargetStore]);

  const visibleCoupons = useMemo(
    () =>
      coupons.filter(
        (c) =>
          c.discountType !== 'info' &&
          (visibleStoreSet.has(c.storeChain.toLowerCase()) ||
            c.storeChain.toLowerCase() === 'flaschenpost')
      ),
    [coupons, visibleStoreSet]
  );

  const mixedTourSummary = useMemo(() => {
    const decisions = basketOptimization.smartSplitDecisions;
    if (decisions.length === 0) return null;
    const groceryDecisions = decisions.filter(
      (d) =>
        d.product.category === 'Lebensmittel' ||
        d.product.category === 'Getränke' ||
        d.product.category === 'Haushalt' ||
        d.product.category === 'Drogerie'
    );
    const hardwareDecisions = decisions.filter((d) => d.product.category === 'Baumarkt');
    const electronicsDecisions = decisions.filter((d) => d.product.category === 'Elektronik');
    const activeGroups = [
      groceryDecisions.length > 0
        ? {
            label: 'Supermarkt & Drogerie',
            count: groceryDecisions.length,
            total: groceryDecisions.reduce((s, d) => s + d.lineTotal, 0),
          }
        : null,
      hardwareDecisions.length > 0
        ? {
            label: 'Baumarkt-Stopp',
            count: hardwareDecisions.length,
            total: hardwareDecisions.reduce((s, d) => s + d.lineTotal, 0),
          }
        : null,
      electronicsDecisions.length > 0
        ? {
            label: 'Elektronik',
            count: electronicsDecisions.length,
            total: electronicsDecisions.reduce((s, d) => s + d.lineTotal, 0),
          }
        : null,
    ].filter((g): g is { label: string; count: number; total: number } => Boolean(g));
    return activeGroups.length >= 2 ? activeGroups : null;
  }, [basketOptimization.smartSplitDecisions]);

  useEffect(() => {
    const trimmed = smartInput.trim();
    // Show instant autocomplete only when typing a single item (not a multi-item comma list)
    if (trimmed.length < 2 || trimmed.includes(',') || trimmed.includes('\n')) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const hits = await searchLiveCatalog(trimmed, 'Alle');
      if (!cancelled) {
        setSuggestions(hits.filter((h) => h.offers.length > 0).slice(0, 4));
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [smartInput, searchLiveCatalog]);

  const handleSmartSubmit = async (overrideText?: string) => {
    const text = (overrideText ?? smartInput).trim();
    if (!text || resolvingSmart) return;
    setResolvingSmart(true);
    setSuggestions([]);
    const res = await addSmartShoppingInput(text);
    setResolvingSmart(false);
    setSmartInput('');
    setLastSmartSummary(
      `${res.matchedCount} echte Produkte erkannt` +
        (res.customCount > 0 ? ` · ${res.customCount} manuell ergänzt` : '')
    );
  };

  const handlePickSuggestion = (item: ProductItem) => {
    addToBasket(item.id, 1);
    setSmartInput('');
    setSuggestions([]);
    setLastSmartSummary(`„${item.name}“ zum Einkaufszettel hinzugefügt`);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Einkaufszettel</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {cityName} ({postalCode}) · {radiusKm} km Umkreis
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setShoppingMode((prev) => !prev)}
              style={[
                styles.modeToggleBtn,
                {
                  backgroundColor: shoppingMode ? theme.primary : theme.backgroundElement,
                  borderColor: shoppingMode ? theme.primary : theme.border,
                },
              ]}>
              <Ionicons
                name={shoppingMode ? 'checkmark-done' : 'cart-outline'}
                size={15}
                color={shoppingMode ? theme.primaryText : theme.primary}
              />
              <Text
                style={[
                  styles.modeToggleText,
                  { color: shoppingMode ? theme.primaryText : theme.text },
                ]}>
                {shoppingMode ? 'Im Laden ✓' : 'Im Laden'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleShareList()}
              accessibilityLabel="Einkaufszettel teilen"
              style={[
                styles.shareBtn,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <Ionicons name="share-outline" size={17} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {checkProgress.total > 0 ? (
          <View
            style={[
              styles.progressCard,
              {
                backgroundColor: shoppingMode ? theme.backgroundSelected : theme.backgroundElement,
                borderColor: shoppingMode ? theme.primary : theme.border,
              },
            ]}>
            <View style={styles.progressTopRow}>
              <Text style={[styles.progressTitle, { color: theme.text }]}>
                {checkProgress.checked} von {checkProgress.total} erledigt ({checkProgress.pct} %)
              </Text>
              <Text style={[styles.progressMeta, { color: theme.primary }]}>
                Offen: ca. {formatEuro(checkProgress.remainingEstimate)}
              </Text>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: theme.background }]}>
              <View
                style={[
                  styles.progressFill,
                  { backgroundColor: theme.primary, width: `${checkProgress.pct}%` },
                ]}
              />
            </View>
          </View>
        ) : null}

        <View style={styles.optionalStoreBar}>
          <View style={styles.smartHeaderRow}>
            <Ionicons name="storefront-outline" size={14} color={theme.textSecondary} />
            <Text style={[styles.optionalStoreLabel, { color: theme.textSecondary }]}>
              Zielmarkt (optional)
            </Text>
            {rematchingStore ? <ActivityIndicator size="small" color={theme.primary} /> : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.storeChipsRow}>
            {visibleTargetStoreOptions.map((option) => {
              const selected = targetStore === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => setTargetStore(option.id)}
                  style={[
                    styles.storeChip,
                    {
                      backgroundColor: selected ? theme.primary : theme.backgroundElement,
                      borderColor: selected ? theme.primary : theme.border,
                    },
                  ]}>
                  {option.id === 'Alle' ? (
                    <Ionicons
                      name="sparkles"
                      size={12}
                      color={selected ? theme.primaryText : theme.primary}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.storeChipText,
                      { color: selected ? theme.primaryText : theme.text },
                    ]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {targetStore !== 'Alle' ? (
            <Text style={[styles.storePickerHint, { color: theme.primary }]}>
              Fokus {targetStore}: Eigenmarken & Filialpreise werden bevorzugt (auch unten über das Ranking wählbar).
            </Text>
          ) : null}
        </View>

        {!shoppingMode ? (
          <View
            style={[
              styles.smartCard,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <View style={styles.smartHeaderRow}>
              <Ionicons name="sparkles" size={16} color={theme.primary} />
              <Text style={[styles.smartTitle, { color: theme.text }]}>
                Smart-Eingabe (Einzeln oder ganze Liste)
              </Text>
            </View>

            <View style={styles.smartInputRow}>
              <TextInput
                value={smartInput}
                onChangeText={setSmartInput}
                onSubmitEditing={() => void handleSmartSubmit()}
                placeholder={
                  targetStore === 'Alle'
                    ? 'z. B. 2x Spezi, Milch...'
                    : `z. B. Spezi für ${targetStore}...`
                }
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.smartInput,
                  { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
                ]}
                returnKeyType="done"
              />
              <Pressable
                onPress={() => void handleSmartSubmit()}
                style={[styles.smartBtn, { backgroundColor: theme.primary }]}>
                {resolvingSmart ? (
                  <ActivityIndicator size="small" color={theme.primaryText} />
                ) : (
                  <Text style={[styles.smartBtnText, { color: theme.primaryText }]}>Hinzufügen</Text>
                )}
              </Pressable>
            </View>

            {suggestions.length > 0 ? (
              <View style={[styles.suggestionsBox, { borderColor: theme.border }]}>
                <Text style={[styles.suggestionsHeading, { color: theme.textSecondary }]}>
                  {targetStore === 'Alle'
                    ? 'Echte Produkte aus Neon (antippen):'
                    : `Passende Produkte für ${targetStore} (antippen):`}
                </Text>
                {suggestions.map((item) => {
                  const storeOffer =
                    targetStore !== 'Alle' ? getOfferForStore(item, targetStore, radiusKm) : null;
                  const best = storeOffer ?? getBestOffer(item, 'all', radiusKm);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handlePickSuggestion(item)}
                      style={[styles.suggestionRow, { borderTopColor: theme.border }]}>
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={[styles.suggestionThumb, { backgroundColor: theme.background }]}
                          contentFit="contain"
                        />
                      ) : null}
                      <View style={styles.suggestionInfo}>
                        <Text style={[styles.suggestionName, { color: theme.text }]} numberOfLines={1}>
                          {item.brand} · {item.name}
                        </Text>
                        <Text style={[styles.suggestionMeta, { color: theme.textSecondary }]}>
                          {item.packageSize}
                          {storeOffer
                            ? ` · bei ${targetStore}: ${formatEuro(getOfferTotalPrice(storeOffer))}`
                            : best
                              ? ` · ab ${formatEuro(getOfferTotalPrice(best))} (${best.storeName})`
                              : ''}
                        </Text>
                      </View>
                      <Ionicons name="add-circle" size={22} color={theme.primary} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.smartFooterRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bundleRow}>
                {QUICK_BUNDLES.map((bundle) => (
                  <Pressable
                    key={bundle.id}
                    onPress={() => void handleSmartSubmit(bundle.text)}
                    style={[styles.exampleChip, { backgroundColor: theme.backgroundSelected }]}>
                    <Text style={[styles.exampleChipText, { color: theme.primary }]}>
                      {bundle.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              {lastSmartSummary ? (
                <Text style={[styles.summaryHint, { color: theme.primary }]}>{lastSmartSummary}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {activeItems.length === 0 && sortedCustomItems.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Dein Einkaufszettel ist leer
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Tippe oben Produkte ein oder füge Artikel direkt aus der Suche hinzu.
            </Text>
            <Pressable
              onPress={() => router.push('/')}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
              <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                Produkte entdecken
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Abhak-Liste ({activeItems.length + sortedCustomItems.length})
                </Text>
                {hasCheckedItems ? (
                  <Pressable onPress={clearCheckedItems}>
                    <Text style={[styles.clearCheckedText, { color: theme.primary }]}>
                      Erledigte aufräumen
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {activeItems.map(({ entry, product }) => {
                const storeOffer =
                  targetStore !== 'Alle'
                    ? getOfferForStore(product, targetStore, radiusKm)
                    : null;
                const best = getBestOffer(product, 'all', radiusKm);
                const checked = Boolean(entry.checked);
                const isStoreBrand =
                  targetStore !== 'Alle' &&
                  `${product.brand} ${product.name}`
                    .toLowerCase()
                    .includes(targetStore.toLowerCase());
                return (
                  <View
                    key={product.id}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: theme.backgroundElement,
                        borderColor: theme.border,
                        opacity: checked ? 0.58 : 1,
                      },
                    ]}>
                    <View style={styles.itemRow}>
                      <Pressable
                        onPress={() => toggleBasketChecked(product.id)}
                        style={styles.checkHit}>
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={checked ? theme.primary : theme.textSecondary}
                        />
                      </Pressable>

                      {product.imageUrl ? (
                        <Image
                          source={{ uri: product.imageUrl }}
                          style={[styles.itemThumb, { backgroundColor: theme.background }]}
                          contentFit="contain"
                        />
                      ) : null}

                      <Pressable
                        onPress={() =>
                          shoppingMode
                            ? toggleBasketChecked(product.id)
                            : router.push(`/product/${product.id}`)
                        }
                        style={styles.itemLeft}>
                        <Text
                          style={[
                            styles.itemName,
                            {
                              color: theme.text,
                              textDecorationLine: checked ? 'line-through' : 'none',
                            },
                          ]}
                          numberOfLines={2}>
                          {product.brand && product.brand !== 'Unbekannt'
                            ? `${product.brand} · ${product.name}`
                            : product.name}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.itemBottomRow}>
                      <Pressable
                        onPress={() =>
                          shoppingMode
                            ? toggleBasketChecked(product.id)
                            : router.push(`/product/${product.id}`)
                        }
                        style={styles.itemMetaWrap}>
                        {targetStore !== 'Alle' ? (
                          storeOffer ? (
                            <Text style={[styles.itemMeta, { color: theme.primary }]} numberOfLines={2}>
                              ✓ Bei {targetStore}: {formatEuro(getOfferTotalPrice(storeOffer))} ·{' '}
                              {product.packageSize}
                              {best &&
                              best.storeName.toLowerCase() !== targetStore.toLowerCase() &&
                              getOfferTotalPrice(best) < getOfferTotalPrice(storeOffer)
                                ? ` (woanders ab ${formatEuro(getOfferTotalPrice(best))})`
                                : ''}
                            </Text>
                          ) : (
                            <Text
                              style={[
                                styles.itemMeta,
                                { color: isStoreBrand ? theme.primary : theme.textSecondary },
                              ]}
                              numberOfLines={2}>
                              {isStoreBrand
                                ? `✓ ${targetStore}-Produkt (${product.packageSize}) · Preis vor Ort`
                                : best
                                  ? `Kein ${targetStore}-Preis · ab ${formatEuro(getOfferTotalPrice(best))} (${best.storeName})`
                                  : `${product.packageSize} · Kein ${targetStore}-Preis hinterlegt`}
                            </Text>
                          )
                        ) : (
                          <Text style={[styles.itemMeta, { color: theme.textSecondary }]} numberOfLines={2}>
                            {product.category} · {product.packageSize}
                            {best
                              ? ` · ab ${formatEuro(getOfferTotalPrice(best))} (${best.storeName})`
                              : ' · Noch kein Preis'}
                          </Text>
                        )}
                      </Pressable>

                      <View style={styles.stepper}>
                        <Pressable
                          onPress={() => addToBasket(product.id, -1)}
                          style={[styles.stepBtn, { backgroundColor: theme.background }]}>
                          <Ionicons name="remove" size={16} color={theme.text} />
                        </Pressable>
                        <Text style={[styles.stepQty, { color: theme.text }]}>{entry.quantity}</Text>
                        <Pressable
                          onPress={() => setBasketQuantity(product.id, entry.quantity + 1)}
                          style={[styles.stepBtn, { backgroundColor: theme.background }]}>
                          <Ionicons name="add" size={16} color={theme.text} />
                        </Pressable>
                      </View>
                    </View>

                    {!shoppingMode && entry.alternatives && entry.alternatives.length > 0 && !checked ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.altRow}>
                        <Text style={[styles.altLabel, { color: theme.textSecondary }]}>
                          Wechseln:
                        </Text>
                        {entry.alternatives.map((alt) => (
                          <Pressable
                            key={alt.id}
                            onPress={() => swapBasketProduct(product.id, alt)}
                            style={[styles.altChip, { backgroundColor: theme.background }]}>
                            <Text style={[styles.altChipText, { color: theme.text }]} numberOfLines={1}>
                              {alt.brand} · {alt.name} ({alt.packageSize})
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    ) : null}
                  </View>
                );
              })}

              {sortedCustomItems.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                      opacity: item.checked ? 0.58 : 1,
                    },
                  ]}>
                  <View style={styles.itemRow}>
                    <Pressable
                      onPress={() => toggleCustomListChecked(item.id)}
                      style={styles.checkHit}>
                      <Ionicons
                        name={item.checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={item.checked ? theme.primary : theme.textSecondary}
                      />
                    </Pressable>

                    <View style={styles.itemLeft}>
                      <Text
                        style={[
                          styles.itemName,
                          {
                            color: theme.text,
                            textDecorationLine: item.checked ? 'line-through' : 'none',
                          },
                        ]}>
                        {item.title}
                      </Text>
                      <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                        {item.category} · Freier Zettel-Eintrag
                      </Text>
                    </View>

                    <View style={styles.stepper}>
                      <Pressable
                        onPress={() => setCustomListQuantity(item.id, item.quantity - 1)}
                        style={[styles.stepBtn, { backgroundColor: theme.background }]}>
                        <Ionicons name="remove" size={16} color={theme.text} />
                      </Pressable>
                      <Text style={[styles.stepQty, { color: theme.text }]}>{item.quantity}</Text>
                      <Pressable
                        onPress={() => setCustomListQuantity(item.id, item.quantity + 1)}
                        style={[styles.stepBtn, { backgroundColor: theme.background }]}>
                        <Ionicons name="add" size={16} color={theme.text} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
            </View>

            {!shoppingMode && targetStore !== 'Alle' && targetStoreTrip ? (
              <View
                style={[
                  styles.heroCard,
                  { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                ]}>
                <View style={styles.heroTop}>
                  <View style={styles.heroBadge}>
                    <Ionicons name="storefront" size={14} color={theme.primary} />
                    <Text style={[styles.heroBadgeText, { color: theme.primary }]}>
                      Dein Einkauf bei {targetStoreTrip.storeName}
                    </Text>
                  </View>
                  <Text style={[styles.savingsPill, { color: theme.primary }]}>
                    {targetStoreTrip.coveredItems.length}/{targetStoreTrip.totalItems} mit Preis
                  </Text>
                </View>

                <Text style={[styles.heroTotal, { color: theme.text }]}>
                  {formatEuro(targetStoreTrip.netTotal)}
                </Text>
                <Text style={[styles.heroDesc, { color: theme.textSecondary }]}>
                  {targetStoreTrip.totalCouponDiscount > 0
                    ? `Zwischensumme ${formatEuro(targetStoreTrip.subtotal)} minus ${formatEuro(targetStoreTrip.totalCouponDiscount)} ${targetStoreTrip.storeName}-Coupon.`
                    : targetStoreTrip.branchLabel
                      ? `Filiale: ${targetStoreTrip.branchLabel}`
                      : `Aktuelle Auswahl für ${targetStoreTrip.storeName} in deinem Umkreis.`}
                </Text>

                {targetStoreTrip.appliedCoupons.length > 0 ? (
                  <View style={styles.appliedCouponsWrap}>
                    {targetStoreTrip.appliedCoupons.map((applied) => (
                      <View
                        key={applied.coupon.id}
                        style={[
                          styles.appliedCouponPill,
                          { backgroundColor: theme.backgroundElement },
                        ]}>
                        <Ionicons name="pricetag" size={12} color={theme.primary} />
                        <Text style={[styles.appliedCouponText, { color: theme.text }]}>
                          {applied.coupon.storeChain}: -{formatEuro(applied.discountAmount)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {targetStoreTrip.coveredItems.length > 0 ? (
                  <View style={styles.splitList}>
                    {targetStoreTrip.coveredItems.map((line) => (
                      <View
                        key={line.product.id}
                        style={[styles.splitRow, { borderTopColor: theme.border }]}>
                        <View style={styles.splitInfo}>
                          <Text style={[styles.splitProduct, { color: theme.text }]} numberOfLines={1}>
                            {line.quantity}× {line.product.name}
                          </Text>
                          <View style={styles.splitMetaRow}>
                            <Text style={[styles.splitStore, { color: theme.textSecondary }]}>
                              {line.offer.branchLabel}
                            </Text>
                            <OfferBadge source={line.offer.source} />
                          </View>
                        </View>
                        <Text style={[styles.splitPrice, { color: theme.text }]}>
                          {formatEuro(line.lineTotal)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {targetStoreTrip.missingItems.length > 0 ? (
                  <View style={styles.missingBox}>
                    <Text style={[styles.missingHeading, { color: theme.textSecondary }]}>
                      Ohne hinterlegten {targetStoreTrip.storeName}-Preis ({targetStoreTrip.missingItems.length}):
                    </Text>
                    {targetStoreTrip.missingItems.map((missing) => (
                      <Text
                        key={missing.product.id}
                        style={[styles.missingLine, { color: theme.textSecondary }]}
                        numberOfLines={1}>
                        • {missing.quantity}× {missing.product.name}
                        {missing.fallbackOffer
                          ? ` — z. B. ${missing.fallbackOffer.storeName} (${formatEuro(getOfferTotalPrice(missing.fallbackOffer))})`
                          : ' — Preis direkt am Regal scannen'}
                      </Text>
                    ))}
                  </View>
                ) : null}

                <Pressable
                  onPress={() => setTargetStore('Alle')}
                  style={[styles.switchMixBtn, { backgroundColor: theme.backgroundElement }]}>
                  <Ionicons name="sparkles" size={14} color={theme.primary} />
                  <Text style={[styles.switchMixBtnText, { color: theme.primary }]}>
                    Mit Bester Mix (Smart-Split) vergleichen
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {!shoppingMode && basketOptimization.smartSplitDecisions.length > 0 && targetStore === 'Alle' ? (
                <View
                  style={[
                    styles.heroCard,
                    { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
                  ]}>
                  <View style={styles.heroTop}>
                    <View style={styles.heroBadge}>
                      <Ionicons name="sparkles" size={14} color={theme.primary} />
                      <Text style={[styles.heroBadgeText, { color: theme.primary }]}>
                        Preiso Smart-Split
                      </Text>
                    </View>
                    {basketOptimization.savingsVsBestSingleStore > 0 ? (
                      <Text style={[styles.savingsPill, { color: theme.primary }]}>
                        -{formatEuro(basketOptimization.savingsVsBestSingleStore)} Ersparnis
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.heroTotal, { color: theme.text }]}>
                    {formatEuro(
                      couponSavings.totalCouponDiscount > 0
                        ? couponSavings.netTotalAfterCoupons
                        : basketOptimization.smartSplitTotal
                    )}
                  </Text>
                  <Text style={[styles.heroDesc, { color: theme.textSecondary }]}>
                    {couponSavings.totalCouponDiscount > 0
                      ? `Smart-Split ${formatEuro(basketOptimization.smartSplitTotal)} minus ${formatEuro(couponSavings.totalCouponDiscount)} aktive Coupons.`
                      : 'Optimaler Mix aus lokalem Angebot und versandkostenfreier Online-Bestellung.'}
                  </Text>

                  {couponSavings.appliedCoupons.length > 0 ? (
                    <View style={styles.appliedCouponsWrap}>
                      {couponSavings.appliedCoupons.map((applied) => (
                        <View
                          key={applied.coupon.id}
                          style={[
                            styles.appliedCouponPill,
                            { backgroundColor: theme.backgroundElement },
                          ]}>
                          <Ionicons name="pricetag" size={12} color={theme.primary} />
                          <Text style={[styles.appliedCouponText, { color: theme.text }]}>
                            {applied.coupon.storeChain}: -{formatEuro(applied.discountAmount)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {mixedTourSummary ? (
                    <View style={[styles.tourSplitBox, { backgroundColor: theme.backgroundElement }]}>
                      <Text style={[styles.tourSplitTitle, { color: theme.primary }]}>
                        Schlaue Einkaufs-Aufteilung nach Bereich:
                      </Text>
                      <View style={styles.tourSplitChips}>
                        {mixedTourSummary.map((group) => (
                          <View
                            key={group.label}
                            style={[styles.tourSplitChip, { borderColor: theme.border }]}>
                            <Text style={[styles.tourSplitChipText, { color: theme.text }]}>
                              {group.label}: {group.count} Art. · {formatEuro(group.total)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.splitList}>
                    {basketOptimization.smartSplitDecisions.map((decision) => (
                      <View
                        key={decision.product.id}
                        style={[styles.splitRow, { borderTopColor: theme.border }]}>
                        <View style={styles.splitInfo}>
                          <Text style={[styles.splitProduct, { color: theme.text }]} numberOfLines={1}>
                            {decision.quantity}× {decision.product.name}
                          </Text>
                          <View style={styles.splitMetaRow}>
                            <Text style={[styles.splitStore, { color: theme.textSecondary }]}>
                              {decision.offer.storeName}
                            </Text>
                            <OfferBadge source={decision.offer.source} />
                          </View>
                        </View>
                        <Text style={[styles.splitPrice, { color: theme.text }]}>
                          {formatEuro(decision.lineTotal)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
            ) : null}

            {!shoppingMode && basketOptimization.smartSplitDecisions.length > 0 ? (
              <>
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Coupons & Rabatte einrechnen
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.couponChipsRow}>
                    {visibleCoupons.map((coupon) => {
                        const active = enabledCouponIds.includes(coupon.id);
                        return (
                          <Pressable
                            key={coupon.id}
                            onPress={() => toggleCoupon(coupon.id)}
                            style={[
                              styles.couponChip,
                              {
                                backgroundColor: active ? theme.primary : theme.backgroundElement,
                                borderColor: active ? theme.primary : theme.border,
                              },
                            ]}>
                            <Text
                              style={[
                                styles.couponChipStore,
                                { color: active ? theme.primaryText : theme.primary },
                              ]}>
                              {coupon.storeChain}{' '}
                              {coupon.discountType === 'fixed_eur'
                                ? `-${formatEuro(coupon.discountValue)}`
                                : `-${coupon.discountValue}%`}
                            </Text>
                            <Text
                              style={[
                                styles.couponChipHint,
                                { color: active ? theme.primaryText : theme.textSecondary },
                              ]}
                              numberOfLines={1}>
                              {coupon.minSpend > 0
                                ? `ab ${formatEuro(coupon.minSpend)} · ${coupon.validUntilLabel}`
                                : coupon.validUntilLabel}
                            </Text>
                          </Pressable>
                        );
                      })}
                  </ScrollView>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Alles in einem Markt kaufen (antippen zum Wählen)
                  </Text>
                  {basketOptimization.singleStoreRankings.map((store, idx) => {
                    const isSelectedStore =
                      targetStore !== 'Alle' &&
                      store.storeName.toLowerCase() === targetStore.toLowerCase();
                    return (
                      <Pressable
                        key={store.storeName}
                        onPress={() => setTargetStore(isSelectedStore ? 'Alle' : store.storeName)}
                        style={[
                          styles.rankCard,
                          {
                            backgroundColor: isSelectedStore
                              ? theme.backgroundSelected
                              : theme.backgroundElement,
                            borderColor: isSelectedStore ? theme.primary : theme.border,
                          },
                        ]}>
                        <View style={styles.rankLeft}>
                          <View
                            style={[
                              styles.rankNum,
                              {
                                backgroundColor:
                                  isSelectedStore || idx === 0 ? theme.primary : theme.background,
                              },
                            ]}>
                            <Text
                              style={[
                                styles.rankNumText,
                                {
                                  color:
                                    isSelectedStore || idx === 0
                                      ? theme.primaryText
                                      : theme.textSecondary,
                                },
                              ]}>
                              {idx + 1}
                            </Text>
                          </View>
                          <View style={styles.rankInfo}>
                            <Text style={[styles.rankStore, { color: theme.text }]}>
                              {store.storeName}
                            </Text>
                            <Text style={[styles.rankMeta, { color: theme.textSecondary }]}>
                              {store.coveredItems}/{store.totalItems} Artikel · {store.branchLabel}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.rankTotal, { color: theme.text }]}>
                          {formatEuro(store.totalPrice)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        )}

        <AdBanner placement="korb" />

        <Pressable
          onPress={() => router.push('/legal')}
          style={[styles.legalFooter, { borderTopColor: theme.border }]}>
          <Text style={[styles.legalFooterText, { color: theme.textSecondary }]}>
            Smart-Eingabe nutzt KI (keine Klarnamen/Zahlungsdaten eingeben). Preise & Coupons unverbindlich; bei Pfandware zzgl. Pfand (§ 7 PAngV). Impressum, Datenschutz & Lizenzen →
          </Text>
        </Pressable>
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
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  smartCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  smartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smartTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  smartInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smartInput: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  smartBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smartBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  suggestionsBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionsHeading: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  suggestionThumb: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
  suggestionInfo: {
    flex: 1,
    gap: 1,
  },
  suggestionName: {
    fontSize: 13,
    fontWeight: '700',
  },
  suggestionMeta: {
    fontSize: 11,
  },
  smartFooterRow: {
    gap: 6,
  },
  exampleChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  exampleChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  summaryHint: {
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 10,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  clearCheckedText: {
    fontSize: 13,
    fontWeight: '700',
  },
  itemCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkHit: {
    padding: 2,
  },
  itemThumb: {
    width: 36,
    height: 36,
    borderRadius: 8,
  },
  itemLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingLeft: 32,
  },
  itemMetaWrap: {
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  itemMeta: {
    fontSize: 12,
    lineHeight: 16,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepQty: {
    fontSize: 14,
    fontWeight: '700',
    minWidth: 18,
    textAlign: 'center',
  },
  altRow: {
    gap: 6,
    alignItems: 'center',
    paddingLeft: 32,
  },
  altLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  altChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: 210,
  },
  altChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 8,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  savingsPill: {
    fontSize: 13,
    fontWeight: '800',
  },
  heroTotal: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  appliedCouponsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  appliedCouponPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  appliedCouponText: {
    fontSize: 12,
    fontWeight: '700',
  },
  splitList: {
    marginTop: 6,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  splitInfo: {
    flex: 1,
    gap: 4,
  },
  splitProduct: {
    fontSize: 14,
    fontWeight: '700',
  },
  splitMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitStore: {
    fontSize: 12,
    fontWeight: '500',
  },
  splitPrice: {
    fontSize: 15,
    fontWeight: '800',
  },
  couponChipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  couponChip: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    maxWidth: 210,
  },
  couponChipStore: {
    fontSize: 13,
    fontWeight: '800',
  },
  couponChipHint: {
    fontSize: 11,
    fontWeight: '500',
  },
  rankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 10,
  },
  rankLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  rankNum: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankNumText: {
    fontSize: 13,
    fontWeight: '800',
  },
  rankInfo: {
    flex: 1,
    gap: 2,
  },
  rankStore: {
    fontSize: 15,
    fontWeight: '700',
  },
  rankMeta: {
    fontSize: 12,
  },
  rankTotal: {
    fontSize: 16,
    fontWeight: '800',
  },
  optionalStoreBar: {
    gap: 6,
  },
  optionalStoreLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  storeChipsRow: {
    gap: 7,
    paddingVertical: 1,
  },
  storeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  storeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  storePickerHint: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  missingBox: {
    marginTop: 6,
    gap: 4,
  },
  missingHeading: {
    fontSize: 12,
    fontWeight: '700',
  },
  missingLine: {
    fontSize: 12,
    lineHeight: 17,
  },
  switchMixBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  switchMixBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tourSplitBox: {
    marginTop: 4,
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  tourSplitTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  tourSplitChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tourSplitChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tourSplitChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  headerRow: {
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
  modeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  modeToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  shareBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  progressTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  progressTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressMeta: {
    fontSize: 12,
    fontWeight: '800',
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  bundleRow: {
    gap: 7,
    paddingVertical: 1,
  },
  legalFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingBottom: 6,
  },
  legalFooterText: {
    fontSize: 11,
    lineHeight: 16,
  },
});
