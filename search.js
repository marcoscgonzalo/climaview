// ClimaView Hash: search.js
//
// Busca de cidades com lista de sugestões (RF01).

// Com menos de 3 letras a API não devolve resultado nenhum, então nem vale a pena perguntar a ela.
const SEARCH_MIN_LENGTH = 3;

// Esperar a pessoa parar de digitar evita uma chamada à API a cada tecla (a cota gratuita é limitada).
const SEARCH_DEBOUNCE_MS = 300;

// Cidades que estão na lista agora, na mesma ordem em que aparecem na tela.
let searchResults = [];

// Posição da opção destacada pelo teclado; -1 significa que nenhuma está destacada.
let activeResultIndex = -1;

let searchDebounceTimer = null;

// Mesma ideia do forecastRequestId: só a resposta da busca mais recente pode mexer na lista.
// Se a pessoa digitou outra coisa enquanto a resposta viajava, mostrá-la confundiria.
let searchRequestId = 0;

// Agrupa os elementos da busca num só lugar, para as funções abaixo não repetirem getElementById.
function getSearchElements() {
  return {
    input: document.getElementById('city-search'),
    popup: document.getElementById('search-popup'),
    message: document.getElementById('search-message'),
    list: document.getElementById('city-results'),
    status: document.getElementById('search-status'),
  };
}

// Mostra "Estado, País" para diferenciar cidades com o mesmo nome (há várias "Santa Maria").
// Quando o estado tem o mesmo nome da cidade (São Paulo, São Paulo), repeti-lo só poluiria.
function formatRegion(place) {
  const state = place.admin1 && place.admin1 !== place.name ? place.admin1 : null;
  return [state, place.country].filter(Boolean).join(', ');
}

// Quando duas cidades da lista têm o mesmo nome, estado e país (por exemplo, três "Recife" na Bahia),
// as linhas ficariam idênticas e a pessoa não teria como saber qual escolher. Nesses casos
// acrescentamos o município (admin2), que a API informa. Se a API não tiver nada que as diferencie,
// elas continuam iguais: é uma limitação dos dados, não do app.
function buildRegionLabels(places) {
  const baseLabels = places.map(formatRegion);
  const keyOf = (place, index) => `${place.name}|${baseLabels[index]}`;

  const counts = new Map();
  places.forEach((place, index) => {
    const key = keyOf(place, index);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });

  return places.map((place, index) => {
    const isRepeated = counts.get(keyOf(place, index)) > 1;
    // Só vale acrescentar o município se ele trouxer informação nova: repetir o nome da cidade
    // ou do estado ("Bahia, Bahia, Brasil") não ajudaria ninguém.
    const addsInfo = place.admin2 && place.admin2 !== place.name && place.admin2 !== place.admin1;

    return isRepeated && addsInfo ? `${place.admin2}, ${baseLabels[index]}` : baseLabels[index];
  });
}

// Leitores de tela não "veem" a lista aparecer; este texto invisível avisa o que aconteceu.
function announceSearch(text) {
  getSearchElements().status.textContent = text;
}

