import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { formatCount } from '../features/catalog/format';
import { useMore } from '../features/profile/useMore';
import type { Page } from '../services/api';
import { getFollowedBoards, type FollowedBoard } from '../services/board-follows-api';
import { fonts, useColors } from '../theme';
import { MoreButton } from './MoreButton';
import { Row, Section, Thumb } from './SearchResultList';

const detailOf = (board: FollowedBoard) =>
  `@${board.username} · ${formatCount(board.itemsCount)} ${board.itemsCount === 1 ? 'elemento' : 'elementos'}`;

/**
 * HU-27 · «Tableros que sigo», en la carpeta Tableros de tu perfil (PA-27-01). Solo salen los que
 * todavía puedes ver: si un tablero deja de ser público, desaparece de la lista (RN-15).
 */
export function FollowedBoards({ token, onExpired }: { token: string; onExpired: () => void }) {
  const colors = useColors();
  const [first, setFirst] = useState<Page<FollowedBoard> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getFollowedBoards(token, 0).then((result) => {
      if (!active) return;
      if (result.ok) setFirst(result.data);
      else if (result.needsLogin) onExpired();
      else setError(result.error);
    });
    return () => {
      active = false;
    };
  }, [token, onExpired]);

  if (error) {
    return (
      <Text accessibilityRole="alert" style={[styles.message, { color: colors.accentText }]}>
        {error}
      </Text>
    );
  }
  if (!first) return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;
  if (first.total === 0) {
    return (
      <Text style={[styles.message, { color: colors.ink }]}>
        Todavía no sigues ningún tablero. Cuando sigas uno público, aparecerá aquí.
      </Text>
    );
  }
  return <Followed first={first} token={token} onExpired={onExpired} />;
}

function Followed({
  first,
  token,
  onExpired,
}: {
  first: Page<FollowedBoard>;
  token: string;
  onExpired: () => void;
}) {
  const loadFrom = useCallback((offset: number) => getFollowedBoards(token, offset), [token]);
  const more = useMore(first, loadFrom, onExpired);
  return (
    <Section
      title="TABLEROS QUE SIGO"
      count={first.total}
      footer={
        <MoreButton
          label="VER MÁS"
          remaining={more.remaining}
          loading={more.loading}
          error={more.error}
          onPress={more.loadMore}
        />
      }
    >
      {more.items.map((board) => (
        <Row
          key={board.id}
          thumb={<Thumb url={board.coverUrl} label={board.name} />}
          title={board.name}
          href={`/tablero/${board.id}`}
          detail={detailOf(board)}
        />
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  message: { fontFamily: fonts.body, fontSize: 16 },
});
