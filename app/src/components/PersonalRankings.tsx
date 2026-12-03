import { Link, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { AlbumSong, FieldErrors, Privacy } from '../services/api';
import {
  deleteRanking,
  getAlbumRankings,
  saveRanking,
  type AlbumRankings,
  type PersonalRanking,
} from '../services/rankings-api';
import { clearSession, getSession } from '../services/session';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { BOARD_PRIVACY_LABELS, PrivacyPicker } from './PrivacyPicker';
import { UserPhoto } from './UserPhoto';

const position = (index: number) => String(index + 1).padStart(2, '0');

/**
 * HU-44 · «Rankings personales» en la ficha del álbum: tu top de sus canciones (crearlo, cambiar
 * el orden, quitar canciones o eliminarlo) y los de los demás que puedes ver (RN-08).
 */
export function PersonalRankings({
  albumId,
  songs,
  defaultPrivacy,
}: {
  albumId: string;
  songs: AlbumSong[];
  defaultPrivacy: Privacy;
}) {
  const colors = useColors();
  const router = useRouter();
  const token = getSession()?.token;
  const [data, setData] = useState<AlbumRankings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const ink = { color: colors.ink };

  const onExpired = useCallback(() => {
    clearSession();
    router.replace({ pathname: '/acceso', params: { aviso: 'caducada' } });
  }, [router]);

  useEffect(() => {
    let active = true;
    getAlbumRankings(albumId, token).then((result) => {
      if (!active) return;
      if (result.ok) setData(result.data);
      else if (result.needsLogin) onExpired();
      else setLoadError(result.errors.form ?? 'No se han podido cargar los rankings.');
    });
    return () => {
      active = false;
    };
  }, [albumId, token, onExpired]);

  async function remove() {
    if (!token) return;
    setRemoving(true);
    setRemoveError(null);
    const result = await deleteRanking(token, albumId);
    setRemoving(false);
    if (result.ok) {
      setConfirming(false);
      setData((current) => current && { ...current, mine: null });
    } else if (result.needsLogin) onExpired();
    else setRemoveError(result.errors.form ?? 'No se ha podido eliminar.');
  }

  if (loadError) {
    return (
      <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
        {loadError}
      </Text>
    );
  }
  if (!data) return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;

  const count = data.items.length + (data.mine ? 1 : 0);
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        RANKINGS PERSONALES · {count}
      </Text>
      {!data.canCreate ? (
        <Text style={[styles.text, ink]}>
          Este álbum tiene menos de {data.minSongs} canciones, así que no admite rankings.
        </Text>
      ) : null}
      {data.canCreate && !token ? (
        <Link href="/acceso" style={[styles.link, ink, { borderBottomColor: colors.accent }]}>
          INICIA SESIÓN PARA CREAR TU RANKING →
        </Link>
      ) : null}
      {data.canCreate && token && editing ? (
        <RankingEditor
          token={token}
          albumId={albumId}
          songs={songs}
          minSongs={data.minSongs}
          mine={data.mine}
          defaultPrivacy={defaultPrivacy}
          onExpired={onExpired}
          onCancel={() => setEditing(false)}
          onSaved={(ranking) => {
            setEditing(false);
            setData((current) => current && { ...current, mine: ranking });
          }}
        />
      ) : null}
      {data.canCreate && token && !editing && data.mine ? (
        <View style={[styles.card, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
          <Text style={[styles.mono, ink]}>
            TU RANKING · {BOARD_PRIVACY_LABELS[data.mine.privacy]}
          </Text>
          <RankingSongs ranking={data.mine} />
          {confirming ? (
            <View style={styles.actions}>
              <Text style={[styles.text, ink]}>¿Eliminar tu ranking de este álbum?</Text>
              <Button label="Sí, eliminar" onPress={remove} loading={removing} />
              <Button label="No" variant="secondary" onPress={() => setConfirming(false)} />
            </View>
          ) : (
            <View style={styles.actions}>
              <Button label="Editar" variant="secondary" onPress={() => setEditing(true)} />
              <Button
                label="Eliminar"
                variant="secondary"
                accessibilityLabel="Eliminar mi ranking"
                onPress={() => setConfirming(true)}
              />
            </View>
          )}
          {removeError ? (
            <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
              {removeError}
            </Text>
          ) : null}
        </View>
      ) : null}
      {data.canCreate && token && !editing && !data.mine ? (
        <View style={styles.start}>
          <Button label="Crear mi ranking" variant="dark" onPress={() => setEditing(true)} />
        </View>
      ) : null}
      {data.items.map((ranking) => (
        <View key={ranking.id} style={[styles.other, { borderTopColor: colors.ink }]}>
          <View style={styles.author}>
            <UserPhoto url={ranking.photoUrl} name={ranking.name} size={36} />
            <Link href={`/usuario/${ranking.username}`} style={[styles.username, ink]}>
              @{ranking.username}
            </Link>
          </View>
          <RankingSongs ranking={ranking} />
        </View>
      ))}
      {count === 0 && data.canCreate ? (
        <Text style={[styles.text, ink]}>
          Nadie ha compartido todavía su ranking de este álbum.
        </Text>
      ) : null}
    </View>
  );
}

function RankingSongs({ ranking }: { ranking: Pick<PersonalRanking, 'songs'> }) {
  const colors = useColors();
  return (
    <View style={styles.songs}>
      {ranking.songs.map((song, index) => (
        <View key={song.id} style={styles.songRow}>
          <Text style={[styles.mono, { color: colors.accentText }]}>{position(index)}</Text>
          <Text style={[styles.songTitle, { color: colors.ink }]}>{song.title}</Text>
        </View>
      ))}
    </View>
  );
}

/** Elegir canciones, ordenarlas y guardar (PA-44-01 a 04 y 07). */
function RankingEditor({
  token,
  albumId,
  songs,
  minSongs,
  mine,
  defaultPrivacy,
  onExpired,
  onCancel,
  onSaved,
}: {
  token: string;
  albumId: string;
  songs: AlbumSong[];
  minSongs: number;
  mine: PersonalRanking | null;
  defaultPrivacy: Privacy;
  onExpired: () => void;
  onCancel: () => void;
  onSaved: (ranking: PersonalRanking) => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const titles = new Map(songs.map((song) => [song.id, song.title]));
  const [chosen, setChosen] = useState<string[]>(
    mine ? mine.songs.map((song) => song.id).filter((id) => titles.has(id)) : [],
  );
  const [privacy, setPrivacy] = useState<Privacy>(mine?.privacy ?? defaultPrivacy);
  const [privacyChanged, setPrivacyChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const left = songs.filter((song) => !chosen.includes(song.id));

  function move(index: number, by: -1 | 1) {
    setChosen((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  }

  async function save() {
    // PA-44-03: se avisa sin llamar a la API; la API lo comprueba igualmente.
    if (chosen.length < minSongs) {
      setErrors({ songIds: `Elige al menos ${minSongs} canciones para tu ranking.` });
      return;
    }
    setSaving(true);
    setErrors({});
    // RN-09: si no cambia la privacidad, la API usa la de su configuración (o la que ya tenía).
    const result = await saveRanking(token, albumId, {
      songIds: chosen,
      ...(privacyChanged ? { privacy } : {}),
    });
    setSaving(false);
    if (result.ok) onSaved(result.data.ranking);
    else if (result.needsLogin) onExpired();
    else setErrors(result.errors);
  }

  const error = errors.songIds ?? errors.privacy ?? errors.form;
  return (
    <View style={[styles.card, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
      <Text style={[styles.mono, ink]}>
        TU TOP · {chosen.length} {chosen.length === 1 ? 'CANCIÓN' : 'CANCIONES'} (MÍNIMO {minSongs})
      </Text>
      {chosen.length === 0 ? (
        <Text style={[styles.text, ink]}>Añade canciones de la lista y ordénalas a tu gusto.</Text>
      ) : null}
      {chosen.map((id, index) => {
        const title = titles.get(id) ?? '';
        return (
          <View key={id} style={[styles.editRow, { borderTopColor: colors.ink }]}>
            <Text style={[styles.mono, { color: colors.accentText }]}>{position(index)}</Text>
            <Text style={[styles.songTitle, ink, styles.grow]}>{title}</Text>
            <SmallButton
              label="↑"
              accessibilityLabel={`Subir ${title}`}
              disabled={index === 0}
              onPress={() => move(index, -1)}
            />
            <SmallButton
              label="↓"
              accessibilityLabel={`Bajar ${title}`}
              disabled={index === chosen.length - 1}
              onPress={() => move(index, 1)}
            />
            <SmallButton
              label="✕"
              accessibilityLabel={`Quitar ${title}`}
              onPress={() => setChosen((current) => current.filter((value) => value !== id))}
            />
          </View>
        );
      })}
      <Text style={[styles.mono, ink, styles.subheading]}>AÑADIR CANCIONES</Text>
      {left.length === 0 ? (
        <Text style={[styles.text, ink]}>Ya están todas las canciones del álbum.</Text>
      ) : (
        <View style={styles.chips}>
          {left.map((song) => (
            <Pressable
              key={song.id}
              accessibilityRole="button"
              accessibilityLabel={`Añadir ${song.title}`}
              onPress={() => setChosen((current) => [...current, song.id])}
              style={[styles.chip, { borderColor: colors.ink }]}
            >
              <Text style={[styles.chipText, ink]}>+ {song.title}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <PrivacyPicker
        label="Privacidad del ranking"
        value={privacy}
        fill
        onChange={(value) => {
          setPrivacy(value);
          setPrivacyChanged(true);
        }}
      />
      {error ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label="Guardar ranking" onPress={save} loading={saving} />
        <Button label="Cancelar" variant="secondary" onPress={onCancel} />
      </View>
    </View>
  );
}

function SmallButton({
  label,
  accessibilityLabel,
  disabled = false,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.small, { borderColor: colors.ink, opacity: disabled ? 0.3 : 1 }]}
    >
      <Text style={[styles.smallText, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 14, marginTop: 8 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  link: {
    fontFamily: fonts.mono,
    fontSize: 13,
    borderBottomWidth: 2,
    paddingBottom: 3,
    alignSelf: 'flex-start',
  },
  card: { borderWidth: 2, padding: 14, gap: 10 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
  subheading: { marginTop: 6 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  songs: { gap: 4 },
  songRow: { flexDirection: 'row', gap: 12, alignItems: 'baseline' },
  songTitle: { fontFamily: fonts.body, fontSize: 15 },
  other: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  username: { fontFamily: fonts.bodyExtraBold, fontSize: 15 },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  grow: { flex: 1 },
  small: { borderWidth: 1, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontFamily: fonts.bodyExtraBold, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontFamily: fonts.body, fontSize: 14 },
});
