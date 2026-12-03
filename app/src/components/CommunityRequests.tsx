import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  answerCommunityRequest,
  getCommunityRequests,
  type AccessRequest,
} from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { Row, Thumb } from './SearchResultList';

/**
 * HU-54 · «Solicitudes de acceso», solo para sus administradores: aceptar (pasa a ser miembro) o
 * rechazar. Quien la pidió recibe un aviso en los dos casos (PA-54-01 y PA-54-02).
 */
export function CommunityRequests({
  communityId,
  token,
  onAnswered,
  onExpired,
}: {
  communityId: string;
  token: string;
  /** Tras responder, para que la comunidad actualice sus miembros. */
  onAnswered: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [items, setItems] = useState<AccessRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getCommunityRequests(token, communityId).then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [token, communityId, onExpired, version]);

  const answer = useCallback(
    async (requestId: string, accept: boolean) => {
      setBusy(requestId);
      setError(null);
      const result = await answerCommunityRequest(token, communityId, requestId, accept);
      setBusy(null);
      if (result.ok) {
        setVersion((value) => value + 1);
        onAnswered();
      } else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    },
    [token, communityId, onAnswered, onExpired],
  );

  if (items === null && !error) {
    return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;
  }
  return (
    <View style={[styles.box, { borderColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        SOLICITUDES DE ACCESO · {items?.length ?? 0}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      {items && items.length === 0 ? (
        <Text style={[styles.text, ink]}>No hay solicitudes pendientes.</Text>
      ) : null}
      {items?.map((item) => (
        <Row
          key={item.id}
          thumb={<Thumb url={item.photoUrl} label={item.username} round />}
          title={`@${item.username}`}
          href={`/usuario/${encodeURIComponent(item.username)}`}
          detail={item.expulsions > 0 ? `${item.name} · Ya le expulsaron una vez` : item.name}
          actions={
            <View style={styles.actions}>
              <Button
                label="Aceptar"
                variant="dark"
                loading={busy === item.id}
                disabled={busy !== null}
                accessibilityLabel={`Aceptar la solicitud de @${item.username}`}
                onPress={() => answer(item.id, true)}
              />
              <Button
                label="Rechazar"
                variant="secondary"
                disabled={busy !== null}
                accessibilityLabel={`Rechazar la solicitud de @${item.username}`}
                onPress={() => answer(item.id, false)}
              />
            </View>
          }
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: 2, paddingTop: 16, gap: 8, maxWidth: 760 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  text: { fontFamily: fonts.body, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 8 },
});
