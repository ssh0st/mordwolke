#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
file=hadoop-3.4.3-aarch64.tar.gz
sum=2f5c1719b801eedecc5bbed0d4c6d61d7c4850dbb5944fb79da24474f694cb5d0f00b07d1b54cade83f6ca492e1697225f47737cc1a4478ca04102062cf314d5
verify() { echo "$sum  $1" | shasum -a 512 -c -; }
if [[ -f "$file" ]] && verify "$file"; then exit 0; fi
for root in https://dlcdn.apache.org/hadoop/common https://archive.apache.org/dist/hadoop/common; do
  if curl -fL --retry 2 -o "$file.partial" "$root/hadoop-3.4.3/$file" && verify "$file.partial"; then
    mv "$file.partial" "$file"
    exit 0
  fi
done
exit 1
