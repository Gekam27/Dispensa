/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { handleShare, isShareRequest } from '../modules/receipts/shareTarget'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

// Menu Condividi (scontrini digitali): prima di workbox, che gestisce solo GET.
self.addEventListener('fetch', (event) => {
  if (isShareRequest(event.request)) event.respondWith(handleShare(event.request, self.registration.scope))
})

// L'app si apre anche offline: tutti i file dell'app sono in cache.
// Le chiamate a Supabase non passano di qui (rete diretta).
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
