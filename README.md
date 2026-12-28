# bipartiteGraphNodeMysqlDemo

# How to run

1. Open ssh tunnel to MySQL target

2. Populate `server.env` file with appropriate information

```
export MYSQL_HOST=<host here>
export MYSQL_PORT=<port here>
export MYSQL_USER=<user here>
export MYSQL_PASSWORD=<password here>
export MYSQL_DB=<db here>
export MYSQL_JOIN_QUERY=<query here>
export MYSQL_SCREENING_QUERY=<query for labeler answers on items with a known label, see below>
export MYSQL_LABEL_COLUMN=<column with label result here>
export MYSQL_LABELER_COLUMN=<column with labeler username here>
export MYSQL_LABELER_QUALITY_COLUMN=<column with labeler quality score here>
export MYSQL_LABELEE_ID_COLUMN=<column with labeled item id here>
export MYSQL_LABELEE_CONTENT_COLUMN=<column with labeled item text here>
export MYSQL_TIME_COLUMN=<column with time info here>
export MYSQL_OUTPUT_TIME_FORMAT=<output format to json for rest service>
export MYSQL_INPUT_TIME_FORMAT=<format for reading time>
```

For larger `JOIN` queries, you may need to store the variable with a technique such as:

```
read -r -d '' MYSQL_JOIN_QUERY <<'EOF'
...
multi-line large query here...
...
EOF
```

`MYSQL_SCREENING_QUERY` feeds the screening section of the labeler tooltip: each labeler's answers on screening
sentences (items with a known label). It must return the columns `labeler`, `gold_label` (the known label),
`label` (the labeler's answer) and `count`, one row per combination. For the factchecker database:

```
SELECT SU.username AS labeler,
  CASE S.screening WHEN -1 THEN 'NFS' WHEN 0 THEN 'UFS' WHEN 1 THEN 'CFS' END AS gold_label,
  CASE SU.response WHEN -1 THEN 'NFS' WHEN -2 THEN 'skip' WHEN 0 THEN 'UFS' WHEN 1 THEN 'CFS' ELSE 'other' END AS label,
  COUNT(*) AS count
FROM Sentence_User SU JOIN Sentence S ON S.id = SU.sentence_id
WHERE S.screening IN (-1, 0, 1)
  AND SU.username != 'factchecker'
  AND SU.response IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM Training T WHERE T.sentence_id = SU.sentence_id)
GROUP BY labeler, gold_label, label
```

3. In a new terminal source the `.env` file and run `python3 app.py`

4. Run `npm install && npm start` in the react frontend folder and view the visualization.
   To tag the build with the current commit (see below), run `REACT_APP_GIT_SHA=$(git rev-parse HEAD) npm start`.

# Configuration & saved settings

All settings live on the **Graph** tab (there is no separate Configuration tab):

- **⚙ Configuration** (next to *Hide Unselected* / *Reset Selections*) opens a side drawer with the sorting,
  threshold, skip, consensus, DB/API, time-range and date-time-range settings, plus config download/upload.
  Click **Apply** to redraw the graph; time and date-time ranges apply as soon as they are edited.
- **RHS Consensus** chooses how the colored square next to each statement is decided, and therefore the
  *label consensus* sorts and the legend selection: *unweighted* (most labels) or *quality-weighted* (each label
  counts by its labeler's `user_quality_score`; labelers with `-1`, i.e. not enough gold data, are ignored, and a
  statement with no scored labelers falls back to unweighted). Ties go to the alphabetically first label.
- The **legend** labels are toggle buttons (a filled button with a ✓ is selected). Clicking one selects every
  statement whose consensus square has that label and, with *also select labelers whose most chosen label
  matches* on, every labeler whose most chosen label is that label. Clicking it again deselects those nodes.
- The **Edges** dropdown next to *Reset Selections* decides which edges count as selected (highlighted, and kept
  by *Hide Unselected*): *either end selected* (default), or *both ends selected*, where an edge must lead to a
  selected statement when any statements are selected and come from a selected labeler when any labelers are
  selected. For example, with the NFS legend button on and *both ends*, only edges from the matching labelers
  into NFS-consensus statements remain.

## Remembered settings (cookie)

The app remembers your view in a browser cookie named `bigava_config`, so a reload or later visit restores it:

- what is remembered: LHS/RHS sorting, consensus mode, thresholds, *Omit Skips*, time and date-time ranges,
  target sample dataset, zoom, *Hide Unselected*, the *Edges* rule, selected nodes and legend toggles. DB/API settings and the
  join query are **not** stored (the query alone exceeds the ~4KB cookie limit, and the server's env file should
  decide them).
- it is saved automatically whenever one of those changes, and removed when everything is back to defaults.
  It expires after 180 days and is scoped to the app's path (e.g. `/bigava`).
- to stay within the size limit, only nodes you clicked yourself are stored; nodes selected through the legend
  are not stored individually but re-selected from the stored legend toggles on the next load. If the
  hand-picked nodes alone would still exceed the limit (roughly 250 statements or 200 labelers), they are dropped
  from the cookie with a console warning.
- **Reset saved settings** (top of the Configuration drawer) deletes the cookie and restores the defaults.

**Forced refresh on new versions:** the cookie stores the commit SHA of the build that wrote it. When the
deployed UI was built from a different commit, the cookie is discarded on load and the defaults are used. The
SHA comes from `REACT_APP_GIT_SHA` at build time (`dev` when unset). The UI container cannot see the repository's
`.git`, so `docker-compose.yml` passes `REACT_APP_GIT_SHA: ${GIT_SHA:-dev}`; when deploying run

```
export GIT_SHA=$(git rev-parse HEAD)
docker compose up -d   # the react-d3 service rebuilds the UI on start
```

Uncommitted changes don't change the SHA, so remembered settings survive local edits until the next commit is
deployed.

References:
  - https://observablehq.com/@sophietalbot/bipartite-graph-of-virtual-water-trade-wheat/2
  - https://observablehq.com/@snowirbix/work-in-progress
