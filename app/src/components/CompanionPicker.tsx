import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { updateCompanion } from '../services/companion-api';
import { fonts, offsetShadow, useColors } from '../theme';
import { Button } from './Button';
import { useIsDesktop } from './ItemPage';
import { Worm } from './Worm';
import { COMPANIONS, type Companion } from './worms';

/**
 * HU-60 · «Tu compañero» (diseño HertzCompanero): eliges la variante del gusanillo que sale en tu
 * perfil, o ninguna. Se guarda al pulsar Guardar y la ve cualquiera que entre en tu perfil.
 */
export function CompanionPicker({
  current,
  token,
  onClose,
  onSaved,
  onExpired,
}: {
  current: Companion;
  token: string;
  onClose: () => void;
  onSaved: (companion: Companion) => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const [chosen, setChosen] = useState<Companion>(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ink = { color: colors.ink };
  const cardWidth = desktop ? '31.5%' : '47%';

  async function save() {
    if (chosen === current) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    const result = await updateCompanion(token, chosen);
    setSaving(false);
    if (result.ok) onSaved(result.data.companion);
    else if (result.needsLogin) onExpired();
    else setError(result.error);
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          style={[
            styles.dialog,
            { backgroundColor: colors.background, borderColor: colors.ink },
            offsetShadow(colors, 8),
            desktop ? styles.dialogDesktop : null,
          ]}
        >
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
              <Text
                accessibilityRole="header"
                style={[styles.title, ink, { fontSize: desktop ? 56 : 40 }]}
              >
                TU COMPAÑERO
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={onClose}
                style={[styles.close, { borderColor: colors.ink }]}
              >
                <Text style={[styles.closeText, ink]}>×</Text>
              </Pressable>
            </View>
            <Text style={[styles.help, ink]}>
              Un gusanillo que te acompaña en el perfil. Es solo decoración: cámbialo cuando
              quieras.
            </Text>
            <View accessibilityRole="radiogroup" style={styles.grid}>
              {COMPANIONS.map(({ key, label }) => {
                const selected = chosen === key;
                const none = key === 'none';
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityLabel={none ? 'Sin compañero' : label}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setChosen(key)}
                    style={[
                      styles.card,
                      { width: cardWidth, borderColor: selected ? colors.accent : colors.ink },
                      { backgroundColor: colors.surface },
                      none ? styles.cardNone : null,
                      selected ? styles.cardSelected : null,
                    ]}
                  >
                    {selected ? (
                      <View style={[styles.check, { backgroundColor: colors.accent }]}>
                        <Text style={[styles.checkText, { color: colors.onAccent }]}>✓</Text>
                      </View>
                    ) : null}
                    <View style={styles.art}>
                      {none ? (
                        <Text style={[styles.noneText, ink]}>Sin compañero</Text>
                      ) : (
                        <Worm pose={key} width={desktop ? 150 : 110} />
                      )}
                    </View>
                    <Text style={[styles.label, ink]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {error ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.accentText }]}>
                {error}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Cancelar" variant="secondary" onPress={onClose} />
              <Button label="Guardar" loading={saving} onPress={save} />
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
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(20, 18, 16, 0.45)',
  },
  dialog: { borderWidth: 2, width: '100%', maxHeight: '100%' },
  dialogDesktop: { maxWidth: 760 },
  content: { padding: 28, gap: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontFamily: fonts.display, flexShrink: 1 },
  close: {
    borderWidth: 2,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontFamily: fonts.body, fontSize: 20 },
  help: { fontFamily: fonts.body, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { borderWidth: 2, padding: 10, alignItems: 'center', minHeight: 150 },
  cardNone: { borderStyle: 'dashed' },
  cardSelected: { borderWidth: 3 },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  checkText: { fontFamily: fonts.bodyExtraBold, fontSize: 13 },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 100 },
  noneText: { fontFamily: fonts.body, fontSize: 16 },
  label: { fontFamily: fonts.mono, fontSize: 13 },
  error: { fontFamily: fonts.body, fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
});
