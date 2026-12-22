// ClimaView Hash: alerts.js
//
// Alertas de chuva das cidades favoritas (RF07): permissão, verificação periódica e notificação.
// Não há servidor: tudo roda nesta página, por isso os alertas só funcionam com o app aberto.

const ALERTS_STORAGE_KEY = 'climaview-alerts';

const RAIN_ALERT_THRESHOLD = 60; // em %, "essa chance ou mais" dispara o alerta
const RAIN_ALERT_WINDOW_HOURS = 3;
const ALERT_CHECK_MS = 15 * 60 * 1000;

// Mesmo que a chance oscile em torno do limite, a mesma cidade não avisa duas vezes neste prazo.
const ALERT_COOLDOWN_MS = 3 * 60 * 60 * 1000;

// Voltar para a aba várias vezes seguidas não deve gastar a cota da API.
const ALERT_MIN_RECHECK_MS = 60 * 1000;

const ALERTS_UNSUPPORTED_MESSAGE = 'Os alertas de chuva ainda não funcionam neste aparelho ou navegador.';

// Uma entrada por cidade com alerta ligado. "armed" diz se o próximo período de chuva deve avisar.
let alerts = [];

let lastAlertCheckAt = 0;

// Cidade cujo pedido de permissão está aberto no navegador; null quando não há nenhum.
let pendingAlertCity = null;

// Fica true se o navegador tiver a Notification mas se recusar a criá-la.
let notificationFailed = false;

function loadAlerts() {
  const saved = readStorage(ALERTS_STORAGE_KEY);
  alerts = Array.isArray(saved) ? saved.filter(isValidCity) : [];
}

function saveAlerts() {
  writeStorage(ALERTS_STORAGE_KEY, alerts);
}

function findAlert(city) {
  return alerts.find((alert) => isSameCity(alert, city));
}

function removeAlert(city) {
  alerts = alerts.filter((alert) => !isSameCity(alert, city));
  saveAlerts();
}

// No Android, o Chrome só mostra notificações por meio de um service worker, que chega com a PWA
// (fase 9). No iPhone, a Notification nem existe fora do app instalado.
function supportsAlerts() {
  return 'Notification' in window && !/Android/i.test(navigator.userAgent) && !notificationFailed;
}

function canNotify() {
  return supportsAlerts() && Notification.permission === 'granted';
}

// ---------- Tela ----------

function createAlertButton(city, index) {
  const button = createTextElement('button', 'chip-alert', '');
  button.type = 'button';
  button.dataset.index = String(index);
  button.dataset.action = 'alert';
  button.setAttribute('aria-label', `Alerta de chuva para ${city.name}, ${city.region}`);
  return button;
}

// O botão do cartão diz por extenso em que estado está o alerta da cidade mostrada.
function updateCardAlertButton() {
  const button = document.getElementById('card-alert-button');
  const supported = supportsAlerts();
  const isPending = pendingAlertCity !== null && isSameCity(pendingAlertCity, currentCity);
  const isOn = canNotify() && findAlert(currentCity) !== undefined;

  let label = isOn ? '🔔 Alerta de chuva ligado' : '🔕 Ativar alerta de chuva';
  if (!supported) {
    label = '🔕 Alerta de chuva indisponível';
  } else if (isPending) {
    label = 'Aguardando sua permissão...';
  }

  button.textContent = label;
  button.disabled = !supported;
  button.classList.toggle('is-on', supported && isOn);

  // Um botão desativado sem motivo parece defeito, e a explicação das favoritas só aparece
  // quando há alguma.
  if (!supported) {
    setText('card-alert-feedback', ALERTS_UNSUPPORTED_MESSAGE);
    document.getElementById('card-alert-feedback').hidden = false;
  }
}

// Muda os sinos no lugar, sem recriar a lista, para quem usa teclado não perder o foco.
function updateAlertsUI() {
  const supported = supportsAlerts();

  document.querySelectorAll('#favorites-list .chip-alert').forEach((button) => {
    const city = favorites[Number(button.dataset.index)];
    // Sem permissão o alerta não toca, então o sino não pode aparecer como ligado.
    const isOn = canNotify() && findAlert(city) !== undefined;

    button.disabled = !supported;
    button.setAttribute('aria-pressed', String(isOn));
    button.textContent = isOn ? '🔔' : '🔕';
  });

  updateCardAlertButton();

  const hint = document.getElementById('alerts-hint');
  hint.hidden = favorites.length === 0;
  hint.textContent = supported
    ? `Toque no sino para ser avisado quando houver ${RAIN_ALERT_THRESHOLD}% ou mais de chance de chuva nas próximas ${RAIN_ALERT_WINDOW_HOURS} horas. Os alertas só funcionam com o app aberto.`
    : ALERTS_UNSUPPORTED_MESSAGE;
}

