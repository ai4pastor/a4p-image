const p = app.plugins.plugins['a4p-image'];
if (!p) return 'NO PLUGIN';
if (app.vault.getName() !== 'dev-test-vault') return 'WRONG VAULT ' + app.vault.getName();
const st = (window.__a4pTest ??= { puts: [], objects: new Map(), fail: 0, delay: 0, loseNext: false });
st.puts.length = 0; st.objects.clear(); st.fail = 0; st.delay = 0; st.loseNext = false;
const keyOf = (url) => url.replace('https://mock-r2.invalid/', '').split('/').map(decodeURIComponent).join('/');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mock = async (method, key, body, contentType, extra = {}) => {
  if (st.delay) await sleep(st.delay);
  if (st.fail > 0) { st.fail--; throw new Error('모의 네트워크 오류'); }
  if (method === 'PUT') {
    if (extra['if-none-match'] === '*' && st.objects.has(key)) return { status: 412, text: '<Code>PreconditionFailed</Code>' };
    st.objects.set(key, body.slice(0));
    st.puts.push({ key, size: body.byteLength, inm: extra['if-none-match'] === '*', type: contentType });
    if (st.loseNext) { st.loseNext = false; throw new Error('응답 유실(모의)'); }
    return { status: 200, text: '' };
  }
  if (method === 'DELETE') { st.objects.delete(key); return { status: 204, text: '' }; }
  return { status: 404, text: '' };
};
mock.__mock = true;
p.r2.signedRequest = mock;
p.r2.fetchPublic = async (url) => st.objects.get(keyOf(url))?.slice(0) ?? null;
return JSON.stringify({ ok: true, configured: p.r2.isConfigured(), base: p.settings.r2.publicBaseUrl, naming: p.settings.naming, scheme: p.settings.namingScheme, compress: p.settings.compress.enabled });
