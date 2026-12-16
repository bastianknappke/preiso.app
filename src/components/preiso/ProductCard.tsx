import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { OfferBadge } from '@/components/preiso/OfferBadge';
import { Spacing } from '@/constants/theme';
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
  const savingsDiff =
    localTotal !== null && onlineTotal !== null
      ? Number(Math.abs(localTotal - onlineTotal).toFixed(2))
      : 0;
  const savingsLabel =
    savingsDiff >= 0.1 && localTotal !== null && onlineTotal !== null
      ? localTotal < onlineTotal
        ? `Spare ${formatEuro(savingsDiff)} vor Ort`
        : `Spare ${formatEuro(savingsDiff)} online`
      : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
          opacity: pressed ? 0.92 : 1,
        },
      ]}>
      <View style={styles.headerRow}>
        {product.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={[styles.thumb, { backgroundColor: theme.background }]}
            contentFit="contain"
          />
        ) : null}
        <View style={styles.titleBlock}>
          <Text style={[styles.brandText, { color: theme.primary }]}>
            {product.brand} · {product.category}
          </Text>
          <Text style={[styles.nameText, { color: theme.text }]} numberOfLines={2}>
            {product.name}
          </Text>
          <Text style={[styles.metaText, { color: theme.textSecondary }]} numberOfLines={1}>
            {product.packageSize} · EAN {product.ean}
          </Text>
          {savingsLabel ? (
            <View style={[styles.savingsChip, { backgroundColor: theme.backgroundSelected }]}>
              <Ionicons name="trending-down" size={12} color={theme.primary} />
              <Text style={[styles.savingsChipText, { color: theme.primary }]}>
                {savingsLabel}
              </Text>
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onAddToBasket();
          }}
          style={[
            styles.basketBtn,
            {
              backgroundColor: basketQty > 0 ? theme.primary : theme.backgroundSelected,
            },
          ]}>
          <Ionicons
            name={basketQty > 0 ? 'checkbox' : 'add'}
            size={16}
            color={basketQty > 0 ? theme.primaryText : theme.primary}
          />
          <Text
            style={[
              styles.basketBtnText,
              { color: basketQty > 0 ? theme.primaryText : theme.primary },
            ]}>
            {basketQty > 0 ? `${basketQty}×` : 'Einkaufszettel'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.compareGrid}>
        <View
          style={[
            styles.priceBox,
            {
              backgroundColor:
                bestLocal && overallBest?.id === bestLocal.id
                  ? theme.backgroundSelected
                  : theme.background,
              borderColor:
                bestLocal && overallBest?.id === bestLocal.id ? theme.primary : theme.border,
            },
          ]}>
          <View style={styles.priceBoxHeader}>
            <Text
              style={[
                styles.boxLabel,
                {
                  color:
                    bestLocal && overallBest?.id === bestLocal.id
                      ? theme.primary
                      : theme.textSecondary,
                },
              ]}>
              {bestLocal && overallBest?.id === bestLocal.id ? '✓ Lokal heute' : 'Lokal heute'}
            </Text>
            {bestLocal ? <OfferBadge source={bestLocal.source} /> : null}
          </View>
          {bestLocal ? (
            <>
              <Text style={[styles.priceValue, { color: theme.text }]}>
                {formatEuro(getOfferTotalPrice(bestLocal))}
              </Text>
              <Text style={[styles.storeCaption, { color: theme.textSecondary }]} numberOfLines={1}>
                {bestLocal.storeName} ·{' '}
                {bestLocal.distanceKm !== null
                  ? `${bestLocal.distanceKm.toFixed(1).replace('.', ',')} km`
                  : 'vor Ort'}
              </Text>
            </>
          ) : (
            <Text style={[styles.emptyValue, { color: theme.textSecondary }]}>
              Noch kein Lokalpreis
            </Text>
          )}
        </View>

        <View
          style={[
            styles.priceBox,
            {
              backgroundColor:
                bestOnline && overallBest?.id === bestOnline.id
                  ? theme.backgroundSelected
                  : theme.background,
              borderColor:
                bestOnline && overallBest?.id === bestOnline.id ? theme.primary : theme.border,
            },
          ]}>
          <View style={styles.priceBoxHeader}>
            <Text
              style={[
                styles.boxLabel,
                {
                  color:
                    bestOnline && overallBest?.id === bestOnline.id
                      ? theme.primary
                      : theme.textSecondary,
                },
              ]}>
              {bestOnline && overallBest?.id === bestOnline.id
                ? '✓ Online inkl. Versand'
                : 'Online inkl. Versand'}
            </Text>
            {bestOnline ? <OfferBadge source={bestOnline.source} /> : null}
          </View>
          {bestOnline ? (
            <>
              <Text style={[styles.priceValue, { color: theme.text }]}>
                {formatEuro(getOfferTotalPrice(bestOnline))}
              </Text>
              <Text style={[styles.storeCaption, { color: theme.textSecondary }]} numberOfLines={1}>
                {bestOnline.storeName} · {bestOnline.deliveryEtaLabel ?? 'Versand'}
              </Text>
            </>
          ) : (
            <Text style={[styles.emptyValue, { color: theme.textSecondary }]}>
              Kein Online-Treffer
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
  },
  brandText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  nameText: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 22,
  },
  metaText: {
    fontSize: 12,
  },
  savingsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: 4,
  },
  savingsChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  basketBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    flexShrink: 0,
  },
  basketBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  compareGrid: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  priceBox: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 10,
    gap: 4,
  },
  priceBoxHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  boxLabel: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  priceValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  storeCaption: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyValue: {
    fontSize: 12,
    paddingVertical: 8,
  },
});
