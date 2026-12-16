import { Ionicons } from '@expo/vector-icons';
import { type ComponentRef, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Elevation, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { PRO_RADIUS_OPTIONS, STANDARD_RADIUS_OPTIONS } from '@/services/pro';

interface LocationSheetModalProps {
  visible: boolean;
  postalCode: string;
  cityName: string;
  radiusKm: number;
  isPro: boolean;
  locating: boolean;
  loadingLocation: boolean;
  feedback?: { type: 'success' | 'error'; text: string; offerIpFallback?: boolean } | null;
  onChangePostalCode: (plz: string) => void;
  onChangeRadius: (km: number) => void;
  onDetectGps: () => void;
  onDetectIpFallback?: () => void;
  onOpenPro: () => void;
  onClose: () => void;
}

/**
 * Calm bottom-sheet modal for changing postal code, GPS detection, and search radius
 * without cluttering the main discover header.
 */
export function LocationSheetModal({
  visible,
  postalCode,
  cityName,
  radiusKm,
  isPro,
  locating,
  loadingLocation,
  feedback,
  onChangePostalCode,
  onChangeRadius,
  onDetectGps,
  onDetectIpFallback,
  onOpenPro,
  onClose,
}: LocationSheetModalProps) {
  const theme = useTheme();
  const radiusOptions = isPro ? PRO_RADIUS_OPTIONS : STANDARD_RADIUS_OPTIONS;
  const plzInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (feedback?.type === 'error') {
      setTimeout(() => plzInputRef.current?.focus(), 60);
    }
  }, [feedback]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            Elevation.dock,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.backgroundMuted }]} />

          <View style={styles.headerRow}>
            <View style={styles.titleBlock}>
              <Text style={[styles.title, { color: theme.text }]}>Standort &amp; Umkreis</Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {loadingLocation ? 'Lade Region…' : `${cityName} · ${postalCode || 'PLZ wählen'}`}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Standort-Menü schließen"
              style={[styles.closeBtn, { backgroundColor: theme.backgroundMuted }]}>
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.section}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Postleitzahl</Text>
            <View style={styles.plzRow}>
              <View style={[styles.inputWrap, { backgroundColor: theme.backgroundMuted }]}>
                <Ionicons name="location-outline" size={18} color={theme.primary} />
                <TextInput
                  ref={plzInputRef}
                  value={postalCode}
                  onChangeText={(txt) => onChangePostalCode(txt.replace(/\D/g, '').slice(0, 5))}
                  keyboardType="number-pad"
                  maxLength={5}
                  placeholder="z. B. 97453"
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.plzInput, { color: theme.text }]}
                  accessibilityLabel="Postleitzahl eingeben"
                />
              </View>

              <Pressable
                disabled={locating}
                onPress={onDetectGps}
                style={[
                  styles.gpsBtn,
                  { backgroundColor: theme.backgroundSelected, opacity: locating ? 0.7 : 1 },
                ]}>
                {locating ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <Ionicons name="navigate" size={16} color={theme.primary} />
                    <Text style={[styles.gpsText, { color: theme.primary }]}>GPS nutzen</Text>
                  </>
                )}
              </Pressable>
            </View>

            {feedback ? (
              <View
                style={[
                  styles.feedbackRow,
                  {
                    backgroundColor:
                      feedback.type === 'success' ? theme.backgroundSelected : theme.backgroundMuted,
                  },
                ]}>
                <Ionicons
                  name={feedback.type === 'success' ? 'checkmark-circle' : 'information-circle'}
                  size={16}
                  color={feedback.type === 'success' ? theme.primary : theme.warning}
                />
                <View style={styles.feedbackBody}>
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: feedback.type === 'success' ? theme.primary : theme.text },
                    ]}>
                    {feedback.text}
                  </Text>
                  {feedback.offerIpFallback && onDetectIpFallback ? (
                    <Pressable
                      onPress={onDetectIpFallback}
                      style={[styles.ipFallbackBtn, { backgroundColor: theme.backgroundElement }]}>
                      <Text style={[styles.ipFallbackText, { color: theme.primary }]}>
                        Trotzdem ungefähren IP-Standort testen
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.section}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Suchradius</Text>
              {!isPro ? (
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenPro();
                  }}
                  style={[styles.proHintPill, { backgroundColor: theme.backgroundSelected }]}>
                  <Ionicons name="sparkles" size={11} color={theme.primary} />
                  <Text style={[styles.proHintText, { color: theme.primary }]}>
                    35 &amp; 50 km mit Pro
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.radiusGrid}>
              {radiusOptions.map((km) => {
                const active = radiusKm === km;
                return (
                  <Pressable
                    key={km}
                    onPress={() => onChangeRadius(km)}
                    style={[
                      styles.radiusPill,
                      {
                        backgroundColor: active ? theme.primary : theme.backgroundMuted,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.radiusText,
                        { color: active ? theme.primaryText : theme.text },
                      ]}>
                      {km} km
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            onPress={onClose}
            style={[styles.doneBtn, { backgroundColor: theme.primary }]}>
            <Text style={[styles.doneBtnText, { color: theme.primaryText }]}>Übernehmen</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 13, 22, 0.48)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 18,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  plzRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
  },
  plzInput: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    flexShrink: 0,
  },
  gpsText: {
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedbackBody: {
    flex: 1,
    gap: 6,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  ipFallbackBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  ipFallbackText: {
    fontSize: 11,
    fontWeight: '700',
  },
  proHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proHintText: {
    fontSize: 11,
    fontWeight: '800',
  },
  radiusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  radiusPill: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    minWidth: 68,
    alignItems: 'center',
  },
  radiusText: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  doneBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.one,
  },
  doneBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
