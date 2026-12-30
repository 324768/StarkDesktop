#!/bin/zsh
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
npx electron .
