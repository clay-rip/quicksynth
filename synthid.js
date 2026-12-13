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

function pickInput(file) {
	const inputs = [...document.querySelectorAll("input[type=file]")];
	const ext = "." + file.name.split(".").pop();
	const accepts = (input) => {
		const tokens = input.accept
			.toLowerCase()
			.split(",")
			.map((t) => t.trim())
			.filter(Boolean);
		return (
			!tokens.length ||
			tokens.some(
				(t) => t === ext || t === file.type || (t.endsWith("/*") && file.type.startsWith(t.slice(0, -1))),
			)
		);
	};
	return inputs.find(accepts) || inputs[0];
}

async function hasFirebaseAuthData() {
	const dbs = await indexedDB.databases();
	if (!dbs.some((d) => d.name === "firebaseLocalStorageDb")) return false;

	const db = await new Promise((resolve, reject) => {
		const req = indexedDB.open("firebaseLocalStorageDb");
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	try {
		if (!db.objectStoreNames.contains("firebaseLocalStorage")) return false;
		const count = await new Promise((resolve, reject) => {
			const req = db
				.transaction("firebaseLocalStorage", "readonly")
				.objectStore("firebaseLocalStorage")
				.count();
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		return count > 0;
	} finally {
		db.close();
	}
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

async function promptSignInIfNeeded() {
	await pageLoaded();
	if (await hasFirebaseAuthData()) return;

	(await waitForElement("button:has(sid-account-avatar)")).click(); // profile picture
	await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	(await waitForElement(".account-section.sign-in-section > button")).click(); // sign in button
}

(async () => {
	const media = await waitForMedia();

	const upload = async () => {
		let file;
		try {
			file = await readFile(media);
		} finally {
			chrome.storage.local.remove([`media${media.tabId}`, ...chunkKeys(media)]);
		}

		const input = pickInput(file);
		const dt = new DataTransfer();
		dt.items.add(file);
		input.files = dt.files;

		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new Event("change", { bubbles: true }));
	};

	const check = () => {
		if (!document.querySelector("input[type=file]")) return;
		const html = document.querySelector(":has(> sid-account-avatar)")?.ariaDescribedByElements?.[0]
			?.innerHTML;
		if (html && !html.includes("Not signed in")) {
			obs.disconnect();
			clearTimeout(timer);
			upload().catch((err) => {
				console.error("upload failed:", err);
				alert("QuickSynth couldn't load the file: " + err.message);
			});
		}
	};

	let timer = 0;
	const obs = new MutationObserver(() => {
		timer ||= setTimeout(() => {
			timer = 0;
			check();
		}, 150);
	});
	obs.observe(document.body, {
		subtree: true,
		childList: true,
		characterData: true,
		attributes: true,
	});
	check();

	promptSignInIfNeeded().catch((err) => console.warn("couldn't open sign-in dialog:", err));
})();
