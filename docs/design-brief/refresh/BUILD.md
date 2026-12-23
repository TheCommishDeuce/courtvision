# Visual refresh: build notes

The "Court" look from [BRIEF.md](BRIEF.md), as built in `frontend/src`. The
visual parts of `docs/design-handoff/` (v1) are superseded by this; what the
screens do and what the data means still lives in `docs/design-brief/`.

## Where things live

| What | Where |
|---|---|
| Colours, type, buttons, form controls, set cells, section rules | `styles.css` (tokens first; colours exist nowhere else) |
| A page's field colour | `hooks/usePageField`: sets `data-field` on `<html>`; header, strip and footer follow it. House is the default |
| Text on a field or on the ground | `.on-field` / `.on-ground` switch the contextual tokens, so a control works on both |
| Set cells | `components/SetCells`, fed by `lib/score :: parseScore` |
| Sections, sticky strip, phone sheets, loading / error / empty | `components/Section`, `PageStrip`, `Sheet`, `States` |
| An address that matches nothing | `components/Missing` ("Did you mean") |

Breakpoints: below 1000 px match rows stack and the header search becomes a
sheet; below 760 px the phone layout. Nothing scrolls sideways at 320 px but
the Lab's results table.

## Two meanings of "upset"

The screen marks an upset only when the winner's rank number was at least
double the loser's and 20 or more higher (`lib/score :: upsetGap`). Totals of
upset wins and the database's `is_upset` count every win over a better-ranked
player. About the data says both.

## Where the build differs from the drawings

- **Home**: a season leader's label links to its Records board; an upset's
  note links the event.
- **Header**: the search is a real field on wide screens and a sheet below
  1000 px.
- **Player**: "Show as a table" under the career chart; "Serve and return"
  stays for finished careers; the splits about two sets to none are hidden for
  women; the rank line breaks over years away.
- **Matchup**: "Running lead" is always in the strip; first and last meeting
  also show in long rivalries.
- **Tournament**: an edition picker (`?began=YYYY-MM-DD`) where one name has
  several finals in a year; round robin, bronze and qualifying rows on the
  draw map; "Every edition" where a year is missing; "Toughest runs" hidden
  for the Tour Finals, which the API leaves out.
- **Records**: the first board of each group stays open, without a close
  button. Every other line opens in place.
- **Lab**: the results show 25 rows and then more on request; the builder
  dropped its order and limit menus (results sort by any column); what is
  typed is marked as not yet run until it is.
