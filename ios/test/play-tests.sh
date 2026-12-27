#!/bin/bash
# Opens the player on channels that fail in different ways and checks what it does. Usage: play-tests.sh <simulator> <bundle id>
DEV=$1; ID=$2; cd "$(dirname "$0")"; T=$(mktemp -d); BAD=0
tar xzf stream.tgz -C "$T"; SRV=
B=http://127.0.0.1:8790
run() { # name, seconds to wait, what the log must contain, what it must not, how, [other copy], [extra argument]
  local alt=""; [ -n "$6" ] && alt="{\"id\":\"2\",\"url\":\"$B/$6/u/p/2.m3u8\",\"fallback\":\"$B/$6/u/p/2.ts\"}"
  local p="{\"kind\":\"live\",\"live\":true,\"items\":[{\"id\":\"1\",\"title\":\"$1\",\"url\":\"$B/$5/u/p/1.m3u8\",\"fallback\":\"$B/$5/u/p/1.ts\"}],\"alts\":[$alt],\"buffer\":\"balanced\",\"accountUrl\":\"$B/$5/player_api.php\"}"
  [ -n "$SRV" ] && kill $SRV; sleep 0.5
  node streams.js "$T" 8790 >> "$T/server.log" 2>&1 & SRV=$!; sleep 1
  local D; D=$(xcrun simctl get_app_container "$DEV" $ID data); rm -f "$D/Documents/play.log"
  xcrun simctl terminate "$DEV" $ID 2>/dev/null; xcrun simctl launch "$DEV" $ID -playtest "$(printf %s "$p" | base64 | tr -d '\n')" $7 >/dev/null
  for _ in $(seq 1 "$2"); do sleep 1; grep -qE "$3" "$D/Documents/play.log" 2>/dev/null && break; done
  [ "$1" = "$SHOT" ] && xcrun simctl io "$DEV" screenshot ../../ci-shots/player-message.png >/dev/null 2>&1
  echo "── $1"; cat "$D/Documents/play.log" 2>/dev/null
  if grep -qE "$3" "$D/Documents/play.log" 2>/dev/null && ! grep -qE "$4" "$D/Documents/play.log"; then echo "   PASS"; else echo "   FAIL (wanted: $3)"; BAD=1; fi
}
SHOT="login expired"; mkdir -p ../../ci-shots
run "everything works"        40 "steady av"  "gave up|problem" good
run "HLS never answers"       50 "steady vlc" "gave up"         hang
run "remembers that"          40 "steady vlc" "try av|gave up"  hang "" -keep
run "HLS refused"             40 "steady vlc" "gave up"         refused
run "HLS has nothing in it"   50 "steady vlc" "gave up"         empty
run "starts then stops"       75 "gave up"    "steady"          stub
run "nothing answers"         75 "gave up"    "steady"          dead
run "login expired"           25 "gave up.*expired" "steady"    expired
run "login busy elsewhere"    75 "gave up.*another device" "steady" busy
run "second copy works"       60 "steady"     "gave up"         missing good
kill $SRV; exit $BAD
