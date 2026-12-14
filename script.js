const STORAGE_KEY = 'sekai-note-records-v1';
const THEME_KEY = 'prskive-theme';
const DIFFICULTIES = ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'MASTER', 'APPEND'];
const UNAVAILABLE_APPEND_TITLES = new Set([
  '初音ミクの激唱',
  'プロセカULTIMATE楽曲メドレー',
  '周年記念高難易度書き下ろし楽曲メドレー'
]);
const UNAVAILABLE_MUSIC_TITLES = new Set([
  'MASTER高難易度楽曲メドレー',
  '幽玄ノ乱'
]);
const isUnavailableChart = (title, difficulty) => UNAVAILABLE_MUSIC_TITLES.has(title) ||
  (difficulty === 'APPEND' && UNAVAILABLE_APPEND_TITLES.has(title));
const COLORS = ['#65cfbf', '#80c9e4', '#f3c17b', '#a99aea', '#ed9fbf', '#7b8bbd'];
const $ = (selector) => document.querySelector(selector);
const numberFormat = new Intl.NumberFormat('ko-KR');
const legacyRecords = loadRecords();
let records = [];
let currentUser = null;
let authVersion = 0;
const RATING_MODES = [null, 'MASTER', 'APPEND'];
const RATING_TIERS = [
  { id: 'gold', name: '골드', ratio: 0 },
  { id: 'platinum', name: '플래티넘', ratio: 0.8 },
  { id: 'diamond', name: '다이아몬드', ratio: 0.88 },
  { id: 'master', name: '마스터', ratio: 0.94 },
  { id: 'grandmaster', name: '그랜드마스터', ratio: 0.98 },
  { id: 'prism', name: '프리즘', ratio: 0.99 }
];
let ratingModeIndex = 0;
const RECORDS_PER_PAGE = 5;
let recordPage = 1;
let catalogCharts = [];
let catalogDifficulty = 'MASTER';
let catalogLevel = null;
let balanceJudgments = false;
let judgmentNoteLimit = 0;

function rememberJudgments() {
  JUDGMENTS.forEach(key => {
    const input = $(`#judgment-${key}`);
    input.dataset.previousValue = input.value;
  });
}

function applyTheme(theme, persist = false) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const toggle = $('#theme-toggle');
  const label = dark ? '라이트모드 켜기' : '다크모드 켜기';
  toggle.setAttribute('aria-label', label);
  toggle.setAttribute('title', label);
  toggle.setAttribute('aria-pressed', String(dark));
  $('#theme-icon').textContent = dark ? '☀' : '☾';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#10151f' : '#f7f8fc';
  if (persist) {
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); }
    catch (error) { console.warn('테마 설정을 저장하지 못했습니다.', error); }
  }
}

function loadRecords() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) {
      const data = JSON.parse(stored);
      if (Array.isArray(data)) return data.filter(isRecord);
    }
  } catch (error) { console.warn('기록을 불러오지 못했습니다.', error); }
  return [];
}

function isRecord(record) {
  return record && typeof record.id === 'string' && typeof record.title === 'string' &&
    DIFFICULTIES.includes(record.difficulty) &&
    (record.level === undefined || Number.isInteger(record.level));
}

async function saveRecord(record) {
  const { error } = await window.prskiveClient.from('play_records').upsert({
    id: record.id, user_id: currentUser.id, record
  }, { onConflict: 'user_id,id' });
  if (error) throw error;
}
async function removeStoredDuplicates(source, userId) {
  const keepIds = new Set(uniqueRecords(source).map(record => record.id));
  const duplicateIds = source.filter(record => !keepIds.has(record.id)).map(record => record.id);
  if (!duplicateIds.length) return source;
  const { error } = await window.prskiveClient.from('play_records').delete()
    .in('id', duplicateIds).eq('user_id', userId);
  if (error) throw error;
  return source.filter(record => keepIds.has(record.id));
}
async function handleAuthState(user) {
  const version = ++authVersion;
  currentUser = user;
  records = [];
  if ($('#record-dialog').open) $('#record-dialog').close();
  render();
  $('#auth-panel').hidden = Boolean(user);
  $('#signout-button').hidden = !user;
  $('#auth-user-label').textContent = user?.email || '로그인 필요';
  $('#import-records').hidden = true;
  if (!user) return;
  const { data, error } = await window.prskiveClient.from('play_records').select('record,created_at').eq('user_id', user.id);
  if (version !== authVersion) return;
  if (error) { $('#auth-panel').hidden = false; $('#auth-message').textContent = `기록을 불러오지 못했습니다: ${error.message}`; return; }
  const loaded = data.map(row => ({ ...row.record, savedAt: row.record.savedAt || row.created_at })).filter(isRecord);
  let cleaned = loaded;
  try { cleaned = await removeStoredDuplicates(loaded, user.id); }
  catch (cleanupError) {
    if (version === authVersion) alert(`중복 기록을 정리하지 못했습니다: ${cleanupError.message}`);
  }
  if (version !== authVersion) return;
  records = cleaned;
  render();
  $('#import-records').hidden = !legacyRecords.length;
}
window.handleAuthState = handleAuthState;

