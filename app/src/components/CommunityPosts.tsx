import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { relativeTime } from '../features/catalog/format';
import { useMore } from '../features/profile/useMore';
import type { ReportReason } from '../services/reports-api';
import {
  deletePost,
  getPosts,
  getPostReports,
  reportPost,
  resolvePostReport,
  type CommunityPost,
  type PostPage,
  type PostReport,
} from '../services/posts-api';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { MoreButton } from './MoreButton';
import { PostComposer } from './PostComposer';
import { CoverLink, Thumb } from './SearchResultList';
import { TextField } from './TextField';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'offensive', label: 'Ofensiva' },
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate', label: 'Contenido inapropiado' },
  { value: 'other', label: 'Otro motivo' },
];
const REASON_LABELS = Object.fromEntries(REASONS.map((r) => [r.value, r.label])) as Record<
  ReportReason,
  string
>;

/**
 * «Publicaciones» de la comunidad. Sus miembros publican (HU-33), cada uno elimina las suyas
 * (PA-33-02) y denuncia las de otros (HU-38). Sus administradores revisan las denuncias y quitan
 * las publicaciones que incumplen las normas (HU-39). En una privada solo las ven sus miembros.
 */
export function CommunityPosts({
  communityId,
  token,
  onExpired,
}: {
  communityId: string;
  token: string | undefined;
  onExpired: () => void;
}) {
  const colors = useColors();
  const [first, setFirst] = useState<PostPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    getPosts(communityId, token, 0).then((result) => {
      if (!active) return;
      if (result.ok) setFirst(result.data);
      else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [communityId, token, onExpired, version]);

  if (error) return <Text style={[styles.text, { color: colors.ink }]}>{error}</Text>;
  if (!first) return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;
  return (
    <View style={[styles.box, { borderColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        PUBLICACIONES · {first.total}
      </Text>
      {first.canModerate && token ? (
        <PostReports
          communityId={communityId}
          token={token}
          onResolved={reload}
          onExpired={onExpired}
        />
      ) : null}
      {first.canPost && token ? (
        <PostComposer
          communityId={communityId}
          token={token}
          onPublished={reload}
          onExpired={onExpired}
        />
      ) : null}
      {first.total === 0 ? (
        <Text style={[styles.text, { color: colors.ink }]}>
          Todavía no hay publicaciones.{first.canPost ? ' Sé el primero en compartir algo.' : ''}
        </Text>
      ) : (
        <PostList
          key={version}
          first={first}
          communityId={communityId}
          token={token}
          canModerate={first.canModerate}
          onChanged={reload}
          onExpired={onExpired}
        />
      )}
    </View>
  );
}

function PostList({
  first,
  communityId,
  token,
  canModerate,
  onChanged,
  onExpired,
}: {
  first: PostPage;
  communityId: string;
  token: string | undefined;
  canModerate: boolean;
  onChanged: () => void;
  onExpired: () => void;
}) {
  const loadFrom = useCallback(
    (offset: number) =>
      getPosts(communityId, token, offset).then((result) =>
        result.ok
          ? result
          : {
              ok: false as const,
              error: String(result.errors.form),
              needsLogin: result.needsLogin,
            },
      ),
    [communityId, token],
  );
  const more = useMore(first, loadFrom, onExpired);
  return (
    <View>
      {more.items.map((post) => (
        <PostItem
          key={post.id}
          post={post}
          communityId={communityId}
          token={token}
          canModerate={canModerate}
          onChanged={onChanged}
          onExpired={onExpired}
        />
      ))}
      <MoreButton
        label="VER MÁS"
        remaining={more.remaining}
        loading={more.loading}
        error={more.error}
        onPress={more.loadMore}
      />
    </View>
  );
}

function PostItem({
  post,
  communityId,
  token,
  canModerate,
  onChanged,
  onExpired,
}: {
  post: CommunityPost;
  communityId: string;
  token: string | undefined;
  canModerate: boolean;
  onChanged: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [panel, setPanel] = useState<'none' | 'delete' | 'report'>('none');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reported, setReported] = useState(post.reported);
  const at = `@${post.author.username}`;

  async function remove() {
    if (!token) return;
    setBusy(true);
    const result = await deletePost(token, communityId, post.id);
    setBusy(false);
    if (result.ok) onChanged();
    else if (result.needsLogin) onExpired();
    else setMessage(String(result.errors.form));
  }

  async function report() {
    if (!token) return;
    if (!reason) {
      setMessage('Elige el motivo de la denuncia.');
      return;
    }
    if (reason === 'other' && !comment.trim()) {
      setMessage('Cuéntanos el motivo en el comentario.');
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await reportPost(token, communityId, post.id, { reason, comment });
    setBusy(false);
    if (result.ok || result.errors.form?.toString().startsWith('Ya has denunciado')) {
      setReported(true);
      setPanel('none');
    } else if (result.needsLogin) onExpired();
    else setMessage(String(result.errors.form ?? result.errors.reason ?? result.errors.comment));
  }

  return (
    <View style={[styles.post, { borderTopColor: colors.ink }]}>
      <View style={styles.authorRow}>
        <CoverLink
          href={`/usuario/${encodeURIComponent(post.author.username)}`}
          label={post.author.username}
        >
          <Thumb url={post.author.photoUrl} label={post.author.username} round />
        </CoverLink>
        <View style={styles.flex}>
          <Link
            href={`/usuario/${encodeURIComponent(post.author.username)}`}
            style={[styles.author, ink]}
          >
            {at}
          </Link>
          <Text style={[styles.mono, ink]}>{relativeTime(post.createdAt).toUpperCase()}</Text>
        </View>
      </View>
      {post.body ? <Text style={[styles.text, ink]}>{post.body}</Text> : null}
      {post.item ? (
        <View style={[styles.item, { borderColor: colors.ink }]}>
          <CoverLink
            href={post.item.kind === 'song' ? `/cancion/${post.item.id}` : `/album/${post.item.id}`}
            label={post.item.title}
          >
            <Thumb url={post.item.coverUrl} label={post.item.title} />
          </CoverLink>
          <View style={styles.flex}>
            <Link
              href={
                post.item.kind === 'song' ? `/cancion/${post.item.id}` : `/album/${post.item.id}`
              }
              style={[styles.author, ink]}
            >
              {post.item.title}
            </Link>
            <Text style={[styles.mono, ink]}>
              {[
                post.item.kind === 'song' ? 'CANCIÓN' : 'ÁLBUM',
                ...post.item.artists.map((a) => a.name),
              ]
                .join(' · ')
                .toUpperCase()}
            </Text>
          </View>
        </View>
      ) : null}
      {token && panel === 'none' ? (
        <View style={styles.actions}>
          {post.isMine || canModerate ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Eliminar la publicación de ${at}`}
              onPress={() => setPanel('delete')}
            >
              <Text style={[styles.link, ink]}>Eliminar</Text>
            </Pressable>
          ) : null}
          {!post.isMine && !reported ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Denunciar la publicación de ${at}`}
              onPress={() => {
                setMessage(null);
                setPanel('report');
              }}
            >
              <Text style={[styles.link, ink]}>Denunciar</Text>
            </Pressable>
          ) : null}
          {!post.isMine && reported ? (
            <Text style={[styles.mono, ink]}>DENUNCIADA · EN REVISIÓN</Text>
          ) : null}
        </View>
      ) : null}
      {panel === 'delete' ? (
        <View style={[styles.panel, { borderColor: colors.ink }]}>
          <Text style={[styles.text, ink]}>
            {post.isMine
              ? '¿Eliminar tu publicación? Dejará de verse en la comunidad.'
              : `¿Eliminar la publicación de ${at}? Recibirá un aviso.`}
          </Text>
          <View style={styles.row}>
            <Button
              label="Cancelar"
              variant="secondary"
              disabled={busy}
              onPress={() => setPanel('none')}
            />
            <Button label="Sí, eliminar" loading={busy} onPress={remove} />
          </View>
        </View>
      ) : null}
      {panel === 'report' ? (
        <View style={[styles.panel, { borderColor: colors.ink }]}>
          <Text style={[styles.mono, ink]}>MOTIVO DE LA DENUNCIA</Text>
          <View accessibilityRole="radiogroup" style={styles.row}>
            {REASONS.map((option) => {
              const selected = reason === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: selected }}
                  onPress={() => setReason(option.value)}
                  style={[
                    styles.chip,
                    { borderColor: colors.ink },
                    selected ? { backgroundColor: colors.ink } : null,
                  ]}
                >
                  <Text style={[styles.mono, { color: selected ? colors.background : colors.ink }]}>
                    {option.label.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label={reason === 'other' ? 'Comentario' : 'Comentario (opcional)'}
            value={comment}
            onChangeText={setComment}
            maxLength={300}
          />
          <View style={styles.row}>
            <Button
              label="Cancelar"
              variant="secondary"
              disabled={busy}
              onPress={() => setPanel('none')}
            />
            <Button label="Enviar denuncia" loading={busy} onPress={report} />
          </View>
        </View>
      ) : null}
      {message ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** HU-39 · «Denuncias pendientes», solo para sus administradores. */
function PostReports({
  communityId,
  token,
  onResolved,
  onExpired,
}: {
  communityId: string;
  token: string;
  onResolved: () => void;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [items, setItems] = useState<PostReport[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getPostReports(token, communityId).then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else if (result.needsLogin) onExpired();
    });
    return () => {
      active = false;
    };
  }, [token, communityId, onExpired, version]);

  async function resolve(reportId: string, accept: boolean) {
    setBusy(reportId);
    setError(null);
    const result = await resolvePostReport(token, communityId, reportId, accept);
    setBusy(null);
    if (result.ok) {
      setVersion((value) => value + 1);
      onResolved();
    } else if (result.needsLogin) onExpired();
    else setError(String(result.errors.form));
  }

  if (items.length === 0) return null;
  return (
    <View style={[styles.reports, { borderColor: colors.accent }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        DENUNCIAS PENDIENTES · {items.length}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
          {error}
        </Text>
      ) : null}
      {items.map((item) => (
        <View key={item.id} style={[styles.report, { borderTopColor: colors.ink }]}>
          <Text style={[styles.text, ink]}>
            «{item.body ?? item.itemTitle ?? ''}» · de @{item.author}
          </Text>
          <Text style={[styles.mono, ink]}>
            {`MOTIVO: ${REASON_LABELS[item.reason]}${item.comment ? ` · ${item.comment}` : ''} · DENUNCIADA POR @${item.reporter}`.toUpperCase()}
          </Text>
          <View style={styles.row}>
            <Button
              label="Eliminar publicación"
              loading={busy === item.id}
              disabled={busy !== null}
              accessibilityLabel={`Eliminar la publicación denunciada de @${item.author}`}
              onPress={() => resolve(item.id, true)}
            />
            <Button
              label="Rechazar denuncia"
              variant="secondary"
              disabled={busy !== null}
              accessibilityLabel={`Rechazar la denuncia contra @${item.author}`}
              onPress={() => resolve(item.id, false)}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: 2, paddingTop: 16, gap: 12, maxWidth: 760 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
  post: { borderTopWidth: 1, paddingVertical: 12, gap: 8 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1, gap: 2 },
  author: { fontFamily: fonts.bodyExtraBold, fontSize: 15 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 8 },
  actions: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  link: { fontFamily: fonts.mono, fontSize: 12, textDecorationLine: 'underline' },
  panel: { borderWidth: 2, padding: 12, gap: 8 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderWidth: 1, paddingVertical: 5, paddingHorizontal: 8 },
  reports: { borderWidth: 2, padding: 12, gap: 8 },
  report: { borderTopWidth: 1, paddingTop: 8, gap: 6 },
});
