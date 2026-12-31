const TYPES = {
	jpg: "image/jpeg",
	png: "image/png",
	bmp: "image/bmp",
	webp: "image/webp",
	avif: "image/avif",
	heic: "image/heic",
	heif: "image/heif",
	tiff: "image/tiff",
	gif: "image/gif",
	mp4: "video/mp4",
	mov: "video/quicktime",
	webm: "video/webm",
	wav: "audio/wav",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	flac: "audio/flac",
	aac: "audio/aac",
	m4a: "audio/mp4",
	m4v: "video/x-m4v",
	oga: "audio/ogg",
	opus: "audio/ogg",
};

const SERVICES = [
	{
		id: "synthid",
		name: "SynthID",
		url: "https://synthid.com",
		exts: "jpg png bmp webp avif heic heif tiff gif mp4 mov webm wav mp3 ogg flac aac m4a".split(" "),
	},
	{
		id: "meta",
		name: "Meta",
		url: "https://www.meta.com/actions/ai-content-check/",
		exts: "jpg png gif webp mp4 m4v mov webm wav mp3 m4a aac ogg oga opus flac".split(" "),
	},
];
const EXT_ALIASES = { jpeg: "jpg", tif: "tiff" };
const MIME_ALIASES = {
	"image/jpg": "jpg",
	"image/pjpeg": "jpg",
	"image/x-ms-bmp": "bmp",
	"image/heic-sequence": "heic",
	"image/heif-sequence": "heif",
	"audio/x-wav": "wav",
	"audio/wave": "wav",
	"audio/vnd.wave": "wav",
	"audio/mp3": "mp3",
	"audio/x-flac": "flac",
	"audio/x-aac": "aac",
	"audio/x-m4a": "m4a",
	"audio/m4a": "m4a",
	"audio/opus": "opus",
	"video/m4v": "m4v",
	"application/ogg": "ogg",
};

const MAX_BYTES = 100 * 1024 * 1024;
const CHUNK = 6 * 1024 * 1024;
const chunkKeys = (tabId, n) => Array.from({ length: n }, (_, i) => `mediaChunk${tabId}_${i}`);

chrome.runtime.onInstalled.addListener(() => {
	// clear items left over from the previous version
	chrome.contextMenus.removeAll(() => {
		const items = [
			...SERVICES.map((s) => ({ id: s.id, title: `Check with ${s.name}` })),
			{ id: "all", title: "Check with both" },
		];
		for (const item of items) chrome.contextMenus.create({ ...item, contexts: ["all"] });
	});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
	try {
		await chrome.tabs.sendMessage(
			tab.id,
			{ type: "grab", service: info.menuItemId },
			{ frameId: info.frameId },
		);
	} catch {
		chrome.scripting
			.executeScript({
				target: { tabId: tab.id },
				func: () => alert("Reload this page, then try QuickSynth again."),
			})
			.catch(() => {});
	}
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
	if (msg.type === "whoami") {
		respond(sender.tab?.id ?? null);
		return;
	}
	const job =
		msg.type === "save"
			? save(msg.url, msg.service)
			: msg.type === "blob-chunk"
				? receiveBlobChunk(msg)
				: null;
	if (!job) return;
	job.then(
		() => respond({ ok: true }),
		(err) => respond({ ok: false, error: err?.message || String(err) }),
	);
	return true;
});

async function readCapped(res) {
	const parts = [];
	let size = 0;
	for await (const part of res.body ?? []) {
		size += part.length;
		if (size > MAX_BYTES) throw tooBig();
		parts.push(part);
	}
	return new Blob(parts, { type: res.headers.get("content-type") || "" });
}

async function save(url, service) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
	if (Number(res.headers.get("content-length")) > MAX_BYTES) throw tooBig();

	await send(await readCapped(res), url, service);
}

const pending = new Map();

async function receiveBlobChunk({ id, index, total, url, mime, data, service }) {
	let upload = pending.get(id);
	if (!upload) {
		if (index !== 0) throw new Error("Upload was interrupted, please try again");
		upload = { parts: [], size: 0 };
		pending.set(id, upload);
	}
	try {
		if (index !== upload.parts.length) throw new Error("Upload chunks arrived out of order");
		const bytes = Uint8Array.fromBase64(data);
		upload.size += bytes.length;
		if (upload.size > MAX_BYTES) throw tooBig();
		upload.parts.push(bytes);
		if (upload.parts.length < total) return;

		pending.delete(id);
		const blob = new Blob(upload.parts, { type: mime });
		await send(blob, url, service);
	} catch (err) {
		pending.delete(id);
		throw err;
	}
}

// detect the type before opening anything
async function send(blob, url, service) {
	const head = new Uint8Array(await blob.slice(0, 128).arrayBuffer());
	const ext = detectExt(head, blob.type, url);
	if (!ext) {
		throw new Error("Unsupported file type. Supported: " + Object.keys(TYPES).join(", ").toUpperCase());
	}

	const wanted = SERVICES.filter((s) => service === "all" || s.id === service);
	const targets = wanted.filter((s) => s.exts.includes(ext));
	if (!targets.length) throw new Error(`${wanted[0].name} doesn't support .${ext} files`);

	const tabs = await openTabs(targets.map((s) => s.url));
	await Promise.all(tabs.map((tab) => deliver(tab.id, blob, ext)));
}