const JUDGMENTS = ['perfect', 'great', 'good', 'bad', 'miss'];
function ratingFor(record) {
  if (!Number.isInteger(record.level) || record.level < 1 || record.level > 50 ||
    !record.judgments || JUDGMENTS.some(key => !Number.isInteger(record.judgments[key]) || record.judgments[key] < 0)) return null;
  const { perfect, great, good, bad, miss } = record.judgments;
  const total = perfect + great + good + bad + miss;
  if (!total) return null;
  const accuracy = (perfect + great * 0.7 + good * 0.4 + bad * 0.2) / total;
  return record.level * accuracy ** 2 + (perfect === total ? 0.5 : 0);
}
function isAllPerfect(record) {
  const judgments = record.judgments;
  return ratingFor(record) !== null && judgments.perfect > 0 &&
    judgments.great === 0 && judgments.good === 0 && judgments.bad === 0 && judgments.miss === 0;
}
function isFullCombo(record) {
  const judgments = record.judgments;
  return ratingFor(record) !== null && judgments.great > 0 &&
    judgments.good === 0 && judgments.bad === 0 && judgments.miss === 0;
}
function addAchievementBadge(container, record) {
  if (isAllPerfect(record)) container.append(createElement('span', 'ap-badge', 'AP!'));
  else if (isFullCombo(record)) container.append(createElement('span', 'fc-badge', 'FC!'));
}
function recordKey(record) {
  return `${record.title.trim().toLocaleLowerCase()}\u0000${record.difficulty}`;
}
function uniqueRecords(source = records) {
  const unique = new Map();
  source.forEach(record => {
    const key = recordKey(record);
    const previous = unique.get(key);
    if (!previous || (ratingFor(record) ?? -Infinity) > (ratingFor(previous) ?? -Infinity) ||
      (ratingFor(record) === ratingFor(previous) && (Date.parse(record.savedAt) || 0) > (Date.parse(previous.savedAt) || 0))) {
      unique.set(key, record);
    }
  });
  return [...unique.values()];
}
function bestRecords() {
  return uniqueRecords().filter(record => !isUnavailableChart(record.title, record.difficulty) && ratingFor(record) !== null)
    .sort((a, b) => ratingFor(b) - ratingFor(a));
}
function currentRating(difficulty = null) {
  const top = bestRecords().filter(record => difficulty === null || record.difficulty === difficulty).slice(0, 30);
  return top.length === 30 ? top.reduce((sum, record) => sum + ratingFor(record), 0) / 30 : null;
}

function theoreticalTopCharts(mode) {
  const uniqueCharts = new Map();
  catalogCharts.filter(chart => mode === null || chart.difficulty === mode).forEach(chart => {
    const key = recordKey(chart);
    if (!uniqueCharts.has(key) || chart.level > uniqueCharts.get(key).level) uniqueCharts.set(key, chart);
  });
  return [...uniqueCharts.values()].sort((a, b) => b.level - a.level).slice(0, 30);
}

function theoreticalRating(mode) {
  const topCharts = theoreticalTopCharts(mode);
  return topCharts.length === 30 ? topCharts.reduce((sum, chart) => sum + chart.level, 0) / 30 + 0.5 : null;
}

function judgmentRequirement(chart, required) {
  if (required > chart.level - 1e-9) return { apNeeded: true, greatLimit: 0 };
  const greatLimit = Math.min(chart.notes,
    Math.max(0, Math.floor(chart.notes * (1 - Math.sqrt(Math.max(0, required) / chart.level)) / 0.3 + 1e-9)));
  return { apNeeded: greatLimit === 0, greatLimit };
}

function ratingCandidates(mode, target, top) {
  const topByKey = new Map(top.map(record => [recordKey(record), record]));
  const existingByKey = new Map(bestRecords().map(record => [recordKey(record), record]));
  const total = top.reduce((sum, record) => sum + ratingFor(record), 0);
  const lowest = ratingFor(top[29]);
  const uniqueCharts = new Map();
  catalogCharts.filter(chart => mode === null || chart.difficulty === mode).forEach(chart => {
    const key = recordKey(chart);
    if (!uniqueCharts.has(key) || chart.level > uniqueCharts.get(key).level) uniqueCharts.set(key, chart);
  });
  return [...uniqueCharts.values()].map(chart => {
    const key = recordKey(chart);
    const current = topByKey.get(key);
    const existing = existingByKey.get(key);
    const replaced = current ? ratingFor(current) : lowest;
    const required = target * 30 - (total - replaced);
    const maximum = chart.level + 0.5;
    const gain = Math.max(0, (maximum - replaced) / 30);
    if (maximum <= (existing ? ratingFor(existing) : -Infinity) + 1e-9 || gain <= 1e-9) return null;
    const canReach = maximum + 1e-9 >= required;
    return { chart, existing: Boolean(existing), canReach, replaced, gain,
      ...judgmentRequirement(chart, required) };
  }).filter(Boolean);
}

