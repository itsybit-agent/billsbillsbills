/**
 * Import flow - auto-detect SEB format, fallback to column mapping
 */

import { $, escapeHTML } from './utils.js';
import { readFileRows } from './parser.js';
import { CONFIG, getColumnMapping, saveColumnMapping, DEFAULT_MAPPING, BUILTIN_MAPPINGS, isPaymentRow } from './config.js';
import { EventTypes } from './config.js';
import { EventStore } from './event-store.js';
import { state, refresh } from './state.js';

let pendingFile = null;
let pendingRows = [];
let renderFn = null;

export function setRenderFunction(fn) {
  renderFn = fn;
}

const COLUMN_TYPES = [
  { value: '', label: '— Skip —' },
  { value: 'date', label: '📅 Date' },
  { value: 'description', label: '📝 Description' },
  { value: 'amount', label: '💰 Amount' },
  { value: 'location', label: '📍 Location' }
];

/**
 * Main entry point - try auto-detect first, fallback to mapping UI
 */
export async function startImportFlow(file) {
  pendingFile = file;
  pendingRows = await readFileRows(file);
  
  if (pendingRows.length === 0) {
    alert('No data found in file');
    return;
  }

  // Try a known built-in format first (SEB, Bank Norwegian, …)
  const builtin = detectBuiltinMapping(pendingRows);
  if (builtin) {
    await importWithMapping(builtin);
    return;
  }

  // Try saved custom mapping
  const savedMapping = getColumnMapping();
  if (savedMapping && savedMapping !== DEFAULT_MAPPING && matchesMapping(pendingRows, savedMapping)) {
    await importWithMapping(savedMapping);
    return;
  }

  // Fallback to manual mapping UI
  showMappingPreview();
}

/**
 * Detect which built-in mapping matches the file by looking for the mapping's
 * header pattern in the first few rows. Returns the mapping, or null if none match.
 */
function detectBuiltinMapping(rows) {
  for (const mapping of BUILTIN_MAPPINGS) {
    for (let i = 0; i < Math.min(5, rows.length); i++) {
      const row = rows[i];
      if (row?.some(c => String(c).includes(mapping.headerPattern))) {
        return mapping;
      }
    }
  }
  return null;
}

/**
 * Check if file matches a saved mapping
 */
function matchesMapping(rows, mapping) {
  if (!mapping.headerPattern) return false;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const row = rows[i];
    if (row?.some(c => String(c).toLowerCase().includes(mapping.headerPattern.toLowerCase()))) {
      return true;
    }
  }
  return false;
}

/**
 * Import using a specific column mapping
 */
