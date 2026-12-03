// HU-14 · Crear una comunidad: nombre, descripción, imagen, normas y tipo de acceso (PA-14-01).
// Si el nombre ya existe, se pide otro (PA-14-02). Quien la crea pasa a ser su administrador.
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import {
  checkCommunityFields,
  CommunityFields,
  type CommunityFieldValues,
} from '../../components/CommunityFields';
import { useIsDesktop } from '../../components/ItemPage';
import { TopBar } from '../../components/TopBar';
import { pickPhoto } from '../../features/profile/pickPhoto';
import type { FieldErrors } from '../../services/api';
import { createCommunity, uploadCommunityImage } from '../../services/communities-api';
import { clearSession, getSession } from '../../services/session';
import { fonts, spacing, useColors } from '../../theme';

export default function NewCommunityScreen() {
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const session = getSession();
  const ink = { color: colors.ink };
  const [values, setValues] = useState<CommunityFieldValues>({
    name: '',
    description: '',
    rules: '',
    access: null,
  });
  const [image, setImage] = useState<{ blob: Blob; preview: string } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const onExpired = useCallback(() => {
    clearSession();
    router.replace({ pathname: '/acceso', params: { aviso: 'caducada' } });
  }, [router]);

  async function chooseImage() {
    const picked = await pickPhoto();
    if (!picked) return;
    if (picked.ok) {
      setImage({ blob: picked.blob, preview: picked.preview });
      setErrors((current) => ({ ...current, image: undefined }) as FieldErrors);
    } else setErrors((current) => ({ ...current, image: picked.error }));
  }

  async function submit() {
    const local = checkCommunityFields(values);
    const { name, description, rules, access } = values;
    const token = getSession()?.token;
    if (!token) {
      onExpired();
      return;
    }
    if (Object.keys(local).length > 0 || !access) {
      setErrors(local);
      return;
    }
    setSaving(true);
    setErrors({});
    const created = await createCommunity(token, { name, description, rules, access });
    if (!created.ok) {
      setSaving(false);
      if (created.needsLogin) onExpired();
      else setErrors(created.errors);
      return;
    }
    if (image) {
      // La comunidad ya existe: si la imagen falla, se puede poner después desde su página.
      await uploadCommunityImage(token, created.data.id, image.blob);
    }
    setSaving(false);
    router.replace(`/comunidad/${created.data.id}`);
  }

  if (!session) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <TopBar />
        <View style={styles.content}>
          <Text style={[styles.help, ink]}>Inicia sesión para crear una comunidad.</Text>
          <View style={styles.start}>
            <Button label="Iniciar sesión" variant="dark" onPress={() => router.push('/acceso')} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <TopBar userName={session.user.name} />
      <ScrollView contentContainerStyle={[styles.content, desktop ? styles.desktop : null]}>
        <Text accessibilityRole="header" style={[styles.title, ink]}>
          NUEVA COMUNIDAD
        </Text>
        <View style={styles.form}>
          <CommunityFields values={values} errors={errors} onChange={setValues} />
          <View style={styles.group}>
            <Text style={[styles.label, ink]}>IMAGEN (OPCIONAL)</Text>
            <View style={styles.imageRow}>
              {image ? (
                <Image
                  source={{ uri: image.preview }}
                  style={[styles.preview, { borderColor: colors.ink }]}
                  accessibilityLabel="Imagen elegida"
                />
              ) : null}
              <Button
                label={image ? 'Cambiar imagen' : 'Elegir imagen'}
                variant="secondary"
                onPress={chooseImage}
              />
              {image ? (
                <Button label="Quitar" variant="secondary" onPress={() => setImage(null)} />
              ) : null}
            </View>
            <Text style={[styles.counter, styles.left, ink]}>
              JPEG, PNG o WebP de 1 MB como máximo.
            </Text>
            {errors.image ? (
              <Text style={[styles.error, { color: colors.accentText }]}>{errors.image}</Text>
            ) : null}
          </View>
          <Text style={[styles.help, ink]}>Al crearla pasarás a ser su administrador.</Text>
          {errors.form ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.accentText }]}>
              {errors.form}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Cancelar"
              variant="secondary"
              disabled={saving}
              onPress={() => router.back()}
            />
            <Button label="Crear comunidad" variant="dark" loading={saving} onPress={submit} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.lg, gap: 20, paddingBottom: 64 },
  desktop: { paddingHorizontal: 48, paddingTop: 32 },
  title: { fontFamily: fonts.display, fontSize: 56, lineHeight: 54 },
  form: { gap: 14, maxWidth: 620, width: '100%' },
  group: { gap: 8 },
  label: { fontFamily: fonts.mono, fontSize: 12 },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  preview: { width: 72, height: 72, borderWidth: 2 },
  counter: { fontFamily: fonts.mono, fontSize: 12, alignSelf: 'flex-end', marginTop: -6 },
  left: { alignSelf: 'flex-start', marginTop: 0 },
  help: { fontFamily: fonts.body, fontSize: 15 },
  error: { fontFamily: fonts.body, fontSize: 14 },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
