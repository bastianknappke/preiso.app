import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Elevation } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatEuro, getBestOffer, getOfferTotalPrice } from '@/services/basket-optimizer';
import type { ProductItem } from '@/types/preiso';

interface ProductCardProps {
  product: ProductItem;
  radiusKm: number;
  basketQty: number;
  onPress: () => void;
  onAddToBasket: () => void;
}

/**
 * Calm, high-clarity 2030 product comparison row showing 4 essential anchors:
 * thumbnail, product title, primary best price, and subtle secondary channel comparison.
 */
export function ProductCard({
  product,
  radiusKm,
  basketQty,
  onPress,
  onAddToBasket,
}: ProductCardProps) {
  const theme = useTheme();
  const bestLocal = getBestOffer(product, 'local', radiusKm);
  const bestOnline = getBestOffer(product, 'online', radiusKm);
  const overallBest = getBestOffer(product, 'all', radiusKm);
  const localTotal = bestLocal ? getOfferTotalPrice(bestLocal) : null;
  const onlineTotal = bestOnline ? getOfferTotalPrice(bestOnline) : null;
  const bestTotal = overallBest ? getOfferTotalPrice(overallBest) : null;

  const savingsDiff =
    localTotal !== null && onlineTotal !== null
      ? Number(Math.abs(localTotal - onlineTotal).toFixed(2))
      : 0;

  const isBestLocal = Boolean(bestLocal && overallBest?.id === bestLocal.id);
  const bestWhereLabel = overallBest
    ? overallBest.storeType === 'online'
      ? `${overallBest.storeName} · Online`
      : overallBest.distanceKm !== null
        ? `${overallBest.storeName} · ${overallBest.distanceKm.toFixed(1).replace('.', ',')} km`
        : overallBest.storeName
    : '';

  const secondaryLine = (() => {
    if (isBestLocal && bestOnline && onlineTotal !== null) {
      return `Online inkl. Versand ${formatEuro(onlineTotal)} · ${bestOnline.storeName}`;
    }
    if (!isBestLocal && bestLocal && localTotal !== null) {
      return `Vor Ort ${formatEuro(localTotal)} · ${bestLocal.storeName}`;
    }
    if (bestOnline && !bestLocal) {
      return 'Online-Vergleich · Noch kein Lokalpreis hier';
    }
    if (bestLocal && !bestOnline) {
      return 'Lokaler Filialpreis in deiner Nähe';
    }
    return 'Tippen für alle Angebote & Preisverlauf';
  })();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        Elevation.card,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
          transform: [{ scale: pressed ? 0.992 : 1 }],
        },
      ]}>
      <View style={[styles.thumbWrap, { backgroundColor: theme.backgroundMuted }]}>
        {product.imageUrl ? (
          <Image source={{ uri: product.imageUrl }} style={styles.thumb} contentFit="contain" />
        ) : (
          <Ionicons name="pricetag-outline" size={22} color={theme.textTertiary} />
        )}
      </View>

      <View style={styles.body}>
        <Text style={[styles.eyebrow, { color: theme.textSecondary }]} numberOfLines={1}>
          {product.brand} · {product.packageSize}
        </Text>

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {product.name}
        </Text>

        {overallBest && bestTotal !== null ? (
          <View style={styles.heroPriceRow}>
            <Text style={[styles.heroPrice, { color: theme.text }]}>
              {formatEuro(bestTotal)}
            </Text>
            <Text style={[styles.heroStore, { color: theme.primary }]} numberOfLines={1}>
              {bestWhereLabel}
            </Text>
            {savingsDiff >= 0.1 ? (
              <View style={[styles.savePill, { backgroundColor: theme.backgroundSelected }]}>
                <Text style={[styles.savePillText, { color: theme.primary }]}>
                  -{formatEuro(savingsDiff)}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.emptyPrice, { color: theme.textSecondary }]}>
            Tippen für Preisvergleich
          </Text>
        )}

        <Text style={[styles.secondaryLine, { color: theme.textSecondary }]} numberOfLines={1}>
          {secondaryLine}
        </Text>
      </View>

      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onAddToBasket();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`${product.name} auf den Einkaufszettel`}
        style={({ pressed }) => [
          styles.addBtn,
          basketQty > 0 ? styles.addBtnActive : null,
          {
            backgroundColor: basketQty > 0 ? theme.primary : theme.backgroundSelected,
            opacity: pressed ? 0.8 : 1,
          },
        ]}>
        {basketQty > 0 ? (
          <Text style={[styles.addBtnQty, { color: theme.primaryText }]}>{basketQty}×</Text>
        ) : (
          <Ionicons name="add" size={20} color={theme.primary} />
        )}
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 13,
  },
  thumbWrap: {
    width: 62,
    height: 62,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 5,
    flexShrink: 0,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  heroPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  heroPrice: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  heroStore: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  savePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  savePillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  emptyPrice: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  secondaryLine: {
    fontSize: 11,
    fontWeight: '500',
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  addBtnActive: {
    width: 'auto',
    minWidth: 40,
    paddingHorizontal: 10,
  },
  addBtnQty: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
