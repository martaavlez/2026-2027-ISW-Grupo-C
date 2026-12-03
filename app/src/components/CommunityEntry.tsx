import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  answerCommunityInvitation,
  joinCommunity,
  requestCommunityAccess,
  type Community,
  type CommunityResult,
} from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';

/**
 * Para quien todavía no es miembro (RN-17): «Unirme» en una comunidad pública (HU-30) o
 * «Solicitar acceso» en una privada (HU-52). Si ya la ha pedido, se le dice; si le han expulsado
 * dos veces, ya no puede volver a pedirla. Con una invitación, la acepta o la rechaza (HU-31).
 */
export function CommunityEntry({
  community,
  token,
  onChanged,
  onExpired,
}: {
  community: Community;
  token: string | undefined;
  /** Tras unirse o solicitar, para volver a cargar la comunidad. */
  onChanged: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <Link
        href="/acceso"
        style={[styles.link, { color: colors.ink, borderBottomColor: colors.accent }]}
      >
        INICIA SESIÓN PARA UNIRTE →
      </Link>
    );
  }

  async function run(call: () => Promise<CommunityResult<unknown>>) {
    setBusy(true);
    setError(null);
    const result = await call();
    setBusy(false);
    if (result.ok) onChanged();
    else if (result.needsLogin) onExpired();
    else setError(String(result.errors.form));
  }

  const entry = community.entry ?? null;
  const invitationId = community.invitationId;
  return (
    <View style={styles.box}>
      {entry === 'invited' && invitationId ? (
        <>
          <Text style={[styles.help, ink]}>Te han invitado a esta comunidad.</Text>
          <View style={styles.row}>
            <Button
              label="Aceptar invitación"
              variant="dark"
              loading={busy}
              onPress={() => run(() => answerCommunityInvitation(token, invitationId, true))}
            />
            <Button
              label="Rechazar"
              variant="secondary"
              disabled={busy}
              accessibilityLabel="Rechazar la invitación"
              onPress={() => run(() => answerCommunityInvitation(token, invitationId, false))}
            />
          </View>
        </>
      ) : null}
      {entry === 'join' ? (
        <Button
          label="Unirme"
          variant="dark"
          loading={busy}
          onPress={() => run(() => joinCommunity(token, community.id))}
        />
      ) : null}
      {entry === 'request' ? (
        <>
          <Button
            label="Solicitar acceso"
            variant="dark"
            loading={busy}
            onPress={() => run(() => requestCommunityAccess(token, community.id))}
          />
          <Text style={[styles.help, ink]}>
            Tus administradores recibirán la solicitud y te avisarán cuando la respondan.
          </Text>
        </>
      ) : null}
      {entry === 'pending' ? (
        <Text style={[styles.status, ink, { borderColor: colors.ink }]}>
          SOLICITUD ENVIADA · ESPERANDO RESPUESTA
        </Text>
      ) : null}
      {entry === 'banned' ? (
        <Text style={[styles.help, ink]}>
          Te han expulsado de esta comunidad dos veces: ya no puedes volver a solicitar el acceso.
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={[styles.help, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, alignItems: 'flex-start', marginTop: 4 },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  help: { fontFamily: fonts.body, fontSize: 15, maxWidth: 520 },
  status: {
    fontFamily: fonts.mono,
    fontSize: 12,
    borderWidth: 2,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  link: {
    fontFamily: fonts.mono,
    fontSize: 13,
    borderBottomWidth: 2,
    paddingBottom: 3,
    marginTop: 4,
  },
});
