// HU-14 · Crear una comunidad: nombre, descripción, imagen, normas y tipo de acceso (PA-14-01).
// Si el nombre ya existe, se pide otro (PA-14-02). Quien la crea pasa a ser su administrador.
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { useIsDesktop } from '../../components/ItemPage';
import { TextField } from '../../components/TextField';
import { TopBar } from '../../components/TopBar';
import { pickPhoto } from '../../features/profile/pickPhoto';
import type { FieldErrors } from '../../services/api';
import {
  createCommunity,
  uploadCommunityImage,
  type CommunityAccess,
} from '../../services/communities-api';
import { clearSession, getSession } from '../../services/session';
import { fonts, spacing, useColors } from '../../theme';

const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;
const RULES_MAX = 2000;

const ACCESS_OPTIONS: { value: CommunityAccess; label: string; help: string }[] = [
  { value: 'public', label: 'PÚBLICA', help: 'Cualquier usuario registrado puede unirse.' },
  {
    value: 'private',
    label: 'PRIVADA',
    help: 'Solo se entra por invitación o con una solicitud aprobada, y solo sus miembros ven las publicaciones.',
  },
];

export default function NewCommunityScreen() {
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const session = getSession();
  const ink = { color: colors.ink };
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [access, setAccess] = useState<CommunityAccess | null>(null);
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
    const local: FieldErrors = {};
    if (!name.trim()) local.name = 'Ponle un nombre a la comunidad.';
    if (!description.trim()) local.description = 'Cuenta de qué va la comunidad.';
    if (!access) local.access = 'Elige si la comunidad es pública o privada.';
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
          <TextField
            label="Nombre"
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX}
            error={errors.name}
          />
          <TextField
            label="Descripción"
            value={description}
            onChangeText={setDescription}
            maxLength={DESCRIPTION_MAX}
            multiline
            numberOfLines={3}
            error={errors.description}
          />
          <Text style={[styles.counter, ink]}>
            {[...description].length}/{DESCRIPTION_MAX}
          </Text>
          <TextField
            label="Normas (opcional)"
            value={rules}
            onChangeText={setRules}
            maxLength={RULES_MAX}
            multiline
            numberOfLines={4}
            error={errors.rules}
          />
          <View style={styles.group}>
            <Text style={[styles.label, ink]}>TIPO DE ACCESO</Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Tipo de acceso"
              style={styles.options}
            >
              {ACCESS_OPTIONS.map((option) => {
                const selected = access === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ checked: selected }}
                    aria-checked={selected}
                    onPress={() => setAccess(option.value)}
                    style={[
                      styles.option,
                      { borderColor: colors.ink },
                      selected ? { backgroundColor: colors.ink } : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionTitle,
                        { color: selected ? colors.background : colors.ink },
                      ]}
                    >
                      {option.label}
                    </Text>
                    <Text
                      style={[
                        styles.optionHelp,
                        { color: selected ? colors.background : colors.ink },
                      ]}
                    >
                      {option.help}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {errors.access ? (
              <Text style={[styles.error, { color: colors.accentText }]}>{errors.access}</Text>
            ) : null}
          </View>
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
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { borderWidth: 2, padding: 12, gap: 4, flexGrow: 1, flexBasis: 220 },
  optionTitle: { fontFamily: fonts.mono, fontSize: 13 },
  optionHelp: { fontFamily: fonts.body, fontSize: 14 },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  preview: { width: 72, height: 72, borderWidth: 2 },
  counter: { fontFamily: fonts.mono, fontSize: 12, alignSelf: 'flex-end', marginTop: -6 },
  left: { alignSelf: 'flex-start', marginTop: 0 },
  help: { fontFamily: fonts.body, fontSize: 15 },
  error: { fontFamily: fonts.body, fontSize: 14 },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
