'use strict';

const EMPTY_STATE_MESSAGE = 'لا توجد معاملات بعد.';
const NO_MATCH_MESSAGE = 'لا توجد معاملات مطابقة للفلاتر الحالية.';
const KEY = 'mizan.transactions.v1';
const KEY_CATEGORIES = 'mizan.categories.v1';
const KEY_LIMITS = 'mizan.limits.v1';
const CATEGORY_NAME_ERROR = 'يرجى إدخال اسم تصنيف باللغة العربية.';
const CATEGORY_DUPLICATE_ERROR = 'هذا التصنيف موجود بالفعل.';
const CATEGORY_SAVE_ERROR = 'تعذّر حفظ التصنيف. يرجى المحاولة مرة أخرى.';
const CATEGORY_RENAME_LABEL = 'تعديل الاسم';
const CATEGORY_RENAME_SAVE_LABEL = 'حفظ الاسم';
const CATEGORY_RENAME_CANCEL_LABEL = 'إلغاء التعديل';
const CATEGORY_DELETE_LABEL = 'حذف التصنيف';
const CATEGORY_DELETE_CONFIRM_LABEL = 'تأكيد الحذف';
const CATEGORY_DELETE_CANCEL_LABEL = 'إلغاء الحذف';
const CATEGORY_DELETE_PROMPT = 'هل تريد حذف هذا التصنيف؟';
const CATEGORY_DELETE_LOAD_ERROR = 'تعذّر قراءة بيانات المعاملات أو الحدود. لم يتم حذف التصنيف.';
const CATEGORY_DELETE_SAVE_ERROR = 'تعذّر حذف التصنيف. يرجى المحاولة مرة أخرى.';
const CATEGORY_MISSING_ERROR = 'هذا التصنيف غير موجود.';
const CATEGORY_EMPTY_MESSAGE = 'لا توجد تصنيفات بعد.';
const CATEGORY_EMPTY_OPTION = 'بدون تصنيف';
const CATEGORY_UNKNOWN_OPTION = 'تصنيف غير معروف';
const CATEGORY_FILTER_ALL = 'كل التصنيفات';
const LIMIT_CATEGORY_EMPTY_OPTION = 'اختر تصنيفًا';
const LIMIT_CATEGORY_ERROR = 'يرجى اختيار تصنيف محفوظ.';
const LIMIT_MONTH_ERROR = 'يرجى إدخال شهر صحيح.';
const LIMIT_AMOUNT_ERROR = 'يرجى إدخال مبلغ حد صحيح بمنزلتين عشريتين على الأكثر.';
const LIMIT_SAVE_ERROR = 'تعذّر حفظ الحد. يرجى المحاولة مرة أخرى.';
const ARABIC_NAME_PATTERN = /^[\u0600-\u06FF\s]+$/u;
const TYPE_LABELS = { expense: 'مصروف', income: 'إيراد' };
const DELETE_LABEL = 'حذف المعاملة';
const EDIT_LABEL = 'تعديل المعاملة';
const ADD_SUBMIT_LABEL = 'إضافة المعاملة';
const EDIT_SUBMIT_LABEL = 'حفظ التعديلات';
const DELETE_ERROR_MESSAGE = 'تعذّر حذف المعاملة. يرجى المحاولة مرة أخرى.';
const MONTHLY_REPORT_EMPTY_MESSAGE = 'لا توجد مصروفات لعرضها في هذا الشهر.';
const BACKUP_SUCCESS_MESSAGE = 'تم تصدير النسخة الاحتياطية بنجاح.';
const BACKUP_ERROR_MESSAGE = 'تعذّر تصدير النسخة الاحتياطية. يرجى المحاولة مرة أخرى.';
const BACKUP_FILE_PREFIX = 'mizan-backup-';
const BACKUP_INVALID_ERROR = 'الملف المختار ليس نسخة احتياطية صالحة.';
const BACKUP_READ_ERROR = 'تعذّر قراءة ملف النسخة الاحتياطية. يرجى اختيار ملف صالح.';
const BACKUP_IMPORT_SAVE_ERROR = 'تعذّر استيراد النسخة الاحتياطية. لم يتم تغيير بياناتك.';
const BACKUP_RESTORE_ERROR = 'تعذّر استيراد النسخة الاحتياطية، ولم تكتمل استعادة بياناتك السابقة. يرجى مراجعة بياناتك.';

let editingId = null;
let filterControls = null;

const ERROR_MESSAGES = {
  type: 'يرجى اختيار نوع المعاملة.',
  amount: 'يرجى إدخال مبلغ صحيح بمنزلتين عشريتين على الأكثر.',
  date: 'يرجى إدخال تاريخ صحيح.',
  categoryId: CATEGORY_MISSING_ERROR,
  form: 'تعذّر حفظ المعاملة. يرجى المحاولة مرة أخرى.',
};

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

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadTransactions() {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  const raw = storage.getItem(KEY);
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
  const storage = getStorage();
  if (!storage) {
    throw new TypeError('localStorage is unavailable');
  }
  storage.setItem(KEY, JSON.stringify(list));
}

function validateCategory(category) {
  if (category === null || typeof category !== 'object' || Array.isArray(category)) {
    return false;
  }
  return isValidId(category.id)
    && typeof category.name === 'string'
    && ARABIC_NAME_PATTERN.test(category.name.trim());
}

function loadCategories() {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  const raw = storage.getItem(KEY_CATEGORIES);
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
  return parsed.filter(validateCategory);
}

function saveCategories(list) {
  if (!Array.isArray(list)) {
    throw new TypeError('saveCategories expects an array of categories');
  }
  for (let index = 0; index < list.length; index += 1) {
    if (!validateCategory(list[index])) {
      throw new TypeError('saveCategories expects every category to be valid');
    }
  }
  const storage = getStorage();
  if (!storage) {
    throw new TypeError('localStorage is unavailable');
  }
  storage.setItem(KEY_CATEGORIES, JSON.stringify(list));
}

