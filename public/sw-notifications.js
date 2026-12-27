/* Service Worker notification handlers for The Book */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});

self.addEventListener('push', function (event) {
  var payload = { title: 'The Book', body: 'A reminder is waiting for you.' };
  try {
    if (event.data) {
      var parsed = event.data.json();
      if (parsed && typeof parsed.title === 'string') payload.title = parsed.title;
      if (parsed && typeof parsed.body === 'string') payload.body = parsed.body;
    }
  } catch (_err) {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'the-book-push',
      renotify: true,
      data: { url: '/' },
    }),
  );
});