async function importWithMapping(mapping) {
  const { transactions, skipped } = parseRowsWithMapping(pendingRows, mapping);

  // Existing transactions by identity, so an import can both dedupe against them
  // and retract the ones this file now says are not expenses.
  const existing = new Map();
  for (const tx of Object.values(state.transactions)) {
    const key = txKey(tx);
    if (!existing.has(key)) existing.set(key, []);
    existing.get(key).push(tx.id);
  }

  // Dedupe by count, not just presence: two identical purchases on one day
  // (two SL tickets) are real. If one is already here, add only the other.
  const alreadyHave = new Map([...existing].map(([key, ids]) => [key, ids.length]));
  const importedIds = [];
  const newCategories = new Set();
  for (const tx of transactions) {
    const key = txKey(tx);
    if (alreadyHave.get(key) > 0) {
      alreadyHave.set(key, alreadyHave.get(key) - 1);
      continue;
    }
    const { category, ...imported } = tx;
    EventStore.append(EventTypes.TRANSACTION_IMPORTED, imported);
    if (category) {
      if (!state.categories.has(category) && !newCategories.has(category)) {
        EventStore.append(EventTypes.CATEGORY_ADDED, { category });
        newCategories.add(category);
      }
      EventStore.append(EventTypes.TRANSACTION_CLASSIFIED, { transactionId: tx.id, category, source: 'manual' });
    }
    if (mapping.markPaid) EventStore.append(EventTypes.TRANSACTION_PAID, { transactionId: tx.id, paid: true });
    importedIds.push(tx.id);
  }
  const imported = importedIds.length;

  // Skip patterns only ever applied at import time, so a row that an earlier
  // import took in before it was recognised as non-expense stayed forever.
  // Re-importing the statement now retracts it.
  let removed = 0;
  for (const key of new Set(skipped.map(txKey))) {
    for (const id of existing.get(key) || []) {
      EventStore.append(EventTypes.TRANSACTION_DELETED, { transactionId: id });
      removed++;
    }
  }

  const fileName = pendingFile?.name || '';
  pendingFile = null;
  pendingRows = [];
  refresh();

  // How the new rows landed: sorted by rules → To pay, or new merchants → To sort
  const added = importedIds.map(id => state.transactions[id]).filter(Boolean);
  const summary = {
    fileName,
    bank: mapping.name || 'Custom format',
    imported,
    duplicates: transactions.length - imported,
    skipped: skipped.length,
    removed,
    byRules: added.filter(t => t.source === 'rule').length,
    excluded: added.filter(t => t.excluded).length,
    newMerchants: new Set(added.filter(t => !t.source && !t.excluded).map(t => t.description.toLowerCase())).size
  };
  onImported?.(summary);
  renderFn?.();
}

let onImported = null;
/** Called with a summary after every import, instead of an alert. */
export function setImportedHandler(fn) {
  onImported = fn;
}

/** Identity of a transaction, for dedupe and for retracting non-expense rows */
function txKey(tx) {
  return `${tx.date}|${tx.description}|${tx.amount}`;
}

/**
 * Parse rows using column mapping. Returns the expense rows to import plus the
 * rows rejected by the mapping's skip patterns — the caller needs those to
 * retract copies an earlier import let through.
 */
function parseRowsWithMapping(rows, mapping) {
  // Find header row
  let startRow = 0;
  if (mapping.headerPattern) {
    const headerIdx = rows.findIndex((row, i) => 
      i < 10 && row?.some(c => String(c).includes(mapping.headerPattern))
    );
    startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
  }

  const transactions = [];
  const skipped = [];
  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row?.[mapping.dateCol]) continue;

    let date = row[mapping.dateCol];

    // Handle Excel serial dates
    if (typeof date === 'number') {
      date = excelDateToString(date);
    } else {
      date = String(date).substring(0, 10);
    }

    // Skip invalid dates
    if (!date || date.length < 8) continue;

    // Get amount - try primary column, then fallback
    let amount = parseSwedishNumber(row[mapping.amountCol]);
    if (!amount && mapping.amountFallbackCol != null) {
      amount = parseSwedishNumber(row[mapping.amountFallbackCol]);
    }

    // Skip zero amounts
    if (!amount) continue;

    const tx = {
      id: crypto.randomUUID(),
      date,
      description: String(row[mapping.descriptionCol] || '').trim(),
      location: mapping.locationCol != null ? String(row[mapping.locationCol] || '').trim() : '',
      currency: CONFIG.currency,
      amount: Math.abs(amount)
    };
    if (mapping.categoryCol != null) {
      const category = String(row[mapping.categoryCol] || '').trim();
      if (category) tx.category = category;
    }

    // Non-expense rows (deposits, pending authorizations, …) are recorded rather
    // than dropped, so the caller can retract earlier imports of the same row.
    if (isPaymentRow(tx.description) || mapping.skipPatterns?.some(p => row.some(cell => String(cell).includes(p)))) {
      skipped.push(tx);
      continue;
    }

    transactions.push(tx);
  }
  return { transactions, skipped };
}

/**
 * Parse Swedish number format: "1 234,56" or "-1 234,56"
 */
function parseSwedishNumber(value) {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.abs(value);
  
  // Remove spaces (thousands sep), replace comma with dot (decimal)
  const cleaned = String(value)
    .replace(/\s/g, '')
    .replace(',', '.');
  
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.abs(num);
}