function renderRatingTier(mode, rating, modeRecords) {
  const card = $('.rating-card');
  const tierLabel = $('#rating-tier-label');
  const panel = $('#rating-next-panel');
  const theory = theoreticalRating(mode);
  if (rating === null || theory === null) {
    delete card.dataset.tier;
    tierLabel.hidden = true;
    panel.hidden = true;
    return;
  }
  const ratio = rating / theory;
  const tierIndex = RATING_TIERS.reduce((index, tier, current) => ratio + 1e-10 >= tier.ratio ? current : index, 0);
  const tier = RATING_TIERS[tierIndex];
  card.dataset.tier = tier.id;
  tierLabel.textContent = tier.name;
  tierLabel.hidden = false;
  panel.hidden = false;
  const list = $('#rating-next-list');
  list.replaceChildren();
  if (tierIndex === RATING_TIERS.length - 1) {
    const remaining = Math.max(0, theory - rating);
    $('#rating-next-title').textContent = remaining < 1e-9 ? '이론치 달성' : '이론치까지';
    $('#rating-next-gap').textContent = remaining < 1e-9 ? '완료' : `+${(Math.ceil((remaining - 1e-10) * 100) / 100).toFixed(2)}`;
    $('#rating-next-detail').textContent = `현재 ${rating.toFixed(2)} → 이론치 ${theory.toFixed(2)} · 상위 30개 채보 AP 기준`;
    $('#rating-next-note').hidden = remaining < 1e-9;
    $('#rating-next-note').textContent = '이론치에 포함될 수 있는 채보 중 아직 AP가 아닌 곡을 낮은 레벨부터 표시합니다.';
    if (remaining < 1e-9) return;
    const floor = theoreticalTopCharts(mode)[29].level;
    const idealCandidates = ratingCandidates(mode, theory, modeRecords.slice(0, 30))
      .filter(candidate => candidate.chart.level >= floor)
      .sort((a, b) => a.chart.level - b.chart.level || Number(b.existing) - Number(a.existing) || b.gain - a.gain);
    const seenTitles = new Set();
    idealCandidates.forEach(candidate => {
      if (list.children.length >= 3 || seenTitles.has(candidate.chart.title)) return;
      seenTitles.add(candidate.chart.title);
      const item = createElement('div', 'rating-next-item');
      item.append(makeAlbum(list.children.length, candidate.chart));
      const info = createElement('div', 'rating-next-song');
      info.append(createElement('strong', '', candidate.chart.title),
        createElement('span', '', `${candidate.chart.difficulty} · Lv.${candidate.chart.level} · ${candidate.existing ? '기존 기록 개선' : '새 채보 기록'}`));
      item.append(info, createElement('b', '', 'AP 목표'));
      list.append(item);
    });
    return;
  }
  $('#rating-next-note').hidden = false;
  $('#rating-next-note').textContent = '낮은 곡 레벨부터 추천하며, 같은 레벨에서는 허용되는 GREAT가 많은 곡을 우선합니다. GOOD·BAD·MISS는 0개를 가정합니다.';
  const next = RATING_TIERS[tierIndex + 1];
  const target = theory * next.ratio;
  const gap = Math.max(0.01, Math.ceil((target - rating - 1e-10) * 100) / 100);
  $('#rating-next-title').textContent = `다음 등급 · ${next.name}`;
  $('#rating-next-gap').textContent = `+${gap.toFixed(2)}`;
  const displayedTarget = Math.ceil((target - 1e-10) * 100) / 100;
  $('#rating-next-detail').textContent = `현재 ${rating.toFixed(2)} → 목표 ${displayedTarget.toFixed(2)} (${Math.round(next.ratio * 100)}%) · 이론치 ${theory.toFixed(2)}`;
  const top = modeRecords.slice(0, 30);
  const candidates = ratingCandidates(mode, target, top);
  const single = candidates.filter(candidate => candidate.canReach).sort((a, b) =>
    a.chart.level - b.chart.level || Number(a.apNeeded) - Number(b.apNeeded) ||
    b.greatLimit - a.greatLimit || Number(b.existing) - Number(a.existing));
  const multiGoal = Math.max(0.01, (target - rating) / 3);
  const multi = candidates.map(candidate => {
    const goal = Math.min(multiGoal, candidate.gain);
    return { ...candidate, goal, useful: candidate.gain + 1e-9 >= multiGoal,
      ...judgmentRequirement(candidate.chart, candidate.replaced + goal * 30) };
  }).sort((a, b) => Number(b.useful) - Number(a.useful) || a.chart.level - b.chart.level ||
    Number(a.apNeeded) - Number(b.apNeeded) || b.greatLimit - a.greatLimit || b.gain - a.gain);
  const options = single.length ? single : multi;
  const seenTitles = new Set();
  options.forEach(candidate => {
    if (list.children.length >= 3 || seenTitles.has(candidate.chart.title)) return;
    seenTitles.add(candidate.chart.title);
    const item = createElement('div', 'rating-next-item');
    item.append(makeAlbum(list.children.length, candidate.chart));
    const info = createElement('div', 'rating-next-song');
    info.append(createElement('strong', '', candidate.chart.title),
      createElement('span', '', `${candidate.chart.difficulty} · Lv.${candidate.chart.level} · ${candidate.existing ? '기존 기록 개선' : '새 채보 기록'}`));
    const requirement = single.length
      ? candidate.apNeeded ? 'AP 필요' : `GREAT ${numberFormat.format(candidate.greatLimit)}개 이하`
      : candidate.apNeeded ? `AP 시 +${candidate.gain.toFixed(3)}`
        : `GREAT ${numberFormat.format(candidate.greatLimit)}개 이하 · +${candidate.goal.toFixed(3)}`;
    item.append(info, createElement('b', '', requirement));
    list.append(item);
  });
  if (!single.length) $('#rating-next-detail').textContent += ' · 한 곡만으로는 어려워 여러 곡을 개선해야 합니다.';
}

