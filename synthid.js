async function getSavedMedia() {
	const { media } = await chrome.storage.local.get("media");
	return media || null; // { src, pageUrl, ext, type, chunks, size, savedAt }
}

async function readFile(media) {
	const parts = [];
	for (let i = 0; i < media.chunks; i++) {
		const key = `mediaChunk${i}`;
		const b64 = (await chrome.storage.local.get(key))[key];
		if (b64 == null) throw new Error("saved media is incomplete");
		parts.push(await (await fetch(`data:application/octet-stream;base64,${b64}`)).blob());
	}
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

(async () => {
	const media = await getSavedMedia();
	if (!media) return console.log("no saved media yet");

	const upload = async () => {
		let file;
		try {
			file = await readFile(media);
		} finally {
			const keys = Array.from({ length: media.chunks }, (_, i) => `mediaChunk${i}`);
			chrome.storage.local.remove(["media", ...keys]);
		}

		const input = pickInput(file);
		const dt = new DataTransfer();
		dt.items.add(file);
		input.files = dt.files;

		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new Event("change", { bubbles: true }));
	};

	const check = () => {
		const html = document.querySelector(":has(> sid-account-avatar)")?.ariaDescribedByElements?.[0]
			?.innerHTML;
		if (html && !html.includes("Not signed in") && document.querySelector("input[type=file]")) {
			obs.disconnect();
			upload().catch((err) => console.error("upload failed:", err));
		}
	};
	const obs = new MutationObserver(check);
	obs.observe(document.body, {
		subtree: true,
		childList: true,
		characterData: true,
		attributes: true,
	});
	check();
})();
