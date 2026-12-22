// ClimaView Hash: render.js
//
// Tudo o que aparece no cartão e nas listas de previsão.

// ---------- Condição do tempo e formatação ----------

// Códigos de condição do tempo da Open-Meteo (padrão WMO). Quando o ícone da noite
// é diferente do ícone do dia (o céu limpo vira lua), ele vem em nightIcon.
const WEATHER_CODES = {
  0: { text: 'Céu limpo', icon: '☀️', nightIcon: '🌙' },
  // "Poucas nuvens" serve de dia e de noite; "predomínio de sol" soaria errado depois do pôr do sol.
  1: { text: 'Poucas nuvens', icon: '🌤️', nightIcon: '🌙' },
  2: { text: 'Parcialmente nublado', icon: '⛅', nightIcon: '☁️' },
  3: { text: 'Nublado', icon: '☁️' },
  45: { text: 'Neblina', icon: '🌫️' },
  48: { text: 'Neblina com geada', icon: '🌫️' },
  51: { text: 'Garoa fraca', icon: '🌦️' },
  53: { text: 'Garoa', icon: '🌦️' },
  55: { text: 'Garoa forte', icon: '🌧️' },
  56: { text: 'Garoa congelante fraca', icon: '🌧️' },
  57: { text: 'Garoa congelante forte', icon: '🌧️' },
  61: { text: 'Chuva fraca', icon: '🌧️' },
  63: { text: 'Chuva', icon: '🌧️' },
  65: { text: 'Chuva forte', icon: '🌧️' },
  66: { text: 'Chuva congelante fraca', icon: '🌧️' },
  67: { text: 'Chuva congelante forte', icon: '🌧️' },
  71: { text: 'Neve fraca', icon: '🌨️' },
  73: { text: 'Neve', icon: '🌨️' },
  75: { text: 'Neve forte', icon: '❄️' },
  77: { text: 'Grãos de neve', icon: '🌨️' },
  80: { text: 'Pancadas de chuva fracas', icon: '🌦️' },
  81: { text: 'Pancadas de chuva', icon: '🌧️' },
  82: { text: 'Pancadas de chuva fortes', icon: '🌧️' },
  85: { text: 'Pancadas de neve fracas', icon: '🌨️' },
  86: { text: 'Pancadas de neve fortes', icon: '❄️' },
  95: { text: 'Trovoadas', icon: '⛈️' },
  96: { text: 'Trovoadas com granizo fraco', icon: '⛈️' },
  99: { text: 'Trovoadas com granizo forte', icon: '⛈️' },
};

// Se a API algum dia mandar um código que não conhecemos, mostramos algo neutro em vez de quebrar.
const UNKNOWN_WEATHER = { text: 'Condição indisponível', icon: '🌡️' };

function describeWeather(code, isDay) {
  const weather = WEATHER_CODES[code] ?? UNKNOWN_WEATHER;
  const icon = isDay ? weather.icon : (weather.nightIcon ?? weather.icon);
  return { text: weather.text, icon };
}

// A API pode devolver null para um dado que ela não tem; um traço é mais honesto que "0".
function formatValue(value, unit) {
  if (value === null || value === undefined) {
    return '—';
  }
  return `${Math.round(value)}${unit}`;
}

function setText(elementId, text) {
  document.getElementById(elementId).textContent = text;
}

function formatAge(age) {
  const minutes = Math.floor(age / 60000);
  if (minutes < 1) {
    return 'menos de 1 minuto';
  }
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
}

// ---------- Hora da cidade e chance de chuva ----------

// Data e hora de agora no fuso da cidade, no formato da API ("2026-12-22 16:15" vira "...T16:15").
// Usamos o relógio, e não current.time, porque o dado mostrado pode ter sido salvo horas atrás.
function getCityNow(data) {
  if (!data.timezone) {
    return data.current.time;
  }

  // O formato sueco é o que mais se parece com o da API.
  return new Intl.DateTimeFormat('sv-SE', { timeZone: data.timezone, dateStyle: 'short', timeStyle: 'short' })
    .format(new Date())
    .replace(' ', 'T');
}

// Procura, na previsão por hora, a hora cheia que contém o momento atual, comparando os textos
// de data. Devolve -1 se não achar.
function findCurrentHourIndex(data) {
  // As horas da previsão chegam como "2026-12-22T16:00"
  const currentHour = `${getCityNow(data).slice(0, 13)}:00`;
  return data.hourly.time.indexOf(currentHour);
}

// A Open-Meteo registra a chance de chuva no FIM do período: o valor das 17:00 vale das 16h às 17h.
// Para a hora que começa na posição "index", o valor certo está na posição seguinte.
function getRainChanceForHour(hourly, index) {
  return hourly.precipitation_probability[index + 1] ?? null;
}

// A chance de chuva não vem junto com o clima atual, só na previsão por hora.
function getRainChanceForCurrentHour(data) {
  const index = findCurrentHourIndex(data);
  return index === -1 ? null : getRainChanceForHour(data.hourly, index);
}

