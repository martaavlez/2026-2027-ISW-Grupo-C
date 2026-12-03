import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { fonts, useColors } from '../theme';
import { Logo } from './Logo';
import { NotificationBell } from './NotificationBell';

// En pantallas estrechas no cabe todo: INICIO se quita (HERTZ también lleva al inicio).
const NARROW_WIDTH = 420;

/**
 * Barra superior: HERTZ a la izquierda, que lleva al inicio; a la derecha la lupa del buscador
 * (HU-03), la campana de los avisos (HU-11) y el avatar. Sin sesión (visitante), en lugar de la
 * campana y el avatar sale «CREAR CUENTA».
 * INICIO lleva a la página principal (HU-12 y HU-28) y COMUNIDAD a las comunidades (HU-14);
 * DESCUBRIR se añade con su HU.
 */
export function TopBar({ userName }: { userName?: string }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  // Con sesión, el inicio es tu página principal; sin ella, la entrada lleva a iniciar sesión.
  const home = userName ? '/inicio' : '/';
  return (
    <View style={[styles.bar, { borderBottomColor: colors.ink }]}>
      <Link href={home} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Ir al inicio" hitSlop={8}>
          <Logo />
        </Pressable>
      </Link>
      <View style={[styles.right, width < NARROW_WIDTH ? styles.rightNarrow : null]}>
        {userName && width >= NARROW_WIDTH ? (
          <Link href="/inicio" style={[styles.navLink, { color: colors.ink }]}>
            INICIO
          </Link>
        ) : null}
        <Link href="/comunidades" style={[styles.navLink, { color: colors.ink }]}>
          COMUNIDAD
        </Link>
        <SearchLink />
        {userName ? <NotificationBell /> : null}
        {userName ? <UserAvatar userName={userName} /> : <SignUpLink />}
      </View>
    </View>
  );
}

/** Lupa dibujada con dos piezas (aro y mango), como el icono del diseño. */
function SearchLink() {
  const colors = useColors();
  return (
    <Link href="/buscar" asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Buscar"
        hitSlop={8}
        style={styles.search}
      >
        <View style={[styles.lens, { borderColor: colors.ink }]} />
        <View style={[styles.handle, { backgroundColor: colors.ink }]} />
      </Pressable>
    </Link>
  );
}

function SignUpLink() {
  const colors = useColors();
  return (
    <Link
      href="/registro"
      style={[styles.signUp, { color: colors.ink, borderBottomColor: colors.accent }]}
    >
      CREAR CUENTA
    </Link>
  );
}

function UserAvatar({ userName }: { userName: string }) {
  const colors = useColors();
  // Lleva a tu perfil (HU-06).
  return (
    <Link href="/perfil" asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Tu perfil"
        // Con Link asChild el estilo tiene que ir en un solo objeto: un array rompe la web.
        style={StyleSheet.flatten([
          styles.avatar,
          {
            borderColor: colors.ink,
            backgroundColor: colors.folderOpen,
            boxShadow: `0 0 0 3px ${colors.background}, 0 0 0 5px ${colors.accent}`,
          },
        ])}
      >
        <Text style={[styles.initial, { color: colors.ink }]}>
          {userName.charAt(0).toUpperCase()}
        </Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  navLink: { fontFamily: fonts.mono, fontSize: 13 },
  bar: {
    height: 64,
    borderBottomWidth: 2,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  right: { flexDirection: 'row', alignItems: 'center', gap: 28 },
  rightNarrow: { gap: 18 },
  search: { width: 22, height: 22 },
  lens: {
    position: 'absolute',
    left: 1,
    top: 1,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
  },
  handle: {
    position: 'absolute',
    left: 13,
    top: 16,
    width: 8,
    height: 2,
    transform: [{ rotate: '45deg' }],
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontFamily: fonts.bodyExtraBold, fontSize: 15 },
  signUp: { fontFamily: fonts.mono, fontSize: 13, borderBottomWidth: 2, paddingBottom: 3 },
});