function renderSummary() {
  const best = bestRecords();
  const mode = RATING_MODES[ratingModeIndex];
  const modeLabel = mode || '통합';
  const modeRecords = best.filter(record => mode === null || record.difficulty === mode);
  const rating = currentRating(mode);
  $('#rating-mode-label').textContent = `${modeLabel} 레이팅 · ${mode === null ? '모든 난이도' : `${mode}만`}`;
  $('#rating-mode-description').textContent = `${mode === null ? '모든 난이도' : mode}의 최고 기록 중 상위 30개 채보 평균`;
  $('#rating-value').textContent = rating === null ? '—' : rating.toFixed(2);
  $('#rating-progress-label').textContent = rating === null ? `기록 ${Math.min(modeRecords.length, 30)}/30개 · 30개를 채우면 표시` : '30/30개 채보 완료';
  renderRatingTier(mode, rating, modeRecords);
  const ratingSwitch = $('#rating-switch');
  ratingSwitch.style.setProperty('--active-index', ratingModeIndex);
  ratingSwitch.dataset.ratingMode = mode || 'ALL';
  ratingSwitch.querySelectorAll('[data-rating-mode]').forEach(button => {
    const selected = Number(button.dataset.ratingMode) === ratingModeIndex;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const recordedCharts = uniqueRecords().length;
  $('#song-count').innerHTML = `${recordedCharts}<span>개</span>`;
  $('#record-heading-count').textContent = recordedCharts;
  $('#rated-count').innerHTML = `${best.length}<span>개</span>`;
}

function createElement(tag, className, textValue) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (textValue !== undefined) element.textContent = textValue;
  return element;
}

function makeAlbum(index, song) {
  const album = createElement('span', `album ${['', 'pink', 'yellow'][index % 3]}`, '♫');
  album.setAttribute('aria-hidden', 'true');
  const chart = song?.jacket ? song : catalogCharts.find(item =>
    item.title === song?.title && item.difficulty === song?.difficulty);
  if (chart?.jacket && /^jacket_[a-z0-9_]+$/.test(chart.jacket)) {
    const image = createElement('img');
    image.referrerPolicy = 'no-referrer';
    image.src = `https://storage.sekai.best/sekai-jp-assets/music/jacket/${chart.jacket}/${chart.jacket}.webp`;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove(), { once: true });
    album.append(image);
  }
  return album;
}

function renderTopRecords() {
  const container = $('#top-records');
  container.replaceChildren();
  const top = bestRecords().slice(0, 5);
  if (!top.length) {
    container.append(createElement('div', 'empty-state', '곡 레벨과 판정을 기록하면 상위 곡이 여기에 나타납니다.'));
    return;
  }
  top.forEach((record, index) => {
    const row = createElement('div', 'top-record-item');
    const rank = createElement('span', `rank ${index < 3 ? 'rank-medal' : ''}`, ['🥇', '🥈', '🥉'][index] || String(index + 1));
    rank.setAttribute('aria-label', `${index + 1}위`);
    rank.title = `${index + 1}위`;
    row.append(rank, makeAlbum(index, record));
    const title = createElement('div', 'record-title');
    title.append(createElement('strong', '', record.title), createElement('small', '', `${record.difficulty} · Lv.${record.level}`));
    const value = createElement('span', 'top-score', ratingFor(record).toFixed(2));
    addAchievementBadge(value, record);
    row.append(title, value);
    container.append(row);
  });
}

function renderDifficultyChart() {
  const container = $('#difficulty-chart');
  container.replaceChildren();
  const chartTitles = DIFFICULTIES.map(name => new Set(catalogCharts.filter(chart => chart.difficulty === name)
    .map(chart => chart.title.trim().toLocaleLowerCase())));
  const counts = DIFFICULTIES.map((name, index) => new Set(records.filter(record => record.difficulty === name &&
    chartTitles[index].has(record.title.trim().toLocaleLowerCase()))
    .map(record => record.title.trim().toLocaleLowerCase())).size);
  DIFFICULTIES.forEach((name, index) => {
    const row = createElement('div', 'difficulty-row');
    const bar = createElement('div', 'bar');
    const fill = createElement('span');
    fill.style.width = `${chartTitles[index].size ? counts[index] / chartTitles[index].size * 100 : 0}%`;
    fill.style.background = COLORS[index];
    bar.append(fill);
    row.append(createElement('span', '', name), bar,
      createElement('b', '', catalogCharts.length ? `${counts[index]} / ${chartTitles[index].size}` : '… / …'));
    container.append(row);
  });
}

