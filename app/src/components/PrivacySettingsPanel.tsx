import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Privacy } from '../services/api';
import { getMyPrivacy, updateMyPrivacy, type PrivacySettings } from '../services/privacy-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { DeleteAccount } from './DeleteAccount';
import { PrivacyPicker } from './PrivacyPicker';

type Field = keyof PrivacySettings;

/**
 * HU-43 · Privacidad de tu cuenta, en un solo lugar: el nivel por defecto de lo que publiques
 * (PA-43-01; lo que ya tienes no cambia, PA-43-03) y quién ve tus favoritos (PA-43-02).
 * Cada cambio se guarda al momento. Al final, HU-19 · Eliminar mi cuenta.
 */
export function PrivacySettingsPanel({
  token,
  onClose,
  onExpired,
  onChanged,
  onDeleted,
}: {
  token: string;
  onClose: () => void;
  onExpired: () => void;
  /** Tras cada cambio (el perfil se vuelve a pedir). */
  onChanged: () => void;
  /** HU-19 · La cuenta se ha eliminado. */
  onDeleted: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<Field | null>(null);
  const [saved, setSaved] = useState<Field | null>(null);

  useEffect(() => {
    let active = true;
    getMyPrivacy(token).then((result) => {
      if (!active) return;
      if (result.ok) setSettings(result.data);
      else if (result.needsLogin) onExpired();
      else setError(result.error);
    });
    return () => {
      active = false;
    };
  }, [token, onExpired]);

  async function change(field: Field, value: Privacy) {
    setSaving(field);
    setSaved(null);
    setError(null);
    const result = await updateMyPrivacy(token, { [field]: value });
    setSaving(null);
    if (result.ok) {
      setSettings(result.data);
      setSaved(field);
      onChanged();
    } else if (result.needsLogin) onExpired();
    else setError(result.error);
  }

  const note = (field: Field) =>
    saved === field ? (
      <Text style={[styles.saved, { color: colors.accentText }]}>✓ Guardado</Text>
    ) : null;

  return (
    <View style={[styles.panel, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={[styles.title, ink]}>
        PRIVACIDAD DE TU CUENTA
      </Text>
      {!settings && !error ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
      ) : null}
      {settings ? (
        <>
          <View style={styles.group}>
            <Text style={[styles.label, ink]}>NIVEL POR DEFECTO DE LO QUE PUBLIQUES</Text>
            <PrivacyPicker
              label="Nivel por defecto de lo que publiques"
              value={settings.defaultContentPrivacy}
              onChange={(value) => change('defaultContentPrivacy', value)}
              disabled={saving !== null}
              fill
            />
            <Text style={[styles.help, ink]}>
              Se aplica a las reseñas y tableros que crees a partir de ahora, si no eliges otro al
              publicarlos. Lo que ya tienes mantiene su nivel.
            </Text>
            {note('defaultContentPrivacy')}
          </View>
          <View style={styles.group}>
            <Text style={[styles.label, ink]}>QUIÉN VE TUS FAVORITOS</Text>
            <PrivacyPicker
              label="Quién ve tus favoritos"
              value={settings.favoritesVisibility}
              onChange={(value) => change('favoritesVisibility', value)}
              disabled={saving !== null}
              fill
            />
            <Text style={[styles.help, ink]}>
              Con «Privado», solo tú ves tu carpeta de favoritos.
            </Text>
            {note('favoritesVisibility')}
          </View>
        </>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={[styles.help, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      <View style={[styles.group, styles.danger, { borderTopColor: colors.ink }]}>
        <DeleteAccount token={token} onDeleted={onDeleted} onExpired={onExpired} />
      </View>
      <View style={styles.close}>
        <Button label="Hecho" variant="secondary" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 2, padding: 18, gap: 18, maxWidth: 560, width: '100%' },
  title: { fontFamily: fonts.monoMedium, fontSize: 13 },
  group: { gap: 8 },
  label: { fontFamily: fonts.mono, fontSize: 12 },
  help: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  saved: { fontFamily: fonts.mono, fontSize: 12 },
  close: { alignSelf: 'flex-end' },
  danger: { borderTopWidth: 1, paddingTop: 14 },
});
