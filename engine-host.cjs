// The separate process the engine runs in, so a slow or failed calculation cannot freeze or close the app.
let run = null;
process.parentPort.on('message', ({ data: { id, dir, request } }) => {
  try {
    run ??= require('./engine-lua.cjs').start(dir);
    process.parentPort.postMessage({ id, answer: run(request) });
  } catch (e) { process.parentPort.postMessage({ id, error: String(e?.message || e) }); }
});
