# Authorship: what came from Jae, what came from Claude

PageReader is Jae Kwon's extension: a right-click "Read from here" that reads the page aloud inside the browser.
The idea, the name, what it should do and what it should sound like are his.

It began as a fork of Hai Phan's Piper TTS extension (LSD Software; `LICENSE` keeps that notice), whose 2024
commits are in the history. Jae's commits of March 2026 turned it into PageReader 1.0.0; three of them carry a
`Co-Authored-By: Claude Opus 4.6` trailer. Versions 1.1.0 to 1.2.0 (2026-11-29 to 2026-12-01) were written by
Claude (Anthropic's model, run through Claude Code as Jae's assistant) at his prompts and under his direction.
The commits of those versions are authored as Jae and carry no trailer; later ones name Claude in a
`Co-Authored-By` line. Either way this file is the record of who did what: his prompts verbatim and in order,
what each one set, and what Claude decided on its own.

The licence is Jae's choice and his file: the GNO Network GPL v6 with strong attribution, in `LICENSE.md` since
his commit of 2026-03-09.

## Jae's prompts, verbatim, in order (times in UTC)

**1.** 2026-11-29, 22:38:

> the pagereader plugin... i made that... but it doesn't show on the tabs which tab is being spoken. and also, it
> doesn't do well with letters and bullet points and ads etc, so there needs to be a filtering step... also see if
> you can find a better model to run locally for text to speech... it's been a few months.

Set: the speaker on the tab being read; the filter (`extract.js` picks the content, `textfilter.js` rewords or
drops what a voice spells out); a survey of speech models that run in a browser, which found Phonon.

**2.** 2026-11-30, 00:05:

> can you install it for me

Set: the build loaded in his own browser, straight from this repo's folder. (He did the drag onto the extensions
page himself.)

**3.** 00:21:

> i tried, it worked, but the voice is the same...

Set: Phonon wired in as the voice.

**4.** 00:57:

> the default voice is annoying. also, i think all those voices that are available are now trash... find a better
> voice, american accent, deeper tone, and delete all voice options i guess but make new ones, like a female voice
> among others. also when i click to hear a sample voice, there's no way to stop it.

Set: the long lists of voices replaced by a handful, an American man by default, women among them; a Test button
that stops what it started.

**5.** 02:24:

> give some feedback visually as to where it is reading. also the voice is too deep.

Set: the sentence being read highlighted on the page, the page following it; the default voice raised, and the
Tone slider.

**6.** 02:59:

> publish it.

Set: version 1.1.0 committed and pushed. Asked first about three calls the Piper code made to an outside server
(usage counts, voice popularity, an online phonemizer), he chose: "Strip them first". Since then nothing leaves
the browser but the voice downloads.

**7.** 2026-12-01, 15:43 and 18:48, on the way to the Chrome Web Store:

> open it and show me url

> go

**8.** 19:26:

> does the product description need to change?

**9.** 19:29:

> but before you do that, https://openbible.com/chapter/genesis/5.htm when reading this, the numbers like "2male and
> female".... those numbers shouldn't be read... there should be a filter for bible verse numbers, scripture verse
> numbers

Set: version 1.1.1, which leaves out the verse numbers of a scripture.

**10.** 2026-12-02, 02:20:

> remove the other voices besides the handful in dropdown, and dry the codebase

Set: version 1.2.0. Piper and the voices for other languages removed; what was written several times written once.

**11.** 2026-12-05, 06:07:

> walk me through publish it

