import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomTabInset, Elevation, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { formatEuro, getBestOffer, getOfferTotalPrice } from '@/services/basket-optimizer';

type SparTab = 'receipts' | 'alerts' | 'coupons';

export default function AlertsAndReceiptsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const {
    products,
    alerts,
    receipts,
    coupons,
    enabledCouponIds,
    couponSavings,
    basketOptimization,
    radiusKm,
    isPro,
    addToBasket,
    toggleAlert,
    toggleCoupon,
  } = usePreiso();

  const [activeTab, setActiveTab] = useState<SparTab>('receipts');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const totalSavingsPotential = useMemo(
    () => receipts.reduce((sum, r) => sum + r.potentialSavings, 0),
    [receipts]
  );

  const basketMonthlySavings = Number(
    (basketOptimization.savingsVsBestSingleStore + couponSavings.totalCouponDiscount).toFixed(2)
  );
  const combinedSavings = Number((totalSavingsPotential + basketMonthlySavings).toFixed(2));
  const monthlyGoal = 50;
  const goalPct = Math.min(100, Math.round((combinedSavings / monthlyGoal) * 100));
  const saverLevel =
    combinedSavings >= 50
      ? 'Preis-Profi 🏆'
      : combinedSavings >= 15
        ? 'Spar-Fuchs 🦊'
        : 'Spar-Starter 🌱';

  const handleCopyCouponCode = async (couponId: string, code: string) => {
    try {
      await Clipboard.setStringAsync(code);
      setCopiedCodeId(couponId);
      setTimeout(() => setCopiedCodeId((prev) => (prev === couponId ? null : prev)), 2000);
    } catch {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code).catch(() => {});
        setCopiedCodeId(couponId);
        setTimeout(() => setCopiedCodeId((prev) => (prev === couponId ? null : prev)), 2000);
      }
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Spar-Hub</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Bons, Preisalarme &amp; Rabatte an einem ruhigen Ort
          </Text>
        </View>

        {/* Hero Spar-Tacho Card */}
        <View
          style={[
            styles.summaryBanner,
            Elevation.card,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <View style={styles.summaryTopRow}>
            <View style={[styles.levelBadge, { backgroundColor: theme.backgroundSelected }]}>
              <Ionicons name="trophy-outline" size={13} color={theme.primary} />
              <Text style={[styles.levelBadgeText, { color: theme.primary }]}>{saverLevel}</Text>
            </View>
            <Pressable
              onPress={() => router.push('/scan')}
              style={({ pressed }) => [
                styles.scanChip,
                { backgroundColor: theme.primary, opacity: pressed ? 0.85 : 1 },
              ]}>
              <Ionicons name="scan-outline" size={14} color={theme.primaryText} />
              <Text style={[styles.scanChipText, { color: theme.primaryText }]}>Bon scannen</Text>
            </Pressable>
          </View>

          <View style={styles.summaryMetricWrap}>
            <Text style={[styles.summaryValue, { color: theme.text }]}>
              {formatEuro(combinedSavings)}
            </Text>
            <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
              mögliche Ersparnis diesen Monat ({receipts.length} Bons)
            </Text>
          </View>

          <View style={[styles.goalTrack, { backgroundColor: theme.backgroundMuted }]}>
            <View
              style={[styles.goalFill, { backgroundColor: theme.primary, width: `${goalPct}%` }]}
            />
          </View>
          <Text style={[styles.goalHint, { color: theme.textSecondary }]}>
            Monatsziel {formatEuro(monthlyGoal)} · {goalPct} % erreicht (Bons {formatEuro(totalSavingsPotential)} + Zettel {formatEuro(basketMonthlySavings)})
          </Text>
        </View>

        {/* Quiet Preiso Pro Banner */}
        <Pressable
          onPress={() => router.push('/pro')}
          style={({ pressed }) => [
            styles.proBanner,
            Elevation.card,
            {
              backgroundColor: isPro ? theme.backgroundSelected : theme.backgroundElement,
              borderColor: isPro ? theme.primary : theme.border,
              opacity: pressed ? 0.88 : 1,
            },
          ]}>
          <View style={styles.proBannerLeft}>
            <View style={[styles.proIconCircle, { backgroundColor: theme.backgroundSelected }]}>
              <Ionicons name="sparkles" size={16} color={theme.primary} />
            </View>
            <View style={styles.proBannerTextWrap}>
              <Text style={[styles.proBannerTitle, { color: theme.text }]}>
                {isPro ? '✓ Preiso Pro ist aktiv' : 'Preiso Pro · Werbefrei & 50 km Radar'}
              </Text>
              <Text style={[styles.proBannerSub, { color: theme.textSecondary }]}>
                {isPro
                  ? 'Werbung ausgeblendet & erweiterter Umkreis freigeschaltet'
                  : 'Kostenlose Pro-Vorschau ansehen & testen →'}
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
        </Pressable>

        {/* Clean 3-Segment Control to avoid endless stacked scrolling */}
        <View style={[styles.segmentedBar, { backgroundColor: theme.backgroundMuted }]}>
          {(
            [
              { key: 'receipts', label: `Bons (${receipts.length})` },
              { key: 'alerts', label: `Alarme (${alerts.length})` },
              { key: 'coupons', label: `Coupons (${coupons.length})` },
            ] as const
          ).map((seg) => {
            const active = activeTab === seg.key;
            return (
              <Pressable
                key={seg.key}
                onPress={() => setActiveTab(seg.key)}
                style={[
                  styles.segmentBtn,
                  active
                    ? [
                        styles.segmentBtnActive,
                        Elevation.card,
                        { backgroundColor: theme.backgroundElement },
                      ]
                    : null,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.segmentText,
                    { color: active ? theme.text : theme.textSecondary },
                  ]}>
                  {seg.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'receipts' ? (
          <View style={styles.section}>
            {receipts.map((receipt) => (
              <View
                key={receipt.id}
                style={[
                  styles.card,
                  Elevation.card,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                ]}>
                <View style={styles.receiptTop}>
                  <View style={styles.receiptInfo}>
                    <Text style={[styles.cardTitle, { color: theme.text }]}>
                      {receipt.storeName}
                    </Text>
                    <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                      {receipt.branchLabel} · {receipt.dateLabel}
                    </Text>
                  </View>
                  <View style={styles.receiptAmounts}>
                    <Text style={[styles.receiptTotal, { color: theme.text }]}>
                      {formatEuro(receipt.totalPaid)}
                    </Text>
                    {receipt.potentialSavings > 0 ? (
                      <Text style={[styles.receiptSavings, { color: theme.primary }]}>
                        -{formatEuro(receipt.potentialSavings)} möglich
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.receiptItemsList}>
                  {receipt.items.slice(0, 4).map((item) => {
                    const qty = item.quantity && item.quantity > 1 ? item.quantity : 1;
                    return (
                      <View
                        key={item.id}
                        style={[styles.receiptItemRow, { borderTopColor: theme.border }]}>
                        <Text
                          style={[styles.receiptItemName, { color: theme.text }]}
                          numberOfLines={1}>
                          {qty > 1 ? `${qty}× ${item.matchedName}` : item.matchedName}
                        </Text>
                        <Text style={[styles.receiptItemPrice, { color: theme.textSecondary }]}>
                          {formatEuro(item.paidPrice)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {activeTab === 'alerts' ? (
          <View style={styles.section}>
            {alerts.map((alert) => {
              const product = productMap.get(alert.productId);
              if (!product) return null;
              const bestOffer = getBestOffer(
                product,
                alert.channel === 'both' ? 'all' : alert.channel,
                radiusKm
              );
              const bestPrice = bestOffer ? getOfferTotalPrice(bestOffer) : null;
              const isTriggered = bestPrice !== null && bestPrice <= alert.targetPrice;

              return (
                <Pressable
                  key={alert.id}
                  onPress={() => router.push(`/product/${product.id}`)}
                  style={[
                    styles.card,
                    Elevation.card,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: isTriggered && alert.active ? theme.primary : theme.border,
                    },
                  ]}>
                  <View style={styles.alertRow}>
                    <View style={styles.alertInfo}>
                      <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                        {product.name}
                      </Text>
                      <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                        Zielpreis: {formatEuro(alert.targetPrice)} ·{' '}
                        {alert.channel === 'both'
                          ? 'Lokal & Online'
                          : alert.channel === 'local'
                            ? 'Nur Lokal'
                            : 'Nur Online'}
                      </Text>
                      {bestOffer && bestPrice !== null ? (
                        <Text
                          style={[
                            styles.statusText,
                            { color: isTriggered ? theme.primary : theme.textSecondary },
                          ]}>
                          {isTriggered
                            ? `Treffer! Jetzt ${formatEuro(bestPrice)} bei ${bestOffer.storeName}`
                            : `Aktuell ab ${formatEuro(bestPrice)} (${bestOffer.storeName})`}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.alertActionsCol}>
                      {isTriggered ? (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            addToBasket(product.id, 1);
                          }}
                          style={[styles.alertAddBtn, { backgroundColor: theme.primary }]}>
                          <Text style={[styles.alertAddBtnText, { color: theme.primaryText }]}>
                            + Zettel
                          </Text>
                        </Pressable>
                      ) : null}
                      <Switch
                        value={alert.active}
                        onValueChange={() => toggleAlert(alert.id)}
                        trackColor={{ true: theme.primary, false: theme.backgroundMuted }}
                      />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {activeTab === 'coupons' ? (
          <View style={styles.section}>
            {coupons.map((coupon) => {
              const active = enabledCouponIds.includes(coupon.id);
              const canToggleInBasket = coupon.discountType !== 'info';
              return (
                <View
                  key={coupon.id}
                  style={[
                    styles.card,
                    Elevation.card,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}>
                  <View style={styles.couponHeader}>
                    <View style={styles.couponMetaWrap}>
                      <Text style={[styles.couponChain, { color: theme.primary }]}>
                        {coupon.storeChain} · {coupon.validUntilLabel}
                      </Text>
                      <Text style={[styles.cardTitle, { color: theme.text }]}>{coupon.title}</Text>
                    </View>
                    {canToggleInBasket ? (
                      <Pressable
                        onPress={() => toggleCoupon(coupon.id)}
                        style={[
                          styles.couponToggleBtn,
                          {
                            backgroundColor: active ? theme.primary : theme.backgroundSelected,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.couponToggleText,
                            { color: active ? theme.primaryText : theme.primary },
                          ]}>
                          {active ? 'Auf Zettel aktiv' : '+ Einrechnen'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                    {coupon.conditionsText}
                  </Text>
                  <View style={styles.couponFooterRow}>
                    <Text style={[styles.couponHintText, { color: theme.text }]}>
                      Einlösen: {coupon.codeOrHint} · {coupon.sourceLabel}
                    </Text>
                    {coupon.activationType === 'code' ? (
                      <Pressable
                        onPress={() => void handleCopyCouponCode(coupon.id, coupon.codeOrHint)}
                        style={[styles.copyCodeBtn, { backgroundColor: theme.backgroundSelected }]}>
                        <Text style={[styles.copyCodeText, { color: theme.primary }]}>
                          {copiedCodeId === coupon.id ? 'Kopiert ✓' : 'Code kopieren'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <Pressable
          onPress={() => router.push('/legal')}
          style={[styles.legalFooter, { borderTopColor: theme.border }]}>
          <Text style={[styles.legalFooterText, { color: theme.textSecondary }]}>
            Coupons unterliegen Händlerbedingungen (§ 5a UWG). Preisangaben unverbindlich (§ 7 PAngV). Impressum, Datenschutz &amp; KI-Hinweise →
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
  summaryBanner: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  levelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  levelBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  summaryMetricWrap: {
    gap: 2,
  },
  summaryValue: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  goalTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  goalFill: {
    height: '100%',
    borderRadius: 999,
  },
  goalHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  scanChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  scanChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  proBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minWidth: 0,
  },
  proIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  proBannerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  proBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  proBannerSub: {
    fontSize: 12,
  },
  segmentedBar: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentBtnActive: {},
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
    gap: 10,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  alertInfo: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cardMeta: {
    fontSize: 12,
    lineHeight: 17,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  receiptTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  receiptInfo: {
    flex: 1,
    gap: 2,
  },
  receiptAmounts: {
    alignItems: 'flex-end',
    gap: 2,
  },
  receiptTotal: {
    fontSize: 17,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  receiptSavings: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  receiptItemsList: {
    marginTop: 2,
  },
  receiptItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  receiptItemName: {
    flex: 1,
    fontSize: 13,
  },
  receiptItemPrice: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  couponHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  couponMetaWrap: {
    flex: 1,
    gap: 2,
  },
  couponChain: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  couponToggleBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  couponToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  couponHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  couponFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  copyCodeBtn: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  copyCodeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  alertActionsCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  alertAddBtn: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  alertAddBtnText: {
    fontSize: 11,
    fontWeight: '800',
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
