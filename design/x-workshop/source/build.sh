set -eu
cd "$(dirname "$0")/.."
esbuild source/app.jsx --bundle --minify --legal-comments=external --charset=utf8 --define:process.env.NODE_ENV='"production"' --outfile=prototype/app.js
