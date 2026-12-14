const STORAGE_KEY = 'sekai-note-records-v1';
const THEME_KEY = 'prskive-theme';
const DEMO_RECORDS = [
  { id: 'demo-1', title: '데모 곡 01', difficulty: 'MASTER', score: 986540, stars: 5, note: '후반 패턴이 특히 즐거웠던 곡이에요.' },
  { id: 'demo-2', title: '데모 곡 02', difficulty: 'EXPERT', score: 964320, stars: 4, note: '다음에는 더 높은 점수를 노려 보기!' },
  { id: 'demo-3', title: '데모 곡 03', difficulty: 'HARD', score: 941200, stars: 4, note: '리듬이 마음에 들어요.' },
  { id: 'demo-4', title: '데모 곡 04', difficulty: 'MASTER', score: 912780, stars: 5, note: '연습할수록 재미있는 곡.' },
  { id: 'demo-5', title: '데모 곡 05', difficulty: 'NORMAL', score: 887900, stars: 3, note: '가볍게 플레이하기 좋아요.' },
];
const DIFFICULTIES = ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'MASTER', 'APPEND'];
const COLORS = ['#65cfbf', '#80c9e4', '#f3c17b', '#a99aea', '#ed9fbf', '#7b8bbd'];
const $ = (selector) => document.querySelector(selector);
const numberFormat = new Intl.NumberFormat('ko-KR');
let records = loadRecords();
let selectedStars = 0;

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
  return DEMO_RECORDS.map(record => ({ ...record }));
}

function isRecord(record) {
  return record && typeof record.id === 'string' && typeof record.title === 'string' &&
    DIFFICULTIES.includes(record.difficulty) && Number.isFinite(record.score) && record.score >= 0 &&
    Number.isInteger(record.stars) && record.stars >= 1 && record.stars <= 5;
}

function saveRecords() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); }
  catch (error) { console.warn('기록을 저장하지 못했습니다.', error); alert('브라우저 저장 공간에 기록을 저장하지 못했습니다.'); }
}

function ratingFor(score) { return Math.min(score / 10000, 100); }
function currentRating() {
  if (!records.length) return 0;
  const top = records.map(record => ratingFor(record.score)).sort((a, b) => b - a).slice(0, 10);
  return top.reduce((sum, rating) => sum + rating, 0) / top.length;
}

function renderSummary() {
  const rating = currentRating();
  $('#rating-value').textContent = rating.toFixed(1);
  $('#rating-progress').style.width = `${rating}%`;
  $('#song-count').innerHTML = `${records.length}<span>곡</span>`;
  $('#record-heading-count').textContent = records.length;
  const average = records.length ? records.reduce((sum, r) => sum + r.stars, 0) / records.length : 0;
  $('#star-average').innerHTML = `${average.toFixed(1)}<span>/ 5</span>`;
}

function createElement(tag, className, textValue) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (textValue !== undefined) element.textContent = textValue;
  return element;
}

function makeAlbum(index) {
  const album = createElement('span', `album ${['', 'pink', 'yellow'][index % 3]}`, '♫');
  album.setAttribute('aria-hidden', 'true');
  return album;
}

function renderTopRecords() {
  const container = $('#top-records');
  container.replaceChildren();
  const top = [...records].sort((a, b) => b.score - a.score).slice(0, 4);
  if (!top.length) {
    container.append(createElement('div', 'empty-state', '기록을 추가하면 상위 곡이 여기에 나타납니다.'));
    return;
  }
  top.forEach((record, index) => {
    const row = createElement('div', 'top-record-item');
    row.append(createElement('span', 'rank', String(index + 1)), makeAlbum(index));
    const title = createElement('div', 'record-title');
    title.append(createElement('strong', '', record.title), createElement('small', '', record.difficulty));
    row.append(title, createElement('span', 'top-score', numberFormat.format(record.score)));
    container.append(row);
  });
}

function renderDifficultyChart() {
  const container = $('#difficulty-chart');
  container.replaceChildren();
  const counts = DIFFICULTIES.map(name => records.filter(r => r.difficulty === name).length);
  const max = Math.max(...counts, 1);
  DIFFICULTIES.forEach((name, index) => {
    const row = createElement('div', 'difficulty-row');
    const bar = createElement('div', 'bar');
    const fill = createElement('span');
    fill.style.width = `${counts[index] / max * 100}%`;
    fill.style.background = COLORS[index];
    bar.append(fill);
    row.append(createElement('span', '', name), bar, createElement('b', '', String(counts[index])));
    container.append(row);
  });
}

