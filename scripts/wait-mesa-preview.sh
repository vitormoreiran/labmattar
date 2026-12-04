#!/usr/bin/env bash
set -euo pipefail

attempts=${1:?Informe o número de tentativas.}
revision=${GITHUB_SHA:?Informe a revisão a conferir.}
url=https://labmattar-mesa-previa.vitormoreiran.workers.dev/mesa-preview-revision.txt

for ((attempt = 1; attempt <= attempts; attempt++)); do
  if published=$(curl --fail --silent --location --max-time 8 "$url?commit=$revision&attempt=$attempt") && [[ "$published" == "$revision" ]]; then
    echo "A prévia serve a revisão $revision."
    exit 0
  fi
  if ((attempt < attempts)); then sleep 10; fi
done

echo "A prévia ainda não serve a revisão $revision. Verifique a execução de publicação." >&2
exit 1
