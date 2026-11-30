import { formatCount } from '../catalog/format';
import type { CommunityAccess, CommunityRole } from '../../services/communities-api';

export const ACCESS_LABELS: Record<CommunityAccess, string> = {
  public: 'PÚBLICA',
  private: 'PRIVADA',
};

export const ROLE_LABELS: Record<CommunityRole, string> = {
  main_admin: 'ADMINISTRADOR PRINCIPAL',
  admin: 'ADMINISTRADOR',
  member: 'MIEMBRO',
};

export const members = (count: number) =>
  `${formatCount(count)} ${count === 1 ? 'MIEMBRO' : 'MIEMBROS'}`;
