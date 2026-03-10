# PageReader Privacy Policy

**Last updated:** March 9, 2026

## Overview

PageReader is a text-to-speech browser extension that reads web pages aloud using locally-run neural TTS technology. Your privacy is important to us.

## Data Collection

**PageReader does not collect, store, or transmit any personal data.**

Specifically:

- **No analytics or tracking.** PageReader does not use any analytics services, cookies, or tracking mechanisms.
- **No user accounts.** PageReader does not require or support user accounts.
- **No data transmission.** All text-to-speech processing happens locally in your browser. Page text is never sent to any external server.

## Permissions

PageReader requests the following browser permissions:

- **Host permissions (`<all_urls>`)** — Required to extract text from web pages when you use the "Read from here" feature. PageReader only reads page content when you explicitly request it via the right-click context menu.
- **Scripting** — Used to inject a content script that extracts text from the current page. This only runs when you trigger the "Read from here" action.
- **Offscreen** — Used to run the TTS engine persistently in the background so audio playback continues while you browse.

## Network Requests

PageReader makes network requests only to download voice model files from Hugging Face (`huggingface.co/rhasspy/piper-voices`). These downloads occur when you install a new voice. No user data is included in these requests.

## Local Storage

Voice model files are stored locally in your browser's storage. No data is synced to the cloud.

## Changes

If this policy changes, the updated version will be posted here.

## Contact

For questions about this privacy policy, contact: jae+pagereader@tendermint.com