// current.time é o instante da última medição, que a API só atualiza a cada 15 minutos.
// Mostrá-lo como "hora local" deixaria o relógio atrasado em até 15 minutos. Por isso usamos
// o relógio de agora, convertido para o fuso da cidade (a API devolve o nome dele em data.timezone).
// É o timeZone que impede o navegador de usar o fuso do próprio usuário.
function getCityLocalTime(data) {
  if (!data.timezone) {
    // Não deveria acontecer com timezone=auto, mas, se acontecer, é melhor a hora da medição
    // do que a hora de um fuso errado.
    return data.current.time.slice(11, 16);
  }

  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: data.timezone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
}

// ---------- Clima atual ----------

// Mostra no cartão o nome e a região da cidade atual.
function renderCityHeader() {
  setText('current-title', currentCity.name);
  setText('current-region', currentCity.region);
  updateFavoriteButton();
}

function renderCurrentWeather(data) {
  const { current } = data;
  const weather = describeWeather(current.weather_code, current.is_day === 1);

  setText('current-temp', formatValue(current.temperature_2m, '°C'));
  setText('current-condition-icon', weather.icon);
  setText('current-condition-text', weather.text);
  setText('detail-feels-like', formatValue(current.apparent_temperature, '°C'));
  setText('detail-humidity', formatValue(current.relative_humidity_2m, '%'));
  setText('detail-wind', formatValue(current.wind_speed_10m, ' km/h'));
  setText('detail-rain-chance', formatValue(getRainChanceForCurrentHour(data), '%'));

  renderIndex('uv', current.uv_index, UV_LEVELS);

  setText('current-local-time', `Hora local: ${getCityLocalTime(data)}`);
}

// ---------- Índice UV e qualidade do ar ----------

// Cada faixa vale até o número "max" (inclusive). UV segue as faixas da Organização Mundial da Saúde.
const UV_LEVELS = [
  { max: 2, label: 'Baixo' },
  { max: 5, label: 'Moderado' },
  { max: 7, label: 'Alto' },
  { max: 10, label: 'Muito alto' },
  { max: Infinity, label: 'Extremo' },
];

// Índice europeu de qualidade do ar: quanto maior, pior.
const AIR_QUALITY_LEVELS = [
  { max: 20, label: 'Boa' },
  { max: 40, label: 'Razoável' },
  { max: 60, label: 'Moderada' },
  { max: 80, label: 'Ruim' },
  { max: 100, label: 'Muito ruim' },
  { max: Infinity, label: 'Péssima' },
];

// Mostra "número · classificação" no quadro "uv" ou "air". Sem dado, o quadro some inteiro,
// sem mensagem de erro (RF05).
function renderIndex(name, value, levels) {
  const hasValue = value !== null && value !== undefined;
  document.getElementById(`detail-${name}-box`).hidden = !hasValue;

  if (hasValue) {
    // Arredonda antes de classificar, para o número na tela nunca contradizer a palavra ao lado.
    const rounded = Math.round(value);
    const { label } = levels.find((level) => rounded <= level.max);
    setText(`detail-${name}`, `${rounded} · ${label}`);
  }
}

function renderAirQuality(data) {
  renderIndex('air', data?.current?.european_aqi, AIR_QUALITY_LEVELS);
}

// ---------- Previsão por hora e de 7 dias ----------

// O PRD permite de 24 a 48 horas. Com 24 a faixa não fica longa demais no celular.
const HOURLY_ITEMS = 24;

// Atalho para criar um elemento com classe e texto. textContent nunca interpreta HTML.
function createTextElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// O ícone é escondido do leitor de tela, então a condição vai também em texto invisível.
function createWeatherIcon(className, weather) {
  const icon = createTextElement('span', className, weather.icon);
  icon.setAttribute('aria-hidden', 'true');
  return [icon, createTextElement('span', 'visually-hidden', ` ${weather.text}. `)];
}

function createRainChance(className, value) {
  const drop = createTextElement('span', '', '💧');
  drop.setAttribute('aria-hidden', 'true');

  // Sem dado, "— de chance de chuva" não faria sentido para quem ouve.
  const hasValue = value !== null && value !== undefined;
  const description = hasValue ? ' de chance de chuva. ' : ' Chance de chuva indisponível. ';

  const rain = createTextElement('span', className, '');
  rain.append(drop, ` ${formatValue(value, '%')}`, createTextElement('span', 'visually-hidden', description));
  return rain;
}

// A primeira hora é "Agora". Onde o dia vira, "Amanhã" avisa que dali em diante é outro dia.
// Comparamos as datas, em vez de procurar "00:00", porque no horário de verão a meia-noite
// pode não existir.
function formatHourLabel(time, previousTime) {
  if (!previousTime) {
    return 'Agora';
  }
  if (time.slice(0, 10) !== previousTime.slice(0, 10)) {
    return 'Amanhã';
  }
  return `${time.slice(11, 13)}h`;
}

