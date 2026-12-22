// ClimaView Hash: api.js
//
// Chamadas à Open-Meteo: previsão, qualidade do ar e busca de cidades. Aqui só se pede e se
// recebe dado; mostrar na tela é trabalho do render.js.

// ---------- Previsão ----------

const FORECAST_API_URL = 'https://api.open-meteo.com/v1/forecast';

// Sem limite de tempo, uma conexão travada deixaria a tela em "Carregando" para sempre.
const REQUEST_TIMEOUT_MS = 10000;

const FORECAST_DAYS = 7;

// Uma única chamada traz o clima atual, as horas e os dias: gasta menos da cota gratuita
// e os três blocos da tela nunca ficam dessincronizados.
async function fetchForecast(latitude, longitude) {
  const params = new URLSearchParams({
    latitude,
    longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day,uv_index',
    hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    // Sete dias também garantem as próximas 24 horas quando o dia de hoje está acabando.
    forecast_days: FORECAST_DAYS,
    // Com timezone=auto, os horários chegam no fuso da cidade consultada, não no do usuário.
    timezone: 'auto',
    // Explícitos de propósito: o PRD promete °C e km/h, então não dependemos do padrão da API.
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
  });

  const response = await fetch(`${FORECAST_API_URL}?${params}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  // fetch só falha sozinho quando a rede cai; um erro 400 ou 500 da API precisa ser checado à mão.
  if (!response.ok) {
    const error = new Error(`A Open-Meteo respondeu com status ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

// ---------- Qualidade do ar ----------

const AIR_QUALITY_API_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

// A qualidade do ar vem de outro endereço da Open-Meteo, por isso é uma chamada à parte.
async function fetchAirQuality(latitude, longitude) {
  const params = new URLSearchParams({
    latitude,
    longitude,
    current: 'european_aqi',
    timezone: 'auto',
  });

  const response = await fetch(`${AIR_QUALITY_API_URL}?${params}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`A API de qualidade do ar respondeu com status ${response.status}`);
  }

  return response.json();
}

// ---------- Geocodificação (busca de cidades) ----------

const GEOCODING_API_URL = 'https://geocoding-api.open-meteo.com/v1/search';

const SEARCH_MAX_RESULTS = 8;

async function fetchCities(query) {
  const params = new URLSearchParams({
    name: query,
    count: SEARCH_MAX_RESULTS,
    language: 'pt', // nomes de cidades e países em português
    format: 'json',
  });

  const response = await fetch(`${GEOCODING_API_URL}?${params}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`A busca de cidades respondeu com status ${response.status}`);
  }

  const data = await response.json();
  // Quando nada é encontrado, a API não manda erro: ela só omite o campo "results".
  return data.results ?? [];
}

// ---------- Chuva para os alertas ----------

// Consulta menor, só com o que o alerta precisa. Dois dias cobrem a janela que passa da meia-noite.
async function fetchRainForecast(latitude, longitude) {
  const params = new URLSearchParams({
    latitude,
    longitude,
    hourly: 'precipitation_probability',
    forecast_days: 2,
    timezone: 'auto',
  });

  const response = await fetch(`${FORECAST_API_URL}?${params}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`A Open-Meteo respondeu com status ${response.status}`);
  }

  return response.json();
}
