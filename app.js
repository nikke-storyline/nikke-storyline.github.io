const QUEST_TAGS = new Set(["세르반", "미니게임", "카세트테이프", "유실물"]);

// Side-quest/extra reminders highlighted on storyline view (hidden on releases view).
// 랩칠리언 is a BlaBla side quest through Chapter 18, then a regular story tag after.
function isQuestTag(tag, item) {
  if (QUEST_TAGS.has(tag)) return true;
  if (tag === "랩칠리언") {
    const m = /^CHAPTER\.(\d+)$/.exec(item.category || "");
    return m !== null && Number(m[1]) <= 18;
  }
  return false;
}

function isMilestoneTag(tag) {
  return tag === "신년" || /^\d+(\.\d+)?주년$/.test(tag);
}

// 3-column lanes (releases view): EVENT | CHAPTER.xx | everything else.
function laneOf(category = "") {
  if (category === "EVENT") return "event";
  if (category.startsWith("CHAPTER")) return "chapter";
  return "other";
}

function isReleaseItem(item) {
  const cat = item.category || "";
  return (
    cat.startsWith("CHAPTER") ||
    cat === "EVENT" ||
    cat === "SIDE STORY" ||
    cat === "PICKUP" ||
    cat === "LIBERATION"
  );
}

// "2022-11-04" -> <span>2022</span>-11-04, followed by a rule (CSS).
function dateSeparator(release, row) {
  const sep = document.createElement("div");
  sep.className = "date-sep";
  sep.style.setProperty("--row", row);

  const [year, ...rest] = release.split("-");
  const yearEl = document.createElement("span");
  yearEl.className = "date-sep-year";
  yearEl.textContent = year;
  sep.append(yearEl, rest.length ? `-${rest.join("-")}` : "");
  return sep;
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Failed to load ${path} (${response.status})`);
  }
  return response.json();
}

function buildPane(item, lane, row, { showQuestTags }) {
  const pane = document.createElement("div");
  pane.className = `pane colored-corners pane--${lane}`;
  pane.style.setProperty("--row", row);

  const img = document.createElement("img");
  img.className = "pane-thumbnail";
  img.src = item.thumbnail || "";
  img.alt = item.text ? `${item.category || ""} ${item.text}`.trim() : "Thumbnail";
  img.loading = "lazy"; // Helpful when rendering hundreds of panes

  const meta = document.createElement("div");
  meta.className = "pane-meta";

  const categoryEl = document.createElement("div");
  categoryEl.className = "pane-category";
  categoryEl.textContent = item.category ?? "";

  const textEl = document.createElement("div");
  textEl.className = "pane-text";
  textEl.textContent = item.text ?? "";

  meta.append(categoryEl, textEl);

  const tags = (item.comment || []).filter((t) => showQuestTags || !isQuestTag(t, item));
  if (tags.length) {
    const commentEl = document.createElement("div");
    commentEl.className = "pane-comment";
      for (const tag of tags) {
        const tagEl = document.createElement("span");
        if (isQuestTag(tag, item)) {
          tagEl.className = "pane-tag pane-tag--highlight";
        } else if (isMilestoneTag(tag)) {
          tagEl.className = "pane-tag pane-tag--milestone";
        } else {
          tagEl.className = "pane-tag";
        }
        tagEl.textContent = `#${tag}`;
        commentEl.append(tagEl);
      }
    meta.append(commentEl);
  }

  pane.append(img, meta);
  return pane;
}

function renderReleases(grid, items) {
  const fragment = document.createDocumentFragment();
  let row = 0;
  let lastRelease = null;

  for (const item of items) {
    if (item.release && item.release !== lastRelease) {
      fragment.appendChild(dateSeparator(item.release, ++row));
      lastRelease = item.release;
    }
    fragment.appendChild(buildPane(item, laneOf(item.category), ++row, { showQuestTags: false }));
  }

  grid.replaceChildren(fragment);
}

// Each storyline row is [requiredId | null, recommendedId | null].
// Cards span 2 half-row tracks so left/right columns interleave by half a card.
function renderStoryline(grid, catalog, rows) {
  const fragment = document.createDocumentFragment();
  let col1End = 1;
  let col2End = 1;

  for (const [reqId, recId] of rows) {
    const req = reqId ? catalog[reqId] : null;
    const rec = recId ? catalog[recId] : null;
    if (reqId && !req) console.warn(`Unknown catalog id in storyline.json: ${reqId}`);
    if (recId && !rec) console.warn(`Unknown catalog id in storyline.json: ${recId}`);

    if (req) {
      const r1 = Math.max(col1End, col2End - 1);
      fragment.appendChild(buildPane(req, "required", r1, { showQuestTags: true }));
      col1End = r1 + 2;
    }
    if (rec) {
      const r2 = Math.max(col2End, col1End - 1);
      fragment.appendChild(buildPane(rec, "recommended", r2, { showQuestTags: true }));
      col2End = r2 + 2;
    }
  }

  grid.replaceChildren(fragment);
}

async function init() {
  const grid = document.querySelector(".grid");
  if (!grid) return;

  const view = document.body.dataset.view || "storyline";

  try {
    if (view === "releases") {
      const catalog = await fetchJson("data/catalog.json");
      const items = Object.values(catalog)
        .filter(isReleaseItem)
        .sort((a, b) => (a.release || "").localeCompare(b.release || ""));
      renderReleases(grid, items);
    } else {
      const [catalog, rows] = await Promise.all([
        fetchJson("data/catalog.json"),
        fetchJson("data/storyline.json"),
      ]);
      renderStoryline(grid, catalog, rows);
    }
  } catch (err) {
    console.error(err);
    grid.innerHTML = `<p class="grid-status">스토리 데이터를 불러오지 못했습니다.</p>`;
  }
}

init();
