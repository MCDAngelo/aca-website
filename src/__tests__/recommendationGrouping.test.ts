import { groupRecommendationsByMember } from '../utils/recommendationGrouping';
import { FamilyMember, Recommendation } from '../types';

const m1 = { id: 'm1', name: 'One' } as FamilyMember;
const m2 = { id: 'm2', name: 'Two' } as FamilyMember;

const rec = (id: string, member: FamilyMember | undefined, main: boolean) =>
  ({ id, family_member: member, is_main_pick: main } as Recommendation);

describe('groupRecommendationsByMember', () => {
  it('groups by member, main picks first, dropping memberless recs', () => {
    const groups = groupRecommendationsByMember([
      rec('a', m1, false),
      rec('b', m2, true),
      rec('c', m1, true),
      rec('d', undefined, true),
      rec('e', m1, false),
    ]);
    expect(groups.map((g) => g.member.id)).toEqual(['m1', 'm2']);
    expect(groups[0].recommendations.map((r) => r.id)).toEqual(['c', 'a', 'e']);
    expect(groups[1].recommendations.map((r) => r.id)).toEqual(['b']);
  });

  it('returns [] for empty input', () => {
    expect(groupRecommendationsByMember([])).toEqual([]);
  });
});
