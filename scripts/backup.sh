#!/bin/sh
set -eu
umask 077
exec node /opt/backup/backup.mjs
