// Entrada de la web: con sesión, al inicio; sin sesión, a iniciar sesión (HertzAcceso).
import { Redirect } from 'expo-router';

import { getSession } from '../services/session';

export default function EntryScreen() {
  const session = getSession();
  if (!session) return <Redirect href="/acceso" />;
  return <Redirect href={session.user.role === 'admin' ? '/admin' : '/inicio'} />;
}
