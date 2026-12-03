import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ROLE_LABELS } from '../features/communities/format';
import {
  expelFromCommunity,
  getCommunityMembers,
  inviteToCommunity,
  setCommunityAdmin,
  type CommunityMember,
  type CommunityResult,
  type CommunityRole,
} from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { Row, Thumb } from './SearchResultList';
import { TextField } from './TextField';

/**
 * «Miembros» de la comunidad, con su rol. Sus administradores, además, invitan a usuarios (HU-31),
 * nombran administradores (HU-55) y expulsan indicando el motivo (HU-32). Al creador nadie puede
 * expulsarle ni quitarle el rol (RN-24), y quitar el rol o expulsar a otro administrador solo puede
 * el principal.
 */
export function CommunityMembers({
  communityId,
  token,
  myRole,
  myUsername,
  onChanged,
  onExpired,
}: {
  communityId: string;
  token: string | undefined;
  myRole: CommunityRole | null;
  myUsername: string | undefined;
  /** Tras un cambio, para que la comunidad actualice su número de miembros. */
  onChanged: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [members, setMembers] = useState<CommunityMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [expelling, setExpelling] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>(undefined);
  const [invitee, setInvitee] = useState('');
  const [inviteMessage, setInviteMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const isAdmin = Boolean(token) && (myRole === 'admin' || myRole === 'main_admin');

  useEffect(() => {
    let active = true;
    getCommunityMembers(communityId, token).then((result) => {
      if (!active) return;
      if (result.ok) setMembers(result.data.items);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [communityId, token, onExpired, version]);

  const run = useCallback(
    async (key: string, call: () => Promise<CommunityResult<unknown>>) => {
      setBusy(key);
      setError(null);
      const result = await call();
      setBusy(null);
      if (result.ok) {
        setExpelling(null);
        setVersion((value) => value + 1);
        onChanged();
        return true;
      }
      if (result.needsLogin) onExpired();
      else if (result.errors.reason) setReasonError(String(result.errors.reason));
      else setError(String(result.errors.form ?? result.errors.username));
      return false;
    },
    [onChanged, onExpired],
  );

  async function invite() {
    if (!token) return;
    const username = invitee.trim().replace(/^@/, '');
    if (!username) {
      setInviteMessage({ text: 'Escribe el nombre de usuario.', ok: false });
      return;
    }
    setBusy('invite');
    setInviteMessage(null);
    const result = await inviteToCommunity(token, communityId, username);
    setBusy(null);
    if (result.ok) {
      setInvitee('');
      setInviteMessage({ text: `Invitación enviada a @${username}.`, ok: true });
    } else if (result.needsLogin) onExpired();
    else {
      const text = String(result.errors.username ?? result.errors.form);
      setInviteMessage({ text, ok: false });
    }
  }

  function expel(username: string) {
    if (!token) return;
    if (!reason.trim()) {
      setReasonError('Indica el motivo de la expulsión.');
      return;
    }
    setReasonError(undefined);
    run(`expel-${username}`, () => expelFromCommunity(token, communityId, username, reason));
  }

  /** Lo que puede hacer quien mira con cada miembro. */
  function canManage(member: CommunityMember) {
    if (!isAdmin || member.username === myUsername || member.role === 'main_admin') return false;
    return member.role === 'member' || myRole === 'main_admin';
  }

  if (error && !members) {
    return <Text style={[styles.text, ink]}>{error}</Text>;
  }
  if (!members) return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;

  return (
    <View style={[styles.box, { borderColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        MIEMBROS · {members.length}
      </Text>
      {isAdmin && token ? (
        <View style={styles.invite}>
          <View style={styles.inviteField}>
            <TextField
              label="Invitar a un usuario"
              value={invitee}
              onChangeText={setInvitee}
              placeholder="nombre de usuario"
              autoCapitalize="none"
              maxLength={31}
            />
          </View>
          <Button label="Invitar" variant="dark" loading={busy === 'invite'} onPress={invite} />
        </View>
      ) : null}
      {inviteMessage ? (
        <Text
          accessibilityRole={inviteMessage.ok ? undefined : 'alert'}
          style={[styles.text, { color: inviteMessage.ok ? colors.ink : colors.accentText }]}
        >
          {inviteMessage.text}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      {members.map((member) => (
        <View key={member.username}>
          <Row
            thumb={<Thumb url={member.photoUrl} label={member.username} round />}
            title={`@${member.username}`}
            href={`/usuario/${encodeURIComponent(member.username)}`}
            detail={`${member.name} · ${ROLE_LABELS[member.role]}`}
            actions={
              canManage(member) && token ? (
                <View style={styles.actions}>
                  {member.role === 'member' ? (
                    <Button
                      label="Hacer administrador"
                      variant="secondary"
                      loading={busy === `admin-${member.username}`}
                      disabled={busy !== null}
                      accessibilityLabel={`Nombrar administrador a @${member.username}`}
                      onPress={() =>
                        run(`admin-${member.username}`, () =>
                          setCommunityAdmin(token, communityId, member.username, true),
                        )
                      }
                    />
                  ) : (
                    <Button
                      label="Quitar administrador"
                      variant="secondary"
                      loading={busy === `admin-${member.username}`}
                      disabled={busy !== null}
                      accessibilityLabel={`Quitar el rol de administrador a @${member.username}`}
                      onPress={() =>
                        run(`admin-${member.username}`, () =>
                          setCommunityAdmin(token, communityId, member.username, false),
                        )
                      }
                    />
                  )}
                  <Button
                    label="Expulsar"
                    variant="secondary"
                    disabled={busy !== null}
                    accessibilityLabel={`Expulsar a @${member.username}`}
                    onPress={() => {
                      setReason('');
                      setReasonError(undefined);
                      setExpelling(member.username);
                    }}
                  />
                </View>
              ) : undefined
            }
          />
          {expelling === member.username ? (
            <View style={[styles.expel, { borderColor: colors.ink }]}>
              <TextField
                label={`Motivo de la expulsión de @${member.username}`}
                value={reason}
                onChangeText={setReason}
                maxLength={300}
                multiline
                numberOfLines={2}
                error={reasonError}
              />
              <Text style={[styles.small, ink]}>
                Recibirá un aviso con el motivo. Podrá solicitar volver una vez; si le expulsas por
                segunda vez, ya no podrá.
              </Text>
              <View style={styles.actions}>
                <Button
                  label="Cancelar"
                  variant="secondary"
                  disabled={busy !== null}
                  onPress={() => setExpelling(null)}
                />
                <Button
                  label="Sí, expulsar"
                  loading={busy === `expel-${member.username}`}
                  onPress={() => expel(member.username)}
                />
              </View>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: 2, paddingTop: 16, gap: 8, maxWidth: 760 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  text: { fontFamily: fonts.body, fontSize: 15 },
  small: { fontFamily: fonts.body, fontSize: 14 },
  invite: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' },
  inviteField: { flexGrow: 1, flexBasis: 240 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  expel: { borderWidth: 2, padding: 12, gap: 8, marginBottom: 8 },
});
