import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { USER_STATUS, shortDate } from '../../features/admin/labels';
import {
  getAdminUsers,
  liftSuspension,
  suspendUser,
  type AdminUser,
} from '../../services/admin-api';
import { fonts, useColors } from '../../theme';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { UserPhoto } from '../UserPhoto';
import { AdminCard, AdminHeader, adminText, Message, StatusBadge } from './AdminParts';

type Props = { token: string; onExpired: () => void; onChanged: () => void };

/**
 * HU-37 · Usuarios: buscar, ver su estado y su historial (reseñas retiradas, denuncias
 * recibidas), suspender con motivo (PA-37-01) y levantar la suspensión (PA-37-02).
 */
export function AdminUsers({ token, onExpired, onChanged }: Props) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [onlySuspended, setOnlySuspended] = useState(false);
  const [items, setItems] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminUsers(token, query, onlySuspended).then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [token, query, onlySuspended, onExpired, version]);

  async function confirmSuspension(user: AdminUser) {
    if (!reason.trim()) {
      setReasonError('Escribe el motivo de la suspensión.');
      return;
    }
    setBusy(true);
    const result = await suspendUser(token, user.username, reason);
    setBusy(false);
    if (result.ok) {
      setDone(`@${user.username} está suspendido: no puede entrar y su contenido no se ve.`);
      setSuspending(null);
      setReason('');
      onChanged();
      setVersion((value) => value + 1);
    } else if (result.needsLogin) onExpired();
    else setReasonError(String(result.errors.reason ?? result.errors.form));
  }

  async function lift(user: AdminUser) {
    setBusy(true);
    const result = await liftSuspension(token, user.username);
    setBusy(false);
    if (result.ok) {
      setDone(`Suspensión levantada: @${user.username} puede volver a entrar.`);
      onChanged();
      setVersion((value) => value + 1);
    } else if (result.needsLogin) onExpired();
    else setError(String(result.errors.form));
  }

  return (
    <View style={styles.wrapper}>
      <AdminHeader
        title="USUARIOS"
        help="Busca por nombre o nombre de usuario. Arriba salen los suspendidos y los que más reseñas retiradas acumulan. Un usuario suspendido no puede iniciar sesión y su contenido deja de verse hasta que levantes la suspensión."
      />
      <View style={styles.filters}>
        <View style={styles.search}>
          <TextField
            label="Buscar usuario"
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => setQuery(search.trim())}
            placeholder="lucia o Lucía"
            returnKeyType="search"
          />
        </View>
        <Button label="Buscar" variant="dark" onPress={() => setQuery(search.trim())} />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: onlySuspended }}
          onPress={() => setOnlySuspended((value) => !value)}
          style={[
            styles.toggle,
            { borderColor: colors.ink },
            onlySuspended ? { backgroundColor: colors.ink } : null,
          ]}
        >
          <Text
            style={[styles.toggleText, { color: onlySuspended ? colors.background : colors.ink }]}
          >
            {onlySuspended ? '✓ ' : ''}SOLO SUSPENDIDOS
          </Text>
        </Pressable>
      </View>
      {done ? <Message text={done} alert /> : null}
      {error ? <Message text={error} alert /> : null}
      {items === null ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
      ) : null}
      {items?.length === 0 ? <Message text="No hay usuarios que coincidan." /> : null}
      {items?.map((user) => {
        const [label, tone] = USER_STATUS[user.status];
        const suspended = user.status === 'suspended';
        return (
          <AdminCard key={user.username} highlight={suspended}>
            <View style={adminText.row}>
              <UserPhoto url={user.photoUrl} name={user.name} size={40} />
              <View style={styles.flex}>
                <Text style={[adminText.strong, ink]}>@{user.username}</Text>
                <Text style={[adminText.mono, ink]}>
                  {user.name} · DESDE {shortDate(user.createdAt).toUpperCase()}
                </Text>
              </View>
              <StatusBadge label={label} tone={tone} />
            </View>
            <View style={adminText.row}>
              <StatusBadge
                label={`${user.withdrawnReviews} RESEÑAS RETIRADAS`}
                tone={user.withdrawnReviews > 0 ? 'attention' : 'neutral'}
              />
              <StatusBadge label={`${user.reportsReceived} DENUNCIAS RECIBIDAS`} tone="neutral" />
            </View>
            {suspended && user.suspensionReason ? (
              <Text style={[adminText.body, ink]}>
                <Text style={styles.bold}>Motivo de la suspensión:</Text> {user.suspensionReason}
              </Text>
            ) : null}
            {suspending === user.username ? (
              <View style={styles.form}>
                <TextField
                  label="Motivo de la suspensión"
                  value={reason}
                  onChangeText={(value) => {
                    setReason(value);
                    setReasonError(null);
                  }}
                  maxLength={300}
                  multiline
                  error={reasonError ?? undefined}
                  placeholder="Por ejemplo: insultos reiterados en sus reseñas"
                />
                <View style={adminText.actions}>
                  <Button
                    label="Confirmar suspensión"
                    onPress={() => confirmSuspension(user)}
                    loading={busy}
                  />
                  <Button
                    label="Cancelar"
                    variant="secondary"
                    onPress={() => {
                      setSuspending(null);
                      setReasonError(null);
                    }}
                  />
                </View>
              </View>
            ) : (
              <View style={adminText.actions}>
                {suspended ? (
                  <Button
                    label="Levantar suspensión"
                    variant="dark"
                    onPress={() => lift(user)}
                    disabled={busy}
                    accessibilityLabel={`Levantar la suspensión de @${user.username}`}
                  />
                ) : (
                  <Button
                    label="Suspender"
                    variant="secondary"
                    onPress={() => {
                      setDone(null);
                      setReason('');
                      setSuspending(user.username);
                    }}
                    accessibilityLabel={`Suspender a @${user.username}`}
                  />
                )}
              </View>
            )}
          </AdminCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 },
  search: { flexGrow: 1, flexBasis: 260, maxWidth: 420 },
  toggle: { borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 12 },
  toggleText: { fontFamily: fonts.monoMedium, fontSize: 12 },
  flex: { flex: 1, gap: 2 },
  bold: { fontFamily: fonts.bodyBold },
  form: { gap: 10 },
});
