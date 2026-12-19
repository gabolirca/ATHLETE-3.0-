#!/usr/bin/env bash
B=$HOME/epg/node_modules/@embedded-postgres/linux-arm64/native/bin
$B/pg_ctl -D $HOME/epg/data -o "-p 54329 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -l $HOME/epg/pg.log -w start >/dev/null 2>&1
"$@"; rc=$?
$B/pg_ctl -D $HOME/epg/data -m fast stop >/dev/null 2>&1
exit $rc
