// Página de una comunidad: imagen, nombre, acceso, miembros, descripción y normas (RI-13).
// Tras crearla (HU-14) se llega aquí, y quien la creó aparece como su administrador principal.
// Sus administradores pueden editarla (HU-29) y eliminarla después de confirmarlo (HU-51); el
// resto de miembros no tiene esas opciones (PA-29-02).
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { CommunityEditor } from '../../components/CommunityEditor';
import { ItemStatus, useIsDesktop } from '../../components/ItemPage';
import { TopBar } from '../../components/TopBar';
import { ACCESS_LABELS, members, ROLE_LABELS } from '../../features/communities/format';
import { imageUri } from '../../services/api-url';
import { deleteCommunity, getCommunity, type Community } from '../../services/communities-api';
import { clearSession, getSession } from '../../services/session';
import { fonts, spacing, useColors } from '../../theme';

type State =
  | { status: 'loading' }
  | { status: 'error'; error: string; notFound: boolean }
  | { status: 'ready'; community: Community };

export default function CommunityScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = String(rawId);
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const session = getSession();
  const token = session?.token;
  const ink = { color: colors.ink };
  const [state, setState] = useState<State>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [panel, setPanel] = useState<'none' | 'edit' | 'delete'>('none');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const onExpired = useCallback(() => {
    clearSession();
    router.replace({ pathname: '/acceso', params: { aviso: 'caducada' } });
  }, [router]);

  useEffect(() => {
    let active = true;
    getCommunity(id, token).then((result) => {
      if (!active) return;
      if (result.ok) setState({ status: 'ready', community: result.data });
      else if (result.needsLogin) onExpired();
      else {
        setState({
          status: 'error',
          error: result.notFound ? 'Esta comunidad no existe.' : String(result.errors.form),
          notFound: result.notFound,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [id, token, version, onExpired]);

  if (state.status === 'loading') return <ItemStatus loading />;
  if (state.status === 'error') {
    return (
      <ItemStatus
        message={state.error}
        onRetry={state.notFound ? undefined : () => setVersion((value) => value + 1)}
      />
    );
  }

  const community = state.community;
  const image = imageUri(community.imageUrl);
  const isAdmin =
    Boolean(token) && (community.myRole === 'admin' || community.myRole === 'main_admin');

  async function confirmDelete() {
    if (!token) return;
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteCommunity(token, community.id);
    setDeleting(false);
    if (result.ok) router.replace('/comunidades');
    else if (result.needsLogin) onExpired();
    else setDeleteError(String(result.errors.form));
  }
  const size = desktop ? 220 : 140;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <TopBar userName={session?.user.name} />
      <ScrollView contentContainerStyle={[styles.content, desktop ? styles.desktop : null]}>
        <Link href="/comunidades" style={[styles.back, ink]}>
          ← Comunidades
        </Link>
        <View style={desktop ? styles.row : styles.column}>
          <View
            aria-hidden
            style={[
              styles.image,
              { width: size, height: size, borderColor: colors.ink, backgroundColor: colors.kraft },
            ]}
          >
            {image && !imageFailed ? (
              <Image
                source={{ uri: image }}
                style={StyleSheet.absoluteFill}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <Text style={[styles.initial, ink]}>{community.name.charAt(0).toUpperCase()}</Text>
            )}
          </View>
          <View style={styles.info}>
            <Text style={[styles.mono, ink]}>
              {[
                `COMUNIDAD ${ACCESS_LABELS[community.access]}`,
                members(community.membersCount),
                community.creator
                  ? `CREADA POR @${community.creator.username.toUpperCase()}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text accessibilityRole="header" style={[styles.title, ink]}>
              {community.name.toUpperCase()}
            </Text>
            {community.myRole ? (
              <Text
                style={[styles.badge, { color: colors.background, backgroundColor: colors.accent }]}
              >
                {community.myRole === 'member'
                  ? 'ERES MIEMBRO'
                  : `ERES ${ROLE_LABELS[community.myRole]}`}
              </Text>
            ) : null}
            <Text style={[styles.body, ink]}>{community.description}</Text>
            {isAdmin && panel === 'none' ? (
              <View style={styles.actions}>
                <Button label="Editar" variant="secondary" onPress={() => setPanel('edit')} />
                <Button
                  label="Eliminar comunidad"
                  variant="secondary"
                  onPress={() => {
                    setDeleteError(null);
                    setPanel('delete');
                  }}
                />
              </View>
            ) : null}
          </View>
        </View>
        {isAdmin && panel === 'edit' && token ? (
          <CommunityEditor
            community={community}
            token={token}
            onCancel={() => setPanel('none')}
            onExpired={onExpired}
            onSaved={(saved) => {
              setImageFailed(false);
              setState({ status: 'ready', community: saved });
              setPanel('none');
            }}
          />
        ) : null}
        {isAdmin && panel === 'delete' ? (
          <View style={[styles.confirm, { borderColor: colors.ink }]}>
            <Text accessibilityRole="header" style={[styles.mono, ink]}>
              ¿ELIMINAR LA COMUNIDAD?
            </Text>
            <Text style={[styles.body, ink]}>
              Se borrarán sus publicaciones y dejará de existir para todos. Sus miembros recibirán
              un aviso. No se puede deshacer.
            </Text>
            {deleteError ? (
              <Text accessibilityRole="alert" style={[styles.body, { color: colors.accentText }]}>
                {deleteError}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button
                label="Cancelar"
                variant="secondary"
                disabled={deleting}
                onPress={() => setPanel('none')}
              />
              <Button label="Sí, eliminar" loading={deleting} onPress={confirmDelete} />
            </View>
          </View>
        ) : null}
        {community.rules ? (
          <View style={[styles.rules, { borderColor: colors.ink }]}>
            <Text accessibilityRole="header" style={[styles.mono, ink]}>
              NORMAS
            </Text>
            <Text style={[styles.body, ink]}>{community.rules}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.lg, gap: 28, paddingBottom: 64 },
  desktop: { paddingHorizontal: 48, paddingTop: 32 },
  back: { fontFamily: fonts.mono, fontSize: 13 },
  row: { flexDirection: 'row', gap: 40, alignItems: 'flex-start' },
  column: { gap: 20 },
  image: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { fontFamily: fonts.display, fontSize: 72 },
  info: { flex: 1, minWidth: 0, gap: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 12 },
  title: { fontFamily: fonts.display, fontSize: 64, lineHeight: 60 },
  badge: {
    alignSelf: 'flex-start',
    fontFamily: fonts.mono,
    fontSize: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, maxWidth: 720 },
  rules: { borderTopWidth: 2, paddingTop: 16, gap: 8, maxWidth: 760 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 },
  confirm: { borderWidth: 2, padding: 16, gap: 10, maxWidth: 620 },
});
