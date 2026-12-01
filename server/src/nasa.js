const KEY = process.env.NASA_API_KEY || "DEMO_KEY";
const TTL = 30 * 60 * 1000;
const TOPICS = [
  "Eagle Nebula Hubble",
  "crab nebula",
  "andromeda galaxy",
  "carina nebula",
  "Jupiter Great Red Spot",
  "saturn rings",
  "perseverance mars",
  "europa clipper",
  "orion nebula",
  "earth from space",
];

let cache = null;
let cachedAt = 0;

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function plain(text) {
  return String(text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function realImage(url) {
  return Boolean(url) && !/nasa-logo|wp-content\/themes/i.test(url);
}

const VIDEO = /video|visualisation|visualization|animation|\b3-d\b|\b3d\b|clip/i;

async function stillUrl(href) {
  const small = href.replace(/~(thumb|medium|large)\./, "~small.");
  const thumb = href.replace(/~(small|medium|large)\./, "~thumb.");
  for (const url of [...new Set([small, href, thumb])]) {
    if (!realImage(url)) continue;
    const head = await fetch(url, { method: "HEAD" });
    const length = Number(head.headers.get("content-length") || 0);
    const type = head.headers.get("content-type") || "";
    if (head.ok && type.startsWith("image/") && length > 20000) return url;
  }
  return "";
}

async function fromLibrary(query) {
  const response = await fetch(`https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image`);
  if (!response.ok) throw new Error(`NASA Image Library ${response.status}`);
  const data = await response.json();
  const items = (data.collection?.items || []).slice(0, 6);
  for (const item of items) {
    const meta = item.data?.[0] || {};
    const href = item.links?.[0]?.href || "";
    if (!realImage(href)) continue;
    if (VIDEO.test(`${meta.title || ""} ${meta.description || ""}`)) continue;
    const image = await stillUrl(href);
    if (!image) continue;
    return {
      id: `NASA-${meta.nasa_id || query}`,
      title: meta.title || query,
      description: plain(meta.description).slice(0, 700),
      source: meta.center ? `NASA / ${meta.center}` : "NASA Image Library",
      date: String(meta.date_created || "").slice(0, 10),
      image,
      hdurl: image,
      tone: "gold",
    };
  }
  return null;
}

async function fromApod() {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 8);
  const url = `https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(KEY)}&start_date=${iso(start)}&end_date=${iso(end)}`;
  const response = await fetch(url);
  if (!response.ok) return [];
  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row.media_type === "image" && realImage(row.hdurl || row.url))
    .map((row) => ({
      id: `APOD-${row.date}`,
      title: row.title,
      description: plain(row.explanation).slice(0, 700),
      source: row.copyright ? `NASA APOD / ${row.copyright}` : "NASA APOD",
      date: row.date,
      image: row.url,
      hdurl: row.hdurl || row.url,
      tone: "gold",
    }));
}

async function gallery() {
  if (cache && Date.now() - cachedAt < TTL) return { photos: cache, cached: true, at: new Date(cachedAt).toISOString() };
  const [apod, library] = await Promise.all([
    fromApod().catch(() => []),
    Promise.all(TOPICS.map((topic) => fromLibrary(topic).catch(() => null))),
  ]);
  const seen = new Set();
  const photos = [...apod, ...library.filter(Boolean)].filter((photo) => {
    if (!photo?.image || seen.has(photo.id)) return false;
    seen.add(photo.id);
    return true;
  });
  if (!photos.length) throw new Error("NASA не вернул снимки");
  cache = photos;
  cachedAt = Date.now();
  return { photos, cached: false, at: new Date(cachedAt).toISOString() };
}

let eventCache = null;
let eventCachedAt = 0;

const CAD_MONTHS = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};
const AU_KM = 149597870.7;

function cadDate(value) {
  const [day, clock] = String(value).split(" ");
  const [year, month, date] = day.split("-");
  return `${year}-${CAD_MONTHS[month] || "01"}-${date}`;
}

async function skyEvents() {
  if (eventCache && Date.now() - eventCachedAt < TTL) return { events: eventCache, cached: true };
  const start = new Date();
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 21);
  const url = `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${iso(start)}&date-max=${iso(end)}&dist-max=0.05&sort=dist&limit=40`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`NASA JPL ${response.status}`);
  const data = await response.json();
  const fields = data.fields || [];
  const closest = new Map();
  (data.data || []).forEach((row) => {
    const item = Object.fromEntries(fields.map((field, index) => [field, row[index]]));
    const date = cadDate(item.cd);
    const dist = Number(item.dist);
    const current = closest.get(date);
    if (!current || dist < current.dist) closest.set(date, { ...item, date, dist });
  });
  const events = [...closest.values()]
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((item) => {
      const km = Math.round(item.dist * AU_KM);
      const speed = Math.round(Number(item.v_rel) * 3600);
      return {
        id: `JPL-${item.des}-${item.date}`,
        date: item.date,
        title: `Сближение ${item.des}`,
        description: `NASA/JPL: астероид ${item.des} проходит в ${km.toLocaleString("ru-RU")} км от Земли, скорость ${speed.toLocaleString("ru-RU")} км/ч.`,
        category: item.dist < 0.02 ? "близкое сближение" : "астероид NASA",
      };
    });
  if (!events.length) throw new Error("NASA не вернул события");
  eventCache = events;
  eventCachedAt = Date.now();
  return { events, cached: false };
}

module.exports = { gallery, skyEvents };