function renameCategory(id, name) {
  const categories = loadCategories();
  const existing = categories.find((category) => category.id === id);
  if (!existing) {
    return null;
  }
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const renamed = { id: existing.id, name: trimmed };
  if (!validateCategory(renamed)) {
    return null;
  }
  const duplicate = categories.some((category) => category.id !== id
    && category.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (duplicate) {
    return null;
  }
  saveCategories(categories.map((category) => (category.id === id ? renamed : category)));
  return renamed;
}

function readStoredArray(key) {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  const raw = storage.getItem(key);
  if (raw === null) {
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return Array.isArray(parsed) ? parsed : null;
}

function categoryReferenceCounts(id) {
  const transactions = readStoredArray(KEY);
  const limits = readStoredArray(KEY_LIMITS);
  if (transactions === null || limits === null) {
    return null;
  }
  return {
    transactions: transactions.filter((transaction) => transaction && transaction.categoryId === id).length,
    limits: limits.filter((limit) => limit && limit.categoryId === id).length,
  };
}

function categoryDeleteReferenceMessage(counts) {
  const transactionLabel = counts.transactions === 1 ? 'معاملة' : 'معاملات';
  const limitLabel = counts.limits === 1 ? 'حد' : 'حدود';
  return `لا يمكن حذف هذا التصنيف لأنه مستخدم في ${counts.transactions} ${transactionLabel} و ${counts.limits} ${limitLabel}.`;
}

function deleteCategory(id) {
  const counts = categoryReferenceCounts(id);
  if (counts === null || counts.transactions > 0 || counts.limits > 0) {
    return null;
  }
  const categories = loadCategories();
  if (!categories.some((category) => category.id === id)) {
    return null;
  }
  saveCategories(categories.filter((category) => category.id !== id));
  return id;
}

function isValidMonthKey(month) {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

function validateLimit(limit) {
  if (limit === null || typeof limit !== 'object' || Array.isArray(limit)) {
    return false;
  }
  return isValidId(limit.categoryId)
    && isValidMonthKey(limit.month)
    && Number.isSafeInteger(limit.amountMinor)
    && limit.amountMinor > 0;
}

function loadLimits() {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  const raw = storage.getItem(KEY_LIMITS);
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
  return parsed.filter(validateLimit);
}

function saveLimits(list) {
  if (!Array.isArray(list)) {
    throw new TypeError('saveLimits expects an array of limits');
  }
  for (let index = 0; index < list.length; index += 1) {
    if (!validateLimit(list[index])) {
      throw new TypeError('saveLimits expects every limit to be valid');
    }
  }
  const storage = getStorage();
  if (!storage) {
    throw new TypeError('localStorage is unavailable');
  }
  storage.setItem(KEY_LIMITS, JSON.stringify(list));
}

function buildBackup() {
  return {
    version: 1,
    transactions: loadTransactions(),
    categories: loadCategories(),
    limits: loadLimits(),
  };
}

function validateBackup(backup) {
  const reject = () => ({ ok: false, error: BACKUP_INVALID_ERROR });
  if (backup === null || typeof backup !== 'object' || Array.isArray(backup)) {
    return reject();
  }
  const keys = Object.keys(backup);
  if (keys.length !== 4 || !keys.includes('version') || !keys.includes('transactions')
    || !keys.includes('categories') || !keys.includes('limits')) {
    return reject();
  }
  if (backup.version !== 1
    || !Array.isArray(backup.transactions)
    || !Array.isArray(backup.categories)
    || !Array.isArray(backup.limits)) {
    return reject();
  }
  const categoryIds = new Set();
  for (let index = 0; index < backup.categories.length; index += 1) {
    const category = backup.categories[index];
    if (!validateCategory(category) || categoryIds.has(category.id)) {
      return reject();
    }
    categoryIds.add(category.id);
  }
  const transactionIds = new Set();
  for (let index = 0; index < backup.transactions.length; index += 1) {
    const transaction = backup.transactions[index];
    if (!validateTransaction(transaction)
      || transactionIds.has(transaction.id)
      || (transaction.categoryId !== null && !categoryIds.has(transaction.categoryId))) {
      return reject();
    }
    transactionIds.add(transaction.id);
  }
  const limitKeys = new Set();
  for (let index = 0; index < backup.limits.length; index += 1) {
    const limit = backup.limits[index];
    if (!validateLimit(limit) || !categoryIds.has(limit.categoryId)) {
      return reject();
    }
    const limitKey = `${limit.categoryId}|${limit.month}`;
    if (limitKeys.has(limitKey)) {
      return reject();
    }
    limitKeys.add(limitKey);
  }
  return { ok: true, error: '' };
}

function findLimitForMonth(limits, categoryId, month) {
  if (!Array.isArray(limits) || typeof categoryId !== 'string' || categoryId === ''
    || typeof month !== 'string' || month === '') {
    return null;
  }
  return limits.find((limit) => validateLimit(limit)
    && limit.categoryId === categoryId && limit.month === month) || null;
}

function addCategory(form) {
  if (!form) {
    return null;
  }
  clearErrors(form);
  const input = form.querySelector('[name="name"]');
  if (!input) {
    return null;
  }
  const name = input.value.trim();
  const category = { id: createCategoryId(), name };
  if (!validateCategory(category)) {
    showError(form, 'name', CATEGORY_NAME_ERROR);
    return null;
  }
  const current = loadCategories();
  if (current.some((existing) => existing.name.trim() === name)) {
    showError(form, 'name', CATEGORY_DUPLICATE_ERROR);
    return null;
  }
  saveCategories([...current, category]);
  return category;
}

function renderCategories(list, categories = loadCategories()) {
  if (!list) {
    return;
  }
  list.textContent = '';
  if (!Array.isArray(categories) || categories.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'category-empty';
    empty.setAttribute('role', 'status');
    empty.textContent = CATEGORY_EMPTY_MESSAGE;
    list.appendChild(empty);
    return;
  }
  categories.forEach((category) => {
    const item = document.createElement('li');
    item.className = 'category-item';
    item.dataset.id = category.id;
    const name = document.createElement('span');
    name.className = 'category-name';
    name.textContent = category.name;
    item.appendChild(name);

    const controls = document.createElement('span');
    controls.className = 'category-controls';
    const renameButton = document.createElement('button');
    renameButton.type = 'button';
    renameButton.className = 'category-rename';
    renameButton.textContent = CATEGORY_RENAME_LABEL;
    renameButton.setAttribute('aria-label', `${CATEGORY_RENAME_LABEL} ${category.name}`);
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'category-delete';
    deleteButton.textContent = CATEGORY_DELETE_LABEL;
    deleteButton.setAttribute('aria-label', `${CATEGORY_DELETE_LABEL} ${category.name}`);
    controls.append(renameButton, deleteButton);
    item.appendChild(controls);

    const renameForm = document.createElement('form');
    renameForm.className = 'category-rename-form';
    renameForm.noValidate = true;
    renameForm.hidden = true;
    const renameInput = document.createElement('input');
    renameInput.type = 'text';
    renameInput.name = 'name';
    renameInput.autocomplete = 'off';
    renameInput.setAttribute('aria-label', CATEGORY_RENAME_LABEL);
    const renameSave = document.createElement('button');
    renameSave.type = 'button';
    renameSave.className = 'category-rename-save';
    renameSave.textContent = CATEGORY_RENAME_SAVE_LABEL;
    const renameCancel = document.createElement('button');
    renameCancel.type = 'button';
    renameCancel.className = 'category-rename-cancel';
    renameCancel.textContent = CATEGORY_RENAME_CANCEL_LABEL;
    const renameNameError = document.createElement('span');
    renameNameError.className = 'field-error';
    renameNameError.setAttribute('data-error-for', 'name');
    renameNameError.setAttribute('role', 'alert');
    const renameFormError = document.createElement('span');
    renameFormError.className = 'field-error';
    renameFormError.setAttribute('data-error-for', 'category');
    renameFormError.setAttribute('role', 'alert');
    renameForm.append(renameInput, renameSave, renameCancel, renameNameError, renameFormError);
    item.appendChild(renameForm);

    const deletePrompt = document.createElement('span');
    deletePrompt.className = 'category-delete-prompt';
    deletePrompt.hidden = true;
    const deleteMessage = document.createElement('span');
    deleteMessage.className = 'category-delete-message';
    deleteMessage.textContent = CATEGORY_DELETE_PROMPT;
    const deleteConfirm = document.createElement('button');
    deleteConfirm.type = 'button';
    deleteConfirm.className = 'category-delete-confirm';
    deleteConfirm.textContent = CATEGORY_DELETE_CONFIRM_LABEL;
    const deleteCancel = document.createElement('button');
    deleteCancel.type = 'button';
    deleteCancel.className = 'category-delete-cancel';
    deleteCancel.textContent = CATEGORY_DELETE_CANCEL_LABEL;
    const deleteError = document.createElement('span');
    deleteError.className = 'field-error';
    deleteError.setAttribute('data-error-for', 'delete');
    deleteError.setAttribute('role', 'alert');
    deletePrompt.append(deleteMessage, deleteConfirm, deleteCancel, deleteError);
    item.appendChild(deletePrompt);

    list.appendChild(item);
  });
}

function handleCategorySubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const list = document.getElementById('category-list');
  try {
    const category = addCategory(form);
    if (!category) {
      return;
    }
    const input = form.querySelector('[name="name"]');
    if (input) {
      input.value = '';
    }
    renderCategories(list, loadCategories());
    refreshCategorySelects();
  } catch (error) {
    if (error && error.name === 'TypeError') {
      showError(form, 'category', CATEGORY_SAVE_ERROR);
      renderCategories(list, loadCategories());
      refreshCategorySelects();
      return;
    }
    throw error;
  }
}

function openCategoryRename(event) {
  const target = event && event.target;
  const button = target && target.closest ? target.closest('button.category-rename') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.category-item');
  if (!item) {
    return;
  }
  const form = item.querySelector('.category-rename-form');
  const input = form ? form.querySelector('[name="name"]') : null;
  const nameNode = item.querySelector('.category-name');
  if (form) {
    clearErrors(form);
    form.hidden = false;
  }
  if (input) {
    input.value = nameNode ? nameNode.textContent : '';
    input.defaultValue = input.value;
    input.focus();
  }
  const controls = item.querySelector('.category-controls');
  if (controls) {
    controls.hidden = true;
  }
  const prompt = item.querySelector('.category-delete-prompt');
  if (prompt) {
    prompt.hidden = true;
  }
}

function closeCategoryRename(event) {
  const target = event && event.target;
  const button = target && target.closest ? target.closest('button.category-rename-cancel') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.category-item');
  if (!item) {
    return;
  }
  const form = item.querySelector('.category-rename-form');
  if (form) {
    clearErrors(form);
    form.hidden = true;
  }
  const controls = item.querySelector('.category-controls');
  if (controls) {
    controls.hidden = false;
  }
}

function handleCategoryRename(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  const target = event && event.target;
  const form = target && target.closest ? target.closest('.category-rename-form') : null;
  if (!form) {
    return;
  }
  const item = form.closest('li.category-item');
  if (!item) {
    return;
  }
  const id = item.dataset.id;
  const input = form.querySelector('[name="name"]');
  const name = input ? input.value : '';
  const list = document.getElementById('category-list');
  clearErrors(form);
  const current = loadCategories();
  if (!current.some((category) => category.id === id)) {
    showError(form, 'category', CATEGORY_MISSING_ERROR);
    return;
  }
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const candidate = { id, name: trimmed };
  if (!validateCategory(candidate)) {
    showError(form, 'name', CATEGORY_NAME_ERROR);
    return;
  }
  if (current.some((category) => category.id !== id
    && category.name.trim().toLowerCase() === trimmed.toLowerCase())) {
    showError(form, 'name', CATEGORY_DUPLICATE_ERROR);
    return;
  }
  try {
    renameCategory(id, trimmed);
  } catch (error) {
    if (error && error.name === 'TypeError') {
      showError(form, 'category', CATEGORY_SAVE_ERROR);
      return;
    }
    throw error;
  }
  renderCategories(list, loadCategories());
  refreshCategorySelects();
  refreshView();
}

function openCategoryDelete(event) {
  const target = event && event.target;
  const button = target && target.closest ? target.closest('button.category-delete') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.category-item');
  if (!item) {
    return;
  }
  const prompt = item.querySelector('.category-delete-prompt');
  if (prompt) {
    const errorNode = prompt.querySelector('[data-error-for="delete"]');
    if (errorNode) {
      errorNode.textContent = '';
    }
    prompt.hidden = false;
  }
  const controls = item.querySelector('.category-controls');
  if (controls) {
    controls.hidden = true;
  }
  const form = item.querySelector('.category-rename-form');
  if (form) {
    clearErrors(form);
    form.hidden = true;
  }
}

function closeCategoryDelete(event) {
  const target = event && event.target;
  const button = target && target.closest ? target.closest('button.category-delete-cancel') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.category-item');
  if (!item) {
    return;
  }
  const prompt = item.querySelector('.category-delete-prompt');
  if (prompt) {
    const errorNode = prompt.querySelector('[data-error-for="delete"]');
    if (errorNode) {
      errorNode.textContent = '';
    }
    prompt.hidden = true;
  }
  const controls = item.querySelector('.category-controls');
  if (controls) {
    controls.hidden = false;
  }
}

function handleCategoryDelete(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  const target = event && event.target;
  const button = target && target.closest ? target.closest('button.category-delete-confirm') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.category-item');
  if (!item) {
    return;
  }
  const id = item.dataset.id;
  const prompt = item.querySelector('.category-delete-prompt');
  const errorNode = prompt ? prompt.querySelector('[data-error-for="delete"]') : null;
  if (errorNode) {
    errorNode.textContent = '';
  }
  const list = document.getElementById('category-list');
  const counts = categoryReferenceCounts(id);
  if (counts === null) {
    showError(prompt, 'delete', CATEGORY_DELETE_LOAD_ERROR);
    return;
  }
  if (counts.transactions > 0 || counts.limits > 0) {
    showError(prompt, 'delete', categoryDeleteReferenceMessage(counts));
    return;
  }
  try {
    deleteCategory(id);
  } catch (error) {
    if (error && error.name === 'TypeError') {
      showError(prompt, 'delete', CATEGORY_DELETE_SAVE_ERROR);
      return;
    }
    throw error;
  }
  renderCategories(list, loadCategories());
  refreshCategorySelects(id);
  refreshView();
}

function handleCategoryAction(event) {
  const target = event && event.target;
  if (!target || !target.closest) {
    return;
  }
  if (target.closest('button.category-rename-save')) {
    handleCategoryRename(event);
  } else if (target.closest('button.category-delete-confirm')) {
    handleCategoryDelete(event);
  } else if (target.closest('button.category-rename')) {
    openCategoryRename(event);
  } else if (target.closest('button.category-rename-cancel')) {
    closeCategoryRename(event);
  } else if (target.closest('button.category-delete')) {
    openCategoryDelete(event);
  } else if (target.closest('button.category-delete-cancel')) {
    closeCategoryDelete(event);
  }
}

function handleLimitSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearErrors(form);
  const select = form.querySelector('[name="categoryId"]');
  const monthInput = form.querySelector('[name="month"]');
  const amountInput = form.querySelector('[name="amount"]');
  const categoryId = select ? select.value : '';
  const month = monthInput ? monthInput.value.trim() : '';
  const amountMinor = amountInput ? parseAmountMinor(amountInput.value) : null;
  const categoryExists = categoryId !== ''
    && loadCategories().some((category) => category.id === categoryId);
  const monthIsValid = isValidMonthKey(month);

  if (!categoryExists) {
    showError(form, 'categoryId', LIMIT_CATEGORY_ERROR);
  }
  if (!monthIsValid) {
    showError(form, 'month', LIMIT_MONTH_ERROR);
  }
  if (amountMinor === null) {
    showError(form, 'amount', LIMIT_AMOUNT_ERROR);
  }
  if (!categoryExists || !monthIsValid || amountMinor === null) {
    return;
  }

  const limit = { categoryId, month, amountMinor };
  if (!validateLimit(limit)) {
    showError(form, 'form', LIMIT_AMOUNT_ERROR);
    return;
  }
  const remaining = loadLimits().filter((existing) => existing.categoryId !== categoryId
    || existing.month !== month);
  try {
    saveLimits([...remaining, limit]);
  } catch (error) {
    if (error && error.name === 'TypeError') {
      showError(form, 'form', LIMIT_SAVE_ERROR);
      return;
    }
    throw error;
  }
  if (amountInput) {
    amountInput.value = '';
  }
  refreshView();
}

function todayISO() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function backupFileName() {
  return `${BACKUP_FILE_PREFIX}${todayISO()}.json`;
}

function setBackupStatus(node, message) {
  if (!node) {
    return;
  }
  node.textContent = message;
  node.hidden = false;
}

function clearBackupStatus(node) {
  if (!node) {
    return;
  }
  node.textContent = '';
  node.hidden = true;
}

function renderImportSummary(node, counts) {
  if (!node) {
    return;
  }
  const values = counts && typeof counts === 'object' ? counts : {};
  const transactions = Number.isSafeInteger(values.transactions) ? values.transactions : 0;
  const categories = Number.isSafeInteger(values.categories) ? values.categories : 0;
  const limits = Number.isSafeInteger(values.limits) ? values.limits : 0;
  node.textContent = `تم استيراد النسخة الاحتياطية بنجاح: ${transactions} معاملات، و ${categories} تصنيفات، و ${limits} حدود.`;
  node.hidden = false;
}

function handleExportClick() {
  const status = document.getElementById('backup-status');
  let objectUrl = null;
  try {
    const blob = new window.Blob([JSON.stringify(buildBackup())], { type: 'application/json' });
    objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = backupFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    setBackupStatus(status, BACKUP_SUCCESS_MESSAGE);
  } catch (error) {
    setBackupStatus(status, BACKUP_ERROR_MESSAGE);
  } finally {
    if (objectUrl !== null && typeof window.URL.revokeObjectURL === 'function') {
      window.URL.revokeObjectURL(objectUrl);
    }
  }
}

function setImportError(message) {
  const node = document.querySelector('#backup [data-error-for="import"]');
  if (node) {
    node.textContent = message;
  }
}

function readBackupFile(file) {
  if (file && typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('backup read failed'));
    reader.readAsText(file);
  });
}

