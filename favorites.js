// ClimaView Hash: favorites.js
//
// Cidades favoritas (RF06): a lista salva no navegador, a estrela do cartão e a remoção.

const FAVORITES_STORAGE_KEY = 'climaview-favorites';
const FAVORITES_NOTICE_KEY = 'climaview-favorites-notice';

const FAVORITES_NOTICE = 'Os favoritos ficam salvos só neste navegador.';

// Diferença máxima de coordenadas (cerca de 10 km) para duas entradas serem a mesma cidade.
// A comparação exata não serve: a São Paulo da primeira abertura tem coordenadas um pouco
// diferentes da São Paulo que a busca devolve.
const SAME_CITY_DEGREES = 0.1;

// A lista fica também em memória, para os favoritos funcionarem durante a visita mesmo que o
// navegador não deixe salvar.
let favorites = [];

function loadFavorites() {
  const saved = readStorage(FAVORITES_STORAGE_KEY);
  favorites = Array.isArray(saved) ? saved.filter(isValidCity) : [];
}

function isSameCity(first, second) {
  return first.name === second.name
    && Math.abs(first.latitude - second.latitude) < SAME_CITY_DEGREES
    && Math.abs(first.longitude - second.longitude) < SAME_CITY_DEGREES;
}

function isFavorite(city) {
  return favorites.some((favorite) => isSameCity(favorite, city));
}

// A estrela mostra o estado da cidade que está no cartão. O rótulo não muda: é o aria-pressed
// que diz ao leitor de tela se ela já está marcada.
function updateFavoriteButton() {
  const button = document.getElementById('favorite-button');
  const marked = isFavorite(currentCity);

  button.setAttribute('aria-pressed', String(marked));
  button.setAttribute('aria-label', `Favoritar ${currentCity.name}`);
  setText('favorite-icon', marked ? '★' : '☆');
}

function createFavoriteItem(city, index) {
  const open = createTextElement('button', 'chip', '');
  open.type = 'button';
  open.dataset.index = String(index);
  open.dataset.action = 'open';
  open.append(
    createTextElement('span', 'chip-name', city.name),
    ' ',
    createTextElement('span', 'chip-region', city.region),
  );

  const remove = createTextElement('button', 'chip-remove', '×');
  remove.type = 'button';
  remove.dataset.index = String(index);
  remove.dataset.action = 'remove';
  remove.setAttribute('aria-label', `Remover ${city.name}, ${city.region}, dos favoritos`);

  const item = createTextElement('li', 'favorite-item', '');
  item.append(open, createAlertButton(city, index), remove);
  return item;
}

function renderFavorites() {
  document.getElementById('favorites-list').replaceChildren(...favorites.map(createFavoriteItem));
  document.getElementById('favorites-empty').hidden = favorites.length > 0;
  updateFavoriteButton();
  updateAlertsUI();
}

function setFavorites(nextFavorites) {
  favorites = nextFavorites;
  writeStorage(FAVORITES_STORAGE_KEY, favorites);
  document.getElementById('favorites-notice').hidden = true;
  // Uma mensagem sobre o alerta de uma cidade que saiu da lista confundiria.
  hideAlertsMessages();
  renderFavorites();
}

// Na primeira vez que alguém salva um favorito, avisamos que ele não vai para outros aparelhos.
function showFirstFavoriteNotice() {
  if (readStorage(FAVORITES_NOTICE_KEY)) {
    return false;
  }

  writeStorage(FAVORITES_NOTICE_KEY, true);
  setText('favorites-notice', FAVORITES_NOTICE);
  document.getElementById('favorites-notice').hidden = false;
  return true;
}

function addFavorite(city) {
  const { name, region, latitude, longitude } = city;
  setFavorites([...favorites, { name, region, latitude, longitude }]);

  const notice = showFirstFavoriteNotice() ? ` ${FAVORITES_NOTICE}` : '';
  announceSearch(`${name} adicionada aos favoritos.${notice}`);
}

function removeFavorite(city) {
  // Sem favorita não há alerta: ela sai das duas listas.
  removeAlert(city);
  setFavorites(favorites.filter((favorite) => !isSameCity(favorite, city)));
  announceSearch(`${city.name} removida dos favoritos.`);
}

function toggleCurrentFavorite() {
  if (isFavorite(currentCity)) {
    removeFavorite(currentCity);
  } else {
    addFavorite(currentCity);
  }
}

// O botão clicado some junto com o item. Levamos o foco para o "×" que ficou no lugar dele,
// ou para o título da seção se a lista esvaziou, para quem usa teclado não voltar ao início.
function focusAfterRemoval(index) {
  const removeButtons = document.querySelectorAll('#favorites-list .chip-remove');
  const next = removeButtons[Math.min(index, removeButtons.length - 1)];
  (next ?? document.getElementById('favorites-title')).focus();
}

function handleFavoritesClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) {
    return;
  }

  const index = Number(button.dataset.index);
  const city = favorites[index];

  if (button.dataset.action === 'alert') {
    toggleAlert(city);
  } else if (button.dataset.action === 'remove') {
    removeFavorite(city);
    focusAfterRemoval(index);
  } else {
    // O texto de uma busca anterior contradiria o cartão. Cancelamos a busca aqui também porque há
    // navegadores (Safari) que não tiram o foco do campo quando se toca num botão.
    cancelSearch();
    closeSearchPopup();
    getSearchElements().input.value = '';
    showCity(city);
    // A lista fica no fim da página: levar o foco ao cartão também rola a tela até ele.
    document.getElementById('current-title').focus();
  }
}

function setupFavorites() {
  document.getElementById('favorite-button').addEventListener('click', toggleCurrentFavorite);
  document.getElementById('favorites-list').addEventListener('click', handleFavoritesClick);

  // Com o app aberto em duas abas, sem isto uma apagaria os favoritos salvos pela outra.
  window.addEventListener('storage', (event) => {
    // Sem este filtro, até uma troca de tema em outra aba recriaria a lista e tiraria o foco dela.
    if (event.key !== FAVORITES_STORAGE_KEY && event.key !== null) {
      return;
    }
    loadFavorites();
    renderFavorites();
  });

  renderFavorites();
}
