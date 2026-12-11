importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyDR3cxvOcDAD7FNvqsKOEP9o9VX8-Gfxy0',
  authDomain: 'causal-storm-pbpf3.firebaseapp.com',
  projectId: 'causal-storm-pbpf3',
  storageBucket: 'causal-storm-pbpf3.firebasestorage.app',
  messagingSenderId: '979915621545',
  appId: '1:979915621545:web:8314e8e4edb8ab5b4555b8',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || 'HARTLINE';
  const body = notification.body || data.body || 'New update on HARTLINE';

  self.registration.showNotification(title, {
    body,
    icon: notification.icon || data.thumbnailUrl || '/favicon.ico',
    data: {
      url: data.url || '/',
    },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.focus();
            if ('navigate' in client) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