function applyImportedBackup(backup) {
  const storage = getStorage();
  const keys = [KEY, KEY_CATEGORIES, KEY_LIMITS];
  const previous = keys.map((key) => (storage ? storage.getItem(key) : null));
  const restore = () => {
    if (!storage) {
      return true;
    }
    let restored = true;
    keys.forEach((key, index) => {
      try {
        if (previous[index] === null) {
          if (typeof storage.removeItem === 'function') {
            storage.removeItem(key);
          } else {
            restored = false;
          }
        } else {
          storage.setItem(key, previous[index]);
        }
      } catch {
        restored = false;
      }
    });
    return restored;
  };
  try {
    saveTransactions(backup.transactions);
    saveCategories(backup.categories);
    saveLimits(backup.limits);
  } catch {
    const restored = restore();
    setImportError(restored ? BACKUP_IMPORT_SAVE_ERROR : BACKUP_RESTORE_ERROR);
    return false;
  }
  refreshCategorySelects();
  refreshView();
  return true;
}

function importConfirmationMessage(counts) {
  const values = counts && typeof counts === 'object' ? counts : {};
  const transactions = Number.isSafeInteger(values.transactions) ? values.transactions : 0;
  const categories = Number.isSafeInteger(values.categories) ? values.categories : 0;
  const limits = Number.isSafeInteger(values.limits) ? values.limits : 0;
  return `سيتم استبدال بياناتك الحالية بـ ${transactions} معاملات و ${categories} تصنيفات و ${limits} حدود. هل تريد المتابعة؟`;
}

