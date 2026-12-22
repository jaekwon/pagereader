.PHONY: model zip clean test e2e icons

# The voice model and the voices, for the tests to serve: fetched into tests/model and checked.
model:
	sh tools/fetch-model.sh

# The package for the Chrome Web Store: the extension, with its licence and notices.
zip:
	rm -f pagereader.zip
	cd extension && zip -q -r ../pagereader.zip . -x "*.svg" "*.DS_Store" "dev/*"
	zip -q pagereader.zip LICENSE.md NOTICE.md

# The browser tests need puppeteer (set NODE_PATH if it is installed elsewhere) and Chrome.
test:
	node --test tests/textfilter.test.js
	node --test tests/extract.test.js

# Needs a display and the model; click.js needs xdotool. No network: the tests shut it off, and play its part
# themselves. The four run side by side, each in a browser of its own.
e2e: model
	for t in e2e online board click; do \
	  (xvfb-run -a -s "-screen 0 1500x700x24" node tests/$$t.js > /tmp/pagereader-$$t.log 2>&1; echo "exit $$?" >> /tmp/pagereader-$$t.log) & sleep 1; \
	done; wait
	cd /tmp && cat pagereader-e2e.log pagereader-online.log pagereader-board.log pagereader-click.log
	cd /tmp && ! grep -L "^exit 0$$" pagereader-e2e.log pagereader-online.log pagereader-board.log pagereader-click.log | grep .

icons:
	node tools/render-icons.js

clean:
	rm -f pagereader.zip
