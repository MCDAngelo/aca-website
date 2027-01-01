# Hidden Picks & Release Day — Design

**Date:** 2027-01-01
**Status:** Approved in conversation

## Goal

Family members can enter their picks ahead of time without anyone else seeing them. Picks are revealed on the day the family shares recommendations.

**Would count as failure:** a hidden pick, or the title behind it, showing up for someone else before its release, even in the browser's dev tools.

## Decided in conversation

- Members can release their own picks, one at a time or all at once.
- An admin can release everyone's picks for a year at once.
- Admins can merge duplicate titles from the admin page, one click per pair, after checking them.
- 2026 (the active year) has not been shared, so it starts hidden. All other existing years start released.

## Approaches considered

| Approach | Trade-off |
|---|---|
| A. Release switch on the year | Simple and nothing gets missed, but nobody can release their own early |
| B. Release date on every pick | Allows individual release, but admins would need special access to release picks they can't see, and late picks need another release |
| C. Scheduled reveal | Nobody presses a button, but it spoils the surprise if the day moves |
| **Chosen: A plus per-pick release** | Both kinds of release, using write permissions that already exist |

## Rules

**A pick is visible to** its owner, and to the whole family once the pick is released or its year is released.

**A title is visible to** the person who added it, anyone who has picked it, and the whole family once any of these is true:
- it isn't marked as hidden (this covers most existing titles);
- the year it was hidden for is released;
- any pick of it is visible to the whole family.

Admins get no special view of hidden picks or titles on the site. Anyone with Supabase dashboard access can still see everything.

## Database

New script `sql/2027-01-01-hidden-picks.sql`, safe to re-run:

1. `years.released_at timestamptz`. On first run only, set it to `created_at` for every year except the active one. Re-running must not release a year that is hidden at that point.
2. `recommendations.released_at timestamptz`, empty by default.
3. `media_items.added_by` (defaults to the signed-in member) and `media_items.hidden_until_year_id` (defaults to the unreleased year, preferring the active one; empty if every year is released).
4. First run only: existing titles whose picks are all in the active year get `hidden_until_year_id` set to it. Titles with no picks stay visible.
5. Replace the select policies on `recommendations` and `media_items` with the rules above, still requiring `private.is_family_member()`. New lookups go in `private` helper functions, with the same grants as the existing ones.
6. End with a verification query.

Write policies are unchanged: members already update only their own picks, and only admins update years.

`sql/2026-10-31-family-only-access.sql` drops and recreates these policies, so it gets the same select rules when the new columns exist. Otherwise, re-running it would expose hidden picks.

## Website

- **Year page:**
  - "Hidden" badge and "Release" button on your own hidden picks; "Release all mine" when you have any.
  - "Release all picks" for admins while the year is unreleased. It asks for confirmation.
  - Before the year is released, a note says that hidden picks are visible only to their owner. It does not say who has entered picks or how many.
  - The heading comes from the year itself, so it is right even when no picks are visible.
- **Item page:** the same badge and "Release" button in the recommendation list. The form says whether the pick will be hidden when saved.
- **Undo:** owners can hide a pick again until the year is released; admins can undo a year's release.
- **Homepage "Latest":** ordered by when each pick became visible. Your own hidden picks are left out.
- **Admin import:** rows for an unreleased year are rejected with a clear message, unless they are the admin's own.

All database calls go through `supabaseService.ts`. Releasing or undoing refreshes the `recommendations`, `years`, `media_items` and `media_item` queries. A release that changes no rows shows an error, because Supabase does not report a blocked update as one.

## Merging duplicate titles

A "Possible duplicates" section on the admin page lists pairs of titles with **Merge** and **Not the same** buttons.

- **Flagged when:** same category, and either the same `external_id` or the same normalised title and creator (reusing the CSV importer's normalising).
- **Timing:** a title still hidden from the family is never listed, including the admin's own, so a merge can't give a secret away.
- **Merge:** the admin chooses which copy to keep (default: the older one) and confirms. One database function, callable only by admins, moves every pick to the kept copy and deletes the other in a single transaction. It moves hidden picks too, without showing them, so deleting the spare can't cascade to them.
- **Same person, same year on both copies:** combined into one pick with both sets of notes, and main pick if either was. If either one is hidden, the combined pick stays hidden until released.
- **Title details:** the kept copy's details stay; its empty fields are filled from the other copy.
- **Not the same:** remembered in a small admin-only table, so the pair isn't suggested again.
- **Undo:** none; the confirmation says so.

## Calls made here

- Changing a pick's year hides it again unless the new year is released.
- If two people secretly add the same title, both copies are kept until an admin merges them after the reveal. Warning them would give it away.
- Deleting a title also deletes any hidden picks of it. The admin's confirmation message will say so.
- Others with the site already open may need to refresh to see a release. There are no live updates.

## Out of scope

Scheduled release, notifications, live updates, automatic merging, and showing who has entered picks.

## Testing

- **Database:** against a throwaway local Postgres with Supabase-style roles, as owner, other member, admin and non-family: hidden picks and titles, each kind of release, undo, late picks, adding a new title, and re-running both scripts in either order. For merging: picks moved, clashes combined, hidden picks kept hidden, non-admins refused, and nothing changed after a failure.
- **Website (Jest):** who sees each button and badge, release calls, homepage order, import rejection, and which pairs are flagged as duplicates.
- **By hand:** two family accounts side by side before and after a release.

## Rollout

Run the SQL first, then deploy the site. From the moment the SQL runs, 2026 picks already entered disappear for everyone but their owners.
