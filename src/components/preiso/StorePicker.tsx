import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const DEFAULT_GERMAN_STORES: readonly string[] = [
  'EDEKA',
  'Lidl',
  'REWE',
  'ALDI',
  'Kaufland',
  'Netto',
  'Penny',
  'Norma',
  'dm',
  'Rossmann',
  'Müller',
  'Alnatura',
  "Denn's Biomarkt",
  'OBI',
  'BAUHAUS',
  'HORNBACH',
  'toom',
  'MediaMarkt',
  'SATURN',
  'IKEA',
  'Amazon',
];

interface StorePickerProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  stores?: readonly string[];
  allowAutoOption?: boolean;
  compact?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Combines free manual store input with a clean searchable dropdown list of German stores.
 */
export function StorePicker({
  value,
  onChangeText,
  placeholder = 'Markt wählen oder eingeben...',
  stores = DEFAULT_GERMAN_STORES,
  allowAutoOption = false,
  compact = false,
  containerStyle,
  accessibilityLabel = 'Markt auswählen oder manuell eingeben',
}: StorePickerProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const filteredStores = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter((s) => s.toLowerCase().includes(q));
  }, [stores, filterQuery]);

  const handleSelect = (store: string) => {
    onChangeText(store);
    setOpen(false);
    setFilterQuery('');
  };

  const handleManualFocus = () => {
    setOpen(false);
    setFilterQuery('');
    setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
  };

  return (
    <>
      <View
        style={[
          styles.fieldWrap,
          compact ? styles.fieldWrapCompact : null,
          { backgroundColor: theme.background, borderColor: theme.border },
          containerStyle,
        ]}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={accessibilityLabel}
          style={[styles.textInput, compact ? styles.textInputCompact : null, { color: theme.text }]}
        />
        <Pressable
          onPress={() => {
            setFilterQuery('');
            setOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Markt-Liste öffnen"
          hitSlop={6}
          style={[styles.dropdownTrigger, { backgroundColor: theme.backgroundSelected }]}>
          {!compact ? (
            <Text style={[styles.dropdownTriggerText, { color: theme.primary }]}>Wählen</Text>
          ) : null}
          <Ionicons name="chevron-down" size={16} color={theme.primary} />
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Markt auswählen</Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityLabel="Schließen"
                style={[styles.closeBtn, { backgroundColor: theme.background }]}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.searchRow,
                { backgroundColor: theme.background, borderColor: theme.border },
              ]}>
              <Ionicons name="search" size={16} color={theme.textSecondary} />
              <TextInput
                value={filterQuery}
                onChangeText={setFilterQuery}
                placeholder="Markt suchen oder selbst tippen..."
                placeholderTextColor={theme.textSecondary}
                style={[styles.searchInput, { color: theme.text }]}
              />
              {filterQuery ? (
                <Pressable onPress={() => setFilterQuery('')}>
                  <Ionicons name="close-circle" size={16} color={theme.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView style={styles.listScroll} keyboardShouldPersistTaps="handled">
              {allowAutoOption ? (
                <Pressable
                  onPress={() => handleSelect('')}
                  style={[
                    styles.optionRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: value.trim() === '' ? theme.backgroundSelected : 'transparent',
                    },
                  ]}>
                  <Ionicons name="sparkles-outline" size={16} color={theme.primary} />
                  <Text style={[styles.optionText, { color: theme.text, fontWeight: '700' }]}>
                    Automatisch vom Bon erkennen
                  </Text>
                  {value.trim() === '' ? (
                    <Ionicons name="checkmark" size={18} color={theme.primary} />
                  ) : null}
                </Pressable>
              ) : null}

              {filteredStores.map((store) => {
                const selected = value.trim().toLowerCase() === store.toLowerCase();
                return (
                  <Pressable
                    key={store}
                    onPress={() => handleSelect(store)}
                    style={[
                      styles.optionRow,
                      {
                        borderBottomColor: theme.border,
                        backgroundColor: selected ? theme.backgroundSelected : 'transparent',
                      },
                    ]}>
                    <Ionicons
                      name="storefront-outline"
                      size={16}
                      color={selected ? theme.primary : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.optionText,
                        { color: selected ? theme.primary : theme.text },
                      ]}>
                      {store}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color={theme.primary} />
                    ) : null}
                  </Pressable>
                );
              })}

              {filterQuery.trim() &&
              !stores.some((s) => s.toLowerCase() === filterQuery.trim().toLowerCase()) ? (
                <Pressable
                  onPress={() => handleSelect(filterQuery.trim())}
                  style={[
                    styles.optionRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: theme.backgroundSelected,
                    },
                  ]}>
                  <Ionicons name="create-outline" size={16} color={theme.primary} />
                  <Text style={[styles.optionText, { color: theme.primary, fontWeight: '700' }]}>
                    „{filterQuery.trim()}“ manuell übernehmen
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={handleManualFocus}
                style={[styles.manualBtn, { borderColor: theme.border }]}>
                <Ionicons name="create-outline" size={16} color={theme.primary} />
                <Text style={[styles.manualBtnText, { color: theme.primary }]}>
                  Anderen Markt manuell eingeben
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: 12,
    paddingRight: 5,
    paddingVertical: 5,
    gap: 6,
    minWidth: 0,
  },
  fieldWrapCompact: {
    borderRadius: 10,
    paddingLeft: 10,
    paddingVertical: 4,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    paddingVertical: 5,
  },
  textInputCompact: {
    fontSize: 14,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    flexShrink: 0,
  },
  dropdownTriggerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 18, 32, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '78%',
    borderRadius: 20,
    borderWidth: 1,
    padding: Spacing.three,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
  },
  listScroll: {
    maxHeight: 340,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  manualBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
  },
  manualBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
