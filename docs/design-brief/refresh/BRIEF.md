# courtvision: visual refresh brief

For `/design`. This file holds everything needed to draw the screens. Two companions sit beside it:

- `CONTENT.md`: the real figures for every artboard. Use them as written and invent nothing.
- `reference/`: four working HTML studies (`home`, `player`, `matchup`, `tournament`), their screenshots, `before.png` (today's site) and `alternatives.png` (two directions that lost).

The studies prove the direction. They are a floor, not a finish: keep the system, improve the drawing. Where a study and this file disagree, this file wins (the studies' CSS declares some colours twice).

**Build Set 1 first and stop for review** (see "Artboards").

---

## 1. The product

courtvision is a statistics site covering 1.12 million ATP and WTA matches from 1910 to 2026. Its readers are journalists and engaged fans looking for a story, plus people who write SQL. The SQL page, the Lab, is a core feature.

Six principles are fixed:

1. Every view is a link someone can paste.
2. Show the denominator: `64.4% · 67–37`, never a bare percentage.
3. Say what the data can't.
4. Names are doors: every player and event name is a link.
5. One question per block.
6. The age of the data is visible.

## 2. The idea

**Every screen is a crop of a tennis court, painted in its subject's surface. The score is the brightest thing on it.**

- **The court.** The top of each page is one flat field of colour. Thick white lines divide it into cells, and each cell holds one answer. Wimbledon is green, Roland Garros is clay, Sinner is hard-court blue.
- **The score.** A set won is a solid cell and a set lost is open. That one mark runs from the hero of a final to the smallest match row, so a five-set match can be read as a shape.

Below the field, the page is neutral and quiet: ink on a cool near-white, or near-black in dark mode.

### What is wrong today

| Problem | What must change |
|---|---|
| Nothing identifies the site if the wordmark is cropped out | A crop of any fold should be recognisable |
| One indigo means link, win, chart, heat and player B | One colour for actions only, separate marks for data |
| Scores are the weakest type on the page and break in the middle of a set | Scores become the signature |
| Every section has the same weight, and the ranked-opponents answer sits 2.9 screens down (3.7 on phones) | One loud answer first, then a clear order, then section navigation |
| Tournament's "draw" is a row of tabs, and the final appears three times in the first fold | A real draw, with the final shown once |
| Records is 24 identical lists, 15 screens long on a phone | A scannable index that opens in place |
| 13 of 18 Sinner–Alcaraz meetings carry an UPSET tag | The upset note appears only when it means something |
| Control borders have 1.5:1 contrast and most phone targets are under 44 px | 3:1 borders and 44 px targets |

## 3. Fixed constraints

- Keep the routes, features, data and the question each block answers. Layout, order, emphasis and form are open.
- Meet WCAG 2.2 AA: text 4.5:1, control borders and chart marks 3:1, visible focus.
- Win/loss, surface and tour are never shown by colour alone.
- Support light and dark. The site also follows the system setting.
- Design for 1280 px and 390 px. Nothing scrolls sideways at 320 px except the Lab's results table.
- Fonts come from Google Fonts. Charts are flat, hand-made SVG or CSS.
- Percentages have one decimal and counts have separators. An unknown rank is `—`. The text form of a score stays as stored: `6-7(5) 7-5`.
- Long names must fit: Giovanni Mpetshi Perricard, Juan Manuel Cerundolo.
- No player photos and no tour or tournament logos. No imitation of ATP, WTA, Wimbledon or Tennis Abstract branding.
- Nothing that looks like a betting site.

## 4. Colour

Use these tokens, not a default design system. All ratios are measured.

### Fields

*Court* carries the answer. *Surround* carries the header, the section strip and the footer. *Quiet* is secondary text and control borders on either.

| Field | Light: court / surround / quiet | Dark: court / surround / quiet |
|---|---|---|
| House | `#005f63` `#00444a` `#cfe6e7` | `#00474b` `#002c30` `#bcd8d9` |
| Hard | `#1d5aa4` `#0f3f7c` `#d8e5f6` | `#134780` `#0a2a50` `#c5d6ec` |
| Clay | `#9d4014` `#74290a` `#f6e0d7` | `#7c3210` `#4d1c07` `#ebcfc3` |
| Grass | `#2f6f2a` `#1f4d1c` `#dcecd6` | `#24531f` `#15330f` `#cadfc4` |
| Carpet | `#7b345d` `#561f3f` `#f2dbe7` | `#60274a` `#3d152e` `#e6cad9` |
| Paint (text and lines) | `#ffffff` | `#f2f6f6` |

Paint on court is 6.1:1 or better. Quiet on court is 5.0:1 or better.

**Which field a page gets**

| Page | Field |
|---|---|
| Player | Best surface: highest win rate among hard, clay, grass and carpet, with at least 50 matches on it. House if none qualifies. |
| Matchup | The surface the pair has met on most. House on a tie. |
| Tournament | That edition's surface |
| Home, Records, Lab, About, not found | House |

The page always prints the reason with its glyph, for example "Best on hard: 80.1% · 286–71". Choosing a surface filter repaints the field to that surface.

### Ground

| Token | Light | Dark | Use |
|---|---|---|---|
| ground | `#f4f6f5` | `#101617` | page |
| raise | `#ffffff` | `#182021` | inputs, menus |
| band | `#dfe5e4` | `#273235` | bar tracks, draw cells |
| rule | `#cbd3d2` | `#2f3b3e` | row separators only |
| edge | `#6b7a7e` | `#7b8b90` | control borders, ticks |
| under | `#7d9092` | `#617377` | underline of names |
| ink | `#10191b` | `#eaf0f0` | text, wins, player A |
| ink-2 | `#48565a` | `#a9b6b9` | secondary text |
| second | `#677880` | `#77878d` | player B |
| act | `#00646b` | `#68c5ca` | links and actions, never data |
| on-act | `#ffffff` | `#062225` | text on a solid action button |
| err | `#b3202a` | `#ff8f8a` | errors only, never losses |

Digits on a player B cell are `#ffffff` in light and `#0b1213` in dark.

### Surface marks

| Surface | Glyph | Light | Dark |
|---|---|---|---|
| Hard | ■ | `#1f66bb` | `#4b93dc` |
| Clay | ● | `#8a3510` | `#b0561f` |
| Grass | ▲ | `#5f9a35` | `#7aac50` |
| Carpet | ◆ | `#b56b8f` | `#d863a0` |

These pass a colour-blind check for every pair in both themes. Draw them on the ground, not on *band*, where light grass falls below 3:1. Draw glyphs as SVG at 9 px or larger, always with the surface named nearby. Nothing else uses these four shapes.

The champion's path in the draw uses the court tone in light. In dark it uses hard `#2c6fb8`, clay `#a04c18`, grass `#37782f`, carpet `#a5477a`, with paint text.

## 5. Type

- **Special Gothic Expanded One** (one weight): wordmark, headings, answers.
- **Special Gothic** (width 75–100, weight 400–700): everything else. Tabular figures in tables. Width 75 is for tight chart labels only.
- **IBM Plex Mono**: SQL only.

`https://fonts.googleapis.com/css2?family=Special+Gothic+Expanded+One&family=Special+Gothic:wdth,wght@75..100,400..700&family=IBM+Plex+Mono:wght@400;600&display=swap`

| Step | Desktop | Phone | Use |
|---|---|---|---|
| 1 | 13 | 13 | notes, axes, ranks |
| 2 | 15 | 15 | body, rows |
| 3 | 17 | 17 | set cells, small headings |
| 4 | 22 | 20 | section headings |
| 5 | 30 | 26 | names in heroes |
| 6 | 42 | 34 | second figures |
| 7 | 60 | 42 | first figures, Home's headline |
| Display | Player 92, Tournament 104, Matchup 236 | 60, 54, 120 | one per screen |

Steps are in px and body line height is 1.45. Only two other sizes are allowed: 11 px for a raised tiebreak number, and 21 px for hero set digits on phones.

**Long names.** In a hero, a name containing a word over 9 letters drops from display to step 7.

## 6. Space, line and shape

- Content is 1,120 px wide at 1280 and never wider than 1,248. Gutters are 80, 32 (tablet) and 16 (phone).
- The columns come from a court's own proportions: `18 | 60` for label and content, `39 | 39` for pairs, `30 | 18 | 30` for mirrored rows.
- Sections sit 64 px apart, or 48 on phones.
- Corner radius is 0 everywhere. No shadows and no gradients.
- Paint lines are 3 px. The line between two players is 6 px. Section rules are 3 px in ink with one short tick hanging down where the content column starts. Row rules are 1 px.
- **A white line may be drawn only where it separates two facts.** Never draw a whole court, a ball, a racket or a net texture.
- Use one field per screen. Below it, nothing is larger than step 5 except the panels in Latest champions.

## 7. Data encoding

1. A win is a solid mark and a loss is an outline. Losses are never red.
2. On Matchup, player A is ink and player B is *second*. A is always left or above. Use no W/L chips there.
3. Percentages always come with W–L.
4. Under 10 matches, lead with the record, set the percentage in *ink-2* and draw a hollow mark.
5. Dates are the day the event started, not the match day. Write "began 30 Jun 2025".
6. Write "upset +439" in quiet text only when the winner's rank number is at least double the loser's **and** the gap is 20 or more.
7. Every block carries a small line with its subject, scope and source, so a cropped screenshot explains itself: "Sinner v Alcaraz · all 18 meetings · courtvision".
8. Expand is a chevron. A champion is the word or a small cup.

## 8. Shared components

**Set cells (the signature).** Two lines, winner above loser, one fixed column per set. The set winner's cell is solid. A tiebreak score is a small raised number beside the set loser's 6. `RET` or `W/O` follows the last set. A set never breaks across lines. Screen readers and Copy get the stored string.

| Size | Where | Cell | Digit |
|---|---|---|---|
| Row | match lists | 34 × 26 px (phone 28) | step 3 |
| Card | champions, newest final | 40 px wide | step 4 |
| Hero | a tournament's final | 96 px column, 76 px high (phone 32 × 44); lost sets have a 2 px *quiet* outline | step 7 (phone 21 px) |

**Header.** Surround tone, 64 px. Wordmark `court|vision`, with a thin upright line between the halves. Then search, Matchup, Tournaments, Records, Lab and a quiet theme switch. The current page has a 3 px underline. Home leaves the header search out because the hero has one. Phones show the wordmark, a search button and a menu button.

**Section strip.** Sticky below the field, in the surround tone, with the subject's name at left and section links at right. On phones it is one "On this page" button. Linked sections and focused controls must never sit underneath it.

**Filters.** Joined segments with glyphs, then select boxes, on the field. The selected segment is solid paint. On phones, one button states the filter in words ("All surfaces, 2018–2026") and opens a sheet.

**Buttons.** At least 44 px high, square. On a field they are outlined, with at most one solid button per screen. On the ground they are outlined or solid in *act*.

**Links.** Names are ink with a 2 px *under* line. On a field they are paint with a pale line. Actions are *act*, weight 600, underlined.

**Match row.** Set cells, event, round, surface, start date and duration, with a chevron that opens the point statistics. On phones it stacks without dropping anything.

**Season ladder (Player).** One column per event, one block per match, first round at the bottom. Wins are solid in the surface colour, losses are outlines, and a cup marks a title. Glyph, event and round sit underneath. Below 1,000 px it lies on its side, one row per event.

**Running lead (Matchup).** A 3 px step line, one step per meeting, up when A wins and down when B wins. "Level" is a labelled line. Each step has a surface glyph, and the end is labelled "Alcaraz +4".

**Draw map (Tournament).** It hangs from the final in the field: two semifinals, four quarterfinals, down to the first round. Each cell is a match named by its winner. The champion's path is solid. An upset has a short ink bar on its top edge. Each row is also the round picker. Caption it "arranged by path to the final, not by official draw position", because the data has no draw positions.

**Career figure (Player).** Rank as a step line on a log scale with 1 at the top, above wins (solid, up) and losses (outline, down) for each year, on one shared year axis.

**Ranked opponents (Player).** Five aligned rows from top 5 to top 100, with bars from 0 to 100, a 50% tick and `65.1% · 69–37`. Say that each group includes the one above.

## 9. Screens

### Home
**The first fold must show a real result, not only a search box.**
1. Field: headline, search, four "Try" links and the newest final as a panel painted in its own surface.
2. Field, second row: Leading this season, four cells.
3. Surround strip: size of the data and "Data through 14 Dec 2026".
4. Try asking: six questions that open the Lab.
5. Recent upsets, ATP and WTA.
6. Latest champions, ATP and WTA.

*Weakest study.* The page loses its character below the field. Solve that with form and rhythm, not with more colour fields.

### Player
**Who are they, and are they winning now?**
1. Field: name, best-surface line, career record, latest rank, titles in four groups, Compare with…, Copy link, Copy citation.
2. Filters, then the section strip.
3. Form: last 10, last 20 and 52 weeks, beside the season ladder. Then recent wins over top-50 players and recent losses to lower-ranked ones.
4. Ranked opponents.
5. Splits: 14 rows with career, 5 years and 52 weeks, and a "Show matches" and "Open in Lab" for each row.
6. Career: the career figure and the surface × level table.
7. Serve and return: ten figures with tour percentiles. State that percentiles cover the whole career and ignore the filters.
8. Recent matches.
9. Milestones, which can become labels on the career figure.

### Matchup
**Who leads, and by how much?**
1. Field: two halves, A on the surround tone and B on the court tone, with giant numerals against the centre line. Names, Change and Swap make this the picker too. Under them, "Won the last 2" and "Leads by 4". The first and last meetings are stated here or beside the running lead.
2. Filters, Copy link, Copy citation, then the section strip.
3. Where they've met (surface, level) beside the running lead.
4. Every meeting: each match sits on its winner's side of a centre column.
5. The two careers: mirrored rows with the gap marked on the leader's side. Mark nothing under 1.0 point.

### Tournament
**Who won, and how did the draw open up?**
1. Field: event and year, tour switch, year stepper, and the final in hero set cells. The final appears only here.
2. The draw map, then the matches of the chosen round.
3. Storylines: biggest upsets, longest matches ("durations can be wrong"), toughest runs.
4. Stat leaders, each with its number of matches.
5. Qualifying behind a switch.

### Records
**Who leads, on 24 measures?** No study exists.
- Field: title, tour, level and season filters, and jumps to the three groups.
- Desktop: the first board of each group is open as a top ten, and the others are one line each: measure, leader, figure, denominator, runner-up. Any line opens in place.
- Phone: 24 lines of about 56 px, about 1,600 px in all instead of 12,763.
- One board on its own page: the full sortable table, 10 rows visible, the minimum number of matches stated.

### Lab
**Ask the database anything.** No study exists.
- Desktop: a thin House band only. The question picker, SQL and first results are all visible at 1280 × 800. The query builder and schema sit at the side.
- Phone order: question, results, SQL, builder, schema in a drawer.
- Highlight SQL with weight and *act*, not with a rainbow.
- Show database errors verbatim next to the editor, and the limits where they apply.

### Tournaments (browse) and About
Browse is search, a tour switch and the latest champions. About is one readable column with the caveats and terms.

## 10. States

| State | What it must do |
|---|---|
| Finished career (Rod Laver) | Lead with the career, not "lately". Leave out empty 52-week and 5-year columns. Say there are no point statistics and that rankings begin in 1973. Grass field. |
| Longest name (Giovanni Mpetshi Perricard) | Hero and phone match row, with nothing cut off |
| 60 meetings (Djokovic 31–29 Nadal) | Two wide numerals fit; the running lead stays readable at 390 px |
| Never met under these filters | Say so, and offer to clear the filters |
| No edition (Wimbledon 2020) | Offer 2019 and 2021 |
| Not found | Suggest the closest name |
| Block loading, block failed | Each block fails alone, with Retry |
| Phone search, menu and filter sheets open | The sheet closes when a result is chosen |

## 11. Artboards

Name frames by screen, width and theme, such as "Player · 1280 · light". `Main.dc.html` is Home · 1280 · light. Web pages are 1280 wide at full height, and phones are 390 wide. Put each set on its own page.

**Set 1: the main screens. Build these, then stop for review.**
Row 1, 1280 light: Home, Player (Sinner), Matchup (Sinner–Alcaraz), Tournament (Wimbledon 2025 ATP).
Row 2, 390 light: the same four.

**Set 2: the rest of the site.** 1280 and 390, light: Records, Lab. 1280 only: one full board (Ace %), Tournaments browse, About.

**Set 3: dark.** 1280: Home, Player, Matchup, Tournament, Lab. 390: Player, Matchup.

**Set 4: system sheet.** Tokens and type; the five fields using "One player per field" in `CONTENT.md`, plus House; set cells at three sizes, including tiebreaks and RET; header, filters, buttons and links with hover, focus and selected; a match row closed and open; every chart form.

**Set 5: states.** One frame for each row of section 10, at the width where it is hardest.

If anything is interactive, choose these two: tapping a draw row lists that round, and choosing Clay on Player repaints the field. For the second, `CONTENT.md` gives only the clay record (73.0% · 108–40), so change nothing else.

## 12. Open problems to solve

1. Give Home a character of its own below the field.
2. Records and Lab need the same identity with far denser content.
3. Phone hero set cells are tight. Try wider cells or a narrower digit.
4. Names in phone match rows are 31–34 px high to tap. Reach 44 without making rows a third taller.
5. Matchup numerals: 236 px fits `7–11`, and `31–29` needs about 190.
6. Many pages will be blue, because 61% of tour-level events since 2020 were on hard courts. Structure has to tell pages apart too.
7. The wide lettering takes space. Check headings at 390 px.

## 13. Do not

- Use cream backgrounds, high-contrast serifs, glass, glow, gradients, rounded cards, or panels with a coloured left border.
- Add icons as decoration, emoji, stock illustration or filler statistics.
- Put a full-colour field below the first one, except in the Latest champions panels.
- Use *act* in a chart or a surface colour on a button.
- Repeat a fact within a fold.

## 14. Done when

- With the wordmark hidden, a crop of any first fold still looks like courtvision.
- The answer named in section 9 is the loudest thing in each first fold.
- In greyscale, every win, loss, surface and player can still be told apart.
- Every figure matches `CONTENT.md`, and every percentage has its denominator, unless `CONTENT.md` gives none (Home's season leaders).
- There is no overflow at 1280, 390 or 320 px, all text meets 4.5:1, and all targets are 44 px.
- Light and dark have the same hierarchy.
- Only the sizes in section 5 are used.

## 15. Defaults the owner may change

The brief assumes yes to all three. Keep each easy to undo.

1. **Set cells** rearrange the stored score on screen. The digits are the same.
2. **The stricter upset note** (section 7, rule 6) replaces "any lower-ranked winner" on screen. The database field does not change, but the About page's definition would.
3. **Best surface paints the player.** It is a computed fact and is sometimes close: 44 of 322 former top-10 players have less than a point between their best two surfaces. Perricard, a big server, comes out as clay because he has only 28 matches on grass.