function renderRecords() {
  const visibleRecords = uniqueRecords();
  const query = $('#search-input').value.trim().toLocaleLowerCase();
  const difficulty = $('#difficulty-filter').value;
  const levelFilter = $('#record-level-filter');
  const availableLevels = [...new Set(visibleRecords.filter(record => difficulty === 'all' || record.difficulty === difficulty)
    .map(record => record.level).filter(Number.isInteger))].sort((a, b) => b - a);
  const selectedLevel = levelFilter.value;
  levelFilter.replaceChildren(new Option('전체', 'all'), ...availableLevels.map(level => new Option(`Lv.${level}`, String(level))));
  levelFilter.value = availableLevels.some(level => String(level) === selectedLevel) ? selectedLevel : 'all';
  const level = levelFilter.value;
  const filtered = visibleRecords.filter(record => record.title.toLocaleLowerCase().includes(query) &&
    (difficulty === 'all' || record.difficulty === difficulty) && (level === 'all' || record.level === Number(level)));
  const sort = $('#record-sort').value;
  const byNewest = (a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0);
  filtered.sort((a, b) => sort === 'level-desc' ? b.level - a.level || byNewest(a, b)
    : sort === 'level-asc' ? a.level - b.level || byNewest(a, b) : byNewest(a, b));
  const pageCount = Math.ceil(filtered.length / RECORDS_PER_PAGE);
  recordPage = Math.min(Math.max(recordPage, 1), Math.max(pageCount, 1));
  const pagination = $('#record-pagination');
  pagination.hidden = pageCount <= 1;
  const pageSelect = $('#record-page-select');
  if (pageSelect.options.length !== pageCount) {
    pageSelect.replaceChildren(...Array.from({ length: pageCount }, (_, index) => new Option(String(index + 1), String(index + 1))));
  }
  pageSelect.value = String(recordPage);
  $('#record-page-status').textContent = `${recordPage} / ${pageCount} 페이지 · ${filtered.length}개`;
  $('#record-prev').disabled = recordPage === 1;
  $('#record-next').disabled = recordPage === pageCount;
  const container = $('#records-list');
  container.replaceChildren();
  if (!filtered.length) {
    const empty = createElement('div', 'empty-state');
    empty.append(createElement('strong', '', records.length ? '검색 결과가 없어요' : '아직 기록이 없어요'),
      createElement('span', '', records.length ? '검색어나 필터를 바꿔 보세요.' : '첫 플레이 기록을 추가해 보세요.'));
    container.append(empty);
    return;
  }
  filtered.slice((recordPage - 1) * RECORDS_PER_PAGE, recordPage * RECORDS_PER_PAGE).forEach((record, index) => {
    const card = createElement('article', 'record-card');
    card.append(makeAlbum(index, record));
    const info = createElement('div', 'record-info');
    info.append(createElement('strong', '', record.title), createElement('p', '', record.note || '남긴 메모가 없어요.'));
    const score = createElement('div', 'record-score');
    const rating = ratingFor(record);
    score.append(createElement('strong', '', isUnavailableChart(record.title, record.difficulty) ? '집계 제외' : rating === null ? '판정 미입력' : `레이팅 ${rating.toFixed(2)}`));
    addAchievementBadge(score, record);
    const actions = createElement('div', 'record-actions');
    const edit = createElement('button', 'icon-button', '✎'); edit.type = 'button'; edit.title = '기록 수정'; edit.setAttribute('aria-label', `${record.title} 수정`);
    edit.addEventListener('click', () => openDialog(record));
    const remove = createElement('button', 'icon-button', '×'); remove.type = 'button'; remove.title = '기록 삭제'; remove.setAttribute('aria-label', `${record.title} 삭제`);
    remove.addEventListener('click', () => deleteRecord(record.id));
    actions.append(edit, remove);
    card.append(info, createElement('span', `difficulty-pill ${record.difficulty}`, record.difficulty), score, actions);
    container.append(card);
  });
}

