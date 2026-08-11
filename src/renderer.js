let selectedFolder = null;
let scanResults = [];
let activeFilter = 'all';
let currentPage = 1;
const PAGE_SIZE = 25;
const selectedPaths = new Set();

const folderPathEl = document.getElementById('folderPath');
const pickBtn = document.getElementById('pickBtn');
const scanBtn = document.getElementById('scanBtn');
const deleteBtn = document.getElementById('deleteBtn');
const summaryEl = document.getElementById('summary');
const filtersEl = document.getElementById('filters');
const table = document.getElementById('resultsTable');
const tbody = document.getElementById('resultsBody');
const statusEl = document.getElementById('status');
const selectAll = document.getElementById('selectAll');
const paginationEl = document.getElementById('pagination');

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

pickBtn.addEventListener('click', async () => {
  const folder = await window.api.pickFolder();
  if (!folder) return;
  selectedFolder = folder;
  folderPathEl.value = folder;
  scanBtn.disabled = false;
});

scanBtn.addEventListener('click', async () => {
  scanBtn.disabled = true;
  statusEl.textContent = 'Scanning...';
  table.style.display = 'none';
  paginationEl.style.display = 'none';
  summaryEl.textContent = '';
  filtersEl.innerHTML = '';
  selectedPaths.clear();
  activeFilter = 'all';
  currentPage = 1;

  scanResults = await window.api.scan(selectedFolder);

  renderFilters();
  renderResults();
  scanBtn.disabled = false;
  statusEl.textContent = '';
});

function getFilteredResults() {
  if (activeFilter === 'all') return scanResults;
  return scanResults.filter(r => r.folderName === activeFilter);
}

function renderFilters() {
  filtersEl.innerHTML = '';
  if (scanResults.length === 0) return;

  const typesFound = [...new Set(scanResults.map(r => r.folderName))].sort();
  const types = ['all', ...typesFound];

  for (const t of types) {
    const btn = document.createElement('button');
    btn.className = 'filterBtn' + (t === activeFilter ? ' active' : '');
    const count = t === 'all' ? scanResults.length : scanResults.filter(r => r.folderName === t).length;
    btn.textContent = `${t} (${count})`;
    btn.addEventListener('click', () => {
      activeFilter = t;
      currentPage = 1;
      renderFilters();
      renderResults();
    });
    filtersEl.appendChild(btn);
  }
}

function renderResults() {
  tbody.innerHTML = '';

  if (scanResults.length === 0) {
    summaryEl.textContent = 'Nothing found. Clean already.';
    table.style.display = 'none';
    paginationEl.style.display = 'none';
    deleteBtn.disabled = true;
    return;
  }

  const filtered = getFilteredResults();
  const totalSize = filtered.reduce((sum, r) => sum + r.size, 0);
  summaryEl.textContent = `${filtered.length} folders — ${formatSize(totalSize)}${activeFilter !== 'all' ? ` (filtered: ${activeFilter})` : ''}`;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  for (const r of pageItems) {
    const tr = document.createElement('tr');
    const checked = selectedPaths.has(r.path) ? 'checked' : '';
    tr.innerHTML = `
      <td><input type="checkbox" class="rowCheck" data-path="${r.path}" ${checked}></td>
      <td>${r.projectName}</td>
      <td><span class="tag">${r.folderName}</span></td>
      <td class="path">${r.path}</td>
      <td class="size">${formatSize(r.size)}</td>
    `;
    tbody.appendChild(tr);
  }

  table.style.display = 'table';
  updateSelectAllState();
  updateDeleteBtn();
  renderPagination(totalPages, filtered.length);

  document.querySelectorAll('.rowCheck').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) selectedPaths.add(cb.dataset.path);
      else selectedPaths.delete(cb.dataset.path);
      updateSelectAllState();
      updateDeleteBtn();
    });
  });
}

function renderPagination(totalPages, totalItems) {
  if (totalItems <= PAGE_SIZE) {
    paginationEl.style.display = 'none';
    return;
  }
  paginationEl.style.display = 'flex';
  paginationEl.innerHTML = '';

  const prevBtn = document.createElement('button');
  prevBtn.textContent = 'Prev';
  prevBtn.disabled = currentPage === 1;
  prevBtn.addEventListener('click', () => { currentPage--; renderResults(); });

  const nextBtn = document.createElement('button');
  nextBtn.textContent = 'Next';
  nextBtn.disabled = currentPage === totalPages;
  nextBtn.addEventListener('click', () => { currentPage++; renderResults(); });

  const label = document.createElement('span');
  label.textContent = `Page ${currentPage} of ${totalPages}`;

  paginationEl.appendChild(prevBtn);
  paginationEl.appendChild(label);
  paginationEl.appendChild(nextBtn);
}

function updateSelectAllState() {
  const rowChecks = [...document.querySelectorAll('.rowCheck')];
  selectAll.checked = rowChecks.length > 0 && rowChecks.every(cb => cb.checked);
}

selectAll.addEventListener('change', () => {
  document.querySelectorAll('.rowCheck').forEach(cb => {
    cb.checked = selectAll.checked;
    if (selectAll.checked) selectedPaths.add(cb.dataset.path);
    else selectedPaths.delete(cb.dataset.path);
  });
  updateDeleteBtn();
});

function updateDeleteBtn() {
  deleteBtn.disabled = selectedPaths.size === 0;
  deleteBtn.textContent = selectedPaths.size > 0 ? `Delete Selected (${selectedPaths.size})` : 'Delete Selected';
}

deleteBtn.addEventListener('click', async () => {
  const paths = [...selectedPaths];
  const totalSize = scanResults
    .filter(r => paths.includes(r.path))
    .reduce((sum, r) => sum + r.size, 0);

  const confirmed = confirm(
    `Permanently delete ${paths.length} folder(s), freeing ${formatSize(totalSize)}?\n\nThis cannot be undone.`
  );
  if (!confirmed) return;

  deleteBtn.disabled = true;
  statusEl.textContent = 'Deleting...';

  const errors = await window.api.deletePaths(paths);

  scanResults = scanResults.filter(r => !paths.includes(r.path));
  paths.forEach(p => selectedPaths.delete(p));
  renderFilters();
  renderResults();

  statusEl.textContent = errors.length
    ? `Done, but ${errors.length} failed (probably in use).`
    : 'Deleted.';
});
