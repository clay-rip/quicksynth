let lastX = 0,
	lastY = 0;

const MEDIA_EXT =
	/\.(jpe?g|png|bmp|webp|avif|heic|heif|tiff?|gif|mp4|m4v|mov|webm|wav|mp3|ogg|oga|opus|flac|aac|m4a)$/i;

document.addEventListener(
	"contextmenu",
	(e) => {
		lastX = e.clientX;
		lastY = e.clientY;
	},
	true,
);

chrome.runtime.onMessage.addListener(async (msg) => {
	if (msg.type !== "grab") return;

	const url = findMediaAt(lastX, lastY);
	if (!url) return alert("No image, video or audio found under cursor");

	let res;
	try {
		res = url.startsWith("blob:")
			? await sendBlob(url, msg.service)
			: await chrome.runtime.sendMessage({ type: "save", url, service: msg.service });
	} catch (err) {
		res = { ok: false, error: err?.message || String(err) };
	}
	if (!res?.ok) alert("Couldn't check this file: " + (res?.error || "unknown error"));
});

const MAX_BYTES = 100 * 1024 * 1024;
const CHUNK = 6 * 1024 * 1024;

async function sendBlob(url, service) {
	let blob;
	try {
		blob = await (await fetch(url)).blob();
	} catch {
		return {
			ok: false,
			error:
				"cannot check this blob url (e.g. YouTube/Instagram video, livestream, drm-protected content, etc)",
		};
	}
	if (blob.size > MAX_BYTES)
		return { ok: false, error: `File is larger than ${MAX_BYTES / 1024 / 1024} MB` };

	const id = crypto.randomUUID();
	const total = Math.max(1, Math.ceil(blob.size / CHUNK));
	for (let index = 0; index < total; index++) {
		const piece = new Uint8Array(await blob.slice(index * CHUNK, (index + 1) * CHUNK).arrayBuffer());
		const res = await chrome.runtime.sendMessage({
			type: "blob-chunk",
			id,
			index,
			total,
			url,
			service,
			mime: blob.type,
			data: piece.toBase64(),
		});
		if (!res?.ok) return res;
	}
	return { ok: true };
}

function* elementsAt(root, x, y, seen = new Set()) {
	for (const el of root.elementsFromPoint(x, y)) {
		if (el.shadowRoot && !seen.has(el.shadowRoot)) {
			seen.add(el.shadowRoot);
			yield* elementsAt(el.shadowRoot, x, y, seen);
		}
		yield el;
	}
}

// inspired by the behaviour of Image Max URL: https://github.com/qsniyg/maxurl
function findMediaAt(x, y) {
	const stack = [...elementsAt(document, x, y)];

	for (const el of stack) {
		if (el instanceof HTMLImageElement) return el.currentSrc || el.src;

		if (el instanceof HTMLVideoElement || el instanceof HTMLAudioElement) {
			const src = el.currentSrc || el.src || el.querySelector("source[src]")?.src;
			if (src) return src;
			if (el.poster) return el.poster;
		}

		const a = el.closest("a[href]");
		if (a instanceof HTMLAnchorElement && MEDIA_EXT.test(a.pathname)) return a.href;
	}

	// last resort
	for (const el of stack) {
		const bg = getComputedStyle(el).backgroundImage;
		const m = bg && bg.match(/url\((['"]?)(.*?)\1\)/);
		if (m) return new URL(m[2], location.href).href;
	}
	return null;
}
