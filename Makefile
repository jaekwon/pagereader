.PHONY: build zip clean

build:
	cd web && npm run build-release
	cp web/build/release/bundle.js extension/piper/
	cp web/build/release/inference-worker.js extension/piper/
	cp web/build/release/sw.js extension/piper/

zip: build
	cd extension && zip -r ../pagereader.zip . -x "*.svg" "*.DS_Store"

clean:
	rm -f pagereader.zip
	rm -rf web/build