/**
 * Convert Excel serial date to YYYY-MM-DD string
 */
function excelDateToString(serial) {
  // Excel dates: days since 1900-01-01 (with leap year bug)
  const utcDays = Math.floor(serial - 25569);
  const utcValue = utcDays * 86400 * 1000;
  const date = new Date(utcValue);
  return date.toISOString().substring(0, 10);
}

function showMappingPreview() {
  const savedMapping = getColumnMapping();
  const previewRows = pendingRows.slice(0, 6);
  const numCols = Math.max(...previewRows.map(r => r?.length || 0));
  
  let html = '<table class="preview-table"><thead><tr>';
  for (let col = 0; col < numCols; col++) {
    const savedType = getColumnType(col, savedMapping);
    html += `<th>
      <select data-col="${col}">
        ${COLUMN_TYPES.map(t => 
          `<option value="${t.value}" ${savedType === t.value ? 'selected' : ''}>${t.label}</option>`
        ).join('')}
      </select>
    </th>`;
  }
  html += '</tr></thead><tbody>';
  
  for (let i = 0; i < previewRows.length; i++) {
    const row = previewRows[i] || [];
    const isHeaderRow = i === 0 && row.some(c => 
      String(c).toLowerCase().match(/datum|date|beskrivning|description|belopp|amount/)
    );
    html += `<tr class="${isHeaderRow ? 'header-row' : ''}">`;
    for (let col = 0; col < numCols; col++) {
      let val = row[col] ?? '';
      // Format Excel dates for display
      if (typeof val === 'number' && val > 40000 && val < 50000) {
        val = excelDateToString(val);
      }
      html += `<td>${escapeHTML(val)}</td>`;
    }
    html += '</tr>';
  }
  html += '</tbody></table>';
  
  $('#previewTable').innerHTML = html;
  $('#dropZone').style.display = 'none';
  $('#mappingPreview').style.display = 'block';
}

function getColumnType(col, mapping) {
  if (mapping.dateCol === col) return 'date';
  if (mapping.descriptionCol === col) return 'description';
  if (mapping.amountCol === col) return 'amount';
  if (mapping.locationCol === col) return 'location';
  return '';
}

export function cancelImport() {
  pendingFile = null;
  pendingRows = [];
  $('#mappingPreview').style.display = 'none';
  $('#dropZone').style.display = 'block';
}

export async function confirmImport() {
  const selects = $('#previewTable').querySelectorAll('select');
  const mapping = {
    dateCol: null,
    descriptionCol: null,
    amountCol: null,
    locationCol: null,
    headerPattern: '',
    skipPatterns: ['Totalt', 'Valutakurs', 'Inbetalning', 'Faktureringsavgift', 'Reserverat', 'Avbetalning'],
    expensesOnly: true
  };
  
  selects.forEach(sel => {
    const col = parseInt(sel.dataset.col);
    switch (sel.value) {
      case 'date': mapping.dateCol = col; break;
      case 'description': mapping.descriptionCol = col; break;
      case 'amount': mapping.amountCol = col; break;
      case 'location': mapping.locationCol = col; break;
    }
  });
  
  if (mapping.dateCol === null) {
    alert('Please select a Date column');
    return;
  }
  if (mapping.descriptionCol === null) {
    alert('Please select a Description column');
    return;
  }
  if (mapping.amountCol === null) {
    alert('Please select an Amount column');
    return;
  }
  
  // Detect header pattern from first row
  const firstRow = pendingRows[0] || [];
  if (firstRow[mapping.dateCol]) {
    mapping.headerPattern = String(firstRow[mapping.dateCol]);
  }
  
  if ($('#saveMapping').checked) {
    saveColumnMapping(mapping);
  }
  
  $('#mappingPreview').style.display = 'none';
  $('#dropZone').style.display = 'block';
  
  await importWithMapping(mapping);
}
