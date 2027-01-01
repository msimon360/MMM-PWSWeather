import { EventEmitter } from "node:events";

class HTTPFetcher extends EventEmitter {
  constructor (...args) {
    super();
    if (globalThis.__pwsFetcherApi === "legacy") {
      const [url, options = {}] = args;
      this.url = url;
      this.options = typeof url === "string" ? options : url;
      HTTPFetcher.constructed.push(typeof url === "string" ? "url" : "options");
    } else {
      const [options = {}] = args;
      this.options = options;
      this.url = options.url || null;
      this.urlFactory = options.urlFactory || null;
      if (!this.url && !this.urlFactory) {
        throw new Error("Either url or urlFactory must be provided");
      }
    }
    HTTPFetcher.lastInstance = this;
  }

  startPeriodicFetch (initialDelay = 0) {
    this.started = true;
    this.initialDelay = initialDelay;
  }

  clearTimer () {
    this.cleared = true;
  }
}

HTTPFetcher.lastInstance = null;
HTTPFetcher.constructed = [];

Object.defineProperty(HTTPFetcher, "length", {
  get () {
    return globalThis.__pwsFetcherApi === "legacy" ? 1 : 0;
  }
});

export default HTTPFetcher;
