/* Single source of truth for the app version.
   Used by: Settings, About, exports, error logs AND the service worker cache name
   (service-worker.js does importScripts('js/version.js')). Bump it on every release. */
(function (g) { g.APP_VERSION = '6.0.0'; })(typeof self !== 'undefined' ? self : this);
