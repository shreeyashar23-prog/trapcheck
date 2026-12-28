// The detectors are plain scripts that attach to globalThis.TrapCheck.
await import("../src/detect/money.js");
await import("../src/detect/dates.js");
await import("../src/detect/trial.js");
await import("../src/detect/subscription.js");
await import("../src/detect/options.js");
export default globalThis.TrapCheck;