function render() { renderSummary(); renderTopRecords(); renderDifficultyChart(); renderRecords(); renderCatalog(); }
function updateCatalogLevels() {
  const levels = [...new Set(catalogCharts.filter(chart => chart.difficulty === catalogDifficulty)
    .map(chart => chart.level))].sort((a, b) => b - a);
  const select = $('#catalog-level');
  const placeholder = createElement('option', '', '레벨 선택');
  placeholder.value = '';
  select.replaceChildren(placeholder, ...levels.map(level => createElement('option', '', `Lv.${level}`)));
  levels.forEach((level, index) => { select.options[index + 1].value = String(level); });
  catalogLevel = null;
  select.disabled = !levels.length;
  select.value = '';
}
function renderCatalog() {
  if (!catalogCharts.length) return;
  if (catalogLevel === null) {
    $('#catalog-count').textContent = '';
    $('#catalog-status').textContent = `${catalogDifficulty}에서 볼 레벨을 선택해 주세요.`;
    $('#catalog-list').replaceChildren();
    return;
  }
  const query = $('#catalog-search').value.trim().toLocaleLowerCase();
  const charts = catalogCharts.filter(chart => chart.difficulty === catalogDifficulty &&
    chart.level === catalogLevel && chart.title.toLocaleLowerCase().includes(query))
    .sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  $('#catalog-count').textContent = `${charts.length}개 채보`;
  $('#catalog-status').textContent = `${catalogDifficulty} · Lv.${catalogLevel} · ${charts.length}개 채보`;
  const container = $('#catalog-list');
  container.replaceChildren();
  if (!charts.length) {
    container.append(createElement('div', 'empty-state', '검색 결과가 없어요.'));
    return;
  }
  const recordedCharts = new Map(bestRecords().map(record =>
    [`${record.title.trim().toLocaleLowerCase()}\u0000${record.difficulty}`, record]));
  const grid = createElement('div', 'catalog-grid');
  charts.forEach((chart, index) => {
      const card = createElement('article', 'catalog-chart');
      const info = createElement('div', 'catalog-chart-info');
      const meta = createElement('div', 'catalog-chart-meta');
      meta.append(createElement('span', '', `${numberFormat.format(chart.notes)} 노트`));
      const record = recordedCharts.get(`${chart.title.trim().toLocaleLowerCase()}\u0000${chart.difficulty}`);
      if (record) {
        const penalty = record.judgments.great + record.judgments.good * 2 +
          record.judgments.bad * 3 + record.judgments.miss * 4;
        const ap = isAllPerfect(record);
        const fc = isFullCombo(record);
        if (fc) {
          const fcBadge = createElement('span', 'catalog-record-badge catalog-record-fc', 'FC!');
          fcBadge.title = '풀 콤보 기록';
          meta.append(fcBadge);
        }
        const badge = createElement('span', `catalog-record-badge ${ap ? 'catalog-record-ap' : ''}`,
          ap ? 'AP!' : `-${numberFormat.format(penalty)}`);
        badge.title = ap ? '올 퍼펙트 기록' : `판정 감점 ${numberFormat.format(penalty)}점 (GREAT -1, GOOD -2, BAD -3, MISS -4)`;
        badge.setAttribute('aria-label', badge.title);
        meta.append(badge);
      }
      info.append(createElement('strong', '', chart.title), meta);
      const button = createElement('button', `catalog-add ${record ? 'catalog-edit' : ''}`,
        record ? '기존 기록 수정' : '기록 +');
      button.type = 'button';
      button.setAttribute('aria-label', `${chart.title} ${chart.difficulty} ${record ? '기존 기록 수정' : '새 기록 추가'}`);
      button.addEventListener('click', () => {
        if (!currentUser) { $('#auth-panel').scrollIntoView({ behavior: 'smooth' }); return; }
        if (record) { openDialog(record); return; }
        openDialog();
        $('#song-difficulty').value = chart.difficulty;
        updateRecordLevels();
        $('#song-level').value = chart.level;
        updateRecordSongs();
        $('#song-title').value = String(chart.id);
        setRecordNoteCount(chart);
      });
      card.append(makeAlbum(index, chart), info, button);
      grid.append(card);
  });
  container.append(grid);
}
async function loadCatalog() {
  const base = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/master/';
  try {
    const responses = await Promise.all(['musics.json', 'musicDifficulties.json'].map(name => fetch(base + name)));
    if (responses.some(response => !response.ok)) throw new Error('목록 응답 오류');
    const [musics, difficulties] = await Promise.all(responses.map(response => response.json()));
    const now = Date.now();
    const musicById = new Map(musics.filter(music => typeof music.title === 'string' &&
      typeof music.publishedAt === 'number' && music.publishedAt <= now).map(music => [music.id, music]));
    catalogCharts = difficulties.flatMap(chart => {
      const music = musicById.get(chart.musicId);
      const difficulty = String(chart.musicDifficulty).toUpperCase();
      return music && DIFFICULTIES.includes(difficulty) && !isUnavailableChart(music.title, difficulty) && Number.isInteger(chart.playLevel) &&
        Number.isInteger(chart.totalNoteCount) && chart.totalNoteCount > 0 ?
        [{ id: chart.id, title: music.title, difficulty, level: chart.playLevel,
          notes: chart.totalNoteCount, jacket: music.assetbundleName }] : [];
    });
    if (!catalogCharts.length) throw new Error('표시할 채보가 없습니다');
    renderDifficultyChart();
    renderTopRecords();
    renderRecords();
    if ($('#record-dialog').open) { updateRecordLevels(); updateRecordSongs(); }
    updateCatalogLevels();
    renderCatalog();
    renderSummary();
  } catch (error) {
    console.warn('일본판 곡 목록을 불러오지 못했습니다.', error);
    $('#catalog-status').textContent = '곡 목록을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.';
  }
}
function updateRecordLevels(selected = '') {
  const levels = [...new Set(catalogCharts.filter(chart => chart.difficulty === $('#song-difficulty').value).map(chart => chart.level))].sort((a, b) => b - a);
  const select = $('#song-level');
  select.replaceChildren(new Option('레벨 선택', ''), ...levels.map(level => new Option(`Lv.${level}`, String(level))));
  select.value = String(selected);
}
function updateRecordSongs(selectedTitle = '') {
  const level = Number($('#song-level').value);
  const charts = catalogCharts.filter(chart => chart.difficulty === $('#song-difficulty').value && chart.level === level)
    .sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  const select = $('#song-title');
  select.replaceChildren(new Option(charts.length ? '곡 선택' : '난이도와 레벨을 먼저 선택하세요', ''),
    ...charts.map(chart => new Option(chart.title, String(chart.id))));
  if (selectedTitle && !charts.some(chart => chart.title === selectedTitle)) {
    select.add(new Option(`${selectedTitle} (기존 기록)`, `legacy:${selectedTitle}`));
  }
  select.disabled = !charts.length;
  if (selectedTitle && !charts.length) select.disabled = false;
  select.value = String(charts.find(chart => chart.title === selectedTitle)?.id || (selectedTitle ? `legacy:${selectedTitle}` : ''));
  $('#catalog-note-count').hidden = true;
}
function setRecordNoteCount(chart) {
  judgmentNoteLimit = chart.notes;
  $('#catalog-note-count').textContent = $('#record-id').value
    ? `전체 노트 수: ${numberFormat.format(chart.notes)}개. 판정 개수의 합을 맞춰 주세요.`
    : `전체 노트 수: ${numberFormat.format(chart.notes)}개. 남은 노트는 저장할 때 PERFECT로 자동 입력됩니다.`;
  $('#catalog-note-count').dataset.notes = String(chart.notes);
  $('#catalog-note-count').hidden = false;
}
function fillAllPerfect() {
  const chart = catalogCharts.find(item => String(item.id) === $('#song-title').value);
  if (!chart) {
    $('#form-error').textContent = '먼저 곡을 선택해 주세요.';
    $('#form-error').hidden = false;
    $('#song-title').focus();
    return;
  }
  JUDGMENTS.forEach(key => { $(`#judgment-${key}`).value = key === 'perfect' ? chart.notes : 0; });
  balanceJudgments = true;
  rememberJudgments();
  $('#form-error').hidden = true;
}

