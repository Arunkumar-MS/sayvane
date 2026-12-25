#!/bin/bash
# Downloads the smallest English speech model for tests, checks it and prints its path.
# Usage: scripts/fetch-test-model.sh <folder>
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
read -r url sha < <(python3 -c "import json,sys;m=[x for x in json.load(open(sys.argv[1]))['models'] if x['id']=='tiny.en'][0];print(m['url'],m['sha256'])" "$root/models/manifest.json" | tr -d '\r')
model="$1/tiny.en.bin"
curl -sSfL --retry 3 -o "$model" "$url"
python3 -c "import hashlib,sys;h=hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest();sys.exit(h!=sys.argv[2] and 'wrong checksum: '+h)" "$model" "$sha"
echo "$model"
