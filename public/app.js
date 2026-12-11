
'use strict';

const state = {
  user: null,
  portal: 'student',
  page: 'overview',
  books: [],
  loans: [],
  members: [],
  toastTimer: null
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const THEME_KEY = 'northstar-library-theme';

function applyTheme(theme) {
  const selected = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = selected;

  const next = selected === 'dark' ? 'light' : 'dark';

  $$('[data-theme-toggle]').forEach(button => {
    const icon = button.querySelector('.theme-icon');
    const label = button.querySelector('.theme-label');

    if (icon) {
      icon.textContent = selected === 'dark' ? '☀' : '☾';
    }

    if (label) {
      label.textContent = selected === 'dark' ? 'Light' : 'Dark';
    }

    button.setAttribute('aria-label', `Switch to ${next} theme`);
    button.title = `Switch to ${next} theme`;
  });

  try {
    localStorage.setItem(THEME_KEY, selected);
  } catch (error) {
    console.warn('Could not save theme preference.', error);
  }
}

let initialTheme = 'light';

try {
  initialTheme = localStorage.getItem(THEME_KEY) || 'light';
} catch (error) {
  console.warn('Could not load theme preference.', error);
}

applyTheme(initialTheme);

function getClickElement(event) {
  return event.target instanceof Element ? event.target : null;
}

document.addEventListener('click', event => {
  const target = getClickElement(event);
  if (!target) return;

  const themeButton = target.closest('[data-theme-toggle]');

  if (themeButton) {
    const current = document.documentElement.dataset.theme || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
    return;
  }

  const passwordButton = target.closest('[data-password-toggle]');

  if (passwordButton) {
    const input = document.getElementById(
      passwordButton.dataset.passwordToggle
    );

    if (!input) return;

    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';

    passwordButton.textContent = show ? 'Hide' : 'Show';
    passwordButton.setAttribute(
      'aria-label',
      show ? 'Hide password' : 'Show password'
    );
    passwordButton.setAttribute('aria-pressed', String(show));
  }
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });

  let data = {};

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new Error(
      data.error || `Request failed (${response.status}).`
    );
  }

  return data;
}

function showToast(message) {
  const toast = $('#toast');

  if (!toast) {
    console.warn('Toast element #toast was not found:', message);
    return;
  }

  toast.textContent = String(message ?? '');
  toast.classList.add('show');

  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
  }

  state.toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    state.toastTimer = null;
  }, 3500);
}

function setAuthMessage(message = '', isError = false) {
  const box = $('#auth-message');

  if (!box) return;

  box.textContent = message;
  box.classList.toggle('hidden', !message);
  box.classList.toggle('error', isError);
}

function setPortal(portal) {
  state.portal = portal === 'librarian' ? 'librarian' : 'student';

  $$('[data-portal]').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.portal === state.portal
    );
  });

  const isLibrarian = state.portal === 'librarian';

  const studentTabs = $('#student-auth-tabs');
  const signupForm = $('#signup-form');
  const loginForm = $('#login-form');
  const signupPrompt = $('#student-signup-prompt');
  const librarianNote = $('#librarian-login-note');
  const submitLabel = $('#login-submit-label');
  const heading = $('#auth-heading');
  const subheading = $('#auth-subheading');

  if (studentTabs) studentTabs.classList.toggle('hidden', isLibrarian);
  if (signupForm) signupForm.classList.add('hidden');
  if (loginForm) loginForm.classList.remove('hidden');
  if (signupPrompt) signupPrompt.classList.toggle('hidden', isLibrarian);
  if (librarianNote) librarianNote.classList.toggle('hidden', !isLibrarian);

  if (submitLabel) {
    submitLabel.textContent = isLibrarian
      ? 'Librarian sign in'
      : 'Student sign in';
  }

  if (heading) {
    heading.textContent = isLibrarian
      ? 'Librarian access'
      : 'Welcome back';
  }

  if (subheading) {
    subheading.textContent = isLibrarian
      ? 'Sign in with your authorized library staff account.'
      : 'Sign in to access your student library account.';
  }

  $$('.auth-tab').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.authTab === 'login'
    );
  });

  setAuthMessage('');
}

