/**
 * Smoke / unit checks for the MagicMirror² v2.35+ PWS weather provider.
 * Mocks MM internals (logger, provider-utils, HTTPFetcher) so the file can
 * be imported outside a MagicMirror install.
 */
import { registerHooks } from "node:module";
import assert from "node:assert/strict";

registerHooks({
  resolve (specifier, context, nextResolve) {
    if (specifier === "logger") {
      return { url: new URL("./test-mocks/logger.js", import.meta.url).href, shortCircuit: true };
    }
    if (specifier === "../provider-utils.js" || specifier === "../provider-utils") {
      return { url: new URL("./test-mocks/provider-utils.js", import.meta.url).href, shortCircuit: true };
    }
    if (specifier === "#http_fetcher" || specifier.endsWith("/js/http_fetcher.mjs")) {
      return { url: new URL("./test-mocks/http-fetcher.js", import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

// "modern" matches MagicMirror 2.38 (options object, constructor length 0).
// "legacy" matches 2.35–2.37 `(url, options)` (constructor length 1).
globalThis.__pwsFetcherApi = "modern";

let loadCount = 0;

async function loadProvider () {
  loadCount += 1;
  const url = new URL(`./pws.js?reload=${loadCount}`, import.meta.url);
  const mod = await import(url.href);
  return mod.default;
}

function makeObs (overrides = {}) {
  return {
    observations: [
      {
        stationID: "KTEST123",
        obsTimeUtc: "2026-04-01T18:00:00Z",
        obsTimeLocal: "2026-04-01 14:00:00",
        neighborhood: "Testville",
        lat: 40.7,
        lon: -74.0,
        humidity: 55,
        winddir: 180,
        uv: 3,
        imperial: {
          temp: 68,
          heatIndex: 70,
          windChill: 66,
          windSpeed: 9,
          precipTotal: 0.1,
          precipRate: 0
        },
        ...overrides
      }
    ]
  };
}

async function run () {
  const PWSProvider = await loadProvider();

  {
    let error = null;
    const provider = new PWSProvider({ stationId: "KTEST", type: "current" });
    provider.setCallbacks(() => {}, (err) => { error = err; });
    provider.initialize();
    assert.ok(error, "expected error for missing apiKey");
    assert.match(error.message, /API key/i);
  }

  {
    let error = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST",
      type: "forecast"
    });
    provider.setCallbacks(() => {}, (err) => { error = err; });
    provider.initialize();
    assert.ok(error, "expected error for unsupported type");
    assert.match(error.message, /current/i);
  }

  {
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      units: "imperial"
    });
    provider.setCallbacks(() => {}, () => {});
    provider.initialize();
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    const fetcher = HTTPFetcher.lastInstance;
    assert.ok(fetcher.url.includes("units=e"), `expected units=e, got ${fetcher.url}`);
    assert.ok(!fetcher.url.includes("units=imperial"));
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      units: "metric"
    });
    provider.setCallbacks(() => {}, () => {});
    provider.initialize();
    const fetcher = HTTPFetcher.lastInstance;
    assert.ok(fetcher.url.includes("units=m"), `expected units=m, got ${fetcher.url}`);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      apiUnits: "e",
      updateInterval: 60000
    });
    provider.setCallbacks((payload) => { data = payload; }, (err) => {
      throw new Error(`unexpected provider error: ${err.message}`);
    });
    provider.initialize();
    provider.start();

    const fetcher = HTTPFetcher.lastInstance;
    assert.ok(fetcher, "HTTPFetcher should be created");
    assert.equal(typeof fetcher.url, "string");
    assert.ok(fetcher.url.includes("stationId=KTEST123"));
    assert.ok(fetcher.url.includes("apiKey="));
    assert.ok(fetcher.url.includes("units=e"));
    assert.equal(fetcher.options.url, fetcher.url);
    assert.equal(fetcher.options.logContext, "weatherprovider.pws");
    assert.equal(fetcher.options.reloadInterval, 60000);
    assert.equal(fetcher.options.headers.Accept, "application/json");
    assert.equal(fetcher.constructor.length, 0);
    assert.equal(fetcher.started, true);
    assert.equal(fetcher.initialDelay, 0);

    const responseHandlers = fetcher.listeners("response");
    assert.equal(responseHandlers.length, 1);

    await responseHandlers[0]({
      json: async () => makeObs()
    });

    assert.ok(data, "onData should receive weather object");
    assert.equal(provider.locationName, "Testville");
    assert.ok(Math.abs(data.temperature - 20) < 0.01, `temp °F 68 -> °C, got ${data.temperature}`);
    assert.ok(data.windSpeed > 0, "wind speed converted");
    assert.ok(Math.abs(data.precipitationAmount - 2.54) < 0.01, "0.1 in -> mm");
    assert.equal(data.humidity, 55);
    assert.equal(data.windFromDirection, 180);
    assert.equal(data.weatherType, "day-sunny");
    assert.ok(data.sunrise instanceof Date);
    assert.ok(data.sunset instanceof Date);

    provider.stop();
    assert.equal(fetcher.cleared, true);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      apiUnits: "m"
    });
    provider.setCallbacks((payload) => { data = payload; }, () => {});
    provider.initialize();

    const fetcher = HTTPFetcher.lastInstance;
    await fetcher.listeners("response")[0]({
      json: async () => ({
        observations: [{
          stationID: "KTEST123",
          obsTimeUtc: "2026-04-01T18:00:00Z",
          neighborhood: "Metricville",
          lat: 40.7,
          lon: -74.0,
          humidity: 40,
          winddir: 90,
          metric: {
            temp: 21,
            heatIndex: 21,
            windSpeed: 18,
            precipTotal: 5
          }
        }]
      })
    });

    assert.equal(data.temperature, 21);
    assert.ok(Math.abs(data.windSpeed - 5) < 0.01, `18 km/h -> 5 m/s, got ${data.windSpeed}`);
    assert.equal(data.precipitationAmount, 5);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current"
    });
    provider.setCallbacks((payload) => { data = payload; }, (err) => {
      throw new Error(`unexpected provider error: ${err.message}`);
    });
    provider.initialize();
    assert.equal(provider.locationName, "KTEST123");

    const fetcher = HTTPFetcher.lastInstance;
    await fetcher.listeners("response")[0]({
      json: async () => ({
        observations: [{
          stationID: "KTEST123",
          obsTimeUtc: "2026-04-01T18:00:00Z",
          neighborhood: "Stringville",
          lat: "40.7",
          lon: "-74.0",
          humidity: 50,
          winddir: 10,
          metric: { temp: 12, windSpeed: 0, precipTotal: 0 }
        }]
      })
    });
    assert.ok(data.sunrise instanceof Date);
    assert.ok(data.sunset instanceof Date);
    assert.equal(data.temperature, 12);
    assert.equal(provider.locationName, "Stringville");
    provider.stop();
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    let error = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current"
    });
    provider.setCallbacks((payload) => { data = payload; }, (err) => { error = err; });
    provider.initialize();
    const fetcher = HTTPFetcher.lastInstance;
    await fetcher.listeners("response")[0]({
      json: async () => ({
        observations: [{
          stationID: "KTEST123",
          obsTimeUtc: "2026-04-01T18:00:00Z",
          lat: 999,
          lon: 10,
          humidity: 40,
          metric: { temp: 8, windSpeed: 1, precipTotal: 0 }
        }]
      })
    });
    assert.equal(error, null);
    assert.equal(data.temperature, 8);
    assert.equal(data.sunrise, null);
    assert.equal(data.sunset, null);
    provider.stop();
  }

  {
    const delays = [];
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, delay, ...args) => {
      delays.push(delay);
      return originalSetTimeout(fn, delay, ...args);
    };
    let deliveries = 0;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current"
    });
    provider.setCallbacks(() => { deliveries += 1; }, () => {});
    provider.initialize();
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    const fetcher = HTTPFetcher.lastInstance;
    await fetcher.listeners("response")[0]({
      json: async () => makeObs()
    });
    global.setTimeout = originalSetTimeout;
    provider.stop();
    assert.equal(deliveries, 1);
    assert.deepEqual(delays, [1000, 3000]);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      apiUnits: "e"
    });
    provider.setCallbacks((payload) => { data = payload; }, () => {});
    provider.initialize();
    const fetcher = HTTPFetcher.lastInstance;
    await fetcher.listeners("response")[0]({
      json: async () => makeObs({
        imperial: {
          temp: 49,
          heatIndex: 49,
          windChill: 45,
          windSpeed: 9,
          precipTotal: 0
        }
      })
    });
    const expectedChillC = ((45 - 32) * 5) / 9;
    assert.ok(Math.abs(data.temperature - ((49 - 32) * 5) / 9) < 0.01);
    assert.ok(data.feelsLikeTemp != null, "feelsLikeTemp should be set from wind chill");
    assert.ok(Math.abs(data.feelsLikeTemp - expectedChillC) < 0.01, `expected wind chill ${expectedChillC}, got ${data.feelsLikeTemp}`);
    assert.ok(data.feelsLikeTemp < data.temperature);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      apiUnits: "e"
    });
    provider.setCallbacks((payload) => { data = payload; }, () => {});
    provider.initialize();
    await HTTPFetcher.lastInstance.listeners("response")[0]({
      json: async () => makeObs({
        imperial: {
          temp: 90,
          heatIndex: 97,
          windChill: 90,
          windSpeed: 5,
          precipTotal: 0
        }
      })
    });
    const expectedHeatC = ((97 - 32) * 5) / 9;
    assert.ok(Math.abs(data.feelsLikeTemp - expectedHeatC) < 0.01, `expected heat index ${expectedHeatC}, got ${data.feelsLikeTemp}`);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      apiUnits: "e"
    });
    provider.setCallbacks((payload) => { data = payload; }, () => {});
    provider.initialize();
    await HTTPFetcher.lastInstance.listeners("response")[0]({
      json: async () => makeObs({
        imperial: {
          temp: 49,
          heatIndex: 49,
          windChill: 49,
          windSpeed: 9,
          precipTotal: 0
        }
      })
    });
    assert.equal(data.feelsLikeTemp, undefined);
  }

  {
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    let data = null;
    let error = null;
    const provider = new PWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current"
    });
    provider.setCallbacks((payload) => { data = payload; }, (err) => { error = err; });
    provider.initialize();
    provider.start(1500);

    const fetcher = HTTPFetcher.lastInstance;
    assert.equal(fetcher.initialDelay, 1500);
    await fetcher.listeners("response")[0]({
      status: 304,
      json: async () => {
        throw new Error("304 responses have no body");
      }
    });
    assert.equal(data, null);
    assert.equal(error, null);
  }

  {
    globalThis.__pwsFetcherApi = "legacy";
    const LegacyPWSProvider = await loadProvider();
    const HTTPFetcher = (await import(new URL("./test-mocks/http-fetcher.js", import.meta.url).href)).default;
    HTTPFetcher.constructed = [];
    const provider = new LegacyPWSProvider({
      apiKey: "x".repeat(32),
      stationId: "KTEST123",
      type: "current",
      units: "imperial",
      updateInterval: 60000
    });
    provider.setCallbacks(() => {}, (err) => {
      throw new Error(`unexpected provider error: ${err.message}`);
    });
    provider.initialize();
    provider.start(2500);

    const fetcher = HTTPFetcher.lastInstance;
    assert.equal(fetcher.constructor.length, 1);
    assert.deepEqual(HTTPFetcher.constructed, ["options", "url"]);
    assert.equal(typeof fetcher.url, "string");
    assert.ok(fetcher.url.includes("stationId=KTEST123"), fetcher.url);
    assert.ok(fetcher.url.includes("units=e"), fetcher.url);
    assert.equal(fetcher.options.logContext, "weatherprovider.pws");
    assert.equal(fetcher.options.reloadInterval, 60000);
    assert.equal(fetcher.initialDelay, 2500);
  }

  console.log("All pws provider tests passed");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