async function handleImportChange(event) {
  const input = event && event.currentTarget;
  const file = input && input.files ? input.files[0] : null;
  const status = document.getElementById('backup-status');
  try {
    clearBackupStatus(status);
    setImportError('');
    if (!file) {
      return;
    }
    let parsed;
    try {
      const text = await readBackupFile(file);
      parsed = JSON.parse(text);
    } catch (error) {
      setImportError(BACKUP_READ_ERROR);
      return;
    }
    const result = validateBackup(parsed);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    const counts = {
      transactions: parsed.transactions.length,
      categories: parsed.categories.length,
      limits: parsed.limits.length,
    };
    if (!window.confirm(importConfirmationMessage(counts))) {
      return;
    }
    if (applyImportedBackup(parsed)) {
      renderImportSummary(status, counts);
    }
  } finally {
    if (input) {
      input.value = '';
    }
  }
}

function parseAmountMinor(text) {
  if (typeof text !== 'string') {
    return null;
  }
  const normalized = text.trim()
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, '.');
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const parts = normalized.replace(',', '.').split('.');
  const whole = Number(parts[0]);
  const fraction = Number((parts[1] || '').padEnd(2, '0'));
  const amountMinor = whole * 100 + fraction;
  return Number.isSafeInteger(amountMinor) && amountMinor > 0 ? amountMinor : null;
}