function showAuth(mode = 'login', message = '', isError = false) {
  const mainApp = $('#main-app');
  const authScreen = $('#auth-screen');

  if (mainApp) mainApp.classList.add('hidden');
  if (authScreen) authScreen.classList.remove('hidden');

  if (mode === 'signup' && state.portal === 'student') {
    const loginForm = $('#login-form');
    const signupForm = $('#signup-form');
    const heading = $('#auth-heading');
    const subheading = $('#auth-subheading');

    if (loginForm) loginForm.classList.add('hidden');
    if (signupForm) signupForm.classList.remove('hidden');

    if (heading) heading.textContent = 'Create your account';

    if (subheading) {
      subheading.textContent =
        'Join the library and get your membership card.';
    }

    $$('.auth-tab').forEach(button => {
      button.classList.toggle(
        'active',
        button.dataset.authTab === 'signup'
      );
    });
  } else {
    setPortal(state.portal);
  }

  setAuthMessage(message, isError);
}

function setFormBusy(form, busy) {
  if (!form) return;

  const button = form.querySelector('button[type="submit"]');
  if (!button) return;

  if (busy) {
    if (!button.dataset.originalHTML) {
      button.dataset.originalHTML = button.innerHTML;
    }

    button.disabled = true;
    button.textContent = 'Please wait…';
  } else {
    button.disabled = false;

    if (button.dataset.originalHTML) {
      button.innerHTML = button.dataset.originalHTML;
      delete button.dataset.originalHTML;
    }
  }
}

function formatDate(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value).slice(0, 10);
  }

  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
}

function updateProfile(user) {
  if (!user) return;

  const name = user.fullName || 'Library member';
  const firstName = name.trim().split(/\s+/)[0] || 'Member';

  const headerName = $('#header-user-name');
  const avatar = $('#header-avatar');
  const role = $('#header-user-role');
  const welcome = $('#welcome-name');
  const librarianWelcome = $('#librarian-welcome');
  const cardName = $('#card-member-name');
  const cardGrade = $('#card-member-grade');
  const cardId = $('#card-member-id');
  const profileName = $('#profile-name');
  const profileEmail = $('#profile-email');
  const profileGrade = $('#profile-grade');
  const profileSince = $('#profile-since');

  if (headerName) headerName.textContent = name;

  if (avatar) {
    avatar.textContent = name.trim().charAt(0).toUpperCase() || 'S';
  }

  if (role) {
    role.textContent = user.role === 'librarian'
      ? 'Librarian'
      : 'Student member';
  }

  if (welcome) welcome.textContent = firstName;
  if (librarianWelcome) librarianWelcome.textContent = firstName;
  if (cardName) cardName.textContent = name;

  if (cardGrade) {
    cardGrade.textContent = user.gradeSection || 'Library Staff';
  }

  if (cardId) {
    cardId.textContent = user.membershipId || 'LIB-STAFF';
  }

  if (profileName) profileName.textContent = name;
  if (profileEmail) profileEmail.textContent = user.email || '—';

  if (profileGrade) {
    profileGrade.textContent = user.gradeSection || 'Library Staff';
  }

  if (profileSince) {
    profileSince.textContent = formatDate(user.memberSince);
  }
}

function enterLibrary(user) {
  if (!user) {
    showAuth('login', 'Could not load your account. Please sign in again.', true);
    return;
  }

  state.user = user;
  state.portal = user.role === 'librarian' ? 'librarian' : 'student';

  const authScreen = $('#auth-screen');
  const mainApp = $('#main-app');

  if (authScreen) authScreen.classList.add('hidden');
  if (mainApp) mainApp.classList.remove('hidden');

  const librarian = state.portal === 'librarian';

  const studentNav = $('#student-nav');
  const librarianNav = $('#librarian-nav');
  const sectionLabel = $('#side-section-label');
  const noteTitle = $('#sidebar-note-title');
  const noteCopy = $('#sidebar-note-copy');

  if (studentNav) studentNav.classList.toggle('hidden', librarian);
  if (librarianNav) librarianNav.classList.toggle('hidden', !librarian);

  if (sectionLabel) {
    sectionLabel.textContent = librarian
      ? 'LIBRARY MANAGEMENT'
      : 'YOUR LIBRARY';
  }

  if (noteTitle) {
    noteTitle.innerHTML = librarian
      ? 'Knowledge grows<br>when shared.'
      : 'A little reading<br>goes a long way.';
  }

  if (noteCopy) {
    noteCopy.textContent = librarian
      ? 'Keep the collection organized and help every reader find a book.'
      : 'Find your next favorite story and enjoy your time in the library.';
  }

  updateProfile(user);
  showPage(librarian ? 'lib-overview' : 'overview');

  refreshLibrary().catch(error => {
    console.error('LIBRARY REFRESH ERROR:', error);
    showToast(`Could not load library information: ${error.message}`);
  });
}

