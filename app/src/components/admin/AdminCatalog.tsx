import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { KIND_LABELS, shortDate } from '../../features/admin/labels';
import { albumTypeLabel } from '../../features/catalog/format';
import {
  getExclusions,
  getItemImpact,
  removeCatalogItem,
  updateCatalogItem,
  type CatalogKind,
  type Exclusion,
  type ItemImpact,
} from '../../services/admin-api';
import { getAlbum, getArtist, getSong, search, type FieldErrors } from '../../services/api';
import { fonts, useColors } from '../../theme';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { AdminCard, AdminHeader, adminText, Message, StatusBadge } from './AdminParts';
import { Thumb } from '../SearchResultList';

type Props = { token: string; onExpired: () => void; onChanged: () => void };
type Found = { kind: CatalogKind; id: string; title: string; detail: string; cover: string | null };
type Field = { key: string; label: string; numeric?: boolean; multiline?: boolean };

const FIELDS: Record<CatalogKind, Field[]> = {
  album: [
    { key: 'title', label: 'Título' },
    { key: 'type', label: 'Tipo' },
    { key: 'releaseYear', label: 'Año', numeric: true },
    { key: 'genre', label: 'Género' },
  ],
  song: [
    { key: 'title', label: 'Título' },
    { key: 'trackNumber', label: 'Número de pista', numeric: true },
    { key: 'durationSeconds', label: 'Duración (segundos)', numeric: true },
    { key: 'genre', label: 'Género' },
  ],
  artist: [
    { key: 'name', label: 'Nombre' },
    { key: 'genre', label: 'Género' },
    { key: 'description', label: 'Descripción', multiline: true },
  ],
};

const PAGE: Record<CatalogKind, string> = { album: 'album', song: 'cancion', artist: 'artista' };
const MUSICBRAINZ: Record<CatalogKind, string> = {
  album: 'release-group',
  song: 'recording',
  artist: 'artist',
};

/** Los datos de la ficha, como texto para el formulario. */
async function loadValues(kind: CatalogKind, id: string): Promise<Record<string, string> | null> {
  const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
  if (kind === 'album') {
    const result = await getAlbum(id);
    if (!result.ok) return null;
    const { title, type, releaseYear, genre } = result.data;
    return { title, type, releaseYear: text(releaseYear), genre: text(genre) };
  }
  if (kind === 'song') {
    const result = await getSong(id);
    if (!result.ok) return null;
    const { title, trackNumber, durationSeconds, genre } = result.data;
    return {
      title,
      trackNumber: text(trackNumber),
      durationSeconds: text(durationSeconds),
      genre: text(genre),
    };
  }
  const result = await getArtist(id);
  if (!result.ok) return null;
  const { name, genre, description } = result.data;
  return { name, genre: text(genre), description: text(description) };
}

/**
 * HU-40 y HU-57 · Catálogo: buscar un álbum, una canción o un artista, corregir sus datos
 * (PA-40-01) o eliminarlo después de ver qué se pierde (PA-57-01). Lo eliminado queda excluido de
 * las importaciones (PA-57-02) y se lista abajo.
 */
