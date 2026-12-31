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
		const file = await takeFile(media);
		putFile(pickInput(file), file);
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