const PAGE_TITLES = {
  overview: 'Overview',
  books: 'Explore books',
  loans: 'My borrowing',
  account: 'My membership',
  'lib-overview': 'Librarian overview',
  members: 'Member management',
  inventory: 'Book inventory',
  circulation: 'Borrowing & returns',
  verification: 'Membership verification',
  cipher: 'Caesar cipher lab'
};

function showPage(page) {
  const librarianPages = [
    'lib-overview',
    'members',
    'inventory',
    'circulation',
    'verification',
    'cipher'
  ];

  const studentPages = [
    'overview',
    'books',
    'loans',
    'account'
  ];

  if (
    state.user?.role === 'librarian' &&
    !librarianPages.includes(page)
  ) return;

  if (
    state.user?.role === 'student' &&
    !studentPages.includes(page)
  ) return;

  if (!PAGE_TITLES[page]) return;

  state.page = page;

  $$('.page').forEach(section => {
    section.classList.toggle(
      'active',
      section.id === `page-${page}`
    );
  });

  $$('.nav-link').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.page === page
    );
  });

  const title = $('#page-title');
  if (title) title.textContent = PAGE_TITLES[page];

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}

document.addEventListener('click', event => {
  const target = getClickElement(event);
  if (!target) return;

  const portalButton = target.closest('[data-portal]');

  if (portalButton) {
    setPortal(portalButton.dataset.portal);
    return;
  }

  const authButton = target.closest('[data-auth-tab], [data-switch-auth]');

  if (authButton) {
    showAuth(
      authButton.dataset.authTab || authButton.dataset.switchAuth
    );
    return;
  }

  const pageButton = target.closest('[data-page], [data-go]');

  if (pageButton) {
    showPage(pageButton.dataset.page || pageButton.dataset.go);
  }
});

