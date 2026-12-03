import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { pickPhoto } from '../features/profile/pickPhoto';
import type { FieldErrors } from '../services/api';
import { updateCommunity, uploadCommunityImage, type Community } from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import {
  checkCommunityFields,
  CommunityFields,
  type CommunityFieldValues,
} from './CommunityFields';

/**
 * HU-29 · «Editar comunidad»: su administrador cambia el nombre, la descripción, las normas, el
 * tipo de acceso o la imagen (PA-29-01). El nombre sigue sin poder repetirse (RN-16).
 */
export function CommunityEditor({
  community,
  token,
  onCancel,
  onSaved,
  onExpired,
}: {
  community: Community;
  token: string;
  onCancel: () => void;
  onSaved: (community: Community) => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [values, setValues] = useState<CommunityFieldValues>({
    name: community.name,
    description: community.description,
    rules: community.rules ?? '',
    access: community.access,
  });
  const [image, setImage] = useState<{ blob: Blob; preview: string } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  async function chooseImage() {
    const picked = await pickPhoto();
    if (!picked) return;
    if (picked.ok) {
      setImage({ blob: picked.blob, preview: picked.preview });
      setErrors((current) => ({ ...current, image: undefined }) as FieldErrors);
    } else setErrors((current) => ({ ...current, image: picked.error }));
  }

  async function save() {
    const local = checkCommunityFields(values);
    if (Object.keys(local).length > 0 || !values.access) {
      setErrors(local);
      return;
    }
    setSaving(true);
    setErrors({});
    const updated = await updateCommunity(token, community.id, {
      name: values.name,
      description: values.description,
      rules: values.rules,
      access: values.access,
    });
    if (!updated.ok) {
      setSaving(false);
      if (updated.needsLogin) onExpired();
      else setErrors(updated.errors);
      return;
    }
    let saved = updated.data;
    if (image) {
      const uploaded = await uploadCommunityImage(token, community.id, image.blob);
      if (!uploaded.ok) {
        setSaving(false);
        if (uploaded.needsLogin) onExpired();
        else setErrors(uploaded.errors);
        return;
      }
      saved = { ...saved, imageUrl: uploaded.data.imageUrl };
    }
    setSaving(false);
    onSaved(saved);
  }

  return (
    <View style={[styles.box, { borderColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.title, ink]}>
        EDITAR COMUNIDAD
      </Text>
      <CommunityFields values={values} errors={errors} onChange={setValues} />
      <View style={styles.group}>
        <Text style={[styles.label, ink]}>IMAGEN</Text>
        <View style={styles.imageRow}>
          {image ? (
            <Image
              source={{ uri: image.preview }}
              style={[styles.preview, { borderColor: colors.ink }]}
              accessibilityLabel="Imagen nueva"
            />
          ) : null}
          <Button
            label={image ? 'Elegir otra imagen' : 'Cambiar imagen'}
            variant="secondary"
            onPress={chooseImage}
          />
        </View>
        <Text style={[styles.help, ink]}>JPEG, PNG o WebP de 1 MB como máximo.</Text>
        {errors.image ? (
          <Text style={[styles.error, { color: colors.accentText }]}>{errors.image}</Text>
        ) : null}
      </View>
      {errors.form ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.accentText }]}>
          {errors.form}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label="Cancelar" variant="secondary" disabled={saving} onPress={onCancel} />
        <Button label="Guardar cambios" variant="dark" loading={saving} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: 2, paddingTop: 16, gap: 14, maxWidth: 620, width: '100%' },
  title: { fontFamily: fonts.mono, fontSize: 13 },
  group: { gap: 8 },
  label: { fontFamily: fonts.mono, fontSize: 12 },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  preview: { width: 72, height: 72, borderWidth: 2 },
  help: { fontFamily: fonts.mono, fontSize: 12 },
  error: { fontFamily: fonts.body, fontSize: 14 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
