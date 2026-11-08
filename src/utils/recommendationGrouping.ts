import { FamilyMember, Recommendation } from '../types';

export interface MemberRecommendations {
  member: FamilyMember;
  recommendations: Recommendation[];
}

/**
 * Groups recommendations by family member (in order of first appearance),
 * with main picks listed before honourable mentions within each member.
 * Recommendations without a family_member are dropped.
 */
export function groupRecommendationsByMember(recs: Recommendation[]): MemberRecommendations[] {
  const groups = new Map<string, MemberRecommendations>();
  for (const rec of recs) {
    if (!rec.family_member) continue;
    const memberId = rec.family_member.id;
    let group = groups.get(memberId);
    if (!group) {
      group = { member: rec.family_member, recommendations: [] };
      groups.set(memberId, group);
    }
    group.recommendations.push(rec);
  }
  return Array.from(groups.values()).map((group) => ({
    member: group.member,
    recommendations: [
      ...group.recommendations.filter((r) => r.is_main_pick),
      ...group.recommendations.filter((r) => !r.is_main_pick),
    ],
  }));
}
