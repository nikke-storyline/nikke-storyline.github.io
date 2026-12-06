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

function buildPane(item, lane, row, { showExtras }) {
  const pane = document.createElement("div");
  pane.className = `pane pane--${lane}`;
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
  const textTrack = document.createElement("span");
  textTrack.className = "pane-text-track";
  const textCopy = document.createElement("span");
  textCopy.className = "pane-text-copy";
  textCopy.textContent = item.text ?? "";
  textTrack.append(textCopy);
  textEl.append(textTrack);

  meta.append(categoryEl, textEl);

  const tags = item.tags || [];
  const extras = showExtras ? item.extras || [] : [];
  if (tags.length || extras.length) {
    const commentEl = document.createElement("div");
    commentEl.className = "pane-comment";

    for (const tag of tags) {
      const tagEl = document.createElement("span");
      tagEl.className = isMilestoneTag(tag) ? "pane-tag pane-tag--milestone" : "pane-tag";
      tagEl.textContent = `#${tag}`;
      commentEl.append(tagEl);
    }

    for (const extra of extras) {
      const tagEl = document.createElement("span");
      tagEl.className = "pane-tag pane-tag--highlight";
      tagEl.textContent = `#${extra}`;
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
    fragment.appendChild(buildPane(item, laneOf(item.category), ++row, { showExtras: false }));
  }

  grid.replaceChildren(fragment);
  syncMarquees(grid);
}

// Continuous one-way left ticker only on titles that overflow their box.
function syncMarquees(root = document) {
  for (const textEl of root.querySelectorAll(".pane-text")) {
    const track = textEl.firstElementChild;
    const firstCopy = track?.firstElementChild;
    if (!firstCopy) continue;

    // Remove any previous clone before measuring natural single-copy width.
    while (track.children.length > 1) track.lastElementChild.remove();
    textEl.classList.remove("is-overflowing");

    const singleWidth = firstCopy.scrollWidth;
    const boxWidth = textEl.clientWidth;
    if (singleWidth > boxWidth + 1) {
      const clone = firstCopy.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      track.append(clone);
      // Gap = full boxWidth so copy 2 enters the right edge only after copy 1 fully exits left.
      textEl.style.setProperty("--marquee-gap", `${boxWidth}px`);
      textEl.style.setProperty("--marquee-dur", `${((singleWidth + boxWidth) / 44).toFixed(2)}s`);
      textEl.classList.add("is-overflowing");
    }
  }
}

// Flat list: "*id" = required (col 1), "id" = recommended (col 2), or { id, required, ...overrides }.
// Cards span 2 half-row tracks so left/right columns interleave by half a card.
function renderStoryline(grid, catalog, entries) {
  const fragment = document.createDocumentFragment();
  let col1End = 1;
  let col2End = 1;

  for (const entry of entries) {
    let id, required, overrides;
    if (typeof entry === "string") {
      required = entry.startsWith("*");
      id = required ? entry.slice(1) : entry;
      overrides = null;
    } else {
      ({ id, required = false, ...overrides } = entry);
    }

    const base = catalog[id];
    if (!base) {
      console.warn(`Unknown catalog id in storyline.json: ${id}`);
      continue;
    }

    // Nikke pickup/liberation entries represent bond stories in the storyline view.
    const isNikke = base.category === "PICKUP" || base.category === "LIBERATION";
    const item = {
      ...base,
      ...(isNikke ? { category: "BOND" } : null),
      ...overrides,
    };

    if (required) {
      const r1 = Math.max(col1End, col2End - 1);
      fragment.appendChild(buildPane(item, "required", r1, { showExtras: true }));
      col1End = r1 + 2;
    } else {
      const r2 = Math.max(col2End, col1End - 1);
      fragment.appendChild(buildPane(item, "recommended", r2, { showExtras: true }));
      col2End = r2 + 2;
    }
  }

  grid.replaceChildren(fragment);
  syncMarquees(grid);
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
      const [catalog, entries] = await Promise.all([
        fetchJson("data/catalog.json"),
        fetchJson("data/storyline.json"),
      ]);
      renderStoryline(grid, catalog, entries);
    }
  } catch (err) {
    console.error(err);
    grid.innerHTML = `<p class="grid-status">스토리 데이터를 불러오지 못했습니다.</p>`;
  }
}

init();
document.fonts?.ready.then(() => syncMarquees());
window.addEventListener("resize", () => syncMarquees());