function setActiveResult(index) {
  const { input, list } = getSearchElements();
  activeResultIndex = index;

  [...list.children].forEach((option, optionIndex) => {
    const isActive = optionIndex === index;
    option.setAttribute('aria-selected', String(isActive));
    option.classList.toggle('is-active', isActive);
  });

  // aria-activedescendant diz ao leitor de tela qual opção está "em foco", mesmo com o foco real
  // continuando no campo de texto (assim a pessoa segue digitando enquanto navega pela lista).
  if (index >= 0) {
    const activeOption = list.children[index];
    input.setAttribute('aria-activedescendant', activeOption.id);
    activeOption.scrollIntoView({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}

function closeSearchPopup() {
  const { input, popup } = getSearchElements();
  popup.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  searchResults = [];
  activeResultIndex = -1;
}

// Invalida qualquer busca em andamento: se a resposta dela chegar, será descartada.
function cancelSearch() {
  clearTimeout(searchDebounceTimer);
  searchRequestId += 1;
}

// Cria uma opção da lista. Usamos textContent em vez de innerHTML porque o nome da cidade vem
// da internet: assim ele nunca é interpretado como HTML, mesmo que contenha caracteres estranhos.
function createResultItem(place, index) {
  const item = document.createElement('li');
  item.id = `city-option-${index}`;
  item.className = 'search-result';
  item.setAttribute('role', 'option');
  item.setAttribute('aria-selected', 'false');
  item.dataset.index = String(index);

  const name = document.createElement('span');
  name.className = 'search-result-name';
  name.textContent = place.name;

  const region = document.createElement('span');
  region.className = 'search-result-region';
  region.textContent = place.regionLabel;

  // O espaço entre os dois impede o leitor de tela de juntar "Santa Maria" e "Rio Grande do Sul".
  item.append(name, ' ', region);
  return item;
}

function showSearchResults(places) {
  const { input, popup, message, list } = getSearchElements();

  // Guardamos junto de cada cidade o texto de região já diferenciado, para a lista e o cartão
  // mostrarem exatamente a mesma coisa quando a pessoa escolher.
  const regionLabels = buildRegionLabels(places);
  searchResults = places.map((place, index) => ({ ...place, regionLabel: regionLabels[index] }));

  setActiveResult(-1);
  list.replaceChildren(...searchResults.map(createResultItem));

  message.hidden = true;
  list.hidden = false;
  popup.hidden = false;
  input.setAttribute('aria-expanded', 'true');

  // O elemento da lista é o mesmo de uma busca para outra. Sem isto a lista nova abriria rolada
  // até onde a anterior parou e esconderia a primeira cidade, que costuma ser a mais relevante.
  // Precisa vir DEPOIS de mostrar a lista: o navegador ignora a rolagem de um elemento escondido
  // e, ao exibi-lo de novo, devolve a posição antiga.
  list.scrollTop = 0;

  const count = places.length;
  announceSearch(`${count} ${count === 1 ? 'cidade encontrada' : 'cidades encontradas'}. Use as setas para escolher.`);
}

// Mensagens (buscando, nenhuma cidade, erro) aparecem no mesmo balão da lista, mas sem opções.
function showSearchMessage(text) {
  const { input, popup, message, list } = getSearchElements();

  searchResults = [];
  setActiveResult(-1);
  list.replaceChildren();

  list.hidden = true;
  message.textContent = text;
  message.hidden = false;
  popup.hidden = false;
  input.setAttribute('aria-expanded', 'false');

  announceSearch(text);
}

async function runSearch(query) {
  const requestId = ++searchRequestId;

  // Se já há uma lista na tela, mantemos ela até a nova chegar: trocar por "Buscando..." a cada
  // letra digitada faria o balão piscar.
  if (searchResults.length === 0) {
    showSearchMessage('Buscando cidades...');
  }

  try {
    const places = await fetchCities(query);
    if (requestId !== searchRequestId) {
      return; // a pessoa já digitou outra coisa
    }

    if (places.length === 0) {
      showSearchMessage('Não encontramos essa cidade. Confira o nome e tente de novo.');
    } else {
      showSearchResults(places);
    }
  } catch (error) {
    if (requestId !== searchRequestId) {
      return;
    }

    console.error('Falha ao buscar cidades:', error);
    showSearchMessage('Não foi possível buscar agora. Tente de novo em instantes.');
  }
}

// Disparado a cada letra digitada (ou apagada).
function handleSearchInput() {
  cancelSearch();

  const query = getSearchElements().input.value.trim();
  if (query.length < SEARCH_MIN_LENGTH) {
    closeSearchPopup();
    return;
  }

  searchDebounceTimer = setTimeout(() => runSearch(query), SEARCH_DEBOUNCE_MS);
}

// Usado pelo botão "Buscar" e pelo Enter sem opção escolhida: busca já, sem esperar o debounce.
// Não escolhe a primeira cidade sozinho, porque nomes repetidos são comuns e a escolha é da pessoa.
function searchNow() {
  const { input } = getSearchElements();
  cancelSearch();

  // Devolve o foco ao campo: quem clicou no botão quer navegar pela lista com as setas em seguida.
  input.focus();

  const query = input.value.trim();
  if (query.length < SEARCH_MIN_LENGTH) {
    showSearchMessage(`Digite pelo menos ${SEARCH_MIN_LENGTH} letras para buscar.`);
    return;
  }

  runSearch(query);
}

function isResultsListOpen() {
  const { popup, list } = getSearchElements();
  return !popup.hidden && !list.hidden;
}

// Anda pelas opções com as setas e dá a volta: depois da última vem a primeira, e vice-versa.
function moveActiveResult(step) {
  const count = searchResults.length;
  if (count === 0) {
    return;
  }

  let nextIndex;
  if (activeResultIndex === -1) {
    nextIndex = step > 0 ? 0 : count - 1;
  } else {
    nextIndex = (activeResultIndex + step + count) % count;
  }

  setActiveResult(nextIndex);
}

function selectCity(place) {
  const { input } = getSearchElements();

  input.value = place.name;
  cancelSearch();
  closeSearchPopup();

  showCity({
    name: place.name,
    region: place.regionLabel,
    latitude: place.latitude,
    longitude: place.longitude,
  });
}

function handleSearchKeydown(event) {
  // Durante a digitação por IME (japonês, chinês...) o Enter serve para confirmar o texto
  // que está sendo composto, não para buscar.
  if (event.isComposing) {
    return;
  }

  switch (event.key) {
    case 'ArrowDown':
      if (isResultsListOpen()) {
        event.preventDefault(); // sem isto o cursor do campo também andaria
        moveActiveResult(1);
      }
      break;

    case 'ArrowUp':
      if (isResultsListOpen()) {
        event.preventDefault();
        moveActiveResult(-1);
      }
      break;

    case 'Enter':
      event.preventDefault();
      if (isResultsListOpen() && activeResultIndex >= 0) {
        selectCity(searchResults[activeResultIndex]);
      } else {
        searchNow();
      }
      break;

    case 'Escape':
      if (!getSearchElements().popup.hidden) {
        event.preventDefault(); // sem isto o navegador também apagaria o texto do campo
        closeSearchPopup();
      }
      break;
  }
}

function handleResultClick(event) {
  const option = event.target.closest('[role="option"]');
  if (!option) {
    return;
  }

  const place = searchResults[Number(option.dataset.index)];
  if (place) {
    selectCity(place);
  }
}

// Fecha a lista quando o foco sai da área da busca (Tab para outro lugar, clique fora).
function handleSearchFocusOut(event) {
  const searchBox = document.getElementById('search-box');
  // relatedTarget é o elemento que está recebendo o foco; se ainda for da busca, mantemos aberta.
  if (!searchBox.contains(event.relatedTarget)) {
    // Sem cancelar, uma resposta atrasada reabriria a lista por cima da página.
    cancelSearch();
    closeSearchPopup();
  }
}

function setupSearch() {
  const { input, popup, list } = getSearchElements();

  input.addEventListener('input', handleSearchInput);
  input.addEventListener('keydown', handleSearchKeydown);
  document.getElementById('search-button').addEventListener('click', searchNow);
  list.addEventListener('click', handleResultClick);
  document.getElementById('search-box').addEventListener('focusout', handleSearchFocusOut);

  // Clicar numa opção tiraria o foco do campo e fecharia a lista (pelo focusout) antes de o clique
  // ser processado. Cancelar o mousedown mantém o foco no campo e deixa o clique chegar.
  popup.addEventListener('mousedown', (event) => event.preventDefault());
}
