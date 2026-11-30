'use strict';

const EMPTY_STATE_MESSAGE = 'لا توجد معاملات بعد.';
const KEY = 'mizan.transactions.v1';

function isValidId(id) {
  if (typeof id !== 'string') {
    return false;
  }
  const trimmed = id.trim();
  return trimmed.length > 0 && !/^\d+$/.test(trimmed);
}

function isValidDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function validateTransaction(transaction) {
  if (transaction === null || typeof transaction !== 'object' || Array.isArray(transaction)) {
    return false;
  }
  return isValidId(transaction.id)
    && (transaction.type === 'expense' || transaction.type === 'income')
    && Number.isSafeInteger(transaction.amountMinor)
    && transaction.amountMinor > 0
    && isValidDate(transaction.date)
    && (transaction.categoryId === null || typeof transaction.categoryId === 'string')
    && typeof transaction.note === 'string';
}

function loadTransactions() {
  const raw = window.localStorage.getItem(KEY);
  if (raw === null) {
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(validateTransaction);
}

function saveTransactions(list) {
  if (!Array.isArray(list)) {
    throw new TypeError('saveTransactions expects an array of transactions');
  }
  for (let index = 0; index < list.length; index += 1) {
    if (!validateTransaction(list[index])) {
      throw new TypeError('saveTransactions expects every transaction to be valid');
    }
  }
  window.localStorage.setItem(KEY, JSON.stringify(list));
}

function init() {
  const list = document.getElementById('transaction-list');
  if (!list) {
    return;
  }
  renderTransactions(list);
}

function renderTransactions(list) {
  list.textContent = '';
  const emptyState = document.createElement('li');
  emptyState.className = 'empty-state';
  emptyState.setAttribute('role', 'status');
  emptyState.textContent = EMPTY_STATE_MESSAGE;
  list.appendChild(emptyState);
}

document.addEventListener('DOMContentLoaded', init);
