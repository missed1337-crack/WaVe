FROM rust:1-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev make perl pkg-config
WORKDIR /src
COPY core ./core
RUN cargo build --release --locked --manifest-path core/Cargo.toml -p nuvo-sync-server

FROM debian:stable-slim
RUN useradd --system --create-home --uid 10001 nuvo && mkdir /data && chown nuvo /data
COPY --from=build /src/core/target/release/nuvo-sync-server /usr/local/bin/
USER nuvo
ENV NUVO_SYNC_DATA=/data/nuvo-sync.db NUVO_SYNC_BEHIND_PROXY=1
VOLUME /data
EXPOSE 4747
CMD ["nuvo-sync-server"]
