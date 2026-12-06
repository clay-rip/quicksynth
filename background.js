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
};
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
	"application/ogg": "ogg",
};

const MAX_BYTES = 100 * 1024 * 1024;
const CHUNK = 6 * 1024 * 1024;
const chunkKeys = (n) => Array.from({ length: n }, (_, i) => `mediaChunk${i}`);

chrome.runtime.onInstalled.addListener(() => {
	chrome.contextMenus.create({
		id: "synthid",
		title: "Is this AI?",
		contexts: ["all"],
	});
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
	chrome.tabs.sendMessage(tab.id, { type: "grab" }, { frameId: info.frameId });
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
	if (msg.type === "whoami") {
		respond(sender.tab?.id ?? null);
		return;
	}
	if (msg.type !== "save") return;
	save(msg.url, sender.tab?.url).then(
		() => respond({ ok: true }),
		(err) => respond({ ok: false, error: err?.message || String(err) }),
	);
	return true;
});

async function save(url, pageUrl) {
	if (url.startsWith("blob:")) {
		throw new Error(
			"cannot check blob urls (e.g. YouTube/Instagram video, livestream, drm-protected content, etc)",
		);
	}

	const res = await fetch(url);
	if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
	if (Number(res.headers.get("content-length")) > MAX_BYTES) throw tooBig();

	await clearSaved();
	const tab = await chrome.tabs.create({ url: "https://synthid.com" });
	let chunks = 0;
	try {
		const blob = await res.blob();
		if (blob.size > MAX_BYTES) throw tooBig();

		const head = new Uint8Array(await blob.slice(0, 128).arrayBuffer());
		const ext = detectExt(head, blob.type, url);
		if (!ext) {
			throw new Error("Unsupported file type. Supported: " + Object.keys(TYPES).join(", ").toUpperCase());
		}

		chunks = Math.ceil(blob.size / CHUNK);
		await writeChunks(blob, chunks);
		await chrome.storage.local.set({
			media: { src: url, pageUrl, ext, type: TYPES[ext], chunks, size: blob.size, savedAt: Date.now(), tabId: tab.id },
		});
	} catch (err) {
		chrome.tabs.remove(tab.id).catch(() => {});
		await chrome.storage.local.remove(chunkKeys(chunks));
		throw err;
	}
}

async function writeChunks(blob, chunks) {
	let inflight = Promise.resolve();
	for (let i = 0; i < chunks; i++) {
		const piece = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
		const b64 = toBase64(piece);
		await inflight;
		inflight = chrome.storage.local.set({ [`mediaChunk${i}`]: b64 });
	}
	await inflight;
}

const tooBig = () => new Error(`File is larger than ${MAX_BYTES / 1024 / 1024} MB`);

async function clearSaved() {
	const { media } = await chrome.storage.local.get("media");
	await chrome.storage.local.remove(["media", "image", ...chunkKeys(media?.chunks ?? 0)]);
}

function toBase64(bytes) {
	if (typeof bytes.toBase64 === "function") return bytes.toBase64();
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary);
}

function detectExt(head, mime, url) {
	const hint = extFromMime(mime) || extFromUrl(url);
	const magic = sniff(head);
	if (magic === "mp4" && (hint === "m4a" || hint === "mov")) return hint;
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