Set: the steps for the Chrome Web Store, which he does by hand (the store's pages are closed to browser tools),
and this file.

**12.** 2026-12-20, 05:15:

> what? i'm back. i want to push to github and publish to the web store. license, Gno GPL with strong attribution
> see gno.land license

Set: the licence made plain everywhere. `LICENSE.md` already was the GNO Network GPL v6 with strong attribution,
its body word for word gno.land's, but the fork's MIT file still sat beside it as `LICENSE`, and GitHub labelled
the repository MIT. That notice moved into `NOTICE.md`; the README, the Help and the store package now state
the licence.

**13.** 05:25 to 05:32, at the Chrome Web Store, one step at a time:

> yup

> ok i uploaded it do the rest yourself

> submit for review?

Set: he uploaded version 1.2.1 himself. The rest stayed his too: the store's pages are closed to browser tools.

**14.** 05:35:

> how big are the models? can we host them? would that cause abuse?

Claude measured them (66 MB in all), set out the three places they could live (Hugging Face as before, a
server of his, or inside the extension), recommended the last, and asked: "Want me to build that next version
with the model inside the package?"

**15.** 05:38:

> yes

Set: version 1.3.0. The model and the voices ship inside the extension, and PageReader makes no network
requests at all.

### 2026-12-21: version 1.4.0

**16.**

> pagereader, i want an update that downloads from huggingface but logs to one of my servers for metrics: not which page people visit but usage only, and language, and model, and any feedback people have.

**17.**

> also put a link for feedback so people can suggest improvements.

**18.**

> also put a link for feedback so people can suggest improvements. and maybe a chat board in the bottom, like kourt.xyz has. and a clerk who answers questions and takes suggestions. i guess it doesn't need to be a separate feedback page. make the chat like kourt.xyz chat. or gno.world. user, country flag, username, anon default.

Set: the voice comes from Hugging Face again, the usage counts and what they may say, and the board with its
clerk at the foot of the popup.

### 2026-12-23: version 1.4.1

**19.**

> how about gno.live or something instead?

Set: the address of PageReader's own server, pagereader.gno.live instead of pagereader.kourt.xyz.

## A standing rule of his that shaped the work

"stop doing work on this laptop you're killing cpu... use digital ocean figure it out" (2026-10-20). So nothing
was built, run or tested on his laptop: the tests in `tests/` were written to run on a server of his, in a real
Chrome under a virtual display.

## What Claude decided on its own

So that the line is clear, these were not asked for in so many words:

- **The engine and the voices.** Choosing Phonon among the models surveyed, vendoring `phonon-tts` unchanged and
  pinning its downloads to commits; which five voices (picked by measuring the pitch and pace of all 37 English
  voices in Phonon's catalog), their names, and lowering a voice by slowing the audio clock. The Tone slider was
  Claude's answer to "too deep".
- **The mark on the tab.** A speaker before the title and in place of the icon, the note on the toolbar button,
  "Show tab" in the popup, and stopping when the tab is closed or leaves the page.
- **The filter.** What counts as page furniture, the rules for particular sites, and every rewording ("$5",
  "World War II", dates, web addresses).
- **The highlight.** Drawing it with the browser's highlight API so the page is not touched, finding each
  sentence by its first and last words, and letting go of the scroll when the reader scrolls away.
- **Verse numbers.** How one is told: by the page's markup, by counting up one by one, by the page being
  scripture; and what must keep its numbers (steps, amounts, dates, ranks, statutes). Unasked in the same
  change: footnote letters and the footnotes under them are skipped, a copyright notice at the foot of a page is
  not read, and "1 Chronicles" is said "First Chronicles".
- **In 1.2.0.** Keeping the browser's own speech engine and giving it the same five voices rather than removing
  it; deleting the voice files earlier versions had left on disk; the one way the parts talk to each other
  (`messages.js`); making room for the Help.
- **Around the licence.** Keeping the fork's MIT notice, in `NOTICE.md` rather than as the repository's
  `LICENSE`; putting `LICENSE.md` and `NOTICE.md` in the store package; the line in the Help that gives the
  copyright, the licence and no warranty; and quoting only public-domain translations of scripture in the tests.
- **In 1.3.0.** Proposing that the model go inside the package (his question was whether to host it); keeping
  the 64 MB file out of git, behind a script that fetches it and a list of checksums; switching off Phonon's
  cache of downloads; forbidding the extension's pages, in its manifest, from connecting anywhere; deleting the
  model that earlier versions had downloaded; and cutting the test browser off from the network.
- **In 1.4.0.** Asking before any usage count is sent, once, in the popup (the Chrome Web Store requires it); what a
  count holds, and that nothing ties two together; checking every download against its SHA-256 and taking a broken
  one up where it broke; the percent on the toolbar button; keeping the board shut, and its server unasked, until
  someone opens it; saying so when a page is in a language no voice speaks. The server's own choices are in its
  repository.
- **Along the way.** A fix for a new install whose first reading never spoke; `dev/reload.html`; the tests and
  their pages; the wording of the README, the Help, the privacy policy's sections on permissions and downloads,
  and the store description.

What Jae did with his own hands: loaded the extension into his browser, listened and judged each round, and
everything on the Chrome Web Store.
