// Panel del administrador de la plataforma. No es la web de un usuario: tiene su propia cabecera
// y una barra lateral con sus secciones, cada una con lo que tiene pendiente.
// Resumen · HU-13 Denuncias · HU-37 Usuarios · HU-40 y HU-57 Catálogo · Importaciones.
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminCatalog } from '../components/admin/AdminCatalog';
import { AdminImports } from '../components/admin/AdminImports';
import { AdminReports } from '../components/admin/AdminReports';
import { AdminSummaryView } from '../components/admin/AdminSummaryView';
import { AdminUsers } from '../components/admin/AdminUsers';
import { Message } from '../components/admin/AdminParts';
import { Button } from '../components/Button';
import { useIsDesktop } from '../components/ItemPage';
import { Logo } from '../components/Logo';
import { getAdminSummary, type AdminSummary } from '../services/admin-api';
import { clearSession, getSession } from '../services/session';
import { fonts, useColors } from '../theme';

export type AdminSection = 'resumen' | 'denuncias' | 'usuarios' | 'catalogo' | 'importaciones';

const SECTIONS: { key: AdminSection; label: string }[] = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'denuncias', label: 'Denuncias' },
  { key: 'usuarios', label: 'Usuarios' },
  { key: 'catalogo', label: 'Catálogo' },
  { key: 'importaciones', label: 'Importaciones' },
];

function sectionFrom(value: string | string[] | undefined): AdminSection {
  const key = Array.isArray(value) ? value[0] : value;
  return SECTIONS.some((section) => section.key === key) ? (key as AdminSection) : 'resumen';
}

/** El número junto a cada sección: lo que hay que atender (rosa) o lo que hay (gris). */
function countOf(section: AdminSection, summary: AdminSummary | null) {
  if (!summary) return null;
  if (section === 'denuncias') return { value: summary.pendingReports, urgent: true };
  if (section === 'usuarios') return { value: summary.suspendedUsers, urgent: false };
  if (section === 'importaciones' && summary.lastImport?.status === 'failed') {
    return { value: 1, urgent: true };
  }
  return null;
}

export default function AdminScreen() {
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const params = useLocalSearchParams<{ seccion?: string }>();
  const section = sectionFrom(params.seccion);
  const session = getSession();
  const token = session?.token;
  const isAdmin = session?.user.role === 'admin';
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  const leave = useCallback(
    (aviso: 'cerrada' | 'caducada') => {
      clearSession();
      router.replace({ pathname: '/acceso', params: { aviso } });
    },
    [router],
  );
  const onExpired = useCallback(() => leave('caducada'), [leave]);

  useEffect(() => {
    if (!token || !isAdmin) return;
    let active = true;
    getAdminSummary(token).then((result) => {
      if (!active) return;
      if (result.ok) {
        setSummary(result.data);
        setError(null);
      } else if (result.needsLogin) onExpired();
      else setError(String(result.errors.form));
    });
    return () => {
      active = false;
    };
  }, [token, isAdmin, onExpired, version]);

  if (!session || !token) return <Redirect href="/acceso" />;
  if (!isAdmin) return <Redirect href="/inicio" />;

  const go = (key: AdminSection) => router.setParams({ seccion: key });
  const props = { token, onExpired, onChanged: refresh };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.bar, { borderBottomColor: colors.ink }]}>
        <View style={styles.brand}>
          <Logo />
          <Text style={[styles.badge, { color: colors.onAccent, backgroundColor: colors.accent }]}>
            ADMINISTRACIÓN
          </Text>
        </View>
        <View style={styles.brand}>
          {desktop ? (
            <Text style={[styles.who, { color: colors.ink }]}>@{session.user.username}</Text>
          ) : null}
          <Button label="Cerrar sesión" variant="secondary" onPress={() => leave('cerrada')} />
        </View>
      </View>
      <View style={[styles.body, desktop ? styles.bodyDesktop : null]}>
        <ScrollView
          horizontal={!desktop}
          accessibilityRole="tablist"
          style={[
            desktop ? styles.sidebar : styles.tabs,
            { backgroundColor: colors.kraft, borderColor: colors.ink },
          ]}
          contentContainerStyle={desktop ? styles.sidebarContent : styles.tabsContent}
        >
          {SECTIONS.map(({ key, label }) => {
            const selected = key === section;
            const count = countOf(key, summary);
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                aria-selected={selected}
                accessibilityLabel={count ? `${label}, ${count.value}` : label}
                onPress={() => go(key)}
                style={[
                  styles.item,
                  { borderColor: colors.ink },
                  selected ? { backgroundColor: colors.folderOpen } : null,
                ]}
              >
                {selected ? (
                  <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                ) : null}
                <Text
                  style={[
                    styles.itemText,
                    { color: colors.ink },
                    selected ? styles.itemSelected : null,
                  ]}
                >
                  {label.toUpperCase()}
                </Text>
                {count && count.value > 0 ? (
                  <Text
                    style={[
                      styles.count,
                      count.urgent
                        ? { backgroundColor: colors.accent, color: colors.onAccent }
                        : { borderColor: colors.ink, borderWidth: 1, color: colors.ink },
                    ]}
                  >
                    {count.value}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <ScrollView style={styles.main} contentContainerStyle={styles.mainContent}>
          {error ? <Message text={error} alert /> : null}
          {section === 'resumen' ? (
            <AdminSummaryView summary={summary} onGo={go} onRefresh={refresh} />
          ) : null}
          {section === 'denuncias' ? <AdminReports {...props} /> : null}
          {section === 'usuarios' ? <AdminUsers {...props} /> : null}
          {section === 'catalogo' ? <AdminCatalog {...props} /> : null}
          {section === 'importaciones' ? <AdminImports {...props} /> : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderBottomWidth: 2,
    gap: 12,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badge: { fontFamily: fonts.monoMedium, fontSize: 11, paddingHorizontal: 8, paddingVertical: 4 },
  who: { fontFamily: fonts.mono, fontSize: 12 },
  body: { flex: 1 },
  bodyDesktop: { flexDirection: 'row' },
  sidebar: { width: 250, flexGrow: 0, borderRightWidth: 2 },
  sidebarContent: { padding: 16, gap: 8 },
  tabs: { flexGrow: 0, borderBottomWidth: 2 },
  tabsContent: { padding: 10, gap: 8 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemText: { fontFamily: fonts.mono, fontSize: 12, flexGrow: 1 },
  itemSelected: { fontFamily: fonts.monoMedium },
  count: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    minWidth: 22,
    textAlign: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  main: { flex: 1 },
  mainContent: { padding: 28, gap: 20, maxWidth: 1000 },
});
