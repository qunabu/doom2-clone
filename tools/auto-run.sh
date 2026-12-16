#!/bin/bash
# Automatic milestone runner for Qwen Code.
# Each task runs in a fresh `qwen` session (clean context), which reads
# PROGRESS.md to see what earlier sessions finished, then continues.
#
#   bash tools/auto-run.sh            run until everything is DONE or something blocks
#   touch STOP                        stop after the current session finishes
#   tail -f logs/auto-run.log         watch progress
#
# Stops on: BLOCKED in PROGRESS.md, a task not finished after MAX_ATTEMPTS
# sessions, two sessions in a row with no file changes, or the STOP file.

cd "$(dirname "$0")/.." || exit 1
ROOT=$(pwd)
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null && nvm use default >/dev/null

MAX_ATTEMPTS=${MAX_ATTEMPTS:-5}
SESSION_TIMEOUT=${SESSION_TIMEOUT:-5400}   # seconds per qwen session (90 min)
mkdir -p logs
LOG=logs/auto-run.log

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }
notify() { osascript -e "display notification \"$1\" with title \"doom2-clone\"" 2>/dev/null; }

# task id | DONE marker | task text
TASKS=(
"M0|M0|Do milestone M0 from brief/01-PLAN.md. Run the commands exactly as written and log their output in PROGRESS.md. If tools/setup.sh reports no WAD, write \"BLOCKED: M0 no WAD\" in PROGRESS.md and stop."
"M1|M1|Do milestone M1 from brief/01-PLAN.md."
"M2|M2|Do milestone M2 from brief/01-PLAN.md."
"M3|M3|Do milestone M3 from brief/01-PLAN.md."
"M4|M4|Do milestone M4 from brief/01-PLAN.md."
"M5|M5|Do milestone M5 from brief/01-PLAN.md."
"M6a|M6a|Task M6a from brief/10-M6-SMALL.md. Read that file first and follow its rules."
"M6b|M6b|Task M6b from brief/10-M6-SMALL.md. Read that file first and follow its rules."
"M6c|M6c|Task M6c from brief/10-M6-SMALL.md. Read that file first and follow its rules."
"M6d|M6d|Task M6d from brief/10-M6-SMALL.md. Read that file first and follow its rules."
"M6e|M6e|Task M6e from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6f|M6f|Task M6f from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6g|M6g|Task M6g from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6h|M6h|Task M6h from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6i|M6i|Task M6i from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6j|M6j|Task M6j from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6k|M6k|Task M6k from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M6l|M6l|Task M6l from brief/11-M6-PART2-SMALL.md. Read that file first and follow its rules."
"M7|M7|Do milestone M7 from brief/01-PLAN.md."
"M8|M8|Do milestone M8 from brief/01-PLAN.md."
"M9|M9|Do milestone M9 from brief/01-PLAN.md."
"M10|M10|Do milestone M10 from brief/01-PLAN.md. Input must follow brief/03-PORTING-RULES.md section 7 exactly: browser events -> D_PostEvent -> G_Responder -> gamekeydown[] -> G_BuildTiccmd. Build the test API from brief/07-TESTS.md section 1 and run T10z, T10a, T10a2, T10b, T10c, T10d, T10e, T10f with chrome-devtools evaluate_script."
"M11a|M11a|Task M11a from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11b|M11b|Task M11b from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11c|M11c|Task M11c from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11d|M11d|Task M11d from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11e|M11e|Task M11e from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11f|M11f|Task M11f from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11g|M11g|Task M11g from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11h|M11h|Task M11h from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11i|M11i|Task M11i from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11j|M11j|Task M11j from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11k|M11k|Task M11k from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11l|M11l|Task M11l from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11m|M11m|Task M11m from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11n|M11n|Task M11n from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"M11o|M11o|Task M11o from brief/14-M11-SMALL.md. Read that file first and follow its rules."
"TLa|TLa|Task TLa from brief/15-TOOLS.md. Read that file first and follow its rules."
"TLb|TLb|Task TLb from brief/15-TOOLS.md. Read that file first and follow its rules."
"TLc|TLc|Task TLc from brief/15-TOOLS.md. Read that file first and follow its rules."
"TLd|TLd|Task TLd from brief/15-TOOLS.md. Read that file first and follow its rules."
"TLe|TLe|Task TLe from brief/15-TOOLS.md. Read that file first and follow its rules."
"M12a|M12a|Task M12a from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12b|M12b|Task M12b from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12c|M12c|Task M12c from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12d|M12d|Task M12d from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12e|M12e|Task M12e from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12f|M12f|Task M12f from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12g|M12g|Task M12g from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12h|M12h|Task M12h from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12i|M12i|Task M12i from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12j|M12j|Task M12j from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12k|M12k|Task M12k from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12l|M12l|Task M12l from brief/16-M12-SMALL.md. Read that file first and follow its rules."
"M12|M12|Do milestone M12 from brief/01-PLAN.md."
"M13a|M13a|Task M13a from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13b|M13b|Task M13b from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13c|M13c|Task M13c from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13d|M13d|Task M13d from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13e|M13e|Task M13e from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13f|M13f|Task M13f from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13g|M13g|Task M13g from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13h|M13h|Task M13h from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13i|M13i|Task M13i from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13j|M13j|Task M13j from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13k|M13k|Task M13k from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13l|M13l|Task M13l from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13m|M13m|Task M13m from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13n|M13n|Task M13n from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13o|M13o|Task M13o from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13p|M13p|Task M13p from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13q|M13q|Task M13q from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13q-fix|M13q|Task M13q-fix from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13r|M13r|Task M13r from brief/17-M13-SMALL.md. Read that file first and follow its rules."
"M13|M13|Do milestone M13 from brief/01-PLAN.md."
"M14|M14|Do milestone M14 from brief/01-PLAN.md."
"M15|M15|Do milestone M15 from brief/01-PLAN.md."
"M16a|M16a|Task M16a from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16b|M16b|Task M16b from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16c|M16c|Task M16c from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16d|M16d|Task M16d from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16e|M16e|Task M16e from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16f|M16f|Task M16f from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16g|M16g|Task M16g from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16h|M16h|Task M16h from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16i|M16i|Task M16i from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16j|M16j|Task M16j from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16k|M16k|Task M16k from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16l|M16l|Task M16l from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16m|M16m|Task M16m from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16n|M16n|Task M16n from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16o|M16o|Task M16o from brief/19-M16-SMALL.md. Read that file first and follow its rules."
"M16|M16|Do milestone M16 from brief/01-PLAN.md."
"M17a|M17a|Task M17a from brief/20-M17-SMALL.md. Read that file first and follow its rules."
"M17b|M17b|Task M17b from brief/20-M17-SMALL.md. Read that file first and follow its rules."
"M17c|M17c|Task M17c from brief/20-M17-SMALL.md. Read that file first and follow its rules."
"M17d|M17d|Task M17d from brief/20-M17-SMALL.md. Read that file first and follow its rules."
"M17e|M17e|Task M17e from brief/20-M17-SMALL.md. Read that file first and follow its rules."
"M17|M17|Do milestone M17 from brief/01-PLAN.md."
"M18a|M18a|Task M18a from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18b|M18b|Task M18b from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18c1|M18c1|Task M18c1 from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18c2|M18c2|Task M18c2 from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18d|M18d|Task M18d from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18e|M18e|Task M18e from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18f|M18f|Task M18f from brief/21-M18-SMALL.md. Read that file first and follow its rules."
"M18|M18|Do milestone M18 from brief/01-PLAN.md."
)