async function openTabs([first, second]) {
	const left = await chrome.tabs.create({ url: first });
	if (!second) return [left];

	let right;
	try {
		right = await chrome.tabs.create({ url: second, splitWithTabId: left.id });
	} catch (err) {
		// split view needs Chrome 155+, otherwise use a normal background tab
		console.warn("couldn't open split view:", err);
		right = await chrome.tabs.create({ url: second, active: false });
	}
	return [left, right];
}

async function deliver(tabId, blob, ext) {
	const chunks = Math.ceil(blob.size / CHUNK);
	try {
		await writeChunks(tabId, blob, chunks);
		await chrome.storage.local.set({
			[`media${tabId}`]: { ext, type: TYPES[ext], chunks, tabId },
		});

		await chrome.tabs.get(tabId).catch(() => {
			throw new Error("The checker tab was closed before the file finished loading");
		});
	} catch (err) {
		chrome.tabs.remove(tabId).catch(() => {});
		await chrome.storage.local.remove([`media${tabId}`, ...chunkKeys(tabId, chunks)]);
		throw err;
	}
}

async function writeChunks(tabId, blob, chunks) {
	let inflight = Promise.resolve();
	for (let i = 0; i < chunks; i++) {
		const piece = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
		const b64 = piece.toBase64();
		await inflight;
		inflight = chrome.storage.local.set({ [`mediaChunk${tabId}_${i}`]: b64 });
	}
	await inflight;
}

const tooBig = () => new Error(`File is larger than ${MAX_BYTES / 1024 / 1024} MB`);

chrome.tabs.onRemoved.addListener(async (tabId) => {
	const key = `media${tabId}`;
	const { [key]: media } = await chrome.storage.local.get(key);
	await chrome.storage.local.remove([key, ...chunkKeys(tabId, media?.chunks ?? 0)]);
});

chrome.runtime.onStartup.addListener(() => chrome.storage.local.clear());

function detectExt(head, mime, url) {
	const fromMime = extFromMime(mime);
	const fromUrl = extFromUrl(url);
	const magic = sniff(head);
	// some extensions share a container, so the name or mime type has to tell them apart
	const variants = { mp4: ["m4a", "mov", "m4v"], ogg: ["oga", "opus"] }[magic];
	const variant = [fromMime, fromUrl].find((e) => variants?.includes(e));
	if (variant) return variant;
	const hint = fromMime || fromUrl;
	return magic || (hint && Object.hasOwn(TYPES, hint) ? hint : null);
}

function extFromMime(mime) {
	const m = (mime || "").split(";")[0].trim().toLowerCase();
	return Object.keys(TYPES).find((ext) => TYPES[ext] === m) || MIME_ALIASES[m] || null;
}

function extFromUrl(url) {
	if (url.startsWith("data:")) return null;
	try {
		const raw = new URL(url).pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
		return raw && (EXT_ALIASES[raw] || raw);
	} catch {
		return null;
	}
}

function sniff(b) {
	const str = (s, e) => String.fromCharCode(...b.subarray(s, e));
	const starts = (...bytes) => bytes.every((v, i) => b[i] === v);

	if (starts(0xff, 0xd8, 0xff)) return "jpg";
	if (starts(0x89, 0x50, 0x4e, 0x47)) return "png";
	if (str(0, 4) === "GIF8") return "gif";
	if (starts(0x42, 0x4d) && !b[6] && !b[7] && !b[8] && !b[9]) return "bmp";
	if (starts(0x49, 0x49, 0x2a, 0x00) || starts(0x4d, 0x4d, 0x00, 0x2a)) return "tiff";
	if (str(0, 4) === "RIFF") {
		const kind = str(8, 12);
		return kind === "WEBP" ? "webp" : kind === "WAVE" ? "wav" : null;
	}
	if (str(4, 8) === "ftyp") return sniffIsoBmff(b, str);
	if (starts(0x1a, 0x45, 0xdf, 0xa3)) return "webm";
	if (str(0, 4) === "OggS") return "ogg";
	if (str(0, 4) === "fLaC") return "flac";
	if (str(0, 3) === "ID3") return "mp3";
	if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return "aac"; // ADTS: layer bits are 00
	if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return "mp3";
	return null;
}

function sniffIsoBmff(b, str) {
	const size = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
	const brands = [str(8, 12)]; // major brand, then compatible brands
	for (let i = 16; i + 4 <= Math.min(size, b.length); i += 4) brands.push(str(i, i + 4));
	const has = (...xs) => brands.some((x) => xs.includes(x));

	if (has("avif", "avis")) return "avif";
	if (has("heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs")) return "heic";
	if (has("mif1", "msf1", "heif")) return "heif";
	if (brands[0] === "qt  ") return "mov";
	if (brands[0] === "M4A " || brands[0] === "M4B ") return "m4a";
	return "mp4";
}
