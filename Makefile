.PHONY: model zip clean test e2e icons

# The voice model and the voices, which are not in git: fetched into extension/model and checked.
model:
	sh tools/fetch-model.sh

# The package for the Chrome Web Store: the extension, with its licence and notices.
zip: model
	rm -f pagereader.zip
	cd extension && zip -q -r ../pagereader.zip . -x "*.svg" "*.DS_Store" "*.part" "dev/*"
	zip -q pagereader.zip LICENSE.md NOTICE.md

# The browser tests need puppeteer (set NODE_PATH if it is installed elsewhere) and Chrome.
test:
	node --test tests/textfilter.test.js
	node --test tests/extract.test.js

# Needs a display and the model; click.js needs xdotool. No network: the tests shut it off.
e2e: model
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/click.js

icons:
	node tools/render-icons.js

clean:
	rm -f pagereader.zip