function formatAmountMinor(amountMinor) {
  const negative = amountMinor < 0;
  const absolute = Math.abs(amountMinor);
  const major = Math.trunc(absolute / 100);
  const minor = absolute % 100;
  return `${negative ? '-' : ''}${major}.${String(minor).padStart(2, '0')}`;
}

function previousMonthKey(month) {
  if (!isValidMonthKey(month)) {
    return null;
  }
  const year = Number(month.slice(0, 4));
  const number = Number(month.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(number) || number < 1 || number > 12) {
    return null;
  }
  const previousYear = number === 1 ? year - 1 : year;
  const previousNumber = number === 1 ? 12 : number - 1;
  return `${String(previousYear).padStart(4, '0')}-${String(previousNumber).padStart(2, '0')}`;
}

function sharePercent(categoryMinor, totalMinor) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0
    || !Number.isSafeInteger(categoryMinor) || categoryMinor <= 0) {
    return 0;
  }
  const share = Math.floor((categoryMinor * 100) / totalMinor);
  return Math.min(100, Math.max(0, share));
}

function createId() {
  return `txn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createCategoryId() {
  return `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach((node) => {
    node.textContent = '';
  });
}

function showError(form, field, message) {
  const node = form.querySelector(`[data-error-for="${field}"]`);
  if (node && !node.textContent) {
    node.textContent = message;
  }
}

function fillCategoryOptions(select, categories = loadCategories(), emptyLabel = CATEGORY_EMPTY_OPTION) {
  if (!select) {
    return;
  }
  select.textContent = '';
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = emptyLabel;
  select.appendChild(empty);
  (Array.isArray(categories) ? categories : loadCategories()).forEach((category) => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.appendChild(option);
  });
}

function refreshCategorySelects(removedId = null) {
  const categories = loadCategories();
  const form = document.getElementById('transaction-form');
  const categorySelect = form ? form.querySelector('[name="categoryId"]') : null;
  const selectedCategory = categorySelect ? categorySelect.value : '';
  const filterSelect = filterControls && filterControls.category;
  const selectedFilter = filterSelect ? filterSelect.value : '';
  const limitForm = document.getElementById('limit-form');
  const limitSelect = limitForm ? limitForm.querySelector('[name="categoryId"]') : null;
  const selectedLimit = limitSelect ? limitSelect.value : '';
  fillCategoryOptions(categorySelect, categories, CATEGORY_EMPTY_OPTION);
  if (categorySelect && selectedCategory) {
    if (Array.from(categorySelect.options).some((option) => option.value === selectedCategory)) {
      categorySelect.value = selectedCategory;
    } else if (editingId !== null && selectedCategory !== removedId) {
      setCategoryValue(form, selectedCategory);
    }
  }
  if (filterSelect) {
    fillCategoryOptions(filterSelect, categories, CATEGORY_FILTER_ALL);
    filterSelect.value = Array.from(filterSelect.options).some((option) => option.value === selectedFilter)
      ? selectedFilter
      : '';
  }
  fillCategoryOptions(limitSelect, categories, LIMIT_CATEGORY_EMPTY_OPTION);
  if (limitSelect && selectedLimit
    && Array.from(limitSelect.options).some((option) => option.value === selectedLimit)) {
    limitSelect.value = selectedLimit;
  }
}

function setCategoryValue(form, categoryId) {
  const select = form && form.querySelector ? form.querySelector('[name="categoryId"]') : null;
  if (!select) {
    return;
  }
  const value = typeof categoryId === 'string' ? categoryId : '';
  if (value !== '' && !Array.from(select.options).some((option) => option.value === value)) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = CATEGORY_UNKNOWN_OPTION;
    select.appendChild(option);
  }
  select.value = value;
}

function updateFormMode(form) {
  const submit = form.querySelector('button[type="submit"]');
  if (submit) {
    submit.textContent = editingId === null ? ADD_SUBMIT_LABEL : EDIT_SUBMIT_LABEL;
  }
  const cancel = form.querySelector('button.transaction-cancel');
  if (cancel) {
    cancel.hidden = editingId === null;
  }
}

function enterEditMode(transaction) {
  const form = document.getElementById('transaction-form');
  if (!form) {
    return;
  }
  editingId = transaction.id;
  form.querySelector('[name="type"]').value = transaction.type;
  form.querySelector('[name="amount"]').value = formatAmountMinor(transaction.amountMinor);
  form.querySelector('[name="date"]').value = transaction.date;
  setCategoryValue(form, transaction.categoryId === null ? '' : transaction.categoryId);
  form.querySelector('[name="note"]').value = transaction.note;
  clearErrors(form);
  updateFormMode(form);
}

