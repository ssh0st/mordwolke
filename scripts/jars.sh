#!/usr/bin/env bash
set -euo pipefail
jar_dir=data/jars/4.1.3
mkdir -p "$jar_dir"
fetch(){
  local path="$1" artifact="$2" version="$3" url file
  file="$artifact-$version.jar"
  url="https://repo.maven.apache.org/maven2/$path/$artifact/$version/$file"
  [[ -s "$jar_dir/$file" ]] && return 0
  curl -fsSL --retry 3 "$url" -o "$jar_dir/$file.partial"
  local sum
  sum=$(curl -fsSL --retry 3 "$url.sha1")
  echo "$sum  $jar_dir/$file.partial" | shasum -c -
  mv "$jar_dir/$file.partial" "$jar_dir/$file"
}
fetch org/apache/spark spark-sql-kafka-0-10_2.13 4.1.3
fetch org/apache/spark spark-token-provider-kafka-0-10_2.13 4.1.3
fetch org/apache/kafka kafka-clients 3.9.1
fetch org/apache/commons commons-pool2 2.12.1
