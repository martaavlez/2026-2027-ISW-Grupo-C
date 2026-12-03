import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { AdminSection } from '../../app/admin';
import { actionText, IMPORT_STATUS, shortDate } from '../../features/admin/labels';
import { formatCount } from '../../features/catalog/format';
import type { AdminSummary } from '../../services/admin-api';
import { fonts, offsetShadow, useColors } from '../../theme';
import { Button } from '../Button';
import { AdminCard, AdminHeader, adminText, Message, StatusBadge } from './AdminParts';

/**
 * Resumen del panel: lo que hay pendiente de un vistazo (cada tarjeta lleva a su sección), el
 * tamaño del catálogo, la última importación y lo último que han resuelto los administradores.
 */
export function AdminSummaryView({
  summary,
  onGo,
  onRefresh,
}: {
  summary: AdminSummary | null;
  onGo: (section: AdminSection) => void;
  onRefresh: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  if (!summary) return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;

  const tiles: {
    label: string;
    value: number;
    note: string;
    urgent: boolean;
    section: AdminSection;
  }[] = [
    {
      label: 'DENUNCIAS PENDIENTES',
      value: summary.pendingReports,
      note: summary.pendingReports > 0 ? 'Revísalas en Denuncias' : 'Todo revisado',
      urgent: summary.pendingReports > 0,
      section: 'denuncias',
    },
    {
      label: 'USUARIOS SUSPENDIDOS',
      value: summary.suspendedUsers,
      note: 'Ver y levantar suspensiones',
      urgent: false,
      section: 'usuarios',
    },
    {
      label: 'RESEÑAS RETIRADAS',
      value: summary.withdrawnReviews,
      note: 'Por denuncias aceptadas',
      urgent: false,
      section: 'denuncias',
    },
    {
      label: 'EXCLUIDOS DEL CATÁLOGO',
      value: summary.excludedItems,
      note: 'No vuelven a importarse',
      urgent: false,
      section: 'catalogo',
    },
  ];
  const last = summary.lastImport;

  return (
    <View style={styles.wrapper}>
      <AdminHeader
        title="RESUMEN"
        help="Lo que necesita tu atención está en rosa. Pulsa una tarjeta para ir a su sección."
      />
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <Pressable
            key={tile.label}
            accessibilityRole="button"
            accessibilityLabel={`${tile.label}: ${tile.value}. ${tile.note}`}
            onPress={() => onGo(tile.section)}
            style={[
              styles.tile,
              {
                borderColor: colors.ink,
                backgroundColor: tile.urgent ? colors.folderOpen : colors.surface,
              },
              tile.urgent ? offsetShadow(colors, 4) : null,
            ]}
          >
            <Text style={[adminText.mono, ink]}>{tile.label}</Text>
            <Text style={[styles.number, { color: tile.urgent ? colors.accentText : colors.ink }]}>
              {formatCount(tile.value)}
            </Text>
            <Text style={[adminText.body, ink]}>{tile.note} →</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.columns}>
        <View style={styles.column}>
          <Text style={[styles.subheading, { color: colors.accentText }]}>CATÁLOGO</Text>
          <AdminCard>
            <Text style={[adminText.body, ink]}>
              {formatCount(summary.albums)} álbumes · {formatCount(summary.songs)} canciones ·{' '}
              {formatCount(summary.artists)} artistas
            </Text>
            {last ? (
              <View style={adminText.row}>
                <Text style={[adminText.mono, ink]}>ÚLTIMA IMPORTACIÓN</Text>
                <StatusBadge
                  label={IMPORT_STATUS[last.status][0]}
                  tone={IMPORT_STATUS[last.status][1]}
                />
                <Text style={[adminText.mono, ink]}>{shortDate(last.startedAt)}</Text>
              </View>
            ) : (
              <Text style={[adminText.mono, ink]}>TODAVÍA NO HAY IMPORTACIONES REGISTRADAS</Text>
            )}
            <Button
              label="Ver importaciones"
              variant="secondary"
              onPress={() => onGo('importaciones')}
            />
          </AdminCard>
        </View>
        <View style={styles.column}>
          <Text style={[styles.subheading, { color: colors.accentText }]}>ACTIVIDAD RECIENTE</Text>
          {summary.recent.length === 0 ? (
            <Message text="Todavía no se ha resuelto nada desde el panel." />
          ) : (
            <AdminCard>
              {summary.recent.map((action, index) => (
                <View key={`${action.at}-${index}`} style={styles.recent}>
                  <Text style={[adminText.mono, ink]}>{shortDate(action.at)}</Text>
                  <Text style={[adminText.body, ink]}>{actionText(action)}</Text>
                </View>
              ))}
            </AdminCard>
          )}
          <Button label="Actualizar" variant="secondary" onPress={onRefresh} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 24 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { borderWidth: 2, padding: 16, gap: 6, flexGrow: 1, flexBasis: 200, maxWidth: 320 },
  number: { fontFamily: fonts.display, fontSize: 56, lineHeight: 58 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
  column: { flexGrow: 1, flexBasis: 320, gap: 12, alignItems: 'flex-start' },
  subheading: { fontFamily: fonts.mono, fontSize: 13 },
  recent: { gap: 2 },
});
