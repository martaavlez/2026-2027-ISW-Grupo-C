// Textos del panel del administrador: cada estado con una palabra clara y su tono.
import type { AdminAction, ImportRun, ReportReason } from '../../services/admin-api';

/** attention: hay que hacer algo · done: resuelto · neutral: informativo. */
export type Tone = 'attention' | 'done' | 'neutral';

export const REASON_LABELS: Record<ReportReason, string> = {
  offensive: 'Ofensiva',
  spam: 'Spam',
  inappropriate: 'Contenido inapropiado',
  other: 'Otro motivo',
};

export const REPORT_STATUS: Record<'pending' | 'accepted' | 'rejected', [string, Tone]> = {
  pending: ['PENDIENTE', 'attention'],
  accepted: ['RESEÑA RETIRADA', 'done'],
  rejected: ['DENUNCIA RECHAZADA', 'neutral'],
};

export const USER_STATUS: Record<'active' | 'suspended', [string, Tone]> = {
  active: ['ACTIVO', 'neutral'],
  suspended: ['SUSPENDIDO', 'attention'],
};

export const IMPORT_STATUS: Record<ImportRun['status'], [string, Tone]> = {
  running: ['EN CURSO', 'neutral'],
  success: ['CORRECTA', 'done'],
  failed: ['FALLIDA', 'attention'],
};

export const KIND_LABELS = { album: 'Álbum', song: 'Canción', artist: 'Artista' } as const;

/** Una línea de la actividad reciente del panel. */
export function actionText(action: AdminAction): string {
  const who = action.admin ? `@${action.admin}` : 'Un administrador';
  if (action.action === 'report_accepted') {
    return `${who} retiró la reseña de @${action.subjectUser} sobre «${action.subject}».`;
  }
  if (action.action === 'report_rejected') {
    return `${who} rechazó una denuncia contra la reseña de @${action.subjectUser} sobre «${action.subject}».`;
  }
  const kind = action.action.replace('excluded_', '') as keyof typeof KIND_LABELS;
  const label = (KIND_LABELS[kind] ?? 'Elemento').toLowerCase();
  return `${who} eliminó un ${label === 'canción' ? 'tema' : label} del catálogo (MusicBrainz ${action.subject}).`;
}

/** Fecha y hora cortas, en español: «3 dic, 15:20». */
export function shortDate(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return `${day.replace('.', '')}, ${time}`;
}
