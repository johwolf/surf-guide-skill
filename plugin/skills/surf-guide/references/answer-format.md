# Answer format

Short, ranked, with a time window and honest uncertainty.

**Language and headings.** Write in whatever language the user wrote in. The
template below uses English labels as placeholders — translate every one of
them, including "Top pick" and "Runner-up", and the table header. Don't keep an
English label because it sounds like surf slang. In German, for example:
"Kurzfazit", "Ranking", "Unser Tipp im Detail", "Alternative", "Daten"; the
detail labels "Bedingungen", "Zeitfenster", "Für dein Level", "Achtung",
"Ausrüstung", "Webcam"; table header "Spot", "Wertung", "Zeitfenster",
"Wellen", "Wind", "Gezeiten", "Warum".

**Units — pick one system, then stick to it.** Within a single answer, don't
mix metres and feet or knots and km/h without an inline conversion. For tiers
1–2, add the conversion the first time a unit appears ("8 kn, roughly 15 km/h")
so they can actually judge the number. For tiers 3–4, the unit they're used to
is enough. If a source reports in a different unit than you're using (Surfline
in feet, the script in knots), convert before writing — don't paste both and
leave the user to reconcile them.

```
## The call
One or two sentences: best spot, best window, how the day rates overall.
If it's a bad day, lead with that — don't bury it at the bottom.

## Ranking
| # | Spot | Score | Window | Waves | Wind | Tide | Why |

## Top pick, in detail
- **Conditions**: swell height / period / direction, wind, water temp
- **Window**: when and why (wind swings / tide lines up)
- **For your level**: what it'll actually feel like out there
- **Watch out for**: rips, rocks, crowd, access
- **Setup**: board and wetsuit
- **Cam**: paste the actual URL. Not "the cam link" and never a pointer to
  where you stored it — the user can't open your files.

## Runner-up
Short: when number two would be the better shout.

## Data
Sources used with fetch time, model uncertainty, what's missing.
```

On a flat or unsurfable day, the call says so in its first sentence and the
rest shrinks to match: no padded ranking of spots that all fail.

## Rules that apply to every answer

**Every row names a spot.** Even on a multi-day request, "Thursday" isn't an
answer — "Thursday morning, Côte des Basques" is. Keep one row per day, but the
spot column stays, because the best spot usually changes across the window as
the wind and swell direction move. A day row without a spot forces the user to
work out the where themselves, which is the part they came to you for.

**Numbers belong to the spot they were pulled for.** If you fetched the forecast
for one spot and are recommending a different one nearby, say so explicitly
("these numbers are from Grande Plage a kilometre up the coast — Côte des
Basques will run a touch smaller"). Silently reusing one spot's figures under
another's name is the most misleading thing this skill can do, because it looks
exactly like real data.

**Cover the window they asked for.** If they said "until Sunday", the answer
accounts for Sunday — including "the forecast doesn't reach that far usefully"
or "no data past Saturday". Quietly stopping early reads as "nothing worth
mentioning" and they'll never know a day went unchecked.

**Name what you left out.** If a plausible spot dropped out because you couldn't
verify its details rather than because it failed a knockout, say so in one line
("Anglet is the other obvious beginner option here, but I couldn't confirm
current conditions for it"). Keep "doesn't work today" and "couldn't check"
apart. A gap you flag is useful; a gap you hide looks like a considered
decision.

**Working, not for you.** A spot that is firing but above the surfer's level is
mentioned as exactly that, with the reason, and never ranked.
