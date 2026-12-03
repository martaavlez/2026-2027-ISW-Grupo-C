// El número de la campana, compartido entre la barra y la página de avisos: al abrirlos, la
// campana se pone a cero sin esperar a la siguiente pantalla.
type Listener = (unread: number) => void;
const listeners = new Set<Listener>();

export function onUnreadChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setUnread(unread: number): void {
  listeners.forEach((listener) => listener(unread));
}
