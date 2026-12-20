.PHONY: zip clean test e2e icons

# The package for the Chrome Web Store: the extension, with its licence and notices.
zip:
	rm -f pagereader.zip
	cd extension && zip -q -r ../pagereader.zip . -x "*.svg" "*.DS_Store" "dev/*"
	zip -q pagereader.zip LICENSE.md NOTICE.md

# The browser tests need puppeteer (set NODE_PATH if it is installed elsewhere) and Chrome.
test:
	node --test tests/textfilter.test.js
	node --test tests/extract.test.js

# Needs a display and network (the voice is downloaded); click.js needs xdotool.
e2e:
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/click.js

icons:
	node tools/render-icons.js

clean:
	rm -f pagereader.zip
