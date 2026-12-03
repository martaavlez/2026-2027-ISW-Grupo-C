import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ACCESS_LABELS } from '../features/communities/format';
import {
  answerCommunityInvitation,
  getMyCommunityInvitations,
  type CommunityInvitation,
} from '../services/communities-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { Row, Section, Thumb } from './SearchResultList';

/** HU-31 · PA-31-01: las invitaciones que has recibido, para aceptarlas o rechazarlas. */
export function CommunityInvitations({
  token,
  onAnswered,
}: {
  token: string;
  /** Tras aceptar, para que «Tus comunidades» la muestre. */
  onAnswered: () => void;
}) {
  const colors = useColors();
  const [items, setItems] = useState<CommunityInvitation[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getMyCommunityInvitations(token).then((result) => {
      if (active && result.ok) setItems(result.data.items);
    });
    return () => {
      active = false;
    };
  }, [token, version]);

  const answer = useCallback(
    async (id: string, accept: boolean) => {
      setBusy(id);
      setError(null);
      const result = await answerCommunityInvitation(token, id, accept);
      setBusy(null);
      if (result.ok) {
        setVersion((value) => value + 1);
        onAnswered();
      } else setError(String(result.errors.form));
    },
    [token, onAnswered],
  );

  if (items.length === 0) return null;
  return (
    <View style={styles.box}>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      <Section title="INVITACIONES" count={items.length}>
        {items.map((item) => (
          <Row
            key={item.id}
            thumb={<Thumb url={item.imageUrl} label={item.name} />}
            title={item.name}
            href={`/comunidad/${item.communityId}`}
            detail={`Comunidad ${ACCESS_LABELS[item.access].toLowerCase()} · te han invitado`}
            actions={
              <View style={styles.actions}>
                <Button
                  label="Aceptar"
                  variant="dark"
                  loading={busy === item.id}
                  disabled={busy !== null}
                  accessibilityLabel={`Aceptar la invitación a ${item.name}`}
                  onPress={() => answer(item.id, true)}
                />
                <Button
                  label="Rechazar"
                  variant="secondary"
                  disabled={busy !== null}
                  accessibilityLabel={`Rechazar la invitación a ${item.name}`}
                  onPress={() => answer(item.id, false)}
                />
              </View>
            }
          />
        ))}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  text: { fontFamily: fonts.body, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 8 },
});