// A resposta aparece perto de onde a pessoa tocou: junto das favoritas e, se a cidade for a
// que está no cartão, também junto do botão do cartão.
function showAlertsMessage(city, text) {
  const ids = isSameCity(city, currentCity) ? ['alerts-message', 'card-alert-feedback'] : ['alerts-message'];
  ids.forEach((id) => {
    setText(id, text);
    document.getElementById(id).hidden = false;
  });
  announceSearch(text);
}

function hideAlertsMessages() {
  document.getElementById('alerts-message').hidden = true;
  document.getElementById('card-alert-feedback').hidden = true;
}

// ---------- Ligar e desligar ----------

// Pede a permissão deixando visível que o app está esperando a resposta.
async function askPermission(city) {
  pendingAlertCity = city;
  updateAlertsUI();
  showAlertsMessage(city, 'Responda ao pedido do navegador. Se ele não apareceu, procure o ícone de sino na barra de endereço.');

  try {
    return await Notification.requestPermission();
  } catch (error) {
    // Sem isto, a mensagem "Responda ao pedido" ficaria na tela para sempre.
    console.error('Não foi possível pedir a permissão de notificação:', error);
    return 'error';
  } finally {
    pendingAlertCity = null;
    updateAlertsUI();
  }
}

// Explica por que o alerta não foi ligado.
function describePermissionProblem(permission) {
  if (permission === 'error') {
    return 'O navegador não conseguiu pedir a permissão, então o alerta não foi ligado. Recarregue a página e tente de novo.';
  }
  if (permission === 'denied') {
    return 'As notificações estão bloqueadas, então o alerta não vai funcionar. Libere as notificações deste site nas configurações do navegador e tente de novo.';
  }
  if (permission !== 'granted') {
    return 'Sem a permissão de notificação o alerta não funciona. Toque de novo para tentar.';
  }

  // O navegador disse "permitido", mas não guardou a permissão. Acontece em arquivo aberto do disco.
  const tip = window.location.protocol === 'file:' ? ' Abra o app pelo endereço http://localhost em vez do arquivo.' : '';
  return `O navegador não guardou a permissão, então o alerta não foi ligado.${tip}`;
}

async function toggleAlert(city) {
  // Um segundo toque enquanto o pedido está aberto não deve pedir de novo.
  if (!supportsAlerts() || pendingAlertCity) {
    return;
  }

  if (canNotify() && findAlert(city)) {
    removeAlert(city);
    updateAlertsUI();
    showAlertsMessage(city, `Alerta desligado para ${city.name}.`);
    return;
  }

  const wasFavorite = isFavorite(city);
  // O navegador só mostra o pedido de permissão em resposta a um toque, por isso ele fica aqui.
  // Com a permissão já dada não há o que perguntar, nem o que esperar.
  const permission = canNotify() ? 'granted' : await askPermission(city);

  // Vale o que o navegador informa depois: sem isso nenhuma notificação sai.
  if (!canNotify()) {
    showAlertsMessage(city, describePermissionProblem(permission));
    return;
  }

  // A pessoa pode ter removido a favorita enquanto o pedido de permissão estava aberto.
  if (wasFavorite && !isFavorite(city)) {
    return;
  }

  // O alerta só existe para favoritas, então ativar pelo cartão também salva a cidade.
  if (!isFavorite(city)) {
    addFavorite(city);
  }

  removeAlert(city);
  const { name, region, latitude, longitude } = city;
  alerts.push({ name, region, latitude, longitude, armed: true, notifiedAt: 0 });
  saveAlerts();
  updateAlertsUI();
  const saved = wasFavorite ? '' : ' A cidade foi salva nas favoritas.';
  showAlertsMessage(city, `Alerta ligado para ${name}.${saved} Você será avisado se a chance de chuva chegar a ${RAIN_ALERT_THRESHOLD}% nas próximas ${RAIN_ALERT_WINDOW_HOURS} horas.`);
  checkAlert(city);
}

// ---------- Verificação ----------

