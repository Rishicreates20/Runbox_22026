#!/usr/bin/env bash
# Builds the read-only rootfs the Code+ judge uses for compiling and running
# submissions: GCC 13 (C11, C++17), Python 3.12, sh and cat.
# Usage: make-judge-rootfs.sh OUTDIR
#
# Debian/Ubuntu only. It copies the files of the needed packages and their
# dependencies (from dpkg's file lists), so nothing else from the host, such
# as the judge server's own files or secrets, ends up inside the sandbox.
set -euo pipefail

out=${1:?usage: make-judge-rootfs.sh OUTDIR}
pkgs=(g++-13 gcc-13 python3.12 coreutils dash)

closure=$(apt-cache depends --recurse --no-recommends --no-suggests --no-conflicts \
            --no-breaks --no-replaces --no-enhances "${pkgs[@]}" 2>/dev/null \
          | grep -v '^ ' | sort -u)

rm -rf "$out"
mkdir -p "$out"/usr/{bin,lib,lib64,sbin}
# Merged /usr layout, so paths like /lib/x86_64-linux-gnu land under /usr/lib.
ln -s usr/bin "$out/bin"; ln -s usr/lib "$out/lib"
ln -s usr/lib64 "$out/lib64"; ln -s usr/sbin "$out/sbin"

n=0
for p in $closure; do
  dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q 'ok installed' || continue
  n=$((n + 1))
  dpkg -L "$p" | while read -r f; do
    case $f in /usr/share/doc*|/usr/share/man*|/usr/share/info*|/usr/share/locale*|/usr/share/lintian*) continue ;; esac
    if [[ -L $f || -f $f ]]; then
      cp -a --parents "$f" "$out" 2>/dev/null || true
    fi
  done
done

# Unversioned names the judge calls.
ln -sf gcc-13 "$out/usr/bin/gcc"
ln -sf g++-13 "$out/usr/bin/g++"
ln -sf python3.12 "$out/usr/bin/python3"
ln -sf dash "$out/usr/bin/sh"

mkdir -p "$out"/{etc,box,tmp,proc,dev}
chmod 1777 "$out/tmp"
cat > "$out/etc/passwd" <<P
root:x:0:0:root:/root:/bin/sh
nobody:x:65534:65534:nobody:/box:/bin/sh
P
cat > "$out/etc/group" <<G
root:x:0:
nogroup:x:65534:
G
echo "127.0.0.1 localhost runbox" > "$out/etc/hosts"

chown -R root:root "$out"
chmod -R a+rX "$out"
echo "judge rootfs ready: $out ($n packages, $(du -sh "$out" | cut -f1))"
