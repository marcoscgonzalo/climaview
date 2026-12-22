// ClimaView Hash: theme.js
//
// Tema claro/escuro (RF10). É o primeiro script carregado, no <head>, para o tema valer antes
// da primeira pintura.

const THEME_STORAGE_KEY = 'climaview-theme';

// O navegador pode bloquear o localStorage (modo privado, cookies desativados).
// Por isso toda leitura e escrita passa por try/catch: sem ele, o app inteiro quebraria
// por causa de uma preferência que é só um detalhe.
function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Sem como salvar: o tema vale só nesta visita, e tudo bem.
  }
}

// Na primeira visita não há escolha salva, então seguimos o que o sistema do usuário pede.
function getSystemTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// O CSS reage ao atributo data-theme, então trocar de tema é só trocar esse atributo.
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

// O botão precisa refletir o tema atual, tanto para quem vê (ícone) quanto para
// quem usa leitor de tela (aria-pressed).
function updateToggleButton(theme) {
  const button = document.getElementById('theme-toggle');
  const icon = document.getElementById('theme-toggle-icon');

  button.setAttribute('aria-pressed', String(theme === 'dark'));
  // O ícone mostra para onde o clique leva: sol no escuro, lua no claro.
  icon.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function setupThemeToggle() {
  const button = document.getElementById('theme-toggle');

  updateToggleButton(document.documentElement.dataset.theme);

  button.addEventListener('click', () => {
    const currentTheme = document.documentElement.dataset.theme;
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';

    applyTheme(nextTheme);
    saveTheme(nextTheme);
    updateToggleButton(nextTheme);
  });
}

// Roda já, durante o carregamento do <head>, para o tema valer antes da primeira pintura.
// Neste momento o botão ainda não existe na página, por isso só aplicamos o tema aqui.
applyTheme(getSavedTheme() ?? getSystemTheme());
