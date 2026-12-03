import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { IMPORT_STATUS, shortDate } from '../../features/admin/labels';
import { formatCount } from '../../features/catalog/format';
import { getImports, type ImportRun } from '../../services/admin-api';
import { useColors } from '../../theme';
import { Button } from '../Button';
import { AdminCard, AdminHeader, adminText, Message, StatusBadge } from './AdminParts';

type Props = { token: string; onExpired: () => void; onChanged: () => void };

/**
 * Estado de las importaciones del catálogo desde MusicBrainz (HU-20): cada una con su resultado,
 * lo que añadió, actualizó o descartó, y el error si falló.
 */
export function AdminImports({ token, onExpired }: Props) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [items, setItems] = useState<ImportRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getImports(token).then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [token, onExpired, version]);

  return (
    <View style={styles.wrapper}>
      <AdminHeader
        title="IMPORTACIONES"
        help="Las últimas importaciones del catálogo desde MusicBrainz. Si una falla, el catálogo se queda como estaba y se reintenta; aquí ves el error. En la web publicada la importación diaria está desactivada y se importa a mano por artista."
      />
      <View style={styles.start}>
        <Button
          label="Actualizar"
          variant="secondary"
          onPress={() => setVersion((value) => value + 1)}
        />
      </View>
      {error ? <Message text={error} alert /> : null}
      {items === null ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
      ) : null}
      {items?.length === 0 ? <Message text="Todavía no hay importaciones registradas." /> : null}
      {items?.map((run) => {
        const [label, tone] = IMPORT_STATUS[run.status];
        return (
          <AdminCard key={run.id} highlight={run.status === 'failed'}>
            <View style={adminText.row}>
              <StatusBadge label={label} tone={tone} />
              <Text style={[adminText.strong, ink]}>
                {run.kind === 'initial' ? 'Importación inicial' : 'Importación diaria'}
              </Text>
              <Text style={[adminText.mono, ink]}>
                {shortDate(run.startedAt).toUpperCase()}
                {run.finishedAt ? ` → ${shortDate(run.finishedAt).toUpperCase()}` : ''}
              </Text>
            </View>
            <Text style={[adminText.body, ink]}>
              {formatCount(run.added)} añadidos · {formatCount(run.updated)} actualizados ·{' '}
              {formatCount(run.skipped)} descartados
            </Text>
            {run.error ? (
              <Text style={[adminText.body, { color: colors.accentText }]}>Error: {run.error}</Text>
            ) : null}
          </AdminCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 16 },
  start: { alignSelf: 'flex-start' },
});
