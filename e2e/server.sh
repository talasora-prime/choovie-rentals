#!/bin/sh
# Starts the build in .next the way the Docker image does. PORT and the settings come from the environment, then from .env.
set -eu
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
HOSTNAME=127.0.0.1 NODE_ENV=production exec node --env-file-if-exists=.env .next/standalone/server.js
