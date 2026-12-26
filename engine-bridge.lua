-- Runs inside Path of Building's own engine. Takes one JSON request at a time and answers with JSON.
-- Builds and listings are pasted text, so the engine may read its own files and nothing else.
arg = {}
print = function() end
io.read = function() end
io.popen = nil
os.execute, os.remove, os.rename, os.tmpname = function() end, function() end, function() end, nil
local open = io.open
io.open = function(name, mode)
	if mode and mode:find('[wa+]') then return nil, 'read only' end
	return open(name, mode)
end
package.cpath, package.loadlib = '', nil
package.loaded.ffi, package.preload.ffi = nil, nil
package.path = './?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua'
-- Only text boxes on screen need the real one.
package.preload['lua-utf8'] = function()
	return setmetatable({ offset = function(_, n, i) return (i or 1) + n end, next = function(_, i, o) return i + (o or 1) end }, { __index = string })
end

dofile('HeadlessWrapper.lua')
if __mainObject__.promptMsg then error(__mainObject__.promptMsg) end
local json = require('dkjson')

local loaded, shown, skill -- the build that is open, which number stands for its damage, and its main skill
local function number(v) return type(v) == 'number' and v == v and math.abs(v) < math.huge and v or nil end
local DAMAGE = {
	function(o) return o.FullDPS end,
	function(o) return o.CombinedDPS end,
	function(o) return o.Minion and o.Minion.CombinedDPS end,
	function(o) return o.CombinedAvg end,
}
local function stats(o)
	return { dps = shown and number(shown(o)) or 0, ehp = number(o.TotalEHP), life = number(o.Life), es = number(o.EnergyShield), mana = number(o.Mana), move = number(o.EffectiveMovementSpeedMod) }
end
local function load(xml)
	loaded = nil
	loadBuildFromXML(xml, 'build')
	if __mainObject__.promptMsg then
		local msg = __mainObject__.promptMsg
		__mainObject__.promptMsg = nil
		error(msg)
	end
	local out = build.calcsTab.mainOutput
	if not out then error('no result') end
	shown = nil
	for _, f in ipairs(DAMAGE) do
		if (number(f(out)) or 0) > 0 then shown = f break end
	end
	local main = build.calcsTab.mainEnv.player.mainSkill
	skill = main and main.activeEffect and main.activeEffect.grantedEffect.name or ''
	if shown == DAMAGE[1] then skill = '' end -- several skills added together
	loaded = xml
end

local function read(want)
	if not build.itemsTab.slots[want.slot] then error('no such slot') end
	local item = new('Item'):Item(want.raw)
	if not item.base then error('item not recognised') end
	-- Your runes and anoint move to the new item when it has none, as Path of Building does for trade results.
	build.itemsTab:CopyAnointsAndAugments(item, true, false, want.slot)
	return item
end
local function one(want)
	local item = read(want)
	local r = stats(build.calcsTab:GetMiscCalculator()({ repSlotName = want.slot, repItem = item }))
	r.unread = {}
	for _, l in ipairs(item.explicitModLines) do
		if l.extra then r.unread[#r.unread + 1] = l.line end
	end
	setmetatable(r.unread, { __jsontype = 'array' })
	return r
end
local function set(wants)
	local tab, items = build.itemsTab, {}
	for i, w in ipairs(wants) do items[i] = read(w) end
	local before = {}
	for name, slot in pairs(tab.slots) do before[name] = slot.selItemId end
	local ok, r = pcall(function()
		for i, w in ipairs(wants) do
			tab:AddItem(items[i], true)
			tab.slots[w.slot]:SetSelItemId(items[i].id)
		end
		build.calcsTab:BuildOutput()
		return stats(build.calcsTab.mainOutput)
	end)
	for name, slot in pairs(tab.slots) do if slot.selItemId ~= before[name] then slot:SetSelItemId(before[name]) end end
	for _, item in ipairs(items) do
		if item.id then
			tab.items[item.id] = nil
			for i = #tab.itemOrderList, 1, -1 do if tab.itemOrderList[i] == item.id then table.remove(tab.itemOrderList, i) end end
		end
	end
	build.calcsTab:BuildOutput()
	if not ok then error(r, 0) end
	return r
end
local function all(list, f)
	local out = setmetatable({}, { __jsontype = 'array' })
	for i, w in ipairs(list or {}) do
		local ok, r = pcall(f, w)
		out[i] = ok and r or { error = tostring(r) }
	end
	return out
end

function handle(text)
	local q = json.decode(text)
	if loaded ~= q.xml then load(q.xml) end
	return json.encode({ skill = skill, base = stats(build.calcsTab.mainOutput), items = all(q.items, one), sets = all(q.sets, set) })
end
