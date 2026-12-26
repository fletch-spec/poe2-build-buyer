// Opens the LuaJIT that ships with Path of Building and starts the bridge in it. Calls block, so this belongs in its own process.
const fs = require('node:fs');
const path = require('node:path');

exports.start = (dir) => {
  const koffi = require('koffi');
  koffi.config({ ...koffi.config(), sync_stack_size: 8 * 1024 * 1024 });
  const lib = koffi.load(path.join(dir, 'runtime', 'lua51.dll'));
  const f = (sig) => lib.func(sig);
  const open = f('void *luaL_newstate()'), libs = f('void luaL_openlibs(void *L)'), load = f('int luaL_loadbuffer(void *L, const void *s, size_t n, const char *name)'),
    call = f('int lua_pcall(void *L, int args, int results, int handler)'), text = f('const char *lua_tolstring(void *L, int i, void *len)'),
    field = f('void lua_getfield(void *L, int i, const char *k)'), push = f('void lua_pushlstring(void *L, const void *s, size_t n)'), top = f('void lua_settop(void *L, int i)');
  const GLOBALS = -10002;
  process.chdir(path.join(dir, 'src'));
  const L = open();
  const done = (code) => {
    const out = text(L, -1, null);
    top(L, 0);
    if (code) throw new Error(out || `Lua error ${code}`);
    return out;
  };
  libs(L);
  const bridge = fs.readFileSync(path.join(__dirname, 'engine-bridge.lua'));
  done(load(L, bridge, bridge.length, '=bridge') || call(L, 0, 0, 0));
  return (request) => {
    const q = Buffer.from(JSON.stringify(request));
    field(L, GLOBALS, 'handle');
    push(L, q, q.length);
    return JSON.parse(done(call(L, 1, 1, 0)));
  };
};
