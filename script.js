// ClimaView Hash: script.js
//
// Ponto de partida do app: qual cidade mostrar, o carregamento dos dados e a ligação dos botões.
// Os outros arquivos são carregados antes deste (veja o <head> do index.html):
// theme.js, api.js, storage.js, render.js, search.js, favorites.js e alerts.js.

// ---------- Cidade atual ----------

// Cidade mostrada ao abrir o app. Ela vale só até a pessoa escolher outra na busca.
const DEFAULT_CITY = { name: 'São Paulo', region: 'São Paulo, Brasil', latitude: -23.55, longitude: -46.63 };

// A cidade que o cartão mostra agora. showCity troca este valor e pede o clima de novo.
let currentCity = DEFAULT_CITY;

// Caminho único para trocar de cidade, usado pela busca e pelos favoritos.
function showCity(city) {
  currentCity = city;
  // O aviso do primeiro favorito se refere ao toque anterior; na cidade nova ele só atrapalharia.
  document.getElementById('favorites-notice').hidden = true;
  renderCityHeader();
  // O botão e a mensagem de alerta passam a ser os da cidade nova.
  hideAlertsMessages();
  updateCardAlertButton();
  // Quem usa leitor de tela não vê o cartão mudar; este aviso diz que a escolha funcionou.
  announceSearch(`Mostrando o clima de ${city.name}.`);
  loadForecast();
}

// ---------- Carregamento ----------

// Roda em paralelo com a previsão, sem atrasá-la. É um dado complementar: se falhar, o quadro
// continua escondido e o resto do app funciona normalmente.
async function loadAirQuality(city, requestId, force) {
  const cached = readCache(AIR_CACHE_KEY, city, isAirData);

  if (isFresh(cached) && !force) {
    renderAirQuality(cached.data);
    return;
  }

  // Esconde o valor da cidade anterior enquanto o novo não chega.
  renderAirQuality(null);

  try {
    const data = await fetchAirQuality(city.latitude, city.longitude);
    if (requestId === forecastRequestId) {
      renderAirQuality(data);
      saveCache(AIR_CACHE_KEY, city, data);
    }
  } catch (error) {
    console.warn('Qualidade do ar indisponível:', error);
  }
}

// Só é usada quando a previsão na tela também é antiga e há o aviso "Atualizado há X".
// Sem o aviso, um valor de horas atrás passaria por atual. Pelo mesmo motivo, o ar não pode
// ser bem mais velho que a previsão, porque o aviso informa a idade dela.
function showSavedAirQuality(city, forecastAge) {
  const cached = readCache(AIR_CACHE_KEY, city, isAirData);
  if (cached && cached.age <= forecastAge + CACHE_FRESH_MS) {
    renderAirQuality(cached.data);
  }
}

// Cada chamada de loadForecast recebe um número. Se a pessoa escolher a cidade A e logo depois
// a B, a resposta de A pode chegar depois da de B; sem esta checagem ela sobrescreveria o cartão
// com a cidade errada.
let forecastRequestId = 0;

// moveFocus é true só quando a pessoa clicou em "Tentar novamente" ou "Atualizar". Nesse caso o
// foco estava num botão que desaparece durante o carregamento, e sem este cuidado ele voltaria ao
// início da página. No carregamento inicial não mexemos no foco.
// force ignora a validade do dado salvo e busca na API de qualquer jeito.
async function loadForecast({ moveFocus = false, force = false } = {}) {
  const requestId = ++forecastRequestId;
  const city = currentCity;
  const cached = readCache(FORECAST_CACHE_KEY, city, isForecastData);
  staleInfo = null;

  // Limpa a hora da cidade anterior: ela ficaria ao lado do nome da cidade nova, o que enganaria.
  setText('current-local-time', '');
  // Sem "await" de propósito: a previsão não deve esperar pela qualidade do ar.
  loadAirQuality(city, requestId, force);

  if (isFresh(cached) && !force) {
    renderForecast(cached.data);
    writeStorage(LAST_CITY_STORAGE_KEY, city);
    return;
  }

  setForecastState('loading');

  try {
    const data = await fetchForecast(city.latitude, city.longitude);
    if (requestId !== forecastRequestId) {
      return; // chegou uma resposta de uma cidade que já não é a atual
    }

    renderForecast(data);
    // Só salvamos a cidade depois de mostrá-la: reabrir o app numa cidade que nunca carregou
    // deixaria a pessoa sem nada para ver.
    saveCache(FORECAST_CACHE_KEY, city, data);
    writeStorage(LAST_CITY_STORAGE_KEY, city);

    if (moveFocus) {
      document.getElementById('current-title').focus();
    }
  } catch (error) {
    if (requestId !== forecastRequestId) {
      return;
    }

    // O detalhe técnico vai para o console; o usuário vê só a mensagem em português.
    console.error('Falha ao carregar a previsão:', error);

    if (cached) {
      renderForecast(cached.data);
      showStaleNotice(cached.age, error);
      showSavedAirQuality(city, cached.age);
      writeStorage(LAST_CITY_STORAGE_KEY, city);
    } else {
      showForecastError(error);
    }

    if (moveFocus) {
      document.getElementById(cached ? 'refresh-button' : 'retry-button').focus();
    }
  }
}

// Quando a conexão volta, atualiza sozinho o que ficou antigo ou com erro.
function handleBackOnline() {
  const hasError = !document.getElementById('current-error').hidden;
  if (staleInfo || hasError) {
    loadForecast({ force: true });
  }
}

// ---------- Inicialização ----------

// Os botões e o cartão só existem depois que o HTML foi lido, então ligamos tudo nesse momento.
// Service workers só funcionam em localhost ou HTTPS. Aberto do disco, o app segue sem instalação.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') {
    return;
  }

  navigator.serviceWorker.register('sw.js').catch((error) => {
    console.warn('Não foi possível ativar o modo sem internet:', error);
  });
}

function initApp() {
  setupThemeToggle();
  loadFavorites();
  // RF08: abre na última cidade consultada; sem ela, na primeira favorita; sem nenhuma, em São Paulo.
  currentCity = getSavedCity() ?? favorites[0] ?? DEFAULT_CITY;
  renderCityHeader();
  setupSearch();
  setupFavorites();
  setupAlerts();
  // A função de seta evita que o evento do clique seja entregue como primeiro argumento.
  document.getElementById('retry-button').addEventListener('click', () => {
    loadForecast({ moveFocus: true, force: true });
  });
  document.getElementById('refresh-button').addEventListener('click', () => {
    loadForecast({ moveFocus: true, force: true });
  });
  window.addEventListener('online', handleBackOnline);
  // O "há X min" precisa acompanhar o relógio enquanto o app fica aberto.
  setInterval(updateStaleText, 60000);
  loadForecast();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', initApp);
