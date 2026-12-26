// The page the player last copied. Read only when they press Add copied stage or paste a guide page.
const { clipboard } = require('electron');

const SOURCE = 'electron application/osclipboard;format="Chromium internal source URL"'; // the page's address, as left by Chrome, Edge and similar browsers
exports.readCopied = async () => {
  const items = await clipboard.read();
  const get = async (type) => {
    for (const item of items) { try { return await (await item.getType(type)).text(); } catch { /* not in this item */ } }
    return '';
  };
  return { html: await get('text/html'), text: await get('text/plain'), url: (await get(SOURCE)).replace(/\0/g, '').trim() };
};