function openDialog(record) {
  $('#record-form').reset();
  judgmentNoteLimit = 0;
  balanceJudgments = false;
  $('#form-error').hidden = true;
  $('#catalog-note-count').hidden = true;
  $('#record-id').value = record?.id || '';
  $('#dialog-title').textContent = record ? '기존 기록 수정' : '새 기록 추가';
  $('#song-difficulty').value = record?.difficulty || 'EXPERT';
  updateRecordLevels(record?.level ?? '');
  updateRecordSongs(record?.title || '');
  const selectedChart = catalogCharts.find(chart => String(chart.id) === $('#song-title').value);
  if (selectedChart) setRecordNoteCount(selectedChart);
  else if (record?.judgments) judgmentNoteLimit = JUDGMENTS.reduce((sum, key) => sum + record.judgments[key], 0);
  JUDGMENTS.forEach(key => { $(`#judgment-${key}`).value = record?.judgments?.[key] ?? 0; });
  balanceJudgments = Boolean(record && judgmentNoteLimit > 0 &&
    JUDGMENTS.reduce((sum, key) => sum + record.judgments[key], 0) === judgmentNoteLimit);
  rememberJudgments();
  $('#song-note').value = record?.note || '';
  $('#record-dialog').showModal();
  $('#song-difficulty').focus();
}

async function deleteRecord(id) {
  const record = records.find(item => item.id === id);
  if (!record) return;
  const sameChart = records.filter(item => recordKey(item) === recordKey(record));
  const message = sameChart.length > 1
    ? `“${record.title}” ${record.difficulty}의 중복 기록 ${sameChart.length}개를 모두 삭제할까요?`
    : `“${record.title}” ${record.difficulty} 기록을 삭제할까요?`;
  if (!confirm(message)) return;
  const ids = sameChart.map(item => item.id);
  const { error } = await window.prskiveClient.from('play_records').delete().in('id', ids).eq('user_id', currentUser.id);
  if (error) { alert(`기록을 삭제하지 못했습니다: ${error.message}`); return; }
  records = records.filter(item => !ids.includes(item.id));
  render();
}

async function submitRecord(event) {
  event.preventDefault();
  if (!currentUser) { $('#form-error').textContent = '먼저 로그인해 주세요.'; $('#form-error').hidden = false; return; }
  const chart = catalogCharts.find(item => String(item.id) === $('#song-title').value);
  const title = chart?.title || ($('#record-id').value && $('#song-title').value.startsWith('legacy:') ? $('#song-title').value.slice(7) : '');
  const level = Number($('#song-level').value);
  const isNewRecord = !$('#record-id').value;
  const existingRecord = title ? uniqueRecords().find(record =>
    recordKey(record) === recordKey({ title, difficulty: $('#song-difficulty').value })) : null;
  const originalRecord = records.find(record => record.id === $('#record-id').value);
  const judgments = Object.fromEntries(JUDGMENTS.map(key => [key, Number($(`#judgment-${key}`).value)]));
  const noteCount = chart?.notes ?? Number($('#catalog-note-count').dataset.notes);
  let error = '';
  if (!title) error = '곡 제목을 입력해 주세요.';
  else if (!Number.isInteger(level) || level < 1 || level > 50) error = '곡 레벨을 1~50 사이의 정수로 입력해 주세요.';
  else if (JUDGMENTS.some(key => ($(`#judgment-${key}`).value.trim() === '' && !(isNewRecord && key === 'perfect')) ||
    !Number.isSafeInteger(judgments[key]) || judgments[key] < 0)) error = '각 판정 개수를 0 이상의 정수로 입력해 주세요.';
  else if (existingRecord && (isNewRecord ||
    (originalRecord && recordKey(originalRecord) !== recordKey(existingRecord)))) {
    error = '이미 기록한 곡·난이도입니다. 난이도표의 “기존 기록 수정”을 이용해 주세요.';
  }
  if (!error && isNewRecord && chart) {
    const otherJudgments = judgments.great + judgments.good + judgments.bad + judgments.miss;
    if (otherJudgments > noteCount) error = `판정 개수는 전체 노트 ${numberFormat.format(noteCount)}개를 넘을 수 없어요.`;
    else {
      judgments.perfect = noteCount - otherJudgments;
      $('#judgment-perfect').value = judgments.perfect;
    }
  }
  if (!error) {
    if (!JUDGMENTS.some(key => judgments[key] > 0)) error = '판정 개수 중 하나 이상을 입력해 주세요.';
    else if (!$('#catalog-note-count').hidden && JUDGMENTS.reduce((sum, key) => sum + judgments[key], 0) !== noteCount) error = `판정 개수의 합을 ${numberFormat.format(noteCount)}개로 맞춰 주세요.`;
  }
  if (error) { $('#form-error').textContent = error; $('#form-error').hidden = false; return; }
  const id = $('#record-id').value;
  const nextRecord = { id: id || (chart ? `chart:${chart.id}` : crypto.randomUUID()), title, difficulty: $('#song-difficulty').value,
    level, judgments, note: $('#song-note').value.trim(), savedAt: new Date().toISOString() };
  try { await saveRecord(nextRecord); }
  catch (error) { $('#form-error').textContent = `기록을 저장하지 못했습니다: ${error.message}`; $('#form-error').hidden = false; return; }
  if (id) records = records.map(record => record.id === id ? nextRecord : record);
  else records.unshift(nextRecord);
  render(); $('#record-dialog').close();
}