function resetFormToAddMode(form) {
  editingId = null;
  clearErrors(form);
  form.reset();
  fillCategoryOptions(form.querySelector('[name="categoryId"]'), loadCategories(), CATEGORY_EMPTY_OPTION);
  const dateInput = form.querySelector('[name="date"]');
  if (dateInput) {
    dateInput.value = todayISO();
    dateInput.defaultValue = dateInput.value;
  }
  updateFormMode(form);
}

function handleCancelClick(event) {
  const form = event.currentTarget.form;
  if (form) {
    resetFormToAddMode(form);
  }
}

function handleEditClick(event) {
  const target = event.target;
  const button = target && target.closest ? target.closest('button.transaction-edit') : null;
  if (!button) {
    return;
  }
  const item = button.closest('li.transaction-item');
  if (!item) {
    return;
  }
  const id = item.dataset.id;
  const transaction = loadTransactions().find((candidate) => candidate.id === id);
  if (transaction) {
    enterEditMode(transaction);
  }
}

function validateForm(form) {
  const values = {
    type: form.querySelector('[name="type"]').value,
    amountMinor: parseAmountMinor(form.querySelector('[name="amount"]').value),
    date: form.querySelector('[name="date"]').value,
    categoryId: form.querySelector('[name="categoryId"]').value,
    note: form.querySelector('[name="note"]').value,
  };
  const errors = [];
  if (values.type !== 'expense' && values.type !== 'income') {
    errors.push('type');
  }
  if (values.amountMinor === null) {
    errors.push('amount');
  }
  if (!isValidDate(values.date)) {
    errors.push('date');
  }
  if (values.categoryId !== '') {
    const categoryExists = loadCategories().some((category) => category.id === values.categoryId);
    if (!categoryExists) {
      if (editingId === null) {
        errors.push('categoryId');
      } else {
        const original = loadTransactions().find((transaction) => transaction.id === editingId);
        if (original && original.categoryId !== values.categoryId) {
          errors.push('categoryId');
        }
      }
    }
  }
  return { errors, values };
}

function handleSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearErrors(form);
  const { errors, values } = validateForm(form);
  if (errors.length > 0) {
    errors.forEach((field) => showError(form, field, ERROR_MESSAGES[field]));
    return;
  }
  const fields = {
    type: values.type,
    amountMinor: values.amountMinor,
    date: values.date,
    categoryId: values.categoryId === '' ? null : values.categoryId,
    note: values.note,
  };
  const current = loadTransactions();
  let nextList;
  if (editingId === null) {
    nextList = [...current, { id: createId(), ...fields }];
  } else {
    if (!current.some((transaction) => transaction.id === editingId)) {
      showError(form, 'form', ERROR_MESSAGES.form);
      return;
    }
    nextList = current.map((transaction) => (
      transaction.id === editingId ? { ...transaction, ...fields } : transaction
    ));
  }
  try {
    saveTransactions(nextList);
  } catch (error) {
    if (error && error.name === 'TypeError') {
      showError(form, 'form', ERROR_MESSAGES.form);
      return;
    }
    throw error;
  }
  resetFormToAddMode(form);
  refreshView();
}

function deleteConfirmationMessage(transaction) {
  const type = TYPE_LABELS[transaction.type] || transaction.type;
  return `هل تريد حذف المعاملة ${type} بتاريخ ${transaction.date} وبمبلغ ${formatAmountMinor(transaction.amountMinor)}؟`;
}

function handleDeleteClick(event) {
  const target = event.target;
  const button = target && target.closest ? target.closest('button.transaction-delete') : null;
  if (!button) {
    return;
  }
  const list = event.currentTarget;
  const item = button.closest('li.transaction-item');
  if (!item) {
    return;
  }
  const id = item.dataset.id;
  const transaction = loadTransactions().find((candidate) => candidate.id === id);
  if (!transaction) {
    return;
  }
  if (!window.confirm(deleteConfirmationMessage(transaction))) {
    return;
  }
  const remaining = loadTransactions().filter((candidate) => candidate.id !== id);
  try {
    saveTransactions(remaining);
  } catch (error) {
    if (error && error.name === 'TypeError') {
      const errorNode = list.parentElement.querySelector('[data-error-for="delete"]');
      if (errorNode) {
        errorNode.textContent = DELETE_ERROR_MESSAGE;
      }
      return;
    }
    throw error;
  }
  const errorNode = list.parentElement.querySelector('[data-error-for="delete"]');
  if (errorNode) {
    errorNode.textContent = '';
  }
  if (editingId === id) {
    const form = document.getElementById('transaction-form');
    if (form) {
      resetFormToAddMode(form);
    }
  }
  refreshView();
}

function init() {
  const categoryForm = document.getElementById('category-form');
  const categoryList = document.getElementById('category-list');
  if (categoryForm && categoryList) {
    categoryForm.addEventListener('submit', handleCategorySubmit);
    categoryList.addEventListener('click', handleCategoryAction);
    categoryList.addEventListener('submit', handleCategoryRename);
    renderCategories(categoryList, loadCategories());
  }
  const limitForm = document.getElementById('limit-form');
  if (limitForm) {
    fillCategoryOptions(limitForm.querySelector('[name="categoryId"]'), loadCategories(), LIMIT_CATEGORY_EMPTY_OPTION);
    limitForm.addEventListener('submit', handleLimitSubmit);
  }
  const exportButton = document.getElementById('export-backup');
  if (exportButton) {
    exportButton.addEventListener('click', handleExportClick);
  }
  const importInput = document.getElementById('import-backup');
  if (importInput) {
    importInput.addEventListener('change', handleImportChange);
  }
  const form = document.getElementById('transaction-form');
  const list = document.getElementById('transaction-list');
  if (!form || !list) {
    return;
  }
  fillCategoryOptions(form.querySelector('[name="categoryId"]'), loadCategories(), CATEGORY_EMPTY_OPTION);
  const dateInput = form.querySelector('[name="date"]');
  if (dateInput && !dateInput.value) {
    dateInput.value = todayISO();
    dateInput.defaultValue = dateInput.value;
  }
  const deleteError = document.createElement('span');
  deleteError.className = 'field-error';
  deleteError.setAttribute('data-error-for', 'delete');
  deleteError.setAttribute('role', 'alert');
  list.after(deleteError);

  filterControls = {
    type: document.getElementById('filter-type'),
    month: document.getElementById('filter-month'),
    category: document.getElementById('filter-category'),
  };
  if (filterControls.type) {
    filterControls.type.addEventListener('change', refreshView);
  }
  if (filterControls.month) {
    filterControls.month.addEventListener('change', refreshView);
  }
  if (filterControls.category) {
    fillCategoryOptions(filterControls.category, loadCategories(), CATEGORY_FILTER_ALL);
    filterControls.category.addEventListener('change', refreshView);
  }
  ensureNoMatchStatus(list);
  ensureLimitWarning(list);

  updateFormMode(form);
  const cancel = form.querySelector('button.transaction-cancel');
  if (cancel) {
    cancel.addEventListener('click', handleCancelClick);
  }
  form.addEventListener('submit', handleSubmit);
  list.addEventListener('click', handleDeleteClick);
  list.addEventListener('click', handleEditClick);
  refreshView();
}

