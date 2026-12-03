// Textos y enlaces de los avisos (HU-11).
import type { AppNotification } from '../../services/notifications-api';

const at = (notification: AppNotification) =>
  notification.user ? `@${notification.user.username}` : 'Alguien';
const community = (notification: AppNotification) =>
  notification.community ? `«${notification.community.name}»` : 'una comunidad';

/** Lo que ha pasado, en una frase. */
export function notificationText(notification: AppNotification): string {
  switch (notification.type) {
    case 'new_follower':
      return `${at(notification)} ha empezado a seguirte.`;
    case 'friend_request':
      return `${at(notification)} te ha enviado una solicitud de amistad.`;
    case 'friend_accepted':
      return `${at(notification)} ha aceptado tu solicitud de amistad.`;
    case 'board_updated':
      return notification.board
        ? `Hay música nueva en «${notification.board.name}», de @${notification.board.owner}.`
        : 'Hay música nueva en un tablero que sigues.';
    case 'community_invitation':
      return `Te han invitado a la comunidad ${community(notification)}.`;
    case 'access_request':
      return `${at(notification)} quiere unirse a ${community(notification)}.`;
    case 'access_response':
      return notification.requestStatus === 'accepted'
        ? `Te han aceptado en ${community(notification)}.`
        : `Han rechazado tu solicitud para entrar en ${community(notification)}.`;
    case 'community_expulsion':
      return notification.reason
        ? `Te han expulsado de ${community(notification)}. Motivo: ${notification.reason}`
        : `Te han expulsado de ${community(notification)}.`;
    case 'community_deleted':
      return 'Se ha eliminado una comunidad de la que eras miembro.';
    case 'community_report':
      return `Hay una denuncia nueva en ${community(notification)}.`;
    case 'post_removed':
      return `Un administrador ha eliminado tu publicación en ${community(notification)} por incumplir sus normas.`;
    default:
      return 'Se ha resuelto una denuncia que hiciste.';
  }
}

/** A dónde lleva cada aviso, si hay algo que abrir. */
export function notificationHref(notification: AppNotification): string | undefined {
  if (notification.type === 'friend_request') return '/perfil?carpeta=amigos';
  if (notification.board) return `/tablero/${notification.board.id}`;
  if (notification.community) return `/comunidad/${notification.community.id}`;
  if (notification.user) return `/usuario/${encodeURIComponent(notification.user.username)}`;
  return undefined;
}
