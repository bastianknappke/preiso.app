import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/preiso/ScreenHeader';
import { Elevation, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import { PRO_BENEFITS, PRO_PLANS, type ProBillingCycle } from '@/services/pro';

export default function PreisoProScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isPro, proBillingCycle, activateProPreview, deactivatePro } = usePreiso();
  const [selectedCycle, setSelectedCycle] = useState<ProBillingCycle>(proBillingCycle);
  const [justChangedMsg, setJustChangedMsg] = useState<string | null>(null);

  const handleActivate = () => {
    activateProPreview(selectedCycle);
    setJustChangedMsg(
      'Preiso Pro ist jetzt aktiv: Alle Werbebanner sind ausgeblendet und der 35 km / 50 km Radar ist freigeschaltet.'
    );
  };

  const handleDeactivate = () => {
    deactivatePro();
    setJustChangedMsg('Du nutzt wieder die kostenlose Standard-Version (bis 20 km Umkreis).');
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Preiso Pro" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.innerWrap}>
          <View
            style={[
              styles.heroCard,
              Elevation.card,
              {
                backgroundColor: isPro ? theme.backgroundSelected : theme.backgroundElement,
                borderColor: isPro ? theme.primary : theme.border,
              },
            ]}>
            <View style={styles.heroTopRow}>
              <View style={[styles.proBadge, { backgroundColor: theme.primary }]}>
                <Ionicons name="sparkles" size={13} color={theme.primaryText} />
                <Text style={[styles.proBadgeText, { color: theme.primaryText }]}>
                  {isPro ? 'PRO AKTIV' : 'PREISO PRO'}
                </Text>
              </View>
              <Text style={[styles.statusTag, { color: isPro ? theme.primary : theme.textSecondary }]}>
                {isPro ? 'Werbefrei · 50 km Radar' : 'Kostenlos testen'}
              </Text>
            </View>

            <Text style={[styles.heroTitle, { color: theme.text }]}>
              {isPro
                ? 'Du nutzt aktuell Preiso Pro'
                : 'Mehr Reichweite, null Werbung, volle Übersicht'}
            </Text>
            <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
              {isPro
                ? 'Alle In-App-Banner sind deaktiviert und auf dem Startbildschirm stehen dir zusätzlich 35 km und 50 km Umkreis zur Verfügung.'
                : 'Schalte Werbefreiheit und den erweiterten 35 km / 50 km Preis-Radar frei. Alle Grundfunktionen von Preiso bleiben dauerhaft kostenlos.'}
            </Text>
          </View>

          {justChangedMsg ? (
            <View
              style={[
                styles.feedbackBanner,
                { backgroundColor: theme.backgroundSelected, borderColor: theme.primary },
              ]}>
              <Ionicons name="checkmark-circle" size={20} color={theme.primary} />
              <Text style={[styles.feedbackText, { color: theme.text }]}>{justChangedMsg}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Alle Pro-Vorteile</Text>
            {PRO_BENEFITS.map((benefit) => (
              <View
                key={benefit.title}
                style={[
                  styles.benefitCard,
                  Elevation.card,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                ]}>
                <View style={[styles.iconBox, { backgroundColor: theme.backgroundSelected }]}>
                  <Ionicons name={benefit.icon} size={20} color={theme.primary} />
                </View>
                <View style={styles.benefitText}>
                  <Text style={[styles.benefitTitle, { color: theme.text }]}>{benefit.title}</Text>
                  <Text style={[styles.benefitDesc, { color: theme.textSecondary }]}>
                    {benefit.description}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Variante wählen</Text>
            <View style={styles.plansWrap}>
              {PRO_PLANS.map((plan) => {
                const active = selectedCycle === plan.id;
                return (
                  <Pressable
                    key={plan.id}
                    onPress={() => setSelectedCycle(plan.id)}
                    style={[
                      styles.planCard,
                      {
                        backgroundColor: active
                          ? theme.backgroundSelected
                          : theme.backgroundElement,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}>
                    <View style={styles.planLeft}>
                      <View style={styles.planTitleRow}>
                        <Text style={[styles.planLabel, { color: theme.text }]}>{plan.label}</Text>
                        {plan.savingsBadge ? (
                          <View style={[styles.pillBadge, { backgroundColor: theme.primary }]}>
                            <Text style={[styles.pillBadgeText, { color: theme.primaryText }]}>
                              {plan.savingsBadge}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.planMeta, { color: theme.textSecondary }]}>
                        {plan.plannedPriceLabel}
                      </Text>
                    </View>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={22}
                      color={active ? theme.primary : theme.textSecondary}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            style={[
              styles.infoBox,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.primary} />
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>
              Hinweis: Die kostenpflichtige Abrechnung per Apple App Store &amp; Google Play In-App-Kauf wird separat nach Store-Freigabe aktiviert. Bis dahin kannst du alle Pro-Funktionen hier kostenlos testen.
            </Text>
          </View>

          {!isPro ? (
            <Pressable
              onPress={handleActivate}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
              <Ionicons name="sparkles" size={18} color={theme.primaryText} />
              <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                Preiso Pro jetzt kostenlos testen
              </Text>
            </Pressable>
          ) : (
            <View style={styles.activeActions}>
              <Pressable
                onPress={() => router.replace('/')}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
                <Ionicons name="locate-outline" size={18} color={theme.primaryText} />
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                  50 km Preis-Radar öffnen
                </Text>
              </Pressable>
              <Pressable
                onPress={handleDeactivate}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                ]}>
                <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                  Pro-Vorschau wieder beenden
                </Text>
              </Pressable>
            </View>
          )}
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
    gap: 16,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 8,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  proBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  statusTag: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 19,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  benefitCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  benefitText: {
    flex: 1,
    gap: 2,
  },
  benefitTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  benefitDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  plansWrap: {
    gap: 8,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
  },
  planLeft: {
    flex: 1,
    gap: 3,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  planLabel: {
    fontSize: 15,
    fontWeight: '800',
  },
  pillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pillBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  planMeta: {
    fontSize: 12,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  activeActions: {
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
