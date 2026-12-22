// ClimaView Hash: storage.js
//
// Dados salvos no navegador (localStorage): última cidade, última previsão e qualidade do ar.

const LAST_CITY_STORAGE_KEY = 'climaview-last-city';
const FORECAST_CACHE_KEY = 'climaview-last-forecast';
const AIR_CACHE_KEY = 'climaview-last-air';

// Dentro deste prazo o dado salvo é considerado atual e não chamamos a API de novo.
const CACHE_FRESH_MS = 15 * 60 * 1000;

// Depois deste prazo o dado é descartado: uma temperatura de dias atrás no "clima atual" enganaria.
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null; // armazenamento bloqueado ou conteúdo corrompido: seguimos sem ele
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sem como salvar (modo privado ou cota cheia): o app funciona igual, só sem memória.
  }
}

// Modo privado, bloqueio ou cota cheia: só tentando escrever dá para saber.
function canSaveData() {
  try {
    localStorage.setItem('climaview-test', '1');
    localStorage.removeItem('climaview-test');
    return true;
  } catch {
    return false;
  }
}

// O localStorage pode ter sido alterado ou vir de uma versão antiga do app, por isso conferimos
// os campos antes de confiar neles.
// Usado para a última cidade e para os favoritos.
function isValidCity(city) {
  return typeof city?.name === 'string'
    && typeof city.region === 'string'
    && Number.isFinite(city.latitude)
    && Number.isFinite(city.longitude);
}

function getSavedCity() {
  const city = readStorage(LAST_CITY_STORAGE_KEY);
  return isValidCity(city) ? city : null;
}

// Quantas cidades ficam guardadas para consultar sem internet. Um limite evita encher o armazenamento.
const CACHE_MAX_CITIES = 10;

function readCacheEntries(key) {
  const saved = readStorage(key);
  // A versão anterior do app guardava uma cidade só, sem lista.
  const entries = Array.isArray(saved) ? saved : [saved];
  return entries.filter(Boolean);
}

function isSamePlace(entry, city) {
  return entry.latitude === city.latitude && entry.longitude === city.longitude;
}

// Cada resultado vai junto com as coordenadas, para nunca mostrar o dado de uma cidade
// com o nome de outra. A mais recente fica na frente e a mais antiga sai primeiro.
function saveCache(key, city, data) {
  const { latitude, longitude } = city;
  const others = readCacheEntries(key).filter((entry) => !isSamePlace(entry, city));
  const entry = { latitude, longitude, data, savedAt: Date.now() };
  writeStorage(key, [entry, ...others].slice(0, CACHE_MAX_CITIES));
}

// Um dado salvo incompleto (danificado ou de uma versão antiga do app) quebraria a renderização
// e deixaria a tela presa em "Carregando". Conferimos tudo o que a tela percorre.
function isForecastData(data) {
  const hourly = ['time', 'temperature_2m', 'precipitation_probability', 'weather_code', 'is_day'];
  const daily = ['time', 'weather_code', 'temperature_2m_max', 'temperature_2m_min',
    'precipitation_probability_max'];

  return typeof data?.current?.time === 'string'
    && hourly.every((field) => Array.isArray(data.hourly?.[field]))
    && daily.every((field) => Array.isArray(data.daily?.[field]));
}

function isAirData(data) {
  return Boolean(data?.current);
}

// Devolve { data, age } ou null se não houver dado utilizável para esta cidade.
// isValid diz se o conteúdo salvo tem o formato esperado.
function readCache(key, city, isValid) {
  const entry = readCacheEntries(key).find((saved) => isSamePlace(saved, city));
  if (!entry) {
    return null;
  }

  const age = Date.now() - entry.savedAt;
  // Idade negativa significa que o relógio do aparelho foi mudado: não dá para confiar.
  const isUsable = age >= 0 && age <= CACHE_MAX_AGE_MS && isValid(entry.data);
  return isUsable ? { data: entry.data, age } : null;
}

function isFresh(cached) {
  return cached !== null && cached.age < CACHE_FRESH_MS;
}
