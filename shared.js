const chunkKeys = (media) =>
	Array.from({ length: media.chunks }, (_, i) => `mediaChunk${media.tabId}_${i}`);

async function waitForMedia() {
	const tabId = await chrome.runtime.sendMessage({ type: "whoami" });
	const key = `media${tabId}`;

	return new Promise((resolve, reject) => {
		const done = (media) => {
			chrome.storage.onChanged.removeListener(onChange);
			resolve(media);
		};
		const onChange = (changes, area) => {
			if (area === "local" && changes[key]?.newValue) done(changes[key].newValue);
		};
		chrome.storage.onChanged.addListener(onChange);
		chrome.storage.local.get(key).then((got) => got[key] && done(got[key]), reject);
	});
}

async function readFile(media) {
	const keys = chunkKeys(media);
	const stored = await chrome.storage.local.get(keys);
	const parts = keys.map((key) => {
		if (stored[key] == null) throw new Error("saved media is incomplete");
		return Uint8Array.fromBase64(stored[key]);
	});
	const kind = media.type.split("/")[0];
	return new File(parts, `${kind}.${media.ext}`, { type: media.type });
}

function waitForElement(selector, timeout = 15000) {
	return new Promise((resolve, reject) => {
		const found = () => document.querySelector(selector);
		if (found()) return resolve(found());
		const obs = new MutationObserver(() => {
			if (found()) {
				obs.disconnect();
				clearTimeout(timer);
				resolve(found());
			}
		});
		const timer = setTimeout(() => {
			obs.disconnect();
			reject(new Error(`timed out waiting for ${selector}`));
		}, timeout);
		obs.observe(document.documentElement, { subtree: true, childList: true });
	});
}

const pageLoaded = () =>
	document.readyState === "complete"
		? Promise.resolve()
		: new Promise((resolve) => addEventListener("load", resolve, { once: true }));

// reads the saved media, then deletes this tab's copy
async function takeFile(media) {
	try {
		return await readFile(media);
	} finally {
		chrome.storage.local.remove([`media${media.tabId}`, ...chunkKeys(media)]);
	}
}

function putFile(input, file) {
	const dt = new DataTransfer();
	dt.items.add(file);
	input.files = dt.files;

	input.dispatchEvent(new Event("input", { bubbles: true }));
	input.dispatchEvent(new Event("change", { bubbles: true }));
}
