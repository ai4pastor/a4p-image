var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => A4pImagePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian27 = require("obsidian");

// src/settings.ts
var import_obsidian2 = require("obsidian");

// src/r2/sigv4.ts
var encoder = new TextEncoder();
async function sha256Hex(data) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}
function toHex(bytes) {
  let out = "";
  for (const b of bytes)
    out += b.toString(16).padStart(2, "0");
  return out;
}
async function hmac(key, data) {
  const keyBytes = key instanceof Uint8Array ? key : new Uint8Array(key);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}
function awsUriEncode(value, encodeSlash) {
  let out = "";
  for (const ch of value) {
    if (/[A-Za-z0-9\-._~]/.test(ch) || ch === "/" && !encodeSlash) {
      out += ch;
    } else {
      const bytes = encoder.encode(ch);
      for (const b of bytes)
        out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
    }
  }
  return out;
}
function amzTimestamp(date) {
  const iso = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}
async function signRequest(input) {
  var _a, _b, _c;
  const { amzDate, dateStamp } = amzTimestamp(input.date);
  const headers = {
    ...(_a = input.headers) != null ? _a : {},
    host: input.host,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": input.payloadHash
  };
  const sortedHeaderNames = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers))
    lowerHeaders[k.toLowerCase()] = v.trim().replace(/\s+/g, " ");
  const canonicalHeaders = sortedHeaderNames.map((h) => `${h}:${lowerHeaders[h]}
`).join("");
  const signedHeaders = sortedHeaderNames.join(";");
  const canonicalUri = awsUriEncode(input.path, false) || "/";
  const canonicalQuery = Object.entries((_b = input.query) != null ? _b : {}).map(([k, v]) => [awsUriEncode(k, true), awsUriEncode(v, true)]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join("&");
  const canonicalRequest = [
    input.method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    input.payloadHash
  ].join("\n");
  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  let key = encoder.encode(`AWS4${input.secretAccessKey}`);
  for (const part of [dateStamp, input.region, input.service, "aws4_request"]) {
    key = await hmac(key, part);
  }
  const signature = toHex(new Uint8Array(await hmac(key, stringToSign)));
  const authorization = `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const outHeaders = { ...(_c = input.headers) != null ? _c : {} };
  outHeaders["x-amz-date"] = amzDate;
  outHeaders["x-amz-content-sha256"] = input.payloadHash;
  outHeaders["Authorization"] = authorization;
  return { headers: outHeaders, canonicalRequest, stringToSign, signature };
}

// src/filename.ts
var MIME_TO_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/avif": "avif"
};
var EXT_TO_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  avif: "image/avif"
};
function extForMime(mime) {
  var _a;
  return (_a = MIME_TO_EXT[mime.toLowerCase()]) != null ? _a : null;
}
function mimeForExt(ext) {
  var _a;
  return (_a = EXT_TO_MIME[ext.toLowerCase()]) != null ? _a : "application/octet-stream";
}
function isImageExt(ext, allowed) {
  return allowed.includes(ext.toLowerCase());
}
var MAX_STEM_CHARS = 120;
var MAX_STEM_BYTES = 180;
function truncateName(text) {
  const encoder2 = new TextEncoder();
  let out = "";
  let bytes = 0;
  let chars = 0;
  for (const ch of text) {
    const size = encoder2.encode(ch).length;
    if (chars + 1 > MAX_STEM_CHARS || bytes + size > MAX_STEM_BYTES)
      break;
    out += ch;
    bytes += size;
    chars++;
  }
  return out;
}
function sanitizeFilename(name) {
  const cleaned = name.normalize("NFC").replace(/[\u0000-\u001f\u007f]+/g, "").replace(/[\\/:*?"<>|#^[\]]+/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return truncateName(cleaned).replace(/[\s.]+$/, "");
}
function stemOf(filename) {
  const i = filename.lastIndexOf(".");
  return i > 0 ? filename.slice(0, i) : filename;
}
function extOf(filename) {
  const i = filename.lastIndexOf(".");
  return i >= 0 ? filename.slice(i + 1).toLowerCase() : "";
}
var ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
function secureRandomId(len) {
  const bytes = new Uint8Array(len);
  const c = globalThis.crypto;
  if (c == null ? void 0 : c.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i2 = 0; i2 < len; i2++)
      bytes[i2] = Math.floor(Math.random() * 256);
  }
  let out = "";
  let i = 0;
  while (out.length < len) {
    if (i >= bytes.length) {
      if (c == null ? void 0 : c.getRandomValues)
        c.getRandomValues(bytes);
      else
        for (let j = 0; j < len; j++)
          bytes[j] = Math.floor(Math.random() * 256);
      i = 0;
    }
    const b = bytes[i++];
    if (b < 252)
      out += ID_CHARS[b % 36];
  }
  return out;
}
function randSuffix(len = 4) {
  return secureRandomId(len);
}
function pad2(n) {
  return String(n).padStart(2, "0");
}
function makeImageBaseName(date, rand) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `img-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
}
function makeNamedBaseName(originalName, rand) {
  const stem2 = sanitizeFilename(stemOf(originalName));
  return stem2 ? `${stem2}-${rand}` : `img-${rand}`;
}
function makeR2Key(prefix, date, filename, uid) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  let name = filename;
  if (uid) {
    const dot = filename.lastIndexOf(".");
    name = dot > 0 ? `${filename.slice(0, dot)}-${uid}${filename.slice(dot)}` : `${filename}-${uid}`;
  }
  const parts = cleanPrefix ? [cleanPrefix, String(y), m, name] : [String(y), m, name];
  return parts.join("/");
}
function publicUrlFor(publicBaseUrl, key) {
  const base = publicBaseUrl.replace(/\/+$/g, "");
  return `${base}/${awsUriEncode(key, false)}`;
}

// src/naming.ts
var DEFAULT_NAMING_RULES = {
  template: "{{fileName}}",
  delimiter: "_",
  numberAtStart: false,
  numberFirst: true,
  dropRule: "keep-suffix",
  protectPrefixes: [],
  protectFolders: []
};
var DEFAULT_IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];
function nfc(text) {
  return text.normalize("NFC");
}
function nameKey(text) {
  return nfc(text).toLowerCase();
}
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function cleanDelimiter(delimiter) {
  const cleaned = nfc(delimiter).replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g, "");
  return Array.from(cleaned).slice(0, 3).join("");
}
var SUPPORTED_VARS = /* @__PURE__ */ new Set(["fileName"]);
function validateTemplate(template) {
  if (typeof template !== "string")
    return { ok: false, error: "\uD15C\uD50C\uB9BF\uC774 \uAE00\uC790\uAC00 \uC544\uB2D9\uB2C8\uB2E4." };
  const t = template.trim();
  if (!t)
    return { ok: false, error: "\uD15C\uD50C\uB9BF\uC774 \uBE44\uC5B4 \uC788\uC2B5\uB2C8\uB2E4." };
  if (/[\\/]/.test(t))
    return { ok: false, error: "\uD15C\uD50C\uB9BF\uC5D0\uB294 \uD3F4\uB354 \uAD6C\uBD84\uC790(/ \\)\uB97C \uC4F8 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4." };
  const unsupported = [];
  for (const m of t.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!SUPPORTED_VARS.has(m[1].trim()))
      unsupported.push(`{{${m[1]}}}`);
  }
  if (unsupported.length > 0) {
    return {
      ok: false,
      error: `\uC544\uC9C1 \uC9C0\uC6D0\uD558\uC9C0 \uC54A\uB294 \uBCC0\uC218\uC785\uB2C8\uB2E4: ${unsupported.join(", ")} \u2014 \uC9C0\uAE08\uC740 {{fileName}}(\uB178\uD2B8 \uC81C\uBAA9)\uB9CC \uC4F8 \uC218 \uC788\uC2B5\uB2C8\uB2E4.`
    };
  }
  const stray = t.replace(/\{\{[^}]*\}\}/g, "");
  if (stray.includes("{{") || stray.includes("}}")) {
    return { ok: false, error: "\uC911\uAD04\uD638 \uC9DD\uC774 \uB9DE\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uBCC0\uC218\uB294 {{fileName}}\uCC98\uB7FC \uC501\uB2C8\uB2E4." };
  }
  return { ok: true };
}
function renderTemplate(template, vars) {
  return template.replace(/\{\{\s*fileName\s*\}\}/g, () => vars.fileName);
}
function noteTitleOf(notePath) {
  var _a;
  const name = (_a = notePath.split("/").pop()) != null ? _a : notePath;
  return name.replace(/\.md$/i, "");
}
function effectiveTemplate(settings) {
  return validateTemplate(settings.template).ok ? settings.template.trim() : DEFAULT_NAMING_RULES.template;
}
function noteStemFor(notePath, settings) {
  return sanitizeFilename(renderTemplate(effectiveTemplate(settings), { fileName: noteTitleOf(notePath) }));
}
function normalizeFolder(folder) {
  return nameKey(folder.trim().replace(/^\/+|\/+$/g, ""));
}
function matchProtectedName(fileName, prefixes) {
  const key = nameKey(fileName);
  for (const prefix of prefixes) {
    if (!prefix || !prefix.trim())
      continue;
    if (key.startsWith(nameKey(prefix)))
      return { reason: "prefix", match: prefix };
  }
  return null;
}
function matchProtectedFolder(folder, folders) {
  const key = normalizeFolder(folder);
  for (const raw of folders) {
    const f = normalizeFolder(raw);
    if (f && (key === f || key.startsWith(`${f}/`)))
      return { reason: "folder", match: raw.trim() };
  }
  return null;
}
function matchProtected(path, settings) {
  var _a;
  const slash = path.lastIndexOf("/");
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const folder = slash >= 0 ? path.slice(0, slash) : "";
  return (_a = matchProtectedName(name, settings.protectPrefixes)) != null ? _a : matchProtectedFolder(folder, settings.protectFolders);
}
function protectionForIncoming(originalName, targetFolder, settings) {
  var _a;
  return (_a = originalName ? matchProtectedName(originalName, settings.protectPrefixes) : null) != null ? _a : matchProtectedFolder(targetFolder, settings.protectFolders);
}
function numberOf(name, stem2, settings) {
  const n = nameKey(name);
  const s = nameKey(stem2);
  if (n === s || n.startsWith(`${s}.`))
    return 0;
  const d = escapeRegExp(nameKey(cleanDelimiter(settings.delimiter)));
  const re = settings.numberAtStart ? new RegExp(`^(\\d+)${d}${escapeRegExp(s)}(?:\\.|$)`) : new RegExp(`^${escapeRegExp(s)}${d}(\\d+)(?:\\.|$)`);
  const m = n.match(re);
  if (!m)
    return null;
  const num = Number(m[1]);
  return Number.isSafeInteger(num) && num < 1e9 ? num : null;
}
function isNumberingCandidate(name, imageExts) {
  return imageExts.includes(extOf(name));
}
function nextNumberedName(stem2, ext, taken, settings, imageExts = DEFAULT_IMAGE_EXTS) {
  const delimiter = cleanDelimiter(settings.delimiter);
  let max = 0;
  let baseTaken = false;
  for (const name of taken) {
    if (!isNumberingCandidate(name, imageExts))
      continue;
    const n = numberOf(name, stem2, settings);
    if (n === null)
      continue;
    if (n === 0)
      baseTaken = true;
    else
      max = Math.max(max, n);
  }
  const takenKeys = new Set(taken.map(nameKey));
  const plain = `${stem2}.${ext}`;
  if (!settings.numberFirst && !baseTaken && max === 0 && !takenKeys.has(nameKey(plain)))
    return plain;
  for (let n = max + 1; n < max + 1e4; n++) {
    const candidate = settings.numberAtStart ? `${n}${delimiter}${stem2}.${ext}` : `${stem2}${delimiter}${n}.${ext}`;
    if (!takenKeys.has(nameKey(candidate)))
      return candidate;
  }
  return `${stem2}${delimiter}${randSuffix(6)}.${ext}`;
}
function keepOriginal(stem2, ext, taken, delimiter, imageExts) {
  const plain = `${stem2}.${ext}`;
  const takenKeys = new Set(taken.map(nameKey));
  if (!takenKeys.has(nameKey(plain)))
    return { name: plain, conflict: false };
  return {
    name: nextNumberedName(stem2, ext, taken, { delimiter, numberAtStart: false, numberFirst: false }, imageExts),
    conflict: true
  };
}
function isTimestampName(fileName) {
  return /^img-\d{8}-\d{6}-[a-z0-9]{4,}$/i.test(stemOf(fileName));
}
function matchesPasteRule(fileName, notePath, settings) {
  if (settings.scheme === "timestamp")
    return isTimestampName(fileName);
  const stem2 = noteStemFor(notePath, settings);
  if (!stem2)
    return false;
  const n = numberOf(fileName, stem2, settings);
  if (n === null)
    return false;
  return n > 0 || !settings.numberFirst;
}
function timestampName(req, rand) {
  const takenKeys = new Set(req.taken.map(nameKey));
  for (let i = 0; i < 20; i++) {
    const name = `${makeImageBaseName(req.now, rand())}.${req.ext}`;
    if (!takenKeys.has(nameKey(name)))
      return name;
  }
  return `${makeImageBaseName(req.now, rand() + rand())}.${req.ext}`;
}
function suffixName(req, rand) {
  var _a;
  const original = (_a = req.originalName) != null ? _a : "";
  const takenKeys = new Set(req.taken.map(nameKey));
  for (let i = 0; i < 20; i++) {
    const name = `${makeNamedBaseName(original, rand())}.${req.ext}`;
    if (!takenKeys.has(nameKey(name)))
      return name;
  }
  return `${makeNamedBaseName(original, rand() + rand())}.${req.ext}`;
}
function pasteRuleName(req, settings, rand) {
  var _a;
  if (settings.scheme === "timestamp") {
    return { name: timestampName(req, rand), rule: "timestamp" };
  }
  if (!req.notePath) {
    return {
      name: timestampName(req, rand),
      rule: "fallback-timestamp",
      reason: "\uC774\uBBF8\uC9C0\uB97C \uB123\uC740 \uB178\uD2B8\uB97C \uD655\uC815\uD560 \uC218 \uC5C6\uC5B4 \uC2DC\uAC04 \uAE30\uBC18 \uC774\uB984\uC744 \uC37C\uC2B5\uB2C8\uB2E4."
    };
  }
  const stem2 = noteStemFor(req.notePath, settings);
  if (!stem2) {
    return {
      name: timestampName(req, rand),
      rule: "fallback-timestamp",
      reason: "\uB178\uD2B8 \uC81C\uBAA9\uC73C\uB85C \uC774\uB984\uC744 \uB9CC\uB4E4 \uC218 \uC5C6\uC5B4 \uC2DC\uAC04 \uAE30\uBC18 \uC774\uB984\uC744 \uC37C\uC2B5\uB2C8\uB2E4."
    };
  }
  return {
    name: nextNumberedName(stem2, req.ext, req.taken, settings, (_a = req.imageExts) != null ? _a : DEFAULT_IMAGE_EXTS),
    rule: "note-template"
  };
}
function decideImageName(req, settings) {
  var _a, _b;
  const rand = (_a = req.rand) != null ? _a : () => randSuffix();
  const delimiter = cleanDelimiter(settings.delimiter);
  const imageExts = (_b = req.imageExts) != null ? _b : DEFAULT_IMAGE_EXTS;
  const originalStem = req.originalName ? sanitizeFilename(stemOf(req.originalName)) : "";
  const prefixHit = req.originalName ? matchProtectedName(req.originalName, settings.protectPrefixes) : null;
  if ((prefixHit || req.keepOriginal) && originalStem) {
    const kept = keepOriginal(originalStem, req.ext, req.taken, delimiter, imageExts);
    return {
      name: kept.name,
      rule: "protected",
      reason: kept.conflict ? `\uBCF4\uD638 \uB300\uC0C1\uC785\uB2C8\uB2E4. \uAC19\uC740 \uC774\uB984\uC758 \uB2E4\uB978 \uD30C\uC77C\uC774 \uC788\uC5B4 ${kept.name}(\uC73C)\uB85C \uC800\uC7A5\uD588\uC2B5\uB2C8\uB2E4.` : "\uBCF4\uD638 \uB300\uC0C1\uC774\uB77C \uC6D0\uBCF8 \uC774\uB984\uACFC \uD615\uC2DD\uC744 \uADF8\uB300\uB85C \uC9C0\uCF30\uC2B5\uB2C8\uB2E4.",
      conflict: kept.conflict
    };
  }
  if (req.kind === "eagle") {
    return { name: suffixName(req, rand), rule: "keep-original-suffix" };
  }
  if (req.kind === "drop" || req.kind === "native-drop") {
    if (settings.dropRule === "note" && req.notePath)
      return pasteRuleName(req, settings, rand);
    if (settings.dropRule === "keep" || settings.dropRule === "note") {
      if (!originalStem) {
        return {
          name: timestampName(req, rand),
          rule: "fallback-timestamp",
          reason: "\uC6D0\uBCF8 \uD30C\uC77C \uC774\uB984\uC774 \uC5C6\uC5B4 \uC2DC\uAC04 \uAE30\uBC18 \uC774\uB984\uC744 \uC37C\uC2B5\uB2C8\uB2E4."
        };
      }
      const kept = keepOriginal(originalStem, req.ext, req.taken, delimiter, imageExts);
      return {
        name: kept.name,
        rule: settings.dropRule === "keep" ? "keep-original" : "fallback-original",
        reason: kept.conflict ? `\uAC19\uC740 \uC774\uB984\uC758 \uB2E4\uB978 \uD30C\uC77C\uC774 \uC788\uC5B4 ${kept.name}(\uC73C)\uB85C \uC800\uC7A5\uD588\uC2B5\uB2C8\uB2E4.` : settings.dropRule === "note" ? "\uC774\uBBF8\uC9C0\uB97C \uB123\uC740 \uB178\uD2B8\uB97C \uD655\uC815\uD560 \uC218 \uC5C6\uC5B4 \uC6D0\uBCF8 \uC774\uB984\uC744 \uC9C0\uCF30\uC2B5\uB2C8\uB2E4." : void 0,
        conflict: kept.conflict
      };
    }
    return { name: suffixName(req, rand), rule: "keep-original-suffix" };
  }
  return pasteRuleName(req, settings, rand);
}
var NameReservations = class {
  constructor() {
    this.byFolder = /* @__PURE__ */ new Map();
  }
  folderKey(folder) {
    return normalizeFolder(folder);
  }
  /** 예약에 성공하면 풀어 주는 함수, 이미 예약돼 있으면 null */
  tryReserve(folder, name) {
    const fk = this.folderKey(folder);
    const nk = nameKey(name);
    let names = this.byFolder.get(fk);
    if (names == null ? void 0 : names.has(nk))
      return null;
    if (!names) {
      names = /* @__PURE__ */ new Map();
      this.byFolder.set(fk, names);
    }
    const token = Symbol(nk);
    names.set(nk, { display: name, token });
    let released = false;
    return () => {
      if (released)
        return;
      released = true;
      const current = this.byFolder.get(fk);
      const slot = current == null ? void 0 : current.get(nk);
      if (!current || !slot || slot.token !== token)
        return;
      current.delete(nk);
      if (current.size === 0)
        this.byFolder.delete(fk);
    };
  }
  namesIn(folder) {
    var _a, _b;
    return [...(_b = (_a = this.byFolder.get(this.folderKey(folder))) == null ? void 0 : _a.values()) != null ? _b : []].map((v) => v.display);
  }
  get size() {
    let n = 0;
    for (const names of this.byFolder.values())
      n += names.size;
    return n;
  }
};
function describeRule(settings, sampleNotePath = "\uC124\uAD50 \uB178\uD2B8.md") {
  const now = new Date(2026, 11, 15, 14, 30, 22);
  const fixedRand = () => "k3x9";
  const taken = [];
  const paste = [];
  for (let i = 0; i < 2; i++) {
    const d = decideImageName(
      { kind: "paste", originalName: "image.png", ext: "webp", notePath: sampleNotePath, taken, now, rand: fixedRand },
      settings
    );
    paste.push(d.name);
    taken.push(d.name);
  }
  const drop = decideImageName(
    { kind: "drop", originalName: "\uC0AC\uC9C4.jpg", ext: "webp", notePath: sampleNotePath, taken: [], now, rand: fixedRand },
    settings
  ).name;
  const firstPrefix = settings.protectPrefixes.find((p) => p.trim());
  const protectedName = firstPrefix ? decideImageName(
    { kind: "paste", originalName: `${firstPrefix}\uC608\uB8E8\uC0B4\uB818.png`, ext: "png", notePath: sampleNotePath, taken: [], now, rand: fixedRand },
    settings
  ).name : void 0;
  return { paste, drop, protectedName };
}

// src/folder-suggest.ts
var import_obsidian = require("obsidian");
var FolderSuggest = class extends import_obsidian.AbstractInputSuggest {
  constructor(app, inputEl, onSelectFolder) {
    super(app, inputEl);
    this.inputEl = inputEl;
    this.onSelectFolder = onSelectFolder;
    inputEl.addEventListener("focus", () => {
      inputEl.dispatchEvent(new Event("input"));
    });
  }
  getSuggestions(query) {
    const folders = [];
    const lowerQuery = query.toLowerCase();
    const traverse = (folder) => {
      for (const child of folder.children) {
        if (child instanceof import_obsidian.TFolder) {
          folders.push(child);
          traverse(child);
        }
      }
    };
    traverse(this.app.vault.getRoot());
    const filtered = lowerQuery ? folders.filter((f) => f.path.toLowerCase().includes(lowerQuery)) : folders;
    filtered.sort((a, b) => a.path.localeCompare(b.path));
    return filtered.slice(0, 100);
  }
  renderSuggestion(folder, el) {
    el.setText(folder.path + "/");
  }
  selectSuggestion(folder) {
    var _a;
    this.inputEl.value = folder.path;
    this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    this.close();
    (_a = this.onSelectFolder) == null ? void 0 : _a.call(this, folder);
  }
};
function describeFolder(app, raw, imageExtensions) {
  const path = (0, import_obsidian.normalizePath)(raw.trim().replace(/\/+$/g, ""));
  if (!raw.trim())
    return { ok: false, text: "\uD3F4\uB354\uB97C \uC785\uB825\uD558\uC138\uC694." };
  const folder = app.vault.getAbstractFileByPath(path);
  if (!(folder instanceof import_obsidian.TFolder))
    return { ok: false, text: `\u274C \uD3F4\uB354\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4: ${path}` };
  let images = 0;
  let notes = 0;
  const walk = (f) => {
    for (const c of f.children) {
      if (c instanceof import_obsidian.TFolder)
        walk(c);
      else if (c instanceof import_obsidian.TFile) {
        if (imageExtensions.includes(c.extension.toLowerCase()))
          images++;
        else if (c.extension === "md")
          notes++;
      }
    }
  };
  walk(folder);
  return { ok: true, text: `\u2705 \uD3F4\uB354 \uC788\uC74C \u2014 \uC774\uBBF8\uC9C0 ${images}\uAC1C, \uB178\uD2B8 ${notes}\uAC1C (\uD558\uC704 \uD3F4\uB354 \uD3EC\uD568)` };
}

// src/pir-compat.ts
var PIR_PLUGIN_ID = "obsidian-paste-image-rename";
var PIR_DEFAULTS = {
  imageNamePattern: "{{fileName}}",
  dupNumberAtStart: false,
  dupNumberDelimiter: "-",
  dupNumberAlways: false,
  autoRename: false,
  handleAllAttachments: false,
  excludeExtensionPattern: "",
  disableRenameNotice: false
};
function parsePirSettings(raw) {
  if (!raw)
    return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    return null;
  const d = data;
  const str = (k) => typeof d[k] === "string" ? d[k] : PIR_DEFAULTS[k];
  const bool = (k) => typeof d[k] === "boolean" ? d[k] : PIR_DEFAULTS[k];
  return {
    imageNamePattern: str("imageNamePattern"),
    dupNumberAtStart: bool("dupNumberAtStart"),
    dupNumberDelimiter: str("dupNumberDelimiter"),
    dupNumberAlways: bool("dupNumberAlways"),
    autoRename: bool("autoRename"),
    handleAllAttachments: bool("handleAllAttachments"),
    excludeExtensionPattern: str("excludeExtensionPattern"),
    disableRenameNotice: bool("disableRenameNotice")
  };
}
function importPirRules(pir) {
  var _a;
  const unsupported = [];
  const check = validateTemplate(pir.imageNamePattern);
  let template = pir.imageNamePattern.trim();
  if (!check.ok) {
    unsupported.push(`\uC774\uB984 \uD15C\uD50C\uB9BF "${pir.imageNamePattern}" \u2014 ${(_a = check.error) != null ? _a : "\uC9C0\uC6D0\uD558\uC9C0 \uC54A\uC74C"} \uB300\uC2E0 {{fileName}}\uC744 \uC501\uB2C8\uB2E4.`);
    template = DEFAULT_NAMING_RULES.template;
  }
  let delimiter = cleanDelimiter(pir.dupNumberDelimiter);
  if (delimiter !== pir.dupNumberDelimiter) {
    unsupported.push(`\uBC88\uD638 \uAD6C\uBD84\uC790 "${pir.dupNumberDelimiter}"\uC5D0 \uD30C\uC77C \uC774\uB984\uC5D0 \uC4F8 \uC218 \uC5C6\uB294 \uAE00\uC790\uAC00 \uC788\uC5B4 "${delimiter || "-"}"\uB85C \uBC14\uAFC9\uB2C8\uB2E4.`);
    if (!delimiter)
      delimiter = "-";
  }
  return {
    patch: {
      template,
      delimiter,
      numberAtStart: pir.dupNumberAtStart,
      numberFirst: pir.dupNumberAlways
    },
    unsupported
  };
}
function pirExamples(pir, noteTitle, ext = "png") {
  const stem2 = pir.imageNamePattern.includes("{{fileName}}") ? pir.imageNamePattern.split("{{fileName}}").join(noteTitle) : pir.imageNamePattern;
  const d = pir.dupNumberDelimiter;
  const numbered = (n) => pir.dupNumberAtStart ? `${n}${d}${stem2}.${ext}` : `${stem2}${d}${n}.${ext}`;
  if (pir.dupNumberAlways)
    return [numbered(1), numbered(2)];
  return [`${stem2}.${ext}`, numbered(1)];
}
function pirRiskNotes(pir, enabled) {
  if (!enabled)
    return [];
  const notes = [];
  if (pir.handleAllAttachments) {
    notes.push(
      "Paste image rename\uC758 'Handle all attachments'\uAC00 \uCF1C\uC838 \uC788\uC2B5\uB2C8\uB2E4. \uB2E4\uB978 \uD504\uB85C\uADF8\uB7A8\uC774 \uCCA8\uBD80 \uD3F4\uB354\uC5D0 \uB9CC\uB4E0 \uD30C\uC77C(\uC131\uACBD \uC9C0\uB3C4 \uB4F1)\uB3C4 \uADF8 \uC21C\uAC04 \uC5F4\uB824 \uC788\uB294 \uB178\uD2B8 \uC774\uB984\uC73C\uB85C \uBC14\uB014 \uC218 \uC788\uC2B5\uB2C8\uB2E4."
    );
    if (pir.autoRename) {
      notes.push(
        "A4P\uAC00 \uC800\uC7A5\uD55C \uC774\uBBF8\uC9C0\uB3C4 Paste image rename\uC774 \uD55C \uBC88 \uB354 \uBC14\uAFC9\uB2C8\uB2E4(\uC608: \uB178\uD2B8_1 \u2192 \uB178\uD2B8-1). 0.2.0\uC5D0\uC11C\uB294 \uC774 \uB54C\uBB38\uC5D0 R2 \uC8FC\uC18C\uAC00 \uACB9\uCCD0 \uC55E \uC774\uBBF8\uC9C0\uB97C \uB36E\uC5B4\uC4F4 \uC77C\uC774 \uC788\uC5C8\uC2B5\uB2C8\uB2E4(0.3.0\uC740 \uC8FC\uC18C\uB9C8\uB2E4 \uC2DD\uBCC4\uC790\uB97C \uBD99\uC5EC \uB9C9\uC74C)."
      );
    }
  } else if (pir.autoRename) {
    notes.push(
      "\uC635\uC2DC\uB514\uC5B8 \uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30\uB85C \uB4E4\uC5B4\uC628 'Pasted image \u2026' \uD30C\uC77C\uC740 Paste image rename\uB3C4 \uBC14\uAFC9\uB2C8\uB2E4. A4P\uC758 '\uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC'\uB97C \uCF1C\uBA74 \uB450 \uD50C\uB7EC\uADF8\uC778\uC774 \uAC19\uC740 \uD30C\uC77C\uC744 \uB450\uACE0 \uACA8\uB8F0 \uC218 \uC788\uC73C\uB2C8 \uD558\uB098\uB9CC \uCF1C\uC138\uC694."
    );
  }
  return notes;
}

// src/settings.ts
var DEFAULT_SETTINGS = {
  r2: {
    accountId: "",
    accessKeyId: "",
    secretAccessKey: "",
    bucket: "",
    publicBaseUrl: "",
    keyPrefix: "obsidian"
  },
  namingScheme: "note",
  naming: {
    ...DEFAULT_NAMING_RULES,
    handleWithoutR2: false,
    watchNative: false
  },
  compress: {
    enabled: true,
    maxWidth: 1920,
    quality: 0.85,
    convertToWebp: true
  },
  localBackup: true,
  attachmentSubfolder: "",
  fallbackToLocalEmbed: true,
  offlineFallback: true,
  imageExtensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"],
  reportFolder: "",
  includeAttachments: true,
  attachmentExtensions: [
    "pdf",
    "mp3",
    "m4a",
    "wav",
    "ogg",
    "mp4",
    "mov",
    "webm",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "hwp",
    "hwpx",
    "zip"
  ],
  eagle: {
    enabled: false,
    apiUrl: "http://localhost:41595",
    registerOnUpload: false,
    folderId: ""
  }
};
function mergeNamingSettings(saved) {
  const d = DEFAULT_SETTINGS.naming;
  const s = saved && typeof saved === "object" ? saved : {};
  const str = (v, fallback) => typeof v === "string" ? v : fallback;
  const bool = (v, fallback) => typeof v === "boolean" ? v : fallback;
  const list = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  const drop = s.dropRule === "keep" || s.dropRule === "note" || s.dropRule === "keep-suffix" ? s.dropRule : d.dropRule;
  return {
    template: str(s.template, d.template),
    delimiter: str(s.delimiter, d.delimiter),
    numberAtStart: bool(s.numberAtStart, d.numberAtStart),
    numberFirst: bool(s.numberFirst, d.numberFirst),
    dropRule: drop,
    protectPrefixes: list(s.protectPrefixes),
    protectFolders: list(s.protectFolders),
    handleWithoutR2: bool(s.handleWithoutR2, d.handleWithoutR2),
    watchNative: bool(s.watchNative, d.watchNative)
  };
}
function pluginRegistry(app) {
  var _a;
  return (_a = app.plugins) != null ? _a : {};
}
var A4pImageSettingTab = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  /** 경로 입력 + 폴더 자동완성 + 검증 버튼 */
  folderSetting(container, name, desc, value, placeholder, onSave) {
    let statusEl = null;
    let inputEl = null;
    const setting = new import_obsidian2.Setting(container).setName(name).setDesc(desc).addText((text) => {
      inputEl = text.inputEl;
      text.setPlaceholder(placeholder).setValue(value).onChange(async (v) => {
        await onSave(v.trim().replace(/\/+$/g, ""));
      });
      new FolderSuggest(this.app, text.inputEl);
    }).addButton(
      (btn) => btn.setButtonText("\uAC80\uC99D").onClick(() => {
        var _a;
        const v = (_a = inputEl == null ? void 0 : inputEl.value) != null ? _a : "";
        const r = v.trim() ? describeFolder(this.app, v, this.plugin.settings.imageExtensions) : { ok: true, text: "\uBE44\uC6CC \uB450\uBA74 \uAE30\uBCF8 \uC704\uCE58\uB97C \uC501\uB2C8\uB2E4." };
        statusEl == null ? void 0 : statusEl.setText(r.text);
      })
    );
    statusEl = setting.descEl.createDiv({ cls: "a4p-image-settings-status-line" });
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    new import_obsidian2.Setting(containerEl).setName("Cloudflare R2").setHeading();
    const r2Desc = containerEl.createEl("p", { cls: "a4p-image-settings-status-line" });
    r2Desc.setText(
      "Cloudflare \uB300\uC2DC\uBCF4\uB4DC\uC5D0\uC11C R2 \uBC84\uD0B7 \uC0DD\uC131 \u2192 Public access(r2.dev \uB610\uB294 \uCEE4\uC2A4\uD140 \uB3C4\uBA54\uC778) \uD65C\uC131\uD654 \u2192 API Token(Object Read & Write)\uC744 \uB9CC\uB4E4\uC5B4 \uC544\uB798\uC5D0 \uC785\uB825\uD558\uC138\uC694. \uC790\uC138\uD55C \uC808\uCC28\uB294 README \uCC38\uACE0."
    );
    new import_obsidian2.Setting(containerEl).setName("Account ID").setDesc("Cloudflare \uB300\uC2DC\uBCF4\uB4DC \uC6B0\uCE21(\uB610\uB294 R2 \uAC1C\uC694)\uC5D0 \uD45C\uC2DC\uB418\uB294 \uACC4\uC815 ID\uC785\uB2C8\uB2E4.").addText(
      (text) => text.setValue(s.r2.accountId).onChange(async (value) => {
        s.r2.accountId = value.trim();
        await this.plugin.persist();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Access Key ID").setDesc("R2 API Token\uC758 Access Key ID\uC785\uB2C8\uB2E4.").addText(
      (text) => text.setValue(s.r2.accessKeyId).onChange(async (value) => {
        s.r2.accessKeyId = value.trim();
        await this.plugin.persist();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Secret Access Key").setDesc("R2 API Token\uC758 Secret\uC785\uB2C8\uB2E4. \uC774 \uAC12\uC740 \uBCFC\uD2B8\uC758 \uD50C\uB7EC\uADF8\uC778 data.json\uC5D0 \uC800\uC7A5\uB418\uB2C8 \uBCFC\uD2B8\uB97C \uACF5\uAC1C \uC800\uC7A5\uC18C\uC5D0 \uC62C\uB9AC\uC9C0 \uB9C8\uC138\uC694.").addText((text) => {
      text.inputEl.type = "password";
      text.setValue(s.r2.secretAccessKey).onChange(async (value) => {
        s.r2.secretAccessKey = value.trim();
        await this.plugin.persist();
      });
    });
    new import_obsidian2.Setting(containerEl).setName("\uBC84\uD0B7 \uC774\uB984").setDesc("\uC5C5\uB85C\uB4DC\uD560 R2 \uBC84\uD0B7 \uC774\uB984 (\uC608: obsidian-images)").addText(
      (text) => text.setValue(s.r2.bucket).onChange(async (value) => {
        s.r2.bucket = value.trim();
        await this.plugin.persist();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("\uACF5\uAC1C base URL").setDesc("\uBC84\uD0B7\uC758 \uACF5\uAC1C \uC811\uADFC URL (\uC608: https://pub-xxxx.r2.dev \uB610\uB294 https://img.example.com). \uB178\uD2B8\uC5D0 \uC0BD\uC785\uB418\uB294 \uB9C1\uD06C\uC758 \uC55E\uBD80\uBD84\uC774 \uB429\uB2C8\uB2E4.").addText(
      (text) => text.setPlaceholder("https://pub-xxxx.r2.dev").setValue(s.r2.publicBaseUrl).onChange(async (value) => {
        s.r2.publicBaseUrl = value.trim();
        await this.plugin.persist();
      })
    );
    let statusEl;
    new import_obsidian2.Setting(containerEl).setName("\uD0A4 \uC811\uB450\uC0AC").setDesc(
      "R2 \uC548\uC5D0\uC11C \uAC1D\uCCB4 \uD0A4 \uC55E\uC5D0 \uBD99\uB294 \uD3F4\uB354 \uACBD\uB85C\uC785\uB2C8\uB2E4. \uC0C8 \uD0A4\uB294 {\uC811\uB450\uC0AC}/{\uC5F0\uB3C4}/{\uC6D4}/{\uD30C\uC77C \uC774\uB984}-{\uC2DD\uBCC4\uC790 8\uC790}.{\uD655\uC7A5\uC790} \uD615\uD0DC\uC785\uB2C8\uB2E4 (0.3.0\uBD80\uD130 \u2014 \uAC19\uC740 \uD0A4\uC5D0 \uB2E4\uB978 \uC774\uBBF8\uC9C0\uAC00 \uC62C\uB77C\uAC00 \uB36E\uC5B4\uC4F0\uB294 \uC77C\uC744 \uB9C9\uC2B5\uB2C8\uB2E4. \uC608\uC804 \uD0A4\xB7\uC8FC\uC18C\uB294 \uADF8\uB300\uB85C\uC785\uB2C8\uB2E4)."
    ).addText(
      (text) => text.setPlaceholder(DEFAULT_SETTINGS.r2.keyPrefix).setValue(s.r2.keyPrefix).onChange(async (value) => {
        s.r2.keyPrefix = value.trim();
        await this.plugin.persist();
      })
    ).addButton(
      (btn) => btn.setButtonText("\uC5F0\uACB0 \uD14C\uC2A4\uD2B8").setCta().onClick(async () => {
        btn.setDisabled(true);
        statusEl.empty();
        statusEl.createEl("p", { text: "\uD14C\uC2A4\uD2B8 \uAC1D\uCCB4\uB97C \uC5C5\uB85C\uB4DC\uD558\uB294 \uC911\u2026", cls: "a4p-image-settings-status-line" });
        const result = await this.plugin.r2.testConnection();
        btn.setDisabled(false);
        statusEl.empty();
        statusEl.createEl("p", {
          text: result.ok ? `\u2705 ${result.message}` : `\u274C ${result.message}`,
          cls: "a4p-image-settings-status-line"
        });
      })
    );
    statusEl = containerEl.createDiv({ cls: "a4p-image-settings-status" });
    new import_obsidian2.Setting(containerEl).setName("\uB3D9\uC791").setHeading();
    new import_obsidian2.Setting(containerEl).setName("\uB85C\uCEEC \uBC31\uC5C5 \uC720\uC9C0").setDesc(
      "\uCF1C\uBA74 \uC5C5\uB85C\uB4DC\uD55C \uC774\uBBF8\uC9C0\uB97C \uBCFC\uD2B8 \uCCA8\uBD80 \uD3F4\uB354\uC5D0\uB3C4 \uC800\uC7A5\uD569\uB2C8\uB2E4 (\uAD8C\uC7A5 \u2014 \uD074\uB77C\uC6B0\uB4DC \uC7A5\uC560\xB7\uC11C\uBE44\uC2A4 \uC885\uB8CC\uC5D0\uB3C4 \uC548\uC804). 0.3.0\uBD80\uD130\uB294 \uB85C\uCEEC \uC800\uC7A5\uC774 \uC2E4\uD328\uD558\uBA74 \uC5C5\uB85C\uB4DC\uD558\uC9C0 \uC54A\uACE0 \uC54C\uB9BD\uB2C8\uB2E4(\uC774\uBBF8\uC9C0\uAC00 \uC11C\uBC84\uC5D0\uB9CC \uB0A8\uC9C0 \uC54A\uAC8C). \uB044\uBA74 \uB178\uD2B8\uC5D0 URL\uB9CC \uB0A8\uACE0 \uBCFC\uD2B8\uC5D0\uB294 \uD30C\uC77C\uC774 \uC800\uC7A5\uB418\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."
    ).addToggle(
      (toggle) => toggle.setValue(s.localBackup).onChange(async (value) => {
        s.localBackup = value;
        await this.plugin.persist();
      })
    );
    this.folderSetting(
      containerEl,
      "\uCCA8\uBD80 \uD3F4\uB354 \uC624\uBC84\uB77C\uC774\uB4DC",
      "\uBE44\uC6B0\uBA74 \uC635\uC2DC\uB514\uC5B8\uC758 \uCCA8\uBD80 \uD30C\uC77C \uC124\uC815 \uC704\uCE58\uB97C \uADF8\uB300\uB85C \uB530\uB985\uB2C8\uB2E4. \uC9C0\uC815\uD558\uBA74 \uADF8 \uD3F4\uB354(\uBCFC\uD2B8 \uB8E8\uD2B8 \uAE30\uC900)\uC5D0 \uC800\uC7A5\uD569\uB2C8\uB2E4.",
      s.attachmentSubfolder,
      "\uC608: 900. Settings/905. Attached file",
      async (v) => {
        s.attachmentSubfolder = v;
        await this.plugin.persist();
      }
    );
    new import_obsidian2.Setting(containerEl).setName("\uC5C5\uB85C\uB4DC \uC2E4\uD328 \uC2DC \uB85C\uCEEC \uC784\uBCA0\uB4DC \uD3F4\uBC31").setDesc(
      "\uC624\uD504\uB77C\uC778 \uB4F1\uC73C\uB85C \uC5C5\uB85C\uB4DC\uAC00 \uC2E4\uD328\uD558\uBA74 \uB178\uD2B8\uC5D0 \uB85C\uCEEC \uD30C\uC77C \uB9C1\uD06C\uB97C \uB300\uC2E0 \uB123\uACE0, \uB098\uC911\uC5D0 '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4'\uAC00 \uC131\uACF5\uD558\uBA74 \uADF8 \uB178\uD2B8\uC758 \uADF8 \uB9C1\uD06C\uB9CC \uACF5\uAC1C URL\uB85C \uBC14\uAFC9\uB2C8\uB2E4."
    ).addToggle(
      (toggle) => toggle.setValue(s.fallbackToLocalEmbed).onChange(async (value) => {
        s.fallbackToLocalEmbed = value;
        await this.plugin.persist();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("\uD074\uB77C\uC6B0\uB4DC \uADF8\uB9BC\uC774 \uC548 \uB730 \uB54C \uBCFC\uD2B8 \uC0AC\uBCF8\uC73C\uB85C \uBCF4\uC5EC \uC8FC\uAE30").setDesc(
      "\uC624\uD504\uB77C\uC778\uC774\uAC70\uB098 \uD074\uB77C\uC6B0\uB4DC\uC5D0 \uB2FF\uC9C0 \uC54A\uC544 \uADF8\uB9BC\uC774 \uC548 \uB728\uBA74, \uADF8 \uC790\uB9AC\uC5D0 \uBCFC\uD2B8\uC5D0 \uC800\uC7A5\uD574 \uB454 \uC0AC\uBCF8\uC744 \uB300\uC2E0 \uBCF4\uC5EC \uC90D\uB2C8\uB2E4. \uB178\uD2B8\uC758 \uC8FC\uC18C\uB294 \uBC14\uAFB8\uC9C0 \uC54A\uACE0 \uD654\uBA74\uC5D0\uC11C\uB9CC \uBC14\uAFB8\uBA70, \uB2E4\uC2DC \uC5F0\uACB0\uB418\uBA74 \uD074\uB77C\uC6B0\uB4DC \uADF8\uB9BC\uC73C\uB85C \uB3CC\uC544\uAC11\uB2C8\uB2E4. \uC774 \uAE30\uAE30\uC758 \uBCFC\uD2B8\uC5D0 \uC0AC\uBCF8\uC774 \uC788\uACE0 \uC5C5\uB85C\uB4DC \uBAA9\uB85D\uC5D0 \uAE30\uB85D\uB41C \uADF8\uB9BC\uB9CC \uB429\uB2C8\uB2E4('\uB85C\uCEEC \uBC31\uC5C5 \uC720\uC9C0'\uB97C \uCF1C \uB450\uC138\uC694)."
    ).addToggle(
      (toggle) => toggle.setValue(s.offlineFallback).onChange(async (value) => {
        s.offlineFallback = value;
        await this.plugin.persist();
        if (!value)
          this.plugin.offline.restoreAll();
      })
    );
    this.displayNaming(containerEl);
    this.displayPirHelper(containerEl);
    new import_obsidian2.Setting(containerEl).setName("\uC774\uBBF8\uC9C0 \uCD5C\uC801\uD654").setHeading();
    new import_obsidian2.Setting(containerEl).setName("\uC5C5\uB85C\uB4DC \uC804 \uC555\uCD95").setDesc(
      "\uBD99\uC5EC\uB123\uB294 \uC774\uBBF8\uC9C0\uB97C \uB9AC\uC0AC\uC774\uC988\xB7\uC7AC\uC778\uCF54\uB529\uD574 \uC6A9\uB7C9\uC744 \uD06C\uAC8C \uC904\uC774\uACE0, EXIF(GPS \uC704\uCE58\xB7\uAE30\uAE30 \uC815\uBCF4)\uB97C \uC81C\uAC70\uD569\uB2C8\uB2E4. svg\xB7gif, \uBCF4\uD638 \uB300\uC0C1, \uAE30\uC874 \uD30C\uC77C \uB4F1\uB85D\uC5D0\uB294 \uC801\uC6A9\uD558\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."
    ).addToggle(
      (toggle) => toggle.setValue(s.compress.enabled).onChange(async (value) => {
        s.compress.enabled = value;
        await this.plugin.persist();
        this.display();
      })
    );
    if (s.compress.enabled) {
      new import_obsidian2.Setting(containerEl).setName("WebP\uB85C \uBCC0\uD658").setDesc("PNG/JPEG\uB97C WebP\uB85C \uBCC0\uD658\uD569\uB2C8\uB2E4 (\uBCF4\uD1B5 \uC6A9\uB7C9 70~90% \uC808\uAC10). \uB044\uBA74 \uC6D0\uBCF8 \uD615\uC2DD\uC744 \uC720\uC9C0\uD55C \uCC44 \uB9AC\uC0AC\uC774\uC988\xB7\uC7AC\uC778\uCF54\uB529\uB9CC \uD569\uB2C8\uB2E4.").addToggle(
        (toggle) => toggle.setValue(s.compress.convertToWebp).onChange(async (value) => {
          s.compress.convertToWebp = value;
          await this.plugin.persist();
          this.display();
        })
      );
      new import_obsidian2.Setting(containerEl).setName("\uCD5C\uB300 \uD3ED (px)").setDesc("\uC774\uBCF4\uB2E4 \uB113\uC740 \uC774\uBBF8\uC9C0\uB294 \uBE44\uC728\uC744 \uC720\uC9C0\uD558\uBA70 \uCD95\uC18C\uD569\uB2C8\uB2E4. 0\uC774\uBA74 \uC81C\uD55C \uC5C6\uC74C. \uAE30\uBCF8 1920.").addText(
        (text) => text.setPlaceholder("1920").setValue(String(s.compress.maxWidth)).onChange(async (value) => {
          const n = parseInt(value, 10);
          s.compress.maxWidth = Number.isFinite(n) && n >= 0 ? n : 1920;
          await this.plugin.persist();
        })
      );
      new import_obsidian2.Setting(containerEl).setName("\uC778\uCF54\uB529 \uD488\uC9C8").setDesc("WebP/JPEG \uD488\uC9C8 (50~100%). \uAE30\uBCF8 85% \u2014 \uD654\uBA74\uC6A9\uC73C\uB85C\uB294 \uCC28\uC774\uAC00 \uAC70\uC758 \uBCF4\uC774\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.").addSlider(
        (slider) => slider.setLimits(50, 100, 5).setValue(Math.round(s.compress.quality * 100)).setDynamicTooltip().onChange(async (value) => {
          s.compress.quality = value / 100;
          await this.plugin.persist();
        })
      );
    }
    this.folderSetting(
      containerEl,
      "\uB9AC\uD3EC\uD2B8 \uD3F4\uB354",
      "\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uB9AC\uD3EC\uD2B8 \uB178\uD2B8\uB97C \uB9CC\uB4E4 \uD3F4\uB354\uC785\uB2C8\uB2E4. \uBE44\uC6B0\uBA74 \uBCFC\uD2B8 \uB8E8\uD2B8\uC5D0 \uB9CC\uB4ED\uB2C8\uB2E4.",
      s.reportFolder,
      "\uC608: image",
      async (v) => {
        s.reportFolder = v;
        await this.plugin.persist();
      }
    );
    new import_obsidian2.Setting(containerEl).setName("\uBBF8\uC0AC\uC6A9 \uCCA8\uBD80 \uD30C\uC77C \uC815\uB9AC").setHeading();
    new import_obsidian2.Setting(containerEl).setName("\uCCA8\uBD80 \uD30C\uC77C\uB3C4 \uBD84\uC11D\uC5D0 \uD3EC\uD568").setDesc(
      "\uBBF8\uC0AC\uC6A9 \uB9AC\uD3EC\uD2B8\xB7\uC815\uB9AC\uC5D0\uC11C \uC774\uBBF8\uC9C0 \uC678 \uCCA8\uBD80 \uD30C\uC77C(PDF\xB7\uC624\uB514\uC624 \uB4F1)\uB3C4 \uD568\uAED8 \uBD84\uC11D\uD569\uB2C8\uB2E4. \uC5B4\uB5A4 \uB178\uD2B8\uB3C4 \uB9C1\uD06C\xB7\uC784\uBCA0\uB4DC\uD558\uC9C0 \uC54A\uB294 \uD30C\uC77C\uB9CC \uD6C4\uBCF4\uC5D0 \uC624\uB974\uBA70, \uCE94\uBC84\uC2A4\uC5D0\uC11C \uC4F0\uB294 \uD30C\uC77C\uC740 \uBCF4\uD638\uB429\uB2C8\uB2E4. \uC815\uB9AC\uB294 \uD56D\uC0C1 \uBCFC\uD2B8 .trash/ \uC774\uB3D9(\uBCF5\uAD6C \uAC00\uB2A5)\uBFD0\uC785\uB2C8\uB2E4."
    ).addToggle(
      (toggle) => toggle.setValue(s.includeAttachments).onChange(async (value) => {
        s.includeAttachments = value;
        await this.plugin.persist();
        this.display();
      })
    );
    if (s.includeAttachments) {
      new import_obsidian2.Setting(containerEl).setName("\uCCA8\uBD80\uB85C \uAC04\uC8FC\uD560 \uD655\uC7A5\uC790").setDesc("\uC27C\uD45C\uB85C \uAD6C\uBD84\uD569\uB2C8\uB2E4. \uC5EC\uAE30 \uB098\uC5F4\uB41C \uD655\uC7A5\uC790\uB9CC \uBD84\uC11D \uB300\uC0C1\uC774 \uB429\uB2C8\uB2E4 \u2014 \uB178\uD2B8(md)\xB7\uCE94\uBC84\uC2A4\xB7\uC124\uC815 \uD30C\uC77C \uB4F1\uC740 \uBAA9\uB85D\uC5D0 \uB123\uC9C0 \uB9C8\uC138\uC694.").addTextArea(
        (text) => text.setPlaceholder(DEFAULT_SETTINGS.attachmentExtensions.join(", ")).setValue(s.attachmentExtensions.join(", ")).onChange(async (value) => {
          s.attachmentExtensions = value.split(",").map((x) => x.trim().toLowerCase().replace(/^\./, "")).filter((x) => x.length > 0 && x !== "md" && x !== "canvas");
          await this.plugin.persist();
        })
      );
    }
    if (import_obsidian2.Platform.isDesktopApp) {
      new import_obsidian2.Setting(containerEl).setName("Eagle \uC5F0\uB3D9 (\uB370\uC2A4\uD06C\uD1B1 \uC804\uC6A9)").setHeading();
      new import_obsidian2.Setting(containerEl).setName("Eagle \uC5F0\uB3D9 \uC0AC\uC6A9").setDesc("Eagle \uC571\uC774 \uC2E4\uD589 \uC911\uC77C \uB54C \uAC80\uC0C9\xB7\uB4F1\uB85D \uAE30\uB2A5\uC744 \uC0AC\uC6A9\uD569\uB2C8\uB2E4. Eagle\uC774 \uC5C6\uC73C\uBA74 \uC870\uC6A9\uD788 \uBE44\uD65C\uC131\uD654\uB429\uB2C8\uB2E4.").addToggle(
        (toggle) => toggle.setValue(s.eagle.enabled).onChange(async (value) => {
          s.eagle.enabled = value;
          await this.plugin.persist();
          this.display();
        })
      );
      if (s.eagle.enabled) {
        new import_obsidian2.Setting(containerEl).setName("Eagle API \uC8FC\uC18C").setDesc("Eagle \uB85C\uCEEC API \uC8FC\uC18C\uC785\uB2C8\uB2E4. \uAE30\uBCF8\uAC12\uC744 \uBC14\uAFC0 \uC77C\uC740 \uAC70\uC758 \uC5C6\uC2B5\uB2C8\uB2E4.").addText(
          (text) => text.setPlaceholder(DEFAULT_SETTINGS.eagle.apiUrl).setValue(s.eagle.apiUrl).onChange(async (value) => {
            s.eagle.apiUrl = value.trim() || DEFAULT_SETTINGS.eagle.apiUrl;
            await this.plugin.persist();
          })
        );
        new import_obsidian2.Setting(containerEl).setName("\uC5C5\uB85C\uB4DC \uC2DC Eagle\uC5D0\uB3C4 \uB4F1\uB85D").setDesc("\uC774\uBBF8\uC9C0\uB97C R2\uC5D0 \uC5C5\uB85C\uB4DC\uD560 \uB54C \uB85C\uCEEC \uBC31\uC5C5 \uD30C\uC77C\uC744 Eagle \uB77C\uC774\uBE0C\uB7EC\uB9AC\uC5D0\uB3C4 \uCD94\uAC00\uD569\uB2C8\uB2E4 (\uB85C\uCEEC \uBC31\uC5C5\uC774 \uCF1C\uC838 \uC788\uC5B4\uC57C \uD568).").addToggle(
          (toggle) => toggle.setValue(s.eagle.registerOnUpload).onChange(async (value) => {
            s.eagle.registerOnUpload = value;
            await this.plugin.persist();
          })
        );
        new import_obsidian2.Setting(containerEl).setName("Eagle \uD3F4\uB354 ID").setDesc("\uB4F1\uB85D\uD560 Eagle \uD3F4\uB354 ID (\uC120\uD0DD). \uBE44\uC6B0\uBA74 \uB77C\uC774\uBE0C\uB7EC\uB9AC \uB8E8\uD2B8(\uBBF8\uBD84\uB958)\uC5D0 \uCD94\uAC00\uB429\uB2C8\uB2E4.").addText(
          (text) => text.setValue(s.eagle.folderId).onChange(async (value) => {
            s.eagle.folderId = value.trim();
            await this.plugin.persist();
          })
        );
      }
    }
  }
  // ─── 이미지 이름 규칙 ──────────────────────────────────────────
  displayNaming(containerEl) {
    const s = this.plugin.settings;
    const n = s.naming;
    new import_obsidian2.Setting(containerEl).setName("\uC774\uBBF8\uC9C0 \uC774\uB984 \uADDC\uCE59 (Paste image rename \uD1B5\uD569)").setHeading();
    containerEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "\uBD99\uC5EC\uB123\uAC70\uB098 \uB4DC\uB86D\uD55C \uC774\uBBF8\uC9C0\uB97C \uC774 \uADDC\uCE59\uC73C\uB85C \uC800\uC7A5\uD569\uB2C8\uB2E4. \uC774\uB984\uC740 \uC774\uBBF8\uC9C0\uB97C \uB123\uC740 \uADF8 \uB178\uD2B8\uB97C \uAE30\uC900\uC73C\uB85C \uC815\uD558\uACE0, \uB2E4\uB978 \uD504\uB85C\uADF8\uB7A8\uC774 \uB9CC\uB4E0 \uD30C\uC77C\xB7\uB3D9\uAE30\uD654\uB85C \uB4E4\uC5B4\uC628 \uD30C\uC77C\xB7\uC5EC\uB7EC \uB178\uD2B8\uAC00 \uAC19\uC774 \uC4F0\uB294 \uD30C\uC77C\uC740 \uBC14\uAFB8\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."
    });
    const exampleEl = containerEl.createDiv({ cls: "a4p-image-naming-example" });
    const refreshExample = () => {
      const ex = describeRule(this.plugin.uploader.namingRules());
      exampleEl.empty();
      exampleEl.createDiv({ text: `\uC608\uC2DC \u2014 '\uC124\uAD50 \uB178\uD2B8'\uC5D0 \uBD99\uC5EC\uB123\uAE30: ${ex.paste.join(", ")}` });
      exampleEl.createDiv({ text: `'\uC0AC\uC9C4.jpg' \uB4DC\uB86D: ${ex.drop}` });
      if (ex.protectedName)
        exampleEl.createDiv({ text: `\uBCF4\uD638 \uC774\uB984 \uC608: ${ex.protectedName} (\uC774\uB984\xB7\uD615\uC2DD \uADF8\uB300\uB85C, \uBCFC\uD2B8\uC5D0\uB9CC \uC800\uC7A5)` });
      exampleEl.createDiv({
        cls: "a4p-image-settings-status-line",
        text: "\uD655\uC7A5\uC790\uB294 \uC2E4\uC81C \uC800\uC7A5 \uD615\uC2DD\uC744 \uB530\uB985\uB2C8\uB2E4(\uC555\uCD95\uD558\uBA74 webp). \uAC19\uC740 \uC774\uB984\uC774 \uC788\uC73C\uBA74 \uBC88\uD638\uB97C \uC774\uC5B4 \uAC11\uB2C8\uB2E4."
      });
    };
    new import_obsidian2.Setting(containerEl).setName("\uBD99\uC5EC\uB123\uAE30 \uC774\uB984 \uBC29\uC2DD").setDesc("\uB178\uD2B8 \uC81C\uBAA9: \uD15C\uD50C\uB9BF\uACFC \uBC88\uD638\uB85C \uC9D3\uC2B5\uB2C8\uB2E4. \uD0C0\uC784\uC2A4\uD0EC\uD504: img-\uB0A0\uC9DC-\uC2DC\uAC04 \uD615\uC2DD.").addDropdown((drop) => {
      drop.addOption("note", "\uB178\uD2B8 \uC81C\uBAA9 + \uBC88\uD638");
      drop.addOption("timestamp", "\uD0C0\uC784\uC2A4\uD0EC\uD504");
      drop.setValue(s.namingScheme).onChange(async (value) => {
        s.namingScheme = value;
        await this.plugin.persist();
        refreshExample();
      });
    });
    let templateMsg = null;
    const templateSetting = new import_obsidian2.Setting(containerEl).setName("\uC774\uB984 \uD15C\uD50C\uB9BF").setDesc("{{fileName}}\uC740 \uB178\uD2B8 \uC81C\uBAA9\uC73C\uB85C \uBC14\uB01D\uB2C8\uB2E4. \uC608: {{fileName}} \uADF8\uB9BC. \uC9C0\uAE08\uC740 {{fileName}}\uB9CC \uC9C0\uC6D0\uD569\uB2C8\uB2E4.").addText(
      (text) => text.setPlaceholder(DEFAULT_NAMING_RULES.template).setValue(n.template).onChange(async (value) => {
        const check = validateTemplate(value);
        templateMsg == null ? void 0 : templateMsg.setText(check.ok ? "" : `\uC800\uC7A5\uD558\uC9C0 \uC54A\uC74C \u2014 ${check.error}`);
        if (!check.ok)
          return;
        n.template = value.trim();
        await this.plugin.persist();
        refreshExample();
      })
    );
    templateMsg = templateSetting.descEl.createDiv({ cls: "a4p-image-settings-warning" });
    new import_obsidian2.Setting(containerEl).setName("\uBC88\uD638 \uAD6C\uBD84\uC790").setDesc("\uC774\uB984\uACFC \uBC88\uD638 \uC0AC\uC774 \uAE00\uC790\uC785\uB2C8\uB2E4. A4P \uAE30\uBCF8\uC740 _ (\uB178\uD2B8_1), Paste image rename \uBC29\uC2DD\uC740 - (\uB178\uD2B8-1).").addText((text) => {
      text.inputEl.maxLength = 3;
      text.setPlaceholder("_").setValue(n.delimiter).onChange(async (value) => {
        n.delimiter = cleanDelimiter(value);
        await this.plugin.persist();
        refreshExample();
      });
    });
    new import_obsidian2.Setting(containerEl).setName("\uBC88\uD638 \uC704\uCE58").addDropdown((drop) => {
      drop.addOption("end", "\uC774\uB984 \uB4A4 (\uB178\uD2B8_1)");
      drop.addOption("start", "\uC774\uB984 \uC55E (1_\uB178\uD2B8)");
      drop.setValue(n.numberAtStart ? "start" : "end").onChange(async (value) => {
        n.numberAtStart = value === "start";
        await this.plugin.persist();
        refreshExample();
      });
    });
    new import_obsidian2.Setting(containerEl).setName("\uCCAB \uC774\uBBF8\uC9C0\uC5D0\uB3C4 \uBC88\uD638").setDesc("\uB044\uBA74 \uCCAB \uC774\uBBF8\uC9C0\uB294 \uBC88\uD638 \uC5C6\uC774(\uB178\uD2B8.webp), \uB450 \uBC88\uC9F8\uBD80\uD130 \uBC88\uD638\uB97C \uBD99\uC785\uB2C8\uB2E4.").addToggle(
      (t) => t.setValue(n.numberFirst).onChange(async (v) => {
        n.numberFirst = v;
        await this.plugin.persist();
        refreshExample();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("\uB4DC\uB86D\uD55C \uD30C\uC77C \uC774\uB984").setDesc("\uD30C\uC77C\uC744 \uB04C\uC5B4\uB2E4 \uB193\uC744 \uB54C\uC758 \uC774\uB984\uC785\uB2C8\uB2E4. \uC9C0\uAE08\uAE4C\uC9C0 \uBC29\uC2DD\uC740 '\uC6D0\uBCF8 \uC774\uB984 + \uC784\uC758 4\uC790'\uC600\uC2B5\uB2C8\uB2E4.").addDropdown((drop) => {
      drop.addOption("keep-suffix", "\uC6D0\uBCF8 \uC774\uB984 + \uC784\uC758 4\uC790 (\uC9C0\uAE08\uAE4C\uC9C0 \uBC29\uC2DD)");
      drop.addOption("keep", "\uC6D0\uBCF8 \uC774\uB984 \uADF8\uB300\uB85C (\uAC19\uC740 \uC774\uB984\uC774 \uC788\uC73C\uBA74 \uBC88\uD638)");
      drop.addOption("note", "\uBD99\uC5EC\uB123\uAE30\uC640 \uAC19\uC740 \uADDC\uCE59");
      drop.setValue(n.dropRule).onChange(async (value) => {
        n.dropRule = value;
        await this.plugin.persist();
        refreshExample();
      });
    });
    exampleEl.remove();
    containerEl.appendChild(exampleEl);
    refreshExample();
    new import_obsidian2.Setting(containerEl).setName("\uBCF4\uD638 \uC774\uB984").setDesc(
      "\uD55C \uC904\uC5D0 \uD558\uB098\uC529, \uC774 \uAE00\uC790\uB85C \uC2DC\uC791\uD558\uB294 \uC774\uBBF8\uC9C0\uB294 \uC774\uB984\uACFC \uC6D0\uBCF8 \uD615\uC2DD\uC744 \uBC14\uAFB8\uC9C0 \uC54A\uACE0 \uBD99\uC5EC\uB123\uC5B4\uB3C4 \uBCFC\uD2B8\uC5D0\uB9CC \uC800\uC7A5\uD569\uB2C8\uB2E4(\uACF5\uAC1C\uB294 '\uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D'\uC73C\uB85C). \uB05D\uC758 \uACF5\uBC31\uB3C4 \uAE00\uC790\uB85C \uBD05\uB2C8\uB2E4. \uC131\uACBD \uC5F0\uAD6C \uC9C0\uB3C4 \uC608: \uC131\uACBD\uC9C0\uB3C4 \xB7 \uC131\uACBD\uC9C0\uB3C4_ \xB7 \uC131\uACBD\uACC4\uBCF4_ \xB7 \uC131\uACBD\uB3C4\uD45C_"
    ).addTextArea((text) => {
      text.inputEl.rows = 4;
      text.setPlaceholder("\uC131\uACBD\uC9C0\uB3C4_\n\uC131\uACBD\uACC4\uBCF4_").setValue(n.protectPrefixes.join("\n")).onChange(async (value) => {
        n.protectPrefixes = value.split(/\r?\n/).map((line) => line.replace(/^\s+/, "")).filter((line) => line.trim().length > 0);
        await this.plugin.persist();
        refreshExample();
      });
    });
    new import_obsidian2.Setting(containerEl).setName("\uBCF4\uD638 \uD3F4\uB354").setDesc("\uC774 \uD3F4\uB354 \uC548 \uC774\uBBF8\uC9C0(\uC774 \uD3F4\uB354\uB85C \uC800\uC7A5\uB418\uB294 \uC774\uBBF8\uC9C0 \uD3EC\uD568)\uB294 \uC774\uB984\uACFC \uD615\uC2DD\uC744 \uBC14\uAFB8\uC9C0 \uC54A\uACE0 \uD074\uB77C\uC6B0\uB4DC\uC5D0 \uC790\uB3D9\uC73C\uB85C \uC62C\uB9AC\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
    const folderList = containerEl.createDiv({ cls: "a4p-image-protect-folders" });
    const renderFolders = () => {
      folderList.empty();
      n.protectFolders.forEach((folder, i) => {
        let status = null;
        const row = new import_obsidian2.Setting(folderList).addText((text) => {
          text.setPlaceholder("\uC608: 700. Reference/790. \uC131\uACBD \uC790\uB8CC \uC5F0\uAD6C/\uC9C0\uB3C4").setValue(folder).onChange(async (value) => {
            n.protectFolders[i] = value.trim().replace(/^\/+|\/+$/g, "");
            await this.plugin.persist();
          });
          new FolderSuggest(this.app, text.inputEl);
        }).addButton(
          (b) => b.setButtonText("\uAC80\uC99D").onClick(() => {
            var _a;
            status == null ? void 0 : status.setText(describeFolder(this.app, (_a = n.protectFolders[i]) != null ? _a : "", s.imageExtensions).text);
          })
        ).addExtraButton(
          (b) => b.setIcon("trash").setTooltip("\uBAA9\uB85D\uC5D0\uC11C \uBE7C\uAE30 (\uD3F4\uB354\uB294 \uADF8\uB300\uB85C)").onClick(async () => {
            n.protectFolders.splice(i, 1);
            await this.plugin.persist();
            renderFolders();
          })
        );
        status = row.descEl.createDiv({ cls: "a4p-image-settings-status-line" });
      });
      new import_obsidian2.Setting(folderList).addButton(
        (b) => b.setButtonText("\uBCF4\uD638 \uD3F4\uB354 \uCD94\uAC00").onClick(async () => {
          n.protectFolders.push("");
          await this.plugin.persist();
          renderFolders();
        })
      );
    };
    renderFolders();
    new import_obsidian2.Setting(containerEl).setName("R2 \uC5C6\uC774\uB3C4 \uBD99\uC5EC\uB123\uAE30 \uCC98\uB9AC").setDesc(
      "R2\uB97C \uC124\uC815\uD558\uC9C0 \uC54A\uC558\uC744 \uB54C\uB3C4 \uC774\uBBF8\uC9C0\uB9CC \uC788\uB294 \uBD99\uC5EC\uB123\uAE30\xB7\uB4DC\uB86D\uC744 \uC774 \uD50C\uB7EC\uADF8\uC778\uC774 \uBC1B\uC544 \uC704 \uADDC\uCE59\uC73C\uB85C \uBCFC\uD2B8\uC5D0 \uC800\uC7A5\uD569\uB2C8\uB2E4(\uC5C5\uB85C\uB4DC \uC5C6\uC74C, \uC555\uCD95 \uC124\uC815 \uC801\uC6A9). \uB044\uBA74 \uC9C0\uAE08\uCC98\uB7FC \uC635\uC2DC\uB514\uC5B8 \uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30\uB85C \uB118\uAE41\uB2C8\uB2E4."
    ).addToggle(
      (t) => t.setValue(n.handleWithoutR2).onChange(async (v) => {
        n.handleWithoutR2 = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("\uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC (\uC2E4\uD5D8)").setDesc(
      "\uAE00\uC774 \uC11E\uC778 \uBD99\uC5EC\uB123\uAE30\uCC98\uB7FC \uC635\uC2DC\uB514\uC5B8 \uAE30\uBCF8 \uCC98\uB9AC\uB85C \uB4E4\uC5B4\uC628 \uC774\uBBF8\uC9C0\uB97C, \uADF8 \uBD99\uC5EC\uB123\uAE30\uAC00 \uB9CC\uB4E0 \uD30C\uC77C\uC784\uC774 \uD655\uC2E4\uD560 \uB54C\uB9CC \uC704 \uADDC\uCE59\uC73C\uB85C \uBC14\uAFC9\uB2C8\uB2E4 \u2014 \uAC19\uC740 \uB178\uD2B8\uC758 \uBD99\uC5EC\uB123\uAE30 \uC9C1\uD6C4 \uC0DD\uAE34 \uD30C\uC77C\uC774\uACE0, \uB0B4\uC6A9(SHA-256)\uC774 \uBD99\uC5EC\uB123\uC740 \uD30C\uC77C\uACFC \uAC19\uC73C\uBA70, \uADF8 \uB178\uD2B8\uC5D0 \uC0C8\uB85C \uC0DD\uAE34 \uB9C1\uD06C\uAC00 \uADF8 \uD30C\uC77C\uC744 \uAC00\uB9AC\uD0A4\uACE0, \uB2E4\uB978 \uB178\uD2B8\uAC00 \uC4F0\uC9C0 \uC54A\uC744 \uB54C. \uBAA8\uD638\uD558\uBA74 \uADF8\uB300\uB85C \uB461\uB2C8\uB2E4. \uB098\uBA38\uC9C0\uB294 '\uD604\uC7AC \uB178\uD2B8\uC758 \uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC' \uBA85\uB839\uC73C\uB85C \uBBF8\uB9AC \uBCF4\uACE0 \uBC14\uAFB8\uC138\uC694."
    ).addToggle(
      (t) => t.setValue(n.watchNative).onChange(async (v) => {
        n.watchNative = v;
        await this.plugin.persist();
      })
    );
  }
  // ─── Paste image rename 전환 도우미 ──────────────────────────────────────────
  displayPirHelper(containerEl) {
    var _a, _b, _c, _d, _e;
    new import_obsidian2.Setting(containerEl).setName("Paste image rename \uC804\uD658 \uB3C4\uC6B0\uBBF8").setHeading();
    const box = containerEl.createDiv({ cls: "a4p-image-pir-helper" });
    const reg = pluginRegistry(this.app);
    const installed = !!((_a = reg.manifests) == null ? void 0 : _a[PIR_PLUGIN_ID]);
    const enabled = !!((_b = reg.enabledPlugins) == null ? void 0 : _b.has(PIR_PLUGIN_ID));
    if (!installed) {
      box.createEl("p", {
        cls: "a4p-image-settings-status-line",
        text: "Paste image rename\uC774 \uC124\uCE58\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. A4P Image\uB9CC\uC73C\uB85C \uC774\uB984\uC744 \uAD00\uB9AC\uD569\uB2C8\uB2E4."
      });
      return;
    }
    box.createEl("p", {
      text: `Paste image rename ${(_e = (_d = (_c = reg.manifests) == null ? void 0 : _c[PIR_PLUGIN_ID]) == null ? void 0 : _d.version) != null ? _e : ""} \u2014 ${enabled ? "\uCF1C\uC838 \uC788\uC74C" : "\uAEBC\uC838 \uC788\uC74C"}`
    });
    const detail = box.createDiv();
    detail.setText("\uADF8 \uD50C\uB7EC\uADF8\uC778\uC758 \uC124\uC815\uC744 \uC77D\uB294 \uC911\u2026");
    const path = (0, import_obsidian2.normalizePath)(`${this.app.vault.configDir}/plugins/${PIR_PLUGIN_ID}/data.json`);
    void (async () => {
      let pir = null;
      try {
        if (await this.app.vault.adapter.exists(path))
          pir = parsePirSettings(await this.app.vault.adapter.read(path));
      } catch (e) {
        pir = null;
      }
      detail.empty();
      if (!pir) {
        detail.createEl("p", { cls: "a4p-image-settings-status-line", text: "\uADF8 \uD50C\uB7EC\uADF8\uC778\uC758 \uC124\uC815 \uD30C\uC77C\uC744 \uC77D\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4(\uAE30\uBCF8\uAC12 \uC0AC\uC6A9 \uC911\uC77C \uC218 \uC788\uC74C)." });
        return;
      }
      const a4p = describeRule(this.plugin.uploader.namingRules());
      const table = detail.createDiv({ cls: "a4p-image-pir-compare" });
      table.createDiv({ text: `Paste image rename: ${pirExamples(pir, "\uC124\uAD50 \uB178\uD2B8").join(", ")}` });
      table.createDiv({ text: `A4P Image (\uC9C0\uAE08 \uC124\uC815): ${a4p.paste.join(", ")}` });
      for (const note of pirRiskNotes(pir, enabled))
        detail.createEl("p", { cls: "a4p-image-settings-warning", text: `\u26A0\uFE0F ${note}` });
      if (enabled) {
        detail.createEl("p", {
          cls: "a4p-image-settings-status-line",
          text: "\uB450 \uD50C\uB7EC\uADF8\uC778\uC744 \uD568\uAED8 \uCF1C \uB450\uC9C0 \uB9C8\uC138\uC694. A4P Image \uB2E8\uB3C5 \uB3D9\uC791\uC744 \uD655\uC778\uD55C \uB4A4 \uC124\uC815 \u2192 \uCEE4\uBBA4\uB2C8\uD2F0 \uD50C\uB7EC\uADF8\uC778\uC5D0\uC11C Paste image rename\uC744 \uC9C1\uC811 \uB044\uC138\uC694. A4P\uB294 \uB2E4\uB978 \uD50C\uB7EC\uADF8\uC778\uC758 \uC124\uC815\uC744 \uBC14\uAFB8\uAC70\uB098 \uB044\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."
        });
      }
      new import_obsidian2.Setting(detail).setName("\uADF8 \uADDC\uCE59 \uAC00\uC838\uC624\uAE30").setDesc("Paste image rename\uC758 \uD15C\uD50C\uB9BF\xB7\uAD6C\uBD84\uC790\xB7\uBC88\uD638 \uADDC\uCE59\uC744 A4P \uC124\uC815\uC73C\uB85C \uC62E\uAE41\uB2C8\uB2E4(\uADF8 \uD50C\uB7EC\uADF8\uC778 \uC124\uC815\uC740 \uADF8\uB300\uB85C). \uBC14\uB00C\uB294 \uC810\uC744 \uBA3C\uC800 \uBCF4\uC5EC \uC90D\uB2C8\uB2E4.").addButton(
        (b) => b.setButtonText("\uBBF8\uB9AC \uBCF4\uAE30").onClick(() => {
          new PirImportModal(this.app, this.plugin, pir, () => this.display()).open();
        })
      );
    })();
  }
};
var PirImportModal = class extends import_obsidian2.Modal {
  constructor(app, plugin, pir, onDone) {
    super(app);
    this.plugin = plugin;
    this.pir = pir;
    this.onDone = onDone;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    const { patch, unsupported } = importPirRules(this.pir);
    const s = this.plugin.settings;
    contentEl.createEl("h3", { text: "Paste image rename \uADDC\uCE59 \uAC00\uC838\uC624\uAE30" });
    const before = describeRule(this.plugin.uploader.namingRules());
    const after = describeRule({ ...this.plugin.uploader.namingRules(), ...patch, scheme: "note" });
    const list = contentEl.createEl("ul");
    list.createEl("li", { text: `\uBD99\uC5EC\uB123\uAE30 \uC774\uB984: ${before.paste.join(", ")} \u2192 ${after.paste.join(", ")}` });
    if (s.namingScheme !== "note")
      list.createEl("li", { text: "\uBD99\uC5EC\uB123\uAE30 \uC774\uB984 \uBC29\uC2DD: \uD0C0\uC784\uC2A4\uD0EC\uD504 \u2192 \uB178\uD2B8 \uC81C\uBAA9 + \uBC88\uD638" });
    list.createEl("li", { text: `\uD15C\uD50C\uB9BF ${s.naming.template} \u2192 ${patch.template}` });
    list.createEl("li", { text: `\uAD6C\uBD84\uC790 "${s.naming.delimiter}" \u2192 "${patch.delimiter}"` });
    list.createEl("li", { text: `\uBC88\uD638 \uC704\uCE58 ${patch.numberAtStart ? "\uC774\uB984 \uC55E" : "\uC774\uB984 \uB4A4"}, \uCCAB \uC774\uBBF8\uC9C0 \uBC88\uD638 ${patch.numberFirst ? "\uBD99\uC784" : "\uC548 \uBD99\uC784"}` });
    for (const u of unsupported)
      contentEl.createEl("p", { cls: "a4p-image-settings-warning", text: `\u26A0\uFE0F ${u}` });
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "\uC774\uBBF8 \uC800\uC7A5\uB41C \uC774\uBBF8\uC9C0 \uC774\uB984\uC740 \uBC14\uB00C\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uC55E\uC73C\uB85C \uBD99\uC5EC\uB123\uB294 \uC774\uBBF8\uC9C0\uC5D0\uB9CC \uC801\uC6A9\uB429\uB2C8\uB2E4."
    });
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    buttons.createEl("button", { text: "\uCDE8\uC18C" }).addEventListener("click", () => this.close());
    const ok = buttons.createEl("button", { text: "\uAC00\uC838\uC624\uAE30", cls: "mod-cta" });
    ok.addEventListener("click", async () => {
      Object.assign(s.naming, patch);
      s.namingScheme = "note";
      await this.plugin.persist();
      new import_obsidian2.Notice("Paste image rename \uADDC\uCE59\uC744 A4P \uC124\uC815\uC73C\uB85C \uC62E\uACBC\uC2B5\uB2C8\uB2E4.");
      this.close();
      this.onDone();
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/manifest.ts
var SAVE_DEBOUNCE_MS = 500;
function errorText(e) {
  return e instanceof Error ? e.message : String(e);
}
function addTo(index, key, id) {
  let set = index.get(key);
  if (!set) {
    set = /* @__PURE__ */ new Set();
    index.set(key, set);
  }
  set.add(id);
}
function removeFrom(index, key, id) {
  const set = index.get(key);
  if (!set)
    return;
  set.delete(id);
  if (set.size === 0)
    index.delete(key);
}
function contentIdOf(entry) {
  var _a;
  return (_a = entry.storedHash) != null ? _a : entry.hash;
}
var ManifestStore = class {
  constructor(io) {
    this.io = io;
    this.data = { version: 1, entries: {} };
    this.hashIndex = /* @__PURE__ */ new Map();
    this.storedHashIndex = /* @__PURE__ */ new Map();
    this.r2KeyIndex = /* @__PURE__ */ new Map();
    this.localPathIndex = /* @__PURE__ */ new Map();
    this.saveTimer = null;
    this.dirty = false;
    this.writeChain = Promise.resolve(true);
    this.writesBlocked = false;
    this.loadState = { kind: "missing" };
  }
  async load() {
    let raw;
    try {
      raw = await this.io.read();
    } catch (e) {
      this.writesBlocked = true;
      this.loadState = { kind: "read-only", error: errorText(e) };
      this.rebuildIndexes();
      return this.loadState;
    }
    if (raw === null) {
      this.loadState = { kind: "missing" };
      this.rebuildIndexes();
      return this.loadState;
    }
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.entries || typeof parsed.entries !== "object") {
        throw new Error("entries \uD56D\uBAA9\uC774 \uC5C6\uC2B5\uB2C8\uB2E4");
      }
      const entries = {};
      for (const [key, value] of Object.entries(parsed.entries)) {
        if (!value || typeof value !== "object")
          continue;
        entries[key] = { ...value, id: typeof value.id === "string" && value.id ? value.id : key };
      }
      this.data = { version: 1, entries };
      this.loadState = { kind: "ok" };
    } catch (e) {
      try {
        if (!this.io.backup)
          throw new Error("\uBCF4\uAD00 \uAE30\uB2A5\uC774 \uC5C6\uC2B5\uB2C8\uB2E4");
        const backupPath = await this.io.backup(raw);
        this.data = { version: 1, entries: {} };
        this.loadState = { kind: "recovered", backupPath, error: errorText(e) };
      } catch (be) {
        this.writesBlocked = true;
        this.loadState = { kind: "read-only", error: `${errorText(e)} (\uC6D0\uBB38 \uBCF4\uAD00 \uC2E4\uD328: ${errorText(be)})` };
      }
    }
    this.rebuildIndexes();
    return this.loadState;
  }
  /** 이번 세션에 index.json을 쓸 수 있는가 */
  get writable() {
    return !this.writesBlocked;
  }
  rebuildIndexes() {
    this.hashIndex.clear();
    this.storedHashIndex.clear();
    this.r2KeyIndex.clear();
    this.localPathIndex.clear();
    for (const entry of Object.values(this.data.entries))
      this.indexEntry(entry);
  }
  indexEntry(entry) {
    if (entry.hash)
      addTo(this.hashIndex, entry.hash, entry.id);
    if (entry.storedHash)
      addTo(this.storedHashIndex, entry.storedHash, entry.id);
    if (entry.r2Key)
      addTo(this.r2KeyIndex, entry.r2Key, entry.id);
    if (entry.localPath)
      this.localPathIndex.set(entry.localPath, entry.id);
  }
  unindexEntry(entry) {
    if (entry.hash)
      removeFrom(this.hashIndex, entry.hash, entry.id);
    if (entry.storedHash)
      removeFrom(this.storedHashIndex, entry.storedHash, entry.id);
    if (entry.r2Key)
      removeFrom(this.r2KeyIndex, entry.r2Key, entry.id);
    if (entry.localPath && this.localPathIndex.get(entry.localPath) === entry.id) {
      this.localPathIndex.delete(entry.localPath);
    }
  }
  all() {
    return Object.values(this.data.entries);
  }
  get(id) {
    var _a;
    return (_a = this.data.entries[id]) != null ? _a : null;
  }
  has(id) {
    return id in this.data.entries;
  }
  /** 겹치지 않는 새 항목 ID — 읽기 쉬운 앞부분 + 암호 난수 10자 */
  newEntryId(stem2) {
    const head = stem2.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 40) || "img";
    for (; ; ) {
      const id = `${head}-${secureRandomId(10)}`;
      if (!this.has(id))
        return id;
    }
  }
  pickBest(ids) {
    var _a;
    if (!ids || ids.size === 0)
      return null;
    const list = [...ids].map((id) => this.data.entries[id]).filter((e) => !!e);
    const rank = (e) => (e.status === "uploaded" ? 2 : 0) + (this.isCollided(e) ? 0 : 1);
    list.sort((a, b) => rank(b) - rank(a) || b.createdAt - a.createdAt);
    return (_a = list[0]) != null ? _a : null;
  }
  /** 입력 해시로 조회 — 같은 해시의 항목이 여럿이면 업로드됨·충돌 없음·최신 순으로 대표를 고른다 */
  byHash(hash) {
    return this.pickBest(this.hashIndex.get(hash));
  }
  /** 같은 입력 해시의 항목 전부 */
  entriesByHash(hash) {
    var _a;
    return [...(_a = this.hashIndex.get(hash)) != null ? _a : []].map((id) => this.data.entries[id]).filter((e) => !!e);
  }
  /** 실제 저장 바이트 해시로 조회 (0.3.0+ 항목만 기록돼 있음) */
  byStoredHash(hash) {
    return this.pickBest(this.storedHashIndex.get(hash));
  }
  /** 같은 R2 키를 쓰는 항목 전부 */
  byR2Key(key) {
    var _a;
    return [...(_a = this.r2KeyIndex.get(key)) != null ? _a : []].map((id) => this.data.entries[id]).filter((e) => !!e);
  }
  /**
   * 같은 R2 키를 다른 내용의 항목이 같이 쓰는가 — 0.2.x에서 다른 플러그인과 이중 처리로 생긴 덮어쓰기 흔적.
   * 이런 항목의 URL은 다른 그림을 보여 줄 수 있으므로 자동 재사용하지 않는다 (복구는 별도 승인).
   */
  isCollided(entry) {
    return this.byR2Key(entry.r2Key).some((o) => o.id !== entry.id && contentIdOf(o) !== contentIdOf(entry));
  }
  byLocalPath(path) {
    var _a;
    const id = this.localPathIndex.get(path);
    return id ? (_a = this.data.entries[id]) != null ? _a : null : null;
  }
  byUrl(url) {
    for (const entry of Object.values(this.data.entries)) {
      if (entry.url === url)
        return entry;
    }
    return null;
  }
  /** 새 항목 추가 — 같은 ID가 이미 있으면 거부한다 (기존 항목을 덮어쓰지 않는다) */
  add(entry) {
    if (this.has(entry.id))
      throw new Error(`\uB9E4\uB2C8\uD398\uC2A4\uD2B8 \uD56D\uBAA9 ID\uAC00 \uACB9\uCE69\uB2C8\uB2E4: ${entry.id}`);
    this.data.entries[entry.id] = entry;
    this.indexEntry(entry);
    this.scheduleSave();
  }
  update(id, patch) {
    const entry = this.data.entries[id];
    if (!entry)
      return;
    this.unindexEntry(entry);
    Object.assign(entry, patch);
    entry.id = id;
    this.indexEntry(entry);
    this.scheduleSave();
  }
  /** 엔트리 완전 제거 — 삭제 흐름(R2 삭제 + 로컬 휴지통 이동) 완료 후, 또는 업로드한 적 없고 파일도 없는 실패 기록에만 */
  remove(id) {
    const entry = this.data.entries[id];
    if (!entry)
      return;
    this.unindexEntry(entry);
    delete this.data.entries[id];
    this.scheduleSave();
  }
  // ─── 미완료 링크 작업 ──────────────────────────────────────────
  /** 작업 추가 — 같은 노트·같은 종류의 작업은 새 승인으로 바꾼다 (다른 노트의 작업과 합치지 않는다) */
  addPendingLinks(id, jobs) {
    var _a;
    const entry = this.data.entries[id];
    if (!entry || jobs.length === 0)
      return;
    const keep = ((_a = entry.pendingLinks) != null ? _a : []).filter(
      (old) => !jobs.some((j) => j.notePath === old.notePath && j.kind === old.kind)
    );
    this.update(id, { pendingLinks: [...keep, ...jobs] });
  }
  /** 실행했거나 버린 작업 지우기 */
  removePendingLinks(id, predicate) {
    const entry = this.data.entries[id];
    if (!(entry == null ? void 0 : entry.pendingLinks))
      return;
    const rest = entry.pendingLinks.filter((j) => !predicate(j));
    this.update(id, { pendingLinks: rest.length > 0 ? rest : void 0 });
  }
  // ─── 볼트 이벤트 ──────────────────────────────────────────
  /**
   * vault rename 이벤트 → 로컬 백업 경로 추적 (paste-image-rename 등 외부 rename 방어).
   * 노트(.md) 이름이 바뀌면 최초 삽입 노트·미완료 링크 작업의 노트 경로도 따라 바꾼다.
   */
  handleRename(oldPath, newPath) {
    const entry = this.byLocalPath(oldPath);
    if (entry)
      this.update(entry.id, { localPath: newPath });
    if (/\.md$/i.test(oldPath))
      this.renameNoteReferences(oldPath, newPath);
  }
  renameNoteReferences(oldPath, newPath) {
    var _a;
    for (const e of Object.values(this.data.entries)) {
      const patch = {};
      if (e.sourceNote === oldPath)
        patch.sourceNote = newPath;
      if ((_a = e.pendingLinks) == null ? void 0 : _a.some((j) => j.notePath === oldPath)) {
        patch.pendingLinks = e.pendingLinks.map((j) => j.notePath === oldPath ? { ...j, notePath: newPath } : j);
      }
      if (Object.keys(patch).length > 0)
        this.update(e.id, patch);
    }
  }
  /**
   * vault delete 이벤트 → 로컬 백업 소실 표기 (entry 자체는 보존 — 클라우드에 남아 있음).
   * 노트가 지워지면 그 노트를 대상으로 한 미완료 링크 작업을 버린다 — 같은 경로로 새로 만든 노트가 권한을 물려받지 않게.
   */
  handleDelete(path) {
    var _a;
    const entry = this.byLocalPath(path);
    if (entry)
      this.update(entry.id, { localPath: null });
    if (/\.md$/i.test(path)) {
      for (const e of Object.values(this.data.entries)) {
        if ((_a = e.pendingLinks) == null ? void 0 : _a.some((j) => j.notePath === path)) {
          this.removePendingLinks(e.id, (j) => j.notePath === path);
        }
      }
    }
  }
  // ─── 저장 ──────────────────────────────────────────
  scheduleSave() {
    this.dirty = true;
    if (this.saveTimer)
      clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      void this.flush();
    }, SAVE_DEBOUNCE_MS);
  }
  /** 지금까지의 변경을 순서대로 저장한다. 저장했거나 바뀐 게 없으면 true, 실패·저장 금지면 false */
  flush() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeChain = this.writeChain.then(
      () => this.writeNow(),
      () => this.writeNow()
    );
    return this.writeChain;
  }
  async writeNow() {
    if (this.writesBlocked)
      return false;
    if (!this.dirty)
      return true;
    this.dirty = false;
    const snapshot = JSON.stringify(this.data, null, 2);
    try {
      await this.io.write(snapshot);
      return true;
    } catch (e) {
      this.dirty = true;
      return false;
    }
  }
};

// src/r2/client.ts
var import_obsidian3 = require("obsidian");
var R2KeyExistsError = class extends Error {
  constructor(key) {
    super(`R2\uC5D0 \uAC19\uC740 \uD0A4\uC758 \uAC1D\uCCB4\uAC00 \uC774\uBBF8 \uC788\uC2B5\uB2C8\uB2E4: ${key}`);
    this.name = "R2KeyExistsError";
  }
};
var R2Client = class {
  constructor(getConfig) {
    this.getConfig = getConfig;
  }
  /** 누락된 필수 설정 필드명 목록 — 비어 있으면 사용 가능 */
  missingFields() {
    const c = this.getConfig();
    const missing = [];
    if (!c.accountId.trim())
      missing.push("Account ID");
    if (!c.accessKeyId.trim())
      missing.push("Access Key ID");
    if (!c.secretAccessKey.trim())
      missing.push("Secret Access Key");
    if (!c.bucket.trim())
      missing.push("\uBC84\uD0B7 \uC774\uB984");
    if (!c.publicBaseUrl.trim())
      missing.push("\uACF5\uAC1C base URL");
    return missing;
  }
  isConfigured() {
    return this.missingFields().length === 0;
  }
  publicUrl(key) {
    return publicUrlFor(this.getConfig().publicBaseUrl, key);
  }
  host() {
    return `${this.getConfig().accountId.trim()}.r2.cloudflarestorage.com`;
  }
  async signedRequest(method, key, body, contentType, extra = {}) {
    var _a;
    const c = this.getConfig();
    const host = this.host();
    const path = `/${c.bucket.trim()}/${key}`;
    const payloadHash = body ? await sha256Hex(body) : await sha256Hex("");
    const extraHeaders = { ...extra };
    if (contentType)
      extraHeaders["content-type"] = contentType;
    const signed = await signRequest({
      method,
      host,
      path,
      headers: { ...extraHeaders, host },
      payloadHash,
      accessKeyId: c.accessKeyId.trim(),
      secretAccessKey: c.secretAccessKey.trim(),
      region: "auto",
      service: "s3",
      date: /* @__PURE__ */ new Date()
    });
    const { host: _h, ...sendHeaders } = signed.headers;
    const url = `https://${host}${awsUriEncode(path, false)}`;
    const res = await (0, import_obsidian3.requestUrl)({
      url,
      method,
      headers: sendHeaders,
      body,
      throw: false
    });
    return { status: res.status, text: res.status >= 300 ? (_a = res.text) != null ? _a : "" : "" };
  }
  async putObject(key, body, contentType, opts = {}) {
    const extra = opts.ifNoneMatch ? { "if-none-match": "*" } : {};
    const res = await this.signedRequest("PUT", key, body, contentType, extra);
    if (opts.ifNoneMatch && res.status === 412)
      throw new R2KeyExistsError(key);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`R2 \uC5C5\uB85C\uB4DC \uC2E4\uD328 (HTTP ${res.status})${summarizeS3Error(res.text)}`);
    }
  }
  /**
   * 공개 URL로 객체 바이트를 받는다 (인증 없음). 조건부 PUT이 412로 거절됐을 때
   * 이전 전송이 실제로 성공했는지(같은 바이트인지) 확인하는 데만 쓴다. 실패하면 null.
   */
  async fetchPublic(url) {
    try {
      const res = await (0, import_obsidian3.requestUrl)({ url, method: "GET", throw: false });
      if (res.status < 200 || res.status >= 300)
        return null;
      return res.arrayBuffer;
    } catch (e) {
      return null;
    }
  }
  async deleteObject(key) {
    const res = await this.signedRequest("DELETE", key);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`R2 \uC0AD\uC81C \uC2E4\uD328 (HTTP ${res.status})${summarizeS3Error(res.text)}`);
    }
  }
  /** 테스트 객체 PUT → DELETE 왕복으로 자격증명·버킷 검증 */
  async testConnection() {
    const missing = this.missingFields();
    if (missing.length > 0) {
      return { ok: false, message: `\uC124\uC815 \uB204\uB77D: ${missing.join(", ")}` };
    }
    const c = this.getConfig();
    const prefix = c.keyPrefix.replace(/^\/+|\/+$/g, "");
    const testKey = `${prefix ? prefix + "/" : ""}.a4p-connection-test`;
    try {
      const body = new TextEncoder().encode("a4p-image connection test").buffer;
      await this.putObject(testKey, body, "text/plain");
      await this.deleteObject(testKey);
      return { ok: true, message: "\uC5F0\uACB0 \uC131\uACF5 \u2014 \uC5C5\uB85C\uB4DC\xB7\uC0AD\uC81C \uAD8C\uD55C\uC774 \uD655\uC778\uB418\uC5C8\uC2B5\uB2C8\uB2E4." };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
  }
};
function summarizeS3Error(xml) {
  var _a, _b;
  if (!xml)
    return "";
  const code = (_a = xml.match(/<Code>([^<]+)<\/Code>/)) == null ? void 0 : _a[1];
  const msg = (_b = xml.match(/<Message>([^<]+)<\/Message>/)) == null ? void 0 : _b[1];
  if (!code && !msg)
    return "";
  return ` \u2014 ${[code, msg].filter(Boolean).join(": ")}`;
}

// src/uploader.ts
var import_obsidian6 = require("obsidian");

// src/compress.ts
var COMPRESSIBLE = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/bmp", "image/avif"]);
function isCompressible(mime) {
  return COMPRESSIBLE.has(mime.toLowerCase());
}
async function compressImage(buf, mime, opts) {
  if (!isCompressible(mime))
    return null;
  try {
    const blob = new Blob([buf], { type: mime });
    const bitmap = await createImageBitmap(blob);
    const scale = opts.maxWidth > 0 && bitmap.width > opts.maxWidth ? opts.maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx)
      return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const targetMime = opts.convertToWebp ? "image/webp" : mime === "image/png" ? "image/png" : "image/jpeg";
    const quality = targetMime === "image/png" ? void 0 : clampQuality(opts.quality);
    const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, targetMime, quality));
    if (!outBlob)
      return null;
    const outBuf = await outBlob.arrayBuffer();
    if (scale === 1 && outBuf.byteLength >= buf.byteLength)
      return null;
    return { buf: outBuf, mime: targetMime };
  } catch (e) {
    console.error("[a4p-image] \uC774\uBBF8\uC9C0 \uC555\uCD95 \uC2E4\uD328 \u2014 \uC6D0\uBCF8\uC744 \uC0AC\uC6A9\uD569\uB2C8\uB2E4", e);
    return null;
  }
}
function clampQuality(q) {
  if (!Number.isFinite(q))
    return 0.85;
  return Math.min(1, Math.max(0.5, q));
}

// src/embed-scan.ts
var import_obsidian4 = require("obsidian");

// src/convert.ts
function isSizeSpec(text) {
  return /^\d+(x\d+)?$/.test(text.trim());
}
function escapeAlt(text) {
  return text.replace(/([[\]])/g, "\\$1");
}
function markdownImageText(filename, url, alt, opts = {}) {
  const bar = opts.inTable ? "\\|" : "|";
  const stem2 = stemOf(filename);
  const parts = (alt != null ? alt : "").split(/\\?\|/).map((p) => p.trim()).filter((p) => p.length > 0);
  let altText;
  if (parts.length === 0) {
    altText = escapeAlt(stem2);
  } else if (parts.length === 1 && isSizeSpec(parts[0])) {
    altText = `${escapeAlt(stem2)}${bar}${parts[0]}`;
  } else {
    altText = parts.map(escapeAlt).join(bar);
  }
  const title = opts.title ? ` "${opts.title.replace(/"/g, '\\"')}"` : "";
  return `![${altText}](${url}${title})`;
}
function markdownImageTitle(original) {
  var _a, _b, _c;
  const m = original.match(/^!\[[^\]]*\]\((?:<[^>]*>|[^\s)]+)\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\(([^)]*)\))\s*\)$/);
  if (!m)
    return void 0;
  return (_c = (_b = (_a = m[1]) != null ? _a : m[2]) != null ? _b : m[3]) == null ? void 0 : _c.replace(/\\(["'])/g, "$1");
}
function fingerprint(text) {
  let h1 = 3735928559;
  let h2 = 1103547991;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  return `${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}-${text.length.toString(36)}`;
}
function applyPositionedReplacements(content, replacements) {
  const sorted = [...replacements].sort((a, b) => b.start - a.start);
  const skipped = [];
  let next = content;
  let count = 0;
  let lowestStart = Number.POSITIVE_INFINITY;
  for (const r of sorted) {
    const valid = r.start >= 0 && r.end > r.start && r.end <= next.length && r.end <= lowestStart && next.slice(r.start, r.end) === r.original;
    if (!valid || r.original === r.replacement) {
      if (r.original !== r.replacement)
        skipped.push(r);
      continue;
    }
    next = next.slice(0, r.start) + r.replacement + next.slice(r.end);
    lowestStart = r.start;
    count++;
  }
  return { content: next, count, skipped };
}
function formatBytes(bytes) {
  if (bytes < 1024)
    return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// src/embed-scan.ts
function locateEmbeds(app, note, cache) {
  var _a, _b;
  const embeds = (_a = cache == null ? void 0 : cache.embeds) != null ? _a : [];
  const tables = ((_b = cache == null ? void 0 : cache.sections) != null ? _b : []).filter((s) => s.type === "table");
  return embeds.map((e) => {
    const start = e.position.start.offset;
    const end = e.position.end.offset;
    const dest = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
    return {
      original: e.original,
      link: e.link,
      displayText: e.displayText,
      start,
      end,
      target: dest instanceof import_obsidian4.TFile ? dest : null,
      inTable: tables.some((t) => t.position.start.offset <= start && end <= t.position.end.offset)
    };
  });
}
function altOf(embed, target) {
  const d = embed.displayText;
  if (!d)
    return void 0;
  if (d === embed.link || d === target.name || d === target.basename || d === target.path)
    return void 0;
  return d;
}
function urlReplacementFor(embed, target, fileName, url) {
  return {
    start: embed.start,
    end: embed.end,
    original: embed.original,
    replacement: markdownImageText(fileName, url, altOf(embed, target), {
      inTable: embed.inTable,
      title: markdownImageTitle(embed.original)
    })
  };
}
async function readNoteWithEmbeds(app, note) {
  const content = await app.vault.read(note);
  const all = locateEmbeds(app, note, app.metadataCache.getFileCache(note));
  const embeds = all.filter((e) => content.slice(e.start, e.end) === e.original);
  return { content, embeds, mismatched: all.length - embeds.length };
}

// src/note-edit.ts
var import_obsidian5 = require("obsidian");
function isEditorAttached(editor) {
  const cm = editor.cm;
  return (cm == null ? void 0 : cm.dom) ? cm.dom.isConnected : true;
}
function openEditorsFor(app, notePath, extra) {
  const editors = [];
  app.workspace.iterateAllLeaves((leaf) => {
    var _a;
    const view = leaf.view;
    if (view instanceof import_obsidian5.MarkdownView && ((_a = view.file) == null ? void 0 : _a.path) === notePath && isEditorAttached(view.editor)) {
      if (!editors.includes(view.editor))
        editors.push(view.editor);
    }
  });
  if (extra && !editors.includes(extra) && isEditorAttached(extra))
    editors.push(extra);
  return editors;
}
function noteOfEditor(app, editor) {
  let found = null;
  app.workspace.iterateAllLeaves((leaf) => {
    if (!found && leaf.view instanceof import_obsidian5.MarkdownView && leaf.view.editor === editor)
      found = leaf.view.file;
  });
  return found;
}
function countOccurrences(text, needle) {
  if (!needle)
    return 0;
  let n = 0;
  let i = text.indexOf(needle);
  while (i >= 0) {
    n++;
    i = text.indexOf(needle, i + needle.length);
  }
  return n;
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function replaceMarker(app, notePath, marker, replacement, extraEditor) {
  if (!notePath) {
    if (extraEditor && isEditorAttached(extraEditor)) {
      const text = extraEditor.getValue();
      const n2 = countOccurrences(text, marker);
      if (n2 === 1) {
        const i = text.indexOf(marker);
        extraEditor.replaceRange(replacement, extraEditor.offsetToPos(i), extraEditor.offsetToPos(i + marker.length));
        return "editor";
      }
      return n2 > 1 ? "ambiguous" : "missing";
    }
    return "no-note";
  }
  const note = app.vault.getAbstractFileByPath(notePath);
  const editors = openEditorsFor(app, notePath, extraEditor);
  if (editors.length > 0) {
    const counts = editors.map((e) => countOccurrences(e.getValue(), marker));
    if (counts.every((c) => c === 0))
      return "missing";
    if (counts.some((c) => c > 1) || new Set(counts).size > 1)
      return "ambiguous";
    const editor = editors[0];
    const text = editor.getValue();
    const i = text.indexOf(marker);
    editor.replaceRange(replacement, editor.offsetToPos(i), editor.offsetToPos(i + marker.length));
    return "editor";
  }
  if (!(note instanceof import_obsidian5.TFile))
    return "no-note";
  let content = await app.vault.read(note);
  if (countOccurrences(content, marker) === 0) {
    await sleep(1500);
    if (openEditorsFor(app, notePath).length > 0)
      return replaceMarker(app, notePath, marker, replacement, null);
    content = await app.vault.read(note);
  }
  const n = countOccurrences(content, marker);
  if (n === 0)
    return "missing";
  if (n > 1)
    return "ambiguous";
  let done = false;
  await app.vault.process(note, (current) => {
    if (countOccurrences(current, marker) !== 1)
      return current;
    done = true;
    return current.replace(marker, () => replacement);
  });
  return done ? "file" : "missing";
}
async function applyToNote(app, note, expected, replacements) {
  if (replacements.length === 0)
    return { status: "applied", count: 0, skipped: 0 };
  const editors = openEditorsFor(app, note.path);
  if (editors.length > 0) {
    const editor = editors[0];
    if (editors.some((e) => e.getValue() !== expected))
      return { status: "changed" };
    const result = applyPositionedReplacements(expected, replacements);
    const applied = replacements.filter((r) => !result.skipped.includes(r) && r.original !== r.replacement);
    const changes = applied.map((r) => ({
      from: editor.offsetToPos(r.start),
      to: editor.offsetToPos(r.end),
      text: r.replacement
    }));
    if (changes.length > 0)
      editor.transaction({ changes });
    return { status: "applied", count: result.count, skipped: result.skipped.length };
  }
  let outcome = { status: "changed" };
  await app.vault.process(note, (content) => {
    if (content !== expected)
      return content;
    const result = applyPositionedReplacements(content, replacements);
    outcome = { status: "applied", count: result.count, skipped: result.skipped.length };
    return result.content;
  });
  return outcome;
}

// src/uploader.ts
function errText(e) {
  return e instanceof Error ? e.message : String(e);
}
function fileNameOf(entry) {
  if (entry.localPath) {
    const i2 = entry.localPath.lastIndexOf("/");
    return i2 >= 0 ? entry.localPath.slice(i2 + 1) : entry.localPath;
  }
  if (entry.name)
    return entry.name;
  const i = entry.r2Key.lastIndexOf("/");
  return i >= 0 ? entry.r2Key.slice(i + 1) : entry.r2Key;
}
var Uploader = class {
  constructor(plugin) {
    this.plugin = plugin;
    /** 업로드 성공 직후 호출되는 훅 (Eagle 등록 등 부가 기능 — 실패해도 결과에 영향 없음) */
    this.onUploaded = null;
    /** 같은 바이트·같은 정책의 동시 요청은 한 번만 처리한다 (각 노트의 표식은 호출한 쪽이 따로 바꾼다) */
    this.inflight = /* @__PURE__ */ new Map();
    /** 지금 PUT 중인 R2 키 */
    this.inflightKeys = /* @__PURE__ */ new Set();
    /** 플러그인이 직접 만든 파일 — 기본 붙여넣기 감시가 다시 이름을 바꾸지 않게 */
    this.selfCreated = /* @__PURE__ */ new Map();
  }
  namingRules() {
    const { naming, namingScheme } = this.plugin.settings;
    return {
      scheme: namingScheme,
      template: naming.template,
      delimiter: naming.delimiter,
      numberAtStart: naming.numberAtStart,
      numberFirst: naming.numberFirst,
      dropRule: naming.dropRule,
      protectPrefixes: naming.protectPrefixes,
      protectFolders: naming.protectFolders
    };
  }
  /** 플러그인이 1분 안에 직접 만든 파일인가 */
  isSelfCreated(path) {
    const at = this.selfCreated.get(path);
    if (at === void 0)
      return false;
    if (Date.now() - at > 6e4) {
      this.selfCreated.delete(path);
      return false;
    }
    return true;
  }
  // ─── 새 바이너리 (붙여넣기·드롭·Eagle·복구) ──────────────────────────────────────────
  async process(buf, input) {
    const hash = await sha256Hex(buf);
    const folder = await this.attachmentFolderFor(input.sourceNotePath);
    const protect = protectionForIncoming(input.name, folder, this.plugin.settings.naming);
    const localOnly = !!input.localOnly || !!protect;
    const key = localOnly ? `${hash}|local|${protect ? "p" : "n"}|${nameKey(folder)}` : `${hash}|cloud`;
    const running = this.inflight.get(key);
    if (running) {
      const shared = await running;
      return shared.status === "uploaded" ? { ...shared, reused: true, notices: [] } : { ...shared, notices: [] };
    }
    const job = this.processInner(buf, hash, input, folder, protect, localOnly);
    this.inflight.set(key, job);
    try {
      return await job;
    } finally {
      this.inflight.delete(key);
    }
  }
  async processInner(buf, hash, input, folder, protect, localOnly) {
    var _a;
    const { manifestStore, settings } = this.plugin;
    const notices = [];
    if (!localOnly) {
      const reused = await this.reuseExisting(hash, notices);
      if (reused)
        return reused;
    }
    let workBuf = buf;
    let workMime = input.mime;
    if (!protect && settings.compress.enabled) {
      const compressed = await compressImage(buf, workMime, settings.compress);
      if (compressed) {
        workBuf = compressed.buf;
        workMime = compressed.mime;
      }
    }
    const ext = (_a = extForMime(workMime)) != null ? _a : input.name ? extOf(input.name) : "";
    if (!ext) {
      return this.failLocal("\uC774\uBBF8\uC9C0 \uD615\uC2DD\uC744 \uC54C \uC218 \uC5C6\uC5B4 \uC800\uC7A5\uD558\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4.", notices);
    }
    const storedHash = workBuf === buf ? hash : await sha256Hex(workBuf);
    const mustSaveLocal = localOnly || settings.localBackup;
    let localPath = null;
    let finalName = "";
    for (let attempt = 0; attempt < 2 && !finalName; attempt++) {
      const decision = this.decideName(folder, input, ext, !!protect, !mustSaveLocal);
      const release = this.plugin.reservations.tryReserve(folder, decision.name);
      if (!release)
        continue;
      try {
        if (decision.conflict && input.name) {
          const existing = await this.sameFileInFolder(folder, input.name, ext, workBuf);
          if (existing) {
            return {
              status: "local",
              localPath: existing.path,
              stem: stemOf(existing.name),
              notices: [
                ...notices,
                `\uBCFC\uD2B8\uC5D0 \uAC19\uC740 \uC774\uB984\xB7\uAC19\uC740 \uB0B4\uC6A9\uC758 ${existing.name}\uC774(\uAC00) \uC788\uC5B4 \uC0C8\uB85C \uB9CC\uB4E4\uC9C0 \uC54A\uACE0 \uADF8 \uD30C\uC77C\uC744 \uC5F0\uACB0\uD588\uC2B5\uB2C8\uB2E4. \uD074\uB77C\uC6B0\uB4DC \uACF5\uAC1C\uB294 '\uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D'\uC73C\uB85C \uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.`
              ]
            };
          }
        }
        if (mustSaveLocal) {
          try {
            localPath = await this.saveToVault(folder, decision.name, workBuf);
          } catch (e) {
            const raced = this.plugin.app.vault.getAbstractFileByPath(this.joinPath(folder, decision.name));
            if (attempt === 0 && raced)
              continue;
            return this.failLocal(`\uB85C\uCEEC \uC800\uC7A5 \uC2E4\uD328: ${errText(e)}`, notices);
          }
        }
        finalName = decision.name;
        if (decision.reason)
          notices.push(decision.reason);
      } finally {
        release();
      }
    }
    if (!finalName)
      return this.failLocal("\uC774\uB984\uC744 \uC815\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4(\uAC19\uC740 \uC774\uB984 \uCC98\uB9AC\uAC00 \uACB9\uCE68). \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694.", notices);
    if (localOnly) {
      if (protect)
        notices.push("\uBCF4\uD638 \uB300\uC0C1\uC774\uB77C \uD074\uB77C\uC6B0\uB4DC\uC5D0 \uC62C\uB9AC\uC9C0 \uC54A\uACE0 \uBCFC\uD2B8\uC5D0\uB9CC \uC800\uC7A5\uD588\uC2B5\uB2C8\uB2E4.");
      return { status: "local", localPath, stem: stemOf(finalName), notices };
    }
    const now = /* @__PURE__ */ new Date();
    const entry = {
      id: manifestStore.newEntryId(stemOf(finalName)),
      localPath,
      r2Key: this.uniqueKey(now, finalName),
      url: "",
      hash,
      storedHash,
      size: workBuf.byteLength,
      mime: workMime || mimeForExt(ext),
      createdAt: now.getTime(),
      uploadedAt: null,
      status: "pending",
      sourceNote: input.sourceNotePath,
      origin: input.origin,
      eagleId: null,
      name: finalName
    };
    entry.url = this.plugin.r2.publicUrl(entry.r2Key);
    if (localPath) {
      manifestStore.add(entry);
      if (!await manifestStore.flush())
        console.warn("[a4p-image] index.json \uC800\uC7A5\uC5D0 \uC2E4\uD328\uD588\uC9C0\uB9CC \uC5C5\uB85C\uB4DC\uB294 \uACC4\uC18D\uD569\uB2C8\uB2E4.");
    }
    const outcome = await this.uploadEntry(entry, workBuf, !localPath);
    return { ...outcome, notices: [...notices, ...outcome.notices] };
  }
  failLocal(error, notices) {
    return { status: "failed", stage: "local", localPath: null, entryId: null, error, notices };
  }
  decideName(folder, input, ext, keepOriginal2, cloudOnly) {
    const taken = [...this.folderFileNames(folder), ...this.plugin.reservations.namesIn(folder)];
    if (cloudOnly) {
      for (const e of this.plugin.manifestStore.all())
        if (!e.localPath && e.name)
          taken.push(e.name);
    }
    return decideImageName(
      {
        kind: input.origin,
        originalName: input.name,
        ext,
        notePath: input.sourceNotePath,
        taken,
        imageExts: this.plugin.settings.imageExtensions,
        keepOriginal: keepOriginal2,
        now: /* @__PURE__ */ new Date()
      },
      this.namingRules()
    );
  }
  /** 같은 해시의 기존 항목 재사용 — 업로드됨이면 URL, 대기·실패이고 로컬 파일이 그대로면 그 파일로 다시 업로드 */
  async reuseExisting(hash, notices) {
    var _a;
    const { manifestStore, app } = this.plugin;
    const candidate = (_a = manifestStore.byHash(hash)) != null ? _a : manifestStore.byStoredHash(hash);
    if (!candidate)
      return null;
    if (manifestStore.isCollided(candidate)) {
      notices.push("\uC774 \uC774\uBBF8\uC9C0\uC758 \uC608\uC804 \uC8FC\uC18C\uB294 \uB2E4\uB978 \uC774\uBBF8\uC9C0\uC640 \uACB9\uCCD0 \uB2E4\uB978 \uADF8\uB9BC\uC744 \uBCF4\uC5EC \uC904 \uC218 \uC788\uC5B4 \uC0C8 \uC8FC\uC18C\uB85C \uB2E4\uC2DC \uC62C\uB838\uC2B5\uB2C8\uB2E4.");
      return null;
    }
    if (candidate.status === "uploaded") {
      return {
        status: "uploaded",
        url: candidate.url,
        stem: stemOf(fileNameOf(candidate)),
        entryId: candidate.id,
        reused: true,
        localPath: candidate.localPath,
        notices
      };
    }
    if (!candidate.localPath)
      return null;
    const file = app.vault.getAbstractFileByPath(candidate.localPath);
    if (!(file instanceof import_obsidian6.TFile))
      return null;
    const bytes = await app.vault.readBinary(file);
    const unchanged = candidate.storedHash ? await sha256Hex(bytes) === candidate.storedHash : bytes.byteLength === candidate.size;
    if (!unchanged)
      return null;
    const outcome = await this.uploadEntry(candidate, bytes, false);
    if (outcome.status === "uploaded") {
      void this.runPendingLinksWithNotice(outcome.entryId);
      return { ...outcome, reused: true, notices };
    }
    return { ...outcome, notices };
  }
  /** 원본 이름 유지 입력: 대상 폴더에 같은 이름·같은 바이트 파일이 있으면 그 파일 */
  async sameFileInFolder(folder, originalName, ext, bytes) {
    const wanted = nameKey(`${sanitizeFilename(stemOf(originalName))}.${ext}`);
    const dir = folder ? this.plugin.app.vault.getAbstractFileByPath((0, import_obsidian6.normalizePath)(folder)) : this.plugin.app.vault.getRoot();
    if (!(dir instanceof import_obsidian6.TFolder))
      return null;
    const match = dir.children.find((c) => c instanceof import_obsidian6.TFile && nameKey(c.name) === wanted);
    if (!match || match.stat.size !== bytes.byteLength)
      return null;
    const [a, b] = await Promise.all([sha256Hex(await this.plugin.app.vault.readBinary(match)), sha256Hex(bytes)]);
    return a === b ? match : null;
  }
  // ─── 볼트에 이미 있는 이미지 (등록·변환) ──────────────────────────────────────────
  /** 0.2.x 항목 중 저장 바이트가 이 파일과 같다고 확정할 수 있는 것 */
  storedMatch(hash, size) {
    var _a;
    const { manifestStore } = this.plugin;
    const exact = manifestStore.byStoredHash(hash);
    if (exact)
      return exact;
    return (_a = manifestStore.entriesByHash(hash).find((e) => !e.storedHash && (e.origin === "convert" || e.size === size))) != null ? _a : null;
  }
  /** 0.2.x 압축 백업이 업로드 뒤 고쳐지지 않았는가 (같은 크기 + 수정 시각이 업로드 시각 이전) */
  legacyUnchanged(entry, file) {
    var _a;
    return file.stat.size === entry.size && file.stat.mtime <= ((_a = entry.uploadedAt) != null ? _a : entry.createdAt) + 5e3;
  }
  /** 기존 파일은 다시 압축하지 않고 원본 바이트 그대로 올린다 (지도 PNG 보존) */
  async processExisting(file, origin = "convert") {
    const { manifestStore, app } = this.plugin;
    const notices = [];
    let buf;
    try {
      buf = await app.vault.readBinary(file);
    } catch (e) {
      return this.failLocal(`\uD30C\uC77C\uC744 \uC77D\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4: ${errText(e)}`, notices);
    }
    const h = await sha256Hex(buf);
    const same = this.storedMatch(h, buf.byteLength);
    if (same && same.status === "uploaded") {
      if (!manifestStore.isCollided(same)) {
        return { status: "uploaded", url: same.url, stem: stemOf(file.name), entryId: same.id, reused: true, localPath: same.localPath, notices };
      }
      notices.push(`${file.name}\uC758 \uC608\uC804 \uC8FC\uC18C\uB294 \uB2E4\uB978 \uC774\uBBF8\uC9C0\uC640 \uACB9\uCCD0 \uC788\uC5B4 \uC0C8 \uC8FC\uC18C\uB85C \uC62C\uB9BD\uB2C8\uB2E4.`);
    }
    const registered = manifestStore.byLocalPath(file.path);
    if (registered) {
      if (registered.status === "uploaded") {
        const legacyUnchanged = !registered.storedHash && this.legacyUnchanged(registered, file);
        const sameBytes = registered.storedHash ? registered.storedHash === h : legacyUnchanged;
        if (sameBytes && !manifestStore.isCollided(registered)) {
          if (!registered.storedHash)
            manifestStore.update(registered.id, { storedHash: h });
          return { status: "uploaded", url: registered.url, stem: stemOf(file.name), entryId: registered.id, reused: true, localPath: registered.localPath, notices };
        }
        if (!sameBytes) {
          manifestStore.update(registered.id, { localPath: null });
          notices.push(`${file.name}\uC758 \uB0B4\uC6A9\uC774 \uC608\uC804 \uB4F1\uB85D \uB54C\uC640 \uB2EC\uB77C \uC0C8 \uBC84\uC804\uC73C\uB85C \uC62C\uB9BD\uB2C8\uB2E4. \uC774\uC804 \uC8FC\uC18C\uB294 \uADF8\uB300\uB85C \uB0A8\uC2B5\uB2C8\uB2E4.`);
        }
      } else {
        if (contentIdOf(registered) !== h) {
          manifestStore.update(registered.id, { hash: h, storedHash: h, size: buf.byteLength });
        }
        const o2 = await this.uploadEntry(registered, buf, false);
        return { ...o2, notices: [...notices, ...o2.notices] };
      }
    }
    const now = /* @__PURE__ */ new Date();
    const entry = {
      id: manifestStore.newEntryId(file.basename),
      localPath: file.path,
      r2Key: this.uniqueKey(now, file.name),
      url: "",
      hash: h,
      storedHash: h,
      size: buf.byteLength,
      mime: mimeForExt(file.extension),
      createdAt: now.getTime(),
      uploadedAt: null,
      status: "pending",
      sourceNote: null,
      origin,
      eagleId: null,
      name: file.name
    };
    entry.url = this.plugin.r2.publicUrl(entry.r2Key);
    manifestStore.add(entry);
    await manifestStore.flush();
    const o = await this.uploadEntry(entry, buf, false);
    return { ...o, notices: [...notices, ...o.notices] };
  }
  // ─── R2 업로드 ──────────────────────────────────────────
  /** 새 키 — `{접두사}/{연}/{월}/{이름}-{암호 난수 8자}.{확장자}`, 매니페스트·진행 중 키와 겹치지 않게 */
  uniqueKey(date, fileName) {
    const prefix = this.plugin.settings.r2.keyPrefix;
    for (let i = 0; i < 8; i++) {
      const key = makeR2Key(prefix, date, fileName, secureRandomId(8));
      if (this.plugin.manifestStore.byR2Key(key).length === 0 && !this.inflightKeys.has(key))
        return key;
    }
    return makeR2Key(prefix, date, fileName, secureRandomId(16));
  }
  /** 아직 공개되지 않은(노트에 URL이 없는) 항목에 새 키를 준다 */
  rekey(entry, transient) {
    var _a;
    const r2Key = this.uniqueKey(new Date(entry.createdAt), fileNameOf(entry));
    const url = this.plugin.r2.publicUrl(r2Key);
    if (transient) {
      entry.r2Key = r2Key;
      entry.url = url;
    } else {
      this.plugin.manifestStore.update(entry.id, { r2Key, url });
      Object.assign(entry, (_a = this.plugin.manifestStore.get(entry.id)) != null ? _a : {});
    }
  }
  /**
   * 조건부 PUT(If-None-Match: *) — 그 키에 이미 객체가 있으면 쓰지 않는다.
   * 412면 공개 URL의 바이트를 확인해 같으면(이전 전송의 응답 유실) 성공, 다르면 새 키로 한 번 더.
   * transient: 매니페스트에 아직 없는 항목(로컬 백업 끔) — 성공하면 그때 기록하고, 실패하면 남기지 않는다.
   */
  async uploadEntry(entry, buf, transient) {
    const { manifestStore, r2 } = this.plugin;
    const bytesHash = await sha256Hex(buf);
    const clash = manifestStore.byR2Key(entry.r2Key).some((o) => o.id !== entry.id && contentIdOf(o) !== bytesHash);
    if (clash)
      this.rekey(entry, transient);
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = entry.r2Key;
      this.inflightKeys.add(key);
      try {
        await r2.putObject(key, buf, entry.mime, { ifNoneMatch: true });
        return await this.markUploaded(entry, bytesHash, transient);
      } catch (e) {
        if (e instanceof R2KeyExistsError) {
          const remote = await r2.fetchPublic(entry.url);
          if (remote && await sha256Hex(remote) === bytesHash)
            return await this.markUploaded(entry, bytesHash, transient);
          if (attempt === 0) {
            this.rekey(entry, transient);
            continue;
          }
        }
        return this.markFailed(entry, e, transient);
      } finally {
        this.inflightKeys.delete(key);
      }
    }
    return this.markFailed(entry, new Error("\uC5C5\uB85C\uB4DC\uB97C \uB9C8\uCE58\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."), transient);
  }
  async markUploaded(entry, bytesHash, transient) {
    var _a;
    const { manifestStore } = this.plugin;
    const patch = { status: "uploaded", uploadedAt: Date.now(), storedHash: bytesHash };
    if (transient) {
      Object.assign(entry, patch);
      manifestStore.add(entry);
    } else {
      manifestStore.update(entry.id, patch);
    }
    const current = (_a = manifestStore.get(entry.id)) != null ? _a : entry;
    if (this.onUploaded) {
      try {
        await this.onUploaded(current);
      } catch (e) {
        console.error("[a4p-image] onUploaded \uD6C5 \uC2E4\uD328", e);
      }
    }
    return {
      status: "uploaded",
      url: current.url,
      stem: stemOf(fileNameOf(current)),
      entryId: current.id,
      reused: false,
      localPath: current.localPath,
      notices: []
    };
  }
  // ─── 겹친 주소 복구 (0.3.1) ──────────────────────────────────────────
  /**
   * 로컬 파일이 이 항목으로 올린 바이트 그대로인가.
   * 0.3.0+ 항목은 저장 바이트 해시로, 0.2.x 변환 항목은 hash(= 저장 바이트)로,
   * 0.2.x 붙여넣기 항목은 압축하지 않았으면 hash, 압축했으면 크기·수정 시각으로 판정한다.
   */
  isLocalOriginal(entry, file, bytesHash) {
    if (entry.storedHash)
      return entry.storedHash === bytesHash;
    if (entry.origin === "convert")
      return entry.hash === bytesHash;
    return entry.hash === bytesHash || this.legacyUnchanged(entry, file);
  }
  /**
   * 겹친 주소의 항목을 로컬 원본 바이트로 새 주소에 다시 올린다.
   * 새 키는 조건부 PUT으로 올리고, 성공했을 때만 항목의 주소를 바꾼다(실패하면 항목은 그대로 — 고장 난 주소를 남기지 않는다).
   * 예전 키는 formerR2Keys에 기록만 하고 서버 객체는 지우지 않는다.
   */
  async reuploadToNewKey(entry, buf) {
    var _a, _b;
    const { manifestStore, r2 } = this.plugin;
    const bytesHash = await sha256Hex(buf);
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = this.uniqueKey(new Date(entry.createdAt), fileNameOf(entry));
      const url = r2.publicUrl(key);
      this.inflightKeys.add(key);
      try {
        await r2.putObject(key, buf, entry.mime, { ifNoneMatch: true });
      } catch (e) {
        if (!(e instanceof R2KeyExistsError))
          return { ok: false, error: errText(e) };
        const remote = await r2.fetchPublic(url);
        const sameBytes = !!remote && await sha256Hex(remote) === bytesHash;
        if (!sameBytes) {
          if (attempt === 0)
            continue;
          return { ok: false, error: "\uC0C8 \uC8FC\uC18C\uAC00 \uACC4\uC18D \uACB9\uCCD0 \uC62C\uB9AC\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." };
        }
      } finally {
        this.inflightKeys.delete(key);
      }
      const current = (_a = manifestStore.get(entry.id)) != null ? _a : entry;
      manifestStore.update(entry.id, {
        r2Key: key,
        url,
        storedHash: bytesHash,
        formerR2Keys: [...(_b = current.formerR2Keys) != null ? _b : [], current.r2Key],
        repairedAt: Date.now()
      });
      return { ok: true, url, r2Key: key };
    }
    return { ok: false, error: "\uC5C5\uB85C\uB4DC\uB97C \uB9C8\uCE58\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." };
  }
  markFailed(entry, e, transient) {
    if (!transient)
      this.plugin.manifestStore.update(entry.id, { status: "failed" });
    return {
      status: "failed",
      stage: "upload",
      localPath: transient ? null : entry.localPath,
      entryId: transient ? null : entry.id,
      error: errText(e),
      notices: []
    };
  }
  // ─── 미완료 링크 작업 ──────────────────────────────────────────
  /** 업로드 실패로 노트에 로컬 링크를 넣었을 때 — 나중에 업로드되면 이 노트의 이 임베드만 URL로 바꾼다 */
  recordFallbackLink(entryId, notePath, embedText) {
    var _a, _b;
    const note = this.plugin.app.vault.getAbstractFileByPath(notePath);
    if (!(note instanceof import_obsidian6.TFile))
      return;
    const entry = this.plugin.manifestStore.get(entryId);
    const prev = (_a = entry == null ? void 0 : entry.pendingLinks) == null ? void 0 : _a.find(
      (j) => j.notePath === notePath && j.kind === "paste-fallback" && j.noteCtime === note.stat.ctime
    );
    const embeds = [.../* @__PURE__ */ new Set([...(_b = prev == null ? void 0 : prev.embeds) != null ? _b : [], embedText])];
    this.plugin.manifestStore.addPendingLinks(entryId, [
      { notePath, noteCtime: note.stat.ctime, embeds, kind: "paste-fallback", createdAt: Date.now() }
    ]);
  }
  /** 등록 창에서 승인했지만 업로드가 실패한 노트 — 승인 때 본문 지문까지 남긴다 */
  recordRegisterLinks(entryId, note, embeds, content) {
    this.plugin.manifestStore.addPendingLinks(entryId, [
      {
        notePath: note.path,
        noteCtime: note.stat.ctime,
        embeds: [...new Set(embeds)],
        kind: "register",
        noteFingerprint: fingerprint(content),
        createdAt: Date.now()
      }
    ]);
  }
  /**
   * 업로드된 항목의 미완료 링크 작업 실행. 노트 생성 시각·임베드 원문·대상 경로가 그대로일 때만,
   * 등록 작업은 승인 때 본문과 같을 때만 바꾼다. 조건이 깨진 작업은 버리고 알린다.
   */
  async runPendingLinks(entryId) {
    var _a;
    const { manifestStore, app } = this.plugin;
    const report = { applied: 0, dropped: [], deferred: [] };
    const entry = manifestStore.get(entryId);
    if (!entry || entry.status !== "uploaded" || !((_a = entry.pendingLinks) == null ? void 0 : _a.length))
      return report;
    const same = (a) => (b) => a.notePath === b.notePath && a.kind === b.kind && a.createdAt === b.createdAt;
    for (const job of [...entry.pendingLinks]) {
      const drop = (why) => {
        manifestStore.removePendingLinks(entryId, same(job));
        report.dropped.push(`${job.notePath}: ${why}`);
      };
      const note = app.vault.getAbstractFileByPath(job.notePath);
      if (!(note instanceof import_obsidian6.TFile)) {
        drop("\uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
        continue;
      }
      if (note.stat.ctime !== job.noteCtime) {
        drop("\uAC19\uC740 \uACBD\uB85C\uC5D0 \uC0C8\uB85C \uB9CC\uB4E0 \uB178\uD2B8\uB77C \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4.");
        continue;
      }
      const current = manifestStore.get(entryId);
      if (!(current == null ? void 0 : current.localPath)) {
        drop("\uB85C\uCEEC \uD30C\uC77C\uC774 \uC5C6\uC5B4 \uBC14\uAFC0 \uC784\uBCA0\uB4DC\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.");
        continue;
      }
      const { content, embeds } = await readNoteWithEmbeds(app, note);
      if (job.kind === "register" && job.noteFingerprint && fingerprint(content) !== job.noteFingerprint) {
        drop("\uC2B9\uC778\uD55C \uB4A4 \uB178\uD2B8\uAC00 \uBC14\uB00C\uC5B4 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4 \u2014 '\uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D'\uC5D0\uC11C \uB2E4\uC2DC \uBBF8\uB9AC \uBCF4\uC138\uC694.");
        continue;
      }
      const targets = embeds.filter((e) => {
        var _a2;
        return ((_a2 = e.target) == null ? void 0 : _a2.path) === current.localPath && job.embeds.includes(e.original);
      });
      if (targets.length === 0) {
        drop("\uBC14\uAFC0 \uC784\uBCA0\uB4DC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4(\uC9C0\uC6E0\uAC70\uB098 \uACE0\uCCE4\uC74C).");
        continue;
      }
      const name = fileNameOf(current);
      const reps = targets.map((e) => urlReplacementFor(e, e.target, name, current.url));
      const res = await applyToNote(app, note, content, reps);
      if (res.status === "applied") {
        report.applied += res.count;
        manifestStore.removePendingLinks(entryId, same(job));
      } else {
        report.deferred.push(`${job.notePath}: \uB178\uD2B8\uC5D0 \uC800\uC7A5\uB418\uC9C0 \uC54A\uC740 \uD3B8\uC9D1\uC774 \uC788\uC5B4 \uB2E4\uC74C \uC7AC\uC2DC\uB3C4 \uB54C \uBC14\uAFC9\uB2C8\uB2E4.`);
      }
    }
    return report;
  }
  async runPendingLinksWithNotice(entryId) {
    const r = await this.runPendingLinks(entryId);
    if (r.applied > 0)
      new import_obsidian6.Notice(`\uC5C5\uB85C\uB4DC\uAC00 \uB05D\uB098 \uB85C\uCEEC \uB9C1\uD06C ${r.applied}\uAC1C\uB97C \uACF5\uAC1C URL\uB85C \uBC14\uAFE8\uC2B5\uB2C8\uB2E4.`);
    if (r.dropped.length > 0)
      console.info("[a4p-image] \uB9C1\uD06C \uC791\uC5C5\uC744 \uAC74\uB108\uB700:\n" + r.dropped.join("\n"));
  }
  /** pending/failed 항목 재업로드 + 각 항목의 승인된 링크 작업만 실행 */
  async retryPending() {
    const { manifestStore, app } = this.plugin;
    const targets = manifestStore.all().filter((e) => e.status !== "uploaded");
    const report = {
      retried: targets.length,
      succeeded: 0,
      failed: [],
      links: { applied: 0, dropped: [], deferred: [] },
      legacyNotes: []
    };
    if (targets.length === 0)
      return report;
    const notice = new import_obsidian6.Notice(`\uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4 \uC911\u2026 0/${targets.length}`, 0);
    try {
      let done = 0;
      for (const entry of targets) {
        done++;
        notice.setMessage(`\uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4 \uC911\u2026 ${done}/${targets.length}`);
        const label = fileNameOf(entry);
        if (manifestStore.isCollided(entry)) {
          report.failed.push(`${label}: \uB2E4\uB978 \uC774\uBBF8\uC9C0\uC640 \uC8FC\uC18C\uAC00 \uACB9\uCE5C \uD56D\uBAA9\uC774\uB77C \uB2E4\uC2DC \uC62C\uB9AC\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4(\uBCF5\uAD6C \uD544\uC694).`);
          continue;
        }
        if (!entry.localPath) {
          report.failed.push(`${label}: \uB85C\uCEEC \uD30C\uC77C\uC774 \uC5C6\uC5B4 \uC7AC\uC2DC\uB3C4\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.`);
          continue;
        }
        const file = app.vault.getAbstractFileByPath(entry.localPath);
        if (!(file instanceof import_obsidian6.TFile)) {
          report.failed.push(`${label}: \uB85C\uCEEC \uD30C\uC77C(${entry.localPath})\uC744 \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.`);
          continue;
        }
        const buf = await app.vault.readBinary(file);
        if (entry.storedHash && await sha256Hex(buf) !== entry.storedHash) {
          report.failed.push(`${label}: \uD30C\uC77C \uB0B4\uC6A9\uC774 \uBC14\uB00C\uC5B4 \uB2E4\uC2DC \uC62C\uB9AC\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4 \u2014 '\uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D'\uC73C\uB85C \uC0C8\uB85C \uB4F1\uB85D\uD558\uC138\uC694.`);
          continue;
        }
        const legacy = !entry.name && !entry.storedHash && !entry.pendingLinks;
        const outcome = await this.uploadEntry(entry, buf, false);
        if (outcome.status !== "uploaded") {
          report.failed.push(`${label}: ${outcome.status === "failed" ? outcome.error : "\uC54C \uC218 \uC5C6\uB294 \uACB0\uACFC"}`);
          continue;
        }
        report.succeeded++;
        const links = await this.runPendingLinks(entry.id);
        report.links.applied += links.applied;
        report.links.dropped.push(...links.dropped);
        report.links.deferred.push(...links.deferred);
        if (legacy) {
          for (const [mdPath, linksTo] of Object.entries(app.metadataCache.resolvedLinks)) {
            if (linksTo[entry.localPath] && !report.legacyNotes.includes(mdPath))
              report.legacyNotes.push(mdPath);
          }
        }
      }
    } finally {
      notice.hide();
    }
    return report;
  }
  // ─── 볼트 경로 ──────────────────────────────────────────
  joinPath(folder, name) {
    return (0, import_obsidian6.normalizePath)(folder ? `${folder}/${name}` : name);
  }
  /** 대상 폴더에 지금 있는 파일 이름들 */
  folderFileNames(folder) {
    const { vault } = this.plugin.app;
    const dir = folder ? vault.getAbstractFileByPath((0, import_obsidian6.normalizePath)(folder)) : vault.getRoot();
    if (!(dir instanceof import_obsidian6.TFolder))
      return [];
    return dir.children.filter((c) => c instanceof import_obsidian6.TFile).map((c) => c.name);
  }
  /** 이미지가 저장될 첨부 폴더 경로 — 오버라이드 설정 우선, 없으면 볼트 첨부 설정 */
  async attachmentFolderFor(sourceNotePath) {
    const override = this.plugin.settings.attachmentSubfolder;
    if (override)
      return (0, import_obsidian6.normalizePath)(override);
    const probe = await this.plugin.app.fileManager.getAvailablePathForAttachment("a4p-probe.png", sourceNotePath != null ? sourceNotePath : "");
    const i = probe.lastIndexOf("/");
    return i >= 0 ? probe.slice(0, i) : "";
  }
  async saveToVault(folder, name, buf) {
    const { vault } = this.plugin.app;
    const path = this.joinPath(folder, name);
    if (folder && !vault.getAbstractFileByPath((0, import_obsidian6.normalizePath)(folder)))
      await vault.createFolder((0, import_obsidian6.normalizePath)(folder));
    if (vault.getAbstractFileByPath(path))
      throw new Error(`\uAC19\uC740 \uC774\uB984\uC758 \uD30C\uC77C\uC774 \uC774\uBBF8 \uC788\uC2B5\uB2C8\uB2E4: ${path}`);
    this.selfCreated.set(path, Date.now());
    await vault.createBinary(path, buf);
    return path;
  }
};

// src/paste-handler.ts
var import_obsidian7 = require("obsidian");

// src/transfer.ts
var KNOWN_IMAGE_MIME = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/avif": "avif"
};
function imageExtFor(file, imageExtensions) {
  const byMime = KNOWN_IMAGE_MIME[file.type.toLowerCase()];
  if (byMime)
    return byMime;
  const byName = extOf(file.name);
  return byName && imageExtensions.includes(byName) ? byName : null;
}
function isImageOnlyHtml(html, maxImages = 1) {
  var _a;
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "").replace(/<meta\b[^>]*>/gi, "");
  const images = ((_a = body.match(/<img\b[^>]*>/gi)) != null ? _a : []).length;
  if (images > maxImages)
    return false;
  const text = body.replace(/<[^>]+>/g, " ").replace(/&(nbsp|#160|#xa0);/gi, " ").replace(/&[#a-z0-9]+;/gi, "x").trim();
  return text === "";
}
function isUrlOnlyText(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => /^(https?|file|data|blob):\S+$/i.test(t));
}
function isFileNameEcho(text, files) {
  const names = files.map((f) => f.name.normalize("NFC")).filter(Boolean);
  if (names.length === 0)
    return false;
  const lines = text.split(/\r?\n/).map((l) => l.trim().normalize("NFC")).filter(Boolean);
  return lines.length > 0 && lines.every((line) => names.some((n) => line === n || line.endsWith(`/${n}`) || line.endsWith(`\\${n}`)));
}
function classifyTransfer(input) {
  const images = input.files.filter((f) => f.type.toLowerCase().startsWith("image/"));
  if (images.length === 0)
    return { action: "ignore" };
  if (images.length !== input.files.length) {
    return { action: "native-with-images", images: images.length, reason: "\uC774\uBBF8\uC9C0\uAC00 \uC544\uB2CC \uD30C\uC77C\uC774 \uC11E\uC5EC \uC788\uC2B5\uB2C8\uB2E4." };
  }
  if (images.some((f) => imageExtFor(f, input.imageExtensions) === null)) {
    return { action: "native-with-images", images: images.length, reason: "\uC54C \uC218 \uC5C6\uB294 \uC774\uBBF8\uC9C0 \uD615\uC2DD\uC774 \uC788\uC2B5\uB2C8\uB2E4." };
  }
  const plain = input.plain.trim();
  if (plain && !isUrlOnlyText(plain) && !isFileNameEcho(plain, input.files)) {
    return { action: "native-with-images", images: images.length, reason: "\uAE00\uC774 \uD568\uAED8 \uB4E4\uC5B4 \uC788\uC2B5\uB2C8\uB2E4." };
  }
  const html = input.html.trim();
  if (html && !isImageOnlyHtml(html, images.length)) {
    return { action: "native-with-images", images: images.length, reason: "\uC11C\uC2DD \uC788\uB294 \uBCF8\uBB38\uC774 \uD568\uAED8 \uB4E4\uC5B4 \uC788\uC2B5\uB2C8\uB2E4." };
  }
  const uriList = input.uriList.trim();
  if (uriList && !uriList.split(/\r?\n/).every((l) => l.startsWith("#") || isUrlOnlyText(l))) {
    return { action: "native-with-images", images: images.length, reason: "\uC8FC\uC18C \uBAA9\uB85D\uC5D0 \uB2E4\uB978 \uB0B4\uC6A9\uC774 \uC788\uC2B5\uB2C8\uB2E4." };
  }
  return { action: "handle", images: images.length };
}
function extractEmbedTargets(text) {
  const out = [];
  for (const m of text.matchAll(/!\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    out.push(m[1].trim());
  }
  for (const m of text.matchAll(/!\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    let target = m[1];
    if (target.startsWith("<"))
      target = target.slice(1, -1);
    try {
      target = decodeURI(target);
    } catch (e) {
    }
    out.push(target.trim());
  }
  return out;
}

// src/paste-handler.ts
function registerPasteHandlers(plugin) {
  let warnedNotConfigured = false;
  const handle = (evt, kind, data, editor, info) => {
    var _a, _b, _c, _d;
    if (!data)
      return;
    const files = Array.from(data.files);
    if (evt.defaultPrevented) {
      if (files.some((f) => f.type.startsWith("image/")))
        plugin.watcher.expect(kind, info, editor, files);
      return;
    }
    const decision = classifyTransfer({
      kind,
      files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
      plain: (_a = data.getData("text/plain")) != null ? _a : "",
      html: (_b = data.getData("text/html")) != null ? _b : "",
      uriList: (_c = data.getData("text/uri-list")) != null ? _c : "",
      imageExtensions: plugin.settings.imageExtensions
    });
    if (decision.action === "ignore")
      return;
    if (decision.action === "native-with-images") {
      plugin.watcher.expect(kind, info, editor, files);
      return;
    }
    const r2Ok = plugin.r2.isConfigured();
    if (!r2Ok && !plugin.settings.naming.handleWithoutR2) {
      if (!warnedNotConfigured) {
        warnedNotConfigured = true;
        new import_obsidian7.Notice(
          "A4P Image: R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30\uB85C \uCC98\uB9AC\uD569\uB2C8\uB2E4. \uC124\uC815\uC5D0\uC11C R2 \uC815\uBCF4\uB97C \uC785\uB825\uD558\uAC70\uB098 'R2 \uC5C6\uC774\uB3C4 \uBD99\uC5EC\uB123\uAE30 \uCC98\uB9AC'\uB97C \uCF1C\uC138\uC694."
        );
      }
      plugin.watcher.expect(kind, info, editor, files);
      return;
    }
    evt.preventDefault();
    if (kind === "drop")
      moveCursorToDrop(editor, evt);
    const sourceNote = (_d = info.file) != null ? _d : null;
    const items = files.map((f) => ({
      displayName: f.name || "\uC774\uBBF8\uC9C0",
      origin: kind,
      load: async () => ({ buf: await f.arrayBuffer(), name: f.name || void 0, mime: f.type })
    }));
    void plugin.inserter.run(
      {
        editor,
        sourceNote,
        editorShowsNote: () => {
          var _a2, _b2, _c2;
          return ((_b2 = (_a2 = info.file) == null ? void 0 : _a2.path) != null ? _b2 : null) === ((_c2 = sourceNote == null ? void 0 : sourceNote.path) != null ? _c2 : null);
        },
        localOnly: !r2Ok
      },
      items
    );
  };
  plugin.registerEvent(
    plugin.app.workspace.on("editor-paste", (evt, editor, info) => handle(evt, "paste", evt.clipboardData, editor, info))
  );
  plugin.registerEvent(
    plugin.app.workspace.on("editor-drop", (evt, editor, info) => handle(evt, "drop", evt.dataTransfer, editor, info))
  );
}
function moveCursorToDrop(editor, evt) {
  var _a;
  const cm = editor.cm;
  const offset = (_a = cm == null ? void 0 : cm.posAtCoords) == null ? void 0 : _a.call(cm, { x: evt.clientX, y: evt.clientY });
  if (typeof offset === "number")
    editor.setCursor(editor.offsetToPos(offset));
}

// src/convert-modal.ts
var import_obsidian8 = require("obsidian");
async function scanNotes(plugin, notes) {
  var _a;
  const { app, settings } = plugin;
  const out = [];
  for (const note of notes) {
    const cache = app.metadataCache.getFileCache(note);
    const hasImage = ((_a = cache == null ? void 0 : cache.embeds) != null ? _a : []).some((e) => {
      const d = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
      return !!d && isImageExt(d.extension, settings.imageExtensions);
    });
    if (!hasImage)
      continue;
    const { content, embeds, mismatched } = await readNoteWithEmbeds(app, note);
    const images = embeds.filter((e) => !!e.target && isImageExt(e.target.extension, settings.imageExtensions));
    if (images.length === 0)
      continue;
    out.push({ note, content, fingerprint: fingerprint(content), embeds: images, mismatched });
  }
  return out;
}
function statusLabel(plugin, file, entry) {
  var _a;
  if (!entry)
    return "\uC0C8\uB85C \uC62C\uB9BC";
  if (plugin.manifestStore.isCollided(entry))
    return "\uC608\uC804 \uC8FC\uC18C \uCDA9\uB3CC \u2014 \uC0C8 \uC8FC\uC18C\uB85C \uC62C\uB9BC";
  if (entry.status !== "uploaded")
    return "\uC2E4\uD328 \uAE30\uB85D \u2014 \uB2E4\uC2DC \uC62C\uB9BC";
  if (entry.storedHash)
    return "\uB4F1\uB85D\uB428 \u2014 \uB0B4\uC6A9\uC774 \uAC19\uC73C\uBA74 \uC8FC\uC18C \uC7AC\uC0AC\uC6A9";
  const unchanged = file.stat.size === entry.size && file.stat.mtime <= ((_a = entry.uploadedAt) != null ? _a : entry.createdAt) + 5e3;
  return unchanged ? "\uB4F1\uB85D\uB428 \u2014 \uC8FC\uC18C \uC7AC\uC0AC\uC6A9" : "\uB4F1\uB85D \uB4A4 \uBC14\uB01C \u2014 \uC0C8 \uBC84\uC804\uC73C\uB85C \uC62C\uB9BC";
}
function buildImageRows(plugin, snapshots) {
  const byPath = /* @__PURE__ */ new Map();
  for (const snap of snapshots) {
    for (const e of snap.embeds) {
      const file = e.target;
      let row = byPath.get(file.path);
      if (!row) {
        const entry = plugin.manifestStore.byLocalPath(file.path);
        const protect = matchProtected(file.path, plugin.settings.naming);
        row = { file, notes: /* @__PURE__ */ new Set(), refs: 0, entry, label: statusLabel(plugin, file, entry), protect, checked: !protect };
        byPath.set(file.path, row);
      }
      row.notes.add(snap.note.path);
      row.refs++;
    }
  }
  return [...byPath.values()];
}
async function openRegisterModal(plugin, notes, opts) {
  if (!plugin.r2.isConfigured()) {
    new import_obsidian8.Notice("R2 \uC124\uC815\uC774 \uC644\uB8CC\uB418\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uC124\uC815\uC5D0\uC11C R2 \uC815\uBCF4\uB97C \uBA3C\uC800 \uC785\uB825\uD558\uC138\uC694.");
    return;
  }
  const notice = new import_obsidian8.Notice("\uB178\uD2B8\uC758 \uC774\uBBF8\uC9C0\uB97C \uC0B4\uD53C\uB294 \uC911\u2026", 0);
  let snapshots;
  try {
    snapshots = await scanNotes(plugin, notes);
  } finally {
    notice.hide();
  }
  if (snapshots.length === 0) {
    new import_obsidian8.Notice(`${opts.scopeLabel}\uC5D0 \uB4F1\uB85D\uD560 \uBCFC\uD2B8 \uC774\uBBF8\uC9C0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.`);
    return;
  }
  new RegisterModal(plugin.app, plugin, snapshots, opts).open();
}
var RegisterModal = class extends import_obsidian8.Modal {
  constructor(app, plugin, snapshots, opts) {
    super(app);
    this.plugin = plugin;
    this.snapshots = snapshots;
    this.opts = opts;
    this.rows = [];
    this.checkedNotes = /* @__PURE__ */ new Set();
    this.mode = opts.defaultMode;
    this.rows = buildImageRows(plugin, snapshots);
    if (opts.allNotesChecked)
      for (const s of snapshots)
        this.checkedNotes.add(s.note.path);
  }
  onOpen() {
    this.render();
  }
  render() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-image-register");
    const totalRefs = this.rows.reduce((s, r) => s + r.refs, 0);
    const registered = this.rows.filter((r) => {
      var _a;
      return ((_a = r.entry) == null ? void 0 : _a.status) === "uploaded";
    }).length;
    const totalSize = this.rows.reduce((s, r) => s + r.file.stat.size, 0);
    contentEl.createEl("h3", { text: `\uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D (${this.opts.scopeLabel})` });
    contentEl.createEl("p", {
      text: `\uB178\uD2B8 ${this.snapshots.length}\uAC1C \xB7 \uACE0\uC720 \uC774\uBBF8\uC9C0 ${this.rows.length}\uAC1C \xB7 \uCC38\uC870 ${totalRefs}\uAC1C (${formatBytes(totalSize)})` + (registered > 0 ? ` \xB7 \uADF8\uC911 ${registered}\uAC1C\uB294 \uC774\uBBF8 \uB4F1\uB85D\uB428` : "")
    });
    const mismatched = this.snapshots.reduce((s, n) => s + n.mismatched, 0);
    if (mismatched > 0) {
      contentEl.createEl("p", {
        cls: "a4p-image-settings-status-line",
        text: `\uB178\uD2B8 \uCE90\uC2DC\uAC00 \uBCF8\uBB38\uACFC \uB2EC\uB77C \uC784\uBCA0\uB4DC ${mismatched}\uAC1C\uB294 \uBAA9\uB85D\uC5D0\uC11C \uBE90\uC2B5\uB2C8\uB2E4. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uC5F4\uBA74 \uB4E4\uC5B4\uC62C \uC218 \uC788\uC2B5\uB2C8\uB2E4.`
      });
    }
    const modeBox = contentEl.createDiv({ cls: "a4p-image-register-modes" });
    const addMode = (value, title, desc) => {
      const label = modeBox.createEl("label", { cls: "a4p-image-register-mode" });
      const radio = label.createEl("input", { attr: { type: "radio", name: "a4p-register-mode" } });
      radio.checked = this.mode === value;
      radio.addEventListener("change", () => {
        this.mode = value;
        this.render();
      });
      const text = label.createDiv();
      text.createDiv({ cls: "a4p-image-register-mode-title", text: title });
      text.createDiv({ cls: "a4p-image-settings-status-line", text: desc });
    };
    addMode("keep-local", "R2\uC5D0 \uB4F1\uB85D\uD558\uACE0 \uB178\uD2B8 \uB9C1\uD06C\uB294 \uADF8\uB300\uB85C", "\uB178\uD2B8 \uBCF8\uBB38\uC740 \uBC14\uAFB8\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uAC24\uB7EC\uB9AC\xB7\uC0AC\uC6A9\uCC98\xB7\uBBF8\uC0AC\uC6A9 \uD310\uC815\uC5D0\uB294 \uB4F1\uB85D\uB41C \uC774\uBBF8\uC9C0\uB85C \uC7A1\uD799\uB2C8\uB2E4.");
    addMode("url", "R2\uC5D0 \uB4F1\uB85D\uD558\uACE0 \uC120\uD0DD\uD55C \uB178\uD2B8\uC758 \uB9C1\uD06C\uB97C \uACF5\uAC1C URL\uB85C", "\uC544\uB798\uC5D0\uC11C \uCCB4\uD06C\uD55C \uB178\uD2B8\uC758 \uC784\uBCA0\uB4DC\uB9CC \uBC14\uAFC9\uB2C8\uB2E4. \uD45C\uC2DC \uD3ED(|740)\xB7\uCEA1\uC158\uC740 \uADF8\uB300\uB85C \uB461\uB2C8\uB2E4.");
    contentEl.createEl("h4", { text: "\uC774\uBBF8\uC9C0 (\uCCB4\uD06C\uB97C \uB044\uBA74 \uB4F1\uB85D\uD558\uC9C0 \uC54A\uACE0 \uB85C\uCEEC\uC5D0\uB9CC \uB460)" });
    const list = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    for (const row of this.rows) {
      const item = list.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
      const box = item.createEl("input", { attr: { type: "checkbox" } });
      box.checked = row.checked;
      box.addEventListener("change", () => {
        row.checked = box.checked;
        this.renderRun();
      });
      const info = item.createDiv({ cls: "a4p-image-register-info" });
      info.createDiv({ text: row.file.path });
      const meta = [`\uB178\uD2B8 ${row.notes.size}\uAC1C \xB7 \uCC38\uC870 ${row.refs}\uAC1C`, formatBytes(row.file.stat.size), row.label];
      if (row.protect)
        meta.push(`\uBCF4\uD638 \uB300\uC0C1(${row.protect.reason === "prefix" ? "\uC774\uB984" : "\uD3F4\uB354"}: ${row.protect.match}) \u2014 \uAE30\uBCF8 \uB85C\uCEEC \uC720\uC9C0`);
      info.createDiv({ cls: "dedup", text: meta.join(" \xB7 ") });
    }
    if (this.mode === "url") {
      contentEl.createEl("h4", { text: "\uB9C1\uD06C\uB97C \uACF5\uAC1C URL\uB85C \uBC14\uAFC0 \uB178\uD2B8" });
      const notes = contentEl.createDiv({ cls: "a4p-image-plan-list" });
      for (const snap of this.snapshots) {
        const item = notes.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
        const box = item.createEl("input", { attr: { type: "checkbox" } });
        box.checked = this.checkedNotes.has(snap.note.path);
        box.addEventListener("change", () => {
          if (box.checked)
            this.checkedNotes.add(snap.note.path);
          else
            this.checkedNotes.delete(snap.note.path);
          this.renderRun();
        });
        const info = item.createDiv({ cls: "a4p-image-register-info" });
        info.createDiv({ text: snap.note.path });
        info.createDiv({ cls: "dedup", text: `\uC774\uBBF8\uC9C0 \uC784\uBCA0\uB4DC ${snap.embeds.length}\uAC1C` });
      }
    }
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "\uC6D0\uBCF8 \uB85C\uCEEC \uD30C\uC77C\uC740 \uC9C0\uC6B0\uAC70\uB098 \uC62E\uAE30\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uAE30\uC874 \uD30C\uC77C\uC740 \uC555\uCD95\uD558\uC9C0 \uC54A\uACE0 \uC6D0\uBCF8 \uADF8\uB300\uB85C \uC62C\uB9BD\uB2C8\uB2E4."
    });
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-register-buttons" });
    this.renderRun();
  }
  renderRun() {
    const buttons = this.contentEl.querySelector(".a4p-image-register-buttons");
    if (!buttons)
      return;
    buttons.empty();
    const images = this.rows.filter((r) => r.checked).length;
    const notes = this.mode === "url" ? this.snapshots.filter((s) => this.checkedNotes.has(s.note.path)).length : 0;
    buttons.createEl("button", { text: "\uCDE8\uC18C" }).addEventListener("click", () => this.close());
    const label = this.mode === "url" ? `\uB4F1\uB85D\uD558\uACE0 \uB9C1\uD06C \uBCC0\uACBD (\uC774\uBBF8\uC9C0 ${images}\uAC1C \xB7 \uB178\uD2B8 ${notes}\uAC1C)` : `\uB4F1\uB85D \uC2E4\uD589 (\uC774\uBBF8\uC9C0 ${images}\uAC1C \xB7 \uB178\uD2B8 \uBCC0\uACBD \uC5C6\uC74C)`;
    const run = buttons.createEl("button", { text: label, cls: "mod-cta" });
    run.disabled = images === 0;
    run.addEventListener("click", () => {
      this.close();
      void executeRegister(this.plugin, this.snapshots, this.rows.filter((r) => r.checked), this.mode, this.checkedNotes);
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
async function executeRegister(plugin, snapshots, rows, mode, checkedNotes) {
  var _a;
  const { app } = plugin;
  const results = /* @__PURE__ */ new Map();
  const failures = [];
  const notices = /* @__PURE__ */ new Set();
  const notice = new import_obsidian8.Notice(`\uB4F1\uB85D \uC911\u2026 0/${rows.length}`, 0);
  let done = 0;
  let uploaded = 0;
  let reused = 0;
  try {
    await mapPool(rows, 3, async (row) => {
      let outcome;
      try {
        outcome = await plugin.uploader.processExisting(row.file);
      } catch (e) {
        outcome = {
          status: "failed",
          stage: "local",
          localPath: null,
          entryId: null,
          error: e instanceof Error ? e.message : String(e),
          notices: []
        };
      }
      results.set(row.file.path, outcome);
      for (const n of outcome.notices)
        notices.add(n);
      if (outcome.status === "uploaded") {
        if (outcome.reused)
          reused++;
        else
          uploaded++;
      } else if (outcome.status === "failed") {
        failures.push(`${row.file.path}: ${outcome.error}`);
      }
      done++;
      notice.setMessage(`\uB4F1\uB85D \uC911\u2026 ${done}/${rows.length}`);
    });
    let changedNotes = 0;
    let replaced = 0;
    const skippedNotes = [];
    let deferredLinks = 0;
    if (mode === "url") {
      const approved = new Set(rows.map((r) => r.file.path));
      for (const snap of snapshots) {
        if (!checkedNotes.has(snap.note.path))
          continue;
        try {
          const now = await readNoteWithEmbeds(app, snap.note);
          if (fingerprint(now.content) !== snap.fingerprint) {
            skippedNotes.push(`${snap.note.path}: \uBBF8\uB9AC \uBCF8 \uB4A4 \uB178\uD2B8\uAC00 \uBC14\uB00C\uC5B4 \uAC74\uB108\uB700 \u2014 \uB2E4\uC2DC \uC5F4\uC5B4 \uD655\uC778\uD558\uC138\uC694`);
            continue;
          }
          const reps = [];
          const pending = /* @__PURE__ */ new Map();
          for (const e of snap.embeds) {
            const target = e.target;
            if (!approved.has(target.path))
              continue;
            const o = results.get(target.path);
            if ((o == null ? void 0 : o.status) === "uploaded")
              reps.push(urlReplacementFor(e, target, target.name, o.url));
            else if ((o == null ? void 0 : o.status) === "failed" && o.entryId) {
              const list = (_a = pending.get(o.entryId)) != null ? _a : [];
              list.push(e.original);
              pending.set(o.entryId, list);
            }
          }
          const res = await applyToNote(app, snap.note, now.content, reps);
          if (res.status !== "applied") {
            skippedNotes.push(`${snap.note.path}: \uC800\uC7A5\uB418\uC9C0 \uC54A\uC740 \uD3B8\uC9D1\uC774 \uC788\uC5B4 \uAC74\uB108\uB700`);
            continue;
          }
          if (res.count > 0) {
            changedNotes++;
            replaced += res.count;
          }
          const after = applyPositionedReplacements(now.content, reps).content;
          for (const [entryId, embeds] of pending) {
            plugin.uploader.recordRegisterLinks(entryId, snap.note, embeds, after);
            deferredLinks += embeds.length;
          }
        } catch (e) {
          skippedNotes.push(`${snap.note.path}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    notice.hide();
    let summary = `\uB4F1\uB85D \uC644\uB8CC \u2014 \uC0C8\uB85C \uC62C\uB9BC ${uploaded}\uAC1C, \uC8FC\uC18C \uC7AC\uC0AC\uC6A9 ${reused}\uAC1C`;
    if (failures.length > 0)
      summary += `, \uC2E4\uD328 ${failures.length}\uAC1C`;
    summary += mode === "url" ? ` \xB7 \uB178\uD2B8 ${changedNotes}\uAC1C\uC5D0\uC11C \uC784\uBCA0\uB4DC ${replaced}\uAC1C \uBCC0\uACBD` : " \xB7 \uB178\uD2B8 \uBCC0\uACBD \uC5C6\uC74C";
    if (skippedNotes.length > 0)
      summary += ` \xB7 \uAC74\uB108\uB6F4 \uB178\uD2B8 ${skippedNotes.length}\uAC1C`;
    new import_obsidian8.Notice(summary, 1e4);
    for (const n of notices)
      new import_obsidian8.Notice(n, 8e3);
    if (deferredLinks > 0) {
      new import_obsidian8.Notice(`\uC5C5\uB85C\uB4DC\uC5D0 \uC2E4\uD328\uD55C \uC774\uBBF8\uC9C0\uC758 \uB9C1\uD06C ${deferredLinks}\uAC1C\uB294 '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4'\uAC00 \uC131\uACF5\uD558\uBA74 \uBC14\uAFC9\uB2C8\uB2E4 (\uADF8 \uC0AC\uC774 \uB178\uD2B8\uAC00 \uBC14\uB00C\uBA74 \uB2E4\uC2DC \uBBF8\uB9AC \uBD05\uB2C8\uB2E4).`, 1e4);
    }
    if (failures.length > 0 || skippedNotes.length > 0) {
      console.warn("[a4p-image] \uB4F1\uB85D \uACB0\uACFC:\n" + [...failures, ...skippedNotes].join("\n"));
      new import_obsidian8.Notice("\uC2E4\uD328\xB7\uAC74\uB108\uB700 \uBAA9\uB85D\uC740 \uAC1C\uBC1C\uC790 \uCF58\uC194\uC5D0 \uAE30\uB85D\uD588\uC2B5\uB2C8\uB2E4.", 8e3);
    }
    return { uploaded, reused, failures, changedNotes, replaced, skippedNotes, deferredLinks };
  } catch (e) {
    notice.hide();
    new import_obsidian8.Notice(`\uB4F1\uB85D \uC911\uB2E8: ${e instanceof Error ? e.message : String(e)}`, 8e3);
    return { uploaded, reused, failures: [...failures, String(e)], changedNotes: 0, replaced: 0, skippedNotes: [], deferredLinks: 0 };
  }
}
async function mapPool(items, limit, fn) {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}

// src/gallery-view.ts
var import_obsidian18 = require("obsidian");

// src/insert.ts
var import_obsidian9 = require("obsidian");
var lastMarkdownView = null;
function registerEditorTracker(plugin) {
  const app = plugin.app;
  const seed = app.workspace.getActiveViewOfType(import_obsidian9.MarkdownView);
  if (seed)
    lastMarkdownView = seed;
  plugin.registerEvent(
    app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf && leaf.view instanceof import_obsidian9.MarkdownView) {
        lastMarkdownView = leaf.view;
      }
    })
  );
}
function findTargetMarkdownView(app) {
  const leaves = app.workspace.getLeavesOfType("markdown");
  if (lastMarkdownView) {
    const stillOpen = leaves.some((l) => l.view === lastMarkdownView);
    if (stillOpen)
      return lastMarkdownView;
    lastMarkdownView = null;
  }
  const active = app.workspace.getActiveViewOfType(import_obsidian9.MarkdownView);
  if (active)
    return active;
  for (const leaf of leaves) {
    if (leaf.view instanceof import_obsidian9.MarkdownView)
      return leaf.view;
  }
  return null;
}
function insertAtEditor(app, text) {
  var _a, _b;
  const view = findTargetMarkdownView(app);
  if (!view) {
    new import_obsidian9.Notice("\uC774\uBBF8\uC9C0\uB97C \uC0BD\uC785\uD560 \uB9C8\uD06C\uB2E4\uC6B4 \uB178\uD2B8\uB97C \uBA3C\uC800 \uC5F4\uC5B4\uC8FC\uC138\uC694.");
    return false;
  }
  const editor = view.editor;
  editor.replaceRange(text, editor.getCursor());
  new import_obsidian9.Notice(`${(_b = (_a = view.file) == null ? void 0 : _a.basename) != null ? _b : "\uB178\uD2B8"}\uC5D0 \uC0BD\uC785\uD588\uC2B5\uB2C8\uB2E4.`);
  return true;
}

// src/preview-modal.ts
var import_obsidian17 = require("obsidian");

// src/commands.ts
var import_obsidian13 = require("obsidian");

// src/unused.ts
var REPORT_TAG = "a4p-image-report";
function hasReportTag(tags) {
  if (!tags)
    return false;
  return tags.some((t) => t.replace(/^#/, "") === REPORT_TAG);
}
function classifyUnused(input) {
  const entryByLocalPath = /* @__PURE__ */ new Map();
  for (const e of input.entries) {
    if (e.localPath)
      entryByLocalPath.set(e.localPath, e);
  }
  const fullyUnused = [];
  const orphanedBackups = [];
  for (const img of input.images) {
    if (input.resolvedTargets.has(img.path))
      continue;
    const entry = entryByLocalPath.get(img.path);
    if (entry) {
      if (entry.status !== "uploaded")
        continue;
      if (!input.urlsInVault.has(entry.url))
        orphanedBackups.push(entry);
    } else {
      fullyUnused.push(img);
    }
  }
  const cloudOrphans = input.entries.filter(
    (e) => e.status === "uploaded" && !e.localPath && !input.urlsInVault.has(e.url)
  );
  const unusedAttachments = input.attachments.filter(
    (a) => !input.resolvedTargets.has(a.path)
  );
  return { fullyUnused, orphanedBackups, cloudOrphans, unusedAttachments };
}
function buildReportMarkdown(report, now) {
  const dateStr2 = now.toISOString().slice(0, 10);
  const lines = [
    "---",
    "tags:",
    `  - ${REPORT_TAG}`,
    "---",
    "",
    `# \uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uB9AC\uD3EC\uD2B8 (${dateStr2})`,
    "",
    "> [!info] \uC774 \uB9AC\uD3EC\uD2B8\uB294 \uC815\uBCF4 \uC81C\uACF5\uC6A9\uC785\uB2C8\uB2E4. \uC5B4\uB5A4 \uD30C\uC77C\uB3C4 \uC790\uB3D9\uC73C\uB85C \uC0AD\uC81C\xB7\uC774\uB3D9\uB418\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.",
    "> \uC815\uB9AC\uD558\uB824\uBA74 \uBA85\uB839 \uD314\uB808\uD2B8\uC5D0\uC11C **A4P Image: \uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uD734\uC9C0\uD1B5 \uC774\uB3D9**\uC744 \uC2E4\uD589\uD574 \uC9C1\uC811 \uC120\uD0DD\xB7\uC2B9\uC778\uD558\uC138\uC694.",
    ""
  ];
  lines.push(`## A. \uC644\uC804 \uBBF8\uC0AC\uC6A9 \uB85C\uCEEC \uC774\uBBF8\uC9C0 (${report.fullyUnused.length}\uAC1C)`);
  lines.push("", "\uC5B4\uB5A4 \uB178\uD2B8\uB3C4 \uCC38\uC870\uD558\uC9C0 \uC54A\uACE0, \uC5C5\uB85C\uB4DC \uAE30\uB85D\uB3C4 \uC5C6\uB294 \uC774\uBBF8\uC9C0\uC785\uB2C8\uB2E4.", "");
  if (report.fullyUnused.length > 0) {
    lines.push("| \uD30C\uC77C | \uD06C\uAE30 |", "| --- | --- |");
    for (const img of report.fullyUnused) {
      lines.push(`| [[${img.path}]] | ${formatBytes(img.size)} |`);
    }
  } else {
    lines.push("_\uC5C6\uC74C_");
  }
  lines.push("");
  lines.push(`## B. \uB178\uD2B8\uC5D0\uC11C URL\uC774 \uC0AC\uB77C\uC9C4 \uB85C\uCEEC \uBC31\uC5C5 (${report.orphanedBackups.length}\uAC1C)`);
  lines.push(
    "",
    "\uD074\uB77C\uC6B0\uB4DC\uC5D0 \uC5C5\uB85C\uB4DC\uD588\uC9C0\uB9CC \uC774\uC81C \uC5B4\uB5A4 \uB178\uD2B8\uC5D0\uB3C4 \uD574\uB2F9 URL\uC774 \uC5C6\uB294 \uBC31\uC5C5 \uD30C\uC77C\uC785\uB2C8\uB2E4. \uB178\uD2B8\uC5D0\uC11C \uC774\uBBF8\uC9C0\uB97C \uC9C0\uC6E0\uB2E4\uBA74 \uC815\uB9AC \uB300\uC0C1\uC77C \uC218 \uC788\uC2B5\uB2C8\uB2E4.",
    ""
  );
  if (report.orphanedBackups.length > 0) {
    lines.push("| \uD30C\uC77C | \uD06C\uAE30 | \uC5C5\uB85C\uB4DC\uC77C | URL |", "| --- | --- | --- | --- |");
    for (const e of report.orphanedBackups) {
      const uploaded = e.uploadedAt ? new Date(e.uploadedAt).toISOString().slice(0, 10) : "-";
      lines.push(`| [[${e.localPath}]] | ${formatBytes(e.size)} | ${uploaded} | ${e.url} |`);
    }
  } else {
    lines.push("_\uC5C6\uC74C_");
  }
  lines.push("");
  lines.push(`## C. R2\uC5D0\uB9CC \uB0A8\uC740 \uACE0\uC544 \uAC1D\uCCB4 (${report.cloudOrphans.length}\uAC1C)`);
  lines.push(
    "",
    "\uB85C\uCEEC \uBC31\uC5C5\uC774 \uC5C6\uACE0 \uC5B4\uB5A4 \uB178\uD2B8\uC5D0\uC11C\uB3C4 URL\uC744 \uC4F0\uC9C0 \uC54A\uB294 \uD074\uB77C\uC6B0\uB4DC \uAC1D\uCCB4\uC785\uB2C8\uB2E4. **\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0 \uD734\uC9C0\uD1B5 \uC774\uB3D9** \uBA85\uB839\uC5D0\uC11C \uC120\uD0DD\xB7\uC774\uC911 \uD655\uC778 \uD6C4 R2\uC5D0\uC11C \uC0AD\uC81C\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.",
    ""
  );
  if (report.cloudOrphans.length > 0) {
    lines.push("| \uD0A4 | \uD06C\uAE30 | \uC5C5\uB85C\uB4DC\uC77C | URL |", "| --- | --- | --- | --- |");
    for (const e of report.cloudOrphans) {
      const uploaded = e.uploadedAt ? new Date(e.uploadedAt).toISOString().slice(0, 10) : "-";
      lines.push(`| \`${e.r2Key}\` | ${formatBytes(e.size)} | ${uploaded} | ${e.url} |`);
    }
  } else {
    lines.push("_\uC5C6\uC74C_");
  }
  lines.push("");
  lines.push(`## D. \uB178\uD2B8\uC5D0 \uC5F0\uACB0\uB418\uC9C0 \uC54A\uC740 \uCCA8\uBD80 \uD30C\uC77C (${report.unusedAttachments.length}\uAC1C)`);
  lines.push(
    "",
    "\uC5B4\uB5A4 \uB178\uD2B8\uB3C4 \uB9C1\uD06C\xB7\uC784\uBCA0\uB4DC\uD558\uC9C0 \uC54A\uB294 \uC774\uBBF8\uC9C0 \uC678 \uCCA8\uBD80 \uD30C\uC77C\uC785\uB2C8\uB2E4 (\uCE94\uBC84\uC2A4\uC5D0\uC11C \uC4F0\uB294 \uD30C\uC77C\uC740 \uC81C\uC678). \uC815\uB9AC \uC2DC \uBCFC\uD2B8 .trash/\uB85C\uB9CC \uC774\uB3D9\uD569\uB2C8\uB2E4.",
    ""
  );
  if (report.unusedAttachments.length > 0) {
    lines.push("| \uD30C\uC77C | \uD06C\uAE30 |", "| --- | --- |");
    for (const a of report.unusedAttachments) {
      lines.push(`| [[${a.path}]] | ${formatBytes(a.size)} |`);
    }
  } else {
    lines.push("_\uC5C6\uC74C_");
  }
  lines.push("");
  return lines.join("\n");
}

// src/trash-modal.ts
var import_obsidian12 = require("obsidian");

// src/delete-plan.ts
function buildDeletePlan(items, r2Configured) {
  const planned = [];
  const blocked = [];
  for (const item of items) {
    const entry = item.entry;
    const needsR2 = !!entry && entry.status === "uploaded" && !!entry.r2Key;
    const localPath = entry ? entry.localPath : item.path;
    if (needsR2 && !r2Configured) {
      if (localPath) {
        planned.push({ item, deleteR2: false, trashLocal: true, removeEntry: false, localOnlyFallback: true });
      } else {
        blocked.push({ item, reason: "R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uC11C\uBC84 \uAC1D\uCCB4\uB97C \uC0AD\uC81C\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4." });
      }
      continue;
    }
    planned.push({
      item,
      deleteR2: needsR2,
      trashLocal: !!localPath,
      removeEntry: !!entry
    });
  }
  return {
    items: planned,
    blocked,
    r2Count: planned.filter((p) => p.deleteR2).length,
    localCount: planned.filter((p) => p.trashLocal).length
  };
}
function localPathOf(planned) {
  return planned.item.entry ? planned.item.entry.localPath : planned.item.path;
}

// src/delete.ts
var import_obsidian10 = require("obsidian");
async function executeDeletePlan(plugin, plan) {
  const failures = [];
  let done = 0;
  for (const planned of plan.items) {
    const entry = planned.item.entry;
    if (planned.deleteR2 && entry) {
      const shared = plugin.manifestStore.all().some((e) => e.id !== entry.id && e.r2Key === entry.r2Key);
      if (!shared) {
        try {
          await plugin.r2.deleteObject(entry.r2Key);
        } catch (e) {
          failures.push({
            path: planned.item.path,
            stage: "r2",
            error: e instanceof Error ? e.message : String(e)
          });
          continue;
        }
      }
    }
    if (planned.trashLocal) {
      const localPath = localPathOf(planned);
      const file = localPath ? plugin.app.vault.getAbstractFileByPath(localPath) : null;
      if (file instanceof import_obsidian10.TFile) {
        try {
          await plugin.app.vault.trash(file, false);
        } catch (e) {
          failures.push({
            path: planned.item.path,
            stage: "local",
            error: e instanceof Error ? e.message : String(e)
          });
        }
      }
    }
    if (planned.removeEntry && entry) {
      plugin.manifestStore.remove(entry.id);
    }
    done++;
  }
  await plugin.manifestStore.flush();
  plugin.refreshGalleryViews();
  let msg = `${done}\uAC1C \uD56D\uBAA9 \uC815\uB9AC \uC644\uB8CC`;
  if (plan.r2Count > 0)
    msg += ` (\uC11C\uBC84 \uC0AD\uC81C ${plan.r2Count}\uAC1C \uD3EC\uD568)`;
  msg += ".";
  if (failures.length > 0) {
    msg += ` \uC2E4\uD328 ${failures.length}\uAC74 (\uCF58\uC194 \uCC38\uACE0).`;
    console.error(
      "[a4p-image] \uC0AD\uC81C \uC2E4\uD328:\n" + failures.map((f) => `${f.path} [${f.stage}]: ${f.error}`).join("\n")
    );
  }
  new import_obsidian10.Notice(msg, 8e3);
  return { done, failures };
}

// src/thumb.ts
var import_obsidian11 = require("obsidian");
function attachmentIconFor(ext) {
  const e = ext.toLowerCase();
  if (["mp3", "m4a", "wav", "ogg", "flac"].includes(e))
    return "file-audio";
  if (["mp4", "mov", "webm", "mkv", "avi"].includes(e))
    return "file-video";
  if (["zip", "7z", "rar", "gz"].includes(e))
    return "file-archive";
  if (["xls", "xlsx", "csv"].includes(e))
    return "file-spreadsheet";
  if (["pdf", "doc", "docx", "ppt", "pptx", "hwp", "hwpx", "epub"].includes(e))
    return "file-text";
  return "paperclip";
}
function resolveImageSrc(app, localPath, url) {
  if (localPath) {
    const file = app.vault.getAbstractFileByPath(localPath);
    if (file instanceof import_obsidian11.TFile)
      return app.vault.getResourcePath(file);
  }
  return url || null;
}
function renderThumb(app, parent, source, opts = {}) {
  const wrap = parent.createDiv({
    cls: `a4p-image-trash-thumb${opts.small ? " a4p-image-trash-thumb--sm" : ""}`
  });
  if (source.icon) {
    (0, import_obsidian11.setIcon)(wrap.createSpan({ cls: "a4p-image-trash-thumb-fallback" }), source.icon);
    return wrap;
  }
  const src = resolveImageSrc(app, source.localPath, source.url);
  if (!src) {
    (0, import_obsidian11.setIcon)(wrap.createSpan({ cls: "a4p-image-trash-thumb-fallback" }), "image-off");
    wrap.title = "\uBBF8\uB9AC\uBCF4\uAE30\uB97C \uD45C\uC2DC\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4";
    return wrap;
  }
  const img = wrap.createEl("img");
  img.src = src;
  img.alt = source.name;
  img.addEventListener("error", () => {
    wrap.empty();
    (0, import_obsidian11.setIcon)(wrap.createSpan({ cls: "a4p-image-trash-thumb-fallback" }), "image-off");
    wrap.title = "\uC774\uBBF8\uC9C0\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4";
  });
  wrap.addClass("is-zoomable");
  wrap.title = "\uD074\uB9AD\uD558\uBA74 \uD06C\uAC8C \uBD05\uB2C8\uB2E4";
  wrap.addEventListener("click", (evt) => {
    evt.stopPropagation();
    new ImageZoomModal(app, source).open();
  });
  return wrap;
}
var ImageZoomModal = class extends import_obsidian11.Modal {
  constructor(app, source) {
    super(app);
    this.source = source;
  }
  onOpen() {
    this.modalEl.addClass("a4p-img-preview-host");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-img-preview");
    const imgWrap = contentEl.createDiv({ cls: "a4p-img-preview-imgwrap" });
    const src = resolveImageSrc(this.app, this.source.localPath, this.source.url);
    if (src) {
      const img = imgWrap.createEl("img");
      img.src = src;
      img.alt = this.source.name;
    } else {
      (0, import_obsidian11.setIcon)(imgWrap.createSpan({ cls: "a4p-image-trash-thumb-fallback" }), "image-off");
    }
    const body = contentEl.createDiv({ cls: "a4p-img-preview-body" });
    body.createDiv({ cls: "a4p-img-preview-name", text: this.source.name });
    body.createDiv({ cls: "a4p-img-preview-sub", text: formatBytes(this.source.size) });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/trash-modal.ts
function keyOf(item) {
  var _a, _b;
  return (_b = (_a = item.entry) == null ? void 0 : _a.id) != null ? _b : item.path;
}
function nameOf(path) {
  const i = path.lastIndexOf("/");
  return i >= 0 ? path.slice(i + 1) : path;
}
function extOf2(path) {
  const name = nameOf(path);
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1) : "";
}
function thumbSourceOf(cand) {
  var _a, _b;
  const localPath = cand.entry ? cand.entry.localPath : cand.path;
  const source = {
    localPath,
    url: (_b = (_a = cand.entry) == null ? void 0 : _a.url) != null ? _b : null,
    name: nameOf(cand.path),
    size: cand.size
  };
  if (cand.kind === "unused-attachment")
    source.icon = attachmentIconFor(extOf2(cand.path));
  return source;
}
function dateStr(ms) {
  if (!ms)
    return null;
  return new Date(ms).toLocaleDateString("ko-KR", { dateStyle: "medium" });
}
var SECTIONS = [
  {
    kind: "fully-unused",
    title: "\uC644\uC804 \uBBF8\uC0AC\uC6A9 \uB85C\uCEEC \uC774\uBBF8\uC9C0",
    desc: "\uC5B4\uB5A4 \uB178\uD2B8\uB3C4 \uC774 \uD30C\uC77C\uC744 \uCC38\uC870\uD558\uC9C0 \uC54A\uACE0, \uD074\uB77C\uC6B0\uB4DC \uC5C5\uB85C\uB4DC \uAE30\uB85D\uB3C4 \uC5C6\uC2B5\uB2C8\uB2E4.",
    treat: () => "\uC815\uB9AC \uC2DC \uB85C\uCEEC \uD30C\uC77C\uB9CC \uBCFC\uD2B8 .trash/\uB85C \uC774\uB3D9\uD569\uB2C8\uB2E4 \u2014 \uC5B8\uC81C\uB4E0 \uBCF5\uAD6C\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4."
  },
  {
    kind: "orphaned-backup",
    title: "\uB178\uD2B8\uC5D0\uC11C URL\uC774 \uC0AC\uB77C\uC9C4 \uBC31\uC5C5",
    desc: "R2\uC5D0 \uC5C5\uB85C\uB4DC\uB410\uC9C0\uB9CC \uC774\uC81C \uC5B4\uB5A4 \uB178\uD2B8\uC5D0\uB3C4 \uD574\uB2F9 URL\uC774 \uB0A8\uC544 \uC788\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4 (\uB178\uD2B8\uC5D0\uC11C \uC774\uBBF8\uC9C0\uB97C \uC9C0\uC6B4 \uD754\uC801).",
    treat: (r2Ok) => r2Ok ? "\uC815\uB9AC \uC2DC \uC11C\uBC84(R2) \uC6D0\uBCF8\uC740 \uC601\uAD6C \uC0AD\uC81C\uB418\uACE0(\uBCF5\uAD6C \uBD88\uAC00), \uB85C\uCEEC \uBC31\uC5C5\uC740 .trash/\uB85C \uC774\uB3D9\uD569\uB2C8\uB2E4(\uBCF5\uAD6C \uAC00\uB2A5)." : "R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uC815\uB9AC \uC2DC \uB85C\uCEEC \uBC31\uC5C5\uB9CC .trash/\uB85C \uC774\uB3D9\uD569\uB2C8\uB2E4 (\uC11C\uBC84 \uAC1D\uCCB4\xB7\uAC24\uB7EC\uB9AC \uAE30\uB85D \uC720\uC9C0)."
  },
  {
    kind: "cloud-orphan",
    title: "\uC11C\uBC84\uC5D0\uB9CC \uB0A8\uC740 \uACE0\uC544 \uAC1D\uCCB4",
    desc: "\uB85C\uCEEC \uBC31\uC5C5\uC774 \uC5C6\uACE0, \uC5B4\uB5A4 \uB178\uD2B8\uC5D0\uC11C\uB3C4 URL\uC744 \uC4F0\uC9C0 \uC54A\uB294 \uD074\uB77C\uC6B0\uB4DC \uAC1D\uCCB4\uC785\uB2C8\uB2E4.",
    treat: () => "\uC815\uB9AC \uC2DC R2 \uC11C\uBC84\uC5D0\uC11C \uC601\uAD6C \uC0AD\uC81C\uB429\uB2C8\uB2E4 \u2014 \uBCF5\uAD6C\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4."
  },
  {
    kind: "unused-attachment",
    title: "\uB178\uD2B8\uC5D0 \uC5F0\uACB0\uB418\uC9C0 \uC54A\uC740 \uCCA8\uBD80 \uD30C\uC77C",
    desc: "\uC5B4\uB5A4 \uB178\uD2B8\uB3C4 \uB9C1\uD06C\xB7\uC784\uBCA0\uB4DC\uD558\uC9C0 \uC54A\uB294 \uC774\uBBF8\uC9C0 \uC678 \uCCA8\uBD80(PDF\xB7\uC624\uB514\uC624 \uB4F1)\uC785\uB2C8\uB2E4. \uCE94\uBC84\uC2A4\uC5D0\uC11C \uC4F0\uB294 \uD30C\uC77C\uC740 \uC81C\uC678\uD588\uC2B5\uB2C8\uB2E4.",
    treat: () => "\uC815\uB9AC \uC2DC \uB85C\uCEEC \uD30C\uC77C\uB9CC \uBCFC\uD2B8 .trash/\uB85C \uC774\uB3D9\uD569\uB2C8\uB2E4 \u2014 \uC5B8\uC81C\uB4E0 \uBCF5\uAD6C\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4. (\uC11C\uBC84\xB7\uAC24\uB7EC\uB9AC\uC640 \uBB34\uAD00)"
  }
];
var TrashSelectModal = class extends import_obsidian12.Modal {
  constructor(app, plugin, candidates) {
    super(app);
    this.plugin = plugin;
    this.candidates = candidates;
    this.selected = /* @__PURE__ */ new Set();
    this.proceedBtn = null;
  }
  onOpen() {
    this.modalEl.addClass("a4p-image-trash-host");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uC815\uB9AC" });
    contentEl.createEl("p", {
      cls: "a4p-image-trash-lead",
      text: `\uBBF8\uC0AC\uC6A9\uC73C\uB85C \uD310\uC815\uB41C \uD56D\uBAA9 ${this.candidates.length}\uAC1C\uC785\uB2C8\uB2E4. \uC378\uB124\uC77C\uC744 \uD074\uB9AD\uD558\uBA74 \uD06C\uAC8C \uBCFC \uC218 \uC788\uACE0, \u25BE\uB97C \uD3BC\uCE58\uBA74 \uD310\uC815 \uADFC\uAC70\uC640 \uCC98\uB9AC \uB0B4\uC6A9\uC744 \uD655\uC778\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4.`
    });
    contentEl.createEl("p", {
      cls: "a4p-image-trash-warning",
      text: "\uC120\uD0DD\uD55C \uD56D\uBAA9\uB9CC \uC815\uB9AC\uB418\uBA70, \uC2E4\uD589 \uC804 \uCD5C\uC885 \uD655\uC778\uC744 \uD55C \uBC88 \uB354 \uAC70\uCE69\uB2C8\uB2E4. \uC11C\uBC84(R2) \uC0AD\uC81C\uAC00 \uD3EC\uD568\uB41C \uD56D\uBAA9\uC740 \uBD89\uC740 \uB760\uB85C \uD45C\uC2DC\uB429\uB2C8\uB2E4."
    });
    const r2Ok = this.plugin.r2.isConfigured();
    const listEl = contentEl.createDiv({ cls: "a4p-image-plan-list a4p-image-trash-list" });
    const allCheckboxes = [];
    const globalRow = listEl.createDiv({ cls: "a4p-image-trash-selectall" });
    const globalCb = globalRow.createEl("input", { type: "checkbox" });
    globalRow.createSpan({ text: "\uBAA8\uB450 \uC120\uD0DD" });
    globalCb.addEventListener("change", () => {
      for (const cb of allCheckboxes) {
        cb.checked = globalCb.checked;
        cb.dispatchEvent(new Event("change"));
      }
    });
    for (const spec of SECTIONS) {
      const group = this.candidates.filter((c) => c.kind === spec.kind);
      if (group.length === 0)
        continue;
      this.renderSection(listEl, spec, group, r2Ok, allCheckboxes);
    }
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    const cancelBtn = buttons.createEl("button", { text: "\uCDE8\uC18C" });
    cancelBtn.addEventListener("click", () => this.close());
    this.proceedBtn = buttons.createEl("button", { text: "\uC120\uD0DD \uD56D\uBAA9 \uC815\uB9AC\u2026", cls: "mod-warning" });
    this.proceedBtn.addEventListener("click", () => {
      if (this.selected.size === 0) {
        new import_obsidian12.Notice("\uC120\uD0DD\uB41C \uD56D\uBAA9\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.");
        return;
      }
      const picked = this.candidates.filter((c) => this.selected.has(keyOf(c)));
      this.close();
      new TrashConfirmModal(this.app, this.plugin, picked).open();
    });
  }
  updateProceedLabel() {
    if (!this.proceedBtn)
      return;
    this.proceedBtn.setText(
      this.selected.size > 0 ? `\uC120\uD0DD \uD56D\uBAA9 \uC815\uB9AC (${this.selected.size}\uAC1C)\u2026` : "\uC120\uD0DD \uD56D\uBAA9 \uC815\uB9AC\u2026"
    );
  }
  renderSection(parent, spec, group, r2Ok, allCheckboxes) {
    const section = parent.createDiv({ cls: "a4p-image-trash-section" });
    const header = section.createDiv({ cls: "a4p-image-trash-section-head" });
    const sectionCb = header.createEl("input", { type: "checkbox" });
    sectionCb.title = "\uC774 \uBD84\uB958 \uBAA8\uB450 \uC120\uD0DD";
    header.createSpan({ cls: "a4p-image-trash-section-title", text: spec.title });
    header.createSpan({ cls: "a4p-image-trash-count", text: String(group.length) });
    section.createDiv({ cls: "a4p-image-trash-section-desc", text: spec.desc });
    section.createDiv({ cls: "a4p-image-trash-section-treat", text: spec.treat(r2Ok) });
    const sectionCheckboxes = [];
    sectionCb.addEventListener("change", () => {
      for (const cb of sectionCheckboxes) {
        cb.checked = sectionCb.checked;
        cb.dispatchEvent(new Event("change"));
      }
    });
    for (const cand of group) {
      const cb = this.renderItem(section, cand, r2Ok);
      sectionCheckboxes.push(cb);
      allCheckboxes.push(cb);
    }
  }
  /** 항목 카드 — [체크박스][썸네일][이름·메타][배지][▾], 펼치면 판정 근거 + 처리 상세 */
  renderItem(parent, cand, r2Ok) {
    var _a, _b;
    const serverDelete = r2Ok && ((_a = cand.entry) == null ? void 0 : _a.status) === "uploaded" && !!cand.entry.r2Key;
    const item = parent.createDiv({
      cls: `a4p-image-trash-item ${serverDelete ? "is-server" : "is-local"}`
    });
    const row = item.createDiv({ cls: "a4p-image-trash-row" });
    const cb = row.createEl("input", { type: "checkbox" });
    cb.addEventListener("change", () => {
      if (cb.checked)
        this.selected.add(keyOf(cand));
      else
        this.selected.delete(keyOf(cand));
      item.toggleClass("is-selected", cb.checked);
      this.updateProceedLabel();
    });
    cb.addEventListener("click", (evt) => evt.stopPropagation());
    renderThumb(this.app, row, thumbSourceOf(cand));
    const info = row.createDiv({ cls: "a4p-image-trash-info" });
    info.createDiv({ cls: "a4p-image-trash-name", text: nameOf(cand.path) });
    const metaParts = [formatBytes(cand.size)];
    const uploaded = dateStr((_b = cand.entry) == null ? void 0 : _b.uploadedAt);
    if (uploaded)
      metaParts.push(`\uC5C5\uB85C\uB4DC ${uploaded}`);
    info.createDiv({ cls: "a4p-image-trash-meta", text: metaParts.join(" \xB7 ") });
    if (serverDelete) {
      row.createSpan({ cls: "a4p-image-badge-server", text: "\uC11C\uBC84 \uC0AD\uC81C" });
    }
    const toggleBtn = row.createEl("button", { cls: "a4p-image-trash-toggle" });
    toggleBtn.title = "\uD310\uC815 \uADFC\uAC70\xB7\uCC98\uB9AC \uB0B4\uC6A9 \uBCF4\uAE30";
    (0, import_obsidian12.setIcon)(toggleBtn, "chevron-down");
    const detail = item.createDiv({ cls: "a4p-image-trash-detail" });
    this.renderDetail(detail, cand, serverDelete);
    toggleBtn.addEventListener("click", (evt) => {
      evt.stopPropagation();
      item.toggleClass("is-open", !item.hasClass("is-open"));
    });
    row.addEventListener("click", () => {
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event("change"));
    });
    return cb;
  }
  detailRow(parent, icon, text) {
    const row = parent.createDiv({ cls: "a4p-image-trash-detail-row" });
    (0, import_obsidian12.setIcon)(row.createSpan({ cls: "a4p-image-trash-detail-icon" }), icon);
    row.createSpan({ text });
    return row;
  }
  renderDetail(parent, cand, serverDelete) {
    var _a, _b;
    parent.createDiv({ cls: "a4p-image-trash-detail-title", text: "\uAE68\uC9C4 \uC5F0\uACB0" });
    if (cand.kind === "fully-unused" || cand.kind === "unused-attachment") {
      this.detailRow(
        parent,
        "unlink",
        cand.kind === "unused-attachment" ? "\uB9C1\uD06C\xB7\uC784\uBCA0\uB4DC\uD558\uB294 \uB178\uD2B8 \uC5C6\uC74C (\uCE94\uBC84\uC2A4 \uC0AC\uC6A9\uCC98\uB3C4 \uC5C6\uC74C)" : "\uCC38\uC870\uD558\uB294 \uB178\uD2B8 \uC5C6\uC74C \u2014 \uC704\uD0A4\uB9C1\uD06C 0\uAC1C \xB7 \uC5C5\uB85C\uB4DC \uAE30\uB85D \uC5C6\uC74C"
      );
      this.detailRow(parent, "file-question", `\uC804\uCCB4 \uACBD\uB85C: ${cand.path}`);
      if (cand.kind === "unused-attachment") {
        const row = parent.createDiv({ cls: "a4p-image-trash-detail-row" });
        (0, import_obsidian12.setIcon)(row.createSpan({ cls: "a4p-image-trash-detail-icon" }), "external-link");
        const link = row.createEl("a", { text: "\uD30C\uC77C \uC5F4\uC5B4\uC11C \uD655\uC778", cls: "a4p-image-trash-detail-link" });
        link.addEventListener("click", (evt) => {
          evt.preventDefault();
          evt.stopPropagation();
          this.close();
          void this.app.workspace.openLinkText(cand.path, "", false);
        });
      }
    } else {
      this.detailRow(
        parent,
        "unlink",
        cand.kind === "cloud-orphan" ? "\uB85C\uCEEC \uBC31\uC5C5 \uC5C6\uC74C \xB7 \uC774 URL\uC744 \uC4F0\uB294 \uB178\uD2B8 \uC5C6\uC74C" : "\uC774 \uC774\uBBF8\uC9C0\uC758 URL\uC744 \uC4F0\uB294 \uB178\uD2B8 \uC5C6\uC74C (\uC704\uD0A4\uB9C1\uD06C \uCC38\uC870\uB3C4 \uC5C6\uC74C)"
      );
      const sourceNote = (_a = cand.entry) == null ? void 0 : _a.sourceNote;
      if (sourceNote) {
        const row = parent.createDiv({ cls: "a4p-image-trash-detail-row" });
        (0, import_obsidian12.setIcon)(row.createSpan({ cls: "a4p-image-trash-detail-icon" }), "file-text");
        row.createSpan({ text: "\uC6D0\uB798 \uC0BD\uC785\uB41C \uB178\uD2B8: " });
        if (this.app.vault.getAbstractFileByPath(sourceNote)) {
          const link = row.createEl("a", { text: sourceNote, cls: "a4p-image-trash-detail-link" });
          link.addEventListener("click", (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            this.close();
            void this.app.workspace.openLinkText(sourceNote, "", false);
          });
        } else {
          row.createSpan({ cls: "a4p-image-trash-detail-muted", text: `${sourceNote} (\uC0AD\uC81C\uB428)` });
        }
      }
      if ((_b = cand.entry) == null ? void 0 : _b.url) {
        this.detailRow(parent, "link", cand.entry.url);
      }
    }
    parent.createDiv({ cls: "a4p-image-trash-detail-title", text: "\uCC98\uB9AC \uBC29\uBC95" });
    if (cand.kind === "fully-unused") {
      this.detailRow(parent, "trash-2", "\uC815\uB9AC \uC2DC: \uB85C\uCEEC \uD30C\uC77C\uC744 \uBCFC\uD2B8 .trash/\uB85C \uC774\uB3D9 (\uC5B8\uC81C\uB4E0 \uBCF5\uAD6C \uAC00\uB2A5)");
      this.detailRow(parent, "lightbulb", "\uACC4\uC18D \uC4F0\uB824\uBA74: \uB178\uD2B8\uC5D0 ![[\uD30C\uC77C\uBA85]]\uC73C\uB85C \uC784\uBCA0\uB4DC\uD558\uBA74 '\uC0AC\uC6A9 \uC911'\uC73C\uB85C \uBCF4\uD638\uB429\uB2C8\uB2E4");
    } else if (cand.kind === "unused-attachment") {
      this.detailRow(parent, "trash-2", "\uC815\uB9AC \uC2DC: \uB85C\uCEEC \uD30C\uC77C\uC744 \uBCFC\uD2B8 .trash/\uB85C \uC774\uB3D9 (\uC5B8\uC81C\uB4E0 \uBCF5\uAD6C \uAC00\uB2A5) \u2014 \uC11C\uBC84 \uC5C5\uB85C\uB4DC\uC640 \uBB34\uAD00");
      this.detailRow(parent, "lightbulb", "\uACC4\uC18D \uC4F0\uB824\uBA74: \uB178\uD2B8\uC5D0 [[\uD30C\uC77C\uBA85]] \uB9C1\uD06C \uB610\uB294 ![[\uD30C\uC77C\uBA85]] \uC784\uBCA0\uB4DC\uB97C \uCD94\uAC00\uD558\uBA74 '\uC0AC\uC6A9 \uC911'\uC73C\uB85C \uBCF4\uD638\uB429\uB2C8\uB2E4");
    } else if (cand.kind === "orphaned-backup") {
      if (serverDelete) {
        this.detailRow(parent, "trash-2", "\uC815\uB9AC \uC2DC: \uC11C\uBC84(R2) \uC6D0\uBCF8 \uC601\uAD6C \uC0AD\uC81C(\uBCF5\uAD6C \uBD88\uAC00) + \uB85C\uCEEC \uBC31\uC5C5 .trash/ \uC774\uB3D9(\uBCF5\uAD6C \uAC00\uB2A5) + \uAC24\uB7EC\uB9AC \uAE30\uB85D \uC81C\uAC70");
      } else {
        this.detailRow(parent, "trash-2", "\uC815\uB9AC \uC2DC: \uB85C\uCEEC \uBC31\uC5C5\uB9CC .trash/\uB85C \uC774\uB3D9 (\uC11C\uBC84 \uAC1D\uCCB4\xB7\uAC24\uB7EC\uB9AC \uAE30\uB85D \uC720\uC9C0)");
      }
      this.detailRow(parent, "lightbulb", "\uACC4\uC18D \uC4F0\uB824\uBA74: \uAC24\uB7EC\uB9AC\uC5D0\uC11C \uC774 \uC774\uBBF8\uC9C0\uB97C \uB178\uD2B8\uC5D0 \uC0BD\uC785\uD558\uC138\uC694 \u2014 URL\uC774 \uB178\uD2B8\uC5D0 \uC788\uC73C\uBA74 '\uC0AC\uC6A9 \uC911'\uC73C\uB85C \uBCF4\uD638\uB429\uB2C8\uB2E4");
    } else {
      this.detailRow(parent, "trash-2", "\uC815\uB9AC \uC2DC: R2 \uC11C\uBC84\uC5D0\uC11C \uC601\uAD6C \uC0AD\uC81C (\uBCF5\uAD6C \uBD88\uAC00) + \uAC24\uB7EC\uB9AC \uAE30\uB85D \uC81C\uAC70");
      this.detailRow(parent, "lightbulb", "\uACC4\uC18D \uC4F0\uB824\uBA74: \uAC24\uB7EC\uB9AC\uC5D0\uC11C \uC774 \uC774\uBBF8\uC9C0\uB97C \uB178\uD2B8\uC5D0 \uC0BD\uC785\uD558\uC138\uC694 \u2014 \uC0BD\uC785 \uD6C4\uC5D0\uB294 \uBBF8\uC0AC\uC6A9 \uD6C4\uBCF4\uC5D0\uC11C \uBE60\uC9D1\uB2C8\uB2E4");
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var TrashConfirmModal = class extends import_obsidian12.Modal {
  constructor(app, plugin, items) {
    super(app);
    this.plugin = plugin;
    this.items = items;
  }
  onOpen() {
    this.modalEl.addClass("a4p-image-trash-host");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uCD5C\uC885 \uD655\uC778" });
    const plan = buildDeletePlan(this.items, this.plugin.r2.isConfigured());
    const localOnly = plan.items.filter((p) => p.trashLocal && !p.deleteR2);
    const withServer = plan.items.filter((p) => p.deleteR2);
    const renderGroup = (title, cls, group) => {
      if (group.length === 0)
        return;
      contentEl.createEl("p", { cls, text: title });
      const listEl = contentEl.createDiv({ cls: "a4p-image-plan-list" });
      for (const p of group) {
        const row = listEl.createDiv({ cls: "a4p-image-trash-confirm-row" });
        renderThumb(this.app, row, thumbSourceOf(p.item), { small: true });
        row.createSpan({ cls: "a4p-image-trash-confirm-name", text: nameOf(p.item.path) });
        row.createSpan({ cls: "a4p-image-trash-meta", text: formatBytes(p.item.size) });
      }
    };
    renderGroup(`\uBCFC\uD2B8 .trash/ \uC774\uB3D9 ${localOnly.length}\uAC1C (\uBCF5\uAD6C \uAC00\uB2A5)`, "", localOnly);
    renderGroup(
      `\u26A0\uFE0F \uC11C\uBC84(R2)\uC5D0 \uC62C\uB77C\uAC00 \uC788\uB294 \uC774\uBBF8\uC9C0 \uC601\uAD6C \uC0AD\uC81C ${withServer.length}\uAC1C (\uBCF5\uAD6C \uBD88\uAC00)` + (withServer.some((p) => p.trashLocal) ? " \u2014 \uB85C\uCEEC \uBC31\uC5C5\uC740 .trash/\uB85C \uC774\uB3D9" : ""),
      "a4p-image-trash-warning",
      withServer
    );
    if (plan.items.some((p) => p.localOnlyFallback)) {
      contentEl.createEl("p", {
        text: "\uC77C\uBD80 \uD56D\uBAA9\uC740 R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uB85C\uCEEC \uC774\uB3D9\uB9CC \uC218\uD589\uB429\uB2C8\uB2E4 (\uC11C\uBC84 \uAC1D\uCCB4\xB7\uAC24\uB7EC\uB9AC \uAE30\uB85D \uC720\uC9C0)."
      });
    }
    if (plan.blocked.length > 0) {
      contentEl.createEl("p", {
        cls: "a4p-image-trash-warning",
        text: `\uC81C\uC678 ${plan.blocked.length}\uAC1C: ${plan.blocked[0].reason}`
      });
    }
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    const cancelBtn = buttons.createEl("button", { text: "\uCDE8\uC18C" });
    cancelBtn.addEventListener("click", () => this.close());
    const confirmBtn = buttons.createEl("button", {
      text: `${plan.items.length}\uAC1C \uC815\uB9AC \uC2E4\uD589`,
      cls: "mod-warning"
    });
    confirmBtn.disabled = plan.items.length === 0;
    confirmBtn.addEventListener("click", () => {
      confirmBtn.disabled = true;
      void executeDeletePlan(this.plugin, plan).then(() => this.close());
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/commands.ts
async function runRetryCommand(plugin) {
  if (!plugin.r2.isConfigured()) {
    new import_obsidian13.Notice("R2 \uC124\uC815\uC774 \uC644\uB8CC\uB418\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uC124\uC815\uC5D0\uC11C R2 \uC815\uBCF4\uB97C \uBA3C\uC800 \uC785\uB825\uD558\uC138\uC694.");
    return;
  }
  const result = await plugin.uploader.retryPending();
  if (result.retried === 0) {
    new import_obsidian13.Notice("\uC7AC\uC2DC\uB3C4\uD560 \uC2E4\uD328\xB7\uB300\uAE30 \uC5C5\uB85C\uB4DC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
    return;
  }
  let msg = `\uC7AC\uC2DC\uB3C4 \uC644\uB8CC \u2014 \uC131\uACF5 ${result.succeeded}/${result.retried}`;
  if (result.links.applied > 0)
    msg += ` \xB7 \uB9C1\uD06C ${result.links.applied}\uAC1C\uB97C \uACF5\uAC1C URL\uB85C \uBC14\uAFC8`;
  if (result.failed.length > 0) {
    msg += `, \uC2E4\uD328 ${result.failed.length}\uAC74 (\uCF58\uC194 \uCC38\uACE0)`;
    console.error("[a4p-image] \uC7AC\uC2DC\uB3C4 \uC2E4\uD328:\n" + result.failed.join("\n"));
  }
  new import_obsidian13.Notice(msg, 8e3);
  if (result.links.deferred.length > 0) {
    new import_obsidian13.Notice(`\uB9C1\uD06C ${result.links.deferred.length}\uAC74\uC740 \uB178\uD2B8\uC5D0 \uC800\uC7A5\uB418\uC9C0 \uC54A\uC740 \uD3B8\uC9D1\uC774 \uC788\uC5B4 \uB2E4\uC74C \uC7AC\uC2DC\uB3C4 \uB54C \uBC14\uAFC9\uB2C8\uB2E4.`, 8e3);
  }
  if (result.links.dropped.length > 0) {
    new import_obsidian13.Notice(`\uB9C1\uD06C \uC791\uC5C5 ${result.links.dropped.length}\uAC74\uC740 \uB178\uD2B8\uAC00 \uBC14\uB00C\uC5B4 \uAC74\uB108\uB6F0\uC5C8\uC2B5\uB2C8\uB2E4 (\uCF58\uC194 \uCC38\uACE0).`, 8e3);
    console.warn("[a4p-image] \uAC74\uB108\uB6F4 \uB9C1\uD06C \uC791\uC5C5:\n" + result.links.dropped.join("\n"));
  }
  if (result.legacyNotes.length > 0) {
    new import_obsidian13.Notice(
      `0.2.x \uB54C \uAE30\uB85D\uC774\uB77C \uB9C1\uD06C \uBCC0\uACBD \uBC94\uC704\uB97C \uC54C \uC218 \uC5C6\uB294 \uB178\uD2B8 ${result.legacyNotes.length}\uAC1C\uB294 \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uADF8 \uB178\uD2B8\uC5D0\uC11C '\uD604\uC7AC \uB178\uD2B8\uC758 \uB85C\uCEEC \uC774\uBBF8\uC9C0 \u2192 \uD074\uB77C\uC6B0\uB4DC \uBCC0\uD658'\uC73C\uB85C \uBBF8\uB9AC \uBCF4\uACE0 \uBC14\uAFB8\uC138\uC694.`,
      12e3
    );
    console.info("[a4p-image] \uB9C1\uD06C\uB97C \uC9C1\uC811 \uD655\uC778\uD560 \uB178\uD2B8:\n" + result.legacyNotes.join("\n"));
  }
}
function isReportNote(app, path) {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof import_obsidian13.TFile))
    return false;
  const cache = app.metadataCache.getFileCache(file);
  return !!cache && hasReportTag((0, import_obsidian13.getAllTags)(cache));
}
async function findImageUsages(app, entry) {
  const usages = /* @__PURE__ */ new Set();
  if (entry.localPath) {
    for (const [mdPath, links] of Object.entries(app.metadataCache.resolvedLinks)) {
      if (links[entry.localPath] && !isReportNote(app, mdPath))
        usages.add(mdPath);
    }
  }
  if (entry.url) {
    for (const md of app.vault.getMarkdownFiles()) {
      if (usages.has(md.path) || isReportNote(app, md.path))
        continue;
      const content = await app.vault.cachedRead(md);
      if (content.includes(entry.url))
        usages.add(md.path);
    }
  }
  return [...usages];
}
async function collectCanvasTargets(app) {
  var _a;
  const targets = /* @__PURE__ */ new Set();
  const canvases = app.vault.getFiles().filter((f) => f.extension === "canvas");
  for (const canvas of canvases) {
    try {
      const data = JSON.parse(await app.vault.cachedRead(canvas));
      for (const node of (_a = data.nodes) != null ? _a : []) {
        if (node.file)
          targets.add(node.file);
      }
    } catch (e) {
    }
  }
  return targets;
}
async function collectUnusedInput(plugin) {
  const { app } = plugin;
  const entries = plugin.manifestStore.all();
  const images = app.vault.getFiles().filter((f) => isImageExt(f.extension, plugin.settings.imageExtensions)).map((f) => ({ path: f.path, size: f.stat.size }));
  const attachmentExts = plugin.settings.includeAttachments ? plugin.settings.attachmentExtensions.map((e) => e.toLowerCase()) : [];
  const attachments = app.vault.getFiles().filter(
    (f) => attachmentExts.includes(f.extension.toLowerCase()) && !isImageExt(f.extension, plugin.settings.imageExtensions)
  ).map((f) => ({ path: f.path, size: f.stat.size }));
  const resolvedTargets = /* @__PURE__ */ new Set();
  for (const [mdPath, links] of Object.entries(app.metadataCache.resolvedLinks)) {
    if (isReportNote(app, mdPath))
      continue;
    for (const target of Object.keys(links))
      resolvedTargets.add(target);
  }
  for (const target of await collectCanvasTargets(app))
    resolvedTargets.add(target);
  const urlsInVault = /* @__PURE__ */ new Set();
  const urls = entries.map((e) => e.url).filter(Boolean);
  if (urls.length > 0) {
    const origins = [...new Set(urls.map((u) => {
      var _a;
      return (_a = u.match(/^https?:\/\/[^/]+/)) == null ? void 0 : _a[0];
    }).filter((o) => !!o))];
    const mdFiles = app.vault.getMarkdownFiles();
    for (const md of mdFiles) {
      if (isReportNote(app, md.path))
        continue;
      const content = await app.vault.cachedRead(md);
      if (origins.length > 0 && !origins.some((o) => content.includes(o)))
        continue;
      for (const url of urls) {
        if (!urlsInVault.has(url) && content.includes(url))
          urlsInVault.add(url);
      }
    }
  }
  return { images, attachments, resolvedTargets, entries, urlsInVault };
}
async function runUnusedReportCommand(plugin) {
  const notice = new import_obsidian13.Notice("\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\uB97C \uBD84\uC11D\uD558\uB294 \uC911\u2026", 0);
  try {
    const input = await collectUnusedInput(plugin);
    const report = classifyUnused(input);
    const markdown = buildReportMarkdown(report, /* @__PURE__ */ new Date());
    const folder = plugin.settings.reportFolder.trim();
    if (folder && !plugin.app.vault.getAbstractFileByPath((0, import_obsidian13.normalizePath)(folder))) {
      await plugin.app.vault.createFolder((0, import_obsidian13.normalizePath)(folder));
    }
    const stamp = /* @__PURE__ */ new Date();
    const name = `\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uB9AC\uD3EC\uD2B8 ${stamp.toISOString().slice(0, 10)} ${String(stamp.getHours()).padStart(2, "0")}${String(stamp.getMinutes()).padStart(2, "0")}`;
    const path = (0, import_obsidian13.normalizePath)(folder ? `${folder}/${name}.md` : `${name}.md`);
    const file = await plugin.app.vault.create(path, markdown);
    notice.hide();
    const total = report.fullyUnused.length + report.orphanedBackups.length + report.cloudOrphans.length + report.unusedAttachments.length;
    new import_obsidian13.Notice(`\uB9AC\uD3EC\uD2B8 \uC0DD\uC131 \uC644\uB8CC \u2014 \uBBF8\uC0AC\uC6A9 \uD6C4\uBCF4 ${total}\uAC1C (${path})`, 8e3);
    await plugin.app.workspace.getLeaf(false).openFile(file);
  } catch (e) {
    notice.hide();
    new import_obsidian13.Notice(`\uB9AC\uD3EC\uD2B8 \uC0DD\uC131 \uC2E4\uD328: ${e instanceof Error ? e.message : String(e)}`, 8e3);
  }
}
async function runTrashUnusedCommand(plugin) {
  const notice = new import_obsidian13.Notice("\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\uB97C \uBD84\uC11D\uD558\uB294 \uC911\u2026", 0);
  let candidates;
  let skippedCloudOrphans = 0;
  try {
    const input = await collectUnusedInput(plugin);
    const report = classifyUnused(input);
    const r2Ok = plugin.r2.isConfigured();
    candidates = [
      ...report.fullyUnused.map((img) => ({
        entry: null,
        path: img.path,
        size: img.size,
        reason: "\uC644\uC804 \uBBF8\uC0AC\uC6A9 \u2014 \uB85C\uCEEC\uB9CC \uD734\uC9C0\uD1B5 \uC774\uB3D9",
        kind: "fully-unused"
      })),
      ...report.orphanedBackups.filter((e) => e.localPath).map((e) => ({
        entry: e,
        path: e.localPath,
        size: e.size,
        reason: r2Ok && e.status === "uploaded" ? "URL\uC774 \uB178\uD2B8\uC5D0\uC11C \uC0AC\uB77C\uC9C4 \uBC31\uC5C5 \u2014 \uB85C\uCEEC \uC774\uB3D9 + \uC11C\uBC84 \uC601\uAD6C \uC0AD\uC81C" : "URL\uC774 \uB178\uD2B8\uC5D0\uC11C \uC0AC\uB77C\uC9C4 \uBC31\uC5C5 \u2014 \uB85C\uCEEC\uB9CC \uC774\uB3D9",
        kind: "orphaned-backup"
      })),
      // R2에만 남은 고아 객체 — R2 설정이 있어야 삭제 가능
      ...r2Ok ? report.cloudOrphans.map((e) => ({
        entry: e,
        path: e.r2Key,
        size: e.size,
        reason: "\uC11C\uBC84\uC5D0\uB9CC \uB0A8\uC740 \uACE0\uC544 \uAC1D\uCCB4 \u2014 R2\uC5D0\uC11C \uC601\uAD6C \uC0AD\uC81C",
        kind: "cloud-orphan"
      })) : [],
      // 이미지 외 첨부 — 항상 로컬 .trash/ 이동만 (서버·매니페스트와 무관)
      ...report.unusedAttachments.map((a) => ({
        entry: null,
        path: a.path,
        size: a.size,
        reason: "\uB178\uD2B8\uC5D0 \uC5F0\uACB0\uB418\uC9C0 \uC54A\uC740 \uCCA8\uBD80 \u2014 \uB85C\uCEEC\uB9CC \uD734\uC9C0\uD1B5 \uC774\uB3D9",
        kind: "unused-attachment"
      }))
    ];
    if (!r2Ok)
      skippedCloudOrphans = report.cloudOrphans.length;
  } finally {
    notice.hide();
  }
  if (skippedCloudOrphans > 0) {
    new import_obsidian13.Notice(`R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uC11C\uBC84 \uACE0\uC544 \uAC1D\uCCB4 ${skippedCloudOrphans}\uAC1C\uB294 \uBAA9\uB85D\uC5D0\uC11C \uC81C\uC678\uD588\uC2B5\uB2C8\uB2E4.`, 8e3);
  }
  if (candidates.length === 0) {
    new import_obsidian13.Notice("\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uD30C\uC77C\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.");
    return;
  }
  new TrashSelectModal(plugin.app, plugin, candidates).open();
}

// src/delete-modal.ts
var import_obsidian14 = require("obsidian");
var DeleteImageModal = class extends import_obsidian14.Modal {
  constructor(app, plugin, entry, onDeleted) {
    super(app);
    this.plugin = plugin;
    this.entry = entry;
    this.onDeleted = onDeleted;
  }
  entryName() {
    var _a;
    const path = (_a = this.entry.localPath) != null ? _a : this.entry.r2Key;
    const i = path.lastIndexOf("/");
    return i >= 0 ? path.slice(i + 1) : path;
  }
  onOpen() {
    var _a;
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uC774\uBBF8\uC9C0 \uC0AD\uC81C" });
    const head = contentEl.createDiv({ cls: "a4p-image-trash-confirm-row" });
    renderThumb(this.app, head, {
      localPath: this.entry.localPath,
      url: (_a = this.entry.url) != null ? _a : null,
      name: this.entryName(),
      size: this.entry.size
    });
    head.createSpan({ cls: "a4p-image-trash-confirm-name", text: this.entryName() });
    head.createSpan({ cls: "a4p-image-trash-meta", text: formatBytes(this.entry.size) });
    contentEl.createEl("p", { text: "\uC0AD\uC81C\uD558\uAE30 \uC804\uC5D0 \uC0AC\uC6A9\uCC98\uB97C \uD655\uC778\uD569\uB2C8\uB2E4." });
    const warnSlot = contentEl.createDiv();
    const usageBox = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    const loading = usageBox.createDiv({ cls: "a4p-image-plan-item" });
    (0, import_obsidian14.setIcon)(loading.createSpan(), "loader-2");
    loading.createSpan({ text: " \uC0AC\uC6A9 \uC911\uC778 \uB178\uD2B8\uB97C \uC2A4\uCE94\uD558\uB294 \uC911\u2026" });
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    const cancelBtn = buttons.createEl("button", { text: "\uCDE8\uC18C" });
    cancelBtn.addEventListener("click", () => this.close());
    const nextBtn = buttons.createEl("button", { text: "\uC0AD\uC81C \uACC4\uC18D\u2026", cls: "mod-warning" });
    nextBtn.disabled = true;
    void findImageUsages(this.app, this.entry).then((usages) => {
      usageBox.empty();
      if (usages.length === 0) {
        usageBox.createDiv({
          cls: "a4p-image-plan-item",
          text: "\uC774 \uC774\uBBF8\uC9C0\uB97C \uC0AC\uC6A9\uD558\uB294 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4."
        });
      } else {
        warnSlot.createEl("p", {
          cls: "a4p-image-trash-warning",
          text: `\u26A0\uFE0F \uC774 \uC774\uBBF8\uC9C0\uB97C \uC0AC\uC6A9\uD558\uB294 \uB178\uD2B8 ${usages.length}\uAC1C\uC758 \uB9C1\uD06C\uAC00 \uAE68\uC9D1\uB2C8\uB2E4!`
        });
        for (const path of usages) {
          usageBox.createDiv({ cls: "a4p-image-plan-item", text: path });
        }
      }
      nextBtn.disabled = false;
      nextBtn.addEventListener("click", () => {
        this.close();
        new DeleteImageFinalModal(this.app, this.plugin, this.entry, usages.length, this.onDeleted).open();
      });
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var DeleteImageFinalModal = class extends import_obsidian14.Modal {
  constructor(app, plugin, entry, usageCount, onDeleted) {
    super(app);
    this.plugin = plugin;
    this.entry = entry;
    this.usageCount = usageCount;
    this.onDeleted = onDeleted;
  }
  onOpen() {
    var _a;
    const { contentEl } = this;
    contentEl.empty();
    const item = {
      entry: this.entry,
      path: (_a = this.entry.localPath) != null ? _a : this.entry.r2Key,
      size: this.entry.size,
      reason: "\uAC24\uB7EC\uB9AC\uC5D0\uC11C \uC0AD\uC81C"
    };
    const plan = buildDeletePlan([item], this.plugin.r2.isConfigured());
    if (plan.blocked.length > 0) {
      contentEl.createEl("h3", { text: "\uC0AD\uC81C\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4" });
      contentEl.createEl("p", { text: plan.blocked[0].reason });
      contentEl.createEl("p", { text: "\uC124\uC815\uC5D0\uC11C R2 \uC815\uBCF4\uB97C \uC785\uB825\uD55C \uB4A4 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694." });
      const buttons2 = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
      const closeBtn = buttons2.createEl("button", { text: "\uB2EB\uAE30" });
      closeBtn.addEventListener("click", () => this.close());
      return;
    }
    contentEl.createEl("h3", { text: "\uCD5C\uC885 \uD655\uC778 \u2014 \uC815\uB9D0 \uC0AD\uC81C\uD560\uAE4C\uC694?" });
    const planned = plan.items[0];
    const listEl = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    if (planned.deleteR2) {
      const row = listEl.createDiv({ cls: "a4p-image-plan-item a4p-image-danger" });
      row.setText("\uC11C\uBC84(R2)\uC5D0 \uC62C\uB77C\uAC00 \uC788\uB294 \uC774\uBBF8\uC9C0\uAC00 \uC601\uAD6C \uC0AD\uC81C\uB429\uB2C8\uB2E4 \u2014 \uBCF5\uAD6C\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.");
    }
    if (planned.localOnlyFallback) {
      listEl.createDiv({
        cls: "a4p-image-plan-item",
        text: "R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uC11C\uBC84 \uAC1D\uCCB4\uB294 \uB0A8\uC2B5\uB2C8\uB2E4 \u2014 \uB85C\uCEEC \uBC31\uC5C5\uB9CC \uC774\uB3D9\uD558\uACE0 \uAC24\uB7EC\uB9AC \uAE30\uB85D\uC740 \uC720\uC9C0\uB429\uB2C8\uB2E4."
      });
    }
    if (planned.trashLocal) {
      listEl.createDiv({
        cls: "a4p-image-plan-item",
        text: "\uB85C\uCEEC \uBC31\uC5C5\uC740 \uBCFC\uD2B8 .trash/ \uD3F4\uB354\uB85C \uC774\uB3D9\uD569\uB2C8\uB2E4 (\uBCF5\uAD6C \uAC00\uB2A5)."
      });
    }
    if (planned.removeEntry) {
      listEl.createDiv({
        cls: "a4p-image-plan-item",
        text: "\uAC24\uB7EC\uB9AC(\uB9E4\uB2C8\uD398\uC2A4\uD2B8) \uAE30\uB85D\uC774 \uC81C\uAC70\uB429\uB2C8\uB2E4."
      });
    }
    if (this.usageCount > 0) {
      contentEl.createEl("p", {
        cls: "a4p-image-trash-warning",
        text: `\u26A0\uFE0F \uB178\uD2B8 ${this.usageCount}\uAC1C\uC5D0\uC11C \uC774 \uC774\uBBF8\uC9C0 \uB9C1\uD06C\uAC00 \uAE68\uC9D1\uB2C8\uB2E4.`
      });
    }
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    const cancelBtn = buttons.createEl("button", { text: "\uCDE8\uC18C" });
    cancelBtn.addEventListener("click", () => this.close());
    const confirmBtn = buttons.createEl("button", { text: "\uC0AD\uC81C \uC2E4\uD589", cls: "mod-warning" });
    confirmBtn.addEventListener("click", () => {
      confirmBtn.disabled = true;
      void executeDeletePlan(this.plugin, plan).then((result) => {
        var _a2;
        this.close();
        if (result.failures.length === 0)
          (_a2 = this.onDeleted) == null ? void 0 : _a2.call(this);
      });
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/collision-plan.ts
var COLLIDED_HINT = "\uC8FC\uC18C \uACB9\uCE68 \u2014 0.2.x \uB54C \uB2E4\uB978 \uC774\uBBF8\uC9C0\uC640 \uAC19\uC740 R2 \uC8FC\uC18C\uC5D0 \uC62C\uB77C\uAC00 \uB2E4\uB978 \uADF8\uB9BC\uC774 \uBCF4\uC77C \uC218 \uC788\uC2B5\uB2C8\uB2E4. \uBA85\uB839 '\uC8FC\uC18C\uAC00 \uACB9\uCE5C \uC774\uBBF8\uC9C0 \uBCF5\uAD6C'\uB85C \uACE0\uCE58\uC138\uC694.";
var COLLIDED_INSERT_REFUSED = "\uC774 \uC774\uBBF8\uC9C0\uC758 \uC8FC\uC18C\uB294 0.2.x \uB54C \uB2E4\uB978 \uC774\uBBF8\uC9C0\uC640 \uACB9\uCCD0 \uB2E4\uB978 \uADF8\uB9BC\uC744 \uBCF4\uC5EC \uC904 \uC218 \uC788\uC5B4 \uB123\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uBA85\uB839 '\uC8FC\uC18C\uAC00 \uACB9\uCE5C \uC774\uBBF8\uC9C0 \uBCF5\uAD6C'\uB85C \uBA3C\uC800 \uACE0\uCE58\uC138\uC694.";
var uploadedOrder = (e) => {
  var _a;
  return (_a = e.uploadedAt) != null ? _a : e.createdAt;
};
function findCollisionGroups(entries, contentId) {
  var _a;
  const byKey = /* @__PURE__ */ new Map();
  for (const e of entries) {
    if (!e.r2Key || e.status !== "uploaded")
      continue;
    const list = (_a = byKey.get(e.r2Key)) != null ? _a : [];
    list.push(e);
    byKey.set(e.r2Key, list);
  }
  const groups = [];
  for (const [r2Key, list] of byKey) {
    if (list.length < 2 || new Set(list.map(contentId)).size < 2)
      continue;
    const sorted = [...list].sort((a, b) => uploadedOrder(a) - uploadedOrder(b) || a.createdAt - b.createdAt);
    const urls = [...new Set(sorted.map((e) => e.url).filter(Boolean))].reverse();
    groups.push({ r2Key, url: sorted[sorted.length - 1].url, urls, entries: sorted });
  }
  return groups.sort((a, b) => a.r2Key.localeCompare(b.r2Key));
}
function planMembers(group, evidence, remoteHash) {
  return group.entries.map((e) => {
    const ev = evidence.get(e.id);
    if (remoteHash && (ev == null ? void 0 : ev.localHash) === remoteHash)
      return { kind: "owner", entryId: e.id };
    if (!ev || ev.localHash === null) {
      return { kind: "unrecoverable", entryId: e.id, reason: "\uB85C\uCEEC \uC6D0\uBCF8\uC774 \uC5C6\uC5B4 \uC774 \uADF8\uB9BC\uC744 \uB418\uC0B4\uB9B4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4." };
    }
    if (!ev.localIsOriginal) {
      return { kind: "unrecoverable", entryId: e.id, reason: "\uB85C\uCEEC \uD30C\uC77C\uC774 \uC5C5\uB85C\uB4DC \uB4A4 \uBC14\uB010 \uAC83 \uAC19\uC544 \uC790\uB3D9\uC73C\uB85C \uC62C\uB9AC\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4." };
    }
    return { kind: "reupload", entryId: e.id };
  });
}
function codeRanges(text) {
  var _a, _b;
  const ranges = [];
  const fence = /^( {0,3})(`{3,}|~{3,})[^\n]*$/gm;
  let open = null;
  for (const m of text.matchAll(fence)) {
    const at = (_a = m.index) != null ? _a : 0;
    const marker = m[2];
    if (!open) {
      open = { start: at, marker };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && m[0].trim() === marker) {
      ranges.push([open.start, at + m[0].length]);
      open = null;
    }
  }
  if (open)
    ranges.push([open.start, text.length]);
  const inFence = (i) => ranges.some(([a, b]) => i >= a && i < b);
  for (const m of text.matchAll(/``[^\n]+?``|`[^`\n]+`/g)) {
    const at = (_b = m.index) != null ? _b : 0;
    if (!inFence(at))
      ranges.push([at, at + m[0].length]);
  }
  return ranges;
}
var lineAt = (text, offset) => {
  let line = 1;
  for (let i = 0; i < offset; i++)
    if (text.charCodeAt(i) === 10)
      line++;
  return line;
};
var URL_CHAR = /[A-Za-z0-9%._~\-/?#=&+]/;
function findUrlOccurrences(text, urls) {
  var _a;
  const code = codeRanges(text);
  const inCode = (i) => code.some(([a, b]) => i >= a && i < b);
  const wanted = new Set(urls.filter(Boolean));
  const out = [];
  const taken = /* @__PURE__ */ new Set();
  const image = /!\[([^\]\n]*)\]\(\s*(<)?([^)\s>]+)>?(?:\s+"[^"\n]*")?\s*\)/g;
  for (const m of text.matchAll(image)) {
    const target = m[3];
    if (!wanted.has(target))
      continue;
    const at = (_a = m.index) != null ? _a : 0;
    if (inCode(at))
      continue;
    const start = at + m[0].indexOf(target, 2 + m[1].length);
    taken.add(start);
    out.push({ start, end: start + target.length, url: target, kind: "image", alt: m[1], line: lineAt(text, start) });
  }
  for (const url of wanted) {
    let from = 0;
    for (; ; ) {
      const start = text.indexOf(url, from);
      if (start < 0)
        break;
      from = start + url.length;
      if (taken.has(start) || inCode(start))
        continue;
      const next = text.charAt(start + url.length);
      if (next && URL_CHAR.test(next))
        continue;
      out.push({ start, end: start + url.length, url, kind: "other", alt: null, line: lineAt(text, start) });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
var normalizeName = (s) => s.normalize("NFC").trim().toLowerCase();
var stem = (name) => {
  var _a;
  const base = (_a = name.split("/").pop()) != null ? _a : name;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
};
function memberNames(entry) {
  const names = /* @__PURE__ */ new Set();
  if (entry.localPath)
    names.add(stem(entry.localPath));
  if (entry.name)
    names.add(stem(entry.name));
  return [...names].filter(Boolean);
}
function guessTarget(alt, members) {
  if (!alt)
    return null;
  const pipe = alt.lastIndexOf("|");
  const head = pipe >= 0 && /^\s*\d+(x\d+)?\s*$/.test(alt.slice(pipe + 1)) ? alt.slice(0, pipe).replace(/\\$/, "") : alt;
  const key = normalizeName(head);
  if (!key)
    return null;
  const hits = members.filter((m) => m.names.some((n) => normalizeName(n) === key));
  return hits.length === 1 ? hits[0].entryId : null;
}

// src/collision-modal.ts
var import_obsidian16 = require("obsidian");

// src/collision-repair.ts
var import_obsidian15 = require("obsidian");
async function fetchFirst(plugin, urls) {
  for (const url of urls) {
    const got = await plugin.r2.fetchPublic(url);
    if (got)
      return got;
  }
  return null;
}
async function scanCollisions(plugin) {
  var _a, _b, _c;
  const { manifestStore, app, uploader } = plugin;
  const groups = findCollisionGroups(manifestStore.all(), contentIdOf);
  const scanned = [];
  for (const group of groups) {
    const remoteBytes = await fetchFirst(plugin, group.urls);
    const remoteHash = remoteBytes ? await sha256Hex(remoteBytes) : null;
    const evidence = /* @__PURE__ */ new Map();
    const bytesOf = /* @__PURE__ */ new Map();
    for (const entry of group.entries) {
      const file = entry.localPath ? app.vault.getAbstractFileByPath(entry.localPath) : null;
      if (!(file instanceof import_obsidian15.TFile)) {
        evidence.set(entry.id, { localHash: null, localIsOriginal: false });
        continue;
      }
      const buf = await app.vault.readBinary(file);
      const hash = await sha256Hex(buf);
      bytesOf.set(entry.id, buf);
      evidence.set(entry.id, { localHash: hash, localIsOriginal: uploader.isLocalOriginal(entry, file, hash) });
    }
    const plans = planMembers(group, evidence, remoteHash);
    const members = group.entries.map((entry, i) => {
      var _a2, _b2, _c2;
      return {
        entry,
        plan: plans[i],
        name: fileNameOf(entry),
        localHash: (_b2 = (_a2 = evidence.get(entry.id)) == null ? void 0 : _a2.localHash) != null ? _b2 : null,
        bytes: (_c2 = bytesOf.get(entry.id)) != null ? _c2 : null
      };
    });
    const owner = members.find((m) => m.plan.kind === "owner");
    scanned.push({ group, remoteBytes, remoteHash, ownerId: (_a = owner == null ? void 0 : owner.entry.id) != null ? _a : null, members, links: [], others: [] });
  }
  const notes = /* @__PURE__ */ new Map();
  if (scanned.length === 0)
    return { groups: scanned, notes };
  const urlToGroup = /* @__PURE__ */ new Map();
  for (const g of scanned)
    for (const url of g.group.urls)
      urlToGroup.set(url, g);
  const allUrls = [...urlToGroup.keys()];
  for (const md of app.vault.getMarkdownFiles()) {
    const cached = await app.vault.cachedRead(md);
    if (!allUrls.some((u) => cached.includes(u)))
      continue;
    const text = await app.vault.read(md);
    const occs = findUrlOccurrences(text, allUrls);
    if (occs.length === 0)
      continue;
    notes.set(md.path, text);
    const lines = text.split("\n");
    for (const occ of occs) {
      const g = urlToGroup.get(occ.url);
      if (!g)
        continue;
      const candidates = g.members.filter((m) => m.plan.kind !== "unrecoverable").map((m) => ({ entryId: m.entry.id, names: memberNames(m.entry) }));
      const guessed = occ.kind === "image" ? guessTarget(occ.alt, candidates) : null;
      const guessedPlan = (_b = g.members.find((m) => m.entry.id === guessed)) == null ? void 0 : _b.plan.kind;
      const link = {
        id: `${md.path}#${occ.start}`,
        notePath: md.path,
        occ,
        context: ((_c = lines[occ.line - 1]) != null ? _c : "").trim().slice(0, 200),
        // 주인을 가리키면 이미 맞는 그림 — 그대로 둔다
        defaultTarget: guessed && guessedPlan === "reupload" ? guessed : null
      };
      (occ.kind === "image" ? g.links : g.others).push(link);
    }
  }
  return { groups: scanned, notes };
}
function defaultChoices(scan) {
  const reupload = /* @__PURE__ */ new Set();
  const targets = /* @__PURE__ */ new Map();
  for (const g of scan.groups) {
    for (const m of g.members)
      if (m.plan.kind === "reupload")
        reupload.add(m.entry.id);
    for (const l of g.links)
      if (l.defaultTarget)
        targets.set(l.id, l.defaultTarget);
  }
  return { reupload, targets };
}
async function executeCollisionRepair(plugin, scan, choices) {
  var _a, _b;
  const { manifestStore, app, uploader } = plugin;
  const report = { reuploaded: [], failed: [], linksChanged: 0, notesSkipped: [], groupsSkipped: [] };
  const newUrl = /* @__PURE__ */ new Map();
  for (const g of scan.groups) {
    const nowRemote = await fetchFirst(plugin, g.group.urls);
    const nowHash = nowRemote ? await sha256Hex(nowRemote) : null;
    if (nowHash !== g.remoteHash) {
      report.groupsSkipped.push(g.group.r2Key);
      continue;
    }
    for (const m of g.members) {
      if (m.plan.kind !== "reupload" || !choices.reupload.has(m.entry.id))
        continue;
      const current = manifestStore.get(m.entry.id);
      if (!current || current.r2Key !== g.group.r2Key) {
        report.failed.push({ name: m.name, error: "\uBBF8\uB9AC \uBCF8 \uB4A4 \uAE30\uB85D\uC774 \uBC14\uB00C\uC5B4 \uAC74\uB108\uB701\uB2C8\uB2E4." });
        continue;
      }
      const file = current.localPath ? app.vault.getAbstractFileByPath(current.localPath) : null;
      if (!(file instanceof import_obsidian15.TFile)) {
        report.failed.push({ name: m.name, error: "\uB85C\uCEEC \uC6D0\uBCF8\uC744 \uCC3E\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." });
        continue;
      }
      const buf = await app.vault.readBinary(file);
      if (await sha256Hex(buf) !== m.localHash) {
        report.failed.push({ name: m.name, error: "\uBBF8\uB9AC \uBCF8 \uB4A4 \uB85C\uCEEC \uC6D0\uBCF8\uC774 \uBC14\uB00C\uC5B4 \uAC74\uB108\uB701\uB2C8\uB2E4." });
        continue;
      }
      const res = await uploader.reuploadToNewKey(current, buf);
      if (res.ok) {
        newUrl.set(m.entry.id, res.url);
        report.reuploaded.push({ name: m.name, url: res.url });
      } else {
        report.failed.push({ name: m.name, error: res.error });
      }
    }
    if (g.ownerId && g.remoteHash) {
      const owner = manifestStore.get(g.ownerId);
      if (owner && owner.r2Key === g.group.r2Key && owner.storedHash !== g.remoteHash) {
        manifestStore.update(owner.id, { storedHash: g.remoteHash });
      }
    }
  }
  const byNote = /* @__PURE__ */ new Map();
  for (const g of scan.groups) {
    for (const link of g.links) {
      const target = choices.targets.get(link.id);
      const url = target ? newUrl.get(target) : void 0;
      if (!url)
        continue;
      const list = (_a = byNote.get(link.notePath)) != null ? _a : [];
      list.push({ start: link.occ.start, end: link.occ.end, original: link.occ.url, replacement: url });
      byNote.set(link.notePath, list);
    }
  }
  for (const [path, replacements] of byNote) {
    const note = app.vault.getAbstractFileByPath(path);
    const expected = scan.notes.get(path);
    if (!(note instanceof import_obsidian15.TFile) || expected === void 0) {
      report.notesSkipped.push(path);
      continue;
    }
    const res = await applyToNote(app, note, expected, replacements);
    if (res.status === "applied")
      report.linksChanged += res.count;
    else
      report.notesSkipped.push(path);
  }
  await manifestStore.flush();
  (_b = plugin.refreshGalleryViews) == null ? void 0 : _b.call(plugin);
  return report;
}

// src/collision-modal.ts
async function openCollisionRepair(plugin) {
  if (!plugin.r2.isConfigured()) {
    new import_obsidian16.Notice("R2 \uC124\uC815\uC774 \uC5C6\uC5B4 \uB2E4\uC2DC \uC62C\uB9B4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uC124\uC815\uC5D0\uC11C R2 \uC815\uBCF4\uB97C \uC785\uB825\uD558\uC138\uC694.");
    return;
  }
  const busy = new import_obsidian16.Notice("A4P Image: \uACB9\uCE5C \uC8FC\uC18C\uB97C \uCC3E\uB294 \uC911\u2026", 0);
  let scan;
  try {
    scan = await scanCollisions(plugin);
  } catch (e) {
    new import_obsidian16.Notice(`\uACB9\uCE5C \uC8FC\uC18C\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4: ${e instanceof Error ? e.message : String(e)}`);
    return;
  } finally {
    busy.hide();
  }
  if (scan.groups.length === 0) {
    new import_obsidian16.Notice("\uC8FC\uC18C\uAC00 \uACB9\uCE5C \uC774\uBBF8\uC9C0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
    return;
  }
  new CollisionRepairModal(plugin.app, plugin, scan).open();
}
var lastSegment = (key) => {
  var _a;
  return (_a = key.split("/").pop()) != null ? _a : key;
};
var CollisionRepairModal = class extends import_obsidian16.Modal {
  constructor(app, plugin, scan) {
    super(app);
    this.plugin = plugin;
    this.scan = scan;
    this.objectUrls = [];
    this.running = false;
    this.choices = defaultChoices(scan);
  }
  onOpen() {
    this.modalEl.addClass("a4p-image-collision-modal");
    this.render();
  }
  onClose() {
    this.revoke();
    this.contentEl.empty();
  }
  revoke() {
    for (const u of this.objectUrls)
      URL.revokeObjectURL(u);
    this.objectUrls = [];
  }
  thumb(parent, bytes, mime, alt) {
    const box = parent.createDiv({ cls: "a4p-image-collision-thumb" });
    if (!bytes) {
      box.setText("\uC5C6\uC74C");
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    this.objectUrls.push(url);
    box.createEl("img", { attr: { src: url, alt } });
  }
  render() {
    this.revoke();
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uC8FC\uC18C\uAC00 \uACB9\uCE5C \uC774\uBBF8\uC9C0 \uBCF5\uAD6C" });
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "0.2.x \uB54C \uC11C\uB85C \uB2E4\uB978 \uC774\uBBF8\uC9C0\uAC00 \uAC19\uC740 R2 \uC8FC\uC18C\uC5D0 \uB36E\uC5B4\uC368\uC9C4 \uBB36\uC74C\uC785\uB2C8\uB2E4. \uC9C0\uAE08 \uADF8 \uC8FC\uC18C\uC5D0 \uBCF4\uC774\uB294 \uADF8\uB9BC\uC758 \uC6D0\uBCF8\uC740 \uC8FC\uC18C\uB97C \uADF8\uB300\uB85C \uB450\uACE0, \uB098\uBA38\uC9C0\uB294 \uB85C\uCEEC \uC6D0\uBCF8\uC744 \uC0C8 \uC8FC\uC18C\uB85C \uB2E4\uC2DC \uC62C\uB9BD\uB2C8\uB2E4. \uB178\uD2B8 \uC18D \uB9C1\uD06C\uB294 \uC544\uB798\uC5D0\uC11C \uACE0\uB978 \uADF8\uB9BC\uC73C\uB85C\uB9CC \uBC14\uAFC9\uB2C8\uB2E4. \uC608\uC804 \uC8FC\uC18C\uC758 \uAC1D\uCCB4\uC640 \uB85C\uCEEC \uD30C\uC77C\uC740 \uC9C0\uC6B0\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."
    });
    for (const g of this.scan.groups)
      this.renderGroup(contentEl, g);
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-collision-buttons" });
    this.renderButtons();
  }
  renderGroup(parent, g) {
    var _a, _b, _c, _d;
    const box = parent.createDiv({ cls: "a4p-image-collision-group" });
    box.createEl("h4", { text: `${lastSegment(g.group.r2Key)} \u2014 \uC774\uBBF8\uC9C0 ${g.members.length}\uC7A5\uC774 \uD55C \uC8FC\uC18C\uB97C \uAC19\uC774 \uC500` });
    const now = box.createDiv({ cls: "a4p-image-collision-now" });
    const mime = (_b = (_a = g.members[0]) == null ? void 0 : _a.entry.mime) != null ? _b : "image/webp";
    this.thumb(now, g.remoteBytes, mime, "\uC9C0\uAE08 \uC8FC\uC18C\uC758 \uADF8\uB9BC");
    const owner = g.members.find((m) => m.entry.id === g.ownerId);
    now.createDiv({
      cls: "a4p-image-collision-now-text",
      text: !g.remoteBytes ? "\uC9C0\uAE08 \uC774 \uC8FC\uC18C\uC758 \uADF8\uB9BC\uC744 \uBC1B\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4 \u2014 \uC8FC\uC18C\uB294 \uADF8\uB300\uB85C \uB450\uACE0, \uC6D0\uBCF8\uC774 \uC788\uB294 \uC774\uBBF8\uC9C0\uB294 \uBAA8\uB450 \uC0C8 \uC8FC\uC18C\uB85C \uC62C\uB9BD\uB2C8\uB2E4." : owner ? `\uC9C0\uAE08 \uC774 \uC8FC\uC18C\uC5D0\uB294 '${owner.name}'\uC758 \uADF8\uB9BC\uC774 \uBCF4\uC785\uB2C8\uB2E4. \uC774 \uC774\uBBF8\uC9C0\uB294 \uC8FC\uC18C\uB97C \uADF8\uB300\uB85C \uC501\uB2C8\uB2E4.` : "\uC9C0\uAE08 \uC774 \uC8FC\uC18C\uC758 \uADF8\uB9BC\uACFC \uAC19\uC740 \uB85C\uCEEC \uC6D0\uBCF8\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uC6D0\uBCF8\uC774 \uC788\uB294 \uC774\uBBF8\uC9C0\uB294 \uBAA8\uB450 \uC0C8 \uC8FC\uC18C\uB85C \uC62C\uB9BD\uB2C8\uB2E4."
    });
    const list = box.createDiv({ cls: "a4p-image-plan-list" });
    for (const m of g.members) {
      const row = list.createDiv({ cls: "a4p-image-collision-member" });
      this.thumb(row, m.bytes, m.entry.mime, m.name);
      const info = row.createDiv({ cls: "a4p-image-collision-info" });
      info.createDiv({ text: m.name });
      const meta = info.createDiv({ cls: "dedup" });
      const when = new Date((_c = m.entry.uploadedAt) != null ? _c : m.entry.createdAt).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
      if (m.plan.kind === "owner") {
        meta.setText(`${formatBytes(m.entry.size)} \xB7 ${when} \uC62C\uB9BC \xB7 \uC8FC\uC18C \uADF8\uB300\uB85C (\uC9C0\uAE08 \uBCF4\uC774\uB294 \uADF8\uB9BC)`);
      } else if (m.plan.kind === "unrecoverable") {
        meta.setText(`${formatBytes(m.entry.size)} \xB7 ${when} \uC62C\uB9BC \xB7 ${m.plan.reason}`);
        row.addClass("is-disabled");
      } else {
        const label = info.createEl("label", { cls: "a4p-image-collision-check" });
        const cb = label.createEl("input", { attr: { type: "checkbox" } });
        cb.checked = this.choices.reupload.has(m.entry.id);
        label.appendText(" \uC0C8 \uC8FC\uC18C\uB85C \uB2E4\uC2DC \uC62C\uB9AC\uAE30");
        meta.setText(`${formatBytes(m.entry.size)} \xB7 ${when} \uC62C\uB9BC \xB7 \uB85C\uCEEC \uC6D0\uBCF8 \uD655\uC778\uB428`);
        cb.addEventListener("change", () => {
          if (cb.checked)
            this.choices.reupload.add(m.entry.id);
          else {
            this.choices.reupload.delete(m.entry.id);
            for (const [id, t] of this.choices.targets)
              if (t === m.entry.id)
                this.choices.targets.delete(id);
          }
          this.render();
        });
      }
    }
    if (g.links.length > 0) {
      box.createEl("h5", { text: `\uB178\uD2B8 \uC18D \uB9C1\uD06C ${g.links.length}\uACF3 \u2014 \uAC01 \uB9C1\uD06C\uAC00 \uBCF4\uC5EC \uC904 \uADF8\uB9BC` });
      const links = box.createDiv({ cls: "a4p-image-plan-list" });
      const options = g.members.filter((m) => m.plan.kind === "reupload" && this.choices.reupload.has(m.entry.id));
      for (const link of g.links) {
        const row = links.createDiv({ cls: "a4p-image-collision-link" });
        const info = row.createDiv({ cls: "a4p-image-collision-info" });
        info.createDiv({ text: `${link.notePath} \xB7 ${link.occ.line}\uBC88\uC9F8 \uC904` });
        info.createDiv({ cls: "dedup", text: link.context });
        const select = row.createEl("select", { cls: "dropdown" });
        select.createEl("option", { text: owner ? `\uADF8\uB300\uB85C \uB450\uAE30 ('${owner.name}' \uADF8\uB9BC)` : "\uADF8\uB300\uB85C \uB450\uAE30", attr: { value: "" } });
        for (const m of options)
          select.createEl("option", { text: `'${m.name}'\uC758 \uC0C8 \uC8FC\uC18C\uB85C`, attr: { value: m.entry.id } });
        select.value = (_d = this.choices.targets.get(link.id)) != null ? _d : "";
        select.addEventListener("change", () => {
          if (select.value)
            this.choices.targets.set(link.id, select.value);
          else
            this.choices.targets.delete(link.id);
          this.renderButtons();
        });
      }
    } else {
      box.createEl("p", { cls: "a4p-image-settings-status-line", text: "\uC774 \uC8FC\uC18C\uB97C \uC774\uBBF8\uC9C0\uB85C \uC4F0\uB294 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4." });
    }
    if (g.others.length > 0) {
      const p = box.createEl("p", { cls: "a4p-image-settings-warning" });
      p.setText(
        `\u26A0\uFE0F \uC774\uBBF8\uC9C0\uAC00 \uC544\uB2CC \uD615\uD0DC(\uC77C\uBC18 \uB9C1\uD06C\xB7HTML \uB4F1)\uB85C \uC774 \uC8FC\uC18C\uB97C \uC4F4 \uACF3 ${g.others.length}\uACF3\uC740 \uBC14\uAFB8\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4: ` + g.others.map((o) => `${o.notePath} ${o.occ.line}\uBC88\uC9F8 \uC904`).join(", ")
      );
    }
  }
  renderButtons() {
    const box = this.contentEl.querySelector(".a4p-image-collision-buttons");
    if (!box)
      return;
    box.empty();
    const uploads = [...this.choices.reupload].length;
    const links = [...this.choices.targets.values()].filter((t) => this.choices.reupload.has(t)).length;
    box.createEl("button", { text: "\uCDE8\uC18C" }).addEventListener("click", () => this.close());
    const run = box.createEl("button", { text: `\uC2E4\uD589 \u2014 \uB2E4\uC2DC \uC62C\uB9AC\uAE30 ${uploads}\uAC1C \xB7 \uB9C1\uD06C ${links}\uACF3 \uBC14\uAFB8\uAE30`, cls: "mod-cta" });
    run.disabled = this.running || uploads === 0;
    run.addEventListener("click", () => void this.run());
  }
  async run() {
    if (this.running)
      return;
    this.running = true;
    this.renderButtons();
    let report;
    try {
      report = await executeCollisionRepair(this.plugin, this.scan, this.choices);
    } catch (e) {
      this.running = false;
      new import_obsidian16.Notice(`\uBCF5\uAD6C \uC911 \uC624\uB958: ${e instanceof Error ? e.message : String(e)}`, 1e4);
      this.renderButtons();
      return;
    }
    this.renderReport(report);
  }
  renderReport(r) {
    this.revoke();
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uBCF5\uAD6C \uACB0\uACFC" });
    const ul = contentEl.createEl("ul");
    ul.createEl("li", { text: `\uC0C8 \uC8FC\uC18C\uB85C \uB2E4\uC2DC \uC62C\uB9BC: ${r.reuploaded.length}\uAC1C` });
    ul.createEl("li", { text: `\uB178\uD2B8 \uB9C1\uD06C \uBC14\uAFC8: ${r.linksChanged}\uACF3` });
    for (const f of r.failed)
      ul.createEl("li", { cls: "a4p-image-settings-warning", text: `\u26A0\uFE0F ${f.name}: ${f.error}` });
    for (const p of r.notesSkipped) {
      ul.createEl("li", { cls: "a4p-image-settings-warning", text: `\u26A0\uFE0F ${p}: \uBBF8\uB9AC \uBCF8 \uB4A4 \uBCF8\uBB38\uC774 \uBC14\uB00C\uC5B4 \uB9C1\uD06C\uB97C \uBC14\uAFB8\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uB2E4\uC2DC \uC2E4\uD589\uD574 \uBBF8\uB9AC \uBCF4\uC138\uC694.` });
    }
    for (const k of r.groupsSkipped) {
      ul.createEl("li", { cls: "a4p-image-settings-warning", text: `\u26A0\uFE0F ${lastSegment(k)}: \uC8FC\uC18C\uC758 \uADF8\uB9BC\uC774 \uBBF8\uB9AC \uBCFC \uB54C\uC640 \uB2EC\uB77C \uC190\uB300\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4.` });
    }
    contentEl.createEl("p", { cls: "a4p-image-settings-status-line", text: "\uC608\uC804 \uC8FC\uC18C\uC758 \uAC1D\uCCB4\uC640 \uB85C\uCEEC \uD30C\uC77C\uC740 \uADF8\uB300\uB85C \uC788\uC2B5\uB2C8\uB2E4." });
    const box = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    box.createEl("button", { text: "\uB2EB\uAE30", cls: "mod-cta" }).addEventListener("click", () => this.close());
    new import_obsidian16.Notice(`A4P Image: \uACB9\uCE5C \uC8FC\uC18C \uBCF5\uAD6C \u2014 \uB2E4\uC2DC \uC62C\uB9BC ${r.reuploaded.length}\uAC1C, \uB9C1\uD06C ${r.linksChanged}\uACF3`);
  }
};

// src/preview-modal.ts
var STATUS_LABEL = {
  uploaded: "\uC5C5\uB85C\uB4DC\uB428",
  pending: "\uB300\uAE30 \uC911",
  failed: "\uC2E4\uD328"
};
var ImagePreviewModal = class extends import_obsidian17.Modal {
  constructor(app, plugin, entry) {
    super(app);
    this.plugin = plugin;
    this.entry = entry;
  }
  entryName() {
    return fileNameOf(this.entry);
  }
  onOpen() {
    this.modalEl.addClass("a4p-img-preview-host");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-img-preview");
    const entry = this.entry;
    const name = this.entryName();
    const imgWrap = contentEl.createDiv({ cls: "a4p-img-preview-imgwrap" });
    const img = imgWrap.createEl("img");
    const local = entry.localPath ? this.app.vault.getAbstractFileByPath(entry.localPath) : null;
    img.src = local instanceof import_obsidian17.TFile ? this.app.vault.getResourcePath(local) : entry.url;
    img.alt = name;
    const body = contentEl.createDiv({ cls: "a4p-img-preview-body" });
    body.createDiv({ cls: "a4p-img-preview-name", text: name });
    const subEl = body.createDiv({ cls: "a4p-img-preview-sub" });
    const dateStr2 = new Date(entry.createdAt).toLocaleString("ko-KR", {
      dateStyle: "medium",
      timeStyle: "short"
    });
    const renderSub = (dims) => {
      var _a;
      subEl.empty();
      const parts = [formatBytes(entry.size)];
      if (dims)
        parts.push(dims);
      parts.push(dateStr2);
      subEl.createSpan({ text: parts.join(" \xB7 ") });
      subEl.createSpan({
        cls: `a4p-img-status-pill ${entry.status}`,
        text: (_a = STATUS_LABEL[entry.status]) != null ? _a : entry.status
      });
    };
    renderSub();
    img.addEventListener("load", () => {
      if (img.naturalWidth)
        renderSub(`${img.naturalWidth}\xD7${img.naturalHeight}`);
    });
    if (entry.sourceNote) {
      const noteRow = body.createDiv({ cls: "a4p-img-preview-row" });
      (0, import_obsidian17.setIcon)(noteRow.createSpan({ cls: "a4p-img-preview-row-icon" }), "file-text");
      const noteLink = noteRow.createEl("a", { text: entry.sourceNote, cls: "a4p-img-preview-link" });
      noteLink.addEventListener("click", (evt) => {
        evt.preventDefault();
        this.close();
        void this.app.workspace.openLinkText(entry.sourceNote, "", false);
      });
    }
    if (entry.status === "uploaded") {
      const urlRow = body.createDiv({ cls: "a4p-img-preview-row" });
      (0, import_obsidian17.setIcon)(urlRow.createSpan({ cls: "a4p-img-preview-row-icon" }), "link");
      urlRow.createSpan({ cls: "a4p-img-preview-url", text: entry.url });
    }
    const collided = this.plugin.manifestStore.isCollided(entry);
    if (collided) {
      const warnRow = body.createDiv({ cls: "a4p-img-preview-row a4p-img-preview-warn" });
      (0, import_obsidian17.setIcon)(warnRow.createSpan({ cls: "a4p-img-preview-row-icon" }), "alert-octagon");
      warnRow.createSpan({ text: COLLIDED_HINT });
    }
    const actions = body.createDiv({ cls: "a4p-img-preview-actions" });
    this.actionButton(actions, "plus", "\uC5D0\uB514\uD130\uC5D0 \uC0BD\uC785", { cta: true }, () => {
      if (entry.status !== "uploaded") {
        new import_obsidian17.Notice("\uC544\uC9C1 \uC5C5\uB85C\uB4DC\uB418\uC9C0 \uC54A\uC740 \uC774\uBBF8\uC9C0\uC785\uB2C8\uB2E4. '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4'\uB97C \uBA3C\uC800 \uC2E4\uD589\uD558\uC138\uC694.");
        return;
      }
      if (this.plugin.manifestStore.isCollided(entry)) {
        new import_obsidian17.Notice(COLLIDED_INSERT_REFUSED, 1e4);
        return;
      }
      if (insertAtEditor(this.app, `![${stemOf(name)}](${entry.url})`))
        this.close();
    });
    this.actionButton(actions, "copy", "URL \uBCF5\uC0AC", {}, () => {
      void navigator.clipboard.writeText(entry.url);
      new import_obsidian17.Notice("URL\uC744 \uBCF5\uC0AC\uD588\uC2B5\uB2C8\uB2E4.");
    });
    if (entry.sourceNote) {
      this.actionButton(actions, "file-text", "\uB178\uD2B8 \uC5F4\uAE30", {}, () => {
        this.close();
        void this.app.workspace.openLinkText(entry.sourceNote, "", false);
      });
    }
    if (entry.status === "uploaded" && import_obsidian17.Platform.isDesktopApp) {
      this.actionButton(actions, "external-link", "\uBE0C\uB77C\uC6B0\uC800\uC5D0\uC11C \uC5F4\uAE30", {}, () => {
        window.open(entry.url);
      });
    }
    if (collided) {
      this.actionButton(actions, "wrench", "\uC8FC\uC18C \uACB9\uCE68 \uBCF5\uAD6C\u2026", {}, () => {
        this.close();
        void openCollisionRepair(this.plugin);
      });
    }
    this.actionButton(actions, "trash-2", "\uC0AD\uC81C\u2026", { danger: true }, () => {
      this.close();
      new DeleteImageModal(this.app, this.plugin, entry).open();
    });
    this.actionButton(actions, "search", "\uC0AC\uC6A9\uCC98 \uAC80\uC0C9", {}, async (btn) => {
      btn.disabled = true;
      (0, import_obsidian17.setIcon)(btn.querySelector(".a4p-img-btn-icon"), "loader-2");
      try {
        const usages = await findImageUsages(this.app, this.entry);
        this.renderUsages(body, usages);
      } finally {
        btn.disabled = false;
        (0, import_obsidian17.setIcon)(btn.querySelector(".a4p-img-btn-icon"), "search");
      }
    });
  }
  actionButton(parent, icon, label, opts, onClick) {
    const btn = parent.createEl("button", { cls: "a4p-img-btn" });
    if (opts.cta)
      btn.addClass("mod-cta");
    if (opts.danger)
      btn.addClass("a4p-img-btn--danger");
    if (opts.iconOnly) {
      btn.addClass("a4p-img-btn--icon");
      btn.title = label;
      btn.setAttribute("aria-label", label);
    }
    (0, import_obsidian17.setIcon)(btn.createSpan({ cls: "a4p-img-btn-icon" }), icon);
    if (!opts.iconOnly)
      btn.createSpan({ text: label });
    btn.addEventListener("click", () => void onClick(btn));
  }
  renderUsages(parent, usages) {
    var _a;
    (_a = parent.querySelector(".a4p-img-preview-usages")) == null ? void 0 : _a.remove();
    const box = parent.createDiv({ cls: "a4p-img-preview-usages" });
    if (usages.length === 0) {
      box.createDiv({ cls: "a4p-img-preview-sub", text: "\uC774 \uC774\uBBF8\uC9C0\uB97C \uC0AC\uC6A9\uD558\uB294 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4." });
      return;
    }
    box.createDiv({ cls: "a4p-img-preview-usages-title", text: `\uC0AC\uC6A9 \uC911\uC778 \uB178\uD2B8 ${usages.length}\uAC1C` });
    for (const path of usages) {
      const row = box.createDiv({ cls: "a4p-img-preview-row" });
      (0, import_obsidian17.setIcon)(row.createSpan({ cls: "a4p-img-preview-row-icon" }), "file-text");
      const link = row.createEl("a", { text: path, cls: "a4p-img-preview-link" });
      link.addEventListener("click", (evt) => {
        evt.preventDefault();
        this.close();
        void this.app.workspace.openLinkText(path, "", false);
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/gallery-view.ts
var VIEW_TYPE_A4P_IMAGE_GALLERY = "a4p-image-gallery-view";
var DEBOUNCE_MS = 150;
var THUMB_PX_MIN = 80;
var THUMB_PX_MAX = 200;
var THUMB_PX_DEFAULT = 118;
var LS_PREFIX = "a4p-image:gallery:";
function loadPref(key, fallback, allowed) {
  try {
    const v = window.localStorage.getItem(LS_PREFIX + key);
    return allowed.includes(v) ? v : fallback;
  } catch (e) {
    return fallback;
  }
}
function loadNumPref(key, fallback, min, max) {
  var _a;
  try {
    const n = parseInt((_a = window.localStorage.getItem(LS_PREFIX + key)) != null ? _a : "", 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  } catch (e) {
    return fallback;
  }
}
function savePref(key, value) {
  try {
    window.localStorage.setItem(LS_PREFIX + key, value);
  } catch (e) {
  }
}
var GalleryView = class extends import_obsidian18.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.panelEl = null;
    this.gridEl = null;
    this.statsEl = null;
    this.countEl = null;
    this.query = "";
    this.statusFilter = "all";
    this.dateFilter = "all";
    this.groupByNote = false;
    this.viewMode = loadPref("mode", "grid", ["grid", "masonry", "list"]);
    this.thumbPx = loadNumPref("px", THUMB_PX_DEFAULT, THUMB_PX_MIN, THUMB_PX_MAX);
    this.sortOrder = loadPref("sort", "new", ["new", "old", "size", "name"]);
    this.debounceTimer = null;
    /** entryId → 이 이미지를 실제 사용 중인 노트 경로들 (노트별 보기용, 새로고침 시 재스캔) */
    this.usageMap = null;
    this.usageScanning = false;
    this.plugin = plugin;
  }
  getViewType() {
    return VIEW_TYPE_A4P_IMAGE_GALLERY;
  }
  getDisplayText() {
    return "A4P Image \uAC24\uB7EC\uB9AC";
  }
  getIcon() {
    return "image";
  }
  async onOpen() {
    const root = this.containerEl.children[1];
    root.empty();
    root.addClass("a4p-img-panel");
    this.panelEl = root;
    this.applyThumbPx();
    const header = root.createDiv({ cls: "a4p-img-header" });
    (0, import_obsidian18.setIcon)(header.createSpan({ cls: "a4p-img-header-icon" }), "images");
    header.createSpan({ cls: "a4p-img-header-title", text: "\uC774\uBBF8\uC9C0 \uAC24\uB7EC\uB9AC" });
    this.countEl = header.createSpan({ cls: "a4p-img-header-count" });
    const refreshBtn = header.createEl("button", { cls: "a4p-img-icon-btn a4p-img-header-refresh" });
    refreshBtn.title = "\uC0C8\uB85C\uACE0\uCE68 (\uB178\uD2B8\uBCC4 \uC0AC\uC6A9\uCC98 \uC7AC\uC2A4\uCE94 \uD3EC\uD568)";
    (0, import_obsidian18.setIcon)(refreshBtn, "refresh-cw");
    refreshBtn.addEventListener("click", () => {
      this.usageMap = null;
      this.renderGrid();
    });
    const toolbar = root.createDiv({ cls: "a4p-img-toolbar" });
    const searchRow = toolbar.createDiv({ cls: "a4p-img-search-row" });
    const inputWrap = searchRow.createDiv({ cls: "a4p-img-input-wrap" });
    (0, import_obsidian18.setIcon)(inputWrap.createSpan({ cls: "a4p-img-input-icon" }), "search");
    const input = inputWrap.createEl("input", {
      type: "text",
      placeholder: "\uD30C\uC77C\uBA85\xB7\uB178\uD2B8 \uAC80\uC0C9\u2026",
      cls: "a4p-img-search-input"
    });
    const clearBtn = inputWrap.createSpan({ cls: "a4p-img-input-clear" });
    (0, import_obsidian18.setIcon)(clearBtn, "x");
    const applyQuery = (value) => {
      this.query = value.trim().toLowerCase();
      inputWrap.toggleClass("has-value", value.length > 0);
      this.renderGrid();
    };
    input.addEventListener("input", () => {
      inputWrap.toggleClass("has-value", input.value.length > 0);
      if (this.debounceTimer !== null)
        window.clearTimeout(this.debounceTimer);
      this.debounceTimer = window.setTimeout(() => applyQuery(input.value), DEBOUNCE_MS);
    });
    clearBtn.addEventListener("click", () => {
      input.value = "";
      applyQuery("");
      input.focus();
    });
    new GallerySuggest(this.app, this.plugin, input, (picked) => applyQuery(picked));
    const statusRow = toolbar.createDiv({ cls: "a4p-img-filter-row" });
    statusRow.createSpan({ cls: "a4p-img-filter-label", text: "\uC0C1\uD0DC" });
    this.buildSegmented(
      statusRow,
      [
        ["all", "\uC804\uCCB4", "layers"],
        ["uploaded", "\uC5C5\uB85C\uB4DC", "cloud-upload"],
        ["pending", "\uB300\uAE30", "clock"],
        ["failed", "\uC2E4\uD328", "alert-triangle"]
      ],
      this.statusFilter,
      (v) => {
        this.statusFilter = v;
        this.renderGrid();
      }
    );
    const dateRow = toolbar.createDiv({ cls: "a4p-img-filter-row" });
    dateRow.createSpan({ cls: "a4p-img-filter-label", text: "\uAE30\uAC04" });
    this.buildSegmented(
      dateRow,
      [
        ["all", "\uC804\uCCB4 \uAE30\uAC04", "infinity"],
        ["7", "7\uC77C", "calendar-days"],
        ["30", "30\uC77C", "calendar-range"]
      ],
      this.dateFilter,
      (v) => {
        this.dateFilter = v;
        this.renderGrid();
      }
    );
    const groupBtn = dateRow.createEl("button", { cls: "a4p-img-chip" });
    (0, import_obsidian18.setIcon)(groupBtn.createSpan({ cls: "a4p-img-chip-icon" }), "folder-tree");
    groupBtn.createSpan({ text: "\uB178\uD2B8\uBCC4" });
    groupBtn.title = "\uB178\uD2B8\uBCC4 \uADF8\uB8F9 \uBCF4\uAE30 \uC804\uD658";
    groupBtn.addEventListener("click", () => {
      this.groupByNote = !this.groupByNote;
      groupBtn.toggleClass("is-active", this.groupByNote);
      this.renderGrid();
    });
    const viewRow = toolbar.createDiv({ cls: "a4p-img-filter-row" });
    viewRow.createSpan({ cls: "a4p-img-filter-label", text: "\uBCF4\uAE30" });
    this.buildIconSeg(
      viewRow,
      [
        ["grid", "layout-grid", "\uACA9\uC790 \uBCF4\uAE30"],
        ["masonry", "layout-dashboard", "\uBAA8\uC790\uC774\uD06C \uBCF4\uAE30 (\uC6D0\uBCF8 \uBE44\uC728)"],
        ["list", "list", "\uBAA9\uB85D \uBCF4\uAE30"]
      ],
      this.viewMode,
      (v) => {
        this.viewMode = v;
        savePref("mode", v);
        syncZoomDisabled();
        this.renderGrid();
      }
    );
    const zoom = viewRow.createDiv({ cls: "a4p-img-zoom" });
    zoom.title = "\uC378\uB124\uC77C \uD06C\uAE30";
    (0, import_obsidian18.setIcon)(zoom.createSpan({ cls: "a4p-img-zoom-icon" }), "zoom-out");
    const zoomSlider = zoom.createEl("input", { type: "range", cls: "a4p-img-zoom-slider" });
    zoomSlider.min = String(THUMB_PX_MIN);
    zoomSlider.max = String(THUMB_PX_MAX);
    zoomSlider.step = "4";
    zoomSlider.value = String(this.thumbPx);
    (0, import_obsidian18.setIcon)(zoom.createSpan({ cls: "a4p-img-zoom-icon" }), "zoom-in");
    zoomSlider.addEventListener("input", () => {
      this.thumbPx = parseInt(zoomSlider.value, 10);
      savePref("px", zoomSlider.value);
      this.applyThumbPx();
    });
    const syncZoomDisabled = () => zoom.toggleClass("is-disabled", this.viewMode === "list");
    syncZoomDisabled();
    const sortSel = viewRow.createEl("select", { cls: "dropdown a4p-img-sort" });
    const SORT_LABEL = {
      new: "\uCD5C\uC2E0\uC21C",
      old: "\uC624\uB798\uB41C\uC21C",
      size: "\uC6A9\uB7C9 \uD070\uC21C",
      name: "\uC774\uB984\uC21C"
    };
    for (const [value, label] of Object.entries(SORT_LABEL)) {
      sortSel.createEl("option", { text: label, value });
    }
    sortSel.value = this.sortOrder;
    sortSel.addEventListener("change", () => {
      this.sortOrder = sortSel.value;
      savePref("sort", this.sortOrder);
      this.renderGrid();
    });
    this.statsEl = root.createDiv({ cls: "a4p-img-stats" });
    const scroller = root.createDiv({ cls: "a4p-img-scroller" });
    this.gridEl = scroller.createDiv({ cls: "a4p-img-grid" });
    this.renderGrid();
  }
  async onClose() {
    if (this.debounceTimer !== null)
      window.clearTimeout(this.debounceTimer);
  }
  /** 외부(삭제 흐름 등)에서 호출하는 전체 갱신 — 사용처 맵도 재스캔 */
  refresh() {
    this.usageMap = null;
    this.renderGrid();
  }
  /** iOS 스타일 세그먼트 컨트롤 — [값, 라벨, lucide 아이콘], 활성 시 data-seg로 상태색 강조 */
  buildSegmented(parent, options, initial, onChange) {
    const box = parent.createDiv({ cls: "a4p-img-seg" });
    const buttons = [];
    for (const [value, label, icon] of options) {
      const btn = box.createEl("button", { cls: "a4p-img-seg-btn" });
      btn.dataset.seg = value;
      (0, import_obsidian18.setIcon)(btn.createSpan({ cls: "a4p-img-seg-icon" }), icon);
      btn.createSpan({ text: label });
      if (value === initial)
        btn.addClass("is-active");
      btn.addEventListener("click", () => {
        for (const b of buttons)
          b.removeClass("is-active");
        btn.addClass("is-active");
        onChange(value);
      });
      buttons.push(btn);
    }
  }
  /** 아이콘 전용 미니 세그먼트 — 뷰 모드·썸네일 크기 토글 */
  buildIconSeg(parent, options, initial, onChange) {
    const box = parent.createDiv({ cls: "a4p-img-seg a4p-img-seg--icons" });
    const buttons = [];
    for (const [value, icon, tooltip] of options) {
      const btn = box.createEl("button", { cls: "a4p-img-seg-btn a4p-img-seg-btn--icon" });
      btn.title = tooltip;
      btn.setAttribute("aria-label", tooltip);
      (0, import_obsidian18.setIcon)(btn.createSpan({ cls: "a4p-img-seg-icon" }), icon);
      if (value === initial)
        btn.addClass("is-active");
      btn.addEventListener("click", () => {
        for (const b of buttons)
          b.removeClass("is-active");
        btn.addClass("is-active");
        onChange(value);
      });
      buttons.push(btn);
    }
  }
  applyThumbPx() {
    var _a;
    (_a = this.panelEl) == null ? void 0 : _a.style.setProperty("--a4p-thumb-min", `${this.thumbPx}px`);
  }
  /** 표시 이름 — 로컬 백업 → 기록한 이름(0.3.0+) → R2 키 끝 (새 키의 식별자가 보이지 않게) */
  entryName(entry) {
    return fileNameOf(entry);
  }
  /** 카드·목록 공용 빠른 액션 정의 (삽입 / URL 복사 / 삭제) */
  entryActions(entry) {
    const name = this.entryName(entry);
    return [
      {
        icon: "plus",
        title: "\uC5D0\uB514\uD130\uC5D0 \uC0BD\uC785",
        onClick: () => {
          if (entry.status !== "uploaded") {
            new import_obsidian18.Notice("\uC544\uC9C1 \uC5C5\uB85C\uB4DC\uB418\uC9C0 \uC54A\uC740 \uC774\uBBF8\uC9C0\uC785\uB2C8\uB2E4.");
            return;
          }
          if (this.plugin.manifestStore.isCollided(entry)) {
            new import_obsidian18.Notice(COLLIDED_INSERT_REFUSED, 1e4);
            return;
          }
          insertAtEditor(this.app, `![${stemOf(name)}](${entry.url})`);
        }
      },
      {
        icon: "copy",
        title: "URL \uBCF5\uC0AC",
        onClick: () => {
          void navigator.clipboard.writeText(entry.url);
          new import_obsidian18.Notice("URL\uC744 \uBCF5\uC0AC\uD588\uC2B5\uB2C8\uB2E4.");
        }
      },
      {
        icon: "trash-2",
        title: "\uC0AD\uC81C\u2026 (\uC11C\uBC84 \uD3EC\uD568, \uC774\uC911 \uD655\uC778)",
        danger: true,
        onClick: () => {
          new DeleteImageModal(this.app, this.plugin, entry).open();
        }
      }
    ];
  }
  renderGrid() {
    var _a;
    if (!this.gridEl)
      return;
    this.gridEl.empty();
    this.gridEl.className = this.groupByNote ? "a4p-img-grid is-grouped" : `a4p-img-grid mode-${this.viewMode}`;
    const compare = {
      new: (a, b) => b.createdAt - a.createdAt,
      old: (a, b) => a.createdAt - b.createdAt,
      size: (a, b) => b.size - a.size,
      name: (a, b) => this.entryName(a).localeCompare(this.entryName(b), "ko")
    };
    const allEntries = this.plugin.manifestStore.all();
    (_a = this.countEl) == null ? void 0 : _a.setText(String(allEntries.length));
    let entries = [...allEntries].sort(compare[this.sortOrder]);
    if (this.statusFilter !== "all")
      entries = entries.filter((e) => e.status === this.statusFilter);
    if (this.dateFilter !== "all") {
      const cutoff = Date.now() - parseInt(this.dateFilter, 10) * 24 * 60 * 60 * 1e3;
      entries = entries.filter((e) => e.createdAt >= cutoff);
    }
    if (this.query) {
      entries = entries.filter((e) => {
        var _a2;
        const haystack = `${this.entryName(e)} ${(_a2 = e.sourceNote) != null ? _a2 : ""}`.toLowerCase();
        return haystack.includes(this.query);
      });
    }
    const filteredSize = entries.reduce((sum, e) => sum + e.size, 0);
    const uploadedSize = allEntries.filter((e) => e.status === "uploaded").reduce((sum, e) => sum + e.size, 0);
    const pctOfFree = (uploadedSize / (10 * 1024 * 1024 * 1024) * 100).toFixed(2);
    if (this.statsEl) {
      this.statsEl.empty();
      this.statsEl.createSpan({ cls: "a4p-img-stats-strong", text: `${entries.length}\uAC1C \xB7 ${formatBytes(filteredSize)}` });
      const usage = this.statsEl.createSpan({ cls: "a4p-img-stats-usage" });
      (0, import_obsidian18.setIcon)(usage.createSpan({ cls: "a4p-img-stats-usage-icon" }), "cloud");
      usage.createSpan({ text: `R2 ${formatBytes(uploadedSize)} \xB7 10GB\uC758 ${pctOfFree}%` });
      const bar = this.statsEl.createDiv({ cls: "a4p-img-stats-bar" });
      const fill = bar.createDiv({ cls: "a4p-img-stats-bar-fill" });
      fill.style.width = `${Math.min(100, parseFloat(pctOfFree))}%`;
    }
    if (entries.length === 0) {
      const empty = this.gridEl.createDiv({ cls: "a4p-img-empty" });
      (0, import_obsidian18.setIcon)(empty.createDiv({ cls: "a4p-img-empty-icon" }), "image-off");
      empty.createDiv({ cls: "a4p-img-empty-title", text: "\uD45C\uC2DC\uD560 \uC774\uBBF8\uC9C0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" });
      empty.createDiv({ cls: "a4p-img-empty-sub", text: "\uD544\uD130\uB97C \uBC14\uAFB8\uAC70\uB098 \uB178\uD2B8\uC5D0 \uC774\uBBF8\uC9C0\uB97C \uBD99\uC5EC\uB123\uC5B4 \uBCF4\uC138\uC694." });
      return;
    }
    if (this.groupByNote) {
      this.renderGroupedByUsage(entries);
    } else {
      for (const entry of entries) {
        this.renderEntry(this.gridEl, entry);
      }
    }
  }
  renderEntry(parent, entry) {
    if (this.viewMode === "list")
      this.renderListRow(parent, entry);
    else
      this.renderCard(parent, entry);
  }
  /**
   * 노트별 보기 — sourceNote(최초 삽입 노트)가 아니라 실제 사용처 기준.
   * 한 이미지가 여러 노트에 쓰이면 각 그룹에 모두 표시된다.
   */
  renderGroupedByUsage(entries) {
    var _a, _b;
    if (!this.gridEl)
      return;
    if (!this.usageMap) {
      if (!this.usageScanning) {
        this.usageScanning = true;
        void this.computeUsageMap().then((map) => {
          this.usageMap = map;
          this.usageScanning = false;
          this.renderGrid();
        });
      }
      const loading = this.gridEl.createDiv({ cls: "a4p-img-empty is-loading" });
      (0, import_obsidian18.setIcon)(loading.createDiv({ cls: "a4p-img-empty-icon" }), "loader-2");
      loading.createDiv({ cls: "a4p-img-empty-title", text: "\uB178\uD2B8\uBCC4 \uC0AC\uC6A9\uCC98\uB97C \uC2A4\uCE94\uD558\uB294 \uC911\u2026" });
      return;
    }
    const groups = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const notes = (_a = this.usageMap.get(entry.id)) != null ? _a : [];
      const keys = notes.length > 0 ? notes : ["(\uC0AC\uC6A9\uB41C \uB178\uD2B8 \uC5C6\uC74C)"];
      for (const key of keys) {
        const list = (_b = groups.get(key)) != null ? _b : [];
        list.push(entry);
        groups.set(key, list);
      }
    }
    for (const [note, groupEntries] of groups) {
      const isRealNote = note !== "(\uC0AC\uC6A9\uB41C \uB178\uD2B8 \uC5C6\uC74C)";
      const header = this.gridEl.createDiv({ cls: "a4p-img-group" });
      (0, import_obsidian18.setIcon)(
        header.createSpan({ cls: "a4p-img-group-icon" }),
        isRealNote ? "file-text" : "unlink"
      );
      header.createSpan({ cls: "a4p-img-group-name", text: noteBasename(note) });
      header.createSpan({ cls: "a4p-img-group-count", text: `${groupEntries.length}\uC7A5` });
      header.title = isRealNote ? `${note} \u2014 \uD074\uB9AD\uD558\uBA74 \uB178\uD2B8\uB97C \uC5FD\uB2C8\uB2E4` : note;
      if (isRealNote) {
        header.addClass("is-clickable");
        header.addEventListener("click", () => {
          void this.app.workspace.openLinkText(note, "", false);
        });
      }
      const groupGrid = this.gridEl.createDiv({ cls: `a4p-img-grid-inner mode-${this.viewMode}` });
      for (const entry of groupEntries)
        this.renderEntry(groupGrid, entry);
    }
  }
  /** 전 볼트 1회 스캔으로 entryId → 사용 노트 목록 구축 */
  async computeUsageMap() {
    const entries = this.plugin.manifestStore.all();
    const map = /* @__PURE__ */ new Map();
    const push = (id, notePath) => {
      var _a;
      const set = (_a = map.get(id)) != null ? _a : /* @__PURE__ */ new Set();
      set.add(notePath);
      map.set(id, set);
    };
    const byLocal = /* @__PURE__ */ new Map();
    for (const e of entries) {
      if (e.localPath)
        byLocal.set(e.localPath, e);
    }
    for (const [mdPath, links] of Object.entries(this.app.metadataCache.resolvedLinks)) {
      if (isReportNote(this.app, mdPath))
        continue;
      for (const target of Object.keys(links)) {
        const e = byLocal.get(target);
        if (e)
          push(e.id, mdPath);
      }
    }
    const withUrl = entries.filter((e) => e.url);
    const origins = [
      ...new Set(withUrl.map((e) => {
        var _a;
        return (_a = e.url.match(/^https?:\/\/[^/]+/)) == null ? void 0 : _a[0];
      }).filter((o) => !!o))
    ];
    if (withUrl.length > 0 && origins.length > 0) {
      for (const md of this.app.vault.getMarkdownFiles()) {
        if (isReportNote(this.app, md.path))
          continue;
        const content = await this.app.vault.cachedRead(md);
        if (!origins.some((o) => content.includes(o)))
          continue;
        for (const e of withUrl) {
          if (content.includes(e.url))
            push(e.id, md.path);
        }
      }
    }
    return new Map([...map.entries()].map(([id, set]) => [id, [...set]]));
  }
  renderCard(parent, entry) {
    var _a;
    const name = this.entryName(entry);
    const card = parent.createDiv({ cls: "a4p-img-card" });
    card.title = `${name}
${(_a = entry.localPath) != null ? _a : "(\uB85C\uCEEC \uBC31\uC5C5 \uC5C6\uC74C)"}
${entry.url}`;
    const thumbWrap = card.createDiv({ cls: "a4p-img-thumbwrap" });
    const img = thumbWrap.createEl("img", { cls: "a4p-img-thumb" });
    img.loading = "lazy";
    const local = entry.localPath ? this.app.vault.getAbstractFileByPath(entry.localPath) : null;
    img.src = local instanceof import_obsidian18.TFile ? this.app.vault.getResourcePath(local) : entry.url;
    img.alt = name;
    if (img.complete && img.naturalWidth > 0) {
      thumbWrap.addClass("is-loaded");
    } else {
      img.addEventListener("load", () => thumbWrap.addClass("is-loaded"));
      img.addEventListener("error", () => {
        thumbWrap.addClass("is-broken");
        (0, import_obsidian18.setIcon)(thumbWrap.createSpan({ cls: "a4p-img-thumb-broken" }), "image-off");
      });
    }
    if (entry.status !== "uploaded") {
      card.addClass(`is-${entry.status}`);
      const badge = thumbWrap.createDiv({ cls: `a4p-img-badge ${entry.status}` });
      (0, import_obsidian18.setIcon)(badge, entry.status === "failed" ? "alert-triangle" : "clock");
      badge.title = entry.status === "failed" ? "\uC5C5\uB85C\uB4DC \uC2E4\uD328 \u2014 '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4' \uBA85\uB839\uC73C\uB85C \uBCF5\uAD6C" : "\uC5C5\uB85C\uB4DC \uB300\uAE30 \uC911";
    }
    if (this.plugin.manifestStore.isCollided(entry)) {
      card.addClass("is-collided");
      const badge = thumbWrap.createDiv({ cls: "a4p-img-badge collided" });
      (0, import_obsidian18.setIcon)(badge, "alert-octagon");
      badge.title = COLLIDED_HINT;
    }
    const quick = thumbWrap.createDiv({ cls: "a4p-img-quick" });
    for (const action of this.entryActions(entry)) {
      const btn = quick.createEl("button", {
        cls: `a4p-img-quick-btn${action.danger ? " a4p-img-quick-btn--danger" : ""}`
      });
      btn.title = action.title;
      (0, import_obsidian18.setIcon)(btn, action.icon);
      btn.addEventListener("click", (evt) => {
        evt.stopPropagation();
        action.onClick();
      });
    }
    const overlay = thumbWrap.createDiv({ cls: "a4p-img-card-overlay" });
    overlay.createDiv({ cls: "a4p-img-card-name", text: name });
    overlay.createDiv({ cls: "a4p-img-card-sub", text: formatBytes(entry.size) });
    card.addEventListener("click", () => {
      new ImagePreviewModal(this.app, this.plugin, entry).open();
    });
  }
  /** 목록 보기 — 썸네일 + 파일명 + 원본 노트 + 메타 + 상태 필 + 액션 */
  renderListRow(parent, entry) {
    var _a;
    const name = this.entryName(entry);
    const row = parent.createDiv({ cls: "a4p-img-listrow" });
    if (entry.status !== "uploaded")
      row.addClass(`is-${entry.status}`);
    const thumb = row.createDiv({ cls: "a4p-img-listrow-thumb" });
    const img = thumb.createEl("img");
    img.loading = "lazy";
    const local = entry.localPath ? this.app.vault.getAbstractFileByPath(entry.localPath) : null;
    img.src = local instanceof import_obsidian18.TFile ? this.app.vault.getResourcePath(local) : entry.url;
    img.alt = name;
    img.addEventListener("error", () => {
      thumb.empty();
      (0, import_obsidian18.setIcon)(thumb.createSpan({ cls: "a4p-img-thumb-broken" }), "image-off");
    });
    const info = row.createDiv({ cls: "a4p-img-listrow-info" });
    info.createDiv({ cls: "a4p-img-listrow-name", text: name });
    const sub = info.createDiv({ cls: "a4p-img-listrow-sub" });
    const date = new Date(entry.createdAt).toLocaleDateString("ko-KR", { dateStyle: "medium" });
    sub.createSpan({ text: `${formatBytes(entry.size)} \xB7 ${date}` });
    if (entry.sourceNote) {
      sub.createSpan({ text: " \xB7 " });
      const link = sub.createEl("a", { cls: "a4p-img-listrow-note", text: noteBasename(entry.sourceNote) });
      link.title = entry.sourceNote;
      link.addEventListener("click", (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        void this.app.workspace.openLinkText(entry.sourceNote, "", false);
      });
    }
    row.createSpan({
      cls: `a4p-img-status-pill ${entry.status}`,
      text: (_a = STATUS_LABEL[entry.status]) != null ? _a : entry.status
    });
    if (this.plugin.manifestStore.isCollided(entry)) {
      row.addClass("is-collided");
      const pill = row.createSpan({ cls: "a4p-img-status-pill collided", text: "\uC8FC\uC18C \uACB9\uCE68" });
      pill.title = COLLIDED_HINT;
    }
    const actions = row.createDiv({ cls: "a4p-img-listrow-actions" });
    for (const action of this.entryActions(entry)) {
      const btn = actions.createEl("button", {
        cls: `a4p-img-listrow-btn${action.danger ? " a4p-img-listrow-btn--danger" : ""}`
      });
      btn.title = action.title;
      (0, import_obsidian18.setIcon)(btn, action.icon);
      btn.addEventListener("click", (evt) => {
        evt.stopPropagation();
        action.onClick();
      });
    }
    row.addEventListener("click", () => {
      new ImagePreviewModal(this.app, this.plugin, entry).open();
    });
  }
};
function noteBasename(path) {
  var _a;
  const name = (_a = path.split("/").pop()) != null ? _a : path;
  return name.replace(/\.md$/i, "");
}
var GallerySuggest = class extends import_obsidian18.AbstractInputSuggest {
  constructor(app, plugin, inputEl, onPick) {
    super(app, inputEl);
    this.plugin = plugin;
    this.onPick = onPick;
  }
  getSuggestions(query) {
    var _a;
    const q = query.trim().toLowerCase();
    if (!q)
      return [];
    const seen = /* @__PURE__ */ new Set();
    const files = [];
    const notes = [];
    for (const entry of this.plugin.manifestStore.all()) {
      const path = (_a = entry.localPath) != null ? _a : entry.r2Key;
      const i = path.lastIndexOf("/");
      const name = i >= 0 ? path.slice(i + 1) : path;
      if (name.toLowerCase().includes(q) && !seen.has(`f:${name}`)) {
        seen.add(`f:${name}`);
        files.push({ kind: "file", label: name });
      }
      if (entry.sourceNote) {
        const base = noteBasename(entry.sourceNote);
        if (base.toLowerCase().includes(q) && !seen.has(`n:${base}`)) {
          seen.add(`n:${base}`);
          notes.push({ kind: "note", label: base });
        }
      }
    }
    const rank = (s) => s.label.toLowerCase().startsWith(q) ? 0 : 1;
    return [...files, ...notes].sort((a, b) => rank(a) - rank(b)).slice(0, 8);
  }
  renderSuggestion(value, el) {
    el.addClass("a4p-img-suggest-item");
    (0, import_obsidian18.setIcon)(el.createSpan({ cls: "a4p-img-suggest-icon" }), value.kind === "file" ? "image" : "file-text");
    el.createSpan({ cls: "a4p-img-suggest-label", text: value.label });
    el.createSpan({ cls: "a4p-img-suggest-kind", text: value.kind === "file" ? "\uC774\uBBF8\uC9C0" : "\uB178\uD2B8" });
  }
  selectSuggestion(value) {
    this.setValue(value.label);
    this.onPick(value.label);
    this.close();
  }
};

// src/migrate-modal.ts
var import_obsidian19 = require("obsidian");

// src/migrate.ts
function normalizeBase(url) {
  return url.trim().replace(/\/+$/g, "");
}
function replaceUrlPrefix(content, oldBase, newBase) {
  const from = normalizeBase(oldBase);
  const to = normalizeBase(newBase);
  if (!from || !to || from === to)
    return { content, count: 0 };
  const parts = content.split(`${from}/`);
  return { content: parts.join(`${to}/`), count: parts.length - 1 };
}

// src/migrate-modal.ts
var MigrateUrlModal = class extends import_obsidian19.Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.scanResult = null;
    this.newBase = normalizeBase(plugin.settings.r2.publicBaseUrl);
    this.oldBase = this.suggestOldBase();
  }
  suggestOldBase() {
    const current = normalizeBase(this.plugin.settings.r2.publicBaseUrl);
    for (const entry of this.plugin.manifestStore.all()) {
      const m = entry.url.match(/^(https?:\/\/[^/]+)/);
      if (m && m[1] !== current)
        return m[1];
    }
    return "";
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "\uC774\uBBF8\uC9C0 \uC8FC\uC18C \uC77C\uAD04 \uBCC0\uACBD" });
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "\uBCFC\uD2B8 \uC804\uCCB4 \uB178\uD2B8\uC5D0\uC11C '\uC61B \uC8FC\uC18C'\uB85C \uC2DC\uC791\uD558\uB294 \uB9C1\uD06C\uB97C '\uC0C8 \uC8FC\uC18C'\uB85C \uBC14\uAFC9\uB2C8\uB2E4. \uCEE4\uC2A4\uD140 \uB3C4\uBA54\uC778 \uC804\uD658\uC774\uB098 \uC798\uBABB \uC785\uB825\uB41C \uC8FC\uC18C \uBCF5\uAD6C\uC5D0 \uC0AC\uC6A9\uD558\uC138\uC694. \uBA3C\uC800 \uC2A4\uCE94\uC73C\uB85C \uB300\uC0C1\uC744 \uD655\uC778\uD574\uC57C \uC2E4\uD589\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4."
    });
    new import_obsidian19.Setting(contentEl).setName("\uC61B \uC8FC\uC18C (base URL)").addText(
      (text) => text.setPlaceholder("https://pub-xxxx.r2.dev").setValue(this.oldBase).onChange((v) => {
        this.oldBase = v;
        this.invalidateScan();
      })
    );
    new import_obsidian19.Setting(contentEl).setName("\uC0C8 \uC8FC\uC18C (base URL)").addText(
      (text) => text.setPlaceholder("https://img.example.com").setValue(this.newBase).onChange((v) => {
        this.newBase = v;
        this.invalidateScan();
      })
    );
    this.statusEl = contentEl.createDiv({ cls: "a4p-image-settings-status" });
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    const scanBtn = buttons.createEl("button", { text: "\uC2A4\uCE94 (dry-run)", cls: "mod-cta" });
    scanBtn.addEventListener("click", () => void this.scan());
    this.runBtn = buttons.createEl("button", { text: "\uCE58\uD658 \uC2E4\uD589" });
    this.runBtn.disabled = true;
    this.runBtn.addEventListener("click", () => void this.execute());
  }
  invalidateScan() {
    this.scanResult = null;
    this.runBtn.disabled = true;
    this.statusEl.empty();
  }
  validate() {
    const from = normalizeBase(this.oldBase);
    const to = normalizeBase(this.newBase);
    if (!from.startsWith("http"))
      return "\uC61B \uC8FC\uC18C\uB294 http(s)://\uB85C \uC2DC\uC791\uD574\uC57C \uD569\uB2C8\uB2E4.";
    if (!to.startsWith("http"))
      return "\uC0C8 \uC8FC\uC18C\uB294 http(s)://\uB85C \uC2DC\uC791\uD574\uC57C \uD569\uB2C8\uB2E4.";
    if (from === to)
      return "\uC61B \uC8FC\uC18C\uC640 \uC0C8 \uC8FC\uC18C\uAC00 \uAC19\uC2B5\uB2C8\uB2E4.";
    return null;
  }
  async scan() {
    const error = this.validate();
    if (error) {
      new import_obsidian19.Notice(error);
      return;
    }
    this.statusEl.empty();
    this.statusEl.createEl("p", { text: "\uC2A4\uCE94 \uC911\u2026", cls: "a4p-image-settings-status-line" });
    const from = normalizeBase(this.oldBase);
    const files = [];
    let occurrences = 0;
    for (const md of this.app.vault.getMarkdownFiles()) {
      const content = await this.app.vault.cachedRead(md);
      const count = content.split(`${from}/`).length - 1;
      if (count > 0) {
        files.push(md);
        occurrences += count;
      }
    }
    this.scanResult = { files, occurrences };
    this.statusEl.empty();
    if (files.length === 0) {
      this.statusEl.createEl("p", {
        text: "\uC61B \uC8FC\uC18C\uB97C \uC0AC\uC6A9\uD558\uB294 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.",
        cls: "a4p-image-settings-status-line"
      });
      this.runBtn.disabled = true;
      return;
    }
    this.statusEl.createEl("p", {
      text: `\uB178\uD2B8 ${files.length}\uAC1C\uC5D0\uC11C \uB9C1\uD06C ${occurrences}\uAC74\uC774 \uBC1C\uACAC\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uC544\uB798 \uBAA9\uB85D\uC744 \uD655\uC778 \uD6C4 \uC2E4\uD589\uD558\uC138\uC694.`,
      cls: "a4p-image-settings-status-line"
    });
    const listEl = this.statusEl.createDiv({ cls: "a4p-image-plan-list" });
    for (const f of files)
      listEl.createDiv({ cls: "a4p-image-plan-item", text: f.path });
    this.runBtn.disabled = false;
  }
  async execute() {
    if (!this.scanResult)
      return;
    const from = normalizeBase(this.oldBase);
    const to = normalizeBase(this.newBase);
    let replaced = 0;
    for (const md of this.scanResult.files) {
      await this.app.vault.process(md, (content) => {
        const result = replaceUrlPrefix(content, from, to);
        replaced += result.count;
        return result.content;
      });
    }
    let manifestFixed = 0;
    for (const entry of this.plugin.manifestStore.all()) {
      if (entry.url.startsWith(`${from}/`)) {
        this.plugin.manifestStore.update(entry.id, { url: `${to}/${entry.url.slice(from.length + 1)}` });
        manifestFixed++;
      }
    }
    this.close();
    new import_obsidian19.Notice(
      `\uC8FC\uC18C \uBCC0\uACBD \uC644\uB8CC \u2014 \uB178\uD2B8 ${this.scanResult.files.length}\uAC1C\uC5D0\uC11C \uB9C1\uD06C ${replaced}\uAC74, \uB9E4\uB2C8\uD398\uC2A4\uD2B8 ${manifestFixed}\uAC74 \uAC31\uC2E0.`,
      8e3
    );
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/eagle/client.ts
var import_obsidian20 = require("obsidian");
var EagleClient = class {
  constructor(getBaseUrl) {
    this.getBaseUrl = getBaseUrl;
  }
  base() {
    return this.getBaseUrl().replace(/\/+$/g, "");
  }
  async get(endpoint) {
    try {
      const res = await (0, import_obsidian20.requestUrl)({ url: `${this.base()}${endpoint}`, method: "GET", throw: false });
      if (res.status !== 200)
        return null;
      const body = res.json;
      return body.status === "success" ? body.data : null;
    } catch (e) {
      return null;
    }
  }
  async post(endpoint, payload) {
    try {
      const res = await (0, import_obsidian20.requestUrl)({
        url: `${this.base()}${endpoint}`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        throw: false
      });
      if (res.status !== 200)
        return null;
      const body = res.json;
      return body.status === "success" ? body.data : null;
    } catch (e) {
      return null;
    }
  }
  /** Eagle 실행 여부 — 짧은 타임아웃, 실패 시 조용히 false */
  async isAvailable(timeoutMs = 1500) {
    const probe = this.get("/api/application/info").then((d) => d !== null);
    const timeout = new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs));
    return Promise.race([probe, timeout]);
  }
  async searchImages(limit = 200) {
    const data = await this.get(`/api/item/list?limit=${limit}&orderBy=-CREATEDATE`);
    if (!data)
      return [];
    const imageExts = /* @__PURE__ */ new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);
    return data.filter((item) => {
      var _a;
      return imageExts.has(((_a = item.ext) != null ? _a : "").toLowerCase());
    });
  }
  /** 라이브러리 루트 절대 경로 — 원본 파일 위치 재구성에 사용 */
  async libraryPath() {
    var _a, _b, _c;
    const data = await this.get("/api/library/info");
    return (_c = (_b = (_a = data == null ? void 0 : data.library) == null ? void 0 : _a.path) != null ? _b : data == null ? void 0 : data.path) != null ? _c : null;
  }
  /** 원본 파일 절대 경로: {library}/images/{id}.info/{name}.{ext} */
  itemFilePath(libraryPath, item) {
    return `${libraryPath}/images/${item.id}.info/${item.name}.${item.ext}`;
  }
  /** 썸네일 절대 경로 (없으면 null) */
  async thumbnailPath(id) {
    return this.get(`/api/item/thumbnail?id=${encodeURIComponent(id)}`);
  }
  /** 로컬 파일을 Eagle 라이브러리에 등록 — 성공 시 true */
  async addFromPath(absPath, name, folderId) {
    const payload = { path: absPath, name };
    if (folderId)
      payload.folderId = folderId;
    const data = await this.post("/api/item/addFromPath", payload);
    return data !== null;
  }
};

// src/eagle/modal.ts
var import_obsidian21 = require("obsidian");
var EagleSearchModal = class _EagleSearchModal extends import_obsidian21.FuzzySuggestModal {
  constructor(app, plugin, editor, sourceNote, items, libraryPath) {
    super(app);
    this.plugin = plugin;
    this.editor = editor;
    this.sourceNote = sourceNote;
    this.items = items;
    this.libraryPath = libraryPath;
    this.setPlaceholder("Eagle \uC774\uBBF8\uC9C0 \uAC80\uC0C9 (\uC774\uB984\xB7\uD0DC\uADF8\xB7\uBA54\uBAA8)");
  }
  static async open(plugin, editor, sourceNote) {
    const client = plugin.eagle;
    if (!await client.isAvailable()) {
      new import_obsidian21.Notice("Eagle \uC571\uC774 \uC2E4\uD589 \uC911\uC774 \uC544\uB2D9\uB2C8\uB2E4. Eagle\uC744 \uBA3C\uC800 \uC2E4\uD589\uD558\uC138\uC694.");
      return;
    }
    const [items, libraryPath] = await Promise.all([client.searchImages(), client.libraryPath()]);
    if (!libraryPath) {
      new import_obsidian21.Notice("Eagle \uB77C\uC774\uBE0C\uB7EC\uB9AC \uACBD\uB85C\uB97C \uAC00\uC838\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.");
      return;
    }
    if (items.length === 0) {
      new import_obsidian21.Notice("Eagle \uB77C\uC774\uBE0C\uB7EC\uB9AC\uC5D0 \uC774\uBBF8\uC9C0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
      return;
    }
    new _EagleSearchModal(plugin.app, plugin, editor, sourceNote, items, libraryPath).open();
  }
  getItems() {
    return this.items;
  }
  getItemText(item) {
    var _a, _b;
    return [item.name, ...(_a = item.tags) != null ? _a : [], (_b = item.annotation) != null ? _b : ""].join(" ");
  }
  renderSuggestion(match, el) {
    var _a, _b;
    const item = match.item;
    el.empty();
    const row = el.createDiv({ cls: "a4p-image-eagle-suggestion" });
    const img = row.createEl("img", { cls: "a4p-image-eagle-thumb" });
    void this.plugin.eagle.thumbnailPath(item.id).then((thumb) => {
      if (thumb)
        img.src = `file://${encodeURI(thumb.replace(/\\/g, "/"))}`;
    });
    const textEl = row.createDiv();
    textEl.createDiv({ text: `${item.name}.${item.ext}` });
    const metaParts = [formatBytes((_a = item.size) != null ? _a : 0)];
    if (item.width && item.height)
      metaParts.push(`${item.width}\xD7${item.height}`);
    if ((_b = item.tags) == null ? void 0 : _b.length)
      metaParts.push(item.tags.slice(0, 5).join(", "));
    textEl.createDiv({ cls: "a4p-image-eagle-meta", text: metaParts.join(" \xB7 ") });
  }
  onChooseItem(item) {
    void this.insertItem(item);
  }
  async insertItem(item) {
    const shown = noteOfEditor(this.app, this.editor);
    if (this.sourceNote && (shown == null ? void 0 : shown.path) !== this.sourceNote.path) {
      new import_obsidian21.Notice("Eagle \uCC3D\uC744 \uC5EC\uB294 \uC0AC\uC774 \uB178\uD2B8\uAC00 \uBC14\uB00C\uC5B4 \uB123\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uB123\uC744 \uB178\uD2B8\uC5D0\uC11C \uB2E4\uC2DC \uC2E4\uD589\uD558\uC138\uC694.");
      return;
    }
    const filePath = this.plugin.eagle.itemFilePath(this.libraryPath, item);
    const buf = readLocalFile(filePath);
    if (!buf) {
      new import_obsidian21.Notice(`Eagle \uC6D0\uBCF8 \uD30C\uC77C\uC744 \uC77D\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4: ${filePath}`);
      return;
    }
    const sourceNote = this.sourceNote;
    const editor = this.editor;
    await this.plugin.inserter.run(
      {
        editor,
        sourceNote,
        editorShowsNote: () => {
          var _a, _b, _c;
          return ((_b = (_a = noteOfEditor(this.app, editor)) == null ? void 0 : _a.path) != null ? _b : null) === ((_c = sourceNote == null ? void 0 : sourceNote.path) != null ? _c : null);
        },
        localOnly: !this.plugin.r2.isConfigured() && this.plugin.settings.naming.handleWithoutR2
      },
      [
        {
          displayName: `${item.name}.${item.ext}`,
          origin: "eagle",
          load: async () => ({ buf, name: `${item.name}.${item.ext}`, mime: mimeForExt(item.ext) }),
          afterUpload: (outcome) => {
            const entry = this.plugin.manifestStore.get(outcome.entryId);
            if (entry && !entry.eagleId)
              this.plugin.manifestStore.update(entry.id, { eagleId: item.id });
          }
        }
      ]
    );
  }
};
function readLocalFile(absPath) {
  try {
    const req = window.require;
    if (!req)
      return null;
    const fs = req("fs");
    const buf = fs.readFileSync(absPath);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } catch (e) {
    return null;
  }
}

// src/recovery.ts
var import_obsidian22 = require("obsidian");
var MAX_ITEMS = 20;
var MAX_BYTES = 200 * 1024 * 1024;
function recoveryMarker(id, name) {
  const safe = name.replace(/%%/g, "%").replace(/[\r\n]+/g, " ").slice(0, 60);
  return `%%a4p-image \uC2E4\uD328 ${id}: ${safe} \u2014 \uBA85\uB839 \uD314\uB808\uD2B8\uC758 '\uC2E4\uD328\uD55C \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uBCF5\uAD6C'\uC5D0\uC11C \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694%%`;
}
var RecoveryStore = class {
  constructor(onChange) {
    this.onChange = onChange;
    this.items = [];
  }
  /** 보관 — 같은 노트에 같은 바이트가 이미 있으면 그 항목을 돌려준다 */
  add(item) {
    var _a;
    const same = this.items.find((i) => i.hash === item.hash && i.notePath === item.notePath);
    if (same)
      return same;
    const full = { ...item, id: secureRandomId(6), at: Date.now(), marker: null };
    full.marker = recoveryMarker(full.id, full.name);
    this.items.push(full);
    this.evict();
    (_a = this.onChange) == null ? void 0 : _a.call(this);
    return full;
  }
  evict() {
    let total = this.items.reduce((s, i) => s + i.buf.byteLength, 0);
    while (this.items.length > MAX_ITEMS || total > MAX_BYTES && this.items.length > 1) {
      const dropped = this.items.shift();
      if (!dropped)
        break;
      total -= dropped.buf.byteLength;
      console.warn(`[a4p-image] \uC2E4\uD328 \uBCF4\uAD00\uD568\uC774 \uAC00\uB4DD \uCC28 \uAC00\uC7A5 \uC624\uB798\uB41C \uD56D\uBAA9\uC744 \uBE44\uC6E0\uC2B5\uB2C8\uB2E4: ${dropped.name}`);
    }
  }
  list() {
    return [...this.items];
  }
  get(id) {
    var _a;
    return (_a = this.items.find((i) => i.id === id)) != null ? _a : null;
  }
  /** 노트에 위치 표시를 넣지 못했을 때 */
  clearMarker(id) {
    const item = this.get(id);
    if (item)
      item.marker = null;
  }
  remove(id) {
    var _a;
    this.items = this.items.filter((i) => i.id !== id);
    (_a = this.onChange) == null ? void 0 : _a.call(this);
  }
  get size() {
    return this.items.length;
  }
};
var RecoveryModal = class extends import_obsidian22.Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.urls = [];
  }
  onOpen() {
    this.render();
  }
  render() {
    var _a;
    const { contentEl } = this;
    contentEl.empty();
    this.revokeUrls();
    contentEl.addClass("a4p-image-recovery");
    contentEl.createEl("h3", { text: "\uC2E4\uD328\uD55C \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uBCF5\uAD6C" });
    const items = this.plugin.recovery.list();
    if (items.length === 0) {
      contentEl.createEl("p", { text: "\uBCF4\uAD00 \uC911\uC778 \uC2E4\uD328 \uC774\uBBF8\uC9C0\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4." });
      return;
    }
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "\uBCFC\uD2B8\uC5D0 \uC0AC\uBCF8\uC774 \uC5C6\uB294 \uC2E4\uD328 \uC774\uBBF8\uC9C0\uC785\uB2C8\uB2E4. \uC635\uC2DC\uB514\uC5B8\uC744 \uB2E4\uC2DC \uC2DC\uC791\uD558\uBA74 \uC0AC\uB77C\uC9C0\uB2C8 \uC9C0\uAE08 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uAC70\uB098 \uBCFC\uD2B8\uC5D0 \uC800\uC7A5\uD558\uC138\uC694. \uC131\uACF5\uD558\uBA74 \uB178\uD2B8\uC758 \uC704\uCE58 \uD45C\uC2DC \uC8FC\uC11D\uC774 \uC774\uBBF8\uC9C0\uB85C \uBC14\uB01D\uB2C8\uB2E4."
    });
    for (const item of items) {
      const row = contentEl.createDiv({ cls: "a4p-image-recovery-row" });
      const url = URL.createObjectURL(new Blob([item.buf], { type: item.mime }));
      this.urls.push(url);
      row.createEl("img", { cls: "a4p-image-recovery-thumb", attr: { src: url, alt: item.name } });
      const info = row.createDiv({ cls: "a4p-image-recovery-info" });
      info.createDiv({ text: `${item.name} \xB7 ${formatBytes(item.buf.byteLength)}` });
      info.createDiv({
        cls: "a4p-image-recovery-meta",
        text: `${(_a = item.notePath) != null ? _a : "\uB178\uD2B8 \uBBF8\uD655\uC815"} \xB7 ${new Date(item.at).toLocaleTimeString()} \xB7 ${item.error}`
      });
      if (!item.marker) {
        info.createDiv({ cls: "a4p-image-recovery-meta", text: "\uB178\uD2B8\uC5D0 \uC704\uCE58 \uD45C\uC2DC\uAC00 \uC5C6\uC5B4 \uC131\uACF5\uD558\uBA74 \uB9C1\uD06C\uB97C \uD074\uB9BD\uBCF4\uB4DC\uC5D0 \uBCF5\uC0AC\uD569\uB2C8\uB2E4." });
      }
      new import_obsidian22.Setting(row).addButton(
        (b) => b.setButtonText("\uB2E4\uC2DC \uC2DC\uB3C4").setCta().onClick(() => void this.retry(item, false))
      ).addButton((b) => b.setButtonText("\uBCFC\uD2B8\uC5D0\uB9CC \uC800\uC7A5").onClick(() => void this.retry(item, true))).addButton(
        (b) => b.setButtonText("\uBC84\uB9AC\uAE30").setWarning().onClick(() => void this.discard(item))
      );
    }
  }
  async retry(item, localOnly) {
    const { plugin } = this;
    const outcome = await plugin.uploader.process(item.buf, {
      name: item.name,
      mime: item.mime,
      sourceNotePath: item.notePath,
      origin: item.origin,
      localOnly: localOnly || !plugin.r2.isConfigured()
    });
    const text = await plugin.inserter.textForOutcome(outcome, item.notePath);
    if (outcome.status === "failed" && !outcome.localPath) {
      new import_obsidian22.Notice(`\uB2E4\uC2DC \uC2E4\uD328\uD588\uC2B5\uB2C8\uB2E4: ${outcome.error}`, 8e3);
      return;
    }
    await this.placeText(item, text);
    plugin.recovery.remove(item.id);
    this.render();
  }
  async placeText(item, text) {
    if (item.marker) {
      const res = await replaceMarker(this.app, item.notePath, item.marker, text);
      if (res === "editor" || res === "file") {
        new import_obsidian22.Notice("\uB178\uD2B8\uC758 \uC704\uCE58 \uD45C\uC2DC\uB97C \uC774\uBBF8\uC9C0\uB85C \uBC14\uAFE8\uC2B5\uB2C8\uB2E4.");
        return;
      }
    }
    if (text) {
      await navigator.clipboard.writeText(text);
      new import_obsidian22.Notice("\uB178\uD2B8\uC5D0\uC11C \uC704\uCE58 \uD45C\uC2DC\uB97C \uCC3E\uC9C0 \uBABB\uD574 \uC774\uBBF8\uC9C0 \uB9C1\uD06C\uB97C \uD074\uB9BD\uBCF4\uB4DC\uC5D0 \uBCF5\uC0AC\uD588\uC2B5\uB2C8\uB2E4.", 8e3);
    }
  }
  async discard(item) {
    if (item.marker)
      await replaceMarker(this.app, item.notePath, item.marker, "");
    this.plugin.recovery.remove(item.id);
    new import_obsidian22.Notice(`${item.name}\uC744(\uB97C) \uBCF4\uAD00\uD568\uC5D0\uC11C \uBC84\uB838\uC2B5\uB2C8\uB2E4.`);
    this.render();
  }
  revokeUrls() {
    for (const u of this.urls)
      URL.revokeObjectURL(u);
    this.urls = [];
  }
  onClose() {
    this.revokeUrls();
    this.contentEl.empty();
  }
};

// src/insert-batch.ts
var import_obsidian23 = require("obsidian");
function errText2(e) {
  return e instanceof Error ? e.message : String(e);
}
function escapeAlt2(text) {
  return text.replace(/([[\]])/g, "\\$1");
}
function placeholderName(name) {
  return name.replace(/[[\]()\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "\uC774\uBBF8\uC9C0";
}
var Inserter = class {
  constructor(plugin) {
    this.plugin = plugin;
  }
  /** 로컬 파일 임베드 — 사용자의 링크 형식 설정(위키링크·최단 경로 등)을 따른다 */
  localEmbed(path, notePath) {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (file instanceof import_obsidian23.TFile)
      return `!${this.plugin.app.fileManager.generateMarkdownLink(file, notePath != null ? notePath : "")}`;
    return `![[${path}]]`;
  }
  /** 업로드 결과 → 노트에 넣을 글 ("" = 넣을 것 없음) */
  async textForOutcome(outcome, notePath) {
    if (outcome.status === "uploaded")
      return `![${escapeAlt2(outcome.stem)}](${outcome.url})`;
    if (outcome.status === "local")
      return this.localEmbed(outcome.localPath, notePath);
    if (outcome.localPath && this.plugin.settings.fallbackToLocalEmbed)
      return this.localEmbed(outcome.localPath, notePath);
    return "";
  }
  async run(ctx, items) {
    var _a, _b, _c, _d, _e;
    if (items.length === 0)
      return;
    const batch = secureRandomId(8);
    const selectionText = ctx.editor.getSelection();
    const jobs = items.map((item, i) => ({
      item,
      marker: `![\uC5C5\uB85C\uB4DC \uC911 ${placeholderName(item.displayName)}\u2026](a4pimg://${batch}-${i})`,
      state: "pending"
    }));
    ctx.editor.replaceSelection(jobs.map((j) => j.marker).join("\n"));
    const notePath = (_b = (_a = ctx.sourceNote) == null ? void 0 : _a.path) != null ? _b : null;
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      let outcome;
      let loaded = null;
      try {
        loaded = await job.item.load();
        outcome = await this.plugin.uploader.process(loaded.buf, {
          name: loaded.name,
          mime: loaded.mime,
          sourceNotePath: notePath,
          origin: job.item.origin,
          localOnly: ctx.localOnly
        });
      } catch (e) {
        outcome = { status: "failed", stage: "local", localPath: null, entryId: null, error: errText2(e), notices: [] };
      }
      let text = await this.textForOutcome(outcome, notePath);
      let recoveryId = null;
      if (outcome.status === "failed" && !outcome.localPath && loaded) {
        const rec = this.plugin.recovery.add({
          name: loaded.name || job.item.displayName,
          mime: loaded.mime,
          buf: loaded.buf,
          hash: await sha256Hex(loaded.buf),
          notePath,
          origin: job.item.origin,
          error: outcome.error
        });
        recoveryId = rec.id;
        text = (_c = rec.marker) != null ? _c : "";
        if (i === 0 && selectionText)
          text = selectionText + text;
      }
      job.state = "replacing";
      const extra = ctx.editorShowsNote() ? ctx.editor : null;
      let res;
      try {
        res = await replaceMarker(this.plugin.app, notePath, job.marker, text, extra);
      } catch (e) {
        console.error("[a4p-image] \uD45C\uC2DD \uCE58\uD658 \uC2E4\uD328", e);
        res = "missing";
      }
      job.state = res === "editor" || res === "file" ? "done" : "cancelled";
      if (job.state === "done") {
        if (outcome.status === "failed" && outcome.localPath && outcome.entryId && text && notePath) {
          this.plugin.uploader.recordFallbackLink(outcome.entryId, notePath, text);
        }
      } else if (recoveryId) {
        this.plugin.recovery.clearMarker(recoveryId);
      }
      if (outcome.status === "uploaded")
        (_e = (_d = job.item).afterUpload) == null ? void 0 : _e.call(_d, outcome);
      this.report(outcome, res, job.item.displayName);
    }
  }
  report(outcome, res, displayName) {
    for (const msg of outcome.notices)
      new import_obsidian23.Notice(msg, 8e3);
    if (outcome.status === "uploaded" && outcome.reused && outcome.notices.length === 0) {
      new import_obsidian23.Notice("\uC774\uBBF8 \uC62C\uB9B0 \uC774\uBBF8\uC9C0 \u2014 \uAE30\uC874 URL\uC744 \uC37C\uC2B5\uB2C8\uB2E4.");
    }
    if (outcome.status === "failed") {
      if (outcome.localPath) {
        new import_obsidian23.Notice(
          this.plugin.settings.fallbackToLocalEmbed ? `\uC5C5\uB85C\uB4DC \uC2E4\uD328 \u2014 \uB85C\uCEEC \uB9C1\uD06C\uB85C \uB123\uC5C8\uC2B5\uB2C8\uB2E4. \uB098\uC911\uC5D0 '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4'\uB97C \uC2E4\uD589\uD558\uC138\uC694.
(${outcome.error})` : `\uC5C5\uB85C\uB4DC \uC2E4\uD328 \u2014 \uBCFC\uD2B8\uC5D0 \uC800\uC7A5\uB41C \uD30C\uC77C\uC740 \uAC24\uB7EC\uB9AC\uC5D0 \uC788\uC2B5\uB2C8\uB2E4. '\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4'\uB85C \uB2E4\uC2DC \uC62C\uB9B4 \uC218 \uC788\uC2B5\uB2C8\uB2E4.
(${outcome.error})`,
          1e4
        );
      } else {
        this.recoveryNotice(`${displayName}\uC744(\uB97C) \uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.
(${outcome.error})`);
      }
    }
    if (res === "missing" || res === "ambiguous" || res === "no-note") {
      const why = res === "missing" ? "\uC0BD\uC785 \uC704\uCE58 \uD45C\uC2DD\uC774 \uC9C0\uC6CC\uC838" : res === "ambiguous" ? "\uC0BD\uC785 \uC704\uCE58 \uD45C\uC2DD\uC774 \uC5EC\uB7EC \uAC1C\uB77C" : "\uB300\uC0C1 \uB178\uD2B8\uB97C \uCC3E\uC9C0 \uBABB\uD574";
      const where = outcome.status === "failed" && !outcome.localPath ? " \uC774\uBBF8\uC9C0\uB294 '\uC2E4\uD328\uD55C \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uBCF5\uAD6C'\uC5D0 \uC788\uC2B5\uB2C8\uB2E4." : outcome.status === "failed" || outcome.status === "local" || outcome.status === "uploaded" ? " \uC774\uBBF8\uC9C0\uB294 \uBCFC\uD2B8\xB7\uAC24\uB7EC\uB9AC\uC5D0 \uC788\uC2B5\uB2C8\uB2E4." : "";
      new import_obsidian23.Notice(`${why} \uB178\uD2B8\uC5D0 \uB123\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4.${where}`, 1e4);
    }
  }
  recoveryNotice(message) {
    const frag = document.createDocumentFragment();
    frag.createDiv({ text: message });
    frag.createDiv({ text: "\uB178\uD2B8\uC758 \uC704\uCE58 \uD45C\uC2DC \uC8FC\uC11D \uC790\uB9AC\uC5D0\uC11C \uB2E4\uC2DC \uC2DC\uB3C4\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4." });
    const btn = frag.createEl("button", { text: "\uBCF5\uAD6C \uCC3D \uC5F4\uAE30" });
    btn.addEventListener("click", () => new RecoveryModal(this.plugin.app, this.plugin).open());
    new import_obsidian23.Notice(frag, 0);
  }
};

// src/native-watcher.ts
var import_obsidian24 = require("obsidian");
var EXPECT_TTL_MS = 1e4;
var NativeAttachmentWatcher = class {
  constructor(plugin) {
    this.plugin = plugin;
    this.expectations = [];
    this.ready = false;
    this.seq = 0;
  }
  register() {
    const { app } = this.plugin;
    app.workspace.onLayoutReady(() => {
      this.ready = true;
    });
    this.plugin.registerEvent(app.vault.on("create", (f) => void this.onCreate(f)));
    this.plugin.registerEvent(
      app.metadataCache.on("changed", (file) => {
        for (const exp of this.expectations)
          if (exp.notePath === file.path)
            exp.changedPending = true;
      })
    );
    this.plugin.registerEvent(app.metadataCache.on("resolved", () => void this.onResolved()));
    this.plugin.registerInterval(window.setInterval(() => this.prune(), 5e3));
  }
  destroy() {
    this.expectations = [];
  }
  get enabled() {
    return this.ready && this.plugin.settings.naming.watchNative;
  }
  /** 기본 처리로 넘긴 이미지 입력을 알린다 (대상 노트를 모르면 아무것도 하지 않는다) */
  expect(kind, info, editor, files) {
    var _a, _b;
    if (!this.enabled)
      return;
    const note = info.file;
    if (!note)
      return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0)
      return;
    const { metadataCache } = this.plugin.app;
    const before = /* @__PURE__ */ new Set();
    for (const e of (_b = (_a = metadataCache.getFileCache(note)) == null ? void 0 : _a.embeds) != null ? _b : []) {
      const d = metadataCache.getFirstLinkpathDest(e.link, note.path);
      if (d)
        before.add(d.path);
    }
    for (const target of extractEmbedTargets(editor.getValue())) {
      const d = metadataCache.getFirstLinkpathDest(target, note.path);
      if (d)
        before.add(d.path);
    }
    this.expectations.push({
      id: ++this.seq,
      kind,
      notePath: note.path,
      at: Date.now(),
      before,
      files: images.map((f) => ({
        size: f.size,
        hash: f.arrayBuffer().then((b) => sha256Hex(b)).catch(() => null)
      })),
      candidates: /* @__PURE__ */ new Set(),
      handled: /* @__PURE__ */ new Set(),
      changedPending: false,
      resolvedOnce: false
    });
  }
  /** 시간이 지났거나, 받은 파일의 짝을 모두 찾고 처리까지 끝낸 기대는 정리한다 */
  prune() {
    const now = Date.now();
    this.expectations = this.expectations.filter((e) => {
      if (now - e.at >= EXPECT_TTL_MS)
        return false;
      const finished = e.files.length === 0 && [...e.candidates].every((c) => e.handled.has(c));
      return !finished;
    });
  }
  async onCreate(f) {
    if (!this.enabled || !(f instanceof import_obsidian24.TFile))
      return;
    const { settings, manifestStore, uploader, app } = this.plugin;
    if (!isImageExt(f.extension, settings.imageExtensions))
      return;
    if (uploader.isSelfCreated(f.path))
      return;
    if (manifestStore.byLocalPath(f.path))
      return;
    if (matchProtected(f.path, settings.naming))
      return;
    this.prune();
    if (Date.now() - f.stat.ctime > EXPECT_TTL_MS)
      return;
    const sizeHits = this.expectations.filter((e) => e.files.some((x) => x.size === f.stat.size));
    if (sizeHits.length === 0)
      return;
    const hash = await sha256Hex(await app.vault.readBinary(f));
    const matches = [];
    for (const exp2 of sizeHits) {
      for (const x of exp2.files) {
        if (x.size === f.stat.size && await x.hash === hash) {
          matches.push({ exp: exp2, file: x });
          break;
        }
      }
    }
    if (matches.length !== 1)
      return;
    const { exp, file } = matches[0];
    exp.files.splice(exp.files.indexOf(file), 1);
    exp.candidates.add(f.path);
    if (exp.resolvedOnce)
      await this.tryConfirm(exp);
  }
  async onResolved() {
    if (!this.enabled)
      return;
    for (const exp of [...this.expectations]) {
      if (!exp.changedPending)
        continue;
      exp.changedPending = false;
      exp.resolvedOnce = true;
      if (exp.candidates.size > 0)
        await this.tryConfirm(exp);
    }
  }
  async tryConfirm(exp) {
    var _a, _b;
    const { app } = this.plugin;
    const note = app.vault.getAbstractFileByPath(exp.notePath);
    if (!(note instanceof import_obsidian24.TFile))
      return;
    const embeds = (_b = (_a = app.metadataCache.getFileCache(note)) == null ? void 0 : _a.embeds) != null ? _b : [];
    for (const path of exp.candidates) {
      if (exp.handled.has(path))
        continue;
      if (exp.before.has(path)) {
        exp.handled.add(path);
        continue;
      }
      const referenced = embeds.some((e) => {
        var _a2;
        return ((_a2 = app.metadataCache.getFirstLinkpathDest(e.link, note.path)) == null ? void 0 : _a2.path) === path;
      });
      if (!referenced)
        continue;
      exp.handled.add(path);
      const shared = Object.entries(app.metadataCache.resolvedLinks).some(([md, links]) => md !== note.path && !!links[path]);
      if (shared)
        continue;
      await this.renameCandidate(exp, note, path);
    }
  }
  async renameCandidate(exp, note, path) {
    var _a, _b, _c, _d, _e;
    const { app, uploader, reservations, settings } = this.plugin;
    const alwaysUpdate = (_b = (_a = app.vault).getConfig) == null ? void 0 : _b.call(_a, "alwaysUpdateLinks");
    if (alwaysUpdate !== true)
      return;
    const file = app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian24.TFile))
      return;
    const rules = uploader.namingRules();
    if (exp.kind === "paste" && rules.scheme !== "note")
      return;
    if (exp.kind === "drop" && rules.dropRule !== "note")
      return;
    const folder = ((_c = file.parent) == null ? void 0 : _c.path) === "/" ? "" : (_e = (_d = file.parent) == null ? void 0 : _d.path) != null ? _e : "";
    const taken = [...uploader.folderFileNames(folder).filter((n) => n !== file.name), ...reservations.namesIn(folder)];
    const decision = decideImageName(
      {
        kind: exp.kind === "paste" ? "native-paste" : "native-drop",
        originalName: file.name,
        ext: file.extension,
        notePath: note.path,
        taken,
        imageExts: settings.imageExtensions,
        now: /* @__PURE__ */ new Date()
      },
      rules
    );
    if (decision.rule !== "note-template" || nameKey(decision.name) === nameKey(file.name))
      return;
    const release = reservations.tryReserve(folder, decision.name);
    if (!release)
      return;
    const oldName = file.name;
    try {
      const newPath = uploader.joinPath(folder, decision.name);
      await app.fileManager.renameFile(file, newPath);
      new import_obsidian24.Notice(`\uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC: ${oldName} \u2192 ${decision.name}`);
      window.setTimeout(() => {
        var _a2, _b2;
        const ok = ((_b2 = (_a2 = app.metadataCache.getFileCache(note)) == null ? void 0 : _a2.embeds) != null ? _b2 : []).some(
          (e) => {
            var _a3;
            return ((_a3 = app.metadataCache.getFirstLinkpathDest(e.link, note.path)) == null ? void 0 : _a3.path) === newPath;
          }
        );
        if (!ok)
          new import_obsidian24.Notice(`\uC774\uB984\uC744 \uBC14\uAFBC \uB4A4 ${note.basename}\uC758 \uB9C1\uD06C\uAC00 \uC0C8 \uC774\uB984\uC744 \uAC00\uB9AC\uD0A4\uB294\uC9C0 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uB178\uD2B8\uB97C \uD655\uC778\uD558\uC138\uC694.`, 1e4);
      }, 2e3);
    } catch (e) {
      console.error("[a4p-image] \uAE30\uBCF8 \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC \uC2E4\uD328", e);
    } finally {
      release();
    }
  }
};

// src/rename-modal.ts
var import_obsidian25 = require("obsidian");

// src/rename-plan.ts
function countNameMentions(content, name) {
  const forms = /* @__PURE__ */ new Set([name, name.normalize("NFC"), name.normalize("NFD")]);
  for (const f of [...forms]) {
    try {
      forms.add(encodeURI(f));
    } catch (e) {
    }
    forms.add(f.replace(/ /g, "%20"));
  }
  let total = 0;
  for (const form of forms) {
    if (!form)
      continue;
    let i = content.indexOf(form);
    while (i >= 0) {
      total++;
      i = content.indexOf(form, i + form.length);
    }
  }
  return total;
}
function planRenames(input) {
  var _a, _b;
  const { notePath, rules, imageExts, now } = input;
  const reservations = new NameReservations();
  const rows = [];
  for (const c of input.candidates) {
    const base = { path: c.path, from: c.name, folder: c.folder, refsHere: c.refsHere };
    const exclude = (reason) => ({ ...base, to: null, selectable: false, reason });
    if (!input.linksAutoUpdate) {
      rows.push(exclude("\uC635\uC2DC\uB514\uC5B8 '\uB0B4\uBD80 \uB9C1\uD06C \uC790\uB3D9 \uC5C5\uB370\uC774\uD2B8'\uAC00 \uAEBC\uC838 \uC788\uC5B4 \uBC14\uAFB8\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4."));
      continue;
    }
    if (c.protect) {
      rows.push(exclude(`\uBCF4\uD638 \uB300\uC0C1(${c.protect.reason === "prefix" ? "\uC774\uB984" : "\uD3F4\uB354"}: ${c.protect.match})`));
      continue;
    }
    if (c.otherNotes.length > 0) {
      rows.push(exclude(`\uB2E4\uB978 \uB178\uD2B8 ${c.otherNotes.length}\uAC1C\uB3C4 \uC4F0\uB294 \uC774\uBBF8\uC9C0\uB77C \uC774 \uB178\uD2B8 \uAE30\uC900\uC73C\uB85C \uBC14\uAFB8\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.`));
      continue;
    }
    if (c.canvasRefs > 0) {
      rows.push(exclude("\uCE94\uBC84\uC2A4\uC5D0\uC11C\uB3C4 \uC4F0\uB294 \uC774\uBBF8\uC9C0\uC785\uB2C8\uB2E4."));
      continue;
    }
    if (c.untrackedIn.length > 0) {
      rows.push(exclude("\uB9C1\uD06C\uAC00 \uC544\uB2CC \uBC29\uC2DD(HTML\xB7\uCF54\uB4DC \uB4F1)\uC73C\uB85C\uB3C4 \uC774\uB984\uC774 \uC801\uD600 \uC788\uC5B4 \uBC14\uAFB8\uBA74 \uAE68\uC9C8 \uC218 \uC788\uC2B5\uB2C8\uB2E4."));
      continue;
    }
    if (matchesPasteRule(c.name, notePath, rules)) {
      rows.push(exclude("\uC774\uBBF8 \uADDC\uCE59\uC5D0 \uB9DE\uB294 \uC774\uB984\uC785\uB2C8\uB2E4."));
      continue;
    }
    const existing = ((_a = input.folderNames.get(c.folder)) != null ? _a : []).filter((n) => n !== c.name);
    const taken = [...existing, ...reservations.namesIn(c.folder)];
    const decision = decideImageName(
      { kind: "rename", originalName: c.name, ext: c.ext, notePath, taken, imageExts, now, rand: input.rand },
      rules
    );
    if (decision.rule !== "note-template" && decision.rule !== "timestamp") {
      rows.push(exclude((_b = decision.reason) != null ? _b : "\uC774 \uB178\uD2B8\uC758 \uADDC\uCE59\uC73C\uB85C \uC774\uB984\uC744 \uB9CC\uB4E4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4."));
      continue;
    }
    if (nameKey(decision.name) === nameKey(c.name)) {
      rows.push(exclude("\uC774\uBBF8 \uADDC\uCE59\uC5D0 \uB9DE\uB294 \uC774\uB984\uC785\uB2C8\uB2E4."));
      continue;
    }
    reservations.tryReserve(c.folder, decision.name);
    rows.push({
      ...base,
      to: decision.name,
      selectable: true,
      note: c.registered === "uploaded" ? "\uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D\uB428 \u2014 \uACF5\uAC1C \uC8FC\uC18C\uB294 \uBC14\uB00C\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4." : void 0
    });
  }
  return rows;
}

// src/rename-modal.ts
function linksAutoUpdate(app) {
  var _a, _b;
  return ((_b = (_a = app.vault).getConfig) == null ? void 0 : _b.call(_a, "alwaysUpdateLinks")) === true;
}
function trackedRefs(app, note, targetPath) {
  var _a, _b, _c;
  const cache = app.metadataCache.getFileCache(note);
  let n = 0;
  for (const ref of [...(_a = cache == null ? void 0 : cache.embeds) != null ? _a : [], ...(_b = cache == null ? void 0 : cache.links) != null ? _b : []]) {
    if (((_c = app.metadataCache.getFirstLinkpathDest(ref.link, note.path)) == null ? void 0 : _c.path) === targetPath)
      n++;
  }
  return n;
}
async function collectCandidates(plugin, note) {
  var _a, _b, _c;
  const { app, settings, manifestStore } = plugin;
  const cache = app.metadataCache.getFileCache(note);
  const ordered = [];
  for (const e of (_a = cache == null ? void 0 : cache.embeds) != null ? _a : []) {
    const d = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
    if (d instanceof import_obsidian25.TFile && isImageExt(d.extension, settings.imageExtensions) && !ordered.includes(d))
      ordered.push(d);
  }
  if (ordered.length === 0)
    return [];
  const otherNotes = /* @__PURE__ */ new Map();
  for (const [md, links] of Object.entries(app.metadataCache.resolvedLinks)) {
    if (md === note.path || isReportNote(app, md))
      continue;
    for (const f of ordered) {
      if (links[f.path])
        otherNotes.set(f.path, [...(_b = otherNotes.get(f.path)) != null ? _b : [], md]);
    }
  }
  const untracked = /* @__PURE__ */ new Map();
  const mdFiles = app.vault.getMarkdownFiles();
  const notice = new import_obsidian25.Notice(`\uBCF8\uBB38\uC5D0 \uC774\uB984\uC774 \uC801\uD78C \uACF3\uC744 \uC0B4\uD53C\uB294 \uC911\u2026 0/${mdFiles.length}`, 0);
  try {
    let i = 0;
    for (const md of mdFiles) {
      i++;
      if (i % 500 === 0)
        notice.setMessage(`\uBCF8\uBB38\uC5D0 \uC774\uB984\uC774 \uC801\uD78C \uACF3\uC744 \uC0B4\uD53C\uB294 \uC911\u2026 ${i}/${mdFiles.length}`);
      if (isReportNote(app, md.path))
        continue;
      const content = await app.vault.cachedRead(md);
      for (const f of ordered) {
        if (!content.includes(f.basename) && !content.includes(encodeURI(f.basename)))
          continue;
        const mentions = countNameMentions(content, f.name);
        if (mentions > trackedRefs(app, md, f.path))
          untracked.set(f.path, [...(_c = untracked.get(f.path)) != null ? _c : [], md.path]);
      }
    }
  } finally {
    notice.hide();
  }
  const canvas = await collectCanvasTargets(app);
  return ordered.map((f) => {
    var _a2, _b2;
    const entry = manifestStore.byLocalPath(f.path);
    return {
      path: f.path,
      name: f.name,
      folder: f.parent && f.parent.path !== "/" ? f.parent.path : "",
      ext: f.extension,
      refsHere: trackedRefs(app, note, f.path),
      otherNotes: (_a2 = otherNotes.get(f.path)) != null ? _a2 : [],
      untrackedIn: (_b2 = untracked.get(f.path)) != null ? _b2 : [],
      canvasRefs: canvas.has(f.path) ? 1 : 0,
      protect: matchProtected(f.path, settings.naming),
      registered: entry ? entry.status : null
    };
  });
}
async function openRenameModal(plugin, note) {
  const candidates = await collectCandidates(plugin, note);
  if (candidates.length === 0) {
    new import_obsidian25.Notice(`${note.basename}\uC5D0 \uBCFC\uD2B8 \uC774\uBBF8\uC9C0 \uC784\uBCA0\uB4DC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.`);
    return;
  }
  const folderNames = /* @__PURE__ */ new Map();
  for (const c of candidates)
    if (!folderNames.has(c.folder))
      folderNames.set(c.folder, plugin.uploader.folderFileNames(c.folder));
  const rows = planRenames({
    notePath: note.path,
    candidates,
    folderNames,
    rules: plugin.uploader.namingRules(),
    imageExts: plugin.settings.imageExtensions,
    linksAutoUpdate: linksAutoUpdate(plugin.app),
    now: /* @__PURE__ */ new Date()
  });
  const hashes = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!r.selectable)
      continue;
    const f = plugin.app.vault.getAbstractFileByPath(r.path);
    if (f instanceof import_obsidian25.TFile)
      hashes.set(r.path, await sha256Hex(await plugin.app.vault.readBinary(f)));
  }
  new RenameModal(plugin.app, plugin, note, rows, hashes).open();
}
var RenameModal = class extends import_obsidian25.Modal {
  constructor(app, plugin, note, rows, hashes) {
    super(app);
    this.plugin = plugin;
    this.note = note;
    this.rows = rows;
    this.hashes = hashes;
    this.selected = /* @__PURE__ */ new Set();
    for (const r of rows)
      if (r.selectable)
        this.selected.add(r.path);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-image-rename");
    contentEl.createEl("h3", { text: `\uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC \u2014 ${this.note.basename}` });
    const can = this.rows.filter((r) => r.selectable).length;
    contentEl.createEl("p", {
      text: `\uC774\uBBF8\uC9C0 ${this.rows.length}\uAC1C \uC911 ${can}\uAC1C\uB97C \uBC14\uAFC0 \uC218 \uC788\uC2B5\uB2C8\uB2E4. \uCCB4\uD06C\uD55C \uAC83\uB9CC \uBC14\uAFB8\uACE0, \uB9C1\uD06C\uB294 \uC635\uC2DC\uB514\uC5B8\uC774 \uB530\uB77C \uACE0\uCE69\uB2C8\uB2E4.`
    });
    const list = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    for (const row of this.rows) {
      const item = list.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
      const box = item.createEl("input", { attr: { type: "checkbox" } });
      box.checked = this.selected.has(row.path);
      box.disabled = !row.selectable;
      box.addEventListener("change", () => {
        if (box.checked)
          this.selected.add(row.path);
        else
          this.selected.delete(row.path);
        this.renderButtons();
      });
      const info = item.createDiv({ cls: "a4p-image-register-info" });
      info.createDiv({ text: row.to ? `${row.from} \u2192 ${row.to}` : row.from });
      const meta = [`\uC774 \uB178\uD2B8\uC758 \uCC38\uC870 ${row.refsHere}\uAC1C`];
      if (row.reason)
        meta.push(row.reason);
      if (row.note)
        meta.push(row.note);
      info.createDiv({ cls: "dedup", text: meta.join(" \xB7 ") });
    }
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-rename-buttons" });
    this.renderButtons();
  }
  renderButtons() {
    const box = this.contentEl.querySelector(".a4p-image-rename-buttons");
    if (!box)
      return;
    box.empty();
    box.createEl("button", { text: "\uCDE8\uC18C" }).addEventListener("click", () => this.close());
    const run = box.createEl("button", { text: `\uC774\uB984 \uBC14\uAFB8\uAE30 (${this.selected.size}\uAC1C)`, cls: "mod-cta" });
    run.disabled = this.selected.size === 0;
    run.addEventListener("click", () => {
      this.close();
      void this.execute();
    });
  }
  async execute() {
    const { app, uploader, reservations } = this.plugin;
    const targets = this.rows.filter((r) => r.selectable && r.to && this.selected.has(r.path));
    const done = [];
    const skipped = [];
    for (const row of targets) {
      const file = app.vault.getAbstractFileByPath(row.path);
      if (!(file instanceof import_obsidian25.TFile)) {
        skipped.push(`${row.from}: \uD30C\uC77C\uC774 \uC5C6\uC5B4\uC84C\uC2B5\uB2C8\uB2E4.`);
        continue;
      }
      const hash = await sha256Hex(await app.vault.readBinary(file));
      if (hash !== this.hashes.get(row.path)) {
        skipped.push(`${row.from}: \uBBF8\uB9AC\uBCF4\uAE30 \uB4A4 \uB0B4\uC6A9\uC774 \uBC14\uB00C\uC5B4 \uAC74\uB108\uB700`);
        continue;
      }
      const shared = Object.entries(app.metadataCache.resolvedLinks).some(
        ([md, links]) => md !== this.note.path && !!links[row.path] && !isReportNote(app, md)
      );
      if (shared) {
        skipped.push(`${row.from}: \uBBF8\uB9AC\uBCF4\uAE30 \uB4A4 \uB2E4\uB978 \uB178\uD2B8\uAC00 \uC4F0\uAE30 \uC2DC\uC791\uD574 \uAC74\uB108\uB700`);
        continue;
      }
      const to = row.to;
      const takenNow = uploader.folderFileNames(row.folder).some((n) => nameKey(n) === nameKey(to));
      const release = takenNow ? null : reservations.tryReserve(row.folder, to);
      if (!release) {
        skipped.push(`${row.from}: ${to} \uC790\uB9AC\uAC00 \uADF8 \uC0AC\uC774 \uCC3C\uC2B5\uB2C8\uB2E4 \u2014 \uB2E4\uC2DC \uC2E4\uD589\uD558\uC138\uC694`);
        continue;
      }
      try {
        const newPath = uploader.joinPath(row.folder, to);
        await app.fileManager.renameFile(file, newPath);
        done.push({ row, newPath });
      } catch (e) {
        skipped.push(`${row.from}: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        release();
      }
    }
    await new Promise((r) => window.setTimeout(r, 1500));
    const unverified = done.filter(({ row, newPath }) => trackedRefs(app, this.note, newPath) < row.refsHere);
    let msg = `\uC774\uBBF8\uC9C0 \uC774\uB984 ${done.length}\uAC1C\uB97C \uBC14\uAFE8\uC2B5\uB2C8\uB2E4.`;
    if (skipped.length > 0)
      msg += ` \uAC74\uB108\uB700 ${skipped.length}\uAC1C.`;
    if (unverified.length > 0)
      msg += ` \uB9C1\uD06C \uD655\uC778\uC774 \uC548 \uB41C ${unverified.length}\uAC1C\uB294 \uB178\uD2B8\uB97C \uC9C1\uC811 \uD655\uC778\uD558\uC138\uC694.`;
    new import_obsidian25.Notice(msg, 1e4);
    if (skipped.length > 0 || unverified.length > 0) {
      console.warn(
        "[a4p-image] \uC774\uB984 \uC815\uB9AC \uACB0\uACFC:\n" + [...skipped, ...unverified.map((u) => `${u.newPath}: \uB9C1\uD06C \uD655\uC778 \uC548 \uB428`)].join("\n")
      );
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/offline-fallback.ts
var import_obsidian26 = require("obsidian");

// src/offline-plan.ts
var SLOW_LOAD_MS = 5e3;
function canonicalUrl(raw) {
  if (!raw)
    return null;
  let u;
  try {
    u = new URL(raw.trim());
  } catch (e) {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:")
    return null;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch (e) {
  }
  return `${u.protocol}//${u.host.toLowerCase()}${path.normalize("NFC")}`;
}
function buildLocalLookup(entries) {
  const groups = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const key = canonicalUrl(entry.url);
    if (!key)
      continue;
    const list = groups.get(key);
    if (list)
      list.push(entry);
    else
      groups.set(key, [entry]);
  }
  const out = /* @__PURE__ */ new Map();
  for (const [key, list] of groups) {
    const contents = new Set(list.map((e) => {
      var _a;
      return (_a = e.storedHash) != null ? _a : e.hash;
    }));
    if (contents.size > 1) {
      out.set(key, null);
      continue;
    }
    const paths = [];
    for (const e of [...list].sort((a, b) => b.createdAt - a.createdAt)) {
      if (e.localPath && !paths.includes(e.localPath))
        paths.push(e.localPath);
    }
    out.set(key, paths);
  }
  return out;
}
function judgeImg(s, slowMs = SLOW_LOAD_MS) {
  if (s.complete) {
    if (s.naturalWidth > 0 || s.isSvg)
      return "ok";
    return "swap";
  }
  if (s.lazy)
    return "ok";
  return s.pendingForMs >= slowMs ? "swap" : "wait";
}
function isLocalResourceSrc(src) {
  if (!src)
    return false;
  if (/^https?:\/\/localhost(?=[:/]|$)/i.test(src.trim()))
    return true;
  return canonicalUrl(src) === null;
}
function isSvgUrl(url) {
  const key = canonicalUrl(url);
  return !!key && /\.svg$/i.test(key);
}

// src/offline-fallback.ts
var REMOTE_ATTR = "data-a4p-remote";
var TICK_MS = 3e3;
var LOOKUP_TTL_MS = 2e3;
var NOTICE_GAP_MS = 5 * 60 * 1e3;
var OfflineFallback = class {
  constructor(plugin) {
    this.plugin = plugin;
    this.docs = /* @__PURE__ */ new Set();
    this.pendingSince = /* @__PURE__ */ new WeakMap();
    this.lookup = null;
    this.lookupAt = 0;
    this.lastNoticeAt = 0;
  }
  get enabled() {
    return this.plugin.settings.offlineFallback;
  }
  register() {
    const { plugin } = this;
    const ws = plugin.app.workspace;
    this.attach(document, window);
    plugin.registerEvent(ws.on("window-open", (_w, win) => this.attach(win.document, win)));
    plugin.registerEvent(ws.on("window-close", (_w, win) => this.docs.delete(win.document)));
    plugin.registerInterval(window.setInterval(() => this.tick(), TICK_MS));
    ws.onLayoutReady(() => {
      ws.iterateAllLeaves((leaf) => {
        const doc = leaf.view.containerEl.ownerDocument;
        const win = doc.defaultView;
        if (win)
          this.attach(doc, win);
      });
      this.tick();
    });
  }
  attach(doc, win) {
    if (this.docs.has(doc))
      return;
    this.docs.add(doc);
    this.plugin.registerDomEvent(
      doc,
      "error",
      (evt) => {
        const target = evt.target;
        if (target && target.tagName === "IMG")
          this.onImgError(target);
      },
      true
    );
    this.plugin.registerDomEvent(win, "online", () => this.restoreAll());
  }
  onImgError(img) {
    if (!this.enabled)
      return;
    if (this.showingLocal(img))
      return;
    this.trySwap(img);
  }
  /**
   * 지금 볼트 사본을 보여 주는 중인가 — 원래 주소를 적어 뒀고 src가 볼트 파일이다.
   * 표시는 남았는데 src가 다시 공개 주소면(편집으로 주소가 바뀌어 옵시디언이 같은 <img>를 다시 썼다)
   * 낡은 표시를 지우고 새 그림으로 본다.
   */
  showingLocal(img) {
    if (!img.hasAttribute(REMOTE_ATTR))
      return false;
    if (isLocalResourceSrc(img.getAttribute("src")))
      return true;
    img.removeAttribute(REMOTE_ATTR);
    return false;
  }
  trySwap(img) {
    const src = img.getAttribute("src");
    const file = this.localFor(src);
    if (!src || !file)
      return false;
    img.setAttribute(REMOTE_ATTR, src);
    img.src = this.plugin.app.vault.getResourcePath(file);
    this.pendingSince.delete(img);
    this.announce();
    return true;
  }
  candidates(src) {
    var _a;
    const key = canonicalUrl(src);
    if (!key)
      return null;
    const now = Date.now();
    if (!this.lookup || now - this.lookupAt > LOOKUP_TTL_MS) {
      this.lookup = buildLocalLookup(this.plugin.manifestStore.all());
      this.lookupAt = now;
    }
    return (_a = this.lookup.get(key)) != null ? _a : null;
  }
  /** 이 공개 주소의 볼트 사본 — 업로드 목록에 있고 파일이 실제로 있을 때만 */
  localFor(src) {
    var _a;
    for (const path of (_a = this.candidates(src)) != null ? _a : []) {
      const file = this.plugin.app.vault.getAbstractFileByPath(path);
      if (file instanceof import_obsidian26.TFile)
        return file;
    }
    return null;
  }
  /** 주기 점검 — 실패 이벤트를 놓친 그림(플러그인이 켜지기 전)과 오래 걸리는 그림 */
  tick() {
    var _a;
    if (!this.enabled)
      return;
    const now = Date.now();
    for (const doc of this.docs) {
      for (const img of Array.from(doc.querySelectorAll('img[src^="http"]'))) {
        if (this.showingLocal(img))
          continue;
        const src = img.getAttribute("src");
        if (!((_a = this.candidates(src)) == null ? void 0 : _a.length))
          continue;
        let pendingForMs = 0;
        if (!img.complete) {
          const since = this.pendingSince.get(img);
          if (since === void 0)
            this.pendingSince.set(img, now);
          else
            pendingForMs = now - since;
        }
        const verdict = judgeImg({
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          pendingForMs,
          isSvg: isSvgUrl(src != null ? src : ""),
          lazy: img.loading === "lazy"
        });
        if (verdict === "swap")
          this.trySwap(img);
        else if (verdict === "ok")
          this.pendingSince.delete(img);
      }
    }
  }
  /** 볼트 사본으로 보여 주던 그림을 모두 원래 공개 주소로 되돌린다 — 다시 실패하면 다시 바뀐다 */
  restoreAll() {
    let count = 0;
    for (const doc of this.docs) {
      for (const img of Array.from(doc.querySelectorAll(`img[${REMOTE_ATTR}]`))) {
        const remote = img.getAttribute(REMOTE_ATTR);
        img.removeAttribute(REMOTE_ATTR);
        this.pendingSince.delete(img);
        if (remote && isLocalResourceSrc(img.getAttribute("src"))) {
          img.setAttribute("src", remote);
          count++;
        }
      }
    }
    return count;
  }
  announce() {
    const now = Date.now();
    if (now - this.lastNoticeAt < NOTICE_GAP_MS)
      return;
    this.lastNoticeAt = now;
    new import_obsidian26.Notice("A4P Image: \uD074\uB77C\uC6B0\uB4DC \uADF8\uB9BC\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD574 \uBCFC\uD2B8\uC5D0 \uC788\uB294 \uC0AC\uBCF8\uC73C\uB85C \uBCF4\uC5EC \uC90D\uB2C8\uB2E4. \uB178\uD2B8\uC758 \uC8FC\uC18C\uB294 \uBC14\uB00C\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
  }
};

// src/main.ts
var A4pImagePlugin = class extends import_obsidian27.Plugin {
  constructor() {
    super(...arguments);
    /** 업로더·감시·이름 정리가 같이 쓰는 이름 예약 */
    this.reservations = new NameReservations();
    /** 볼트에 사본 없이 실패한 붙여넣기 이미지 (세션 동안 메모리) */
    this.recovery = new RecoveryStore();
  }
  async onload() {
    await this.loadState();
    this.r2 = new R2Client(() => this.settings.r2);
    this.manifestStore = new ManifestStore(this.createManifestIO());
    const loaded = await this.manifestStore.load();
    if (loaded.kind === "recovered") {
      new import_obsidian27.Notice(
        `A4P Image: \uC5C5\uB85C\uB4DC \uBAA9\uB85D(index.json)\uC774 \uC190\uC0C1\uB3FC \uC6D0\uBB38\uC744 ${loaded.backupPath}\uC5D0 \uBCF4\uAD00\uD558\uACE0 \uC0C8 \uBAA9\uB85D\uC73C\uB85C \uC2DC\uC791\uD588\uC2B5\uB2C8\uB2E4.`,
        0
      );
    } else if (loaded.kind === "read-only") {
      new import_obsidian27.Notice(
        `A4P Image: \uC5C5\uB85C\uB4DC \uBAA9\uB85D(index.json)\uC744 \uC77D\uC9C0 \uBABB\uD574 \uC774\uBC88 \uC2E4\uD589 \uB3D9\uC548 \uBAA9\uB85D\uC744 \uC800\uC7A5\uD558\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4(\uAE30\uC874 \uAE30\uB85D \uBCF4\uD638). \uC6D0\uC778: ${loaded.error}`,
        0
      );
    }
    this.uploader = new Uploader(this);
    this.inserter = new Inserter(this);
    this.eagle = new EagleClient(() => this.settings.eagle.apiUrl);
    this.watcher = new NativeAttachmentWatcher(this);
    this.watcher.register();
    this.offline = new OfflineFallback(this);
    this.offline.register();
    if (import_obsidian27.Platform.isDesktopApp) {
      this.uploader.onUploaded = async (entry) => {
        var _a;
        const { enabled, registerOnUpload, folderId } = this.settings.eagle;
        if (!enabled || !registerOnUpload || !entry.localPath)
          return;
        if (!await this.eagle.isAvailable())
          return;
        const adapter = this.app.vault.adapter;
        if (!(adapter instanceof import_obsidian27.FileSystemAdapter))
          return;
        const absPath = adapter.getFullPath(entry.localPath);
        const name = (_a = entry.localPath.split("/").pop()) != null ? _a : entry.localPath;
        await this.eagle.addFromPath(absPath, name, folderId || void 0);
      };
    }
    this.addSettingTab(new A4pImageSettingTab(this.app, this));
    registerPasteHandlers(this);
    registerEditorTracker(this);
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof import_obsidian27.TFile)
          this.manifestStore.handleRename(oldPath, file.path);
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof import_obsidian27.TFile)
          this.manifestStore.handleDelete(file.path);
      })
    );
    this.registerView(VIEW_TYPE_A4P_IMAGE_GALLERY, (leaf) => new GalleryView(leaf, this));
    this.addRibbonIcon("image", "A4P Image \uAC24\uB7EC\uB9AC", () => {
      void this.activateGalleryView();
    });
    this.addCommand({
      id: "open-gallery",
      name: "\uC774\uBBF8\uC9C0 \uAC24\uB7EC\uB9AC \uC5F4\uAE30",
      callback: () => void this.activateGalleryView()
    });
    this.addCommand({
      id: "retry-failed-uploads",
      name: "\uC2E4\uD328\uD55C \uC5C5\uB85C\uB4DC \uC7AC\uC2DC\uB3C4",
      callback: () => void runRetryCommand(this)
    });
    this.addCommand({
      id: "recover-failed-pastes",
      name: "\uC2E4\uD328\uD55C \uBD99\uC5EC\uB123\uAE30 \uC774\uBBF8\uC9C0 \uBCF5\uAD6C",
      callback: () => new RecoveryModal(this.app, this).open()
    });
    this.addCommand({
      id: "repair-collided-urls",
      name: "\uC8FC\uC18C\uAC00 \uACB9\uCE5C \uC774\uBBF8\uC9C0 \uBCF5\uAD6C (\uBBF8\uB9AC\uBCF4\uAE30\xB7\uC120\uD0DD)",
      callback: () => void openCollisionRepair(this)
    });
    this.addCommand({
      id: "rename-note-images",
      name: "\uD604\uC7AC \uB178\uD2B8\uC758 \uC774\uBBF8\uC9C0 \uC774\uB984 \uC815\uB9AC (\uBBF8\uB9AC\uBCF4\uAE30\xB7\uC120\uD0DD)",
      editorCallback: (_editor, ctx) => {
        if (!ctx.file) {
          new import_obsidian27.Notice("\uD65C\uC131 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
          return;
        }
        void openRenameModal(this, ctx.file);
      }
    });
    this.addCommand({
      id: "register-note-images",
      name: "\uD604\uC7AC \uB178\uD2B8\uC758 \uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D (\uB9C1\uD06C \uC720\uC9C0\xB7\uC120\uD0DD \uBCC0\uD658)",
      editorCallback: (_editor, ctx) => {
        if (!ctx.file) {
          new import_obsidian27.Notice("\uD65C\uC131 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
          return;
        }
        void openRegisterModal(this, [ctx.file], { scopeLabel: `\uD604\uC7AC \uB178\uD2B8: ${ctx.file.basename}`, defaultMode: "keep-local", allNotesChecked: false });
      }
    });
    this.addCommand({
      id: "convert-current-note",
      name: "\uD604\uC7AC \uB178\uD2B8\uC758 \uB85C\uCEEC \uC774\uBBF8\uC9C0 \u2192 \uD074\uB77C\uC6B0\uB4DC \uBCC0\uD658",
      editorCallback: (_editor, ctx) => {
        const file = ctx.file;
        if (!file) {
          new import_obsidian27.Notice("\uD65C\uC131 \uB178\uD2B8\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.");
          return;
        }
        void openRegisterModal(this, [file], { scopeLabel: `\uD604\uC7AC \uB178\uD2B8: ${file.basename}`, defaultMode: "url", allNotesChecked: true });
      }
    });
    this.addCommand({
      id: "convert-vault",
      name: "\uBCFC\uD2B8 \uC804\uCCB4\uC758 \uB85C\uCEEC \uC774\uBBF8\uC9C0 \u2192 \uD074\uB77C\uC6B0\uB4DC \uBCC0\uD658",
      callback: () => {
        void openRegisterModal(this, this.app.vault.getMarkdownFiles(), { scopeLabel: "\uBCFC\uD2B8 \uC804\uCCB4", defaultMode: "url", allNotesChecked: true });
      }
    });
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        const notes = notesUnder(file);
        if (notes.length === 0)
          return;
        menu.addItem(
          (item) => item.setTitle(file instanceof import_obsidian27.TFolder ? "A4P Image: \uD3F4\uB354 \uB178\uD2B8\uC758 \uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D\u2026" : "A4P Image: \uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D\u2026").setIcon("upload-cloud").onClick(() => void openRegisterModal(this, notes, { scopeLabel: file.name, defaultMode: "keep-local", allNotesChecked: false }))
        );
      })
    );
    this.registerEvent(
      this.app.workspace.on("files-menu", (menu, files) => {
        const notes = [...new Set(files.flatMap((f) => notesUnder(f)))];
        if (notes.length === 0)
          return;
        menu.addItem(
          (item) => item.setTitle(`A4P Image: \uC120\uD0DD\uD55C \uB178\uD2B8 ${notes.length}\uAC1C\uC758 \uC774\uBBF8\uC9C0 \uD074\uB77C\uC6B0\uB4DC \uB4F1\uB85D\u2026`).setIcon("upload-cloud").onClick(
            () => void openRegisterModal(this, notes, { scopeLabel: `\uC120\uD0DD\uD55C \uB178\uD2B8 ${notes.length}\uAC1C`, defaultMode: "keep-local", allNotesChecked: false })
          )
        );
      })
    );
    this.addCommand({
      id: "migrate-base-url",
      name: "\uC774\uBBF8\uC9C0 \uC8FC\uC18C \uC77C\uAD04 \uBCC0\uACBD (\uB3C4\uBA54\uC778 \uC804\uD658\xB7\uC8FC\uC18C \uBCF5\uAD6C)",
      callback: () => new MigrateUrlModal(this.app, this).open()
    });
    this.addCommand({
      id: "unused-report",
      name: "\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uB9AC\uD3EC\uD2B8 \uC0DD\uC131",
      callback: () => void runUnusedReportCommand(this)
    });
    this.addCommand({
      id: "trash-unused",
      name: "\uBBF8\uC0AC\uC6A9 \uC774\uBBF8\uC9C0\xB7\uCCA8\uBD80 \uD734\uC9C0\uD1B5 \uC774\uB3D9 (\uC120\uD0DD\xB7\uC2B9\uC778 \uD544\uC694)",
      callback: () => void runTrashUnusedCommand(this)
    });
    if (import_obsidian27.Platform.isDesktopApp) {
      this.addCommand({
        id: "eagle-search-insert",
        name: "Eagle\uC5D0\uC11C \uC774\uBBF8\uC9C0 \uAC80\uC0C9\xB7\uC0BD\uC785",
        editorCheckCallback: (checking, editor, ctx) => {
          var _a;
          if (!this.settings.eagle.enabled)
            return false;
          if (checking)
            return true;
          void EagleSearchModal.open(this, editor, (_a = ctx.file) != null ? _a : null);
          return true;
        }
      });
    }
  }
  onunload() {
    var _a, _b;
    (_a = this.watcher) == null ? void 0 : _a.destroy();
    (_b = this.offline) == null ? void 0 : _b.restoreAll();
    void this.manifestStore.flush();
  }
  /** 열려 있는 갤러리 뷰 전체 갱신 — 삭제 등 매니페스트 변경 후 호출 */
  refreshGalleryViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_A4P_IMAGE_GALLERY)) {
      if (leaf.view instanceof GalleryView)
        leaf.view.refresh();
    }
  }
  async activateGalleryView() {
    var _a;
    const { workspace } = this.app;
    let leaf = (_a = workspace.getLeavesOfType(VIEW_TYPE_A4P_IMAGE_GALLERY)[0]) != null ? _a : null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf)
        return;
      await leaf.setViewState({ type: VIEW_TYPE_A4P_IMAGE_GALLERY, active: true });
    }
    void workspace.revealLeaf(leaf);
  }
  /**
   * index.json 입출력 — 파일 없음(null)과 읽기 실패(throw)를 구분한다.
   * 손상된 원문은 index.corrupt-날짜.json으로 먼저 보관한다 (덮어쓰지 않는다).
   */
  createManifestIO() {
    var _a;
    const dir = (_a = this.manifest.dir) != null ? _a : (0, import_obsidian27.normalizePath)(`${this.app.vault.configDir}/plugins/${this.manifest.id}`);
    const indexPath = (0, import_obsidian27.normalizePath)(`${dir}/index.json`);
    const adapter = this.app.vault.adapter;
    return {
      read: async () => {
        if (!await adapter.exists(indexPath))
          return null;
        return adapter.read(indexPath);
      },
      write: (content) => adapter.write(indexPath, content),
      backup: async (content) => {
        const d = /* @__PURE__ */ new Date();
        const pad = (n) => String(n).padStart(2, "0");
        const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
        let path = (0, import_obsidian27.normalizePath)(`${dir}/index.corrupt-${stamp}.json`);
        for (let i = 2; await adapter.exists(path); i++)
          path = (0, import_obsidian27.normalizePath)(`${dir}/index.corrupt-${stamp}-${i}.json`);
        await adapter.write(path, content);
        return path;
      }
    };
  }
  async loadState() {
    var _a, _b, _c, _d, _e;
    const raw = (_a = await this.loadData()) != null ? _a : {};
    const saved = (_b = raw.settings) != null ? _b : {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      r2: { ...DEFAULT_SETTINGS.r2, ...(_c = saved.r2) != null ? _c : {} },
      naming: mergeNamingSettings(saved.naming),
      compress: { ...DEFAULT_SETTINGS.compress, ...(_d = saved.compress) != null ? _d : {} },
      eagle: { ...DEFAULT_SETTINGS.eagle, ...(_e = saved.eagle) != null ? _e : {} }
    };
  }
  async persist() {
    const payload = { settings: this.settings };
    await this.saveData(payload);
  }
};
function notesUnder(file) {
  if (file instanceof import_obsidian27.TFile)
    return file.extension === "md" ? [file] : [];
  if (file instanceof import_obsidian27.TFolder) {
    const out = [];
    const walk = (f) => {
      for (const c of f.children) {
        if (c instanceof import_obsidian27.TFolder)
          walk(c);
        else if (c instanceof import_obsidian27.TFile && c.extension === "md")
          out.push(c);
      }
    };
    walk(file);
    return out;
  }
  return [];
}
