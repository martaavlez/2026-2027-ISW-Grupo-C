import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { deleteMyAccount } from '../services/account-api';
import type { FieldErrors } from '../services/api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { TextField } from './TextField';

/**
 * HU-19 · Eliminar mi cuenta, en Privacidad. Se explica qué se borra, se pide la contraseña para
 * confirmar (PA-19-01) y, si eres el único administrador de alguna comunidad, se dice cuáles
 * (PA-19-02).
 */
export function DeleteAccount({
  token,
  onDeleted,
  onExpired,
}: {
  token: string;
  onDeleted: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!password) {
      setErrors({ password: 'Escribe tu contraseña para confirmar.' });
      return;
    }
    setBusy(true);
    const result = await deleteMyAccount(token, password);
    setBusy(false);
    if (result.ok) onDeleted();
    else if (result.needsLogin) onExpired();
    else setErrors(result.errors);
  }

  if (!open) {
    return (
      <View style={styles.start}>
        <Button label="Eliminar mi cuenta" variant="secondary" onPress={() => setOpen(true)} />
      </View>
    );
  }
  return (
    <View style={[styles.box, { borderColor: colors.accent }]}>
      <Text accessibilityRole="header" style={[styles.title, ink]}>
        ELIMINAR MI CUENTA
      </Text>
      <Text style={[styles.text, ink]}>
        Se borrarán para siempre tu perfil, tus reseñas, tus rankings, tus tableros, tus favoritos,
        tus comunidades como miembro y tus amistades y seguimientos. No se puede deshacer.
      </Text>
      <TextField
        label="Tu contraseña"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setErrors({});
        }}
        password
        error={errors.password ? String(errors.password) : undefined}
      />
      {errors.form ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {String(errors.form)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label="Eliminar definitivamente" onPress={confirm} loading={busy} />
        <Button
          label="Cancelar"
          variant="secondary"
          onPress={() => {
            setOpen(false);
            setPassword('');
            setErrors({});
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  box: { borderWidth: 2, padding: 14, gap: 10 },
  title: { fontFamily: fonts.monoMedium, fontSize: 13 },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
