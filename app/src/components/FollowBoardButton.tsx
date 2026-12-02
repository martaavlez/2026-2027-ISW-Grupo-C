import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  followBoard,
  unfollowBoard,
  type BoardFollowResult,
  type BoardFollowState,
} from '../services/board-follows-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';

/**
 * HU-27 · Botón de seguir el tablero público de otra persona (PA-27-01). Cuando su dueño añada
 * música nueva, te llegará un aviso (PA-27-02).
 */
export function FollowBoardButton({
  boardId,
  boardName,
  following,
  token,
  onChange,
  onExpired,
}: {
  boardId: string;
  boardName: string;
  following: boolean;
  token: string;
  onChange: (state: BoardFollowState) => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(call: () => Promise<BoardFollowResult<BoardFollowState>>) {
    setBusy(true);
    setError(null);
    const result = await call();
    setBusy(false);
    if (result.ok) onChange(result.data);
    else if (result.needsLogin) onExpired();
    else setError(result.error);
  }

  return (
    <View style={styles.box}>
      {following ? (
        <Button
          label="✓ Siguiendo · Dejar de seguir"
          variant="secondary"
          loading={busy}
          accessibilityLabel={`Dejar de seguir el tablero ${boardName}`}
          onPress={() => run(() => unfollowBoard(boardId, token))}
        />
      ) : (
        <Button
          label="Seguir tablero"
          variant="dark"
          loading={busy}
          accessibilityLabel={`Seguir el tablero ${boardName}`}
          onPress={() => run(() => followBoard(boardId, token))}
        />
      )}
      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, alignItems: 'flex-start' },
  error: { fontFamily: fonts.body, fontSize: 14 },
});
