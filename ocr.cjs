const path = require('node:path');

let worker;
const start = async () => {
  const { createWorker, PSM } = require('tesseract.js');
  const w = await createWorker('eng', 1, {
    langPath: path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'),
    gzip: true, cacheMethod: 'none',
  });
  await w.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: PSM.SINGLE_LINE });
  return w;
};
exports.readNumber = async (image) => {
  const { data } = await (await (worker ??= start())).recognize(image);
  return { text: data.text.trim(), confidence: data.confidence };
};
exports.stop = async () => { await (await worker)?.terminate(); worker = undefined; };
