import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FieldErrors } from '../services/api';
import type { CommunityAccess } from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { TextField } from './TextField';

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

export type CommunityFieldValues = {
  name: string;
  description: string;
  rules: string;
  access: CommunityAccess | null;
};

/**
 * Datos de una comunidad (RI-13): nombre, descripción, normas y tipo de acceso. Los usan
 * «Nueva comunidad» (HU-14) y «Editar comunidad» (HU-29).
 */
export function CommunityFields({
  values,
  errors,
  onChange,
}: {
  values: CommunityFieldValues;
  errors: FieldErrors;
  onChange: (values: CommunityFieldValues) => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const set = (changes: Partial<CommunityFieldValues>) => onChange({ ...values, ...changes });
  return (
    <>
      <TextField
        label="Nombre"
        value={values.name}
        onChangeText={(name) => set({ name })}
        maxLength={NAME_MAX}
        error={errors.name}
      />
      <TextField
        label="Descripción"
        value={values.description}
        onChangeText={(description) => set({ description })}
        maxLength={DESCRIPTION_MAX}
        multiline
        numberOfLines={3}
        error={errors.description}
      />
      <Text style={[styles.counter, ink]}>
        {[...values.description].length}/{DESCRIPTION_MAX}
      </Text>
      <TextField
        label="Normas (opcional)"
        value={values.rules}
        onChangeText={(rules) => set({ rules })}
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
            const selected = values.access === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                onPress={() => set({ access: option.value })}
                style={[
                  styles.option,
                  { borderColor: colors.ink },
                  selected ? { backgroundColor: colors.ink } : null,
                ]}
              >
                <Text
                  style={[styles.optionTitle, { color: selected ? colors.background : colors.ink }]}
                >
                  {option.label}
                </Text>
                <Text
                  style={[styles.optionHelp, { color: selected ? colors.background : colors.ink }]}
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
    </>
  );
}

/** Lo mismo que comprueba la API, para avisar antes de enviar. */
export function checkCommunityFields(values: CommunityFieldValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.name.trim()) errors.name = 'Ponle un nombre a la comunidad.';
  if (!values.description.trim()) errors.description = 'Cuenta de qué va la comunidad.';
  if (!values.access) errors.access = 'Elige si la comunidad es pública o privada.';
  return errors;
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { fontFamily: fonts.mono, fontSize: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { borderWidth: 2, padding: 12, gap: 4, flexGrow: 1, flexBasis: 220 },
  optionTitle: { fontFamily: fonts.mono, fontSize: 13 },
  optionHelp: { fontFamily: fonts.body, fontSize: 14 },
  counter: { fontFamily: fonts.mono, fontSize: 12, alignSelf: 'flex-end', marginTop: -6 },
  error: { fontFamily: fonts.body, fontSize: 14 },
});
