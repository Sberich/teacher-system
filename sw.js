const CACHE_NAME = 'tla-cache-v187';
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './css/style.css',
    './css/crystal-dropdown.css',
    './js/app.js',
    './js/data.js',
    './js/calendar.js',
    './js/dashboard.js',
    './js/leave-request.js',
    './js/late-arrival.js',
    './js/table.js',
    './js/teachers.js',
    './js/settings.js',
    './js/crystal-dropdown.js',
    './manifest.json',
    './icon-app.png',
    'https://fonts.googleapis.com/icon?family=Material+Icons+Round',
    'https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&family=Kanit:wght@300;400;500;600&display=swap',
    'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
    'https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2.2.0/dist/chartjs-plugin-datalabels.min.js'
];

// Install Event
self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
});

// Activate Event
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(keys
                .filter(key => key !== CACHE_NAME)
                .map(key => caches.delete(key))
            ).then(() => self.clients.claim());
        })
    );
});

// Fetch Event (Network First, fallback to Cache; never cache Apps Script API responses)
self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;

    const reqUrl = event.request.url;
    if (reqUrl.includes('script.google.com') || reqUrl.includes('script.googleusercontent.com') || reqUrl.includes('api.line.me')) {
        return;
    }

    event.respondWith(
        fetch(event.request).then(response => {
            if (response && response.status === 200) {
                const responseClone = response.clone();
                caches.open(CACHE_NAME).then(cache => {
                    cache.put(event.request, responseClone);
                });
            }
            return response;
        }).catch(() => {
            return caches.match(event.request);
        })
    );
});