is_done() { grep -qE "^## $1 DONE" PROGRESS.md; }

prompt_for() {
  local mark="$1" task="$2"
  cat <<EOF
You are porting Doom (linuxdoom-1.10, C) to browser JavaScript in this folder. This is a fresh session: you remember nothing from earlier sessions.
1. Read PROGRESS.md first. It records everything earlier sessions finished. Do not redo steps already logged there as passing; continue from the first step that is not logged.
2. Read brief/00-BRIEF.md completely. Its rules R1-R12 are hard rules.
3. Task: $task
4. Read only the brief files and C files (references/DOOM/linuxdoom-1.10/) that this milestone lists. Read each file once; do not re-read files you have already read in this session.
5. Port C functions one by one with the same names and a "// port of" comment. Use the number rules in brief/03-PORTING-RULES.md. Run \`node --test game/tests/*.test.mjs\` after every step.
6. After each step log the check command and its output in PROGRESS.md right away, so the next session can continue if this one ends.
7. When all checks of this task pass, write the line "## $mark DONE" in PROGRESS.md (and set its row in the status table to done) and stop.
8. If one check fails 5 times, write "BLOCKED: <step id> <error>" in PROGRESS.md and stop.
Do not start another milestone. Do not change files in brief/, references/ or tools/. Do not draw anything with canvas drawing calls; all pixels come from the WAD.
EOF
}

check_model() {
  curl -s -m 10 localhost:8090/v1/models | grep -q '"loaded"' && return 0
  log "model not reachable, restarting SSH tunnel"
  ssh -f -N -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -L 8090:127.0.0.1:8090 gaming 2>/dev/null
  sleep 5
  curl -s -m 10 localhost:8090/v1/models | grep -q '"loaded"'
}

fingerprint() { find game PROGRESS.md -type f -newer "$ROOT/logs/.stamp" 2>/dev/null | wc -l | tr -d ' '; }

rm -f STOP
log "auto-run start (node $(node -v))"
for entry in "${TASKS[@]}"; do
  IFS='|' read -r id mark task <<<"$entry"
  is_done "$mark" && continue
  idle=0
  for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
    [ -f STOP ] && { log "STOP file found, exiting"; notify "zatrzymano (STOP)"; exit 0; }
    if grep -qE "^BLOCKED:" PROGRESS.md; then
      log "BLOCKED in PROGRESS.md: $(grep -E '^BLOCKED:' PROGRESS.md | tail -1)"; notify "BLOCKED - sprawdz PROGRESS.md"; exit 2
    fi
    check_model || { log "model still unreachable, exiting"; notify "model niedostepny"; exit 3; }
    touch logs/.stamp
    out="logs/$id-attempt$attempt.log"
    log "$id attempt $attempt/$MAX_ATTEMPTS -> $out"
    perl -e 'alarm shift; exec @ARGV' "$SESSION_TIMEOUT" \
      qwen --approval-mode yolo "$(prompt_for "$mark" "$task")" >"$out" 2>&1
    rc=$?
    changed=$(fingerprint)
    log "$id attempt $attempt ended rc=$rc, files changed: $changed"
    if is_done "$mark"; then log "$id DONE"; notify "$id DONE"; break; fi
    if [ "$changed" = "0" ]; then idle=$((idle+1)); else idle=0; fi
    if [ "$idle" -ge 2 ]; then log "$id: two sessions without changes, exiting"; notify "$id utknal - brak zmian"; exit 4; fi
  done
  is_done "$mark" || { log "$id not done after $MAX_ATTEMPTS sessions, exiting"; notify "$id nieukonczony"; exit 5; }
done
log "all tasks DONE"; notify "wszystkie etapy DONE"
