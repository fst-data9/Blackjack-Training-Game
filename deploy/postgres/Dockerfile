FROM docker.io/library/postgres:16.16-alpine3.24

# Alpine's su-exec safely drops privileges for the official entrypoint without
# shipping the vulnerable Go-based gosu binary.
# Install patched system libraries from the existing Alpine release.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client libcrypto3 libssl3 krb5-libs libxml2 libxslt \
    && apk add --no-cache su-exec \
    && sed -i 's/exec gosu postgres/exec su-exec postgres/' /usr/local/bin/docker-entrypoint.sh \
    && rm /usr/local/bin/gosu