function bookCard(book, index = 0) {
  const available = Number(book.available_copies) > 0;

  return `
    <article class="book-card">
      <div class="book-cover tone-${index % 5}">
        <span class="cover-mark">N</span>
      </div>
      <div class="book-info">
        <span class="book-category">${escapeHtml(book.category)}</span>
        <h3>${escapeHtml(book.title)}</h3>
        <p class="book-author">${escapeHtml(book.author)}</p>
        <div class="book-card-bottom">
          <span class="availability ${available ? '' : 'unavailable'}">
            ${available ? `${Number(book.available_copies)} available` : 'Unavailable'}
          </span>
          <button
            type="button"
            class="borrow-button"
            data-borrow-id="${Number(book.id)}"
            ${available ? '' : 'disabled'}>
            ${available ? 'Borrow' : 'Unavailable'}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderStudentDashboard(summary = {}) {
  const titles = $('#stat-titles');
  const available = $('#stat-available');
  const loans = $('#stat-loans');

  if (titles) titles.textContent = summary.bookTitles ?? 0;
  if (available) available.textContent = summary.availableCopies ?? 0;
  if (loans) loans.textContent = summary.activeLoans ?? 0;

  const recent = Array.isArray(summary.recentLoans)
    ? summary.recentLoans
    : [];

  const recentContainer = $('#recent-loans');

  if (recentContainer) {
    recentContainer.innerHTML = recent.length
      ? recent.map(loan => `
          <div class="recent-row">
            <div>
              <strong>${escapeHtml(loan.book_title)}</strong>
              <small>
                Borrowed ${formatDate(loan.borrow_date)}
                · Due ${formatDate(loan.due_date)}
              </small>
            </div>
            <span class="status-pill ${loan.return_date ? 'returned' : ''}">
              ${loan.return_date ? 'Returned' : 'Borrowed'}
            </span>
          </div>
        `).join('')
      : '<div class="empty-state">Your borrowed books will appear here.</div>';
  }

  const featured = $('#featured-books');

  if (featured) {
    featured.innerHTML = state.books
      .slice(0, 4)
      .map((book, index) => bookCard(book, index))
      .join('');
  }
}

function renderBooks() {
  const searchInput = $('#book-search');
  const categorySelect = $('#category-filter');
  const allBooks = $('#all-books');
  const empty = $('#book-empty');

  if (!searchInput || !categorySelect || !allBooks) return;

  const search = searchInput.value.trim().toLowerCase();
  const category = categorySelect.value;

  const filtered = state.books.filter(book => {
    const text = `${book.title || ''} ${book.author || ''} ${book.category || ''}`.toLowerCase();

    const searchMatch = text.includes(search);
    const categoryMatch =
      category === 'all' || book.category === category;

    return searchMatch && categoryMatch;
  });

  allBooks.innerHTML = filtered
    .map((book, index) => bookCard(book, index))
    .join('');

  if (empty) {
    empty.classList.toggle('hidden', filtered.length > 0);
  }

  const categories = [
    ...new Set(
      state.books
        .map(book => book.category)
        .filter(Boolean)
    )
  ].sort();

  const previous = category;

  categorySelect.innerHTML = `
    <option value="all">All categories</option>
    ${categories.map(item => `
      <option value="${escapeHtml(item)}">${escapeHtml(item)}</option>
    `).join('')}
  `;

  categorySelect.value = categories.includes(previous)
    ? previous
    : 'all';
}

function renderStudentLoans() {
  const empty = $('#loans-empty');
  const container = $('#my-loans');

  if (!container) return;

  if (empty) {
    empty.classList.toggle('hidden', state.loans.length > 0);
  }

  container.innerHTML = state.loans.map(loan => `
    <article class="loan-card">
      <div>
        <div class="loan-book-title">${escapeHtml(loan.book_title)}</div>
        <div class="loan-book-author">${escapeHtml(loan.book_author || '')}</div>
      </div>
      <div class="loan-dates">
        <div>
          <small>Borrowed</small>
          <strong>${formatDate(loan.borrow_date)}</strong>
        </div>
        <div>
          <small>Due date</small>
          <strong>${formatDate(loan.due_date)}</strong>
        </div>
      </div>
      ${
        loan.return_date
          ? '<span class="status-pill returned">Returned</span>'
          : `<button class="return-button" type="button" data-return-id="${Number(loan.id)}">Return book</button>`
      }
    </article>
  `).join('');
}

function renderLibrarianDashboard(summary = {}) {
  const values = {
    '#lib-stat-members': summary.members,
    '#lib-stat-titles': summary.bookTitles,
    '#lib-stat-copies': summary.totalCopies,
    '#lib-stat-available': summary.availableCopies,
    '#lib-stat-active': summary.activeLoans,
    '#lib-stat-overdue': summary.overdueLoans
  };

  Object.entries(values).forEach(([selector, value]) => {
    const element = $(selector);
    if (element) element.textContent = value ?? 0;
  });

  const recent = Array.isArray(summary.recentLoans)
    ? summary.recentLoans
    : [];

  const container = $('#lib-recent-loans');
  if (!container) return;

  container.innerHTML = recent.length
    ? recent.map(loan => {
        const overdue =
          !loan.return_date &&
          loan.due_date < new Date().toISOString().slice(0, 10);

        const status = loan.return_date
          ? 'Returned'
          : overdue
            ? 'Overdue'
            : 'Borrowed';

        return `
          <tr>
            <td>${escapeHtml(loan.full_name)}</td>
            <td>${escapeHtml(loan.book_title)}</td>
            <td>${formatDate(loan.borrow_date)}</td>
            <td>${formatDate(loan.due_date)}</td>
            <td>
              <span class="status-pill ${loan.return_date ? 'returned' : overdue ? 'overdue' : ''}">
                ${status}
              </span>
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="5" class="table-empty">No transactions recorded yet.</td></tr>';
}

function renderMembers() {
  const searchInput = $('#member-search');
  const container = $('#members-table-body');

  if (!container) return;

  const term = searchInput
    ? searchInput.value.trim().toLowerCase()
    : '';

  const rows = state.members.filter(member => {
    const text = [
      member.full_name,
      member.grade_section,
      member.membership_id,
      member.email
    ].join(' ').toLowerCase();

    return text.includes(term);
  });

  container.innerHTML = rows.length
    ? rows.map(member => `
        <tr>
          <td><strong>${escapeHtml(member.full_name)}</strong></td>
          <td>${escapeHtml(member.grade_section)}</td>
          <td><code>${escapeHtml(member.membership_id)}</code></td>
          <td>${escapeHtml(member.email || '—')}</td>
          <td>${Number(member.active_loans || 0)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="table-empty">No matching members found.</td></tr>';
}

function renderInventory() {
  const searchInput = $('#inventory-search');
  const container = $('#inventory-table-body');
  const loanBookSelect = $('#loan-book-id');

  const term = searchInput
    ? searchInput.value.trim().toLowerCase()
    : '';

  const rows = state.books.filter(book => {
    const text = `${book.title || ''} ${book.author || ''} ${book.category || ''}`;
    return text.toLowerCase().includes(term);
  });

  if (container) {
    container.innerHTML = rows.length
      ? rows.map(book => `
          <tr>
            <td><strong>${escapeHtml(book.title)}</strong></td>
            <td>${escapeHtml(book.author)}</td>
            <td>${escapeHtml(book.category)}</td>
            <td>${Number(book.total_copies)}</td>
            <td>${Number(book.available_copies)}</td>
            <td>
              <button
                class="small-action"
                type="button"
                data-edit-book="${Number(book.id)}">
                Edit
              </button>
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="6" class="table-empty">No matching books found.</td></tr>';
  }

  if (loanBookSelect) {
    loanBookSelect.innerHTML = `
      <option value="">Choose a book</option>
      ${state.books.map(book => `
        <option
          value="${Number(book.id)}"
          ${Number(book.available_copies) < 1 ? 'disabled' : ''}>
          ${escapeHtml(book.title)} (${Number(book.available_copies)} available)
        </option>
      `).join('')}
    `;
  }
}

