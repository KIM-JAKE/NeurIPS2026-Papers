"use strict";

const cacheName = "neurips-sydney-2026-v4";
const assets = ["./index.html", "./style.css?v=4", "./venue.js", "./map.js?v=4", "./app.js?v=4", "./program.js?v=4", "./mark.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith("neurips-sydney-2026-") && key !== cacheName
  ).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("./index.html")));
    return;
  }
  const url = new URL(event.request.url);
  const entry = assets.find(asset => new URL(asset, self.registration.scope).href === url.href);
  if (entry) {
    event.respondWith(caches.match(entry).then(response => response || fetch(event.request)));
  }
});
