/* Service Worker notification handlers for The Book */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var targetPath = (event.notification.data && event.notification.data.url) || '/';
  var targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          if ('navigate' in client && targetPath) {
            return client.navigate(targetUrl).then(function (navigated) {
              return (navigated || client).focus();
            }).catch(function () {
              return client.focus();
            });
          }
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
  var payload = {
    title: 'TheBook',
    body: 'A reminder is waiting for you.',
    url: '/',
    tag: 'the-book-push',
  };
  try {
    if (event.data) {
      var parsed = event.data.json();
      if (parsed && typeof parsed.title === 'string') payload.title = parsed.title;
      if (parsed && typeof parsed.body === 'string') payload.body = parsed.body;
      if (parsed && typeof parsed.url === 'string' && parsed.url.startsWith('/')) payload.url = parsed.url;
      if (parsed && typeof parsed.tag === 'string') payload.tag = parsed.tag;
    }
  } catch (_err) {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    }),
  );
});
