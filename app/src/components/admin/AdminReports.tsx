import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { REASON_LABELS, REPORT_STATUS, shortDate } from '../../features/admin/labels';
import { getAdminReports, resolveAdminReport, type AdminReport } from '../../services/admin-api';
import { fonts, useColors } from '../../theme';
import { Button } from '../Button';
import { AdminCard, AdminHeader, adminText, Message, StatusBadge } from './AdminParts';

type State = 'pending' | 'resolved';
type Props = { token: string; onExpired: () => void; onChanged: () => void };

const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);

/**
 * HU-13 · Bandeja de denuncias de reseñas. Pendientes, de la más antigua a la más reciente
 * (PA-13-01): «Retirar reseña» (PA-13-02) o «Rechazar denuncia» (PA-13-03). Resueltas: qué se
 * decidió, quién y cuándo.
 */
export function AdminReports({ token, onExpired, onChanged }: Props) {
  const colors = useColors();
  const [state, setState] = useState<State>('pending');
  const [items, setItems] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminReports(token, state).then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [token, state, onExpired, version]);

  async function resolve(report: AdminReport, decision: 'accept' | 'reject') {
    setBusy(report.id);
    setError(null);
    const result = await resolveAdminReport(token, report.id, decision);
    setBusy(null);
    if (result.ok) {
      setDone(
        decision === 'accept'
          ? `Reseña de @${report.author} retirada. ${result.data.resolved > 1 ? `Se han resuelto sus ${result.data.resolved} denuncias y se ha avisado a quienes la denunciaron.` : 'Se ha avisado a quien la denunció.'}`
          : `Denuncia rechazada: la reseña de @${report.author} se mantiene.`,
      );
      onChanged();
    } else if (result.needsLogin) onExpired();
    else setError(String(result.errors.form));
    setVersion((value) => value + 1);
  }

  return (
    <View style={styles.wrapper}>
      <AdminHeader
        title="DENUNCIAS"
        help="Reseñas que los usuarios han denunciado. Atiéndelas por orden: retira la reseña si incumple las normas (se recalcula la media y se avisa a quien denunció) o rechaza la denuncia si no."
      />
      <View accessibilityRole="tablist" style={adminText.row}>
        {(['pending', 'resolved'] as const).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: state === key }}
            onPress={() => {
              setDone(null);
              if (key !== state) setItems(null);
              setState(key);
            }}
            style={[
              styles.tab,
              { borderColor: colors.ink },
              state === key ? { backgroundColor: colors.ink } : null,
            ]}
          >
            <Text
              style={[styles.tabText, { color: state === key ? colors.background : colors.ink }]}
            >
              {key === 'pending' ? 'PENDIENTES' : 'RESUELTAS'}
            </Text>
          </Pressable>
        ))}
      </View>
      {done ? <Message text={done} alert /> : null}
      {error ? <Message text={error} alert /> : null}
      {items === null ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
      ) : null}
      {items?.length === 0 ? (
        <Message
          text={
            state === 'pending'
              ? 'No hay denuncias pendientes. Todo está revisado.'
              : 'Todavía no se ha resuelto ninguna denuncia.'
          }
        />
      ) : null}
      {items?.map((report) => {
        const [label, tone] = REPORT_STATUS[report.status];
        const pending = report.status === 'pending';
        return (
          <AdminCard key={report.id} highlight={pending}>
            <View style={adminText.row}>
              <StatusBadge label={label} tone={tone} />
              <Text style={[adminText.mono, { color: colors.ink }]}>
                DENUNCIADA {shortDate(report.createdAt).toUpperCase()} POR @{report.reporter}
              </Text>
              {report.reportsOnReview > 1 ? (
                <StatusBadge label={`${report.reportsOnReview} DENUNCIAS`} tone="neutral" />
              ) : null}
            </View>
            <Text style={[adminText.body, { color: colors.ink }]}>
              <Text style={styles.bold}>Motivo: {REASON_LABELS[report.reason]}</Text>
              {report.comment ? ` · «${report.comment}»` : ''}
            </Text>
            <View style={[styles.quote, { borderLeftColor: colors.ink }]}>
              <View style={adminText.row}>
                <Text style={[adminText.strong, { color: colors.ink }]}>@{report.author}</Text>
                <Text style={{ color: colors.ink }} accessibilityLabel={`${report.rating} de 5`}>
                  {stars(report.rating)}
                </Text>
                <Link
                  href={
                    report.kind === 'album'
                      ? `/album/${report.itemId}`
                      : `/cancion/${report.itemId}`
                  }
                  style={[adminText.mono, styles.link, { color: colors.ink }]}
                >
                  {report.itemTitle.toUpperCase()} →
                </Link>
                {report.authorStatus === 'suspended' ? (
                  <StatusBadge label="AUTOR SUSPENDIDO" tone="attention" />
                ) : null}
              </View>
              <Text style={[adminText.body, { color: colors.ink }]}>{report.body}</Text>
            </View>
            {pending ? (
              <View style={adminText.actions}>
                <Button
                  label="Retirar reseña"
                  onPress={() => resolve(report, 'accept')}
                  loading={busy === report.id}
                  accessibilityLabel={`Retirar la reseña de @${report.author}`}
                />
                <Button
                  label="Rechazar denuncia"
                  variant="secondary"
                  onPress={() => resolve(report, 'reject')}
                  disabled={busy === report.id}
                  accessibilityLabel={`Rechazar la denuncia de @${report.reporter}`}
                />
              </View>
            ) : (
              <Text style={[adminText.mono, { color: colors.ink }]}>
                RESUELTA {report.resolvedAt ? shortDate(report.resolvedAt).toUpperCase() : ''}
                {report.resolvedBy ? ` POR @${report.resolvedBy}` : ''}
              </Text>
            )}
          </AdminCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 16 },
  tab: { borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 8 },
  tabText: { fontFamily: fonts.monoMedium, fontSize: 12 },
  bold: { fontFamily: fonts.bodyBold },
  quote: { borderLeftWidth: 3, paddingLeft: 12, gap: 6 },
  link: { textDecorationLine: 'underline' },
});
