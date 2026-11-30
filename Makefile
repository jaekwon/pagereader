.PHONY: build zip clean test e2e icons

build:
	cd web && npm run build-release
	cp web/build/release/bundle.js extension/piper/
	cp web/build/release/inference-worker.js extension/piper/
	cp web/build/release/sw.js extension/piper/

zip: build
	cd extension && zip -r ../pagereader.zip . -x "*.svg" "*.DS_Store" "dev/*"

# The browser tests need puppeteer (set NODE_PATH if it is installed elsewhere) and Chrome.
test:
	node --test tests/textfilter.test.js
	node --test tests/extract.test.js

# Needs a display and network (the default voice is downloaded); click.js needs xdotool.
e2e:
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
	PAGEREADER_E2E_VOICE=piper xvfb-run -a -s "-screen 0 1500x700x24" node tests/e2e.js
	xvfb-run -a -s "-screen 0 1500x700x24" node tests/click.js

icons:
	node tools/render-icons.js

clean:
	rm -f pagereader.zip
	rm -rf web/build
