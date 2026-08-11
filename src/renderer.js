let selectedFolder = null;
let scanResults = [];

const folderPathEl = document.getElementById('folderPath');
const pickBtn = document.getElementById('pickBtn');
const scanBtn = document.getElementById('scanBtn');
const deleteBtn = document.getElementById('deleteBtn');
const summaryEl = document.getElementById('summary');
const table = document.getElementById('resultsTable');
const tbody = document.getElementById('resultsBody');
const statusEl = document.getElementById('status');
const selectAll = document.getElementById('selectAll');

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
  summaryEl.textContent = '';

  scanResults = await window.api.scan(selectedFolder);

  renderResults();
  scanBtn.disabled = false;
  statusEl.textContent = '';
});

function renderResults() {
  tbody.innerHTML = '';
  if (scanResults.length === 0) {
    summaryEl.textContent = 'Nothing found. Clean already.';
    table.style.display = 'none';
    deleteBtn.disabled = true;
    return;
  }

  const totalSize = scanResults.reduce((sum, r) => sum + r.size, 0);
  summaryEl.textContent = `${scanResults.length} folders found — ${formatSize(totalSize)} total`;

  for (const r of scanResults) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="checkbox" class="rowCheck" data-path="${r.path}"></td>
      <td>${r.projectName}</td>
      <td><span class="tag">${r.folderName}</span></td>
      <td class="path">${r.path}</td>
      <td class="size">${formatSize(r.size)}</td>
    `;
    tbody.appendChild(tr);
  }

  table.style.display = 'table';
  selectAll.checked = false;
  updateDeleteBtn();

  document.querySelectorAll('.rowCheck').forEach(cb => {
    cb.addEventListener('change', updateDeleteBtn);
  });
}

selectAll.addEventListener('change', () => {
  document.querySelectorAll('.rowCheck').forEach(cb => cb.checked = selectAll.checked);
  updateDeleteBtn();
});

function updateDeleteBtn() {
  const checked = document.querySelectorAll('.rowCheck:checked');
  deleteBtn.disabled = checked.length === 0;
  deleteBtn.textContent = checked.length > 0 ? `Delete Selected (${checked.length})` : 'Delete Selected';
}

deleteBtn.addEventListener('click', async () => {
  const checked = [...document.querySelectorAll('.rowCheck:checked')];
  const paths = checked.map(cb => cb.dataset.path);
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
  renderResults();

  statusEl.textContent = errors.length
    ? `Done, but ${errors.length} failed (probably in use).`
    : 'Deleted.';
});