// Devolve a primeira hora, dentro da janela, que atinge o limite, ou null.
function findRainInWindow(data) {
  const start = findCurrentHourIndex(data);
  if (start === -1) {
    return null;
  }

  for (let offset = 0; offset < RAIN_ALERT_WINDOW_HOURS; offset += 1) {
    const chance = getRainChanceForHour(data.hourly, start + offset);
    if (chance !== null && chance >= RAIN_ALERT_THRESHOLD) {
      return { chance, time: data.hourly.time[start + offset], isCurrentHour: offset === 0 };
    }
  }
  return null;
}

// "a partir das 17h", mas "da 1h" e "da meia-noite".
function formatRainStart(time) {
  const hour = Number(time.slice(11, 13));
  if (hour === 0) {
    return 'a partir da meia-noite';
  }
  return hour === 1 ? 'a partir da 1h' : `a partir das ${hour}h`;
}

// Devolve false se o navegador não conseguiu criar a notificação.
function notifyRain(city, rain) {
  const when = rain.isCurrentHour ? 'nesta hora' : `${formatRainStart(rain.time)} (hora local)`;

  try {
    const notification = new Notification(`Chuva prevista em ${city.name}`, {
      body: `${Math.round(rain.chance)}% de chance de chuva ${when}.`,
      // Com o mesmo "tag", duas abas abertas não empilham duas notificações iguais.
      tag: `climaview-rain-${city.latitude},${city.longitude}`,
      // Sem isto, um aviso novo substituiria o antigo na central de notificações sem som nem destaque.
      renotify: true,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch (error) {
    console.error('Não foi possível criar a notificação:', error);
    notificationFailed = true;
    updateAlertsUI();
    showAlertsMessage(city, 'Este navegador não conseguiu mostrar a notificação. Os alertas não vão funcionar nele.');
    return false;
  }
}

async function checkAlert(city) {
  let data;
  try {
    data = await fetchRainForecast(city.latitude, city.longitude);
  } catch (error) {
    console.warn(`Não foi possível verificar a chuva em ${city.name}:`, error);
    return; // tentamos de novo na próxima verificação
  }

  // Relemos depois da espera: o alerta pode ter sido desligado, ou outra aba já ter avisado.
  if (readStorage(ALERTS_STORAGE_KEY)) {
    loadAlerts();
  }
  const alert = findAlert(city);
  if (!alert || !isFavorite(city) || !canNotify()) {
    return;
  }

  const rain = findRainInWindow(data);
  if (!rain) {
    alert.armed = true;
  } else {
    // Só vemos a chuva acabar se o app estiver aberto nessa hora. Se faz tempo que não a vemos,
    // a chuva de agora é outra, e o alerta precisa voltar a valer.
    const rainLastSeenAt = alert.rainSeenAt ?? alert.notifiedAt;
    if (Date.now() - rainLastSeenAt >= ALERT_COOLDOWN_MS) {
      alert.armed = true;
    }
    alert.rainSeenAt = Date.now();

    if (alert.armed && Date.now() - alert.notifiedAt >= ALERT_COOLDOWN_MS && notifyRain(alert, rain)) {
      alert.armed = false;
      alert.notifiedAt = Date.now();
    }
  }
  saveAlerts();
}

function checkAllAlerts() {
  if (!canNotify()) {
    return;
  }

  lastAlertCheckAt = Date.now();
  alerts.filter(isFavorite).forEach(checkAlert);
}

function handleAlertsVisibility() {
  if (document.visibilityState !== 'visible') {
    return;
  }

  // A permissão pode ter mudado nas configurações enquanto a pessoa estava fora.
  updateAlertsUI();
  if (Date.now() - lastAlertCheckAt >= ALERT_MIN_RECHECK_MS) {
    checkAllAlerts();
  }
}

function setupAlerts() {
  loadAlerts();
  updateAlertsUI();
  document.getElementById('card-alert-button').addEventListener('click', () => toggleAlert(currentCity));

  setInterval(checkAllAlerts, ALERT_CHECK_MS);
  document.addEventListener('visibilitychange', handleAlertsVisibility);
  window.addEventListener('online', checkAllAlerts);
  window.addEventListener('storage', (event) => {
    if (event.key === ALERTS_STORAGE_KEY || event.key === null) {
      loadAlerts();
      updateAlertsUI();
    }
  });

  checkAllAlerts();
}
