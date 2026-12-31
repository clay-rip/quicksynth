# QuickSynth Changelog

## [1.3.0](https://codeberg.org/clay-rip/QuickSynth/releases/tag/v1.3.0)

> [`e2226219a0`](https://codeberg.org/clay-rip/QuickSynth/src/commit/e2226219a0abd1c7b302ce2fe9749d84396654ae)

### Added

- Support for Meta Content Seal

### Changed

- Renamed extension to no longer reference SynthID

<details>
<summary>Release timeline</summary>

<ul>
  <li>2026-12-30: Submitted to Mozilla and Google</li>
  <li>2026-12-30: Approved by Mozilla and published to Mozilla Add-ons</li>
</ul>

</details>

## [1.2.0](https://codeberg.org/clay-rip/QuickSynth/releases/tag/v1.2.0)

> [`d5ceceebb3`](https://codeberg.org/clay-rip/QuickSynth/src/commit/d5ceceebb3963f78d237c6907cbba824e59af8c0)

### Added

- Support for some temporary media (blob links)
- Message asking you to reload the page when QuickSynth hasn't loaded on it yet

### Changed

- Raised minimum Firefox version from 133 to 136
- Simplified how saved media is loaded into the SynthID page
- The SynthID page is checked less often while waiting to upload

### Fixed

- Right-clicking a thumbnail with a decorative overlay (like a play button) could sometimes check the overlay instead of the media
- Uploads failing on Firefox 133-135
- Very large files from servers that don't report Content-Length being fully downloaded into memory before being rejected
- Upload sometimes never starting if the media finished saving just as SynthID loads
- Media being kept indefinitely when the SynthID tab is closed while the file was still being saved (separate from the fix in 1.1.0)

<details>
<summary>Release timeline</summary>

<ul>
  <li>2026-12-13: Submitted to Mozilla and Google</li>
  <li>2026-12-13: Approved by Mozilla and published to Mozilla Add-ons</li>
  <li>2026-12-13: Approved by Google and published to the Chrome Web Store</li>
</ul>

</details>

## [1.1.0](https://codeberg.org/clay-rip/QuickSynth/releases/tag/v1.1.0)

> [`c2ffeb88ea`](https://codeberg.org/clay-rip/QuickSynth/src/commit/c2ffeb88eaccf835fb5bf75f47de883efcaf15b3)

### Added

- Prompt to sign in when you're signed out of SynthID
- Support for media inside web components
- Error message when an upload fails

### Fixed

- A second right-click upload sending the wrong file to the wrong tab
- Media being kept indefinitely if you closed the SynthID tab before the upload finished

<details>
<summary>Release timeline</summary>

<ul>
  <li>2026-12-12: Submitted to Mozilla and Google</li>
  <li>2026-12-13: Approved by Mozilla and published to Mozilla Add-ons</li>
  <li>2026-12-13: Approved by Google and published to the Chrome Web Store</li>
</ul>

</details>

## [1.0.1](https://codeberg.org/clay-rip/QuickSynth/releases/tag/v1.0.1)

> [`91a59dac6f`](https://codeberg.org/clay-rip/QuickSynth/src/commit/91a59dac6feabd2745f9ae8af5d820098c01ae8e)

### Added

- Privacy policy

### Changed

- Improved performance: the SynthID tab now opens immediately instead of waiting for the media to finish processing

<details>
<summary>Release timeline</summary>

<ul>
  <li>2026-12-05: Submitted to Mozilla and Google</li>
  <li>2026-12-07: Rejected by Google for lacking a privacy policy. Fixed and re-submitted the same day.</li>
  <li>2026-12-09: Approved by Mozilla and published to Mozilla Add-ons</li>
  <li>2026-12-12: Approved by Google and published to the Chrome Web Store</li>
</ul>

</details>

## 1.0.0

> [`3c48f9124b`](https://codeberg.org/clay-rip/QuickSynth/src/commit/3c48f9124b0030f8161ecbb3f052d45aace6d359)

- Initial version (not published to stores)
