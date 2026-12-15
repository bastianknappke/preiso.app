import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface WelcomeOnboardingModalProps {
  visible: boolean;
  cityName: string;
  postalCode: string;
  onDismiss: () => void;
  onScanNow: () => void;
}

const STEPS: Array<{
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}> = [
  {
    icon: 'receipt-outline',
    title: '1 Kassenbon = 20–40 echte Lokalpreise',
    body: 'Fotografiere nach dem Einkauf kurz deinen Kassenbon. So trainierst du echte Filialpreise für dich und deine Nachbarschaft.',
  },
  {
    icon: 'locate-outline',
    title: 'Vor Ort & Online im Direktvergleich',
    body: 'Preiso zeigt dir sofort den günstigsten Gesamtpreis – vom Supermarkt, Drogerie- oder Baumarkt um die Ecke bis zum Online-Shop inkl. Versand.',
  },
  {
    icon: 'shield-checkmark-outline',
    title: 'Freiwillig, anonym & ohne Werbetracking',
    body: 'Du kannst direkt ohne Upload loslegen. KI-Bon-Erkennung startet nur, wenn du sie im Scan-Tab ausdrücklich aktivierst.',
  },
];

/**
 * First-launch onboarding modal explaining how user receipt uploads power local prices.
 */
export function WelcomeOnboardingModal({
  visible,
  cityName,
  postalCode,
  onDismiss,
  onScanNow,
}: WelcomeOnboardingModalProps) {
  const theme = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />
        <View
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollInner}>
            <View style={styles.heroRow}>
              <View style={styles.logoBadge}>
                <Image
                  source={require('@/assets/images/preiso-mark.png')}
                  style={styles.logoImage}
                  contentFit="cover"
                />
              </View>
              <View style={styles.heroTextWrap}>
                <View style={[styles.pill, { backgroundColor: theme.backgroundSelected }]}>
                  <Ionicons name="sparkles" size={12} color={theme.primary} />
                  <Text style={[styles.pillText, { color: theme.primary }]}>
                    Preis-Radar · {cityName} ({postalCode})
                  </Text>
                </View>
                <Text style={[styles.title, { color: theme.text }]}>
                  Gemeinsam echte Lokalpreise trainieren
                </Text>
              </View>
              <Pressable
                onPress={onDismiss}
                accessibilityLabel="Onboarding schließen"
                style={[styles.closeBtn, { backgroundColor: theme.background }]}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.lead, { color: theme.textSecondary }]}>
              Preiso funktioniert wie ein Preis-Radar für deine Region: Je mehr Nutzer ihren Kassenbon kurz teilen, desto genauer werden alle Supermarkt-, Drogerie- und Baumarktpreise vor Ort.
            </Text>

            <View style={styles.stepsWrap}>
              {STEPS.map((step) => (
                <View
                  key={step.title}
                  style={[
                    styles.stepCard,
                    { backgroundColor: theme.background, borderColor: theme.border },
                  ]}>
                  <View style={[styles.iconCircle, { backgroundColor: theme.backgroundSelected }]}>
                    <Ionicons name={step.icon} size={20} color={theme.primary} />
                  </View>
                  <View style={styles.stepTextWrap}>
                    <Text style={[styles.stepTitle, { color: theme.text }]}>{step.title}</Text>
                    <Text style={[styles.stepBody, { color: theme.textSecondary }]}>
                      {step.body}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={styles.actionsWrap}>
              <Pressable
                onPress={onScanNow}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
                <Ionicons name="camera-outline" size={18} color={theme.primaryText} />
                <Text style={[styles.primaryBtnText, { color: theme.primaryText }]}>
                  Ersten Kassenbon scannen
                </Text>
              </Pressable>

              <Pressable
                onPress={onDismiss}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: theme.background, borderColor: theme.border },
                ]}>
                <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                  Verstanden, Preise entdecken
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 18, 32, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.three,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 10,
  },
  scrollInner: {
    gap: Spacing.three,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  heroTextWrap: {
    flex: 1,
    gap: 5,
  },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 25,
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lead: {
    fontSize: 13,
    lineHeight: 19,
  },
  stepsWrap: {
    gap: 10,
  },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTextWrap: {
    flex: 1,
    gap: 3,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  actionsWrap: {
    gap: 9,
    marginTop: 2,
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
