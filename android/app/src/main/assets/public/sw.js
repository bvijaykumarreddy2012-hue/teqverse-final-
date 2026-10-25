/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "pwa-512x512.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "pwa-192x192.png",
    "revision": "5447948333bf1034b895afe97a381e2a"
  }, {
    "url": "og-preview.png",
    "revision": "3b4b90dbe2dd61b47a607982872caa7d"
  }, {
    "url": "og-image.png",
    "revision": "3b4b90dbe2dd61b47a607982872caa7d"
  }, {
    "url": "logo.png",
    "revision": "dc12cd7c10cb90e0f982315f2e23a905"
  }, {
    "url": "logo-white.png",
    "revision": "bf40e9f73afeb9449c6a03c1224bc3fe"
  }, {
    "url": "index.html",
    "revision": "d5d0e49cd74a7a3a189cf110f32d7494"
  }, {
    "url": "favicon.ico",
    "revision": "8092317d29f8c2dddb2acb06afd3bd18"
  }, {
    "url": "School_ERP.svg",
    "revision": "27584bae1fa167fe42b5a9b33d2a1ab2"
  }, {
    "url": "School_ERP.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "School_ERP.ico",
    "revision": "8092317d29f8c2dddb2acb06afd3bd18"
  }, {
    "url": "assets/web-CEBQuQyi.js",
    "revision": null
  }, {
    "url": "assets/purify.es-Bvo9QlJ8.js",
    "revision": null
  }, {
    "url": "assets/index.es-3CWrhbs9.js",
    "revision": null
  }, {
    "url": "assets/index-D7-3vBON.js",
    "revision": null
  }, {
    "url": "assets/index-C1nEY7g3.css",
    "revision": null
  }, {
    "url": "assets/aistudio/image_f92db6dd.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_b63a149d.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_8adfb2cb.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_863546fd.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_64270015.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_5f506049.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_5734fd67.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_4d1366ab.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_3955c37b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_33e1d3b2.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_1a1fe633.png",
    "revision": null
  }, {
    "url": "School_ERP.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "favicon.ico",
    "revision": "8092317d29f8c2dddb2acb06afd3bd18"
  }, {
    "url": "logo-white.png",
    "revision": "bf40e9f73afeb9449c6a03c1224bc3fe"
  }, {
    "url": "logo.png",
    "revision": "dc12cd7c10cb90e0f982315f2e23a905"
  }, {
    "url": "pwa-192x192.png",
    "revision": "5447948333bf1034b895afe97a381e2a"
  }, {
    "url": "pwa-512x512.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "29cfb09a2ec0fb419b06ee0e642968c8"
  }, {
    "url": "manifest.webmanifest",
    "revision": "054abb867bf5481b6f7bb48990079c3c"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
