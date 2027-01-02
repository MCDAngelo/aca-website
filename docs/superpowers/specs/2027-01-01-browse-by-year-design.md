# Browse and Filter Recommendations — Design

**Date:** 2027-01-01
**Status:** Approved in conversation

## Goal

Make it easier to see the family's recommendations by year, and to narrow them by collection type and by who made them.

**Would count as failure:** landing on an empty page by default, or losing any of the release controls that exist today.

**Not included:** database changes, text search, sorting options, and a way to add years from the site.

## Decided in conversation

- Option C: one page for the whole archive, with year, type and person as filters.
- The year cards go away. The page opens on the latest released year that has recommendations.

- No redirects for old `/years/:id` links, because the site hasn't fully launched.

## Approaches considered

| Approach | Trade-off |
|---|---|
| A. One year at a time, with filter buttons | Simplest, and keeps grouping by person, but can't look across years |
| B. Year tabs and a grid of covers | Quick to browse, but hides notes |
| **Chosen: C. Filter the whole archive** | Answers questions across years, at the cost of more controls on the page |

Mockups: https://claude.ai/artifact/QB4suHvchEg4Dv79sXt56N

## The page (`/years`)

**Filters:** checkboxes in three groups: Year (newest first), Type (same names as the Collection tabs) and Recommended by.

- Ticking several boxes in one group widens the results (2024 or 2025). Different groups narrow them (2025 and Books).
- Each choice shows how many picks it would give, taking the other groups into account. Choices with none are faded but can still be ticked.
- Ticked choices also appear as removable pills above the results, next to the number of picks.
- "Clear all" removes every filter, including the year, and shows the whole archive.
- On phones, the filters sit behind a "Filters" button showing how many are on. When open, the button reads "Show 14 picks".

**Results:** grouped under year headings, newest first. Within a year, each person's picks sit together, main pick first. Cards are smaller than today's and show the cover, type, title, creator, person, main pick badge and notes. The title links to its page.

**Nothing matches:** a short message with a "Clear filters" button.

## Default year

The newest year that is released and has at least one pick. If there is none, all years are shown. An admin releasing 2026 makes it the default from then on.

## Web address

Filters are kept in the address, for example `/years?year=2025&type=book&who=<member id>`, so Back, refresh and shared links keep them.

- No `year` means the default year. `year=all` means every year.
- Unknown values are ignored.

## Release controls

- **One year ticked:** that year's existing note and buttons appear above the results ("Release all mine", and for admins "Release all picks" or "Undo release"), with the same rules and confirmations as today.
- **Several years or none ticked:** those year-wide buttons are hidden, so it is always clear which year they act on.
- The "Hidden" label and Release / Hide again on your own picks always show on the card.
- Unreleased years stay in the Year list, marked "not released".
- If the page opens on the default year and a newer year has picks released early, a short note links to that year.

Visibility is still enforced by the database. Filters and counts only use picks the viewer is allowed to see.

## Code

- `src/utils/recommendationFilters.ts`: default year, matching, counts, and reading and writing the address. No React, so it can be tested alone.
- `src/components/RecommendationFilters.tsx`: the filter panel and pills.
- `src/components/RecommendationCard.tsx`: the smaller card.
- `src/pages/YearsPage.tsx`: rewritten as this page, loading all picks through `getRecommendations`.
- `src/pages/YearDetailPage.tsx` and its `/years/:id` route: deleted. Its release controls move to a component of their own.
- The "Add New Year" button is removed, because it leads to a page that doesn't exist. Years are still added in Supabase.
- "Add Recommendation" stays for admins.

Loading every pick at once is fine at this size, and the home page already does it.

## Testing

- Unit tests for the default year (unreleased newest year, released year with no picks, nothing released), matching, counts and the address.
- Page tests for filtering, clearing, the empty message and refresh.
- The existing access, message and release tests move to the new page and must still pass.
- Check by hand on a phone-sized screen and with the keyboard.