function renderRecords() {
  const query = $('#search-input').value.trim().toLocaleLowerCase();
  const difficulty = $('#difficulty-filter').value;
  const filtered = records.filter(record => record.title.toLocaleLowerCase().includes(query) &&
    (difficulty === 'all' || record.difficulty === difficulty));
  const container = $('#records-list');
  container.replaceChildren();
  if (!filtered.length) {
    const empty = createElement('div', 'empty-state');
    empty.append(createElement('strong', '', records.length ? '검색 결과가 없어요' : '아직 기록이 없어요'),
      createElement('span', '', records.length ? '다른 곡 제목이나 난이도를 선택해 보세요.' : '첫 플레이 기록을 추가해 보세요.'));
    container.append(empty);
    return;
  }
  filtered.forEach((record, index) => {
    const card = createElement('article', 'record-card');
    card.append(makeAlbum(index));
    const info = createElement('div', 'record-info');
    info.append(createElement('strong', '', record.title), createElement('p', '', record.note || '남긴 메모가 없어요.'));
    const score = createElement('div', 'record-score');
    score.append(createElement('strong', '', numberFormat.format(record.score)), createElement('span', '', '★'.repeat(record.stars) + '☆'.repeat(5 - record.stars)));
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

function render() { renderSummary(); renderTopRecords(); renderDifficultyChart(); renderRecords(); }
function setStars(value) {
  selectedStars = value;
  document.querySelectorAll('#star-picker button').forEach(button => {
    button.classList.toggle('selected', Number(button.dataset.star) <= value);
    button.setAttribute('aria-pressed', String(Number(button.dataset.star) === value));
  });
  $('#star-label').textContent = value ? `${value} / 5점` : '별점을 선택하세요';
}

function openDialog(record) {
  $('#record-form').reset();
  $('#form-error').hidden = true;
  $('#record-id').value = record?.id || '';
  $('#dialog-title').textContent = record ? '기록 수정' : '새 기록 추가';
  $('#song-title').value = record?.title || '';
  $('#song-difficulty').value = record?.difficulty || 'EXPERT';
  $('#song-score').value = record?.score ?? '';
  $('#song-note').value = record?.note || '';
  setStars(record?.stars || 0);
  $('#record-dialog').showModal();
  $('#song-title').focus();
}

function deleteRecord(id) {
  const record = records.find(item => item.id === id);
  if (!record || !confirm(`“${record.title}” 기록을 삭제할까요?`)) return;
  records = records.filter(item => item.id !== id);
  saveRecords(); render();
}

function submitRecord(event) {
  event.preventDefault();
  const title = $('#song-title').value.trim();
  const scoreText = $('#song-score').value.trim();
  const score = Number(scoreText);
  let error = '';
  if (!title) error = '곡 제목을 입력해 주세요.';
  else if (!scoreText || !Number.isInteger(score) || score < 0 || score > 99999999) error = '원점수를 0~99,999,999 사이의 정수로 입력해 주세요.';
  else if (!selectedStars) error = '별점을 선택해 주세요.';
  if (error) { $('#form-error').textContent = error; $('#form-error').hidden = false; return; }
  const id = $('#record-id').value;
  const nextRecord = { id: id || crypto.randomUUID(), title, difficulty: $('#song-difficulty').value,
    score, stars: selectedStars, note: $('#song-note').value.trim() };
  if (id) records = records.map(record => record.id === id ? nextRecord : record);
  else records.unshift(nextRecord);
  saveRecords(); render(); $('#record-dialog').close();
}

$('#add-record-top').addEventListener('click', () => openDialog());
$('#add-record-section').addEventListener('click', () => openDialog());
$('#close-dialog').addEventListener('click', () => $('#record-dialog').close());
$('#cancel-dialog').addEventListener('click', () => $('#record-dialog').close());
$('#record-dialog').addEventListener('click', event => { if (event.target === $('#record-dialog')) $('#record-dialog').close(); });
$('#star-picker').addEventListener('click', event => { const button = event.target.closest('button[data-star]'); if (button) setStars(Number(button.dataset.star)); });
$('#record-form').addEventListener('submit', submitRecord);
$('#search-input').addEventListener('input', renderRecords);
$('#difficulty-filter').addEventListener('change', renderRecords);
$('#theme-toggle').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true));
applyTheme(document.documentElement.dataset.theme);
render();