function requestRecordDialog() { if (currentUser) openDialog(); else $('#auth-panel').scrollIntoView({ behavior: 'smooth' }); }
$('#add-record-top').addEventListener('click', requestRecordDialog);
$('#add-record-section').addEventListener('click', requestRecordDialog);
$('#import-records').addEventListener('click', async () => {
  if (!currentUser || !confirm(`이 브라우저의 기존 기록 ${legacyRecords.length}개를 현재 계정으로 가져올까요?`)) return;
  const { error } = await window.prskiveClient.from('play_records').upsert(legacyRecords.map(record => ({
    id: record.id, user_id: currentUser.id, record
  })), { onConflict: 'user_id,id' });
  if (error) { alert(`기록을 가져오지 못했습니다: ${error.message}`); return; }
  localStorage.removeItem(STORAGE_KEY);
  legacyRecords.length = 0;
  $('#import-records').hidden = true;
  const { data, error: reloadError } = await window.prskiveClient.from('play_records').select('record,created_at').eq('user_id', currentUser.id);
  if (reloadError) { alert(`기록을 다시 불러오지 못했습니다: ${reloadError.message}`); return; }
  const loaded = (data || []).map(row => ({ ...row.record, savedAt: row.record.savedAt || row.created_at })).filter(isRecord);
  try { records = await removeStoredDuplicates(loaded, currentUser.id); }
  catch (cleanupError) { records = loaded; alert(`중복 기록을 정리하지 못했습니다: ${cleanupError.message}`); }
  render();
});
$('#close-dialog').addEventListener('click', () => $('#record-dialog').close());
$('#cancel-dialog').addEventListener('click', () => $('#record-dialog').close());
$('#record-dialog').addEventListener('click', event => { if (event.target === $('#record-dialog')) $('#record-dialog').close(); });
$('#song-difficulty').addEventListener('change', () => { updateRecordLevels(); updateRecordSongs(); });
$('#song-level').addEventListener('change', () => updateRecordSongs());
$('#song-title').addEventListener('change', () => {
  const chart = catalogCharts.find(item => String(item.id) === $('#song-title').value);
  if (chart) setRecordNoteCount(chart);
  else { judgmentNoteLimit = 0; $('#catalog-note-count').hidden = true; }
  balanceJudgments = false;
});
$('#fill-ap').addEventListener('click', fillAllPerfect);
JUDGMENTS.forEach(key => {
  const input = $(`#judgment-${key}`);
  input.addEventListener('input', () => {
    const previous = Number(input.dataset.previousValue);
    let current = Number(input.value);
    if (input.value === '' || !Number.isSafeInteger(current) || current < 0) return;
    const others = JUDGMENTS.filter(name => name !== key)
      .reduce((sum, name) => sum + (Number($(`#judgment-${name}`).value) || 0), 0);
    if (judgmentNoteLimit > 0) {
      const capacity = key !== 'perfect' && balanceJudgments
        ? judgmentNoteLimit - (others - Number($('#judgment-perfect').value))
        : judgmentNoteLimit - others;
      current = Math.min(current, Math.max(0, capacity));
      input.value = current;
    }
    if (key !== 'perfect' && balanceJudgments) {
      const perfect = $('#judgment-perfect');
      const adjusted = Number(perfect.value) - (current - previous);
      perfect.value = adjusted;
      perfect.dataset.previousValue = String(adjusted);
    }
    input.dataset.previousValue = String(current);
    if (key === 'perfect') balanceJudgments = JUDGMENTS.reduce((sum, name) => sum + Number($(`#judgment-${name}`).value), 0) === judgmentNoteLimit;
  });
  input.addEventListener('blur', () => {
    if (input.value === '' || !Number.isSafeInteger(Number(input.value)) || Number(input.value) < 0) input.value = input.dataset.previousValue || '0';
  });
});
$('#record-form').addEventListener('submit', submitRecord);
$('#search-input').addEventListener('input', () => { recordPage = 1; renderRecords(); });
$('#difficulty-filter').addEventListener('change', () => { recordPage = 1; renderRecords(); });
$('#record-level-filter').addEventListener('change', () => { recordPage = 1; renderRecords(); });
$('#record-sort').addEventListener('change', () => { recordPage = 1; renderRecords(); });
$('#record-prev').addEventListener('click', () => { recordPage--; renderRecords(); });
$('#record-next').addEventListener('click', () => { recordPage++; renderRecords(); });
$('#record-page-select').addEventListener('change', event => { recordPage = Number(event.target.value); renderRecords(); });
$('#theme-toggle').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true));
$('#rating-switch').addEventListener('click', event => {
  const button = event.target.closest('[data-rating-mode]');
  if (!button) return;
  ratingModeIndex = Number(button.dataset.ratingMode);
  renderSummary();
});
$('#catalog-tabs').addEventListener('click', event => {
  const button = event.target.closest('button[data-difficulty]');
  if (!button) return;
  catalogDifficulty = button.dataset.difficulty;
  $('#catalog-tabs').querySelectorAll('button').forEach(tab => tab.classList.toggle('selected', tab === button));
  $('#catalog-search').value = '';
  updateCatalogLevels();
  renderCatalog();
});
$('#catalog-level').addEventListener('change', event => {
  catalogLevel = event.target.value ? Number(event.target.value) : null;
  renderCatalog();
});
$('#catalog-search').addEventListener('input', renderCatalog);
applyTheme(document.documentElement.dataset.theme);
render();
loadCatalog();