function renderLibrarianLoans() {
  const searchInput = $('#loan-search');
  const container = $('#librarian-loans-body');

  if (!container) return;

  const term = searchInput
    ? searchInput.value.trim().toLowerCase()
    : '';

  const rows = state.loans.filter(loan => {
    const text = [
      loan.full_name,
      loan.membership_id,
      loan.book_title
    ].join(' ').toLowerCase();

    return text.includes(term);
  });

  container.innerHTML = rows.length
    ? rows.map(loan => {
        const overdue =
          !loan.return_date &&
          loan.due_date < new Date().toISOString().slice(0, 10);

        const status = loan.return_date
          ? 'Returned'
          : overdue
            ? 'Overdue'
            : 'Borrowed';

        return `
          <tr>
            <td><strong>${escapeHtml(loan.full_name)}</strong></td>
            <td><code>${escapeHtml(loan.membership_id)}</code></td>
            <td>${escapeHtml(loan.book_title)}</td>
            <td>${formatDate(loan.borrow_date)}</td>
            <td>${formatDate(loan.due_date)}</td>
            <td>
              ${
                loan.return_date
                  ? '<span class="status-pill returned">Returned</span>'
                  : `<button class="small-action" type="button" data-librarian-return="${Number(loan.id)}">Mark returned</button>`
              }
              ${
                !loan.return_date && overdue
                  ? '<span class="status-pill overdue">Overdue</span>'
                  : ''
              }
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="6" class="table-empty">No matching borrowing records found.</td></tr>';
}

async function refreshLibrary() {
  if (!state.user) return;

  if (state.user.role === 'librarian') {
    const [summary, members, books, loans] = await Promise.all([
      api('/api/librarian/dashboard'),
      api('/api/librarian/members'),
      api('/api/librarian/books'),
      api('/api/librarian/loans')
    ]);

    if (
      !Array.isArray(members) ||
      !Array.isArray(books) ||
      !Array.isArray(loans)
    ) {
      throw new Error('The server returned an unexpected library data format.');
    }

    state.members = members;
    state.books = books;
    state.loans = loans;

    renderLibrarianDashboard(summary);
    renderMembers();
    renderInventory();
    renderLibrarianLoans();

    return;
  }

  const [summary, books, loans, profile] = await Promise.all([
    api('/api/dashboard'),
    api('/api/books'),
    api('/api/loans'),
    api('/api/profile')
  ]);

  if (
    !Array.isArray(books) ||
    !Array.isArray(loans) ||
    !profile?.user
  ) {
    throw new Error('The server returned an unexpected account data format.');
  }

  state.user = profile.user;
  state.books = books;
  state.loans = loans;

  updateProfile(profile.user);
  renderStudentDashboard(summary);
  renderBooks();
  renderStudentLoans();
}

async function checkExistingSession() {
  try {
    const data = await api('/api/auth/me');

    if (data.authenticated && data.user) {
      enterLibrary(data.user);
    } else {
      state.portal = 'student';
      setPortal('student');
      showAuth('login');
    }
  } catch (error) {
    console.error('SESSION CHECK ERROR:', error);

    setPortal('student');
    showAuth(
      'login',
      `Could not connect to the server: ${error.message}`,
      true
    );
  }
}

// STUDENT SIGN UP

const signupForm = $('#signup-form');

if (signupForm) {
  signupForm.addEventListener('submit', async event => {
    event.preventDefault();

    if (state.portal !== 'student') return;

    const form = event.currentTarget;
    const password = $('#signup-password')?.value || '';
    const confirmPassword = $('#signup-confirm')?.value || '';

    if (password !== confirmPassword) {
      setAuthMessage('Your passwords do not match.', true);
      return;
    }

    if (password.length < 8) {
      setAuthMessage(
        'Your password must contain at least 8 characters.',
        true
      );
      return;
    }

    setFormBusy(form, true);
    setAuthMessage('Creating your account...');

    try {
      const result = await api('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          fullName: $('#signup-name')?.value || '',
          gradeSection: $('#signup-grade')?.value || '',
          email: $('#signup-email')?.value || '',
          password
        })
      });

      const session = await api('/api/auth/me');

      if (!session.authenticated || !session.user) {
        throw new Error(
          'Account was created but the login session could not be loaded. Please sign in.'
        );
      }

      form.reset();
      enterLibrary(session.user);

      showToast(
        `Welcome! Your library ID is ${result.membershipId}.`
      );

    } catch (error) {
      console.error('SIGN UP ERROR:', error);
      setAuthMessage(error.message, true);
    } finally {
      setFormBusy(form, false);
    }
  });
} else {
  console.warn('The #signup-form element was not found.');
}

// STUDENT AND LIBRARIAN SIGN IN

const loginForm = $('#login-form');

if (loginForm) {
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();

    const form = event.currentTarget;

    setFormBusy(form, true);
    setAuthMessage('Signing you in...');

    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: $('#login-email')?.value || '',
          password: $('#login-password')?.value || '',
          portal: state.portal
        })
      });

      const session = await api('/api/auth/me');

      if (!session.authenticated || !session.user) {
        throw new Error(
          'Could not load your account. Please sign in again.'
        );
      }

      if (
        state.portal === 'librarian' &&
        session.user.role !== 'librarian'
      ) {
        throw new Error('This account does not have librarian access.');
      }

      if (
        state.portal === 'student' &&
        session.user.role !== 'student'
      ) {
        throw new Error('Please use the correct sign-in portal.');
      }

      form.reset();
      enterLibrary(session.user);

      showToast(
        state.portal === 'librarian'
          ? 'Welcome to the librarian portal.'
          : 'Welcome back to Northstar Library.'
      );

    } catch (error) {
      console.error('SIGN IN ERROR:', error);
      setAuthMessage(error.message, true);
    } finally {
      setFormBusy(form, false);
    }
  });
} else {
  console.warn('The #login-form element was not found.');
}

// LOG OUT

const logoutButton = $('#logout-button');

if (logoutButton) {
  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;

    try {
      await api('/api/auth/logout', {
        method: 'POST'
      });

      state.user = null;
      state.books = [];
      state.loans = [];
      state.members = [];
      state.portal = 'student';
      state.page = 'overview';

      const mainApp = $('#main-app');
      if (mainApp) mainApp.classList.add('hidden');

      setPortal('student');
      showAuth('login', 'You have successfully signed out.');

    } catch (error) {
      console.error('LOGOUT ERROR:', error);
      showToast(`Could not sign out: ${error.message}`);
    } finally {
      logoutButton.disabled = false;
    }
  });
} else {
  console.warn('The #logout-button element was not found.');
}

// SEARCH AND FILTER EVENTS

const bookSearch = $('#book-search');
if (bookSearch) {
  bookSearch.addEventListener('input', renderBooks);
}

const categoryFilter = $('#category-filter');
if (categoryFilter) {
  categoryFilter.addEventListener('change', renderBooks);
}

const memberSearch = $('#member-search');
if (memberSearch) {
  memberSearch.addEventListener('input', renderMembers);
}

const inventorySearch = $('#inventory-search');
if (inventorySearch) {
  inventorySearch.addEventListener('input', renderInventory);
}

const loanSearch = $('#loan-search');
if (loanSearch) {
  loanSearch.addEventListener('input', renderLibrarianLoans);
}

// STUDENT BORROWING, RETURNS AND LIBRARIAN ACTIONS

document.addEventListener('click', async event => {
  const target = getClickElement(event);
  if (!target) return;

  const borrow = target.closest('[data-borrow-id]');

  if (borrow) {
    borrow.disabled = true;

    try {
      const result = await api('/api/loans', {
        method: 'POST',
        body: JSON.stringify({
          bookId: Number(borrow.dataset.borrowId)
        })
      });

      await refreshLibrary();

      showToast(
        `${result.message || 'Book borrowed.'} Due date: ${formatDate(result.dueDate)}`
      );

    } catch (error) {
      showToast(error.message);
      borrow.disabled = false;
    }

    return;
  }

  const returnButton = target.closest('[data-return-id]');

  if (returnButton) {
    returnButton.disabled = true;

    try {
      const result = await api('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          loanId: Number(returnButton.dataset.returnId)
        })
      });

      await refreshLibrary();
      showToast(result.message || 'Book returned.');

    } catch (error) {
      showToast(error.message);
      returnButton.disabled = false;
    }

    return;
  }

  const librarianReturn = target.closest('[data-librarian-return]');

  if (librarianReturn) {
    librarianReturn.disabled = true;

    try {
      const result = await api('/api/librarian/returns', {
        method: 'POST',
        body: JSON.stringify({
          loanId: Number(librarianReturn.dataset.librarianReturn)
        })
      });

      await refreshLibrary();
      showToast(result.message || 'Return recorded.');

    } catch (error) {
      showToast(error.message);
      librarianReturn.disabled = false;
    }

    return;
  }

  const editBook = target.closest('[data-edit-book]');

  if (editBook) {
    const id = Number(editBook.dataset.editBook);
    const book = state.books.find(
      item => Number(item.id) === id
    );

    if (!book) return;

    const title = window.prompt('Book title:', book.title);
    if (title === null) return;

    const author = window.prompt('Author:', book.author);
    if (author === null) return;

    const category = window.prompt('Category:', book.category);
    if (category === null) return;

    const totalCopiesText = window.prompt(
      'Total copies:',
      String(book.total_copies)
    );

    if (totalCopiesText === null) return;

    const totalCopies = Number(totalCopiesText);

    if (
      !Number.isInteger(totalCopies) ||
      totalCopies < 1
    ) {
      showToast('Total copies must be a whole number greater than zero.');
      return;
    }

    if (!title.trim() || !author.trim() || !category.trim()) {
      showToast('Please complete all book details.');
      return;
    }

    editBook.disabled = true;

    try {
      await api('/api/librarian/books/update', {
        method: 'POST',
        body: JSON.stringify({
          id,
          title: title.trim(),
          author: author.trim(),
          category: category.trim(),
          totalCopies
        })
      });

      await refreshLibrary();
      showToast('Book details updated.');

    } catch (error) {
      showToast(error.message);
      editBook.disabled = false;
    }
  }
});

// LIBRARIAN: REGISTER A STUDENT MEMBER

const memberForm = $('#member-form');

if (memberForm) {
  memberForm.addEventListener('submit', async event => {
    event.preventDefault();

    const form = event.currentTarget;
    const message = $('#member-form-message');
    const button = form.querySelector('button[type="submit"]');

    if (button) button.disabled = true;

    try {
      const result = await api('/api/librarian/members', {
        method: 'POST',
        body: JSON.stringify({
          fullName: $('#member-name')?.value || '',
          gradeSection: $('#member-grade')?.value || ''
        })
      });

      form.reset();

      if (message) {
        message.classList.remove('hidden', 'error');
        message.textContent =
          `Member registered. Membership ID: ${result.membershipId}`;
      }

      await refreshLibrary();
      showToast('Student membership registered.');

    } catch (error) {
      if (message) {
        message.classList.remove('hidden');
        message.classList.add('error');
        message.textContent = error.message;
      } else {
        showToast(error.message);
      }
    } finally {
      if (button) button.disabled = false;
    }
  });
}

// LIBRARIAN: ADD A BOOK

const bookForm = $('#book-form');

if (bookForm) {
  bookForm.addEventListener('submit', async event => {
    event.preventDefault();

    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');

    if (button) button.disabled = true;

    try {
      const totalCopies = Number($('#new-book-copies')?.value);

      if (!Number.isInteger(totalCopies) || totalCopies < 1) {
        throw new Error('Enter a valid number of copies.');
      }

      await api('/api/librarian/books', {
        method: 'POST',
        body: JSON.stringify({
          title: $('#new-book-title')?.value || '',
          author: $('#new-book-author')?.value || '',
          category: $('#new-book-category')?.value || '',
          totalCopies
        })
      });

      form.reset();

      const copiesInput = $('#new-book-copies');
      if (copiesInput) copiesInput.value = '1';

      await refreshLibrary();
      showToast('Book added to the collection.');

    } catch (error) {
      showToast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  });
}

// LIBRARIAN: RECORD A BORROWING

const librarianLoanForm = $('#librarian-loan-form');

if (librarianLoanForm) {
  librarianLoanForm.addEventListener('submit', async event => {
    event.preventDefault();

    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');

    if (button) button.disabled = true;

    try {
      const membershipInput = $('#loan-member-id');
      const bookInput = $('#loan-book-id');

      const membershipId = membershipInput
        ? membershipInput.value.trim().toLowerCase()
        : '';

      const member = state.members.find(item =>
        String(item.membership_id || '').toLowerCase() === membershipId
      );

      if (!member) {
        throw new Error(
          'Membership ID was not found. Check the ID in Member management.'
        );
      }

      const bookId = Number(bookInput?.value);

      if (!Number.isInteger(bookId) || bookId < 1) {
        throw new Error('Please select a valid book.');
      }

      const result = await api('/api/librarian/loans', {
        method: 'POST',
        body: JSON.stringify({
          memberId: member.id,
          bookId
        })
      });

      form.reset();
      await refreshLibrary();

      showToast(
        `${result.message || 'Borrowing recorded.'} Due date: ${formatDate(result.dueDate)}`
      );

    } catch (error) {
      showToast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  });
}

// LIBRARIAN: VERIFY MEMBERSHIP ID USING MODULO 10

const verifyForm = $('#verify-form');

if (verifyForm) {
  verifyForm.addEventListener('submit', async event => {
    event.preventDefault();

    const output = $('#verify-result');

    try {
      const result = await api('/api/verify', {
        method: 'POST',
        body: JSON.stringify({
          membershipId: $('#verify-id')?.value || ''
        })
      });

      if (!output) {
        console.warn('The #verify-result element was not found.');
        return;
      }

      output.classList.remove(
        'hidden',
        'result-success',
        'result-error'
      );

      output.classList.add(
        result.valid ? 'result-success' : 'result-error'
      );

      output.innerHTML = `
        <strong>${result.valid ? 'Membership verified' : 'Verification result'}</strong>
        <p>${escapeHtml(result.message)}</p>

        ${
          result.formatValid
            ? `
              <div class="math-breakdown">
                <span>Digits: <b>${escapeHtml(result.digitsText)}</b></span>
                <span>Sum: <b>${Number(result.sum)}</b></span>
                <span>Remainder: <b>${Number(result.remainder)}</b></span>
                <span>Check digit: <b>${Number(result.enteredCheckDigit)}</b></span>
              </div>
            `
            : ''
        }

        ${
          result.member
            ? `<p>Student: ${escapeHtml(result.member.full_name)} · ${escapeHtml(result.member.grade_section)}</p>`
            : ''
        }
      `;

    } catch (error) {
      if (output) {
        output.classList.remove('hidden', 'result-success');
        output.classList.add('result-error');
        output.textContent = error.message;
      } else {
        showToast(error.message);
      }
    }
  });
}

// LIBRARIAN: CAESAR CIPHER USING MODULO 26

const cipherForm = $('#cipher-form');

if (cipherForm) {
  cipherForm.addEventListener('submit', async event => {
    event.preventDefault();

    const output = $('#cipher-result');

    try {
      const result = await api('/api/cipher', {
        method: 'POST',
        body: JSON.stringify({
          text: $('#cipher-input')?.value || '',
          mode: $('#cipher-mode')?.value || 'encrypt',
          shift: Number($('#cipher-shift')?.value ?? 3)
        })
      });

      if (!output) {
        console.warn('The #cipher-result element was not found.');
        return;
      }

      const steps = Array.isArray(result.steps)
        ? result.steps
        : [];

      output.classList.remove('hidden', 'result-error');
      output.classList.add('result-success');

      output.innerHTML = `
        <strong>
          ${result.mode === 'decrypt' ? 'Decrypted message' : 'Encrypted message'}
        </strong>

        <div class="cipher-output">${escapeHtml(result.result)}</div>

        <p>
          Formula: <code>${escapeHtml(result.formula)}</code>
          · Key: ${Number(result.shift)}
        </p>

        <details>
          <summary>Show letter-by-letter calculations</summary>
          <div class="cipher-steps">
            ${
              steps.length
                ? steps.map(step => `
                    <span>
                      ${escapeHtml(step.input)} (${Number(step.inputValue)})
                      → ${escapeHtml(step.output)} (${Number(step.outputValue)}):
                      ${escapeHtml(step.calculation)}
                    </span>
                  `).join('')
                : '<span>No calculation details were returned.</span>'
            }
          </div>
        </details>
      `;

    } catch (error) {
      if (output) {
        output.classList.remove('hidden', 'result-success');
        output.classList.add('result-error');
        output.textContent = error.message;
      } else {
        showToast(error.message);
      }
    }
  });
}

// START THE APPLICATION

checkExistingSession();
