// ClimaView Hash: sw.js
//
// Service worker (RF09): permite instalar o app e abri-lo sem internet.

const CACHE_PREFIX = 'climaview-';
const CACHE_NAME = `${CACHE_PREFIX}v1`;

// Com sinal ruim no celular, a rede pode não responder nunca. Depois deste prazo vale a cópia.
const NETWORK_TIMEOUT_MS = 3000;
// Depois que a rede falhou, os outros arquivos da mesma abertura não esperam tudo de novo.
const SLOW_NETWORK_MEMORY_MS = 10 * 1000;

let slowNetworkUntil = 0;

// Arquivo novo no app precisa entrar nesta lista, senão falta quando não houver internet.
const APP_FILES = [
  './', 'index.html', 'style.css',
  'theme.js', 'api.js', 'storage.js', 'render.js', 'search.js', 'favorites.js', 'alerts.js', 'script.js',
  'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
];

async function saveAppFiles() {
  const cache = await caches.open(CACHE_NAME);
  // "reload" ignora o cache do navegador, para não guardar uma versão antiga.
  await cache.addAll(APP_FILES.map((file) => new Request(file, { cache: 'reload' })));
  await self.skipWaiting();
}

async function deleteOldCaches() {
  const names = await caches.keys();
  // Só apagamos os nossos: outros projetos podem dividir o mesmo endereço (ex.: github.io).
  const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function fetchAndSave(cache, request) {
  const response = await fetch(request, { cache: 'no-cache' });
  if (response.ok) {
    // Falta de espaço para guardar não pode impedir o app de abrir.
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function findSavedFile(cache, request) {
  const saved = await cache.match(request, { ignoreSearch: true });
  if (saved || request.mode !== 'navigate') {
    return saved;
  }
  return cache.match('index.html');
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Rede primeiro: com internet vale a versão publicada. A cópia entra quando a rede falha,
// demora demais ou o servidor está com erro.
async function fetchAppFile(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_NAME);
  const saved = await findSavedFile(cache, request);
  const network = fetchAndSave(cache, request);

  // Sem cópia não há alternativa: só resta esperar a rede.
  if (!saved) {
    return network;
  }

  // Mesmo respondendo com a cópia, deixamos o download terminar para atualizá-la.
  event.waitUntil(network.catch(() => {}));

  // Abrir a página sempre tenta a rede com calma, para uma falha passada não prender o app na cópia.
  const isSlow = request.mode !== 'navigate' && Date.now() < slowNetworkUntil;
  const response = await Promise.race([
    network.catch(() => null),
    wait(isSlow ? 0 : NETWORK_TIMEOUT_MS).then(() => null),
  ]);

  // Erro 500 ou acima é problema do servidor: a cópia é melhor que a página de erro.
  if (response && response.status < 500) {
    return response;
  }

  slowNetworkUntil = Date.now() + SLOW_NETWORK_MEMORY_MS;
  return saved;
}

self.addEventListener('install', (event) => event.waitUntil(saveAppFiles()));
self.addEventListener('activate', (event) => event.waitUntil(deleteOldCaches()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // As chamadas à Open-Meteo passam direto: a validade dos dados é cuidada pelo storage.js.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) {
    return;
  }
  event.respondWith(fetchAppFile(event));
});
