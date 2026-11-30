import { ACCESS_LABELS, members, ROLE_LABELS } from '../features/communities/format';
import type { CommunitySummary } from '../services/communities-api';
import { Row, Thumb } from './SearchResultList';

export const communityHref = (id: string) => `/comunidad/${encodeURIComponent(id)}`;

/** Una comunidad en una lista: imagen, nombre, acceso, miembros y tu papel en ella. */
export function CommunityRow({ community }: { community: CommunitySummary }) {
  const detail = [
    ACCESS_LABELS[community.access],
    members(community.membersCount),
    community.myRole ? ROLE_LABELS[community.myRole] : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Row
      thumb={<Thumb url={community.imageUrl} label={community.name} />}
      title={community.name}
      href={communityHref(community.id)}
      detail={detail}
    />
  );
}