function sortTransactionsByDate(transactions) {
  return [...transactions].sort((left, right) => {
    if (left.date < right.date) {
      return 1;
    }
    if (left.date > right.date) {
      return -1;
    }
    return 0;
  });
}

function filterTransactions(transactions, type, month, categoryId) {
  return (Array.isArray(transactions) ? transactions : []).filter((transaction) => {
    if ((type === 'expense' || type === 'income') && transaction.type !== type) {
      return false;
    }
    if (typeof month === 'string' && month !== '' && transaction.date.slice(0, 7) !== month) {
      return false;
    }
    if (typeof categoryId === 'string' && categoryId !== '' && transaction.categoryId !== categoryId) {
      return false;
    }
    return true;
  });
}

function calculateTotals(transactions) {
  let incomeMinor = 0;
  let expenseMinor = 0;
  (Array.isArray(transactions) ? transactions : []).forEach((transaction) => {
    if (transaction.type === 'income') {
      incomeMinor += transaction.amountMinor;
    } else if (transaction.type === 'expense') {
      expenseMinor += transaction.amountMinor;
    }
  });
  return { incomeMinor, expenseMinor, balanceMinor: incomeMinor - expenseMinor };
}

function limitWarningText(category, spentMinor, limitMinor) {
  const name = category && typeof category.name === 'string' ? category.name : 'التصنيف';
  return `تم تجاوز الحد المحدد لتصنيف ${name}: بلغت المصروفات ${formatAmountMinor(spentMinor)}، بينما بلغ الحد ${formatAmountMinor(limitMinor)}.`;
}

function renderLimitWarning(node, category, spentMinor, limitMinor) {
  if (!node) {
    return;
  }
  const exceeded = Number.isSafeInteger(spentMinor) && Number.isSafeInteger(limitMinor)
    && limitMinor > 0 && spentMinor > limitMinor;
  node.hidden = !exceeded;
  node.textContent = exceeded ? limitWarningText(category, spentMinor, limitMinor) : '';
}

function ensureLimitWarning(list) {
  let node = document.getElementById('limit-warning');
  if (!node) {
    node = document.createElement('p');
    node.id = 'limit-warning';
  }
  if (list && list.parentNode && node.nextElementSibling !== list) {
    list.parentNode.insertBefore(node, list);
  }
  node.className = 'limit-warning';
  node.setAttribute('role', 'alert');
  return node;
}

function calculateCategoryMonthExpenses(transactions, categoryId, month) {
  if (!Array.isArray(transactions) || typeof categoryId !== 'string' || categoryId === ''
    || typeof month !== 'string' || month === '') {
    return 0;
  }
  return transactions.reduce((total, transaction) => {
    if (transaction && transaction.type === 'expense' && transaction.categoryId === categoryId
      && typeof transaction.date === 'string' && transaction.date.slice(0, 7) === month
      && Number.isSafeInteger(transaction.amountMinor)) {
      return total + transaction.amountMinor;
    }
    return total;
  }, 0);
}

function calculateMonthCategoryTotals(transactions, month, categories) {
  if (!Array.isArray(transactions) || typeof month !== 'string' || month === '') {
    return [];
  }
  const hasCategories = Array.isArray(categories);
  const totals = new Map();
  transactions.forEach((transaction) => {
    if (!transaction || transaction.type !== 'expense'
      || typeof transaction.date !== 'string' || transaction.date.slice(0, 7) !== month
      || !Number.isSafeInteger(transaction.amountMinor) || transaction.amountMinor <= 0) {
      return;
    }
    let categoryId = typeof transaction.categoryId === 'string' && transaction.categoryId !== ''
      ? transaction.categoryId
      : null;
    if (hasCategories && categoryId !== null
      && !categories.some((category) => category && category.id === categoryId)) {
      categoryId = null;
    }
    totals.set(categoryId, (totals.get(categoryId) || 0) + transaction.amountMinor);
  });
  return Array.from(totals, ([categoryId, amountMinor]) => ({ categoryId, amountMinor }));
}

function compareMonthExpenses(transactions, month) {
  const previousMonth = previousMonthKey(month);
  if (previousMonth === null) {
    return null;
  }
  const sumExpenses = (key) => calculateMonthCategoryTotals(transactions, key)
    .reduce((sum, row) => sum + row.amountMinor, 0);
  const currentMinor = sumExpenses(month);
  const previousMinor = sumExpenses(previousMonth);
  return {
    month,
    previousMonth,
    currentMinor,
    previousMinor,
    differenceMinor: currentMinor - previousMinor,
  };
}

function renderMonthlyComparison(node, comparison) {
  if (!node) {
    return;
  }
  if (!comparison || !Number.isSafeInteger(comparison.differenceMinor)) {
    node.hidden = true;
    node.textContent = '';
    return;
  }
  if (comparison.differenceMinor > 0) {
    node.textContent = `مصروفات الشهر الحالي أعلى من الشهر السابق بمقدار ${formatAmountMinor(comparison.differenceMinor)}.`;
  } else if (comparison.differenceMinor < 0) {
    node.textContent = `مصروفات الشهر الحالي أقل من الشهر السابق بمقدار ${formatAmountMinor(comparison.differenceMinor)}.`;
  } else {
    node.textContent = 'مصروفات الشهر الحالي مساوية للشهر السابق.';
  }
  node.hidden = false;
}

