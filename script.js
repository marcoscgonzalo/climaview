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

// A previsão que está na tela, com o horário em que foi obtida. null enquanto carrega ou dá erro.
// Fica na memória para a atualização funcionar mesmo se o navegador não deixar salvar.
let shownForecast = null;

// Depois de uma falha, esperamos um pouco antes de tentar sozinhos, para não gastar a cota da API.
const REFRESH_RETRY_MS = 5 * 60 * 1000;
let lastRefreshFailureAt = 0;
let isRefreshing = false;

function setShownForecast(data, age) {
  shownForecast = { city: currentCity, data, savedAt: Date.now() - age, hour: getCityNow(data).slice(0, 13) };
}

// A previsão que já está na tela serve de reserva quando o navegador não deixa salvar.
// Devolve no mesmo formato do readCache.
function getShownCache(city) {
  if (shownForecast?.city !== city) {
    return null;
  }

  const age = Date.now() - shownForecast.savedAt;
  return age >= 0 && age <= CACHE_MAX_AGE_MS ? { data: shownForecast.data, age } : null;
}

// moveFocus é true só quando a pessoa clicou em "Tentar novamente" ou "Atualizar". Nesse caso o
// foco estava num botão que desaparece durante o carregamento, e sem este cuidado ele voltaria ao
// início da página. No carregamento inicial não mexemos no foco.
// force ignora a validade do dado salvo e busca na API de qualquer jeito.
async function loadForecast({ moveFocus = false, force = false } = {}) {
  const requestId = ++forecastRequestId;
  const city = currentCity;
  const cached = readCache(FORECAST_CACHE_KEY, city, isForecastData)
    ?? (canSaveData() ? null : getShownCache(city));
  staleInfo = null;
  shownForecast = null;
  // Uma falha anterior, talvez de outra cidade, não deve atrasar a atualização desta.
  lastRefreshFailureAt = 0;

  // Limpa a hora da cidade anterior: ela ficaria ao lado do nome da cidade nova, o que enganaria.
  setText('current-local-time', '');
  // Sem "await" de propósito: a previsão não deve esperar pela qualidade do ar.
  loadAirQuality(city, requestId, force);

  if (isFresh(cached) && !force) {
    renderForecast(cached.data);
    setShownForecast(cached.data, cached.age);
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
    setShownForecast(data, 0);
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
      setShownForecast(cached.data, cached.age);
      lastRefreshFailureAt = Date.now();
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

// Redesenha sem tirar a pessoa do lugar: a faixa de horas continua onde ela tinha rolado.
function redrawForecast(data) {
  const hourlyList = document.getElementById('hourly-list');
  const scroll = hourlyList.scrollLeft;
  renderForecast(data);
  hourlyList.scrollLeft = scroll;
  // renderForecast esconde o aviso de dado antigo; se o dado continua antigo, ele volta.
  document.getElementById('stale-notice').hidden = !staleInfo;
}

// Busca dados novos por trás da tela, sem o "Carregando", para nada piscar.
async function refreshInBackground() {
  if (isRefreshing) {
    return;
  }

  const requestId = ++forecastRequestId;
  const city = currentCity;
  isRefreshing = true;

  // As duas chamadas saem juntas, mas a previsão não espera pela qualidade do ar.
  const airRequest = fetchAirQuality(city.latitude, city.longitude).catch((error) => {
    console.warn('Qualidade do ar indisponível:', error);
    return null;
  });

  let data = null;
  let failure = null;
  try {
    data = await fetchForecast(city.latitude, city.longitude);
    // Resposta incompleta deixaria a tela misturando dado novo e antigo.
    if (!isForecastData(data)) {
      throw new Error('A previsão chegou incompleta');
    }
  } catch (error) {
    failure = error;
  }
  isRefreshing = false;

  if (requestId !== forecastRequestId) {
    return; // a pessoa trocou de cidade enquanto isso
  }

  if (failure) {
    console.warn('Não foi possível atualizar a previsão:', failure);
    lastRefreshFailureAt = Date.now();
    // Se o aviso já está na tela, não repetimos para quem usa leitor de tela.
    if (!staleInfo) {
      showStaleNotice(Math.max(0, Date.now() - shownForecast.savedAt), failure);
    }
    return;
  }

  applyNewForecast(city, data);

  const air = await airRequest;
  if (requestId === forecastRequestId) {
    applyNewAirQuality(city, air);
  }
}

function applyNewForecast(city, data) {
  // O botão "Atualizar" vai sumir; quem estava nele não pode voltar ao início da página.
  const hadFocus = document.activeElement === document.getElementById('refresh-button');

  staleInfo = null;
  lastRefreshFailureAt = 0;
  setShownForecast(data, 0);
  redrawForecast(data);
  saveCache(FORECAST_CACHE_KEY, city, data);

  if (hadFocus) {
    // Sem rolar: a pessoa não pediu esta atualização e pode estar lendo outra parte da página.
    document.getElementById('current-title').focus({ preventScroll: true });
  }
}

function applyNewAirQuality(city, air) {
  if (air) {
    renderAirQuality(air);
    saveCache(AIR_CACHE_KEY, city, air);
    return;
  }

  // Uma falha momentânea não apaga um valor recente.
  const cached = readCache(AIR_CACHE_KEY, city, isAirData);
  const isRecent = cached !== null && cached.age <= 2 * CACHE_FRESH_MS;
  renderAirQuality(isRecent ? cached.data : null);
}

// Sem isto, voltar ao app horas depois mostraria o tempo antigo como se fosse o de agora.
function refreshForecast() {
  if (document.visibilityState !== 'visible' || !shownForecast || isRefreshing) {
    return;
  }

  const { data, savedAt, hour } = shownForecast;
  const age = Date.now() - savedAt;

  // Velho demais para continuar na tela: recomeça do zero, com as regras de sempre.
  if (age >= CACHE_MAX_AGE_MS) {
    loadForecast({ force: true });
    return;
  }

  // O relógio e a hora "Agora" andam mesmo sem dado novo.
  setText('current-local-time', `Hora local: ${getCityLocalTime(data)}`);
  if (getCityNow(data).slice(0, 13) !== hour) {
    shownForecast.hour = getCityNow(data).slice(0, 13);
    redrawForecast(data);
  }

  // Idade ou espera negativas significam que o relógio do aparelho foi atrasado.
  const isOutdated = age < 0 || age >= CACHE_FRESH_MS;
  const sinceFailure = Date.now() - lastRefreshFailureAt;
  if (isOutdated && (sinceFailure < 0 || sinceFailure >= REFRESH_RETRY_MS)) {
    refreshInBackground();
  }
}

// Quando a conexão volta, atualiza sozinho o que ficou antigo ou com erro.
function handleBackOnline() {
  const hasError = !document.getElementById('current-error').hidden;
  if (hasError) {
    loadForecast({ force: true });
  } else if (staleInfo && shownForecast) {
    // Com previsão na tela, atualizamos por trás para a pessoa não perder o ponto da leitura.
    refreshInBackground();
  }
}

// ---------- Inicialização ----------

// Service workers só funcionam em localhost ou HTTPS. Aberto do disco, o app segue sem instalação.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') {
    return;
  }

  navigator.serviceWorker.register('sw.js').catch((error) => {
    console.warn('Não foi possível ativar o modo sem internet:', error);
  });
}

// Os botões e o cartão só existem depois que o HTML foi lido, então ligamos tudo nesse momento.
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
  // Com o app aberto, o relógio, o "há X min" e os dados precisam acompanhar o tempo.
  setInterval(() => {
    updateStaleText();
    refreshForecast();
  }, 60000);
  document.addEventListener('visibilitychange', refreshForecast);
  loadForecast();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', initApp);
