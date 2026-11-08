import { getMediaBadgeLabel } from '../utils/mediaLabels';

describe('getMediaBadgeLabel', () => {
  it('uses the kind for generic items', () => {
    expect(getMediaBadgeLabel({ media_type: 'generic', metadata: { kind: 'Recipe' } })).toBe(
      'Recipe'
    );
  });

  it('falls back to Other when there is no kind', () => {
    expect(getMediaBadgeLabel({ media_type: 'generic', metadata: {} })).toBe('Other');
  });

  it('falls back to Other when the kind is blank', () => {
    expect(getMediaBadgeLabel({ media_type: 'generic', metadata: { kind: '  ' } })).toBe(
      'Other'
    );
  });

  it('uses the type label for other types', () => {
    expect(getMediaBadgeLabel({ media_type: 'film_tv' })).toBe('Film / TV');
  });
});
