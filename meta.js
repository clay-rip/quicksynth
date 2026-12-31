(async () => {
	const media = await waitForMedia();

	try {
		const file = await takeFile(media);
		await pageLoaded();
		await waitForElement('input[type="file"]', 30000);
		// give it a sec to run js
		await new Promise((resolve) => setTimeout(resolve, 1000));
		putFile(document.querySelector('input[type="file"]'), file);
	} catch (err) {
		console.error("upload failed:", err);
		alert("QuickSynth couldn't load the file: " + err.message);
	}
})();
