# PageReader Privacy Policy

**Last updated:** November 29, 2026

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

- **Active tab** — Lets PageReader read the page you are on when you ask it to with the "Read from here" action in the right-click menu. It has no access to any page otherwise.
- **Scripting** — Used to run, in the page you asked it to read, the scripts that take its text, mark the tab and highlight the sentence being read. This only happens when you trigger the "Read from here" action.
- **Offscreen** — Used to run the TTS engine persistently in the background so audio playback continues while you browse.

## Network Requests

PageReader makes network requests only to download voice model files from Hugging Face: `huggingface.co/gradium/phonon-31m-en` and `huggingface.co/gradium/phonon-voices` for the Phonon voices, `huggingface.co/rhasspy/piper-voices` for the Piper voices. These downloads occur the first time a Phonon voice speaks and when you install a Piper voice. No user data is included in these requests.

## Local Storage

Voice model files are stored locally in your browser's storage. No data is synced to the cloud.

## Changes

If this policy changes, the updated version will be posted here.

## Contact

For questions about this privacy policy, contact: jae+pagereader@tendermint.com