// A API entrega cada dado numa lista separada; o mesmo índice em todas elas é a mesma hora.
function createHourlyItem(hourly, index, label) {
  const weather = describeWeather(hourly.weather_code[index], hourly.is_day[index] === 1);

  const item = createTextElement('li', 'hourly-item', '');
  item.append(
    createTextElement('span', 'hourly-time', label),
    ...createWeatherIcon('hourly-icon', weather),
    createTextElement('span', 'hourly-temp', formatValue(hourly.temperature_2m[index], '°')),
    createRainChance('hourly-rain', getRainChanceForHour(hourly, index)),
  );
  return item;
}

function renderHourly(data) {
  const start = findCurrentHourIndex(data);
  // Se a hora atual não estiver na lista, melhor não mostrar nada do que mostrar horas já passadas.
  const times = start === -1 ? [] : data.hourly.time.slice(start, start + HOURLY_ITEMS);

  const items = times.map((time, offset) => {
    const label = formatHourLabel(time, times[offset - 1]);
    return createHourlyItem(data.hourly, start + offset, label);
  });
  document.getElementById('hourly-list').replaceChildren(...items);
}

// A data chega como "2026-12-23", já no fuso da cidade. Montar e formatar em UTC impede o
// navegador de converter para o fuso do usuário, o que poderia mostrar o dia anterior.
function formatDayLabel(date, index) {
  if (index === 0) {
    return 'Hoje';
  }

  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
    .replace('-feira', ''); // "quarta-feira" não cabe na coluna do celular

  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

function createDailyItem(daily, index, position) {
  const weather = describeWeather(daily.weather_code[index], true);

  const temps = createTextElement('span', 'daily-temps', '');
  temps.append(
    createTextElement('span', 'visually-hidden', 'mínima '),
    `${formatValue(daily.temperature_2m_min[index], '°')} `,
    createTextElement('span', 'visually-hidden', 'máxima '),
    createTextElement('strong', '', formatValue(daily.temperature_2m_max[index], '°')),
  );

  // O grid do CSS tem quatro colunas. O texto invisível da condição é position: absolute,
  // então não ocupa nenhuma delas.
  const item = createTextElement('li', 'daily-item', '');
  item.append(
    createTextElement('span', 'daily-day', formatDayLabel(daily.time[index], position)),
    ...createWeatherIcon('daily-icon', weather),
    createRainChance('daily-rain', daily.precipitation_probability_max[index]),
    temps,
  );
  return item;
}

function renderDaily(data) {
  const start = data.daily.time.indexOf(getCityNow(data).slice(0, 10));
  const dates = start === -1 ? [] : data.daily.time.slice(start);
  const items = dates.map((date, position) => createDailyItem(data.daily, start + position, position));
  document.getElementById('daily-list').replaceChildren(...items);
}

// ---------- Estados da tela: carregando, erro, pronto e dado antigo ----------

// O cartão principal tem três estados que não aparecem juntos: carregando, erro e pronto.
// As previsões só aparecem no estado pronto, para nunca mostrar dados da cidade anterior.
function setForecastState(state) {
  document.getElementById('current-status').hidden = state !== 'loading';
  document.getElementById('current-error').hidden = state !== 'error';
  document.getElementById('current-content').hidden = state !== 'ready';
  document.getElementById('hourly-card').hidden = state !== 'ready';
  document.getElementById('daily-card').hidden = state !== 'ready';
  // O aviso de dado antigo é religado por showStaleNotice, depois do estado.
  document.getElementById('stale-notice').hidden = true;
}

function renderForecast(data) {
  renderCurrentWeather(data);
  renderHourly(data);
  renderDaily(data);
  setForecastState('ready');
  // A faixa de horas é o mesmo elemento de uma cidade para outra: volta ao começo para "Agora"
  // ficar visível. Só funciona depois de mostrá-la, pois elemento escondido ignora a rolagem.
  document.getElementById('hourly-list').scrollLeft = 0;
}

// 429 é limite de requisições e 5xx é falha no servidor: nos dois casos não adianta
// a pessoa conferir a própria internet.
function isServiceUnavailable(error) {
  return error.status === 429 || error.status >= 500;
}

// Situação do dado antigo que está na tela; null quando o que aparece é atual.
let staleInfo = null;

function updateStaleText() {
  if (staleInfo) {
    const age = formatAge(Date.now() - staleInfo.savedAt);
    setText('stale-text', `${staleInfo.reason} Atualizado há ${age}.`);
  }
}

function showStaleNotice(age, error) {
  const reason = isServiceUnavailable(error)
    ? 'Serviço temporariamente indisponível.'
    : 'Não foi possível atualizar.';

  staleInfo = { savedAt: Date.now() - age, reason };
  updateStaleText();
  document.getElementById('stale-notice').hidden = false;
  announceSearch(document.getElementById('stale-text').textContent);
}

function showForecastError(error) {
  setText('current-error-message', isServiceUnavailable(error)
    ? 'O serviço de previsão está temporariamente indisponível. Tente de novo mais tarde.'
    : 'Não foi possível carregar a previsão. Verifique sua conexão e tente de novo.');
  setForecastState('error');
}
