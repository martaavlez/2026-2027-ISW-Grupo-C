import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MIN_SEARCH_LENGTH, useSearch } from '../features/search/useSearch';
import type { FieldErrors, ItemKind } from '../services/api';
import { createPost } from '../services/posts-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { Row, Thumb } from './SearchResultList';
import { TextField } from './TextField';

const BODY_MAX = 1000;
const RESULTS = 4;
type Picked = { kind: ItemKind; id: string; title: string };

/**
 * HU-33 · Publicar en la comunidad: un mensaje y, si quieres, una canción o un álbum del catálogo
 * (PA-33-01). Solo para sus miembros.
 */
export function PostComposer({
  communityId,
  token,
  onPublished,
  onExpired,
}: {
  communityId: string;
  token: string;
  onPublished: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [body, setBody] = useState('');
  const [picking, setPicking] = useState(false);
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  const search = useSearch(picking ? term : '');
  const results = search.status === 'ready' ? search.results : undefined;

  function choose(item: Picked) {
    setPicked(item);
    setPicking(false);
    setTerm('');
  }

  async function publish() {
    if (!body.trim() && !picked) {
      setErrors({ body: 'Escribe un mensaje o elige una canción o un álbum.' });
      return;
    }
    setSending(true);
    setErrors({});
    const result = await createPost(token, communityId, {
      body,
      item: picked ? { kind: picked.kind, id: picked.id } : undefined,
    });
    setSending(false);
    if (result.ok) {
      setBody('');
      setPicked(null);
      onPublished();
    } else if (result.needsLogin) onExpired();
    else setErrors(result.errors);
  }

  return (
    <View style={[styles.box, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
      <TextField
        label="Nueva publicación"
        value={body}
        onChangeText={setBody}
        placeholder="¿Qué estás escuchando?"
        maxLength={BODY_MAX}
        multiline
        numberOfLines={3}
        error={errors.body}
      />
      {picked ? (
        <View style={styles.picked}>
          <Text style={[styles.mono, ink]}>
            {picked.kind === 'song' ? 'CANCIÓN' : 'ÁLBUM'} · {picked.title}
          </Text>
          <Button
            label="Quitar"
            variant="secondary"
            accessibilityLabel={`Quitar ${picked.title} de la publicación`}
            onPress={() => setPicked(null)}
          />
        </View>
      ) : null}
      {picking ? (
        <View style={styles.search}>
          <TextField
            label="Buscar canción o álbum"
            value={term}
            onChangeText={setTerm}
            placeholder="Escribe al menos 2 letras"
            maxLength={100}
          />
          {term.trim().length >= MIN_SEARCH_LENGTH && results ? (
            <View>
              {results.songs.slice(0, RESULTS).map((song) => (
                <Row
                  key={`song-${song.id}`}
                  thumb={<Thumb url={song.coverUrl} label={song.title} />}
                  title={song.title}
                  detail="CANCIÓN"
                  actions={
                    <Button
                      label="Elegir"
                      variant="secondary"
                      accessibilityLabel={`Elegir ${song.title}`}
                      onPress={() => choose({ kind: 'song', id: song.id, title: song.title })}
                    />
                  }
                />
              ))}
              {results.albums.slice(0, RESULTS).map((album) => (
                <Row
                  key={`album-${album.id}`}
                  thumb={<Thumb url={album.coverUrl} label={album.title} />}
                  title={album.title}
                  detail="ÁLBUM"
                  actions={
                    <Button
                      label="Elegir"
                      variant="secondary"
                      accessibilityLabel={`Elegir ${album.title}`}
                      onPress={() => choose({ kind: 'album', id: album.id, title: album.title })}
                    />
                  }
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {errors.item || errors.form ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.accentText }]}>
          {errors.item ?? errors.form}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {!picked ? (
          <Button
            label={picking ? 'Cancelar búsqueda' : '+ Canción o álbum'}
            variant="secondary"
            onPress={() => setPicking(!picking)}
          />
        ) : null}
        <Button label="Publicar" variant="dark" loading={sending} onPress={publish} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, padding: 14, gap: 10 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  search: { gap: 6 },
  mono: { fontFamily: fonts.mono, fontSize: 12 },
  error: { fontFamily: fonts.body, fontSize: 14 },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' },
});