export function AdminCatalog({ token, onExpired, onChanged }: Props) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Found | null>(null);
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [impact, setImpact] = useState<ItemImpact | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [exclusions, setExclusions] = useState<Exclusion[] | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getExclusions(token).then((result) => {
      if (!active) return;
      if (result.ok) setExclusions(result.data.items);
      else if (result.needsLogin) onExpired();
    });
    return () => {
      active = false;
    };
  }, [token, onExpired, version]);

  async function find() {
    if (term.trim().length < 2) {
      setErrors({ form: 'Escribe al menos 2 letras para buscar.' });
      return;
    }
    setSearching(true);
    setErrors({});
    const result = await search(term.trim(), token);
    setSearching(false);
    if (!result.ok) {
      setErrors({ form: result.error });
      return;
    }
    const names = (artists: { name: string }[]) => artists.map((artist) => artist.name).join(', ');
    setFound([
      ...result.data.albums.map((a) => ({
        kind: 'album' as const,
        id: a.id,
        title: a.title,
        detail: names(a.artists),
        cover: a.coverUrl,
      })),
      ...result.data.songs.map((s) => ({
        kind: 'song' as const,
        id: s.id,
        title: s.title,
        detail: `${names(s.artists)} · ${s.albumTitle}`,
        cover: s.coverUrl,
      })),
      ...result.data.artists.map((a) => ({
        kind: 'artist' as const,
        id: a.id,
        title: a.name,
        detail: a.genre ?? '',
        cover: a.imageUrl,
      })),
    ]);
  }

  async function open(item: Found) {
    setSelected(item);
    setValues(null);
    setImpact(null);
    setConfirming(false);
    setErrors({});
    setDone(null);
    const [loaded, counted] = await Promise.all([
      loadValues(item.kind, item.id),
      getItemImpact(token, item.kind, item.id),
    ]);
    if (counted.ok) setImpact(counted.data);
    else if (counted.needsLogin) onExpired();
    setValues(loaded ?? null);
    if (!loaded) setErrors({ form: 'Este elemento ya no está en el catálogo.' });
  }

  async function save() {
    if (!selected || !values) return;
    setBusy(true);
    setErrors({});
    const body = Object.fromEntries(
      FIELDS[selected.kind].map(({ key, numeric }) => {
        const value = values[key]?.trim() ?? '';
        return [key, numeric ? (value === '' ? null : Number(value)) : value];
      }),
    );
    const result = await updateCatalogItem(token, selected.kind, selected.id, body);
    setBusy(false);
    if (result.ok) setDone('Cambios guardados. La ficha ya muestra los datos corregidos.');
    else if (result.needsLogin) onExpired();
    else setErrors(result.errors);
  }

  async function remove() {
    if (!selected) return;
    setBusy(true);
    const result = await removeCatalogItem(token, selected.kind, selected.id);
    setBusy(false);
    if (result.ok) {
      setDone(`«${selected.title}» eliminado del catálogo. No se volverá a importar.`);
      setFound((list) => list?.filter((item) => item !== selected) ?? null);
      setSelected(null);
      onChanged();
      setVersion((value) => value + 1);
    } else if (result.needsLogin) onExpired();
    else setErrors(result.errors);
  }

  return (
    <View style={styles.wrapper}>
      <AdminHeader
        title="CATÁLOGO"
        help="Busca un álbum, una canción o un artista para corregir sus datos o eliminarlo. Antes de eliminar verás todo lo que se borra con él; lo eliminado no vuelve en las importaciones."
      />
      <View style={styles.filters}>
        <View style={styles.search}>
          <TextField
            label="Buscar en el catálogo"
            value={term}
            onChangeText={setTerm}
            onSubmitEditing={find}
            placeholder="Título o artista"
            returnKeyType="search"
          />
        </View>
        <Button label="Buscar" variant="dark" onPress={find} loading={searching} />
      </View>
      {done ? <Message text={done} alert /> : null}
      {errors.form && !selected ? <Message text={String(errors.form)} alert /> : null}
      {found?.length === 0 ? <Message text="No hay resultados en el catálogo." /> : null}
      {found && found.length > 0 ? (
        <View style={styles.results}>
          {found.map((item) => (
            <Pressable
              key={`${item.kind}-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${KIND_LABELS[item.kind]} ${item.title}`}
              onPress={() => open(item)}
              style={[
                styles.result,
                { borderColor: colors.ink },
                selected === item ? { backgroundColor: colors.folderOpen } : null,
              ]}
            >
              <Thumb url={item.cover} label={item.title} round={item.kind === 'artist'} />
              <View style={styles.flex}>
                <Text style={[adminText.strong, ink]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[adminText.mono, ink]} numberOfLines={1}>
                  {KIND_LABELS[item.kind].toUpperCase()}
                  {item.detail ? ` · ${item.detail}` : ''}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {selected ? (
        <AdminCard highlight>
          <View style={adminText.row}>
            <StatusBadge label={KIND_LABELS[selected.kind].toUpperCase()} tone="neutral" />
            <Text style={[adminText.strong, ink]}>{selected.title}</Text>
            <Link
              href={`/${PAGE[selected.kind]}/${selected.id}`}
              style={[adminText.mono, styles.link, ink]}
            >
              VER FICHA →
            </Link>
          </View>
          {values === null && !errors.form ? (
            <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
          ) : null}
          {values
            ? FIELDS[selected.kind].map((field) =>
                field.key === 'type' ? (
                  <View key="type" accessibilityRole="radiogroup" style={styles.types}>
                    <Text style={[adminText.mono, ink]}>TIPO</Text>
                    <View style={adminText.row}>
                      {(['album', 'ep', 'single'] as const).map((type) => {
                        const chosen = values.type === type;
                        return (
                          <Pressable
                            key={type}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: chosen }}
                            onPress={() => setValues({ ...values, type })}
                            style={[
                              styles.type,
                              { borderColor: colors.ink },
                              chosen ? { backgroundColor: colors.ink } : null,
                            ]}
                          >
                            <Text
                              style={[
                                adminText.mono,
                                { color: chosen ? colors.background : colors.ink },
                              ]}
                            >
                              {albumTypeLabel(type).toUpperCase()}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : (
                  <TextField
                    key={field.key}
                    label={field.label}
                    value={values[field.key] ?? ''}
                    onChangeText={(text) => setValues({ ...values, [field.key]: text })}
                    keyboardType={field.numeric ? 'number-pad' : 'default'}
                    multiline={field.multiline}
                    error={errors[field.key] ? String(errors[field.key]) : undefined}
                  />
                ),
              )
            : null}
          {errors.form ? <Message text={String(errors.form)} alert /> : null}
          {confirming && impact ? (
            <View style={[styles.danger, { borderColor: colors.accent }]}>
              <Text style={[adminText.strong, ink]}>¿Eliminar «{impact.name}» del catálogo?</Text>
              <Text style={[adminText.body, ink]}>
                Se borrará para siempre
                {selected.kind === 'album' ? ` con sus ${impact.songs} canciones` : ''}, junto con{' '}
                {impact.reviews} reseñas, {impact.favorites} favoritos y {impact.boardItems}{' '}
                entradas de tableros. No se volverá a importar.
              </Text>
              <View style={adminText.actions}>
                <Button label="Sí, eliminar" onPress={remove} loading={busy} />
                <Button label="Cancelar" variant="secondary" onPress={() => setConfirming(false)} />
              </View>
            </View>
          ) : values ? (
            <View style={adminText.actions}>
              <Button label="Guardar cambios" variant="dark" onPress={save} loading={busy} />
              <Button
                label="Eliminar del catálogo"
                variant="secondary"
                onPress={() => setConfirming(true)}
                disabled={!impact}
              />
              <Button label="Cerrar" variant="secondary" onPress={() => setSelected(null)} />
            </View>
          ) : null}
        </AdminCard>
      ) : null}

      <Text style={[styles.subheading, { color: colors.accentText }]}>
        EXCLUIDOS DE LAS IMPORTACIONES · {exclusions?.length ?? 0}
      </Text>
      {exclusions?.length === 0 ? <Message text="Todavía no se ha eliminado nada." /> : null}
      {exclusions?.map((item) => (
        <View
          key={`${item.kind}-${item.externalId}`}
          style={[styles.exclusion, { borderTopColor: colors.ink }]}
        >
          <StatusBadge label={KIND_LABELS[item.kind].toUpperCase()} tone="neutral" />
          <Link
            href={`https://musicbrainz.org/${MUSICBRAINZ[item.kind]}/${item.externalId}`}
            style={[adminText.mono, styles.link, ink, styles.flex]}
          >
            {item.externalId}
          </Link>
          <Text style={[adminText.mono, ink]}>
            {shortDate(item.excludedAt).toUpperCase()}
            {item.admin ? ` · @${item.admin}` : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 },
  search: { flexGrow: 1, flexBasis: 260, maxWidth: 480 },
  results: { gap: 8 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    padding: 8,
  },
  flex: { flex: 1, gap: 2 },
  link: { textDecorationLine: 'underline' },
  danger: { borderWidth: 2, padding: 12, gap: 8 },
  types: { gap: 6 },
  type: { borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 8 },
  subheading: { fontFamily: fonts.mono, fontSize: 13, marginTop: 12 },
  exclusion: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    paddingTop: 8,
  },
});