function renderMonthlyReport(list, emptyNode, totals, categories, totalMinor, comparison) {
  if (!list) {
    return;
  }
  list.textContent = '';
  renderMonthlyComparison(document.getElementById('monthly-report-compare'), comparison);
  const known = new Map();
  (Array.isArray(categories) ? categories : []).forEach((category) => {
    if (category && typeof category.id === 'string' && typeof category.name === 'string') {
      known.set(category.id, category.name);
    }
  });
  const rows = (Array.isArray(totals) ? totals : [])
    .filter((row) => row && Number.isSafeInteger(row.amountMinor) && row.amountMinor > 0)
    .map((row) => ({
      name: row.categoryId === null
        ? CATEGORY_EMPTY_OPTION
        : (known.get(row.categoryId) || CATEGORY_EMPTY_OPTION),
      amountMinor: row.amountMinor,
    }))
    .sort((left, right) => {
      if (left.amountMinor !== right.amountMinor) {
        return right.amountMinor - left.amountMinor;
      }
      if (left.name < right.name) {
        return -1;
      }
      if (left.name > right.name) {
        return 1;
      }
      return 0;
    });
  if (rows.length === 0) {
    if (emptyNode) {
      emptyNode.textContent = MONTHLY_REPORT_EMPTY_MESSAGE;
      emptyNode.hidden = false;
    }
    return;
  }
  if (emptyNode) {
    emptyNode.hidden = true;
  }
  const denominator = totalMinor === undefined
    ? rows.reduce((sum, row) => sum + row.amountMinor, 0)
    : totalMinor;
  rows.forEach(({ name, amountMinor }) => {
    const item = document.createElement('li');
    item.className = 'report-row';
    const label = document.createElement('span');
    label.className = 'report-category';
    label.textContent = name;
    const amount = document.createElement('span');
    amount.className = 'report-amount';
    amount.textContent = formatAmountMinor(amountMinor);
    const share = document.createElement('span');
    share.className = 'report-share';
    share.textContent = `${sharePercent(amountMinor, denominator)}٪`;
    item.append(label, amount, share);
    list.appendChild(item);
  });
}

function renderTotals(transactions) {
  const totals = calculateTotals(transactions);
  const values = [
    [document.getElementById('total-income'), totals.incomeMinor],
    [document.getElementById('total-expense'), totals.expenseMinor],
    [document.getElementById('total-balance'), totals.balanceMinor],
  ];
  values.forEach(([node, amountMinor]) => {
    if (node) {
      node.textContent = formatAmountMinor(amountMinor);
    }
  });
}

function readFilters() {
  return {
    type: filterControls && filterControls.type ? filterControls.type.value : '',
    month: filterControls && filterControls.month ? filterControls.month.value : '',
    categoryId: filterControls && filterControls.category ? filterControls.category.value : '',
  };
}

function ensureNoMatchStatus(list) {
  let status = document.getElementById('no-match-status');
  if (!status) {
    status = document.createElement('p');
    status.id = 'no-match-status';
    status.className = 'no-match-status';
    status.setAttribute('role', 'status');
    status.textContent = NO_MATCH_MESSAGE;
    status.hidden = true;
    if (list && list.parentNode) {
      list.parentNode.insertBefore(status, list);
    }
  }
  return status;
}

function refreshView() {
  const list = document.getElementById('transaction-list');
  if (!list) {
    return;
  }
  const stored = loadTransactions();
  const filters = readFilters();
  const visible = filterTransactions(stored, filters.type, filters.month, filters.categoryId);
  const noMatch = ensureNoMatchStatus(list);
  const hasNoMatch = stored.length > 0 && visible.length === 0;
  noMatch.hidden = !hasNoMatch;
  renderTransactions(list, visible, { suppressEmptyState: hasNoMatch });
  const categories = loadCategories();
  const monthTotals = calculateMonthCategoryTotals(stored, filters.month, categories);
  const reportTotalMinor = monthTotals.reduce((sum, row) => sum + row.amountMinor, 0);
  const comparison = compareMonthExpenses(stored, filters.month);
  renderMonthlyReport(
    document.getElementById('monthly-report-list'),
    document.getElementById('monthly-report-empty'),
    monthTotals,
    categories,
    reportTotalMinor,
    comparison,
  );
  const limit = findLimitForMonth(loadLimits(), filters.categoryId, filters.month);
  const spentMinor = limit
    ? calculateCategoryMonthExpenses(stored, limit.categoryId, limit.month)
    : 0;
  const category = limit
    ? categories.find((candidate) => candidate.id === limit.categoryId)
    : null;
  renderLimitWarning(ensureLimitWarning(list), category, spentMinor, limit ? limit.amountMinor : 0);
  renderTotals(visible);
}

function renderTransactions(list, transactions = loadTransactions(), options = {}) {
  list.textContent = '';
  if (!Array.isArray(transactions) || transactions.length === 0) {
    if (!options.suppressEmptyState) {
      const emptyState = document.createElement('li');
      emptyState.className = 'empty-state';
      emptyState.setAttribute('role', 'status');
      emptyState.textContent = EMPTY_STATE_MESSAGE;
      list.appendChild(emptyState);
    }
    return;
  }
  sortTransactionsByDate(transactions).forEach((transaction) => {
    const item = document.createElement('li');
    item.className = 'transaction-item';
    item.dataset.id = transaction.id;

    const type = document.createElement('span');
    type.className = 'transaction-type';
    type.textContent = TYPE_LABELS[transaction.type] || transaction.type;

    const amount = document.createElement('span');
    amount.className = 'transaction-amount';
    amount.textContent = formatAmountMinor(transaction.amountMinor);

    const date = document.createElement('time');
    date.className = 'transaction-date';
    date.dateTime = transaction.date;
    date.textContent = transaction.date;

    const note = document.createElement('span');
    note.className = 'transaction-note';
    note.textContent = transaction.note;

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'transaction-edit';
    edit.textContent = EDIT_LABEL;
    edit.setAttribute('aria-label', `${EDIT_LABEL} بتاريخ ${transaction.date}`);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'transaction-delete';
    remove.textContent = DELETE_LABEL;
    remove.setAttribute('aria-label', `${DELETE_LABEL} بتاريخ ${transaction.date}`);

    item.append(type, amount, date, note, edit, remove);

    list.appendChild(item);
  });
}

document.addEventListener('DOMContentLoaded', init);
