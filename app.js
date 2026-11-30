'use strict';

const EMPTY_STATE_MESSAGE = 'لا توجد معاملات بعد.';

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
