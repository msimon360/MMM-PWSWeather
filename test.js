const Module = { register: (name) => console.log(`✅ Module ${name} would register`) };
globalThis.Module = Module;

await import("./MMM-PWSWeather.js");

console.log("File loaded without crashing");
