# Code+ judge: runbox + the judge API in one image.
# Build from the repo root:   docker build -f judge/Dockerfile -t codeplus-judge .
# Run (runbox needs namespaces, mounts and cgroups, so the container must be privileged):
#   docker run -d --privileged --cgroupns=private -p 8080:8080 \
#     -e SUPABASE_URL=... -e SUPABASE_SERVICE_ROLE_KEY=... -e ALLOWED_ORIGINS=https://your-site \
#     codeplus-judge
FROM node:22-bookworm-slim AS node

FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc-13 g++-13 libc6-dev python3.12 make ca-certificates \
 && rm -rf /var/cache/apt/archives/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY Makefile ./
COPY src src
COPY scripts scripts
# The sandbox rootfs holds only the packages' own files (no app code, no secrets).
RUN make CC=gcc-13 && ./scripts/make-judge-rootfs.sh /var/lib/runbox/judge-rootfs \
 && rm -rf /var/lib/apt/lists/*

# The judge reads the built-in problem catalog straight from the web app's source.
COPY web/package.json web/package.json
COPY web/src/data web/src/data
COPY web/src/lib/types.ts web/src/lib/types.ts
COPY judge/package.json judge/
COPY judge/src judge/src
COPY judge/tests judge/tests
COPY judge/docker-entrypoint.sh judge/
RUN python3.12 judge/tests/generate.py judge/data

ENV RUNBOX_BIN=/app/runbox PORT=8080 NODE_ENV=production
EXPOSE 8080
ENTRYPOINT ["/app/judge/docker-entrypoint.sh"]
CMD ["node", "judge/src/server.ts"]
