# Field record

- Distribution: `callmap-go`
- Version: `0.1.0`
- Checker: Go 1.27.4
- Runtime: Go 1.27.4
- System: Linux 7.3.6-300.fc45.x86_64, x64
- Processor: 22 cores, Intel(R) Core(TM) Ultra 9 185H

## https://github.com/go-gitea/gitea

- Branch commit: `85211296ddcf2640d7e4110cb0d034cd92cf4c04`
- Base commit: `ff68b39c93d7b0d10e0f6629fb188f8f1c0b37d4`
- Exit code: 0
- First review: 52.7 s
- Cached review: 2.7 s
- Resolution rate: Go 1.27.4, 97.6%, 50840 of 52064 calls proved

Notes:

- callmap-go read only the Go files. Run callmap-ts review for the TypeScript files.

## https://github.com/etcd-io/etcd

- Branch commit: `4e090c033abc29636df2f844fbdd363adffcd90b`
- Base commit: `f577f0d80fc58210a94aee6e09aebf6b2ad96165`
- Exit code: 0
- First review: 1.4 s
- Cached review: 0.8 s
- Resolution rate: Go 1.27.4, 47.8%, 8400 of 17588 calls proved

Notes: none.

## https://github.com/hashicorp/consul

- Branch commit: `47416604dc48ca76199a7a568ceaf7308029e226`
- Base commit: `5013316066eb48d9dda7fad40830ed7446ebb28c`
- Exit code: 0
- First review: 19.0 s
- Cached review: 4.7 s
- Resolution rate: Go 1.27.4, 76.6%, 25231 of 32941 calls proved

Notes:

- callmap-go read only the Go files. Run callmap-ts review for the TypeScript files.

## https://github.com/caddyserver/caddy

- Branch commit: `679806f92d49e5b494200f2e90a93f228203a418`
- Base commit: `32bb6603b260841f6f9e9e69bbe2c00d7082323d`
- Exit code: 0
- First review: 2.1 s
- Cached review: 0.7 s
- Resolution rate: Go 1.27.4, 90.3%, 6174 of 6837 calls proved

Notes:

- callmap-go read only the Go files. Run callmap-ts review for the TypeScript files.

## https://github.com/spf13/cobra

- Branch commit: `adbc8813901bba65827259daa8e22ff94ec1f30e`
- Base commit: `75790e48fb73c8ba027e0163157a86ce8604ca3e`
- Exit code: 0
- First review: 0.1 s
- Cached review: 0.1 s
- Resolution rate: Go 1.27.4, 100.0%, 0 of 0 calls proved

Notes:

- callmap-go skipped the Go module at the root of the repo, because the go tool refused it: err: exit status 1: stderr: go: github.com/cpuguy83/go-md2man/v2@v2.0.6: module lookup disabled by GOPROXY=off
